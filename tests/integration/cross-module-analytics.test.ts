/**
 * What the other departments say beside an analytics report, against a real
 * database (ADR 0080, docs/features/crm). Every reading here is
 * `buildCrossModuleReport` run as `ranza_app` under the policies, beside the
 * real `getWindowReport` it is a companion to, so that "the categories add up
 * to the revenue" is checked against the engine's own headline and not a
 * restatement of it.
 *
 * The housekeeping board and the HR module are the module's own and are covered
 * by their own suites; here they are ports answered by fixtures, and the claim
 * tested is that a viewer's gate is asked and a refusal is `denied`, not zero.
 *
 * Fixtures date from each Property's own today (`app.property_today`) and are
 * new every run: a closed day cannot be deleted.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";

const holder = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({ db: holder.db }),
}));

import {
  getMonthReport,
  getWindowReport,
} from "../../apps/operator-workspace/src/server/analytics";
import {
  buildCrossModuleReport,
  type CrossModulePorts,
  type CrossModuleReport,
} from "../../apps/operator-workspace/src/server/analytics-cross-module";
import { analyticsCsv } from "../../apps/operator-workspace/src/server/analytics-csv";
import {
  addDays,
  monthOf,
  monthStart,
  shiftMonth,
} from "../../apps/operator-workspace/src/server/analytics-months";

const ORG = "ae100002-0000-4000-8000-000000000001";
const OTHER_ORG = "ae100002-0000-4000-8000-000000000002";
const MANAGER = "ae100001-0000-4000-8000-000000000001";
const FINANCE = "ae100001-0000-4000-8000-000000000002";
const ASSIGNED = "ae100001-0000-4000-8000-000000000003";
const HOUSEKEEPER = "ae100001-0000-4000-8000-000000000004";
const OUTSIDER = "ae100001-0000-4000-8000-000000000005";

const BUDGET_MS = 120_000;
const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
holder.db = prisma;

type Owner = Pick<typeof owner, "$executeRawUnsafe" | "$queryRawUnsafe">;

interface World {
  property: string;
  today: string;
  /** Another Property of the same Organization, with its own feedback. */
  elsewhere: string;
}

let world: World;

const run = (sql: string, ...values: unknown[]) =>
  owner.$executeRawUnsafe(sql, ...values);

async function inReplica<T>(work: (tx: Owner) => Promise<T>): Promise<T> {
  return owner.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(
        "set local session_replication_role = replica",
      );
      return work(tx);
    },
    { timeout: BUDGET_MS, maxWait: BUDGET_MS },
  );
}

async function seedWorld(): Promise<void> {
  await run(
    `insert into public.users (id, email) values
       ($1, 'xm-manager@example.test'), ($2, 'xm-finance@example.test'),
       ($3, 'xm-assigned@example.test'), ($4, 'xm-housekeeper@example.test'),
       ($5, 'xm-outsider@example.test') on conflict (id) do nothing`,
    MANAGER,
    FINANCE,
    ASSIGNED,
    HOUSEKEEPER,
    OUTSIDER,
  );
  await run(
    `insert into public.organizations (id, name, status) values
       ($1, 'Cross-module Analytics', 'active'), ($2, 'Cross-module Elsewhere', 'active')
     on conflict (id) do nothing`,
    ORG,
    OTHER_ORG,
  );
  for (const org of [ORG, OTHER_ORG]) {
    await run(
      `insert into public.subscriptions (organization_id, status) values ($1, 'active')
       on conflict (organization_id) do nothing`,
      org,
    );
    for (const moduleKey of ["analytics", "crm", "maintenance"]) {
      await run(
        `insert into public.entitlements (organization_id, module_key, status)
         values ($1::uuid, $2, 'active') on conflict (organization_id, module_key) do nothing`,
        org,
        moduleKey,
      );
    }
  }
  await run(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1, $3, 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($1, $4, 'finance', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($1, $5, 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
       ($1, $6, 'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($2, $7, 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    OTHER_ORG,
    MANAGER,
    FINANCE,
    ASSIGNED,
    HOUSEKEEPER,
    OUTSIDER,
  );
}

async function newProperty(
  capabilities: readonly string[] = ["analytics", "crm", "maintenance"],
): Promise<{ id: string; today: string }> {
  const id = randomUUID();
  await run(
    `insert into public.properties (id, organization_id, name, timezone, currency, business_date_cutoff)
     values ($1::uuid, $2::uuid, 'Cross ' || left($1::text, 8), 'Europe/Istanbul', 'TRY', '04:00'::time)`,
    id,
    ORG,
  );
  for (const capability of capabilities) {
    await run(
      `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
       values ($1::uuid, $2::uuid, $3, true)`,
      id,
      ORG,
      capability,
    );
  }
  const [row] = await owner.$queryRawUnsafe<{ today: string }[]>(
    `select to_char(app.property_today($1::uuid), 'YYYY-MM-DD') as today`,
    id,
  );
  return { id, today: row!.today };
}

async function addUnit(
  propertyId: string,
  name: string,
  kind: { parentId?: string; unitType?: "room" | "bed" } = {},
): Promise<string> {
  const id = randomUUID();
  const unitType = kind.unitType ?? "room";
  await run(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity, created_at, parent_id, parent_unit_type)
     values ($1::uuid, $2::uuid, $3::uuid, $4, $5, case when $5 = 'bed' then 1 else 2 end,
             now() - interval '100 days', $6::uuid, case when $6::uuid is null then null else 'room' end)`,
    id,
    propertyId,
    ORG,
    name,
    unitType,
    kind.parentId ?? null,
  );
  return id;
}

async function addGuest(name: string, mergedInto?: string): Promise<string> {
  const id = randomUUID();
  await run(
    `insert into public.guests (id, organization_id, full_name, merged_into_guest_id)
     values ($1::uuid, $2::uuid, $3, $4::uuid)`,
    id,
    ORG,
    name,
    mergedInto ?? null,
  );
  return id;
}

/** An arrival: a reservation, its Stay, and a folio, `day` business days from today. */
async function addArrival(
  tx: Owner,
  input: {
    guestId: string;
    unitId: string;
    from: string;
    to: string;
    groupId?: string;
  },
): Promise<{ stayId: string; folioId: string }> {
  const reservationId = randomUUID();
  await tx.$executeRawUnsafe(
    `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id, booking_group_id,
        stay_type, status, starts_on, ends_on, reference, nightly_rate_minor, rate_currency)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, 'guest', 'checked_out',
             $7::date, $8::date, $9, 10000, 'TRY')`,
    reservationId,
    ORG,
    world.property,
    input.unitId,
    input.guestId,
    input.groupId ?? null,
    input.from,
    input.to,
    `X${reservationId.replaceAll("-", "").slice(0, 6).toUpperCase()}`,
  );
  const stayId = randomUUID();
  await tx.$executeRawUnsafe(
    `insert into public.stays
       (id, organization_id, property_id, accommodation_unit_id, stay_type, status,
        starts_on, ends_on, departed_at, reservation_id)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'guest', 'departed', $5::date, $6::date,
             ($6::date + time '12:00') at time zone 'Europe/Istanbul', $7::uuid)`,
    stayId,
    ORG,
    world.property,
    input.unitId,
    input.from,
    input.to,
    reservationId,
  );
  const folioId = randomUUID();
  await tx.$executeRawUnsafe(
    `insert into public.folios (id, organization_id, property_id, stay_id, currency)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'TRY')`,
    folioId,
    ORG,
    world.property,
    stayId,
  );
  return { stayId, folioId };
}

async function addLine(
  tx: Owner,
  folioId: string,
  line: {
    type: "charge" | "reversal";
    amount: number;
    category?: string;
    night?: string;
    at?: [date: string, time: string];
    reverses?: string;
  },
): Promise<string> {
  const id = randomUUID();
  await tx.$executeRawUnsafe(
    `insert into public.folio_lines
       (id, organization_id, property_id, folio_id, line_type, description, amount_minor,
        reverses_line_id, source, business_date, charge_category, posted_at)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 'fixture', $6::bigint, $7::uuid,
             case when $8::date is null then null else 'room_night' end, $8::date, $9,
             case when $10::date is null then now()
                  else ($10::date + $11::time) at time zone 'Europe/Istanbul' end)`,
    id,
    ORG,
    world.property,
    folioId,
    line.type,
    line.amount,
    line.reverses ?? null,
    line.night ?? null,
    line.category ?? null,
    line.at?.[0] ?? null,
    line.at?.[1] ?? null,
  );
  return id;
}

async function addAccount(
  name: string,
  type: string,
  links: { guestId?: string; groupId?: string },
): Promise<void> {
  const id = randomUUID();
  await run(
    `insert into public.crm_accounts (id, organization_id, account_type, name, created_by)
     values ($1::uuid, $2::uuid, $3, $4, $5::uuid)`,
    id,
    ORG,
    type,
    `${name} ${id.slice(0, 8)}`,
    MANAGER,
  );
  if (links.guestId) {
    await run(
      `insert into public.crm_account_guests (organization_id, account_id, guest_id, created_by)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid)`,
      ORG,
      id,
      links.guestId,
      MANAGER,
    );
  }
  if (links.groupId) {
    await run(
      `insert into public.crm_account_booking_groups
         (organization_id, property_id, account_id, booking_group_id, created_by)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid)`,
      ORG,
      world.property,
      id,
      links.groupId,
      MANAGER,
    );
  }
}

async function addHold(
  unitId: string,
  from: string,
  returnedOn: string | null,
): Promise<void> {
  const request = randomUUID();
  await inReplica((tx) =>
    tx.$executeRawUnsafe(
      `insert into public.maintenance_requests
         (id, organization_id, property_id, number, title, accommodation_unit_id, status, reported_by)
       values ($1::uuid, $2::uuid, $3::uuid,
               (select coalesce(max(number), 0) + 1 from public.maintenance_requests where property_id = $3::uuid),
               'Fixture', $4::uuid, 'in_progress', $5::uuid)`,
      request,
      ORG,
      world.property,
      unitId,
      MANAGER,
    ),
  );
  await inReplica((tx) =>
    tx.$executeRawUnsafe(
      `insert into public.maintenance_unit_holds
         (request_id, organization_id, property_id, since, taken_by, returned_at, returned_by, returned_as)
       values ($1::uuid, $2::uuid, $3::uuid,
               ($4::date + time '12:00') at time zone 'Europe/Istanbul', $5::uuid,
               case when $6::date is null then null
                    else ($6::date + time '12:00') at time zone 'Europe/Istanbul' end,
               case when $6::date is null then null else $5::uuid end,
               case when $6::date is null then null else 'clean' end)`,
      request,
      ORG,
      world.property,
      from,
      MANAGER,
      returnedOn,
    ),
  );
}

async function addFeedback(
  propertyId: string,
  rating: number,
  on: string,
  answered = false,
): Promise<void> {
  await inReplica((tx) =>
    tx.$executeRawUnsafe(
      `insert into public.crm_feedback
         (organization_id, property_id, rating, category, recorded_by, created_at, response, responded_by, responded_at)
       values ($1::uuid, $2::uuid, $3, 'overall', $4::uuid,
               ($5::date + time '12:00') at time zone 'Europe/Istanbul',
               case when $6 then 'Thank you' end,
               case when $6 then $4::uuid end,
               case when $6 then now() end)`,
      ORG,
      propertyId,
      rating,
      MANAGER,
      on,
      answered,
    ),
  );
}

const noPorts: CrossModulePorts = {
  housekeepingBoard: async () => ({ rooms: [] }),
  hrPayroll: async () => null,
  hrHeadcount: async () => 0,
};

async function crossFor(userId: string): Promise<{
  cross: CrossModuleReport;
  windowCsv: string;
  figures: Awaited<ReturnType<typeof getWindowReport>>;
}> {
  const report = await getWindowReport(userId, world.property, "30d");
  if (!report) throw new Error("the viewer was not given the report");
  const cross = await withOrganizationContext(
    prisma,
    { userId },
    (tx) =>
      buildCrossModuleReport(tx, noPorts, {
        report,
        period: { start: report.startDate, end: report.endDate },
        month: null,
      }),
    { isolationLevel: "RepeatableRead" },
  );
  return { cross, windowCsv: analyticsCsv(report, cross), figures: report };
}

beforeAll(async () => {
  await seedWorld();
  const main = await newProperty();
  const other = await newProperty();
  world = { property: main.id, today: main.today, elsewhere: other.id };
  const d = (offset: number) => addDays(world.today, offset);

  await inReplica((tx) =>
    tx.$executeRawUnsafe(
      `insert into public.business_day_closes (organization_id, property_id, business_date, closed_by_job)
       select $1::uuid, $2::uuid, app.property_today($2::uuid) - ago, 'test.fixture'
         from generate_series(1, 40) as ago`,
      ORG,
      world.property,
    ),
  );
  await run(
    `insert into public.property_assignments (property_id, organization_id, user_id)
     values ($1::uuid, $2::uuid, $3::uuid)`,
    world.property,
    ORG,
    ASSIGNED,
  );

  const room = await addUnit(world.property, "X1");
  const second = await addUnit(world.property, "X2");
  const bedRoom = await addUnit(world.property, "X-beds");
  await addUnit(world.property, "X-bed-a", {
    unitType: "bed",
    parentId: bedRoom,
  });
  await addUnit(world.property, "X-bed-b", {
    unitType: "bed",
    parentId: bedRoom,
  });

  // Money: three room nights, a minibar line, a laundry line reversed later.
  const alice = await addGuest("Alice Corporate");
  const bob = await addGuest("Bob Direct");
  const cara = await addGuest("Cara Agency Group");
  const dup = await addGuest("Dan Duplicate", alice);
  const group = randomUUID();
  await run(
    `insert into public.booking_groups (id, organization_id, property_id, group_name, created_by)
     values ($1::uuid, $2::uuid, $3::uuid, 'Cross group', $4::uuid)`,
    group,
    ORG,
    world.property,
    MANAGER,
  );
  await inReplica(async (tx) => {
    const a = await addArrival(tx, {
      guestId: alice,
      unitId: room,
      from: d(-8),
      to: d(-5),
    });
    for (const day of [-8, -7, -6]) {
      await addLine(tx, a.folioId, {
        type: "charge",
        amount: 10000,
        night: d(day),
      });
    }
    await addLine(tx, a.folioId, {
      type: "charge",
      amount: 2000,
      category: "minibar",
      at: [d(-7), "15:00"],
    });
    const laundry = await addLine(tx, a.folioId, {
      type: "charge",
      amount: 3000,
      category: "laundry",
      at: [d(-6), "15:00"],
    });
    await addLine(tx, a.folioId, {
      type: "reversal",
      amount: -3000,
      reverses: laundry,
      at: [d(-3), "15:00"],
    });
    await addLine(tx, a.folioId, {
      type: "charge",
      amount: 700,
      at: [d(-5), "10:00"],
    });
    await addArrival(tx, {
      guestId: bob,
      unitId: second,
      from: d(-4),
      to: d(-2),
    });
    await addArrival(tx, {
      guestId: cara,
      unitId: second,
      from: d(-2),
      to: d(-1),
      groupId: group,
    });
    await addArrival(tx, {
      guestId: dup,
      unitId: room,
      from: d(-3),
      to: d(-2),
    });
  });

  // Corporate through a linked Guest (the merged duplicate resolves to Alice);
  // an agency through the booking group. Cara is also linked to a university
  // account, so she has two accounts and must still count once, as the agency.
  await addAccount("Acme Ltd", "corporate", { guestId: alice });
  await addAccount("Sun Travel", "travel_agency", { groupId: group });
  await addAccount("Uni Housing", "university", { guestId: cara });

  // Out of order: a room for three nights; a room of beds for two (both beds);
  // a room taken out and still out.
  await addHold(room, d(-12), d(-9));
  await addHold(bedRoom, d(-20), d(-18));
  await addHold(second, d(-1), null);

  await addFeedback(world.property, 5, d(-10), true);
  await addFeedback(world.property, 4, d(-9));
  await addFeedback(world.property, 3, d(-45));
  await addFeedback(world.elsewhere, 1, d(-9));
}, BUDGET_MS);

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("cross-module analytics against the database", () => {
  it(
    "revenue_by_category_adds_up_to_the_headline",
    async () => {
      const { cross, figures } = await crossFor(MANAGER);
      expect(cross.revenueByCategory.ok).toBe(true);
      if (!cross.revenueByCategory.ok) return;
      const revenue = cross.revenueByCategory.value;
      expect(revenue.reconciles).toBe(true);
      expect(revenue.totalMinor).toBe(figures.figures!.totalRevenueMinor);
      expect(
        Object.fromEntries(revenue.rows.map((r) => [r.category, r.netMinor])),
      ).toEqual({ room: 30000, minibar: 2000, uncategorised: 700 });
    },
    BUDGET_MS,
  );

  it(
    "a_reversal_counts_in_the_category_of_the_charge_it_reverses",
    async () => {
      const { cross } = await crossFor(MANAGER);
      if (!cross.revenueByCategory.ok) throw new Error("denied");
      expect(
        cross.revenueByCategory.value.rows.map((r) => r.category),
      ).not.toContain("laundry");
    },
    BUDGET_MS,
  );

  it(
    "out_of_order_counts_distinct_leaf_nights_and_open_holds_to_today",
    async () => {
      const { cross } = await crossFor(MANAGER);
      expect(cross.outOfOrder).toEqual({
        ok: true,
        // the room: three nights; the room of beds: two beds for two nights;
        // the open hold: yesterday and today. Rooms out now: only the open one.
        value: { nights: 3 + 4 + 2, holdsStarted: 3, outNow: 1 },
      });
    },
    BUDGET_MS,
  );

  it(
    "feedback_is_this_property_and_this_period_only",
    async () => {
      const { cross } = await crossFor(MANAGER);
      expect(cross.feedback).toEqual({
        ok: true,
        value: { count: 2, answered: 1, averageTenths: 45 },
      });
    },
    BUDGET_MS,
  );

  it(
    "mix_counts_each_arrival_once_by_the_strongest_account",
    async () => {
      const { cross } = await crossFor(MANAGER);
      expect(cross.mix).toEqual({
        ok: true,
        value: {
          total: 4,
          byClass: {
            // Alice, and her merged duplicate Dan, through the linked Guest
            corporate: 2,
            // Cara, who has an agency and a university account: once, as the agency
            travel_agency: 1,
            other_account: 0,
            direct: 1,
          },
        },
      });
    },
    BUDGET_MS,
  );

  it(
    "a_viewer_without_crm_gets_no_feedback_and_no_mix_but_keeps_money",
    async () => {
      const { cross } = await crossFor(FINANCE);
      expect(cross.revenueByCategory.ok).toBe(true);
      expect(cross.feedback).toEqual({ ok: false, reason: "denied" });
      expect(cross.mix).toEqual({ ok: false, reason: "denied" });
    },
    BUDGET_MS,
  );

  it(
    "a_viewer_without_the_whole_organization_gets_no_mix_but_may_read_feedback_of_theirs",
    async () => {
      const { cross } = await crossFor(ASSIGNED);
      expect(cross.mix).toEqual({ ok: false, reason: "denied" });
      expect(cross.feedback.ok).toBe(true);
    },
    BUDGET_MS,
  );

  it(
    "a_viewer_without_money_has_no_revenue_by_category_and_the_csv_says_so",
    async () => {
      const { cross, windowCsv } = await crossFor(HOUSEKEEPER);
      expect(cross.revenueByCategory).toEqual({ ok: false, reason: "denied" });
      expect(windowCsv).not.toMatch(/revenue_by_category,room/);
      expect(windowCsv).toContain("revenue_by_category,all,,,not_available");
    },
    BUDGET_MS,
  );

  it(
    "out_of_order_is_denied_where_the_property_has_not_switched_maintenance_on",
    async () => {
      const bare = await newProperty(["analytics", "crm"]);
      const report = await getWindowReport(MANAGER, bare.id, "30d");
      const cross = await withOrganizationContext(
        prisma,
        { userId: MANAGER },
        (tx) =>
          buildCrossModuleReport(tx, noPorts, {
            report: report!,
            period: { start: report!.startDate, end: report!.endDate },
            month: null,
          }),
      );
      expect(cross.outOfOrder).toEqual({ ok: false, reason: "denied" });
      // The same viewer at a Property that has it reads it, so the refusal is
      // the Property's, not the viewer's.
      expect((await crossFor(MANAGER)).cross.outOfOrder.ok).toBe(true);
    },
    BUDGET_MS,
  );

  it(
    "another_organizations_viewer_is_refused_everything",
    async () => {
      const report = await getWindowReport(MANAGER, world.property, "30d");
      const cross = await withOrganizationContext(
        prisma,
        { userId: OUTSIDER },
        (tx) =>
          buildCrossModuleReport(tx, noPorts, {
            report: report!,
            period: { start: report!.startDate, end: report!.endDate },
            month: null,
          }),
      );
      for (const reading of [
        cross.revenueByCategory,
        cross.outOfOrder,
        cross.feedback,
        cross.mix,
      ]) {
        expect(reading.ok).toBe(false);
      }
    },
    BUDGET_MS,
  );

  it(
    "the_csv_holds_what_the_screen_holds_and_no_invented_zero",
    async () => {
      const { windowCsv } = await crossFor(MANAGER);
      const lines = windowCsv.trim().split("\r\n");
      expect(lines[0]).toBe("section,key,value,currency,status");
      expect(lines).toContain("revenue_by_category,room,30000,TRY,ok");
      expect(lines).toContain("feedback,average_tenths,45,,ok");
      const finance = await crossFor(FINANCE);
      expect(finance.windowCsv.split("\r\n")).toContain(
        "feedback,all,,,not_available",
      );
    },
    BUDGET_MS,
  );
});

describe("the same month a year earlier", () => {
  let yearly: { id: string; today: string };
  const month = () => shiftMonth(monthOf(yearly.today), -1);

  beforeAll(async () => {
    yearly = await newProperty();
    const lastMonth = shiftMonth(monthOf(yearly.today), -1);
    const yearBefore = shiftMonth(lastMonth, -12);
    const saved = world.property;
    world.property = yearly.id;
    try {
      await inReplica((tx) =>
        tx.$executeRawUnsafe(
          `insert into public.business_day_closes (organization_id, property_id, business_date, closed_by_job)
           select $1::uuid, $2::uuid, day::date, 'test.fixture'
             from generate_series($3::date, app.property_today($2::uuid) - 1, interval '1 day') as day`,
          ORG,
          yearly.id,
          monthStart(yearBefore),
        ),
      );
      const unit = await addUnit(yearly.id, "Y1");
      const guest = await addGuest("Yearly guest");
      await inReplica(async (tx) => {
        for (const [from, rate] of [
          [addDays(monthStart(lastMonth), 4), 20000],
          [addDays(monthStart(yearBefore), 4), 10000],
        ] as const) {
          const stay = await addArrival(tx, {
            guestId: guest,
            unitId: unit,
            from,
            to: addDays(from, rate === 20000 ? 3 : 2),
          });
          for (let night = 0; night < (rate === 20000 ? 3 : 2); night += 1) {
            await addLine(tx, stay.folioId, {
              type: "charge",
              amount: rate,
              night: addDays(from, night),
            });
          }
        }
      });
    } finally {
      world.property = saved;
    }
  }, BUDGET_MS);

  it(
    "revenue_and_rate_changes_are_exact",
    async () => {
      const report = await getMonthReport(MANAGER, yearly.id, month());
      const year = report!.priorYear!;
      expect(year.month).toBe(shiftMonth(month(), -12));
      expect(year.sameElapsedDays).toBe(false);
      expect(report!.figures!.totalRevenueMinor).toBe(60000);
      expect(year.figures!.totalRevenueMinor).toBe(20000);
      // 60000 against 20000 is three times as much: +200.0%. The rate went
      // from 10000 to 20000 a night: +100.0%.
      expect(year.changes!.totalRevenuePercent).toBe(200);
      expect(year.changes!.adrPercent).toBe(100);
    },
    BUDGET_MS,
  );

  it(
    "a_viewer_without_money_gets_the_year_and_no_revenue_change",
    async () => {
      const report = await getMonthReport(HOUSEKEEPER, yearly.id, month());
      const year = report!.priorYear!;
      expect(year.figures!.occupancyPercent).not.toBeNull();
      expect(year.changes!.totalRevenuePercent).toBeNull();
      expect(year.changes!.adrPercent).toBeNull();
      expect(year.figures!.totalRevenueMinor).toBeNull();
    },
    BUDGET_MS,
  );

  it(
    "a_month_with_no_history_a_year_earlier_has_nothing_to_compare_not_a_change_of_zero",
    async () => {
      const lonely = await newProperty();
      await inReplica((tx) =>
        tx.$executeRawUnsafe(
          `insert into public.business_day_closes (organization_id, property_id, business_date, closed_by_job)
           select $1::uuid, $2::uuid, app.property_today($2::uuid) - ago, 'test.fixture'
             from generate_series(1, 40) as ago`,
          ORG,
          lonely.id,
        ),
      );
      await addUnit(lonely.id, "L1");
      const report = await getMonthReport(
        MANAGER,
        lonely.id,
        shiftMonth(monthOf(lonely.today), -1),
      );
      expect(report!.priorYear?.figures ?? null).toBeNull();
      expect(report!.priorYear?.changes ?? null).toBeNull();
    },
    BUDGET_MS,
  );
});
