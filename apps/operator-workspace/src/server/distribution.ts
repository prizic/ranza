import { withOrganizationContext } from "@ranza/db";
import type {
  ChannelConnectionRow,
  ChannelImportRow,
  ChannelSyncLogRow,
  ForecastRow,
  RatePlanRow,
  RateRuleRow,
  RestrictionRow,
} from "@ranza/distribution";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Distribution, read for its screen (blueprint 5.16, ADR 0084).
 *
 * The same funnel as every read here (ADR 0007): the acting user's context, and
 * the policies decide what comes back. Whether to *offer* a control is asked
 * once per page by `distributionAbilities`; each command asks again, for real.
 */

export interface DistributionAbilities {
  /** Plans, rules, restrictions and the forecast. */
  manage: boolean;
  /** Connections, sync and the booking log. */
  channels: boolean;
}

const NOBODY: DistributionAbilities = { manage: false, channels: false };

async function asViewer<T>(
  fallback: T,
  read: (userId: string) => Promise<T>,
): Promise<T> {
  const viewer = await currentViewer();
  return viewer ? read(viewer.userId) : fallback;
}

export async function distributionAbilities(
  organizationId: string,
  propertyId: string,
): Promise<DistributionAbilities> {
  const viewer = await currentViewer();
  if (!viewer) return NOBODY;
  const rows = await withOrganizationContext(
    getComposition().db,
    { userId: viewer.userId },
    (tx) =>
      tx.$queryRaw<{ manage: boolean; channels: boolean }[]>`
        select app.distribution_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'distribution.manage')   as manage,
               app.distribution_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'distribution.channels') as channels`,
  );
  return rows[0] ?? NOBODY;
}

export const distributionPlans = (propertyId: string): Promise<RatePlanRow[]> =>
  asViewer([], (userId) =>
    getComposition().distribution.listPlans(userId, propertyId),
  );

export const distributionRules = (propertyId: string): Promise<RateRuleRow[]> =>
  asViewer([], (userId) =>
    getComposition().distribution.listRules(userId, propertyId),
  );

export const distributionRestrictions = (
  propertyId: string,
): Promise<RestrictionRow[]> =>
  asViewer([], (userId) =>
    getComposition().distribution.listRestrictions(userId, propertyId),
  );

export const distributionForecast = (
  propertyId: string,
  from: string,
): Promise<ForecastRow[]> =>
  asViewer([], (userId) =>
    getComposition().distribution.forecast(userId, propertyId, from),
  );

export interface ChannelsView {
  connections: ChannelConnectionRow[];
  imports: ChannelImportRow[];
  syncLogs: ChannelSyncLogRow[];
}

export const distributionChannels = (
  propertyId: string,
): Promise<ChannelsView> =>
  asViewer({ connections: [], imports: [], syncLogs: [] }, async (userId) => {
    const distribution = getComposition().distribution;
    const [connections, imports, syncLogs] = await Promise.all([
      distribution.listConnections(userId, propertyId),
      distribution.listImports(userId, propertyId),
      distribution.listSyncLogs(userId, propertyId),
    ]);
    return { connections, imports, syncLogs };
  });

/** The unit types the Property has a list price for, so a quote asks only what can be answered. */
export async function pricedUnitTypes(propertyId: string): Promise<string[]> {
  return asViewer([], (userId) =>
    withOrganizationContext(getComposition().db, { userId }, async (tx) => {
      const rows = await tx.$queryRaw<{ unitType: string }[]>`
        select distinct rate.unit_type as "unitType"
          from public.property_rates as rate
         where rate.property_id = ${propertyId}::uuid
           and rate.room_capacity is null
           and rate.amount_minor is not null
         order by 1`;
      return rows.map((row) => row.unitType);
    }),
  );
}

/** The Property's own calendar day, which the forecast starts from. */
export async function propertyToday(propertyId: string): Promise<string> {
  return asViewer(new Date().toISOString().slice(0, 10), (userId) =>
    withOrganizationContext(getComposition().db, { userId }, async (tx) => {
      const rows = await tx.$queryRaw<{ today: string }[]>`
        select to_char(app.property_today(${propertyId}::uuid), 'YYYY-MM-DD') as today`;
      return rows[0]?.today ?? new Date().toISOString().slice(0, 10);
    }),
  );
}
