/**
 * Why the database refused a command, in the words a screen can act on.
 *
 * The books are written by definers that raise a named code for every refusal
 * they can explain (RZA01 to RZA07) and Postgres' own for the rest. A caller
 * that matched on message text would break the day somebody reworded one, so
 * this reads the code and nothing else.
 */
export type BooksRefusal =
  /** RZA01: the date is inside a closed period. */
  | "periodClosed"
  /** RZA02: something in the input is not acceptable, and the form can say which. */
  | "invalidInput"
  /** RZA03: this kind of entry is corrected where it was made. */
  | "notReversible"
  /** RZA04: it was already done, or the idempotency key was used for other content. */
  | "alreadyDone"
  /** RZA05: the document or period is in the wrong state for this. */
  | "wrongState"
  /** RZA06: more than is outstanding. */
  | "overOutstanding"
  /** RZA07: debits and credits differ. */
  | "unbalanced"
  /** 42501: the caller may not, or cannot see it: one answer for both. */
  | "notAllowed";

const BY_CODE: Readonly<Record<string, BooksRefusal>> = {
  RZA01: "periodClosed",
  RZA02: "invalidInput",
  RZA03: "notReversible",
  RZA04: "alreadyDone",
  RZA05: "wrongState",
  RZA06: "overOutstanding",
  RZA07: "unbalanced",
  "42501": "notAllowed",
  "23514": "invalidInput",
};

const CODE = /\b(RZA0[1-7]|42501|23514)\b/;

/** The refusal an error carries, or null when it is a fault and not an answer. */
export function refusalOf(error: unknown): BooksRefusal | null {
  if (!(error instanceof Error)) return null;
  const meta = (error as { meta?: { code?: unknown } }).meta;
  const direct =
    typeof meta?.code === "string" ? BY_CODE[meta.code] : undefined;
  if (direct) return direct;
  const found = CODE.exec(error.message)?.[1];
  return found ? (BY_CODE[found] ?? null) : null;
}
