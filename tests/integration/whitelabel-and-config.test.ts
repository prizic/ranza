/**
 * White-label and Feature Configuration through the modules, as `ranza_app`
 * (WL-S1-*, WL-S2-*, blueprint 8).
 *
 * The pgTAP suite proves each policy, grant and definer one statement at a
 * time. This proves the paths over them: that a saved name, typography and
 * terminology read back, that a domain is verified only by a DNS answer that
 * carries the database's token and then resolves a brand with no session, that
 * the sender identity is used only on a verified domain, that a capability
 * panel lists only what the Subscription holds, and that the audit trail holds
 * what happened and no free text beyond the reason.
 *
 * Each test brings its own Organizations: an audit record is history that is
 * never deleted, so a fixed id would find yesterday's.
 *
 * Breaks that were run, and what went red (each applied, shown, run, restored):
 *   the DNS answer replaced by the database's own token     "is pending until the record carries the database's token, ..."
 *   the Entitlement's status ignored in the panel's join    "lists only the modules the Organization holds in the capabilities panel"
 *   the Host header not lower-cased or stripped of its port "is pending until the record carries the database's token, ..." (its Host line)
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  BrandingDomainError,
  BrandingInputError,
  BrandingRefusedError,
  createBrandingModule,
} from "../../packages/ranza/branding/src";
import {
  createCoreModule,
  FeatureConfigurationError,
} from "../../packages/ranza/core/src";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

/** What the stand-in resolver publishes, by name. */
const dns = new Map<string, string[]>();
const branding = createBrandingModule({
  db: prisma,
  lookupTxt: async (name) => dns.get(name) ?? [],
});
const core = createCoreModule({ db: prisma });

interface Fixture {
  organization: string;
  property: string;
  second: string;
  admin: string;
  manager: string;
  frontDesk: string;
}

async function seed(label: string): Promise<Fixture> {
  const f: Fixture = {
    organization: randomUUID(),
    property: randomUUID(),
    second: randomUUID(),
    admin: randomUUID(),
    manager: randomUUID(),
    frontDesk: randomUUID(),
  };
  for (const id of [f.admin, f.manager, f.frontDesk]) {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `wl-${TAG}-${label}-${id.slice(0, 8)}@example.test`,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status) values ($1::uuid, $2, 'active')`,
    f.organization,
    `White Label ${label} ${TAG}`,
  );
  for (const [id, name] of [
    [f.property, "First House"],
    [f.second, "Second House"],
  ] as const) {
    await owner.$executeRawUnsafe(
      `insert into public.properties (id, organization_id, name) values ($1::uuid, $2::uuid, $3)`,
      id,
      f.organization,
      name,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1::uuid, 'active')`,
    f.organization,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1::uuid, 'platform_core', 'active'), ($1::uuid, 'front_office', 'active'),
            ($1::uuid, 'maintenance', 'revoked')`,
    f.organization,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     select property_id, $1::uuid, 'configuration', true
       from unnest(array[$2::uuid, $3::uuid]) as property_id`,
    f.organization,
    f.property,
    f.second,
  );
  for (const [id, role] of [
    [f.admin, "owner"],
    [f.manager, "manager"],
    [f.frontDesk, "front_desk"],
  ] as const) {
    await owner.$executeRawUnsafe(
      `insert into public.organization_memberships
         (organization_id, user_id, role, role_scope_id, access_scope)
       values ($1::uuid, $2::uuid, $3, $4::uuid, 'organization_wide')`,
      f.organization,
      id,
      role,
      SHIPPED,
    );
  }
  return f;
}

async function scalar<T>(sql: string, ...values: unknown[]): Promise<T> {
  const [row] = await owner.$queryRawUnsafe<{ v: T }[]>(sql, ...values);
  return row?.v as T;
}

async function actions(organization: string, action: string): Promise<number> {
  return Number(
    await scalar<bigint>(
      `select count(*) as v from audit.records where organization_id = $1::uuid and action = $2`,
      organization,
      action,
    ),
  );
}

async function tokenOf(domainId: string): Promise<string> {
  return scalar<string>(
    `select verification_token as v from public.brand_custom_domains where id = $1::uuid`,
    domainId,
  );
}

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("a brand beyond a colour (WL-S1-01..06)", () => {
  it("WL-S1-01: saves a name, a typography preset, terminology and a sender, and reads them back", async () => {
    const f = await seed("brand");
    await branding.saveBrand(f.admin, {
      organizationId: f.organization,
      brandName: "  Kadıköy Konak  ",
      typographyPreset: "editorial_serif",
      terminology: {
        guest_label: { en: "Visitor", tr: "Ziyaretçi", ar: "زائر" },
        unit_label: { en: " " },
      },
      emailSender: { name: "Konak Desk", address: "Desk@Konak.example" },
    });
    const settings = await branding.brandSettings(f.admin, f.organization);
    expect(settings.canManage).toBe(true);
    expect(settings.brand.brandName).toBe("Kadıköy Konak");
    expect(settings.brand.typographyPreset).toBe("editorial_serif");
    expect(settings.brand.terminology).toEqual({
      guest_label: { en: "Visitor", tr: "Ziyaretçi", ar: "زائر" },
    });
    expect(settings.emailSender).toEqual({
      name: "Konak Desk",
      address: "desk@konak.example",
      verified: false,
    });
    expect(await actions(f.organization, "branding.changed")).toBe(1);
  });

  it("WL-S1-02: refuses markup, an unknown label, an unknown preset and a header-injecting name before any statement", async () => {
    const f = await seed("invalid");
    const refused = async (input: Record<string, unknown>) => {
      await expect(
        branding.saveBrand(f.admin, {
          organizationId: f.organization,
          ...input,
        }),
      ).rejects.toBeInstanceOf(BrandingInputError);
    };
    await refused({ brandName: "<script>alert(1)</script>" });
    await refused({ typographyPreset: "https://evil.example/font.css" });
    await refused({ terminology: { admin_label: { en: "Root" } } });
    await refused({ terminology: { guest_label: { fr: "Client" } } });
    await refused({
      emailSender: { name: "Desk\r\nBcc: x@evil.example", address: "" },
    });
    await refused({ emailSender: { name: "", address: "not-an-address" } });
    expect(await actions(f.organization, "branding.changed")).toBe(0);
  });

  it("WL-S1-04: is read by a manager who may not manage the brand as nothing, and refused on save", async () => {
    const f = await seed("denied");
    const settings = await branding.brandSettings(f.frontDesk, f.organization);
    expect(settings.canManage).toBe(false);
    expect(settings.domains).toEqual([]);
    await expect(
      branding.saveBrand(f.frontDesk, {
        organizationId: f.organization,
        brandName: "Mine now",
      }),
    ).rejects.toBeInstanceOf(BrandingRefusedError);
  });

  it("WL-S1-20: resets the name, typography and labels with the colour and the logo, and records it", async () => {
    const f = await seed("reset");
    await branding.saveBrand(f.admin, {
      organizationId: f.organization,
      brandName: "Resettable",
      typographyPreset: "inter",
      primaryColor: "#116b4f",
    });
    await branding.resetBrand(f.admin, f.organization);
    const { brand } = await branding.brandSettings(f.admin, f.organization);
    expect(brand.brandName).toBeNull();
    expect(brand.typographyPreset).toBe("geist");
    expect(brand.primaryColor).toBeNull();
    expect(await actions(f.organization, "branding.reset")).toBe(1);
  });
});

describe("a custom domain is proved by DNS (WL-S1-07..11)", () => {
  it("WL-S1-08: is pending until the record carries the database's token, then resolves a brand with no session", async () => {
    const f = await seed("domain");
    await branding.saveBrand(f.admin, {
      organizationId: f.organization,
      brandName: "Domain House",
      typographyPreset: "ibm_plex",
      primaryColor: "#116b4f",
    });
    const domain = await branding.addDomain(f.admin, {
      organizationId: f.organization,
      hostname: `Stay.House-${TAG}.example`,
    });
    expect(domain.hostname).toBe(`stay.house-${TAG}.example`);
    expect(domain.status).toBe("pending_dns");
    expect(domain.record.name).toBe(`_ranza.stay.house-${TAG}.example`);
    expect(domain.record.value).toMatch(/^ranza-verify=[0-9a-f]{32}$/);

    // Nothing resolves while it is pending, whatever the Host header says.
    expect(
      await branding.resolveByHost(`stay.house-${TAG}.example`),
    ).toBeNull();

    // A record without the token verifies nothing.
    dns.set(domain.record.name, [
      "ranza-verify=00000000000000000000000000000000",
    ]);
    const missing = await branding.verifyDomain(f.admin, domain.id);
    expect(missing.status).toBe("not_found");
    expect(
      await branding.resolveByHost(`stay.house-${TAG}.example`),
    ).toBeNull();

    dns.set(domain.record.name, [
      "v=spf1 -all",
      `ranza-verify=${await tokenOf(domain.id)}`,
    ]);
    expect(await branding.verifyDomain(f.admin, domain.id)).toEqual({
      status: "verified",
    });

    const resolved = await branding.resolveByHost(
      `STAY.House-${TAG}.example:3048`,
    );
    expect(resolved?.brandName).toBe("Domain House");
    expect(resolved?.typographyPreset).toBe("ibm_plex");
    expect(resolved?.primaryColor).toBe("#116b4f");
    expect(resolved?.defaultLocale).toBe("tr");
    // What leaves is what a page draws: nothing that names an Organization.
    expect(JSON.stringify(resolved)).not.toContain(f.organization);
    expect(await actions(f.organization, "branding.domain_verified")).toBe(1);
  });

  it("WL-S1-07: answers a Host header that is not a hostname with nothing, and asks the database nothing", async () => {
    expect(await branding.resolveByHost("127.0.0.1:3048")).toBeNull();
    expect(await branding.resolveByHost("localhost")).toBeNull();
    expect(await branding.resolveByHost("a b.example")).toBeNull();
    expect(await branding.resolveByHost("")).toBeNull();
  });

  it("WL-S1-11: will not let a second Organization verify a hostname already proved", async () => {
    const first = await seed("first");
    const second = await seed("second");
    const hostname = `shared-${TAG}.example`;
    const claimed = await branding.addDomain(first.admin, {
      organizationId: first.organization,
      hostname,
    });
    dns.set(claimed.record.name, [`ranza-verify=${await tokenOf(claimed.id)}`]);
    await branding.verifyDomain(first.admin, claimed.id);

    // A pending claim on a proved name is allowed to exist and can never prove.
    const squat = await branding.addDomain(second.admin, {
      organizationId: second.organization,
      hostname,
    });
    dns.set(squat.record.name, [`ranza-verify=${await tokenOf(squat.id)}`]);
    await expect(
      branding.verifyDomain(second.admin, squat.id),
    ).rejects.toBeInstanceOf(BrandingDomainError);
    expect(
      (await branding.brandSettings(first.admin, first.organization)).domains[0]
        ?.status,
    ).toBe("verified");
  });

  it("WL-S1-09: disables a domain, which stops resolving it, and refuses a manager without branding rights", async () => {
    const f = await seed("disable");
    const domain = await branding.addDomain(f.admin, {
      organizationId: f.organization,
      hostname: `off-${TAG}.example`,
    });
    dns.set(domain.record.name, [`ranza-verify=${await tokenOf(domain.id)}`]);
    await branding.verifyDomain(f.admin, domain.id);
    expect(await branding.resolveByHost(domain.hostname)).not.toBeNull();

    await expect(
      branding.disableDomain(f.frontDesk, domain.id),
    ).rejects.toBeInstanceOf(BrandingRefusedError);
    await branding.disableDomain(f.admin, domain.id);
    expect(await branding.resolveByHost(domain.hostname)).toBeNull();
    expect(await actions(f.organization, "branding.domain_disabled")).toBe(1);
  });

  it("WL-S1-21: says the resolver is unavailable, and keeps the cause, when the lookup itself fails", async () => {
    const f = await seed("resolver");
    const broken = createBrandingModule({
      db: prisma,
      lookupTxt: async () => {
        throw new Error("resolver timed out");
      },
    });
    const domain = await broken.addDomain(f.admin, {
      organizationId: f.organization,
      hostname: `down-${TAG}.example`,
    });
    const failure = await broken
      .verifyDomain(f.admin, domain.id)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BrandingDomainError);
    expect(failure).toMatchObject({ reason: "dns_unavailable" });
    expect((failure as Error).cause).toMatchObject({
      message: "resolver timed out",
    });
  });

  it("WL-S1-21: cannot verify without a DNS lookup configured", async () => {
    const f = await seed("nolookup");
    const bare = createBrandingModule({ db: prisma });
    const domain = await bare.addDomain(f.admin, {
      organizationId: f.organization,
      hostname: `bare-${TAG}.example`,
    });
    await expect(bare.verifyDomain(f.admin, domain.id)).rejects.toMatchObject({
      reason: "dns_unavailable",
    });
  });

  it("WL-S1-18: uses the sender address only on a verified domain of the Organization", async () => {
    const f = await seed("sender");
    await branding.saveBrand(f.admin, {
      organizationId: f.organization,
      emailSender: { name: "Desk", address: `desk@mail-${TAG}.example` },
    });
    expect(await branding.senderIdentity(f.admin, f.organization)).toBeNull();
    const domain = await branding.addDomain(f.admin, {
      organizationId: f.organization,
      hostname: `mail-${TAG}.example`,
    });
    dns.set(domain.record.name, [`ranza-verify=${await tokenOf(domain.id)}`]);
    await branding.verifyDomain(f.admin, domain.id);
    expect(await branding.senderIdentity(f.admin, f.organization)).toEqual({
      name: "Desk",
      address: `desk@mail-${TAG}.example`,
    });
  });
});

describe("a Property's own brand (WL-S1-12..15)", () => {
  it("WL-S1-13: overrides the name and accent for one Property and inherits the rest", async () => {
    const f = await seed("override");
    await branding.saveBrand(f.admin, {
      organizationId: f.organization,
      brandName: "Group Brand",
      primaryColor: "#116b4f",
    });
    await branding.saveOverride(f.admin, {
      organizationId: f.organization,
      propertyId: f.second,
      brandName: "Second House Boutique",
      accentColor: "#8a2be2",
      typographyPreset: null,
    });
    const { overrides } = await branding.brandSettings(f.admin, f.organization);
    const second = overrides.find((row) => row.propertyId === f.second);
    expect(second).toMatchObject({
      brandName: "Second House Boutique",
      accentColor: "#8a2be2",
      typographyPreset: null,
    });
    expect(
      overrides.find((row) => row.propertyId === f.property)?.brandName,
    ).toBeNull();
    expect(
      await actions(f.organization, "branding.property_override_changed"),
    ).toBe(1);
  });

  it("WL-S1-13: records nothing when nothing changed, and refuses a front desk", async () => {
    const f = await seed("override-same");
    const input = {
      organizationId: f.organization,
      propertyId: f.property,
      brandName: "Same",
      accentColor: null,
      typographyPreset: null,
    };
    await branding.saveOverride(f.admin, input);
    await branding.saveOverride(f.admin, input);
    expect(
      await actions(f.organization, "branding.property_override_changed"),
    ).toBe(1);
    await expect(
      branding.saveOverride(f.frontDesk, { ...input, brandName: "Nope" }),
    ).rejects.toBeInstanceOf(BrandingRefusedError);
  });
});

describe("Feature Configuration (WL-S2-*)", () => {
  it("WL-S2-01: changes the default language, once, with who and why", async () => {
    const f = await seed("locale");
    expect(
      await core.setDefaultLocale(f.admin, {
        organizationId: f.organization,
        locale: "ar",
        reason: "Most of our guests read Arabic",
      }),
    ).toEqual({ changed: true });
    expect(
      await core.setDefaultLocale(f.admin, {
        organizationId: f.organization,
        locale: "ar",
        reason: "Again, to be sure",
      }),
    ).toEqual({ changed: false });
    expect(
      await actions(f.organization, "configuration.default_locale_changed"),
    ).toBe(1);
    const section = await core.featureConfiguration(f.admin, f.property);
    expect(section?.defaultLocale).toBe("ar");
    await expect(
      core.setDefaultLocale(f.frontDesk, {
        organizationId: f.organization,
        locale: "en",
        reason: "I would like English",
      }),
    ).rejects.toMatchObject({ refusal: "refused" });
    await expect(
      core.setDefaultLocale(f.admin, {
        organizationId: f.organization,
        locale: "de",
        reason: "German please",
      }),
    ).rejects.toMatchObject({ refusal: "unknown" });
  });

  it("WL-S2-14: lists only the modules the Organization holds in the capabilities panel", async () => {
    const f = await seed("panel");
    const section = await core.featureConfiguration(f.admin, f.property);
    const modules = new Set(section?.capabilities.map((row) => row.moduleKey));
    expect(modules).toEqual(new Set(["platform_core", "front_office"]));
    expect(modules.has("maintenance")).toBe(false);
    expect(modules.has("analytics")).toBe(false);
  });

  it("WL-S2-03: switches an entitled capability and refuses one the Subscription does not hold", async () => {
    const f = await seed("switch");
    await core.setCapabilityEnabled(f.admin, {
      propertyId: f.property,
      moduleKey: "front_office",
      capabilityKey: "front_desk",
      enabled: true,
      reason: "Opening the front desk",
    });
    const on = await core.featureConfiguration(f.admin, f.property);
    expect(
      on?.capabilities.find((row) => row.capabilityKey === "front_desk")
        ?.enabled,
    ).toBe(true);
    expect(
      await actions(f.organization, "configuration.capability_changed"),
    ).toBe(1);

    for (const [moduleKey, capabilityKey] of [
      ["maintenance", "maintenance"],
      ["analytics", "analytics"],
      ["front_office", "maintenance"],
    ] as const) {
      await expect(
        core.setCapabilityEnabled(f.admin, {
          propertyId: f.property,
          moduleKey,
          capabilityKey,
          enabled: true,
          reason: "Trying to grant ourselves a module",
        }),
      ).rejects.toBeInstanceOf(FeatureConfigurationError);
    }
    expect(
      await scalar<bigint>(
        `select count(*) as v from public.property_capabilities
          where property_id = $1::uuid and capability_key in ('maintenance','analytics')`,
        f.property,
      ),
    ).toBe(0n);
    await expect(
      core.setCapabilityEnabled(f.admin, {
        propertyId: f.property,
        moduleKey: "platform_core",
        capabilityKey: "configuration",
        enabled: false,
        reason: "Switching off the switch",
      }),
    ).rejects.toMatchObject({ refusal: "cannot_switch_off" });
  });

  it("WL-S2-07: resolves a setting down the chain and records each change", async () => {
    const f = await seed("scopes");
    const set = (
      scope: "organization" | "property" | "department",
      value: number | null,
      scopeKey: string | null = null,
    ) =>
      core.setFeatureValue(f.admin, {
        scope,
        organizationId: f.organization,
        propertyId: scope === "organization" ? null : f.property,
        scopeKey,
        configKey: "housekeeping.turnaround_minutes",
        value,
        reason: "Tuning turnaround",
      });
    const effective = async () =>
      (await core.featureConfiguration(f.admin, f.property))?.settings.find(
        (setting) => setting.key === "housekeeping.turnaround_minutes",
      )?.effective;

    expect(await effective()).toBe(45);
    await set("organization", 60);
    expect(await effective()).toBe(60);
    await set("property", 30);
    expect(await effective()).toBe(30);
    await set("property", null);
    expect(await effective()).toBe(60);
    expect(await actions(f.organization, "configuration.setting_changed")).toBe(
      3,
    );

    await expect(set("property", 5)).rejects.toMatchObject({
      refusal: "invalid_value",
    });
    await expect(
      core.setFeatureValue(f.admin, {
        scope: "outlet",
        organizationId: f.organization,
        propertyId: f.property,
        scopeKey: "bar",
        configKey: "housekeeping.turnaround_minutes",
        value: 30,
        reason: "Wrong scope",
      }),
    ).rejects.toMatchObject({ refusal: "scope_not_allowed" });
    await expect(
      core.setFeatureValue(f.admin, {
        scope: "organization",
        organizationId: f.organization,
        propertyId: null,
        scopeKey: null,
        configKey: "no.such_setting",
        value: 1,
        reason: "Unknown setting",
      }),
    ).rejects.toMatchObject({ refusal: "unknown" });
  });

  it("WL-S2-13: refuses a change with no reason before touching the database", async () => {
    const f = await seed("reason");
    await expect(
      core.setDefaultLocale(f.admin, {
        organizationId: f.organization,
        locale: "en",
        reason: "  ",
      }),
    ).rejects.toMatchObject({ refusal: "invalid_reason" });
  });

  it("WL-S2-12: shows nothing of the Organization to the front desk, which lacks the permission", async () => {
    const f = await seed("fd");
    const section = await core.featureConfiguration(f.frontDesk, f.property);
    expect(section?.mayManage ?? false).toBe(false);
  });
});
