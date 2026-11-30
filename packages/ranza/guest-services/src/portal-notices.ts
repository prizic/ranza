import { withOrganizationContext, type PrismaClient } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import { ServiceRequestRefusedError } from "./contracts";
import type { GuestServicesDeps } from "./ports";

/**
 * What a Property tells its Residents in the Portal (RANZ-97, PS-S1-*): the
 * notices it publishes, and the facts every Resident is shown (Wi-Fi, phones,
 * check-in instructions, house rules).
 *
 * Who may publish is the policy's answer (the five gates and
 * `guest_services.manage_requests`); who may edit the facts is
 * `configuration.manage` at a Property that offers the Portal. A notice is
 * never rewritten or deleted: one that is wrong is ended, and its correction is
 * a new notice, because Residents may already have answered the first.
 */

export const ANNOUNCEMENT_TITLE = { min: 3, max: 120 } as const;
export const ANNOUNCEMENT_BODY = { min: 1, max: 2000 } as const;
export const PORTAL_INFO_LIMITS = {
  wifiSsid: 64,
  wifiPassword: 128,
  frontDeskPhone: 40,
  emergencyPhone: 40,
  checkInInstructions: 2000,
  houseRules: 4000,
} as const;

export type NoticeSeverity = "info" | "important" | "urgent";
export const NOTICE_SEVERITIES: readonly NoticeSeverity[] = [
  "info",
  "important",
  "urgent",
];

export interface StaffAnnouncement {
  announcementId: string;
  title: string;
  body: string;
  severity: NoticeSeverity;
  requiresAcknowledgment: boolean;
  publishedAt: string;
  expiresAt: string | null;
  /** Running: begun and not ended. */
  active: boolean;
  /** How many Stays answered it. */
  acknowledged: number;
  /** Stays in house now, who a running notice is for. */
  audience: number;
}

export interface NewAnnouncement {
  title: string;
  body: string;
  severity: NoticeSeverity;
  requiresAcknowledgment: boolean;
  /** An instant, or null for a notice that runs until it is ended. */
  expiresAt: Date | null;
}

export interface PortalInfoFields {
  wifiSsid: string | null;
  wifiPassword: string | null;
  frontDeskPhone: string | null;
  emergencyPhone: string | null;
  checkInInstructions: string | null;
  houseRules: string | null;
}

/** A value outside what the table accepts, naming the field. */
export class PortalNoticeInputError extends Error {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
    this.name = "PortalNoticeInputError";
  }
}

function raised(error: unknown, code: string): boolean {
  const {
    code: own,
    message,
    meta,
  } = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
  };
  return (
    own === code ||
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

function within(
  value: string | null,
  field: string,
  max: number,
  min = 0,
): string | null {
  const text = (value ?? "").trim();
  if (text.length === 0 && min === 0) return null;
  if ([...text].length < Math.max(min, 1) || [...text].length > max) {
    throw new PortalNoticeInputError(
      `${field} is ${min > 0 ? `${min} to ` : "at most "}${max} characters`,
      field,
    );
  }
  return text;
}

export function createPortalNotices(deps: GuestServicesDeps) {
  async function listAnnouncements(
    userId: string,
    propertyId: string,
  ): Promise<StaffAnnouncement[]> {
    const rows = await withOrganizationContext(
      deps.db,
      { userId },
      (tx) =>
        tx.$queryRaw<
          (Omit<StaffAnnouncement, "publishedAt" | "expiresAt"> & {
            publishedAt: Date;
            expiresAt: Date | null;
          })[]
        >`
          select notice.id as "announcementId", notice.title, notice.body,
                 notice.severity,
                 notice.requires_acknowledgment as "requiresAcknowledgment",
                 notice.published_at as "publishedAt",
                 notice.expires_at as "expiresAt",
                 (notice.published_at <= now()
                  and (notice.expires_at is null
                       or notice.expires_at > now())) as "active",
                 (select count(*)::int
                    from public.announcement_acknowledgments as answer
                   where answer.announcement_id = notice.id) as "acknowledged",
                 (select count(*)::int
                    from public.stays as stay
                   where stay.property_id = notice.property_id
                     and stay.status = 'in_house') as "audience"
            from public.property_announcements as notice
           where notice.property_id = ${propertyId}::uuid
             and (notice.expires_at is null
                  or notice.expires_at > now() - interval '30 days')
           order by notice.published_at desc, notice.id
        `,
    );
    return rows.map((row) => ({
      ...row,
      publishedAt: row.publishedAt.toISOString(),
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    }));
  }

  async function publishAnnouncement(
    userId: string,
    propertyId: string,
    input: NewAnnouncement,
  ): Promise<{ announcementId: string }> {
    const title = within(
      input.title,
      "title",
      ANNOUNCEMENT_TITLE.max,
      ANNOUNCEMENT_TITLE.min,
    );
    const body = within(
      input.body,
      "body",
      ANNOUNCEMENT_BODY.max,
      ANNOUNCEMENT_BODY.min,
    );
    if (title === null || body === null) {
      throw new PortalNoticeInputError(
        "a notice needs a title and a body",
        "title",
      );
    }
    if (!NOTICE_SEVERITIES.includes(input.severity)) {
      throw new PortalNoticeInputError("that is not a severity", "severity");
    }
    // An urgent notice is one somebody must have read; the table says so too.
    const requiresAcknowledgment =
      input.severity === "urgent" || input.requiresAcknowledgment;
    if (input.expiresAt !== null && input.expiresAt.getTime() <= Date.now()) {
      throw new PortalNoticeInputError(
        "a notice ends in the future",
        "expiresAt",
      );
    }

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let made: { announcementId: string; organizationId: string }[];
      try {
        made = await tx.$queryRaw`
          insert into public.property_announcements
            (organization_id, property_id, title, body, severity,
             requires_acknowledgment, expires_at)
          select property.organization_id, property.id, ${title}, ${body},
                 ${input.severity}, ${requiresAcknowledgment},
                 ${input.expiresAt}::timestamptz
            from public.properties as property
           where property.id = ${propertyId}::uuid
          returning id as "announcementId", organization_id as "organizationId"
        `;
      } catch (error: unknown) {
        if (raised(error, "42501")) throw new ServiceRequestRefusedError();
        throw error;
      }
      const [row] = made;
      if (!row) throw new ServiceRequestRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: propertyId,
        actorId: userId,
        action: "announcement.published",
        subjectType: "announcement",
        subjectId: row.announcementId,
        context: {
          severity: input.severity,
          requiresAcknowledgment,
        },
      });
      return { announcementId: row.announcementId };
    });
  }

  /** Ends a running notice now. Ending one already over changes nothing and says so. */
  async function endAnnouncement(
    userId: string,
    announcementId: string,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      const ended = await tx.$queryRaw<
        { organizationId: string; propertyId: string }[]
      >`
        update public.property_announcements
           set expires_at = now()
         where id = ${announcementId}::uuid
           and (expires_at is null or expires_at > now())
        returning organization_id as "organizationId",
                  property_id as "propertyId"
      `;
      const [row] = ended;
      if (!row) throw new ServiceRequestRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: row.propertyId,
        actorId: userId,
        action: "announcement.ended",
        subjectType: "announcement",
        subjectId: announcementId,
        context: {},
      });
    });
  }

  async function readPortalInfo(
    userId: string,
    propertyId: string,
  ): Promise<PortalInfoFields> {
    const rows = await withOrganizationContext(
      deps.db,
      { userId },
      (tx) =>
        tx.$queryRaw<PortalInfoFields[]>`
          select wifi_ssid as "wifiSsid", wifi_password as "wifiPassword",
                 front_desk_phone as "frontDeskPhone",
                 emergency_phone as "emergencyPhone",
                 check_in_instructions as "checkInInstructions",
                 house_rules as "houseRules"
            from public.property_portal_info
           where property_id = ${propertyId}::uuid
        `,
    );
    return (
      rows[0] ?? {
        wifiSsid: null,
        wifiPassword: null,
        frontDeskPhone: null,
        emergencyPhone: null,
        checkInInstructions: null,
        houseRules: null,
      }
    );
  }

  /**
   * Sets what the Property tells its Residents, whole: a field left empty is
   * cleared. The Wi-Fi password is a credential shared with every Resident, and
   * is never written to the audit trail; the record names which fields changed.
   */
  async function savePortalInfo(
    userId: string,
    propertyId: string,
    input: PortalInfoFields,
  ): Promise<void> {
    const wifiSsid = within(
      input.wifiSsid,
      "wifiSsid",
      PORTAL_INFO_LIMITS.wifiSsid,
    );
    const wifiPassword =
      input.wifiPassword === null || input.wifiPassword === ""
        ? null
        : within(
            input.wifiPassword,
            "wifiPassword",
            PORTAL_INFO_LIMITS.wifiPassword,
          );
    const frontDeskPhone = within(
      input.frontDeskPhone,
      "frontDeskPhone",
      PORTAL_INFO_LIMITS.frontDeskPhone,
    );
    const emergencyPhone = within(
      input.emergencyPhone,
      "emergencyPhone",
      PORTAL_INFO_LIMITS.emergencyPhone,
    );
    const checkInInstructions = within(
      input.checkInInstructions,
      "checkInInstructions",
      PORTAL_INFO_LIMITS.checkInInstructions,
    );
    const houseRules = within(
      input.houseRules,
      "houseRules",
      PORTAL_INFO_LIMITS.houseRules,
    );

    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      const before = await readPortalInfoWithin(tx, propertyId);
      let saved: { organizationId: string }[];
      try {
        saved = await tx.$queryRaw`
          insert into public.property_portal_info
            (property_id, organization_id, wifi_ssid, wifi_password,
             front_desk_phone, emergency_phone, check_in_instructions,
             house_rules)
          select property.id, property.organization_id, ${wifiSsid},
                 ${wifiPassword}, ${frontDeskPhone}, ${emergencyPhone},
                 ${checkInInstructions}, ${houseRules}
            from public.properties as property
           where property.id = ${propertyId}::uuid
          on conflict (property_id) do update
             set wifi_ssid = excluded.wifi_ssid,
                 wifi_password = excluded.wifi_password,
                 front_desk_phone = excluded.front_desk_phone,
                 emergency_phone = excluded.emergency_phone,
                 check_in_instructions = excluded.check_in_instructions,
                 house_rules = excluded.house_rules
          returning organization_id as "organizationId"
        `;
      } catch (error: unknown) {
        if (raised(error, "42501")) throw new ServiceRequestRefusedError();
        throw error;
      }
      const [row] = saved;
      if (!row) throw new ServiceRequestRefusedError();

      const after = {
        wifiSsid,
        wifiPassword,
        frontDeskPhone,
        emergencyPhone,
        checkInInstructions,
        houseRules,
      };
      const changed = (Object.keys(after) as (keyof PortalInfoFields)[]).filter(
        (key) => (before?.[key] ?? null) !== after[key],
      );
      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: propertyId,
        actorId: userId,
        action: "portal_info.changed",
        subjectType: "property",
        subjectId: propertyId,
        context: { fields: changed },
      });
    });
  }

  return {
    listAnnouncements,
    publishAnnouncement,
    endAnnouncement,
    readPortalInfo,
    savePortalInfo,
  };
}

/** What a request's transaction hands its callback. */
type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

async function readPortalInfoWithin(
  tx: Tx,
  propertyId: string,
): Promise<PortalInfoFields | null> {
  const rows = await tx.$queryRaw<PortalInfoFields[]>`
    select wifi_ssid as "wifiSsid", wifi_password as "wifiPassword",
           front_desk_phone as "frontDeskPhone",
           emergency_phone as "emergencyPhone",
           check_in_instructions as "checkInInstructions",
           house_rules as "houseRules"
      from public.property_portal_info
     where property_id = ${propertyId}::uuid
  `;
  return rows[0] ?? null;
}
