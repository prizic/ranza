import { ProcurementRefusedError, type RefusalReason } from "./contracts";

/**
 * What the database says when it refuses a procurement write, turned into this
 * module's error. Read from the SQLSTATE and never from the message: the
 * message may quote a row.
 *
 * RZI01, RZI02 and RZI06 are inventory's own. A goods receipt and a supplier
 * return post stock through inventory's command, so its refusals arrive here
 * unchanged and are said in the same words as procurement's.
 */
const REASON_BY_CODE: Readonly<Record<string, RefusalReason>> = {
  "42501": "not_permitted",
  RZP01: "over_receipt",
  RZP02: "key_reused",
  RZP03: "wrong_state",
  RZP04: "bad_lines",
  RZP05: "over_return",
  RZP06: "retired",
  RZP07: "item_missing",
  RZP08: "reason_required",
  RZP09: "currency_mismatch",
  RZI01: "insufficient_stock",
  RZI02: "key_reused",
  RZI06: "retired",
  "23505": "duplicate",
};

/**
 * The SQLSTATE a failure carries. Prisma reports it on the driver's cause, and
 * on some paths only inside the message, so both are read.
 */
export function sqlStateOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  const fromCause = meta?.driverAdapterError?.cause?.code;
  if (typeof fromCause === "string") return fromCause;
  if (typeof message === "string") {
    for (const code of Object.keys(REASON_BY_CODE)) {
      if (message.includes(code)) return code;
    }
  }
  return undefined;
}

/** Turns what a command raised into this module's error, or rethrows it. */
export function refusalOf(error: unknown): Error {
  const code = sqlStateOf(error);
  const reason = code === undefined ? undefined : REASON_BY_CODE[code];
  if (reason !== undefined) {
    return new ProcurementRefusedError(reason, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
