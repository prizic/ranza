import type { InventoryClient } from "./ports";
import {
  type ItemChanges,
  type LocationChanges,
  type MovementInput,
  type NewItem,
  type NewLocation,
  type PostedMovementType,
  type ReceiptInput,
  type TransferInput,
  type TransferResult,
} from "./contracts";
import {
  currency,
  idempotencyKey,
  locationCode,
  locationType,
  milli,
  minor,
  optionalUuid,
  positiveMilli,
  reason,
  sku,
  text,
  uom,
  uuid,
  optionalNote,
} from "./input";
import { refusalOf } from "./refusals";
import { LIMITS } from "./contracts";

/**
 * The commands, each inside a transaction the caller owns.
 *
 * A host that must make a stock movement part of something else (a goods
 * receipt that is also a payable, a recipe that is also a sale) opens one
 * request context, calls these in it and commits them together. The `Within`
 * form is the only form here: the module opens a transaction of its own only
 * for a screen, in `module.ts`, and never for work that has to share a fate
 * with another module's.
 *
 * Every function is one database function and nothing else. The gates, the
 * stock guard, the audit record and the outbox event are the database's, so
 * there is no way to call these that skips one.
 */

async function one<T>(tx: InventoryClient, sql: string, ...values: unknown[]) {
  try {
    const rows = await tx.$queryRawUnsafe<T[]>(sql, ...values);
    const [row] = rows;
    if (row === undefined) throw new Error("a command returned no row");
    return row;
  } catch (error: unknown) {
    throw refusalOf(error);
  }
}

/** A command that answers nothing: Prisma cannot read a `void` column back. */
async function run(tx: InventoryClient, sql: string, ...values: unknown[]) {
  try {
    await tx.$executeRawUnsafe(sql, ...values);
  } catch (error: unknown) {
    throw refusalOf(error);
  }
}

export async function createLocationWithin(
  tx: InventoryClient,
  input: NewLocation,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.inventory_create_location($1::uuid, $2::uuid, $3, $4, $5) as id`,
    uuid(input.organizationId, "organizationId"),
    uuid(input.scopeId, "scopeId"),
    locationCode(input.code),
    text(input.name, "name", LIMITS.name.max),
    locationType(input.locationType),
  );
  return { id: row.id };
}

export async function updateLocationWithin(
  tx: InventoryClient,
  locationId: string,
  changes: LocationChanges,
): Promise<void> {
  await run(
    tx,
    `select app.inventory_update_location($1::uuid, $2, $3::boolean)`,
    uuid(locationId, "locationId"),
    changes.name === undefined ? null : text(changes.name, "name", 120),
    changes.isActive ?? null,
  );
}

export async function createItemWithin(
  tx: InventoryClient,
  input: NewItem,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.inventory_create_item(
       $1::uuid, $2, $3, $4, $5, $6::bigint, $7::bigint, $8) as id`,
    uuid(input.organizationId, "organizationId"),
    sku(input.sku),
    text(input.name, "name", LIMITS.name.max),
    text(input.category, "category", LIMITS.category.max),
    uom(input.uom),
    milli(input.reorderLevelMilli ?? 0, "reorderLevelMilli"),
    minor(input.defaultUnitCostMinor ?? 0, "defaultUnitCostMinor"),
    currency(input.currency),
  );
  return { id: row.id };
}

export async function updateItemWithin(
  tx: InventoryClient,
  itemId: string,
  changes: ItemChanges,
): Promise<void> {
  await run(
    tx,
    `select app.inventory_update_item(
       $1::uuid, $2, $3, $4::bigint, $5::bigint, $6::boolean)`,
    uuid(itemId, "itemId"),
    changes.name === undefined
      ? null
      : text(changes.name, "name", LIMITS.name.max),
    changes.category === undefined
      ? null
      : text(changes.category, "category", LIMITS.category.max),
    changes.reorderLevelMilli === undefined
      ? null
      : milli(changes.reorderLevelMilli, "reorderLevelMilli"),
    changes.defaultUnitCostMinor === undefined
      ? null
      : minor(changes.defaultUnitCostMinor, "defaultUnitCostMinor"),
    changes.isActive ?? null,
  );
}

async function postMovement(
  tx: InventoryClient,
  kind: PostedMovementType,
  input: ReceiptInput,
): Promise<{ id: string }> {
  const quantity = positiveMilli(input.quantityMilli, "quantityMilli");
  const row = await one<{ id: string }>(
    tx,
    `select app.inventory_post_movement(
       $1::uuid, $2::uuid, $3::uuid, $4, $5::bigint, $6::bigint, $7, $8,
       $9::uuid, $10) as id`,
    uuid(input.scopeId, "scopeId"),
    uuid(input.itemId, "itemId"),
    uuid(input.locationId, "locationId"),
    kind,
    kind === "receipt" ? quantity : -quantity,
    input.unitCostMinor === undefined
      ? null
      : minor(input.unitCostMinor, "unitCostMinor"),
    reason(input.reason),
    input.referenceType ?? null,
    optionalUuid(input.referenceId, "referenceId"),
    idempotencyKey(input.idempotencyKey),
  );
  return { id: row.id };
}

/** Stock arrives. Valued at `unitCostMinor`, or the item's default cost. */
export function postReceiptWithin(tx: InventoryClient, input: ReceiptInput) {
  return postMovement(tx, "receipt", input);
}

/** Stock is used, valued at what it cost on average. */
export function postIssueWithin(tx: InventoryClient, input: MovementInput) {
  return postMovement(tx, "issue", input);
}

/** Stock is lost, spoiled or broken. A reason is not optional. */
export function postWastageWithin(tx: InventoryClient, input: MovementInput) {
  return postMovement(tx, "wastage", input);
}

/** Stock goes back to the supplier. */
export function postReturnOutWithin(tx: InventoryClient, input: MovementInput) {
  return postMovement(tx, "return_out", input);
}

/** Both legs, or neither, between two locations of one scope. */
export async function postTransferWithin(
  tx: InventoryClient,
  input: TransferInput,
): Promise<TransferResult> {
  const row = await one<{
    out_movement_id: string;
    in_movement_id: string;
  }>(
    tx,
    `select out_movement_id, in_movement_id
       from app.inventory_transfer($1::uuid, $2::uuid, $3::uuid, $4::bigint, $5, $6)`,
    uuid(input.itemId, "itemId"),
    uuid(input.fromLocationId, "fromLocationId"),
    uuid(input.toLocationId, "toLocationId"),
    positiveMilli(input.quantityMilli, "quantityMilli"),
    reason(input.reason),
    idempotencyKey(input.idempotencyKey),
  );
  return {
    outMovementId: row.out_movement_id,
    inMovementId: row.in_movement_id,
  };
}

/**
 * The opposite of one movement, once. Reversing one leg of a transfer reverses
 * both. Answers the reversal of the movement that was named.
 */
export async function reverseMovementWithin(
  tx: InventoryClient,
  movementId: string,
  why: string,
): Promise<{ reversalId: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.inventory_reverse_movement($1::uuid, $2) as id`,
    uuid(movementId, "movementId"),
    reason(why),
  );
  return { reversalId: row.id };
}

export async function startStockCountWithin(
  tx: InventoryClient,
  locationId: string,
  note?: string,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.inventory_start_stock_count($1::uuid, $2) as id`,
    uuid(locationId, "locationId"),
    optionalNote(note),
  );
  return { id: row.id };
}

/** `countedMilli` of null takes the item off the count again. */
export async function recordCountLineWithin(
  tx: InventoryClient,
  countId: string,
  itemId: string,
  countedMilli: number | null,
): Promise<void> {
  await run(
    tx,
    `select app.inventory_record_count_line($1::uuid, $2::uuid, $3::bigint)`,
    uuid(countId, "countId"),
    uuid(itemId, "itemId"),
    countedMilli === null ? null : milli(countedMilli, "countedMilli"),
  );
}

/** Answers how many adjustments the count wrote. */
export async function postStockCountWithin(
  tx: InventoryClient,
  countId: string,
): Promise<{ adjustments: number }> {
  const row = await one<{ adjusted: number }>(
    tx,
    `select app.inventory_post_stock_count($1::uuid) as adjusted`,
    uuid(countId, "countId"),
  );
  return { adjustments: Number(row.adjusted) };
}

export async function cancelStockCountWithin(
  tx: InventoryClient,
  countId: string,
): Promise<void> {
  await run(
    tx,
    `select app.inventory_cancel_stock_count($1::uuid)`,
    uuid(countId, "countId"),
  );
}
