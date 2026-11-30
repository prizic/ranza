import {
  InventoryInputError,
  LIMITS,
  MOVEMENT_TYPES,
  STOCK_COUNT_STATUSES,
  type CurrencyTotal,
  type ItemSummary,
  type ItemUom,
  type LocationSummary,
  type LocationType,
  type MovementPage,
  type MovementSummary,
  type MovementType,
  type StockBalance,
  type StockBalances,
  type StockCountLine,
  type StockCountSheet,
  type StockCountStatus,
  type StockCountSummary,
} from "./contracts";
import { optionalUuid, uuid } from "./input";
import type { InventoryClient } from "./ports";

/**
 * The reads. Each is bounded by a row-level policy that asks the caller's
 * gates, so what comes back is what the acting user may see and an empty answer
 * is what somebody without the permission gets, not an error. Nothing here
 * filters a second time: a check in application code would be the weaker of the
 * two while inviting somebody to trust it instead.
 *
 * bigint columns arrive as BigInt and are turned into numbers here. A figure
 * that does not fit a safe integer is refused rather than rounded, which is
 * what keeps "no float anywhere" true on this side of the wire too.
 */

function whole(value: bigint | number | null, field: string): number {
  if (value === null) return 0;
  const converted = Number(value);
  if (!Number.isSafeInteger(converted)) {
    throw new InventoryInputError(
      `${field} does not fit a safe integer`,
      field,
    );
  }
  return converted;
}

function wholeOrNull(value: bigint | number | null, field: string) {
  return value === null ? null : whole(value, field);
}

interface LocationRow {
  id: string;
  organization_id: string;
  scope_id: string;
  code: string;
  name: string;
  location_type: LocationType;
  is_active: boolean;
  created_at: Date;
}

export async function listLocationsWithin(
  tx: InventoryClient,
  query: {
    organizationId: string;
    scopeId?: string | undefined;
    includeInactive?: boolean | undefined;
  },
): Promise<LocationSummary[]> {
  const rows = await tx.$queryRawUnsafe<LocationRow[]>(
    `select id, organization_id, scope_id, code, name, location_type, is_active, created_at
       from inventory.locations
      where organization_id = $1::uuid
        and ($2::uuid is null or scope_id = $2::uuid)
        and ($3::boolean or is_active)
      order by code`,
    uuid(query.organizationId, "organizationId"),
    optionalUuid(query.scopeId, "scopeId"),
    query.includeInactive ?? false,
  );
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    scopeId: row.scope_id,
    code: row.code,
    name: row.name,
    locationType: row.location_type,
    isActive: row.is_active,
    createdAt: row.created_at,
  }));
}

interface ItemRow {
  id: string;
  organization_id: string;
  sku: string;
  name: string;
  category: string;
  uom: ItemUom;
  reorder_level_milli: bigint;
  default_unit_cost_minor: bigint;
  currency: string;
  is_active: boolean;
  created_at: Date;
}

export async function listItemsWithin(
  tx: InventoryClient,
  query: { organizationId: string; includeInactive?: boolean | undefined },
): Promise<ItemSummary[]> {
  const rows = await tx.$queryRawUnsafe<ItemRow[]>(
    `select id, organization_id, sku, name, category, uom, reorder_level_milli,
            default_unit_cost_minor, currency, is_active, created_at
       from inventory.items
      where organization_id = $1::uuid
        and ($2::boolean or is_active)
      order by sku`,
    uuid(query.organizationId, "organizationId"),
    query.includeInactive ?? false,
  );
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    uom: row.uom,
    reorderLevelMilli: whole(row.reorder_level_milli, "reorderLevelMilli"),
    defaultUnitCostMinor: whole(
      row.default_unit_cost_minor,
      "defaultUnitCostMinor",
    ),
    currency: row.currency,
    isActive: row.is_active,
    createdAt: row.created_at,
  }));
}

interface BalanceRow {
  scope_id: string;
  location_id: string;
  location_code: string;
  location_name: string;
  item_id: string;
  sku: string;
  item_name: string;
  category: string;
  uom: ItemUom;
  currency: string;
  on_hand_milli: bigint;
  reorder_level_milli: bigint;
  value_minor: bigint;
  is_low: boolean;
}

export interface BalanceQuery {
  organizationId: string;
  scopeId: string;
  locationId?: string | undefined;
  itemId?: string | undefined;
  lowOnly?: boolean | undefined;
}

/** On hand per item and location, with what it is worth and whether it is low. */
export async function getStockBalancesWithin(
  tx: InventoryClient,
  query: BalanceQuery,
): Promise<StockBalances> {
  const rows = await tx.$queryRawUnsafe<BalanceRow[]>(
    `select scope_id, location_id, location_code, location_name, item_id, sku,
            item_name, category, uom, currency, on_hand_milli,
            reorder_level_milli, value_minor, is_low
       from inventory.stock_on_hand
      where organization_id = $1::uuid
        and scope_id = $2::uuid
        and ($3::uuid is null or location_id = $3::uuid)
        and ($4::uuid is null or item_id = $4::uuid)
        and ($5::boolean is not true or is_low)
      order by is_low desc, item_name, location_code`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    optionalUuid(query.locationId, "locationId"),
    optionalUuid(query.itemId, "itemId"),
    query.lowOnly ?? false,
  );

  const balances: StockBalance[] = rows.map((row) => ({
    scopeId: row.scope_id,
    locationId: row.location_id,
    locationCode: row.location_code,
    locationName: row.location_name,
    itemId: row.item_id,
    sku: row.sku,
    itemName: row.item_name,
    category: row.category,
    uom: row.uom,
    currency: row.currency,
    onHandMilli: whole(row.on_hand_milli, "onHandMilli"),
    reorderLevelMilli: whole(row.reorder_level_milli, "reorderLevelMilli"),
    valueMinor: whole(row.value_minor, "valueMinor"),
    isLow: row.is_low,
  }));

  const totals = new Map<string, number>();
  for (const balance of balances) {
    totals.set(
      balance.currency,
      (totals.get(balance.currency) ?? 0) + balance.valueMinor,
    );
  }
  const valuation: CurrencyTotal[] = [...totals]
    .map(([currency, valueMinor]) => ({ currency, valueMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

  return {
    rows: balances,
    valuation,
    lowCount: balances.filter((balance) => balance.isLow).length,
  };
}

interface MovementRow {
  id: string;
  scope_id: string;
  item_id: string;
  sku: string;
  item_name: string;
  uom: ItemUom;
  location_id: string;
  location_code: string;
  movement_type: MovementType;
  delta_milli: bigint;
  unit_cost_minor: bigint;
  currency: string;
  reason: string;
  reference_type: string | null;
  reference_id: string | null;
  paired_movement_id: string | null;
  reversed_by: string | null;
  recorded_by: string;
  recorded_by_email: string | null;
  recorded_at: Date;
  recorded_at_text: string;
}

export interface MovementQuery {
  organizationId: string;
  scopeId: string;
  itemId?: string | undefined;
  locationId?: string | undefined;
  movementType?: MovementType | undefined;
  /** Inclusive. */
  from?: Date | undefined;
  /** Exclusive. */
  to?: Date | undefined;
  cursor?: string | undefined;
  /** At most 200. Defaults to 50. */
  limit?: number | undefined;
}

function decodeCursor(cursor: string): { at: string; id: string } {
  const decoded = Buffer.from(cursor, "base64url").toString("utf8");
  const [at, id] = decoded.split("|");
  if (at === undefined || id === undefined || Number.isNaN(Date.parse(at))) {
    throw new InventoryInputError(
      "that page is not one this list made",
      "cursor",
    );
  }
  return { at, id: uuid(id, "cursor") };
}

/**
 * One page of the ledger, newest first. Keyed on the time and the id together,
 * and the time is carried as the database wrote it, microseconds and all: a
 * transfer's two legs share one instant, and a cursor rounded to milliseconds
 * would skip or repeat rows at a page's edge.
 */
export async function listMovementsWithin(
  tx: InventoryClient,
  query: MovementQuery,
): Promise<MovementPage> {
  if (
    query.movementType !== undefined &&
    !MOVEMENT_TYPES.includes(query.movementType)
  ) {
    throw new InventoryInputError(
      "that movement type is not known",
      "movementType",
    );
  }
  const limit = Math.min(
    Math.max(Math.trunc(query.limit ?? LIMITS.movementsPage.default), 1),
    LIMITS.movementsPage.max,
  );
  const after = query.cursor === undefined ? null : decodeCursor(query.cursor);

  const rows = await tx.$queryRawUnsafe<MovementRow[]>(
    `select movement.id, movement.scope_id, movement.item_id, item.sku,
            item.name as item_name, item.uom, movement.location_id,
            place.code as location_code, movement.movement_type,
            movement.delta_milli, movement.unit_cost_minor, movement.currency,
            movement.reason, movement.reference_type, movement.reference_id,
            movement.paired_movement_id,
            (select answer.id from inventory.movements as answer
              where answer.organization_id = movement.organization_id
                and answer.movement_type = 'reversal'
                and answer.reference_id = movement.id) as reversed_by,
            movement.recorded_by, account.email as recorded_by_email,
            movement.recorded_at, movement.recorded_at::text as recorded_at_text
       from inventory.movements as movement
       join inventory.items as item
         on item.organization_id = movement.organization_id and item.id = movement.item_id
       join inventory.locations as place
         on place.organization_id = movement.organization_id
        and place.scope_id = movement.scope_id and place.id = movement.location_id
       left join public.users as account on account.id = movement.recorded_by
      where movement.organization_id = $1::uuid
        and movement.scope_id = $2::uuid
        and ($3::uuid is null or movement.item_id = $3::uuid)
        and ($4::uuid is null or movement.location_id = $4::uuid)
        and ($5::text is null or movement.movement_type = $5)
        and ($6::timestamptz is null or movement.recorded_at >= $6::timestamptz)
        and ($7::timestamptz is null or movement.recorded_at < $7::timestamptz)
        and ($8::text is null
             or (movement.recorded_at, movement.id) < ($8::timestamptz, $9::uuid))
      order by movement.recorded_at desc, movement.id desc
      limit $10::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    optionalUuid(query.itemId, "itemId"),
    optionalUuid(query.locationId, "locationId"),
    query.movementType ?? null,
    query.from?.toISOString() ?? null,
    query.to?.toISOString() ?? null,
    after?.at ?? null,
    after?.id ?? null,
    limit + 1,
  );

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const summaries: MovementSummary[] = page.map((row) => ({
    id: row.id,
    scopeId: row.scope_id,
    itemId: row.item_id,
    sku: row.sku,
    itemName: row.item_name,
    uom: row.uom,
    locationId: row.location_id,
    locationCode: row.location_code,
    movementType: row.movement_type,
    deltaMilli: whole(row.delta_milli, "deltaMilli"),
    unitCostMinor: whole(row.unit_cost_minor, "unitCostMinor"),
    currency: row.currency,
    reason: row.reason,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    pairedMovementId: row.paired_movement_id,
    reversedByMovementId: row.reversed_by,
    recordedBy: row.recorded_by,
    recordedByEmail: row.recorded_by_email,
    recordedAt: row.recorded_at,
  }));

  return {
    rows: summaries,
    nextCursor:
      rows.length > limit && last !== undefined
        ? Buffer.from(`${last.recorded_at_text}|${last.id}`).toString(
            "base64url",
          )
        : null,
  };
}

interface CountRow {
  id: string;
  organization_id: string;
  scope_id: string;
  location_id: string;
  location_code: string;
  status: StockCountStatus;
  note: string | null;
  created_by: string;
  created_by_email: string | null;
  created_at: Date;
  posted_at: Date | null;
  adjustments: number | null;
  counted_lines: bigint;
}

const COUNT_COLUMNS = `sheet.id, sheet.organization_id, sheet.scope_id, sheet.location_id,
       place.code as location_code, sheet.status, sheet.note, sheet.created_by,
       (select account.email from public.users as account where account.id = sheet.created_by) as created_by_email,
       sheet.created_at, sheet.posted_at, sheet.adjustments,
       (select count(*) from inventory.stock_count_lines as entry
         where entry.count_id = sheet.id and entry.counted_milli is not null) as counted_lines`;

function summaryOf(row: CountRow): StockCountSummary {
  return {
    id: row.id,
    scopeId: row.scope_id,
    locationId: row.location_id,
    locationCode: row.location_code,
    status: row.status,
    note: row.note,
    createdBy: row.created_by,
    createdByEmail: row.created_by_email,
    createdAt: row.created_at,
    postedAt: row.posted_at,
    adjustments: row.adjustments,
    countedLines: whole(row.counted_lines, "countedLines"),
  };
}

export async function listStockCountsWithin(
  tx: InventoryClient,
  query: {
    organizationId: string;
    scopeId: string;
    locationId?: string | undefined;
    status?: StockCountStatus | undefined;
    limit?: number | undefined;
  },
): Promise<StockCountSummary[]> {
  if (
    query.status !== undefined &&
    !STOCK_COUNT_STATUSES.includes(query.status)
  ) {
    throw new InventoryInputError("that count status is not known", "status");
  }
  const rows = await tx.$queryRawUnsafe<CountRow[]>(
    `select ${COUNT_COLUMNS}
       from inventory.stock_counts as sheet
       join inventory.locations as place
         on place.organization_id = sheet.organization_id
        and place.scope_id = sheet.scope_id and place.id = sheet.location_id
      where sheet.organization_id = $1::uuid
        and sheet.scope_id = $2::uuid
        and ($3::uuid is null or sheet.location_id = $3::uuid)
        and ($4::text is null or sheet.status = $4)
      order by (sheet.status = 'draft') desc, sheet.created_at desc, sheet.id
      limit $5::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    optionalUuid(query.locationId, "locationId"),
    query.status ?? null,
    Math.min(Math.max(Math.trunc(query.limit ?? 50), 1), 200),
  );
  return rows.map(summaryOf);
}

interface LineRow {
  item_id: string;
  sku: string;
  item_name: string;
  uom: ItemUom;
  counted_milli: bigint | null;
  current_milli: bigint;
  system_milli: bigint | null;
  variance_milli: bigint | null;
}

/**
 * One count with its lines. A draft lists every item that has stock at the
 * location or has been entered, with what the ledger says now beside what was
 * counted, so the variance can be previewed before it is posted. A posted or
 * cancelled count lists only what was entered.
 */
export async function getStockCountWithin(
  tx: InventoryClient,
  countId: string,
): Promise<StockCountSheet | null> {
  const [sheet] = await tx.$queryRawUnsafe<CountRow[]>(
    `select ${COUNT_COLUMNS}
       from inventory.stock_counts as sheet
       join inventory.locations as place
         on place.organization_id = sheet.organization_id
        and place.scope_id = sheet.scope_id and place.id = sheet.location_id
      where sheet.id = $1::uuid`,
    uuid(countId, "countId"),
  );
  if (sheet === undefined) return null;

  const lines = await tx.$queryRawUnsafe<LineRow[]>(
    `select item.id as item_id, item.sku, item.name as item_name, item.uom,
            entry.counted_milli, coalesce(held.current_milli, 0) as current_milli,
            entry.system_milli, entry.variance_milli
       from inventory.items as item
       left join inventory.stock_count_lines as entry
         on entry.count_id = $1::uuid and entry.item_id = item.id
       left join (
         select movement.item_id, sum(movement.delta_milli)::bigint as current_milli
           from inventory.movements as movement
          where movement.location_id = $2::uuid
          group by movement.item_id) as held
         on held.item_id = item.id
      where item.organization_id = $3::uuid
        and (entry.id is not null or ($4::text = 'draft' and held.item_id is not null))
      order by item.sku`,
    sheet.id,
    sheet.location_id,
    sheet.organization_id,
    sheet.status,
  );

  const mapped: StockCountLine[] = lines.map((row) => ({
    itemId: row.item_id,
    sku: row.sku,
    itemName: row.item_name,
    uom: row.uom,
    countedMilli: wholeOrNull(row.counted_milli, "countedMilli"),
    currentMilli: whole(row.current_milli, "currentMilli"),
    systemMilli: wholeOrNull(row.system_milli, "systemMilli"),
    varianceMilli: wholeOrNull(row.variance_milli, "varianceMilli"),
  }));
  return { ...summaryOf(sheet), lines: mapped };
}

/** What the acting user may do with stock in one Organization. */
export interface InventoryAccess {
  mayView: boolean;
  mayManage: boolean;
  mayAdjust: boolean;
}

/**
 * Asked of the same database function every command asks, so a button the
 * screen draws and a command the database allows cannot disagree. This is for
 * drawing: the commands decide again when they run.
 */
export async function getAccessWithin(
  tx: InventoryClient,
  organizationId: string,
): Promise<InventoryAccess> {
  const [row] = await tx.$queryRawUnsafe<
    { may_view: boolean; may_manage: boolean; may_adjust: boolean }[]
  >(
    `select app.has_organization_permission($1::uuid, 'inventory.view') as may_view,
            app.has_organization_permission($1::uuid, 'inventory.manage') as may_manage,
            app.has_organization_permission($1::uuid, 'inventory.adjust') as may_adjust`,
    uuid(organizationId, "organizationId"),
  );
  return {
    mayView: row?.may_view ?? false,
    mayManage: row?.may_manage ?? false,
    mayAdjust: row?.may_adjust ?? false,
  };
}
