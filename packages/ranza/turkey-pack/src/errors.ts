/**
 * Why a Turkey pack command did not happen.
 *
 * Two classes and a reason on each, so the host chooses the words in the
 * reader's language (ADR 0023) and this module never writes any. An error that
 * is neither is a defect or an outage, and the host reports it.
 */

/** What the caller typed that cannot be used. Raised before or by a check. */
export type TurkeyPackField =
  | "facility"
  | "idempotencyKey"
  | "payload"
  | "document"
  | "buyer"
  | "series"
  | "reason"
  | "category"
  | "retention"
  | "request"
  | "decision"
  | "note";

export class TurkeyPackInputError extends Error {
  constructor(readonly field: TurkeyPackField) {
    super(`${field} cannot be used`);
    this.name = "TurkeyPackInputError";
  }
}

export type TurkeyPackRefusalReason =
  /** A policy or a gate said no, or the row is out of reach or absent. One answer for all. */
  | "not_permitted"
  | "no_identity_document"
  | "kbs_off"
  | "wrong_stay_state"
  | "key_reused"
  | "bad_transition"
  | "series_not_found"
  | "series_exists"
  | "series_kind_not_issuable"
  | "wrong_date"
  | "currency_not_supported"
  | "document_totals_changed"
  | "document_exists"
  | "payload_changed"
  | "transport_unavailable"
  | "transport_rejected"
  | "guest_erased"
  | "request_answered"
  | "no_legal_hold"
  | "erasure_blocked";

export class TurkeyPackRefusedError extends Error {
  constructor(readonly reason: TurkeyPackRefusalReason) {
    super(`refused: ${reason}`);
    this.name = "TurkeyPackRefusedError";
  }
}
