import type {
  BookingConfirmation,
  BookingRefusal,
} from "@ranza/direct-booking";

/** What a booking form is told. Every case is one the form has words for. */
export type BookingActionResult =
  | ({ kind: "booked" | "requested" } & Omit<BookingConfirmation, "kind">)
  | { kind: BookingRefusal }
  | { kind: "invalid"; field: string }
  | { kind: "error"; reference: string | null };

export type LeadActionResult =
  | { kind: "accepted" }
  | { kind: "not_found" | "rate_limited" | "verification_failed" }
  | { kind: "invalid"; field: string }
  | { kind: "error"; reference: string | null };
