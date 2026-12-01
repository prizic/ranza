/** `loyalty_point_ledger.entry_kind`: the sign of the points belongs to the kind. */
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

/** `upsell_orders.status`. */
export type OrderStatus =
  "requested" | "approved" | "fulfilled" | "declined" | "cancelled";

/** What a Staff Member decides about a requested order. */
export type OrderDecision = "approved" | "fulfilled" | "declined";

export interface Tier {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly minPoints: number;
  readonly earnPointsPer100Minor: number;
  readonly perkSummary: string | null;
  readonly sortOrder: number;
}

export interface TierInput {
  readonly organizationId: string;
  readonly code: string;
  readonly name: string;
  readonly minPoints: number;
  readonly earnPointsPer100Minor: number;
  readonly perkSummary: string | null;
  readonly sortOrder: number;
}

/** A Guest with the points they hold now and the tier those points reach. */
export interface GuestBalance {
  readonly guestId: string;
  readonly fullName: string;
  readonly balance: number;
  readonly tierCode: string | null;
  readonly tierName: string | null;
}

export interface LedgerEntry {
  readonly id: string;
  readonly entryKind: EntryKind;
  readonly pointsDelta: number;
  readonly reason: string;
  readonly propertyId: string | null;
  readonly createdAt: Date;
}

export interface PointsInput {
  readonly guestId: string;
  readonly propertyId: string | null;
  readonly entryKind: EntryKind;
  /** Positive for an earn, negative for a redeem, either for an adjustment. */
  readonly pointsDelta: number;
  readonly reason: string;
  /** Names this entry so a repeat of the request makes no second one. */
  readonly idempotencyKey: string;
}

export interface PointsRecorded {
  readonly entryId: string;
  readonly replayed: boolean;
  readonly balance: number;
  readonly tierCode: string | null;
  readonly tierName: string | null;
}

export interface Offer {
  readonly id: string;
  readonly propertyId: string;
  readonly propertyName: string;
  readonly code: string;
  readonly titleTr: string | null;
  readonly titleEn: string | null;
  readonly titleAr: string | null;
  readonly descriptionTr: string | null;
  readonly descriptionEn: string | null;
  readonly descriptionAr: string | null;
  readonly priceMinor: number;
  readonly currency: string;
  readonly category: OfferCategory;
  readonly isActive: boolean;
}

export interface OfferInput {
  readonly propertyId: string;
  readonly code: string;
  readonly titleTr: string | null;
  readonly titleEn: string | null;
  readonly titleAr: string | null;
  readonly descriptionTr: string | null;
  readonly descriptionEn: string | null;
  readonly descriptionAr: string | null;
  readonly priceMinor: number;
  readonly currency: string;
  readonly category: OfferCategory;
  readonly isActive: boolean;
}

export interface Order {
  readonly id: string;
  readonly propertyId: string;
  readonly stayId: string;
  readonly offerId: string;
  readonly offerCode: string;
  readonly offerTitleEn: string | null;
  readonly quantity: number;
  readonly totalMinor: number;
  readonly currency: string;
  readonly status: OrderStatus;
  readonly note: string | null;
  readonly requestedByResident: boolean;
  readonly createdAt: Date;
  readonly guestName: string | null;
}

export interface OrderDecided {
  readonly orderId: string;
  readonly status: OrderStatus;
  readonly folioLineId: string | null;
}

/** What a Resident is shown of an add-on: nothing a Staff Member typed. */
export interface ResidentOffer {
  readonly offerId: string;
  readonly code: string;
  readonly titleTr: string | null;
  readonly titleEn: string | null;
  readonly titleAr: string | null;
  readonly descriptionTr: string | null;
  readonly descriptionEn: string | null;
  readonly descriptionAr: string | null;
  readonly priceMinor: number;
  readonly currency: string;
  readonly category: OfferCategory;
}

export interface ResidentOrder {
  readonly orderId: string;
  readonly offerId: string;
  readonly titleTr: string | null;
  readonly titleEn: string | null;
  readonly titleAr: string | null;
  readonly quantity: number;
  readonly totalMinor: number;
  readonly currency: string;
  readonly status: OrderStatus;
  readonly createdAt: Date;
}

export interface ResidentRequestInput {
  readonly stayId: string;
  readonly offerId: string;
  readonly quantity: number;
  readonly note: string | null;
  readonly requestKey: string;
}
