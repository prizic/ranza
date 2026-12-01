/**
 * The words the Distribution screen offers in its forms.
 *
 * Client components may not import a Ranza module (ADR 0007), so the lists a
 * form needs live here as plain data, the way `crm-vocabulary.ts` does.
 * `tests/unit/distribution-quote.test.ts` pins each list to the module's own,
 * so a value added to the database and the module cannot be missing from a form.
 */

export const UNIT_TYPES = ["room", "bed", "apartment", "suite"] as const;

export const MEAL_BASES = [
  "room_only",
  "bed_and_breakfast",
  "half_board",
  "full_board",
  "all_inclusive",
] as const;

export const CANCELLATION_POLICIES = [
  "flexible",
  "moderate",
  "non_refundable",
] as const;

export const RULE_KINDS = [
  "override_minor",
  "delta_minor",
  "percent_bps",
] as const;

export const CHANNEL_CODES = [
  "booking_com",
  "expedia",
  "airbnb",
  "hotels_com",
  "ical_feed",
] as const;

export const SYNC_MODES = ["pull_only", "two_way", "paused"] as const;

export const GATEWAY_PROVIDERS = ["stripe", "iyzico"] as const;
export const GATEWAY_MODES = ["sandbox", "live"] as const;
