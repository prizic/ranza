import type {
  ItemUom,
  LocationType,
  MovementType,
} from "@ranza/adapter-inventory";

/**
 * The words the screen lists, spelled out here so that a client component never
 * imports the adapter for a value, which would carry the database layer into
 * the browser bundle. Each list is checked against the module's own in
 * tests/unit/inventory-constants.test.ts, so one cannot drift from the other.
 */

/** The tabs, in the order they are drawn. The address's `tab` is one of these. */
export const INVENTORY_TABS = [
  "stock",
  "items",
  "movements",
  "counts",
] as const;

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
] as const satisfies readonly ItemUom[];

export const LOCATION_TYPES = [
  "main_store",
  "kitchen",
  "bar",
  "housekeeping",
  "maintenance",
  "minibar",
  "other",
] as const satisfies readonly LocationType[];

export const MOVEMENT_TYPES = [
  "receipt",
  "issue",
  "transfer_out",
  "transfer_in",
  "count_adjustment",
  "wastage",
  "return_out",
  "reversal",
] as const satisfies readonly MovementType[];
