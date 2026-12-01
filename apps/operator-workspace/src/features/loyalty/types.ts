/**
 * What the Loyalty screen needs at run time from `@ranza/loyalty`.
 *
 * Restated rather than imported: nothing outside `src/server/` may import a
 * Ranza domain module (ADR 0007). `tests/unit/loyalty-resources-view.test.tsx`
 * fails if these lists and the module's drift apart.
 */
export const ENTRY_KINDS = ["earn", "redeem", "adjust"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const OFFER_CATEGORIES = [
  "late_checkout",
  "early_checkin",
  "transfer",
  "amenity",
  "dining",
  "upgrade",
  "other",
] as const;
export type OfferCategory = (typeof OFFER_CATEGORIES)[number];

export const ORDER_STATUSES = [
  "requested",
  "approved",
  "fulfilled",
  "declined",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type OrderDecision = "approved" | "fulfilled" | "declined";

/** The decisions an order in this state can still take: the module's own transitions. */
export function decisionsFor(status: OrderStatus): readonly OrderDecision[] {
  if (status === "requested") return ["approved", "fulfilled", "declined"];
  if (status === "approved") return ["fulfilled"];
  return [];
}

export function isEntryKind(value: unknown): value is EntryKind {
  return (ENTRY_KINDS as readonly unknown[]).includes(value);
}

export function isOfferCategory(value: unknown): value is OfferCategory {
  return (OFFER_CATEGORIES as readonly unknown[]).includes(value);
}

export function isOrderStatus(value: unknown): value is OrderStatus {
  return (ORDER_STATUSES as readonly unknown[]).includes(value);
}

/** Refusals the Loyalty commands answer with; any other is said as "not allowed". */
export const LOYALTY_REFUSALS = [
  "not_permitted",
  "invalid",
  "insufficient_points",
  "tier_threshold_taken",
  "key_conflict",
  "order_state",
  "no_open_folio",
  "offer_unavailable",
  "history_is_immutable",
] as const;
export type LoyaltyRefusal = (typeof LOYALTY_REFUSALS)[number];

export function isLoyaltyRefusal(value: string): value is LoyaltyRefusal {
  return (LOYALTY_REFUSALS as readonly string[]).includes(value);
}

/** The form fields an `invalid` outcome can name. */
export const LOYALTY_FIELDS = [
  "code",
  "name",
  "minPoints",
  "earnPointsPer100Minor",
  "perkSummary",
  "sortOrder",
  "points",
  "pointsDelta",
  "entryKind",
  "idempotencyKey",
  "reason",
  "priceMinor",
  "title",
  "currency",
  "category",
  "titleTr",
  "titleEn",
  "titleAr",
  "descriptionTr",
  "descriptionEn",
  "descriptionAr",
  "decision",
  "search",
] as const;
export type LoyaltyField = (typeof LOYALTY_FIELDS)[number];

export function isLoyaltyField(value: string): value is LoyaltyField {
  return (LOYALTY_FIELDS as readonly string[]).includes(value);
}
