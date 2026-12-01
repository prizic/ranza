import type {
  MatchStatus,
  PurchaseOrderStatus,
  RequisitionStatus,
  SupplierStatus,
} from "@ranza/adapter-procurement";

/**
 * The words the screen lists, spelled out here so that a client component never
 * imports the adapter for a value, which would carry the database layer into
 * the browser bundle. Each list is checked against the module's own in
 * tests/unit/procurement-constants.test.ts, so one cannot drift from the other.
 */

/** The tabs, in the order they are drawn. The address's `tab` is one of these. */
export const PROCUREMENT_TABS = [
  "orders",
  "receiving",
  "invoices",
  "requisitions",
  "suppliers",
] as const;

export const PURCHASE_ORDER_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "partially_received",
  "received",
  "closed",
  "cancelled",
] as const satisfies readonly PurchaseOrderStatus[];

export const REQUISITION_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "converted",
] as const satisfies readonly RequisitionStatus[];

export const MATCH_STATUSES = [
  "matched",
  "variance_pending_approval",
  "approved_for_payment",
  "disputed",
  "voided",
] as const satisfies readonly MatchStatus[];

export const SUPPLIER_STATUSES = [
  "active",
  "suspended",
  "archived",
] as const satisfies readonly SupplierStatus[];

/** The orders goods can still arrive against. */
export const RECEIVABLE_STATUSES: readonly PurchaseOrderStatus[] = [
  "approved",
  "partially_received",
];

/** The orders an invoice may be recorded against: anything that was ever approved and kept. */
export const INVOICEABLE_STATUSES: readonly PurchaseOrderStatus[] = [
  "approved",
  "partially_received",
  "received",
  "closed",
];

export const UNITS = [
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
export type Unit = (typeof UNITS)[number];

export function isUnit(value: string | null): value is Unit {
  return (UNITS as readonly (string | null)[]).includes(value);
}
