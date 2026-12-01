/**
 * What the Resources screen needs at run time from `@ranza/resources`.
 *
 * Restated rather than imported: nothing outside `src/server/` may import a
 * Ranza domain module (ADR 0007). `tests/unit/loyalty-resources-view.test.tsx`
 * fails if these lists and the module's drift apart.
 */
export const RESOURCE_KINDS = [
  "meeting_room",
  "parking",
  "spa",
  "cabana",
  "workspace",
  "equipment",
  "other",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const RESOURCE_STATUSES = ["active", "maintenance"] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];

export const BOOKING_STATUSES = [
  "confirmed",
  "cancelled",
  "completed",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export function isResourceKind(value: unknown): value is ResourceKind {
  return (RESOURCE_KINDS as readonly unknown[]).includes(value);
}

export function isResourceStatus(value: unknown): value is ResourceStatus {
  return (RESOURCE_STATUSES as readonly unknown[]).includes(value);
}

export function isBookingStatus(value: unknown): value is BookingStatus {
  return (BOOKING_STATUSES as readonly unknown[]).includes(value);
}

/** Refusals the Resources commands answer with; any other is said as "refused". */
export const RESOURCE_REFUSALS = [
  "not_permitted",
  "invalid",
  "slot_taken",
  "code_in_use",
  "not_open_for_booking",
  "no_open_folio",
  "booking_state",
  "stay_not_chargeable",
] as const;
export type ResourceRefusal = (typeof RESOURCE_REFUSALS)[number];

export function isResourceRefusal(value: string): value is ResourceRefusal {
  return (RESOURCE_REFUSALS as readonly string[]).includes(value);
}

/** The form fields an `invalid` outcome can name. */
export const RESOURCE_FIELDS = [
  "code",
  "name",
  "resourceKind",
  "capacity",
  "hourlyRateMinor",
  "currency",
  "status",
  "bookedForName",
  "date",
  "startTime",
  "durationMinutes",
  "startsAt",
  "endsAt",
  "stayId",
  "note",
] as const;
export type ResourceField = (typeof RESOURCE_FIELDS)[number];

export function isResourceField(value: string): value is ResourceField {
  return (RESOURCE_FIELDS as readonly string[]).includes(value);
}
