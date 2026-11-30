/**
 * Global search against a real database, as `ranza_app` (WL-S3-*, blueprint 4.6).
 *
 * The palette asks one Property five questions. What these prove is that the
 * answer is never wider than the screens': row-level security bounds the rows
 * by reach, and several of these tables read to anybody who reaches the
 * Property, so the permission has to be asked beside the query. The Folios are
 * the case that matters (`folios_read_accessible_property` asks reach alone):
 * a front desk that may book must not read a bill through the search box.
 *
 * Breaks that were run, and what went red (each applied, shown, run, restored):
 *   finance.manage_folio dropped from the folio search     "is not returned to a front desk clerk who may book" and "... to a technician or to a role with neither work"
 *   the capability gate dropped from the folio search      all three WL-S3-11 tests (Billing off, Entitlement revoked, Subscription lapsed)
 *   the maintenance permission dropped                     WL-S3-14 (a clerk, an accountant and a role with neither read work orders)
 *   likePattern no longer escapes                          "treats % and _ as text, not as wildcards"
 *   the limit removed from the guest search                "returns at most five of a category"
 *
 * Not a break that goes red, and why: removing `escape '\\'` from the ILIKE
 * clauses changes nothing, because backslash is already Postgres's default
 * escape. The clause is there to say so out loud; `likePattern` is what binds.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import { createMaintenanceModule } from "../../packages/ranza/maintenance/src";
import { createReservationsModule } from "../../packages/ranza/reservations/src";
import {
  likePattern,
  searchInTransaction,
  SEARCH_PER_CATEGORY,
  type SearchResults,
} from "../../apps/operator-workspace/src/server/search-queries";
import {
  billingFixtureIds,
  checkInGuest,
  removeBilling,
  seedBilling,
  type BillingFixture,
} from "./billing-fixture";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const reservations = createReservationsModule({ db: prisma });
const maintenance = createMaintenanceModule({ db: prisma });

const fixture: BillingFixture = billingFixtureIds("5e", 8);
const CLERK = "5e000001-0000-4000-8000-000000000041";
const ACCOUNTANT = "5e000001-0000-4000-8000-000000000042";
const TECHNICIAN = "5e000001-0000-4000-8000-000000000043";
const NOBODY = "5e000001-0000-4000-8000-000000000044";
const OUTSIDER_PROPERTY = "5e000003-0000-4000-8000-000000000002";
const allUsers = [
  fixture.managerId,
  fixture.deskId,
  fixture.outsiderId,
  CLERK,
  ACCOUNTANT,
  TECHNICIAN,
  NOBODY,
];

let folioId = "";
let reservationId = "";
let requestId = "";

async function search(
  userId: string,
  text: string,
  propertyId = fixture.propertyId,
): Promise<SearchResults> {
  return withOrganizationContext(prisma, { userId }, (tx) =>
    searchInTransaction(tx, {
      propertyId,
      pattern: likePattern(text),
      locale: "en",
    }),
  );
}

async function role(
  key: string,
  permissions: string[],
  user: string,
): Promise<void> {
  await owner.$executeRawUnsafe(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
     values ($1::uuid, $2, $1::uuid, $2, $3::text[])
     on conflict do nothing`,
    fixture.organizationId,
    key,
    permissions,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope)
     values ($1::uuid, $2::uuid, $3, $1::uuid, 'organization_wide')`,
    fixture.organizationId,
    user,
    key,
  );
}

beforeAll(async () => {
  await seedBilling(owner, fixture, "search");
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1,'search-clerk@example.test'), ($2,'search-accountant@example.test'),
       ($3,'search-technician@example.test'), ($4,'search-nobody@example.test')
     on conflict (id) do nothing`,
    CLERK,
    ACCOUNTANT,
    TECHNICIAN,
    NOBODY,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1::uuid, 'maintenance', 'active') on conflict do nothing`,
    fixture.organizationId,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $2::uuid, 'maintenance', true)
     on conflict (property_id, capability_key) do nothing`,
    fixture.propertyId,
    fixture.organizationId,
  );
  await role("search_clerk", ["front_desk.book"], CLERK);
  await role("search_accountant", ["finance.manage_folio"], ACCOUNTANT);
  await role("search_technician", ["maintenance.report"], TECHNICIAN);
  await role("search_nobody", ["staff.administer"], NOBODY);

  const stay = await checkInGuest(
    owner,
    reservations,
    fixture,
    fixture.unitIds[0]!,
    "Selin Aydoğan Search",
  );
  folioId = stay.folioId;
  reservationId = stay.reservationId;

  // Another Organization's Guest, bill and fault under the same words.
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency)
     values ($1,$2,'Search Other House','Europe/Istanbul','TRY')
     on conflict (id) do nothing`,
    OUTSIDER_PROPERTY,
    fixture.otherOrganizationId,
  );
  await owner.$executeRawUnsafe(
    `insert into public.guests (organization_id, full_name)
     values ($1::uuid, 'Selin Aydoğan Elsewhere')`,
    fixture.otherOrganizationId,
  );

  const [unit] = await owner.$queryRawUnsafe<{ id: string }[]>(
    `select id::text from public.accommodation_units
      where property_id = $1::uuid order by name limit 1`,
    fixture.propertyId,
  );
  const reported = await maintenance.report(fixture.managerId, {
    propertyId: fixture.propertyId,
    unitId: unit?.id ?? null,
    title: "Leaking tap in search room",
    priority: "this_week",
  });
  requestId = reported.requestId;
}, 120_000);

afterAll(async () => {
  await removeBilling(
    owner,
    [fixture.organizationId, fixture.otherOrganizationId],
    allUsers,
  );
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("what the manager finds (WL-S3-09)", () => {
  it("WL-S3-09: finds a Guest, their Reservation, their Folio and the Unit by one word each", async () => {
    const found = await search(fixture.managerId, "Selin");
    expect(found.guests.map((hit) => hit.title)).toEqual([
      "Selin Aydoğan Search",
    ]);
    expect(found.reservations).toHaveLength(1);
    expect(found.reservations[0]?.href).toContain(`open=${reservationId}`);
    expect(found.folios.map((hit) => hit.id)).toEqual([folioId]);
    expect(found.folios[0]?.href).toContain(`folio=${folioId}`);
  });

  it("WL-S3-09: finds the work order by its words and by its number", async () => {
    const byWord = await search(fixture.managerId, "leaking");
    expect(byWord.maintenance.map((hit) => hit.id)).toEqual([requestId]);
    const [row] = await owner.$queryRawUnsafe<{ number: number }[]>(
      `select number from public.maintenance_requests where id = $1::uuid`,
      requestId,
    );
    const byNumber = await search(fixture.managerId, `#${row?.number}`);
    expect(byNumber.maintenance.map((hit) => hit.id)).toEqual([requestId]);
  });

  it("WL-S3-09: finds a Unit by its name", async () => {
    const found = await search(fixture.managerId, "SEAR-10");
    expect(found.units.length).toBeGreaterThan(0);
    expect(found.units[0]?.href).toContain("/rooms?property=");
  });
});

describe("a Folio is only ever read with finance.manage_folio (WL-S3-10)", () => {
  it("WL-S3-10: is not returned to a front desk clerk who may book", async () => {
    const found = await search(CLERK, "Selin");
    expect(found.guests).toHaveLength(1);
    expect(found.reservations).toHaveLength(1);
    expect(found.folios).toEqual([]);
  });

  it("WL-S3-10: is not returned to a technician or to a role with neither work", async () => {
    for (const user of [TECHNICIAN, NOBODY]) {
      const found = await search(user, "Selin");
      expect(found.folios).toEqual([]);
      expect(found.guests).toEqual([]);
      expect(found.reservations).toEqual([]);
    }
  });

  it("WL-S3-10: is returned to a role that holds it, who still sees no Guest", async () => {
    const found = await search(ACCOUNTANT, "Selin");
    expect(found.folios.map((hit) => hit.id)).toEqual([folioId]);
    expect(found.guests).toEqual([]);
    expect(found.reservations).toEqual([]);
  });

  it("WL-S3-10: is searched under the reference and the label as well as the name", async () => {
    const [row] = await owner.$queryRawUnsafe<{ reference: string }[]>(
      `select reference from public.reservations where id = $1::uuid`,
      reservationId,
    );
    const byReference = await search(ACCOUNTANT, row!.reference);
    expect(byReference.folios.map((hit) => hit.id)).toEqual([folioId]);
    const byLabel = await search(ACCOUNTANT, "Primary");
    expect(byLabel.folios.map((hit) => hit.id)).toContain(folioId);
  });
});

describe("the gates beside the permission (WL-S3-11)", () => {
  it("WL-S3-11: returns no Folios when the Property does not have Billing switched on", async () => {
    await owner.$executeRawUnsafe(
      `update public.property_capabilities set enabled = false
        where property_id = $1::uuid and capability_key = 'finance'`,
      fixture.propertyId,
    );
    try {
      const found = await search(fixture.managerId, "Selin");
      expect(found.folios).toEqual([]);
      expect(found.guests).toHaveLength(1);
    } finally {
      await owner.$executeRawUnsafe(
        `update public.property_capabilities set enabled = true
          where property_id = $1::uuid and capability_key = 'finance'`,
        fixture.propertyId,
      );
    }
  });

  it("WL-S3-11: returns no Folios once the Entitlement is revoked", async () => {
    await owner.$executeRawUnsafe(
      `update public.entitlements set status = 'revoked'
        where organization_id = $1::uuid and module_key = 'billing_folios'`,
      fixture.organizationId,
    );
    try {
      const found = await search(fixture.managerId, "Selin");
      expect(found.folios).toEqual([]);
    } finally {
      await owner.$executeRawUnsafe(
        `update public.entitlements set status = 'active'
          where organization_id = $1::uuid and module_key = 'billing_folios'`,
        fixture.organizationId,
      );
    }
  });

  it("WL-S3-11: returns nothing for any category when the Subscription has lapsed", async () => {
    await owner.$executeRawUnsafe(
      `update public.subscriptions set status = 'cancelled' where organization_id = $1::uuid`,
      fixture.organizationId,
    );
    try {
      const found = await search(fixture.managerId, "Selin");
      expect(Object.values(found).flat()).toEqual([]);
    } finally {
      await owner.$executeRawUnsafe(
        `update public.subscriptions set status = 'active' where organization_id = $1::uuid`,
        fixture.organizationId,
      );
    }
  });
});

describe("maintenance is read with a maintenance permission (WL-S3-14)", () => {
  it("WL-S3-14: is returned to the technician and to nobody without one", async () => {
    expect(
      (await search(TECHNICIAN, "leaking")).maintenance.map((hit) => hit.id),
    ).toEqual([requestId]);
    for (const user of [CLERK, ACCOUNTANT, NOBODY]) {
      expect((await search(user, "leaking")).maintenance).toEqual([]);
    }
  });
});

describe("no Organization sees another's (WL-S3-15)", () => {
  it("WL-S3-15: never returns the other Organization's Guest to this Organization's manager", async () => {
    const found = await search(fixture.managerId, "Elsewhere");
    expect(Object.values(found).flat()).toEqual([]);
  });

  it("WL-S3-15: answers a Property out of reach with nothing in every category", async () => {
    const found = await search(fixture.managerId, "Selin", OUTSIDER_PROPERTY);
    expect(Object.values(found).flat()).toEqual([]);
    const reverse = await search(
      fixture.outsiderId,
      "Selin",
      fixture.propertyId,
    );
    expect(Object.values(reverse).flat()).toEqual([]);
  });

  it("WL-S3-15: answers the other Organization's manager from their own side only", async () => {
    const found = await search(
      fixture.outsiderId,
      "Elsewhere",
      OUTSIDER_PROPERTY,
    );
    // They hold the manager role but the Organization bought no capability at
    // this Property, so even their own Guest is withheld: the gates apply to
    // everyone.
    expect(found.folios).toEqual([]);
  });
});

describe("the cap and the pattern (WL-S3-16, WL-S3-17)", () => {
  it("WL-S3-16: returns at most five of a category, however many match", async () => {
    await owner.$executeRawUnsafe(
      `insert into public.guests (organization_id, full_name)
       select $1::uuid, 'Capped Person ' || n from generate_series(1, 8) as n`,
      fixture.organizationId,
    );
    const found = await search(fixture.managerId, "Capped Person");
    expect(found.guests).toHaveLength(SEARCH_PER_CATEGORY);
  });

  it("WL-S3-17: treats % and _ as text, not as wildcards", async () => {
    await owner.$executeRawUnsafe(
      `insert into public.guests (organization_id, full_name)
       values ($1::uuid, 'Hundred 100% Guest'), ($1::uuid, 'Hundred 1000 Guest')`,
      fixture.organizationId,
    );
    const percent = await search(fixture.managerId, "100%");
    expect(percent.guests.map((hit) => hit.title)).toEqual([
      "Hundred 100% Guest",
    ]);
    const underscore = await search(fixture.managerId, "Hundred_1");
    expect(underscore.guests).toEqual([]);
    const backslash = await search(fixture.managerId, "\\");
    expect(backslash.guests).toEqual([]);
  });

  it("WL-S3-17: does not read a search as SQL", async () => {
    const found = await search(
      fixture.managerId,
      "'; drop table public.guests; --",
    );
    expect(Object.values(found).flat()).toEqual([]);
    const still = await search(fixture.managerId, "Selin");
    expect(still.guests).toHaveLength(1);
  });
});
