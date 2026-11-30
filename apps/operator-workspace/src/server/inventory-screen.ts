import "server-only";
import {
  INVENTORY_LIMITS,
  MOVEMENT_TYPES,
  type InventoryAccess,
  type ItemSummary,
  type LocationSummary,
  type MovementPage,
  type MovementType,
  type StockBalances,
  type StockCountSheet,
  type StockCountSummary,
} from "@ranza/adapter-inventory";
import { INVENTORY_TABS } from "../features/inventory/constants";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * What the Inventory screen reads, in one funnel.
 *
 * The viewer's id goes to the database with every read and the policies decide
 * what comes back, so nothing here checks a permission: a Property the viewer
 * may not open yields empty lists, which is also what a stocked-but-empty one
 * yields, and the page has already asked the gate whether to draw the screen at
 * all. `access` is for drawing buttons only; every command asks again.
 */

export type InventoryTab = (typeof INVENTORY_TABS)[number];

export const MOVEMENT_PAGE = INVENTORY_LIMITS.movementsPage.default;

/** The longest each typed field may be, for the forms' own `maxLength`. */
export const INVENTORY_FIELD_LIMITS = {
  sku: INVENTORY_LIMITS.sku.max,
  name: INVENTORY_LIMITS.name.max,
  category: INVENTORY_LIMITS.category.max,
  code: INVENTORY_LIMITS.code.max,
};

/** What the address asks of the screen. Anything not understood is dropped. */
export interface InventoryQuery {
  tab: InventoryTab;
  lowOnly: boolean;
  locationId: string | null;
  itemId: string | null;
  movementType: MovementType | null;
  cursor: string | null;
  countId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidOrNull(value: string | undefined): string | null {
  return value !== undefined && UUID.test(value) ? value : null;
}

/**
 * The address, read defensively: it is typed by hand and shared in chat, so a
 * value that is not one of ours means "no filter", never an error page.
 */
export function readInventoryQuery(search: {
  tab?: string;
  low?: string;
  location?: string;
  item?: string;
  type?: string;
  cursor?: string;
  count?: string;
}): InventoryQuery {
  const tab = INVENTORY_TABS.find((candidate) => candidate === search.tab);
  const movementType = MOVEMENT_TYPES.find(
    (candidate) => candidate === search.type,
  );
  return {
    tab: tab ?? "stock",
    lowOnly: search.low === "1",
    locationId: uuidOrNull(search.location),
    itemId: uuidOrNull(search.item),
    movementType: movementType ?? null,
    cursor:
      search.cursor !== undefined && search.cursor.length <= 300
        ? search.cursor
        : null,
    countId: uuidOrNull(search.count),
  };
}

export interface InventoryScreen {
  access: InventoryAccess;
  locations: LocationSummary[];
  items: ItemSummary[];
  balances: StockBalances;
  movements: MovementPage;
  counts: StockCountSummary[];
  openCount: StockCountSheet | null;
}

const NOTHING: InventoryScreen = {
  access: { mayView: false, mayManage: false, mayAdjust: false },
  locations: [],
  items: [],
  balances: { rows: [], valuation: [], lowCount: 0 },
  movements: { rows: [], nextCursor: null },
  counts: [],
  openCount: null,
};

/**
 * One Property's stock, for the tab the address names. The lists every tab and
 * every dialog needs (locations, items, access) are always read; the heavy
 * ones, balances, a page of the ledger and the counts, only when their tab is
 * open, so switching tabs is one read of what is shown and not four.
 */
export async function inventoryScreen(
  scope: { organizationId: string; propertyId: string },
  query: InventoryQuery,
): Promise<InventoryScreen> {
  const viewer = await currentViewer();
  if (!viewer) return NOTHING;
  const inventory = getComposition().inventory;
  const actor = viewer.userId;

  const [access, locations, items] = await Promise.all([
    inventory.access(actor, scope.organizationId),
    inventory.listLocations(actor, scope, true),
    inventory.listItems(actor, scope.organizationId, true),
  ]);

  const [balances, movements, counts, openCount] = await Promise.all([
    query.tab === "stock"
      ? inventory.balances(actor, scope, {
          ...(query.locationId ? { locationId: query.locationId } : {}),
          ...(query.itemId ? { itemId: query.itemId } : {}),
          lowOnly: query.lowOnly,
        })
      : NOTHING.balances,
    query.tab === "movements"
      ? inventory.movements(actor, scope, {
          limit: MOVEMENT_PAGE,
          ...(query.locationId ? { locationId: query.locationId } : {}),
          ...(query.itemId ? { itemId: query.itemId } : {}),
          ...(query.movementType ? { movementType: query.movementType } : {}),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        })
      : NOTHING.movements,
    query.tab === "counts"
      ? inventory.counts(actor, scope, {})
      : NOTHING.counts,
    query.tab === "counts" && query.countId
      ? inventory.count(actor, query.countId)
      : null,
  ]);

  return { access, locations, items, balances, movements, counts, openCount };
}
