import { PaymentRefusedError, type PaymentRefusal } from "./contracts";

const CODES: ReadonlyArray<readonly [string, PaymentRefusal]> = [
  ["42501", "not_permitted"],
  ["RZP01", "out_of_bounds"],
  ["RZP02", "gateway_off"],
  ["RZP03", "intent_not_waiting"],
  ["RZP04", "folio_closed"],
  ["RZP08", "history"],
];

export function raised(error: unknown, code: string): boolean {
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

/** A refusal read from the SQLSTATE the command raised, never from its words. */
export function refusal(error: unknown): Error {
  if (error instanceof PaymentRefusedError) return error;
  for (const [code, reason] of CODES) {
    if (raised(error, code))
      return new PaymentRefusedError(reason, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
