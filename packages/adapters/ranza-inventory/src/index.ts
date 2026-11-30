import {
  createInventoryModule,
  type InventoryAccess,
  type InventoryDeps,
  type InventoryModule,
  type ItemChanges,
  type ItemSummary,
  type ItemUom,
  type LocationChanges,
  type LocationSummary,
  type LocationType,
  type MovementPage,
  type MovementType,
  type NewItem,
  type StockBalances,
  type StockCountSheet,
  type StockCountStatus,
  type StockCountSummary,
  type TransferResult,
} from "@ranza/platform-inventory";

export {
  INVENTORY_EVENTS,
  InventoryInputError,
  InventoryRefusedError,
  ITEM_UOMS,
  LIMITS as INVENTORY_LIMITS,
  LOCATION_TYPES,
  MOVEMENT_TYPES,
} from "@ranza/platform-inventory";
export type {
  InventoryAccess,
  ItemChanges,
  ItemSummary,
  ItemUom,
  LocationChanges,
  LocationSummary,
  LocationType,
  MovementPage,
  MovementSummary,
  MovementType,
  NewItem,
  RefusalReason,
  StockBalance,
  StockBalances,
  StockCountLine,
  StockCountSheet,
  StockCountStatus,
  StockCountSummary,
  TransferResult,
} from "@ranza/platform-inventory";

/**
 * The names the database gates stock on. The Entitlement and the Property
 * capability share one word, and the three permissions are seeded by migration
 * 20260916019500: `view` reads, `manage` sets up and posts, `adjust` reverses a
 * movement and posts a count.
 */
export const INVENTORY_MODULE_KEY = "inventory";
export const INVENTORY_CAPABILITY_KEY = "inventory";
export const INVENTORY_PERMISSIONS = {
  view: "inventory.view",
  manage: "inventory.manage",
  adjust: "inventory.adjust",
} as const;
export const INVENTORY_PERMISSION_LIST = [
  INVENTORY_PERMISSIONS.view,
  INVENTORY_PERMISSIONS.manage,
  INVENTORY_PERMISSIONS.adjust,
] as const;

/** Where a Property's stock is held and what happened to it. */
export interface PropertyScope {
  organizationId: string;
  propertyId: string;
}

export interface PropertyMovement {
  propertyId: string;
  itemId: string;
  locationId: string;
  quantityMilli: number;
  reason: string;
  idempotencyKey?: string | undefined;
}

/**
 * Inventory as the Operator Workspace speaks it: a Property, where the platform
 * module speaks of an opaque scope. The Property is the scope; the module is
 * never told what one is, and nothing here adds a check of its own, because the
 * gates are in the database.
 */
export interface PropertyInventory {
  createLocation(
    actorId: string,
    scope: PropertyScope,
    input: { code: string; name: string; locationType: LocationType },
  ): Promise<{ id: string }>;
  updateLocation(
    actorId: string,
    locationId: string,
    changes: LocationChanges,
  ): Promise<void>;
  listLocations(
    actorId: string,
    scope: PropertyScope,
    includeInactive?: boolean,
  ): Promise<LocationSummary[]>;

  createItem(actorId: string, input: NewItem): Promise<{ id: string }>;
  updateItem(
    actorId: string,
    itemId: string,
    changes: ItemChanges,
  ): Promise<void>;
  listItems(
    actorId: string,
    organizationId: string,
    includeInactive?: boolean,
  ): Promise<ItemSummary[]>;

  receive(
    actorId: string,
    movement: PropertyMovement & { unitCostMinor?: number | undefined },
  ): Promise<{ id: string }>;
  issue(actorId: string, movement: PropertyMovement): Promise<{ id: string }>;
  writeOff(
    actorId: string,
    movement: PropertyMovement,
  ): Promise<{ id: string }>;
  transfer(
    actorId: string,
    transfer: {
      itemId: string;
      fromLocationId: string;
      toLocationId: string;
      quantityMilli: number;
      reason: string;
      idempotencyKey?: string | undefined;
    },
  ): Promise<TransferResult>;
  reverse(
    actorId: string,
    movementId: string,
    reason: string,
  ): Promise<{ reversalId: string }>;

  access(actorId: string, organizationId: string): Promise<InventoryAccess>;
  balances(
    actorId: string,
    scope: PropertyScope,
    filter?: { locationId?: string; itemId?: string; lowOnly?: boolean },
  ): Promise<StockBalances>;
  movements(
    actorId: string,
    scope: PropertyScope,
    filter?: {
      itemId?: string;
      locationId?: string;
      movementType?: MovementType;
      cursor?: string;
      limit?: number;
    },
  ): Promise<MovementPage>;

  startCount(
    actorId: string,
    locationId: string,
    note?: string,
  ): Promise<{ id: string }>;
  recordCount(
    actorId: string,
    countId: string,
    itemId: string,
    countedMilli: number | null,
  ): Promise<void>;
  count(actorId: string, countId: string): Promise<StockCountSheet | null>;
  counts(
    actorId: string,
    scope: PropertyScope,
    filter?: { locationId?: string; status?: StockCountStatus },
  ): Promise<StockCountSummary[]>;
  postCount(actorId: string, countId: string): Promise<{ adjustments: number }>;
  cancelCount(actorId: string, countId: string): Promise<void>;
}

export type { InventoryDeps, ItemUom as InventoryUom };

function scopeOf(scope: PropertyScope) {
  return { organizationId: scope.organizationId, scopeId: scope.propertyId };
}

export function createPropertyInventory(
  deps: InventoryDeps,
): PropertyInventory {
  const inventory: InventoryModule = createInventoryModule(deps);

  const move = (movement: PropertyMovement) => ({
    scopeId: movement.propertyId,
    itemId: movement.itemId,
    locationId: movement.locationId,
    quantityMilli: movement.quantityMilli,
    reason: movement.reason,
    idempotencyKey: movement.idempotencyKey,
  });

  return {
    createLocation: (actor, scope, input) =>
      inventory.createLocation(actor, { ...scopeOf(scope), ...input }),
    updateLocation: (actor, id, changes) =>
      inventory.updateLocation(actor, id, changes),
    listLocations: (actor, scope, includeInactive) =>
      inventory.listLocations(actor, { ...scopeOf(scope), includeInactive }),

    createItem: (actor, input) => inventory.createItem(actor, input),
    updateItem: (actor, id, changes) =>
      inventory.updateItem(actor, id, changes),
    listItems: (actor, organizationId, includeInactive) =>
      inventory.listItems(actor, { organizationId, includeInactive }),

    receive: (actor, movement) =>
      inventory.postReceipt(actor, {
        ...move(movement),
        unitCostMinor: movement.unitCostMinor,
      }),
    issue: (actor, movement) => inventory.postIssue(actor, move(movement)),
    writeOff: (actor, movement) => inventory.postWastage(actor, move(movement)),
    transfer: (actor, transfer) => inventory.postTransfer(actor, transfer),
    reverse: (actor, id, reason) =>
      inventory.reverseMovement(actor, id, reason),

    access: (actor, organizationId) =>
      inventory.getAccess(actor, organizationId),
    balances: (actor, scope, filter) =>
      inventory.getStockBalances(actor, { ...scopeOf(scope), ...filter }),
    movements: (actor, scope, filter) =>
      inventory.listMovements(actor, { ...scopeOf(scope), ...filter }),

    startCount: (actor, location, note) =>
      inventory.createStockCount(actor, location, note),
    recordCount: (actor, count, item, counted) =>
      inventory.recordCountLine(actor, count, item, counted),
    count: (actor, count) => inventory.getStockCount(actor, count),
    counts: (actor, scope, filter) =>
      inventory.listStockCounts(actor, { ...scopeOf(scope), ...filter }),
    postCount: (actor, count) => inventory.postStockCount(actor, count),
    cancelCount: (actor, count) => inventory.cancelStockCount(actor, count),
  };
}
