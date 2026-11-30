import { InventoryRefusedError, type RefusalReason } from "./contracts";

/**
 * What the database says when it refuses an inventory write, turned into this
 * module's error. Read from the SQLSTATE and never from the message: the
 * message may quote a row.
 */
const REASON_BY_CODE: Readonly<Record<string, RefusalReason>> = {
  "42501": "not_permitted",
  RZI01: "insufficient_stock",
  RZI02: "key_reused",
  RZI03: "not_reversible",
  RZI04: "count_state",
  RZI05: "bad_transfer",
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
    return new InventoryRefusedError(reason, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
