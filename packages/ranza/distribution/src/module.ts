import { withOrganizationContext } from "@ranza/db";

import type { ChannelConnectionTarget } from "./channels";
import { isSafeFeedUrl } from "./ical-fetch";
import {
  DistributionRefusedError,
  type CancellationPolicy,
  type ChannelCode,
  type ChannelConnectionRow,
  type ChannelImportRow,
  type ChannelSyncLogRow,
  type ForecastRow,
  type MealBasis,
  type RatePlanRow,
  type RateRuleRow,
  type RestrictionRow,
  type RuleKind,
  type StayQuote,
  type SyncMode,
  type UnitType,
} from "./contracts";
import type { DistributionDeps, DistributionTransaction } from "./ports";
import { refusal } from "./refusals";

export interface RatePlanInput {
  id: string | null;
  code: string;
  name: string;
  mealBasis: MealBasis;
  cancellationPolicy: CancellationPolicy;
  adjustmentBps: number;
  isActive: boolean;
}

export interface RateRuleInput {
  id: string | null;
  unitType: UnitType | null;
  name: string;
  startsOn: string;
  endsOn: string;
  daysOfWeek: number[] | null;
  ruleKind: RuleKind;
  valueAmount: string;
  priority: number;
  isActive: boolean;
}

export interface RestrictionInput {
  id: string | null;
  ratePlanId: string | null;
  unitType: UnitType | null;
  startsOn: string;
  endsOn: string;
  stopSell: boolean;
  minStayNights: number | null;
  maxStayNights: number | null;
  closedToArrival: boolean;
  closedToDeparture: boolean;
}

export interface ConnectionInput {
  id: string | null;
  channelCode: ChannelCode;
  externalPropertyId: string;
  feedUrl: string | null;
  defaultRatePlanId: string | null;
  syncMode: SyncMode;
}

export interface SyncResult {
  outcome: "succeeded" | "partial" | "failed";
  records: number;
  imported: number;
  conflicts: number;
  errorCode: string | null;
}

/**
 * Distribution and revenue management (blueprint 5.16, ADR 0084): rate plans,
 * seasonal rules, restrictions, channel sync and the forecast.
 *
 * Every read runs under the acting user's request context and every write is
 * one `app.*` command asking all five gates itself. The quote is computed by
 * `app.quote_stay_rate`, which is the one the product trusts.
 */
export function createDistributionModule(deps: DistributionDeps) {
  const inContext = <T>(
    userId: string,
    work: (tx: DistributionTransaction) => Promise<T>,
  ): Promise<T> => withOrganizationContext(deps.db, { userId }, work);

  async function command<T>(
    userId: string,
    work: (tx: DistributionTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await inContext(userId, work);
    } catch (error) {
      throw refusal(error);
    }
  }

  async function listPlans(
    userId: string,
    propertyId: string,
  ): Promise<RatePlanRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<RatePlanRow[]>`
      select plan.id, plan.property_id as "propertyId", plan.code, plan.name,
             plan.meal_basis as "mealBasis", plan.cancellation_policy as "cancellationPolicy",
             plan.adjustment_bps as "adjustmentBps", btrim(plan.currency) as currency,
             plan.is_active as "isActive"
        from public.rate_plans as plan
       where plan.property_id = ${propertyId}::uuid
       order by plan.is_active desc, plan.code`,
    );
  }

  async function listRules(
    userId: string,
    propertyId: string,
  ): Promise<RateRuleRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<RateRuleRow[]>`
      select r.id, r.rate_plan_id as "ratePlanId", r.unit_type as "unitType", r.name,
             to_char(r.starts_on, 'YYYY-MM-DD') as "startsOn",
             to_char(r.ends_on, 'YYYY-MM-DD') as "endsOn",
             r.days_of_week::int[] as "daysOfWeek", r.rule_kind as "ruleKind",
             r.value_amount::text as "valueAmount", r.priority, r.is_active as "isActive"
        from public.rate_rules as r
       where r.property_id = ${propertyId}::uuid
       order by r.is_active desc, r.priority desc, r.starts_on`,
    );
  }

  async function listRestrictions(
    userId: string,
    propertyId: string,
  ): Promise<RestrictionRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<RestrictionRow[]>`
      select r.id, r.rate_plan_id as "ratePlanId", r.unit_type as "unitType",
             to_char(r.starts_on, 'YYYY-MM-DD') as "startsOn",
             to_char(r.ends_on, 'YYYY-MM-DD') as "endsOn",
             r.stop_sell as "stopSell", r.min_stay_nights as "minStayNights",
             r.max_stay_nights as "maxStayNights", r.closed_to_arrival as "closedToArrival",
             r.closed_to_departure as "closedToDeparture"
        from public.rate_restrictions as r
       where r.property_id = ${propertyId}::uuid
       order by r.starts_on, r.ends_on`,
    );
  }

  async function savePlan(
    userId: string,
    propertyId: string,
    input: RatePlanInput,
  ): Promise<string> {
    return command(userId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        select app.save_rate_plan(${propertyId}::uuid, ${input.id}::uuid, ${input.code},
          ${input.name}, ${input.mealBasis}, ${input.cancellationPolicy},
          ${input.adjustmentBps}::int, ${input.isActive}) as id`;
      return (rows[0] as { id: string }).id;
    });
  }

  async function saveRule(
    userId: string,
    ratePlanId: string,
    input: RateRuleInput,
  ): Promise<string> {
    return command(userId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        select app.save_rate_rule(${ratePlanId}::uuid, ${input.id}::uuid, ${input.unitType},
          ${input.name}, ${input.startsOn}::date, ${input.endsOn}::date,
          ${input.daysOfWeek}::smallint[], ${input.ruleKind}, ${input.valueAmount}::bigint,
          ${input.priority}::int, ${input.isActive}) as id`;
      return (rows[0] as { id: string }).id;
    });
  }

  async function saveRestriction(
    userId: string,
    propertyId: string,
    input: RestrictionInput,
  ): Promise<string> {
    return command(userId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        select app.save_rate_restriction(${propertyId}::uuid, ${input.id}::uuid,
          ${input.ratePlanId}::uuid, ${input.unitType}, ${input.startsOn}::date,
          ${input.endsOn}::date, ${input.stopSell}, ${input.minStayNights}::int,
          ${input.maxStayNights}::int, ${input.closedToArrival}, ${input.closedToDeparture}) as id`;
      return (rows[0] as { id: string }).id;
    });
  }

  async function removeRestriction(
    userId: string,
    restrictionId: string,
  ): Promise<void> {
    await command(
      userId,
      (tx) => tx.$executeRaw`
      select app.remove_rate_restriction(${restrictionId}::uuid)`,
    );
  }

  async function quote(
    userId: string,
    propertyId: string,
    ratePlanId: string | null,
    unitType: UnitType,
    checkIn: string,
    checkOut: string,
  ): Promise<StayQuote> {
    return command(userId, async (tx) => {
      const rows = await tx.$queryRaw<{ quote: StayQuote }[]>`
        select app.quote_stay_rate(${propertyId}::uuid, ${ratePlanId}::uuid, ${unitType},
          ${checkIn}::date, ${checkOut}::date) as quote`;
      const raw = (rows[0] as { quote: StayQuote }).quote;
      return {
        ...raw,
        nights: raw.nights.map((night) => ({
          ...night,
          baseMinor: night.baseMinor === null ? null : String(night.baseMinor),
          planMinor: night.planMinor === null ? null : String(night.planMinor),
          amountMinor:
            night.amountMinor === null ? null : String(night.amountMinor),
        })),
        totalMinor: raw.totalMinor === null ? null : String(raw.totalMinor),
      };
    });
  }

  async function forecast(
    userId: string,
    propertyId: string,
    from: string,
  ): Promise<ForecastRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<ForecastRow[]>`
      select f.out_horizon_days as "horizonDays", f.out_available_nights::int as "availableNights",
             f.out_booked_nights::int as "bookedNights", f.out_priced_nights::int as "pricedNights",
             f.out_revenue_minor::text as "revenueMinor", f.out_occupancy_bps::int as "occupancyBps",
             f.out_adr_minor::text as "adrMinor", f.out_revpar_minor::text as "revparMinor",
             f.out_currency as currency
        from app.property_revenue_forecast(${propertyId}::uuid, ${from}::date) as f
       order by f.out_horizon_days`,
    );
  }

  async function listConnections(
    userId: string,
    propertyId: string,
  ): Promise<ChannelConnectionRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<ChannelConnectionRow[]>`
      select c.id, c.property_id as "propertyId", c.channel_code as "channelCode",
             c.external_property_id as "externalPropertyId", c.feed_url as "feedUrl",
             c.default_rate_plan_id as "defaultRatePlanId", c.sync_mode as "syncMode",
             c.status,
             to_char(c.last_synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "lastSyncedAt",
             c.last_error as "lastError"
        from public.channel_connections as c
       where c.property_id = ${propertyId}::uuid
       order by c.channel_code`,
    );
  }

  async function listImports(
    userId: string,
    propertyId: string,
  ): Promise<ChannelImportRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<ChannelImportRow[]>`
      select i.id, i.connection_id as "connectionId", i.channel_code as "channelCode",
             i.external_booking_id as "externalBookingId", i.status,
             i.conflict_reason as "conflictReason", i.unit_type as "unitType",
             to_char(i.starts_on, 'YYYY-MM-DD') as "startsOn",
             to_char(i.ends_on, 'YYYY-MM-DD') as "endsOn",
             i.quoted_total_minor::text as "quotedTotalMinor", i.reservation_id as "reservationId"
        from public.channel_booking_imports as i
       where i.property_id = ${propertyId}::uuid
       order by i.created_at desc
       limit 100`,
    );
  }

  async function listSyncLogs(
    userId: string,
    propertyId: string,
  ): Promise<ChannelSyncLogRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<ChannelSyncLogRow[]>`
      select l.id, l.connection_id as "connectionId", l.direction, l.outcome,
             l.records_count as "recordsCount", l.imported_count as "importedCount",
             l.conflict_count as "conflictCount", l.error_code as "errorCode",
             to_char(l.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "createdAt"
        from public.channel_sync_logs as l
       where l.property_id = ${propertyId}::uuid
       order by l.created_at desc
       limit 50`,
    );
  }

  async function saveConnection(
    userId: string,
    propertyId: string,
    input: ConnectionInput,
  ): Promise<string> {
    // Refused here, where the person typing it can be told, rather than at the
    // first sync, where it would be a line in a log nobody is reading yet.
    if (input.feedUrl?.trim() && !isSafeFeedUrl(input.feedUrl.trim())) {
      throw new DistributionRefusedError("feed_not_public");
    }
    return command(userId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        select app.save_channel_connection(${propertyId}::uuid, ${input.id}::uuid,
          ${input.channelCode}, ${input.externalPropertyId}, ${input.feedUrl},
          ${input.defaultRatePlanId}::uuid, ${input.syncMode}) as id`;
      return (rows[0] as { id: string }).id;
    });
  }

  /**
   * One pull from a channel: each booking becomes one Reservation or one row
   * that says why not, and the pass is recorded either way, with its failure
   * code when it fails. A channel whose adapter is not installed fails the
   * pass with `adapter_unavailable` and is reported, not skipped.
   */
  async function syncChannel(
    userId: string,
    connectionId: string,
  ): Promise<SyncResult> {
    const connection = await inContext(userId, async (tx) => {
      const rows = await tx.$queryRaw<
        (ChannelConnectionTarget & { syncMode: SyncMode; unitType: UnitType })[]
      >`
        select c.channel_code as "channelCode", c.external_property_id as "externalPropertyId",
               c.feed_url as "feedUrl", c.sync_mode as "syncMode",
               coalesce((select u.unit_type from public.accommodation_units as u
                          where u.property_id = c.property_id and u.status <> 'out_of_service'
                          order by u.name limit 1), 'room') as "unitType"
          from public.channel_connections as c
         where c.id = ${connectionId}::uuid`;
      return rows[0];
    });
    if (!connection) throw new DistributionRefusedError("not_permitted");
    if (connection.syncMode === "paused")
      throw new DistributionRefusedError("channel_paused");

    const adapter = deps.adapters.find(
      (candidate) => candidate.channelCode === connection.channelCode,
    );
    const record = (
      outcome: SyncResult["outcome"],
      records: number,
      imported: number,
      conflicts: number,
      errorCode: string | null,
      errorMessage: string | null,
    ) =>
      command(
        userId,
        (tx) => tx.$executeRaw`
        select app.record_channel_sync(${connectionId}::uuid, 'pull', ${outcome},
          ${records}::int, ${imported}::int, ${conflicts}::int, ${errorCode}, ${errorMessage})`,
      );

    if (!adapter) {
      deps.report?.("distribution.sync_failed", {
        connectionId,
        code: "adapter_unavailable",
      });
      await record(
        "failed",
        0,
        0,
        0,
        "adapter_unavailable",
        "no adapter is installed for this channel",
      );
      return {
        outcome: "failed",
        records: 0,
        imported: 0,
        conflicts: 0,
        errorCode: "adapter_unavailable",
      };
    }

    let bookings;
    try {
      bookings = await adapter.pull(connection);
    } catch (error) {
      const code =
        error instanceof DistributionRefusedError
          ? error.reason
          : "pull_failed";
      deps.report?.("distribution.sync_failed", {
        connectionId,
        code,
        cause: error instanceof Error ? error.message : String(error),
      });
      await record("failed", 0, 0, 0, code, "the channel could not be read");
      return {
        outcome: "failed",
        records: 0,
        imported: 0,
        conflicts: 0,
        errorCode: code,
      };
    }

    let imported = 0;
    let conflicts = 0;
    for (const booking of bookings) {
      const result = await command(userId, async (tx) => {
        const rows = await tx.$queryRaw<{ status: string; created: boolean }[]>`
          select r.out_status as status, r.out_created as created
            from app.import_channel_booking(${connectionId}::uuid, ${booking.externalBookingId},
              ${connection.unitType}, ${booking.startsOn}::date, ${booking.endsOn}::date,
              ${booking.guestName}, ${booking.guestEmail}, ${booking.guestPhone}, 1, 0) as r`;
        return rows[0] as { status: string; created: boolean };
      });
      if (result.status === "imported") imported += 1;
      else conflicts += 1;
    }

    const outcome = conflicts > 0 ? "partial" : "succeeded";
    await record(outcome, bookings.length, imported, conflicts, null, null);
    return {
      outcome,
      records: bookings.length,
      imported,
      conflicts,
      errorCode: null,
    };
  }

  return {
    listPlans,
    listRules,
    listRestrictions,
    savePlan,
    saveRule,
    saveRestriction,
    removeRestriction,
    quote,
    forecast,
    listConnections,
    listImports,
    listSyncLogs,
    saveConnection,
    syncChannel,
  };
}

export type DistributionModule = ReturnType<typeof createDistributionModule>;
