export const UNIT_TYPES = ["room", "bed", "apartment", "suite"] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const MEAL_BASES = [
  "room_only",
  "bed_and_breakfast",
  "half_board",
  "full_board",
  "all_inclusive",
] as const;
export type MealBasis = (typeof MEAL_BASES)[number];

export const CANCELLATION_POLICIES = [
  "flexible",
  "moderate",
  "non_refundable",
] as const;
export type CancellationPolicy = (typeof CANCELLATION_POLICIES)[number];

export const RULE_KINDS = [
  "override_minor",
  "delta_minor",
  "percent_bps",
] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export const CHANNEL_CODES = [
  "booking_com",
  "expedia",
  "airbnb",
  "hotels_com",
  "ical_feed",
] as const;
export type ChannelCode = (typeof CHANNEL_CODES)[number];

export const SYNC_MODES = ["pull_only", "two_way", "paused"] as const;
export type SyncMode = (typeof SYNC_MODES)[number];

export interface RatePlanRow {
  id: string;
  propertyId: string;
  code: string;
  name: string;
  mealBasis: MealBasis;
  cancellationPolicy: CancellationPolicy;
  /** Basis points: 10000 is the whole price, -1000 is ten per cent off. */
  adjustmentBps: number;
  currency: string;
  isActive: boolean;
}

export interface RateRuleRow {
  id: string;
  ratePlanId: string;
  unitType: UnitType | null;
  name: string;
  startsOn: string;
  endsOn: string;
  /** ISO weekdays, Monday 1 to Sunday 7; null is every day. */
  daysOfWeek: number[] | null;
  ruleKind: RuleKind;
  /** Minor units for override and delta, basis points for percent. Text, never a float. */
  valueAmount: string;
  priority: number;
  isActive: boolean;
}

export interface RestrictionRow {
  id: string;
  ratePlanId: string | null;
  unitType: UnitType | null;
  startsOn: string;
  endsOn: string;
  stopSell: boolean;
  minStayNights: number | null;
  maxStayNights: number | null;
  closedToArrival: boolean;
  closedToDeparture: boolean;
}

export type QuoteViolationCode =
  | "plan_inactive"
  | "no_base_rate"
  | "stop_sell"
  | "min_stay"
  | "max_stay"
  | "closed_to_arrival"
  | "closed_to_departure"
  | "negative_rate";

export interface QuoteViolation {
  code: QuoteViolationCode;
  date?: string;
  required?: number;
  allowed?: number;
}

export interface QuoteNight {
  date: string;
  baseMinor: string | null;
  planMinor: string | null;
  ruleId: string | null;
  ruleName: string | null;
  amountMinor: string | null;
}

export interface StayQuote {
  currency: string;
  nights: QuoteNight[];
  /** Null when any night has no price: no price is never zero. */
  totalMinor: string | null;
  violations: QuoteViolation[];
  bookable: boolean;
}

export interface ForecastRow {
  horizonDays: 30 | 60 | 90;
  availableNights: number;
  bookedNights: number;
  pricedNights: number;
  revenueMinor: string;
  occupancyBps: number;
  adrMinor: string | null;
  revparMinor: string | null;
  currency: string;
}

export interface ChannelConnectionRow {
  id: string;
  propertyId: string;
  channelCode: ChannelCode;
  externalPropertyId: string;
  feedUrl: string | null;
  defaultRatePlanId: string | null;
  syncMode: SyncMode;
  status: "connected" | "degraded" | "disconnected";
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface ChannelImportRow {
  id: string;
  connectionId: string;
  channelCode: ChannelCode;
  externalBookingId: string;
  status: "imported" | "conflict";
  conflictReason: string | null;
  unitType: UnitType;
  startsOn: string;
  endsOn: string;
  quotedTotalMinor: string | null;
  reservationId: string | null;
}

export interface ChannelSyncLogRow {
  id: string;
  connectionId: string;
  direction: "pull" | "push";
  outcome: "succeeded" | "partial" | "failed";
  recordsCount: number;
  importedCount: number;
  conflictCount: number;
  errorCode: string | null;
  createdAt: string;
}

export type DistributionRefusal =
  | "not_permitted"
  | "out_of_bounds"
  | "unknown_plan"
  | "channel_paused"
  | "history"
  | "adapter_unavailable"
  /** A feed address that is not public https, which this server will not read. */
  | "feed_not_public";

export class DistributionRefusedError extends Error {
  readonly reason: DistributionRefusal;
  constructor(reason: DistributionRefusal, options?: ErrorOptions) {
    super(reason, options);
    this.name = "DistributionRefusedError";
    this.reason = reason;
  }
}
