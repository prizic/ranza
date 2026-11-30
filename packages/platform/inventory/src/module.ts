import { withOrganizationContext } from "@ranza/db";
import {
  cancelStockCountWithin,
  createItemWithin,
  createLocationWithin,
  postIssueWithin,
  postReceiptWithin,
  postReturnOutWithin,
  postStockCountWithin,
  postTransferWithin,
  postWastageWithin,
  recordCountLineWithin,
  reverseMovementWithin,
  startStockCountWithin,
  updateItemWithin,
  updateLocationWithin,
} from "./commands";
import type {
  ItemChanges,
  ItemSummary,
  LocationChanges,
  LocationSummary,
  MovementInput,
  MovementPage,
  NewItem,
  NewLocation,
  ReceiptInput,
  StockBalances,
  StockCountSheet,
  StockCountSummary,
  TransferInput,
  TransferResult,
} from "./contracts";
import type { InventoryClient, InventoryDeps } from "./ports";
import {
  getAccessWithin,
  getStockBalancesWithin,
  getStockCountWithin,
  listItemsWithin,
  listLocationsWithin,
  listMovementsWithin,
  listStockCountsWithin,
  type BalanceQuery,
  type InventoryAccess,
  type MovementQuery,
} from "./queries";

/**
 * Every command and read, each in a request context of its own for the acting
 * user. A host that needs several in one transaction uses the `Within` forms.
 *
 * Idempotency: pass `idempotencyKey` and a retry of a movement finds the one
 * already posted instead of posting a second. The key belongs to one movement
 * per Organization, whatever its scope.
 */
export interface InventoryModule {
  createLocation(actorId: string, input: NewLocation): Promise<{ id: string }>;
  updateLocation(
    actorId: string,
    locationId: string,
    changes: LocationChanges,
  ): Promise<void>;
  listLocations(
    actorId: string,
    query: {
      organizationId: string;
      scopeId?: string | undefined;
      includeInactive?: boolean | undefined;
    },
  ): Promise<LocationSummary[]>;

  createItem(actorId: string, input: NewItem): Promise<{ id: string }>;
  updateItem(
    actorId: string,
    itemId: string,
    changes: ItemChanges,
  ): Promise<void>;
  listItems(
    actorId: string,
    query: { organizationId: string; includeInactive?: boolean | undefined },
  ): Promise<ItemSummary[]>;

  postReceipt(actorId: string, input: ReceiptInput): Promise<{ id: string }>;
  postIssue(actorId: string, input: MovementInput): Promise<{ id: string }>;
  postWastage(actorId: string, input: MovementInput): Promise<{ id: string }>;
  postReturnOut(actorId: string, input: MovementInput): Promise<{ id: string }>;
  postTransfer(actorId: string, input: TransferInput): Promise<TransferResult>;
  reverseMovement(
    actorId: string,
    movementId: string,
    reason: string,
  ): Promise<{ reversalId: string }>;

  getAccess(actorId: string, organizationId: string): Promise<InventoryAccess>;
  getStockBalances(
    actorId: string,
    query: BalanceQuery,
  ): Promise<StockBalances>;
  listMovements(actorId: string, query: MovementQuery): Promise<MovementPage>;

  createStockCount(
    actorId: string,
    locationId: string,
    note?: string,
  ): Promise<{ id: string }>;
  recordCountLine(
    actorId: string,
    countId: string,
    itemId: string,
    countedMilli: number | null,
  ): Promise<void>;
  getStockCount(
    actorId: string,
    countId: string,
  ): Promise<StockCountSheet | null>;
  listStockCounts(
    actorId: string,
    query: Parameters<typeof listStockCountsWithin>[1],
  ): Promise<StockCountSummary[]>;
  postStockCount(
    actorId: string,
    countId: string,
  ): Promise<{ adjustments: number }>;
  cancelStockCount(actorId: string, countId: string): Promise<void>;
}

export function createInventoryModule(deps: InventoryDeps): InventoryModule {
  const as = <T>(actorId: string, run: (tx: InventoryClient) => Promise<T>) =>
    withOrganizationContext(
      deps.db as unknown as Parameters<typeof withOrganizationContext>[0],
      { userId: actorId },
      (client) => run(client as unknown as InventoryClient),
    ) as Promise<T>;

  return {
    createLocation: (a, input) =>
      as(a, (tx) => createLocationWithin(tx, input)),
    updateLocation: (a, id, changes) =>
      as(a, (tx) => updateLocationWithin(tx, id, changes)),
    listLocations: (a, query) => as(a, (tx) => listLocationsWithin(tx, query)),

    createItem: (a, input) => as(a, (tx) => createItemWithin(tx, input)),
    updateItem: (a, id, changes) =>
      as(a, (tx) => updateItemWithin(tx, id, changes)),
    listItems: (a, query) => as(a, (tx) => listItemsWithin(tx, query)),

    postReceipt: (a, input) => as(a, (tx) => postReceiptWithin(tx, input)),
    postIssue: (a, input) => as(a, (tx) => postIssueWithin(tx, input)),
    postWastage: (a, input) => as(a, (tx) => postWastageWithin(tx, input)),
    postReturnOut: (a, input) => as(a, (tx) => postReturnOutWithin(tx, input)),
    postTransfer: (a, input) => as(a, (tx) => postTransferWithin(tx, input)),
    reverseMovement: (a, id, why) =>
      as(a, (tx) => reverseMovementWithin(tx, id, why)),

    getAccess: (a, organizationId) =>
      as(a, (tx) => getAccessWithin(tx, organizationId)),
    getStockBalances: (a, query) =>
      as(a, (tx) => getStockBalancesWithin(tx, query)),
    listMovements: (a, query) => as(a, (tx) => listMovementsWithin(tx, query)),

    createStockCount: (a, location, note) =>
      as(a, (tx) => startStockCountWithin(tx, location, note)),
    recordCountLine: (a, count, item, counted) =>
      as(a, (tx) => recordCountLineWithin(tx, count, item, counted)),
    getStockCount: (a, count) => as(a, (tx) => getStockCountWithin(tx, count)),
    listStockCounts: (a, query) =>
      as(a, (tx) => listStockCountsWithin(tx, query)),
    postStockCount: (a, count) =>
      as(a, (tx) => postStockCountWithin(tx, count)),
    cancelStockCount: (a, count) =>
      as(a, (tx) => cancelStockCountWithin(tx, count)),
  };
}
