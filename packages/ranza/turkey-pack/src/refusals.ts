import {
  type TurkeyPackField,
  TurkeyPackInputError,
  type TurkeyPackRefusalReason,
  TurkeyPackRefusedError,
} from "./errors";

/**
 * What the database says when it refuses a write, turned into this module's
 * errors. SQLSTATE `RZK__` is KBS, `RZF__` the fiscal documents and `RZV__`
 * KVKK, classes of our own; each code means one thing. `RZG05` is Guest 360's
 * refusal to erase a Guest with an open Folio, which a KVKK erasure meets.
 */

function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const {
    meta,
    message,
    code: ownCode,
  } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
    code?: unknown;
  };
  return (
    ownCode === code ||
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

const INPUT: Readonly<Record<string, TurkeyPackField>> = {
  RZK01: "facility",
  RZK03: "payload",
  RZF01: "document",
  RZF09: "buyer",
  RZV01: "request",
};

const REFUSED: Readonly<Record<string, TurkeyPackRefusalReason>> = {
  "42501": "not_permitted",
  RZK02: "no_identity_document",
  RZK04: "kbs_off",
  RZK05: "key_reused",
  RZK06: "wrong_stay_state",
  RZK07: "bad_transition",
  RZF02: "series_not_found",
  RZF03: "series_exists",
  RZF04: "wrong_date",
  RZF05: "key_reused",
  RZF06: "document_totals_changed",
  RZF07: "series_kind_not_issuable",
  RZF08: "currency_not_supported",
  RZF10: "document_exists",
  RZF11: "bad_transition",
  RZV02: "guest_erased",
  RZV03: "request_answered",
  RZV04: "no_legal_hold",
  RZG05: "erasure_blocked",
};

/** The error a failed statement stands for; anything not named is rethrown as it was. */
export function refusal(error: unknown): unknown {
  if (error instanceof TurkeyPackInputError) return error;
  if (error instanceof TurkeyPackRefusedError) return error;
  for (const [code, field] of Object.entries(INPUT)) {
    if (raised(error, code)) return new TurkeyPackInputError(field);
  }
  for (const [code, reason] of Object.entries(REFUSED)) {
    if (raised(error, code)) return new TurkeyPackRefusedError(reason);
  }
  return error;
}
