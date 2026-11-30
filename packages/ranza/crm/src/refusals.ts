import { CrmRefusedError } from "./contracts";

/**
 * What the database says when it refuses a CRM write, turned into this
 * module's error. The commands raise their own SQLSTATEs (the RZC family) for
 * every refusal they can explain, so a refusal is read from its code and never
 * from its wording.
 */

const CODES: ReadonlyArray<
  readonly [string, ConstructorParameters<typeof CrmRefusedError>[0]]
> = [
  ["42501", "not_permitted"],
  ["RZC01", "out_of_bounds"],
  ["RZC03", "name_taken"],
  ["RZC04", "campaign_not_draft"],
  ["RZC05", "no_words_in_language"],
  ["RZC07", "already_answered"],
  ["RZC08", "history"],
  ["RZG02", "guest_erased"],
];

/**
 * Whether a failure carries a SQLSTATE. Read from the code and from the message
 * as well as Prisma's `meta`: Prisma wraps a driver error and the SQLSTATE sits
 * in different places for a model call and a raw statement.
 */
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

/**
 * Turns what a CRM write can raise into this module's error, and returns
 * anything it does not recognise as it was, for the host to report.
 */
export function refusal(error: unknown): Error {
  if (error instanceof CrmRefusedError) return error;
  for (const [code, reason] of CODES) {
    if (raised(error, code))
      return new CrmRefusedError(reason, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
