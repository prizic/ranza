import { withOrganizationContext } from "@ranza/db";
import { PORTAL_STAY_CAPABILITY } from "@ranza/stays";
import { recordWithin } from "@ranza/platform-audit";
import { ObjectNotFoundError } from "@ranza/platform-files";
import { assessBrandColor, requireBrandColor, type Foreground } from "./color";
import type {
  BrandDomain,
  BrandLogo,
  BrandSettings,
  EmailSender,
  HostBrand,
  OrganizationBrand,
  PropertyBrandOverride,
  SaveBrandInput,
  SaveOverrideInput,
  StayBrand,
  StoredLogo,
  VerifyDomainOutcome,
} from "./contracts";
import { BrandingDomainError, BrandingRefusedError } from "./errors";
import { inspectLogo, LOGO_MAX_BYTES, type LogoContentType } from "./image";
import type { BrandingDeps, BrandingTransaction } from "./ports";
import {
  DEFAULT_TYPOGRAPHY,
  isTypographyPreset,
  requireBrandName,
  requireEmailSender,
  requireHostname,
  requireTerminology,
  requireTypographyPreset,
  verificationRecord,
  type Terminology,
  type TypographyPreset,
} from "./presentation";

/** What the storage module calls a logo, and the types it takes (ADR 0074). */
const LOGO_FILE_PURPOSE = "brand_logo";
const LOGO_CONTENT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** A policy or a grant said no. */
const INSUFFICIENT_PRIVILEGE = "42501";
/** A name is already held. */
const UNIQUE_VIOLATION = "23505";
/** `app.verify_brand_domain`: the DNS record does not carry the token. */
const TOKEN_NOT_FOUND = "RZW01";

interface BrandRow {
  brandName: string | null;
  typographyPreset: string;
  terminologyJson: Terminology;
  primaryColor: string | null;
  contentType: LogoContentType | null;
  contentHash: string | null;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
}

/** The logo's facts, never its bytes: a brand is read on every Portal page. */
const BRAND_COLUMNS = `
  brand.brand_name as "brandName",
  brand.typography_preset as "typographyPreset",
  brand.terminology_json as "terminologyJson",
  brand.primary_color as "primaryColor",
  logo.content_type as "contentType",
  logo.content_hash as "contentHash",
  logo.size_bytes as "sizeBytes",
  logo.width,
  logo.height`;

/** What the colour is drawn as; null for none, and for a stored value that is not one. */
function drawnAs(
  color: string | null,
): { foreground: Foreground; text: string } | null {
  if (color === null) return null;
  const assessment = assessBrandColor(color);
  return assessment.status === "ok"
    ? { foreground: assessment.foreground, text: assessment.textColor }
    : null;
}

function toLogo(row: BrandRow): BrandLogo | null {
  if (
    row.contentType === null ||
    row.contentHash === null ||
    row.sizeBytes === null ||
    row.width === null ||
    row.height === null
  ) {
    return null;
  }
  return {
    contentType: row.contentType,
    hash: row.contentHash,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
  };
}

function toBrand(row: BrandRow): OrganizationBrand {
  const drawn = drawnAs(row.primaryColor);
  return {
    brandName: row.brandName,
    typographyPreset: isTypographyPreset(row.typographyPreset)
      ? row.typographyPreset
      : DEFAULT_TYPOGRAPHY,
    terminology: row.terminologyJson ?? {},
    primaryColor: row.primaryColor,
    primaryForeground: drawn?.foreground ?? null,
    primaryText: drawn?.text ?? null,
    logo: toLogo(row),
  };
}

const DEFAULT_BRAND: OrganizationBrand = {
  brandName: null,
  typographyPreset: DEFAULT_TYPOGRAPHY,
  terminology: {},
  primaryColor: null,
  primaryForeground: null,
  primaryText: null,
  logo: null,
};

/** What the Portal asks of a Stay before it shows it, and so before it shows its brand. */
const PORTAL_MODULE = PORTAL_STAY_CAPABILITY.moduleKey;
const PORTAL_CAPABILITY = PORTAL_STAY_CAPABILITY.capabilityKey;

/** Key order does not matter to what a label says, so neither does it here. */
function sameTerminology(a: Terminology, b: Terminology): boolean {
  const canonical = (value: Terminology) =>
    JSON.stringify(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([label, words]) => [
          label,
          Object.entries(words ?? {}).sort(([left], [right]) =>
            left.localeCompare(right),
          ),
        ]),
    );
  return canonical(a) === canonical(b);
}

/** What the audit record says a logo was: a hash and a size, never the bytes. */
function logoFact(logo: BrandLogo | null) {
  return logo === null ? null : { hash: logo.hash, sizeBytes: logo.sizeBytes };
}

/**
 * The hostname of a `Host` header: lower-case, without a port, and only if it
 * is a name the database could hold. Anything else is not looked up at all, so
 * an address, a bare label or a header with junk in it asks nothing.
 */
function hostnameOf(rawHost: string): string | null {
  const withoutPort = rawHost.trim().toLowerCase().replace(/:\d{1,5}$/, "");
  try {
    return requireHostname(withoutPort);
  } catch {
    return null;
  }
}

/**
 * Whether a failure carries a SQLSTATE. Read from the code and from the
 * message: Prisma wraps a driver error, and the code sits in a different place
 * for a model call and for a raw statement.
 */
function raised(error: unknown, sqlstate: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, message, meta } = error as {
    code?: unknown;
    message?: unknown;
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
  };
  return (
    code === sqlstate ||
    meta?.driverAdapterError?.cause?.code === sqlstate ||
    (typeof message === "string" && message.includes(sqlstate))
  );
}

/** A write's failure as this module's refusal, or as it was for the host to report. */
function refusal(error: unknown): Error {
  if (raised(error, INSUFFICIENT_PRIVILEGE)) {
    return new BrandingRefusedError({ cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * An Organization's brand: one colour and one logo (blueprint 8, ADR 0046).
 *
 * Every command runs inside the acting user's request context (ADR 0007), so
 * the row-level policies decide who may change it and who may read it (ADR
 * 0012, ADR 0009): Staff with `branding.manage` across the whole Organization,
 * and a Resident of an Organization they have a current Stay with, at a
 * Property whose Portal is available to them: the Stay reads below ask the Portal's
 * own capability gate, as the Stay list does, and the policies ask it again.
 */
export function createBrandingModule(deps: BrandingDeps) {
  /**
   * Whether the acting user holds every gate a change to the brand needs, and
   * if not which kind kept them out: the permission and the commercial gates
   * of blueprint 3.5 are told apart from reach, because the screen says
   * different things to them.
   */
  async function mayManage(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<{ may: boolean; reason: BrandSettings["reason"] }> {
    const [answer] = await tx.$queryRaw<
      { reach: boolean; permitted: boolean; available: boolean }[]
    >`
      select app.has_organization_wide_reach(${organizationId}::uuid) as "reach",
             app.has_organization_permission(
               ${organizationId}::uuid, 'branding.manage') as "permitted",
             app.can_use_capability_in_organization(
               ${organizationId}::uuid, 'platform_core', 'configuration')
               as "available"
    `;
    if (answer?.reach && answer.permitted && answer.available) {
      return { may: true, reason: null };
    }
    return {
      may: false,
      reason: answer?.permitted && answer.available ? "reach" : "unavailable",
    };
  }

  /** The brand as the policies let the acting user see it, or none. */
  async function readBrand(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<BrandRow | undefined> {
    const [row] = await tx.$queryRawUnsafe<BrandRow[]>(
      `select ${BRAND_COLUMNS}
         from public.organization_brands as brand
         left join public.organization_brand_logos as logo
           on logo.organization_id = brand.organization_id
        where brand.organization_id = $1::uuid`,
      organizationId,
    );
    return row;
  }

  /** The object a stored logo is in, if it is in one. */
  async function storedLogoId(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<string | null> {
    const [row] = await tx.$queryRaw<{ fileObjectId: string | null }[]>`
      select file_object_id as "fileObjectId"
        from public.organization_brand_logos
       where organization_id = ${organizationId}::uuid`;
    return row?.fileObjectId ?? null;
  }

  /**
   * Takes a logo that is no longer the brand's out of the store, as the last
   * thing a change does: the row that pointed at it has already moved on, and
   * what is left to fail is only the commit.
   */
  async function retire(
    tx: BrandingTransaction,
    previousId: string | null,
    currentId: string | null,
  ): Promise<void> {
    if (!previousId || previousId === currentId || !deps.files) return;
    await deps.files.deleteWithin(tx, previousId);
  }

  /**
   * Makes two changes to one Organization's brand happen one after the other,
   * so that each audit record's old value is what that change replaced. A row
   * lock cannot do it for an Organization that has no row yet.
   */
  async function serialise(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<void> {
    await tx.$executeRaw`
      select pg_advisory_xact_lock(
        hashtextextended(${`branding:${organizationId}`}, 0))
    `;
  }

  /** The sender identity, through the one reader that may select it. */
  async function readSender(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<EmailSender> {
    const [settings] = await tx.$queryRaw<
      { name: string | null; address: string | null }[]
    >`
      select sender_name as "name", sender_address as "address"
        from app.brand_email_sender_settings(${organizationId}::uuid)
    `;
    const [proved] = await tx.$queryRaw<{ present: boolean }[]>`
      select exists (
        select 1 from app.verified_email_sender(${organizationId}::uuid)
      ) as "present"
    `;
    return {
      name: settings?.name ?? null,
      address: settings?.address ?? null,
      verified: proved?.present === true,
    };
  }

  async function readDomains(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<BrandDomain[]> {
    const rows = await tx.$queryRaw<
      {
        id: string;
        hostname: string;
        propertyId: string | null;
        status: BrandDomain["status"];
        verifiedAt: Date | null;
        token: string;
      }[]
    >`
      select id, hostname, property_id as "propertyId", status,
             verified_at as "verifiedAt", verification_token as "token"
        from public.brand_custom_domains
       where organization_id = ${organizationId}::uuid
       order by created_at, hostname
    `;
    return rows.map((row) => ({
      id: row.id,
      hostname: row.hostname,
      propertyId: row.propertyId,
      status: row.status,
      verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
      record: verificationRecord(row.hostname, row.token),
    }));
  }

  async function readOverrides(
    tx: BrandingTransaction,
    organizationId: string,
  ): Promise<PropertyBrandOverride[]> {
    const rows = await tx.$queryRaw<
      {
        propertyId: string;
        propertyName: string;
        brandName: string | null;
        accentColor: string | null;
        typographyPreset: string | null;
      }[]
    >`
      select property.id as "propertyId", property.name as "propertyName",
             override.brand_name as "brandName",
             override.accent_color as "accentColor",
             override.typography_preset as "typographyPreset"
        from public.properties as property
        left join public.property_brand_overrides as override
          on override.property_id = property.id
       where property.organization_id = ${organizationId}::uuid
       order by property.name
    `;
    return rows.map((row) => ({
      propertyId: row.propertyId,
      propertyName: row.propertyName,
      brandName: row.brandName,
      accentColor: row.accentColor,
      typographyPreset: isTypographyPreset(row.typographyPreset)
        ? row.typographyPreset
        : null,
    }));
  }

  /**
   * The brand the Branding screen edits, and whether the viewer may change it.
   * A viewer who may not is told so and shown the default: the policies return
   * no row to them, which is the same answer as there being none.
   */
  async function brandSettings(
    userId: string,
    organizationId: string,
  ): Promise<BrandSettings> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const row = await readBrand(tx, organizationId);
      const { may, reason } = await mayManage(tx, organizationId);
      return {
        canManage: may,
        reason,
        brand: row ? toBrand(row) : DEFAULT_BRAND,
        emailSender: may
          ? await readSender(tx, organizationId)
          : { name: null, address: null, verified: false },
        domains: may ? await readDomains(tx, organizationId) : [],
        overrides: may ? await readOverrides(tx, organizationId) : [],
      };
    });
  }

  /**
   * The brand of each of the viewer's own current Stays, for the Portal.
   *
   * Keyed by the Stay and not by the Organization: a Resident is not a member
   * of one and must not learn its shape (ADR 0009). A Stay whose Organization
   * set no brand is absent, which is the default theme. Bounded by the
   * Resident's own policies as well as by the viewer's own Stay, so a Staff
   * Member's membership adds nothing here.
   */
  async function stayBrands(userId: string): Promise<readonly StayBrand[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.$queryRawUnsafe<(BrandRow & { stayId: string })[]>(
        `select stay.id as "stayId",
                coalesce(override.brand_name, brand.brand_name) as "brandName",
                coalesce(override.typography_preset, brand.typography_preset)
                  as "typographyPreset",
                brand.terminology_json as "terminologyJson",
                coalesce(override.accent_color, brand.primary_color)
                  as "primaryColor",
                logo.content_type as "contentType",
                logo.content_hash as "contentHash",
                logo.size_bytes as "sizeBytes",
                logo.width,
                logo.height
           from public.stays as stay
           join public.organization_brands as brand
             on brand.organization_id = stay.organization_id
           left join public.organization_brand_logos as logo
             on logo.organization_id = brand.organization_id
           left join public.property_brand_overrides as override
             on override.property_id = stay.property_id
          where stay.user_id = app.current_user_id()
            and stay.status in ('reserved', 'in_house')
            and app.resident_can_use_capability(
                  stay.property_id, $1, $2)`,
        PORTAL_MODULE,
        PORTAL_CAPABILITY,
      );
      return rows.map((row) => ({ stayId: row.stayId, ...toBrand(row) }));
    });
  }

  async function readLogo(
    tx: BrandingTransaction,
    column: "organization_id" | "stay_id",
    id: string,
  ): Promise<StoredLogo | null> {
    const [row] = await tx.$queryRawUnsafe<
      {
        content: Uint8Array | null;
        fileObjectId: string | null;
        contentType: LogoContentType | null;
        contentHash: string | null;
      }[]
    >(
      column === "organization_id"
        ? `select content, file_object_id as "fileObjectId",
                  content_type as "contentType",
                  content_hash as "contentHash"
             from public.organization_brand_logos
            where organization_id = $1::uuid`
        : `select logo.content, logo.file_object_id as "fileObjectId",
                  logo.content_type as "contentType",
                  logo.content_hash as "contentHash"
             from public.stays as stay
             join public.organization_brand_logos as logo
               on logo.organization_id = stay.organization_id
            where stay.id = $1::uuid
              and stay.user_id = app.current_user_id()
              and stay.status in ('reserved', 'in_house')
              and app.resident_can_use_capability(
                    stay.property_id, $2, $3)`,
      id,
      ...(column === "organization_id"
        ? []
        : [PORTAL_MODULE, PORTAL_CAPABILITY]),
    );
    if (!row?.contentType || !row.contentHash) return null;
    if (row.content) {
      return {
        bytes: row.content,
        contentType: row.contentType,
        hash: row.contentHash,
      };
    }
    if (!row.fileObjectId || !deps.files) return null;
    try {
      // Not logged: a logo is drawn on every page, and an access record per
      // page view would bury the records that mean something.
      const { body } = await deps.files.downloadWithin(tx, row.fileObjectId, {
        log: false,
      });
      return {
        bytes: body,
        contentType: row.contentType,
        hash: row.contentHash,
      };
    } catch (error) {
      if (error instanceof ObjectNotFoundError) return null;
      throw error;
    }
  }

  /**
   * An Organization's logo, for Staff who manage its brand. Null for anyone
   * else and for no logo, which are deliberately the same answer.
   */
  async function logoOf(
    userId: string,
    organizationId: string,
  ): Promise<StoredLogo | null> {
    return withOrganizationContext(deps.db, { userId }, (tx) =>
      readLogo(tx, "organization_id", organizationId),
    );
  }

  /**
   * The logo of the Organization one of the viewer's own current Stays is with.
   * Null for a Stay that is not theirs, not current, or whose Organization set
   * no logo.
   */
  async function logoOfStay(
    userId: string,
    stayId: string,
  ): Promise<StoredLogo | null> {
    return withOrganizationContext(deps.db, { userId }, (tx) =>
      readLogo(tx, "stay_id", stayId),
    );
  }

  /**
   * Sets the colour, the logo, or both. What the caller leaves out stays as it
   * is. Validation happens before any statement runs; the database then holds
   * the same rules in its own constraints, so a defect here cannot store a
   * logo the format check would have refused.
   *
   * Nothing is audited when nothing changed.
   */
  async function saveBrand(
    userId: string,
    input: SaveBrandInput,
  ): Promise<OrganizationBrand> {
    const color =
      typeof input.primaryColor === "string"
        ? requireBrandColor(input.primaryColor).color
        : input.primaryColor;
    const logo =
      input.logo === undefined || input.logo === null
        ? input.logo
        : { bytes: input.logo, facts: inspectLogo(input.logo) };
    const brandName =
      typeof input.brandName === "string"
        ? input.brandName.trim() === ""
          ? null
          : requireBrandName(input.brandName)
        : input.brandName;
    const typography =
      input.typographyPreset === undefined
        ? undefined
        : requireTypographyPreset(input.typographyPreset);
    const terminology =
      input.terminology === undefined
        ? undefined
        : requireTerminology(input.terminology);
    const sender =
      input.emailSender === undefined
        ? undefined
        : requireEmailSender(input.emailSender);

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      await serialise(tx, input.organizationId);
      const before = await readBrand(tx, input.organizationId);
      const previousFileId = await storedLogoId(tx, input.organizationId);
      const previous = before ? toBrand(before) : null;
      const previousSender =
        sender === undefined
          ? null
          : await readSender(tx, input.organizationId);
      const nextColor =
        color === undefined ? (previous?.primaryColor ?? null) : color;
      const nextName =
        brandName === undefined ? (previous?.brandName ?? null) : brandName;
      const nextTypography: TypographyPreset =
        typography ?? previous?.typographyPreset ?? DEFAULT_TYPOGRAPHY;
      const nextTerminology = terminology ?? previous?.terminology ?? {};

      try {
        await tx.$executeRaw`
          insert into public.organization_brands
            (organization_id, primary_color, brand_name, typography_preset,
             terminology_json, updated_by)
          values (${input.organizationId}::uuid, ${nextColor}, ${nextName},
                  ${nextTypography}, ${JSON.stringify(nextTerminology)}::jsonb,
                  app.current_user_id())
          on conflict (organization_id) do update
            set primary_color = excluded.primary_color,
                brand_name = excluded.brand_name,
                typography_preset = excluded.typography_preset,
                terminology_json = excluded.terminology_json,
                updated_by = app.current_user_id(),
                updated_at = now()
        `;
        // Its own statement, with constants: the sender columns have no SELECT
        // grant, so an `excluded.` reference to them is not available.
        if (sender !== undefined) {
          await tx.$executeRaw`
            update public.organization_brands
               set email_sender_name = ${sender.name},
                   email_sender_address = ${sender.address},
                   updated_by = app.current_user_id(), updated_at = now()
             where organization_id = ${input.organizationId}::uuid
          `;
        }
        if (logo !== undefined && logo !== null) {
          const stored = deps.files
            ? await deps.files.uploadWithin(tx, {
                organizationId: input.organizationId,
                scopeId: null,
                purpose: LOGO_FILE_PURPOSE,
                filename: `logo.${logo.facts.contentType.split("/")[1]}`,
                contentType: logo.facts.contentType,
                body: logo.bytes,
                allowedContentTypes: LOGO_CONTENT_TYPES,
                maxBytes: LOGO_MAX_BYTES,
              })
            : null;
          await tx.$executeRaw`
            insert into public.organization_brand_logos
              (organization_id, content, file_object_id, content_type,
               content_hash, size_bytes, width, height, updated_by)
            values (${input.organizationId}::uuid,
                    ${stored ? null : Buffer.from(logo.bytes)}::bytea,
                    ${stored?.id ?? null}::uuid,
                    ${logo.facts.contentType}, ${logo.facts.hash},
                    ${logo.facts.sizeBytes}::int, ${logo.facts.width}::int,
                    ${logo.facts.height}::int, app.current_user_id())
            on conflict (organization_id) do update
              set content = excluded.content,
                  file_object_id = excluded.file_object_id,
                  content_type = excluded.content_type,
                  content_hash = excluded.content_hash,
                  size_bytes = excluded.size_bytes,
                  width = excluded.width,
                  height = excluded.height,
                  updated_by = app.current_user_id(),
                  updated_at = now()
          `;
        } else if (logo === null) {
          await tx.$executeRaw`
            update public.organization_brand_logos
               set content = null, file_object_id = null, content_type = null,
                   content_hash = null, size_bytes = null, width = null,
                   height = null, updated_by = app.current_user_id(),
                   updated_at = now()
             where organization_id = ${input.organizationId}::uuid
          `;
        }
      } catch (error: unknown) {
        throw refusal(error);
      }

      const after = await readBrand(tx, input.organizationId);
      if (!after) throw new BrandingRefusedError();
      const brand = toBrand(after);
      const currentFileId = await storedLogoId(tx, input.organizationId);

      const colorChanged =
        (previous?.primaryColor ?? null) !== brand.primaryColor;
      const logoChanged =
        (previous?.logo?.hash ?? null) !== (brand.logo?.hash ?? null);
      const nameChanged = (previous?.brandName ?? null) !== brand.brandName;
      const typographyChanged =
        (previous?.typographyPreset ?? DEFAULT_TYPOGRAPHY) !==
        brand.typographyPreset;
      const terminologyChanged = !sameTerminology(
        previous?.terminology ?? {},
        brand.terminology,
      );
      const senderChanged =
        sender !== undefined &&
        ((previousSender?.name ?? null) !== sender.name ||
          (previousSender?.address ?? null) !== sender.address);
      const changed = [
        ...(colorChanged ? ["color"] : []),
        ...(logoChanged ? ["logo"] : []),
        ...(nameChanged ? ["brandName"] : []),
        ...(typographyChanged ? ["typography"] : []),
        ...(terminologyChanged ? ["terminology"] : []),
        ...(senderChanged ? ["emailSender"] : []),
      ];
      if (changed.length > 0) {
        await recordWithin(tx, {
          organizationId: input.organizationId,
          actorId: userId,
          action: "branding.changed",
          subjectType: "organization_brand",
          subjectId: input.organizationId,
          context: {
            changed,
            ...(colorChanged
              ? {
                  color: {
                    from: previous?.primaryColor ?? null,
                    to: brand.primaryColor,
                  },
                }
              : {}),
            ...(logoChanged
              ? {
                  logo: {
                    from: logoFact(previous?.logo ?? null),
                    to: logoFact(brand.logo),
                  },
                }
              : {}),
            ...(nameChanged
              ? {
                  brandName: {
                    from: previous?.brandName ?? null,
                    to: brand.brandName,
                  },
                }
              : {}),
            ...(typographyChanged
              ? {
                  typography: {
                    from: previous?.typographyPreset ?? DEFAULT_TYPOGRAPHY,
                    to: brand.typographyPreset,
                  },
                }
              : {}),
            ...(terminologyChanged
              ? { terminology: { labels: Object.keys(brand.terminology) } }
              : {}),
            ...(senderChanged && sender !== undefined
              ? {
                  emailSender: {
                    domain: sender.address?.split("@")[1] ?? null,
                  },
                }
              : {}),
          },
        });
      }
      await retire(tx, previousFileId, currentFileId);
      return brand;
    });
  }

  /**
   * Returns the brand to Ranza's own theme: no colour, no logo. The row stays
   * and the audit record keeps what was there (nothing is deleted); one that
   * was already the default records nothing.
   */
  async function resetBrand(
    userId: string,
    organizationId: string,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      await serialise(tx, organizationId);
      // Asked first, and of everybody: an update that matches nothing raises
      // nothing, so a Resident who can read the brand but not change it would
      // otherwise reach the audit record below having reset nothing.
      if (!(await mayManage(tx, organizationId)).may) {
        throw new BrandingRefusedError();
      }
      const before = await readBrand(tx, organizationId);
      const previousFileId = await storedLogoId(tx, organizationId);
      const previous = before ? toBrand(before) : DEFAULT_BRAND;
      const resetFields = [
        ...(previous.primaryColor === null ? [] : ["color"]),
        ...(previous.logo === null ? [] : ["logo"]),
        ...(previous.brandName === null ? [] : ["brandName"]),
        ...(previous.typographyPreset === DEFAULT_TYPOGRAPHY
          ? []
          : ["typography"]),
        ...(Object.keys(previous.terminology).length === 0
          ? []
          : ["terminology"]),
      ];
      if (resetFields.length === 0) return;

      try {
        // The sender identity is not part of the theme and is left alone: it
        // is who the Organization's mail comes from, not how it looks.
        await tx.$executeRaw`
          update public.organization_brands
             set primary_color = null, brand_name = null,
                 typography_preset = ${DEFAULT_TYPOGRAPHY},
                 terminology_json = '{}'::jsonb,
                 updated_by = app.current_user_id(), updated_at = now()
           where organization_id = ${organizationId}::uuid
        `;
        await tx.$executeRaw`
          update public.organization_brand_logos
             set content = null, file_object_id = null, content_type = null,
                 content_hash = null, size_bytes = null, width = null,
                 height = null, updated_by = app.current_user_id(),
                 updated_at = now()
           where organization_id = ${organizationId}::uuid
        `;
      } catch (error: unknown) {
        throw refusal(error);
      }

      await recordWithin(tx, {
        organizationId,
        actorId: userId,
        action: "branding.reset",
        subjectType: "organization_brand",
        subjectId: organizationId,
        context: {
          changed: resetFields,
          ...(previous.primaryColor === null
            ? {}
            : { color: { from: previous.primaryColor, to: null } }),
          ...(previous.logo === null
            ? {}
            : { logo: { from: logoFact(previous.logo), to: null } }),
          ...(previous.brandName === null
            ? {}
            : { brandName: { from: previous.brandName, to: null } }),
        },
      });
      await retire(tx, previousFileId, null);
    });
  }

  // -------------------------------------------------------------------------
  // Custom domains
  // -------------------------------------------------------------------------

  /**
   * Claims a hostname. It resolves to nothing until it is proved: the database
   * mints the token, and nothing here can write a status.
   */
  async function addDomain(
    userId: string,
    input: { organizationId: string; hostname: string; propertyId?: string },
  ): Promise<BrandDomain> {
    const hostname = requireHostname(input.hostname);
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      await serialise(tx, input.organizationId);
      try {
        await tx.$executeRaw`
          insert into public.brand_custom_domains
            (organization_id, property_id, hostname, created_by)
          values (${input.organizationId}::uuid,
                  ${input.propertyId ?? null}::uuid, ${hostname},
                  app.current_user_id())
        `;
      } catch (error: unknown) {
        if (raised(error, UNIQUE_VIOLATION)) {
          throw new BrandingDomainError("hostname_taken");
        }
        throw refusal(error);
      }
      const domains = await readDomains(tx, input.organizationId);
      const added = domains.find((domain) => domain.hostname === hostname);
      if (!added) throw new BrandingRefusedError();
      await recordWithin(tx, {
        organizationId: input.organizationId,
        actorId: userId,
        action: "branding.domain_added",
        subjectType: "brand_custom_domain",
        subjectId: added.id,
        context: { hostname, propertyId: input.propertyId ?? null },
      });
      return added;
    });
  }

  /**
   * Looks the record up and lets the database compare it with the token it
   * minted. The lookup happens outside any transaction: DNS can be slow and a
   * connection held for it is one nobody else has.
   */
  async function verifyDomain(
    userId: string,
    domainId: string,
  ): Promise<VerifyDomainOutcome> {
    const lookup = deps.lookupTxt;
    if (!lookup) throw new BrandingDomainError("dns_unavailable");

    const claim = await withOrganizationContext(
      deps.db,
      { userId },
      async (tx) => {
        const [row] = await tx.$queryRaw<
          { hostname: string; token: string }[]
        >`
          select hostname, verification_token as "token"
            from public.brand_custom_domains
           where id = ${domainId}::uuid
        `;
        return row ?? null;
      },
    );
    if (!claim) throw new BrandingRefusedError();

    const record = verificationRecord(claim.hostname, claim.token);
    let observed: readonly string[];
    try {
      observed = await lookup(record.name);
    } catch {
      // A name that does not exist yet answers ENOTFOUND or ENODATA, which is
      // "not there", the thing the person is told. A resolver that is down looks
      // the same from here, and the answer is the same: try again.
      observed = [];
    }

    try {
      return await withOrganizationContext(deps.db, { userId }, async (tx) => {
        await tx.$queryRaw`
          select * from app.verify_brand_domain(
            ${domainId}::uuid, ${[...observed]}::text[])
        `;
        return { status: "verified" } as const;
      });
    } catch (error: unknown) {
      if (raised(error, TOKEN_NOT_FOUND)) {
        return { status: "not_found", record };
      }
      if (raised(error, UNIQUE_VIOLATION)) {
        throw new BrandingDomainError("hostname_taken");
      }
      throw refusal(error);
    }
  }

  async function disableDomain(
    userId: string,
    domainId: string,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      try {
        await tx.$queryRaw`select * from app.disable_brand_domain(${domainId}::uuid)`;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  // -------------------------------------------------------------------------
  // A Property's own brand
  // -------------------------------------------------------------------------

  /**
   * Gives a Property its own name, accent and typography; null inherits the
   * Organization's and an override with all three null is a reset. The row
   * stays: nothing is deleted.
   */
  async function saveOverride(
    userId: string,
    input: SaveOverrideInput,
  ): Promise<void> {
    const name =
      input.brandName === null || input.brandName.trim() === ""
        ? null
        : requireBrandName(input.brandName);
    const accent =
      input.accentColor === null || input.accentColor.trim() === ""
        ? null
        : requireBrandColor(input.accentColor).color;
    const typography =
      input.typographyPreset === null || input.typographyPreset === ""
        ? null
        : requireTypographyPreset(input.typographyPreset);

    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      await serialise(tx, input.organizationId);
      const [before] = await tx.$queryRaw<
        {
          brandName: string | null;
          accentColor: string | null;
          typographyPreset: string | null;
        }[]
      >`
        select brand_name as "brandName", accent_color as "accentColor",
               typography_preset as "typographyPreset"
          from public.property_brand_overrides
         where property_id = ${input.propertyId}::uuid
      `;
      try {
        await tx.$executeRaw`
          insert into public.property_brand_overrides
            (property_id, organization_id, brand_name, accent_color,
             typography_preset, updated_by)
          values (${input.propertyId}::uuid, ${input.organizationId}::uuid,
                  ${name}, ${accent}, ${typography}, app.current_user_id())
          on conflict (property_id) do update
            set brand_name = excluded.brand_name,
                accent_color = excluded.accent_color,
                typography_preset = excluded.typography_preset,
                updated_by = app.current_user_id(),
                updated_at = now()
        `;
      } catch (error: unknown) {
        throw refusal(error);
      }
      const changed =
        (before?.brandName ?? null) !== name ||
        (before?.accentColor ?? null) !== accent ||
        (before?.typographyPreset ?? null) !== typography;
      if (!changed) return;
      await recordWithin(tx, {
        organizationId: input.organizationId,
        actorId: userId,
        action: "branding.property_override_changed",
        subjectType: "property",
        subjectId: input.propertyId,
        context: {
          brandName: { from: before?.brandName ?? null, to: name },
          accentColor: { from: before?.accentColor ?? null, to: accent },
          typography: {
            from: before?.typographyPreset ?? null,
            to: typography,
          },
        },
      });
    });
  }

  // -------------------------------------------------------------------------
  // A hostname names a brand, before anybody has signed in
  // -------------------------------------------------------------------------

  /**
   * The presentation of a VERIFIED hostname, or null: pending, disabled and
   * unknown are one answer. Asked of the database through a definer that
   * returns no identifier, so what leaves here is what the page draws and
   * nothing that names an Organization.
   */
  async function resolveByHost(rawHost: string): Promise<HostBrand | null> {
    const hostname = hostnameOf(rawHost);
    if (hostname === null) return null;
    const [row] = await deps.db.$queryRaw<
      {
        brandName: string | null;
        primaryColor: string | null;
        typographyPreset: string;
        terminologyJson: Terminology;
        logoHash: string | null;
        logoContentType: LogoContentType | null;
        defaultLocale: string;
      }[]
    >`
      select brand_name as "brandName", primary_color as "primaryColor",
             typography_preset as "typographyPreset",
             terminology_json as "terminologyJson",
             logo_hash as "logoHash", logo_content_type as "logoContentType",
             default_locale as "defaultLocale"
        from app.resolve_brand_by_host(${hostname})
    `;
    if (!row) return null;
    const drawn = drawnAs(row.primaryColor);
    return {
      brandName: row.brandName,
      typographyPreset: isTypographyPreset(row.typographyPreset)
        ? row.typographyPreset
        : DEFAULT_TYPOGRAPHY,
      terminology: row.terminologyJson ?? {},
      primaryColor: row.primaryColor,
      primaryForeground: drawn?.foreground ?? null,
      primaryText: drawn?.text ?? null,
      // Only what the host's logo route needs to version its URL: the size and
      // dimensions are of no use to a page that links an <img>.
      logo:
        row.logoHash && row.logoContentType
          ? {
              contentType: row.logoContentType,
              hash: row.logoHash,
              sizeBytes: 0,
              width: 0,
              height: 0,
            }
          : null,
      defaultLocale:
        row.defaultLocale === "en" || row.defaultLocale === "ar"
          ? row.defaultLocale
          : "tr",
    };
  }

  async function logoByHost(rawHost: string): Promise<StoredLogo | null> {
    const hostname = hostnameOf(rawHost);
    if (hostname === null) return null;
    const [row] = await deps.db.$queryRaw<
      { content: Uint8Array; contentType: LogoContentType; hash: string }[]
    >`
      select content, content_type as "contentType", content_hash as "hash"
        from app.brand_logo_by_host(${hostname})
    `;
    return row
      ? { bytes: row.content, contentType: row.contentType, hash: row.hash }
      : null;
  }

  /**
   * The identity mail goes out as, but only while its address sits on a
   * verified domain of the Organization; otherwise null and the platform's own
   * sender is used. Asked by a member of the Organization, or by the worker
   * acting for it.
   */
  async function senderIdentity(
    userId: string,
    organizationId: string,
  ): Promise<{ name: string | null; address: string } | null> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const [row] = await tx.$queryRaw<
        { name: string | null; address: string }[]
      >`
        select sender_name as "name", sender_address as "address"
          from app.verified_email_sender(${organizationId}::uuid)
      `;
      return row ?? null;
    });
  }

  async function propertyOverrides(
    userId: string,
    organizationId: string,
  ): Promise<readonly PropertyBrandOverride[]> {
    return withOrganizationContext(deps.db, { userId }, (tx) =>
      readOverrides(tx, organizationId),
    );
  }

  return {
    brandSettings,
    stayBrands,
    logoOf,
    logoOfStay,
    saveBrand,
    resetBrand,
    addDomain,
    verifyDomain,
    disableDomain,
    saveOverride,
    propertyOverrides,
    resolveByHost,
    logoByHost,
    senderIdentity,
  };
}

export type BrandingModule = ReturnType<typeof createBrandingModule>;
