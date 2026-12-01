/**
 * What a Resident's command did, as the screen words it.
 *
 * The outcome carries no sentence: the component picks one in the reader's
 * language from `status`. Each reason the module can tell apart has a status of
 * its own, and `failed` is the only one that means the Portal is at fault.
 */
export type RefusedStatus =
  | "invalid"
  | "unavailable"
  | "too_many_open"
  | "nights"
  | "notice"
  | "not_waiting"
  | "offer_unavailable"
  | "order_state"
  | "duplicate"
  | "signed_out"
  | "failed";

export type PortalOutcome =
  | {
      status: "done";
      /** The number of the request just made, where it has one. */
      number?: number;
      /** The moment a notice was answered. */
      at?: string;
    }
  | { status: RefusedStatus };
