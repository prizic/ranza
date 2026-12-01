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

/** A resource under maintenance cannot be booked; it is kept so its history stays. */
export type ResourceStatus = "active" | "maintenance";

export type BookingStatus = "confirmed" | "cancelled" | "completed";

export interface Resource {
  readonly id: string;
  readonly propertyId: string;
  readonly propertyName: string;
  readonly code: string;
  readonly name: string;
  readonly resourceKind: ResourceKind;
  readonly capacity: number;
  readonly hourlyRateMinor: number;
  readonly currency: string;
  readonly status: ResourceStatus;
}

export interface ResourceInput {
  readonly propertyId: string;
  readonly code: string;
  readonly name: string;
  readonly resourceKind: ResourceKind;
  readonly capacity: number;
  readonly hourlyRateMinor: number;
  readonly currency: string;
  readonly status: ResourceStatus;
}

export interface Booking {
  readonly id: string;
  readonly resourceId: string;
  readonly resourceName: string;
  readonly propertyId: string;
  readonly bookedForName: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly status: BookingStatus;
  readonly totalMinor: number;
  readonly currency: string;
  readonly stayId: string | null;
  readonly note: string | null;
}

export interface BookingInput {
  readonly resourceId: string;
  readonly bookedForName: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** When set, the price is charged to that in-house Stay's open Folio. */
  readonly stayId: string | null;
  readonly note: string | null;
}

export interface BookingMade {
  readonly bookingId: string;
  readonly totalMinor: number;
  readonly currency: string;
  readonly folioLineId: string | null;
}

/** A Stay in house now, offered when a booking is to be charged to one. */
export interface ChargeableStay {
  readonly stayId: string;
  readonly propertyId: string;
  readonly guestName: string | null;
  readonly unitName: string;
}
