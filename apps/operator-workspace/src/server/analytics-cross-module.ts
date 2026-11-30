import { withOrganizationContext } from "@ranza/db";
import type { PayrollPeriodSummary } from "@ranza/hr";
import {
  readMoneyDetail,
  type PropertyContext,
  type Reader,
} from "./analytics-engine";
import type { PeriodReport } from "./analytics";
import { getComposition } from "./composition";

/**
 * What the other departments say about the same days an analytics report
 * covers (ADR 0080): revenue by what was charged, rooms out of order, how ready
 * the rooms are, what Guests said, who the arrivals came through, and what the
 * Organization spends on people.
 *
 * One rule runs through all of it: a figure the viewer may not read is absent,
 * never zero. Every reading is either a value or the reason there is none,
 * `denied` for a viewer whose role or reach does not include it and `failed`
 * for a read that broke (and was logged), so a screen cannot draw an empty
 * number where it should say it is not theirs to see.
 *
 * The gate is asked before the read, in the database where it can be, so what
 * a viewer may not read is not read and then hidden.
 */

export type Reading<T> =
  { ok: true; value: T } | { ok: false; reason: "denied" | "failed" };

const denied = { ok: false, reason: "denied" } as const;

/** Revenue by the category of the charge, over the closed days. */
export interface CategoryRevenue {
  currency: string;
  /** Largest first; a category with no revenue in the period is absent. */
  rows: readonly { category: string; netMinor: number }[];
  /** What the rows add up to, which is the headline's total revenue. */
  totalMinor: number;
  /** False only if the rows and the headline disagree, which is a defect. */
  reconciles: boolean;
}

/**
 * Nights rooms were out of order, beside the nights that were available and
 * never taken from them: the available nights are the Property's own count,
 * and a night out of order is a night that count already may or may not have
 * lost (today's excludes rooms out tonight; a past day is not told what it
 * never knew).
 */
export interface OutOfOrder {
  /** Distinct rooms, or beds of a room, out of order on a night, summed over the nights. */
  nights: number;
  /** Requests that took a room out of order within the period. */
  holdsStarted: number;
  /** Rooms out of order now, whatever the period. */
  outNow: number;
}

/** Housekeeping, now: the board's own words for each room. */
export interface RoomReadiness {
  inService: number;
  ready: number;
  awaitingInspection: number;
  dirty: number;
  occupied: number;
  outOfService: number;
}

/** What Guests said about stays, in the period. The average is in tenths. */
export interface FeedbackKpi {
  count: number;
  answered: number;
  averageTenths: number | null;
}

/** Arrivals by the account they came through. */
export type MixClass =
  "corporate" | "travel_agency" | "other_account" | "direct";

export interface ArrivalMix {
  total: number;
  byClass: Readonly<Record<MixClass, number>>;
}

/** People: the Organization's, never a Property's. */
export interface HrKpi {
  headcount: number;
  /** Null until the month's payroll has been approved. */
  payroll: { currency: string; grossMinor: number } | null;
}

export interface CrossModuleReport {
  revenueByCategory: Reading<CategoryRevenue>;
  outOfOrder: Reading<OutOfOrder>;
  readiness: Reading<RoomReadiness>;
  feedback: Reading<FeedbackKpi>;
  mix: Reading<ArrivalMix>;
  /** Only for a month: payroll is monthly. */
  hr: Reading<HrKpi> | null;
}

/** What a report needs from the modules that are not read by a query. */
export interface CrossModulePorts {
  housekeepingBoard(): Promise<{
    rooms: readonly {
      outOfService: boolean;
      inHouse: boolean;
      status: string;
      ready: boolean;
    }[];
  }>;
  hrPayroll(
    organizationId: string,
    period: string,
  ): Promise<PayrollPeriodSummary | null>;
  hrHeadcount(organizationId: string): Promise<number>;
}

interface GateRow {
  organizationId: string;
  timezone: string;
  maintenance: boolean;
  feedback: boolean;
  accounts: boolean;
}

/**
 * A reading from a read that may fail: the failure is logged with what was
 * being read and answered as `failed`, so a screen can say so, and nobody has
 * to guess whether an empty place was a denial or an outage.
 */
async function read<T>(
  name: string,
  context: Record<string, string>,
  work: () => Promise<Reading<T>>,
): Promise<Reading<T>> {
  try {
    return await work();
  } catch (error: unknown) {
    console.error(`analytics.cross_module.${name}_failed`, {
      ...context,
      error,
    });
    return { ok: false, reason: "failed" };
  }
}

/** Revenue by category, over the closed days, from the engine's own attribution. */
export function categoryRevenueOf(
  closedDates: ReadonlySet<string>,
  categories: ReadonlyMap<string, ReadonlyMap<string, number>>,
  moneyTotal: number,
  currency: string,
): CategoryRevenue {
  const sums = new Map<string, number>();
  for (const [day, byCategory] of categories) {
    if (!closedDates.has(day)) continue;
    for (const [category, amount] of byCategory) {
      sums.set(category, (sums.get(category) ?? 0) + amount);
    }
  }
  const rows = [...sums]
    .filter(([, amount]) => amount !== 0)
    .map(([category, netMinor]) => ({ category, netMinor }))
    .sort(
      (a, b) =>
        Math.abs(b.netMinor) - Math.abs(a.netMinor) ||
        a.category.localeCompare(b.category),
    );
  const totalMinor = rows.reduce((sum, row) => sum + row.netMinor, 0);
  return { currency, rows, totalMinor, reconciles: totalMinor === moneyTotal };
}

async function revenueByCategory(
  tx: Reader,
  report: PeriodReport,
  period: { start: string; end: string },
): Promise<Reading<CategoryRevenue>> {
  if (!report.mayReadMoney) return denied;
  const context: PropertyContext = {
    propertyId: report.propertyId,
    today: report.today,
    currency: report.currency,
    mayReadMoney: true,
    daysWaiting: report.daysWaiting,
    mayCloseDay: report.mayCloseDay,
  };
  const detail = await readMoneyDetail(tx, context, period.start, period.end);
  const closed = new Set(
    report.days.filter((day) => day.state === "closed").map((day) => day.date),
  );
  let moneyTotal = 0;
  for (const [day, money] of detail.money) {
    if (!closed.has(day)) continue;
    moneyTotal +=
      money.roomGrossMinor + money.roomCorrectionsMinor + money.otherMinor;
  }
  const revenue = categoryRevenueOf(
    closed,
    detail.categories,
    moneyTotal,
    report.currency,
  );
  if (!revenue.reconciles) {
    console.error("analytics.cross_module.categories_do_not_add_up", {
      propertyId: report.propertyId,
      categoriesMinor: revenue.totalMinor,
      revenueMinor: moneyTotal,
    });
  }
  return { ok: true, value: revenue };
}

async function outOfOrder(
  tx: Reader,
  propertyId: string,
  period: { start: string; end: string },
): Promise<Reading<OutOfOrder>> {
  const [row] = await tx.$queryRaw<
    { nights: number; started: number; outNow: number }[]
  >`
    with prop as (
      select timezone, business_date_cutoff as cutoff,
             app.property_today(id) as today
        from public.properties
       where id = ${propertyId}::uuid
    ),
    holds as (
      select hold.request_id,
             request.accommodation_unit_id as unit_id,
             app.business_date(hold.since, prop.timezone, prop.cutoff) as from_day,
             case when hold.returned_at is null
                  then prop.today + 1
                  else app.business_date(hold.returned_at, prop.timezone, prop.cutoff)
             end as to_day,
             hold.returned_at is null as is_open
        from public.maintenance_unit_holds as hold
        join public.maintenance_requests as request
          on request.id = hold.request_id
        cross join prop
       where hold.property_id = ${propertyId}::uuid
         and request.accommodation_unit_id is not null
    ),
    leaves as (
      select holds.request_id, holds.from_day, holds.to_day, unit.id as leaf_id
        from holds
        join public.accommodation_units as unit
          on (unit.id = holds.unit_id or unit.parent_id = holds.unit_id)
         and not exists (
           select 1 from public.accommodation_units as child
            where child.parent_id = unit.id
         )
    ),
    nights as (
      select distinct leaves.leaf_id, night::date as night
        from leaves
       cross join lateral generate_series(
         greatest(leaves.from_day, ${period.start}::date)::timestamp,
         least(leaves.to_day - 1, ${period.end}::date)::timestamp,
         interval '1 day') as night
    )
    select (select count(*) from nights)::int as "nights",
           (select count(*) from holds
             where holds.from_day between ${period.start}::date and ${period.end}::date)::int as "started",
           (select count(distinct holds.unit_id) from holds where holds.is_open)::int as "outNow"
  `;
  return {
    ok: true,
    value: {
      nights: row?.nights ?? 0,
      holdsStarted: row?.started ?? 0,
      outNow: row?.outNow ?? 0,
    },
  };
}

async function feedbackOf(
  tx: Reader,
  propertyId: string,
  period: { start: string; end: string },
): Promise<Reading<FeedbackKpi>> {
  const [row] = await tx.$queryRaw<
    { count: number; answered: number; averageTenths: number | null }[]
  >`
    with prop as (
      select timezone, business_date_cutoff as cutoff
        from public.properties
       where id = ${propertyId}::uuid
    )
    select pg_catalog.count(*)::int as "count",
           pg_catalog.count(feedback.response)::int as "answered",
           pg_catalog.round(pg_catalog.avg(feedback.rating) * 10)::int as "averageTenths"
      from public.crm_feedback as feedback
     cross join prop
     where feedback.property_id = ${propertyId}::uuid
       and app.business_date(feedback.created_at, prop.timezone, prop.cutoff)
           between ${period.start}::date and ${period.end}::date
  `;
  return {
    ok: true,
    value: {
      count: row?.count ?? 0,
      answered: row?.answered ?? 0,
      averageTenths: row?.averageTenths ?? null,
    },
  };
}

async function mixOf(
  tx: Reader,
  organizationId: string,
  propertyId: string,
  period: { start: string; end: string },
): Promise<Reading<ArrivalMix>> {
  const rows = await tx.$queryRaw<{ class: MixClass; arrivals: number }[]>`
    with arrivals as (
      select stay.id,
             coalesce(person.merged_into_guest_id, person.id) as person_id,
             booking.booking_group_id
        from public.stays as stay
        join public.reservations as booking on booking.id = stay.reservation_id
        join public.guests as person on person.id = booking.guest_id
       where stay.property_id = ${propertyId}::uuid
         and stay.status in ('in_house', 'departed')
         and stay.starts_on between ${period.start}::date and ${period.end}::date
    ),
    through as (
      select arrival.id as stay_id, account.account_type
        from arrivals as arrival
        join public.crm_accounts as account
          on account.organization_id = ${organizationId}::uuid
       where arrival.person_id in (
               select coalesce(linked.merged_into_guest_id, linked.id)
                 from public.crm_account_guests as link
                 join public.guests as linked on linked.id = link.guest_id
                where link.account_id = account.id)
          or arrival.booking_group_id in (
               select grouped.booking_group_id
                 from public.crm_account_booking_groups as grouped
                where grouped.account_id = account.id)
    ),
    classed as (
      select arrival.id,
             case when pg_catalog.bool_or(through.account_type = 'corporate') then 'corporate'
                  when pg_catalog.bool_or(through.account_type = 'travel_agency') then 'travel_agency'
                  when pg_catalog.count(through.stay_id) > 0 then 'other_account'
                  else 'direct'
             end as class
        from arrivals as arrival
        left join through on through.stay_id = arrival.id
       group by arrival.id
    )
    select classed.class as "class", pg_catalog.count(*)::int as "arrivals"
      from classed
     group by classed.class
  `;
  const byClass: Record<MixClass, number> = {
    corporate: 0,
    travel_agency: 0,
    other_account: 0,
    direct: 0,
  };
  for (const row of rows) byClass[row.class] = row.arrivals;
  return {
    ok: true,
    value: {
      total: Object.values(byClass).reduce((sum, count) => sum + count, 0),
      byClass,
    },
  };
}

async function readinessOf(
  ports: CrossModulePorts,
): Promise<Reading<RoomReadiness>> {
  const { rooms } = await ports.housekeepingBoard();
  // No board is no housekeeping here, or not the viewer's: not a Property
  // with no rooms ready.
  if (rooms.length === 0) return denied;
  const count: RoomReadiness = {
    inService: 0,
    ready: 0,
    awaitingInspection: 0,
    dirty: 0,
    occupied: 0,
    outOfService: 0,
  };
  for (const room of rooms) {
    if (room.outOfService) {
      count.outOfService += 1;
      continue;
    }
    count.inService += 1;
    if (room.inHouse) count.occupied += 1;
    else if (room.status === "dirty") count.dirty += 1;
    else if (room.ready) count.ready += 1;
    else count.awaitingInspection += 1;
  }
  return { ok: true, value: count };
}

async function hrOf(
  ports: CrossModulePorts,
  organizationId: string,
  month: string,
): Promise<Reading<HrKpi>> {
  // Null is the module's answer to a viewer without HR or without the whole
  // Organization: payroll has no Property to narrow to.
  const payroll = await ports.hrPayroll(organizationId, month);
  if (payroll === null) return denied;
  return {
    ok: true,
    value: {
      headcount: await ports.hrHeadcount(organizationId),
      payroll:
        payroll.status === "approved" && payroll.currency !== null
          ? { currency: payroll.currency, grossMinor: payroll.totalGrossMinor }
          : null,
    },
  };
}

/**
 * Everything the other departments say about one period of one Property, read
 * on the caller's own transaction snapshot where it is a query.
 *
 * `month` is `YYYY-MM` for a month and null for a trailing window: payroll is
 * monthly, so a window has no people figure rather than a made-up one.
 */
export async function buildCrossModuleReport(
  tx: Reader,
  ports: CrossModulePorts,
  input: {
    report: PeriodReport;
    period: { start: string; end: string };
    month: string | null;
  },
): Promise<CrossModuleReport> {
  const { report, period, month } = input;
  const propertyId = report.propertyId;
  const [gates] = await tx.$queryRaw<GateRow[]>`
    select property.organization_id::text as "organizationId",
           property.timezone as "timezone",
           app.can_use_capability(property.id, 'maintenance', 'maintenance') as "maintenance",
           app.crm_reaches(property.organization_id, property.id, 'crm.view') as "feedback",
           app.crm_reaches(property.organization_id, null, 'crm.view') as "accounts"
      from public.properties as property
     where property.id = ${propertyId}::uuid
  `;
  if (!gates) {
    return {
      revenueByCategory: denied,
      outOfOrder: denied,
      readiness: denied,
      feedback: denied,
      mix: denied,
      hr: month ? denied : null,
    };
  }
  const where = { propertyId };
  return {
    revenueByCategory: await read("revenue_by_category", where, () =>
      revenueByCategory(tx, report, period),
    ),
    outOfOrder: gates.maintenance
      ? await read("out_of_order", where, () =>
          outOfOrder(tx, propertyId, period),
        )
      : denied,
    readiness: await read("readiness", where, () => readinessOf(ports)),
    feedback: gates.feedback
      ? await read("feedback", where, () => feedbackOf(tx, propertyId, period))
      : denied,
    mix: gates.accounts
      ? await read("arrival_mix", where, () =>
          mixOf(tx, gates.organizationId, propertyId, period),
        )
      : denied,
    hr: month
      ? await read(
          "hr",
          { ...where, organizationId: gates.organizationId },
          () => hrOf(ports, gates.organizationId, month),
        )
      : null,
  };
}

/**
 * The report for the signed-in viewer: one REPEATABLE READ transaction for the
 * queries, and the modules asked in their own for what is not one.
 */
export async function getCrossModuleReport(
  userId: string,
  input: {
    report: PeriodReport;
    period: { start: string; end: string };
    month: string | null;
  },
): Promise<CrossModuleReport> {
  const { housekeeping, hr } = getComposition();
  const ports: CrossModulePorts = {
    housekeepingBoard: () =>
      housekeeping.board(userId, input.report.propertyId),
    hrPayroll: (organizationId, period) =>
      hr.payrollSummary(userId, organizationId, period),
    hrHeadcount: async (organizationId) =>
      (await hr.employees(userId, organizationId)).filter(
        (employee) => employee.status === "active",
      ).length,
  };
  return withOrganizationContext(
    getComposition().db,
    { userId },
    (tx) => buildCrossModuleReport(tx, ports, input),
    { isolationLevel: "RepeatableRead" },
  );
}
