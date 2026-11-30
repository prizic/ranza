/**
 * What the inventory module says about itself.
 *
 * Quantities are whole milli-units of an item's unit of measure: 1.5 kg is 1500
 * and 2 pieces is 2000. Money is whole minor units of the item's currency, per
 * whole unit of measure (so 3.00 a kilogram is 300). Nothing here is a float,
 * and the database refuses one: every figure is a bigint there.
 *
 * A scope is the place stock is held at. The module does not know what one is;
 * the host does, and says so in its adapter.
 */

export const ITEM_UOMS = [
  "piece",
  "kg",
  "g",
  "l",
  "ml",
  "pack",
  "box",
  "bottle",
  "meter",
] as const;
export type ItemUom = (typeof ITEM_UOMS)[number];

export const LOCATION_TYPES = [
  "main_store",
  "kitchen",
  "bar",
  "housekeeping",
  "maintenance",
  "minibar",
  "other",
] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const MOVEMENT_TYPES = [
  "receipt",
  "issue",
  "transfer_out",
  "transfer_in",
  "count_adjustment",
  "wastage",
  "return_out",
  "reversal",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** The types a caller posts directly; the rest have a command of their own. */
export type PostedMovementType = "receipt" | "issue" | "wastage" | "return_out";

export const STOCK_COUNT_STATUSES = ["draft", "posted", "cancelled"] as const;
export type StockCountStatus = (typeof STOCK_COUNT_STATUSES)[number];

/** The events this module publishes to the outbox. */
export const INVENTORY_EVENTS = {
  movementPosted: "inventory.movement_posted",
  lowStockReached: "inventory.low_stock_reached",
} as const;

/** Bounds, shared by the commands and by whoever draws a form for them. */
export const LIMITS = {
  sku: { max: 64 },
  name: { max: 200 },
  category: { max: 80 },
  code: { max: 32 },
  reason: { min: 3, max: 500 },
  note: { max: 500 },
  idempotencyKey: { max: 200 },
  /** A page of the ledger. */
  movementsPage: { default: 50, max: 200 },
} as const;

export interface InventoryScope {
  organizationId: string;
  scopeId: string;
}

export interface LocationSummary {
  id: string;
  organizationId: string;
  scopeId: string;
  code: string;
  name: string;
  locationType: LocationType;
  isActive: boolean;
  createdAt: Date;
}

export interface ItemSummary {
  id: string;
  organizationId: string;
  sku: string;
  name: string;
  category: string;
  uom: ItemUom;
  reorderLevelMilli: number;
  defaultUnitCostMinor: number;
  currency: string;
  isActive: boolean;
  createdAt: Date;
}

export interface StockBalance {
  scopeId: string;
  locationId: string;
  locationCode: string;
  locationName: string;
  itemId: string;
  sku: string;
  itemName: string;
  category: string;
  uom: ItemUom;
  currency: string;
  onHandMilli: number;
  reorderLevelMilli: number;
  /** Valued at the weighted average cost of what came in. */
  valueMinor: number;
  /** True when a reorder level is set and on hand is at or under it. */
  isLow: boolean;
}

export interface CurrencyTotal {
  currency: string;
  valueMinor: number;
}

export interface StockBalances {
  rows: StockBalance[];
  /** One total per currency: items may be priced in different ones. */
  valuation: CurrencyTotal[];
  lowCount: number;
}

export interface MovementSummary {
  id: string;
  scopeId: string;
  itemId: string;
  sku: string;
  itemName: string;
  uom: ItemUom;
  locationId: string;
  locationCode: string;
  movementType: MovementType;
  deltaMilli: number;
  unitCostMinor: number;
  currency: string;
  reason: string;
  referenceType: string | null;
  referenceId: string | null;
  pairedMovementId: string | null;
  /** The movement that answers this one, when it has been reversed. */
  reversedByMovementId: string | null;
  recordedBy: string;
  /** For a name to read; null when the account is no longer visible. */
  recordedByEmail: string | null;
  recordedAt: Date;
}

export interface MovementPage {
  rows: MovementSummary[];
  nextCursor: string | null;
}

export interface StockCountSummary {
  id: string;
  scopeId: string;
  locationId: string;
  locationCode: string;
  status: StockCountStatus;
  note: string | null;
  createdBy: string;
  createdByEmail: string | null;
  createdAt: Date;
  postedAt: Date | null;
  adjustments: number | null;
  countedLines: number;
}

export interface StockCountLine {
  itemId: string;
  sku: string;
  itemName: string;
  uom: ItemUom;
  countedMilli: number | null;
  /** What the ledger says now, so a variance can be previewed before posting. */
  currentMilli: number;
  /** Frozen when the count was posted. */
  systemMilli: number | null;
  varianceMilli: number | null;
}

export interface StockCountSheet extends StockCountSummary {
  lines: StockCountLine[];
}

/** What a caller may ask of a posted movement. */
export interface MovementInput {
  scopeId: string;
  itemId: string;
  locationId: string;
  /** Positive, in milli-units: the command applies the sign its type needs. */
  quantityMilli: number;
  reason: string;
  /** What this movement answers, in the host's terms: a goods receipt, a recipe. */
  referenceType?: string | undefined;
  referenceId?: string | undefined;
  /** Spent by one movement per Organization: a retry finds that movement. */
  idempotencyKey?: string | undefined;
}

export interface ReceiptInput extends MovementInput {
  /** Per whole unit, in minor units. Defaults to the item's default cost. */
  unitCostMinor?: number | undefined;
}

export interface TransferInput {
  itemId: string;
  fromLocationId: string;
  toLocationId: string;
  quantityMilli: number;
  reason: string;
  idempotencyKey?: string | undefined;
}

export interface TransferResult {
  outMovementId: string;
  inMovementId: string;
}

export interface NewItem {
  organizationId: string;
  sku: string;
  name: string;
  category: string;
  uom: ItemUom;
  reorderLevelMilli?: number | undefined;
  defaultUnitCostMinor?: number | undefined;
  currency: string;
}

export interface ItemChanges {
  name?: string | undefined;
  category?: string | undefined;
  reorderLevelMilli?: number | undefined;
  defaultUnitCostMinor?: number | undefined;
  isActive?: boolean | undefined;
}

export interface NewLocation extends InventoryScope {
  code: string;
  name: string;
  locationType: LocationType;
}

export interface LocationChanges {
  name?: string | undefined;
  isActive?: boolean | undefined;
}

/** Something typed is outside what the module accepts. `field` names it when it can. */
export class InventoryInputError extends Error {
  readonly field: string | undefined;
  constructor(message: string, field?: string) {
    super(message);
    this.name = "InventoryInputError";
    this.field = field;
  }
}

/**
 * Why the database refused a command. One class and a reason, so a screen can
 * word each in the reader's language without matching on messages.
 */
export const REFUSAL_REASONS = [
  /** Permission, reach, entitlement, capability or Subscription: said alike. */
  "not_permitted",
  "insufficient_stock",
  "key_reused",
  "not_reversible",
  "count_state",
  "bad_transfer",
  "retired",
  /** A SKU, a location code, or a second reversal of one movement. */
  "duplicate",
] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];

export class InventoryRefusedError extends Error {
  readonly reason: RefusalReason;
  constructor(reason: RefusalReason, options?: { cause?: unknown }) {
    super(`inventory refused: ${reason}`, options);
    this.name = "InventoryRefusedError";
    this.reason = reason;
  }
}
