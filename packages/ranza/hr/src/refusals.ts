import { HrInputError, HrRefusedError } from "./errors";

/**
 * What the database says when it refuses an HR write, turned into this
 * module's errors. Every command reads from here, so a refusal means the same
 * thing wherever it is raised.
 */

/** A policy said no, or a column grant did. */
const INSUFFICIENT_PRIVILEGE = "42501";
/** A check constraint, or a trigger speaking for one. */
const CHECK_VIOLATION = "23514";
const FOREIGN_KEY_VIOLATION = "23503";
const UNIQUE_VIOLATION = "23505";
/** A trigger refused a state: an approved run, a terminated employee. */
const NOT_PERMITTED_BY_STATE = "55000";
/** The exclusion constraint on approved leave (HR-S1-10). */
const EXCLUSION_VIOLATION = "23P01";
/** The partial unique index that holds a login to one record per Organization. */
const LOGIN_KEY = "hr_employees_organization_login_key";
/** Prisma's own "the row it was asked to change is not there". */
const RECORD_NOT_FOUND = "P2025";

/**
 * Whether a failure carries a particular code. Read from the code rather than
 * from a constraint name, and from the message as well as Prisma's `meta`:
 * Prisma wraps a driver error and the SQLSTATE sits in different places for a
 * model call and a raw statement.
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

function says(error: unknown, words: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.includes(words)
  );
}

/**
 * The errors the payroll and time clock functions raise by name (SQLSTATE
 * `RZH__`, a class of our own), each of which means one thing.
 */
function rzh(error: unknown): Error | null {
  const matches = (code: string) => raised(error, code);
  if (matches("RZH01")) return new HrInputError("reason");
  if (matches("RZH02"))
    return new HrRefusedError("payroll_run_not_reversible", { cause: error });
  if (matches("RZH03"))
    return new HrRefusedError("payroll_already_reversed", { cause: error });
  if (matches("RZH20")) return new HrInputError("idempotencyKey");
  if (matches("RZH21")) return new HrInputError("status");
  if (matches("RZH22")) return new HrInputError("reason");
  if (matches("RZH23"))
    return new HrRefusedError("payout_key_reused", { cause: error });
  if (matches("RZH24") || matches("RZH25")) {
    return new HrRefusedError("payout_not_payable", { cause: error });
  }
  if (matches("RZH26"))
    return new HrRefusedError("payout_already_paid", { cause: error });
  if (matches("RZH27"))
    return new HrRefusedError("payout_order", { cause: error });
  if (matches("RZH28")) return new HrInputError("dates");
  if (matches("RZH30"))
    return new HrRefusedError("clock_ambiguous", { cause: error });
  if (matches("RZH31"))
    return new HrRefusedError("clock_no_property", { cause: error });
  if (matches("RZH32"))
    return new HrRefusedError("clock_already_in", { cause: error });
  if (matches("RZH33"))
    return new HrRefusedError("clock_not_in", { cause: error });
  if (matches("RZH34"))
    return new HrRefusedError("clock_break_too_long", { cause: error });
  if (matches("RZH35")) return new HrInputError("reason");
  return null;
}

/**
 * Turns what an HR write can raise into this module's errors, and returns
 * anything it does not recognise as it was, for the host to report.
 */
export function refusal(error: unknown): Error {
  if (error instanceof HrRefusedError) return error;
  const raisedByRule = rzh(error);
  if (raisedByRule) return raisedByRule;
  if (
    raised(error, EXCLUSION_VIOLATION) &&
    says(error, "hr_deduction_rules_no_overlap")
  ) {
    return new HrRefusedError("rule_overlaps", { cause: error });
  }
  if (
    raised(error, CHECK_VIOLATION) &&
    (says(error, "hr_deduction_rules_") ||
      says(error, "brackets climb") ||
      says(error, "bracket") ||
      says(error, "parts per million"))
  ) {
    return new HrInputError("rule");
  }
  if (
    raised(error, UNIQUE_VIOLATION) &&
    says(error, "hr_time_entries_one_open_idx")
  ) {
    return new HrRefusedError("clock_already_in", { cause: error });
  }
  if (
    raised(error, INSUFFICIENT_PRIVILEGE) &&
    says(error, "approves their own hours")
  ) {
    return new HrRefusedError("time_entry_own_hours", { cause: error });
  }
  if (raised(error, EXCLUSION_VIOLATION)) {
    return new HrRefusedError("leave_overlap", { cause: error });
  }
  if (raised(error, CHECK_VIOLATION) && says(error, "one currency")) {
    return new HrRefusedError("payroll_mixed_currency", { cause: error });
  }
  if (raised(error, CHECK_VIOLATION) && says(error, "only once it has ended")) {
    return new HrRefusedError("payroll_period_not_ended", { cause: error });
  }
  if (
    raised(error, CHECK_VIOLATION) &&
    says(error, "payroll is already approved")
  ) {
    return new HrRefusedError("wage_period_approved", { cause: error });
  }
  if (
    raised(error, CHECK_VIOLATION) &&
    says(error, "before the month the person")
  ) {
    return new HrInputError("effectiveFrom");
  }
  if (raised(error, CHECK_VIOLATION) && says(error, "not ahead of it")) {
    return new HrInputError("terminatedOn");
  }
  if (
    raised(error, NOT_PERMITTED_BY_STATE) &&
    says(error, "stays terminated")
  ) {
    return new HrRefusedError("already_terminated", { cause: error });
  }
  if (raised(error, UNIQUE_VIOLATION) && says(error, LOGIN_KEY)) {
    return new HrRefusedError("already_registered", { cause: error });
  }
  if (
    raised(error, INSUFFICIENT_PRIVILEGE) ||
    raised(error, FOREIGN_KEY_VIOLATION) ||
    raised(error, UNIQUE_VIOLATION) ||
    raised(error, NOT_PERMITTED_BY_STATE) ||
    raised(error, RECORD_NOT_FOUND)
  ) {
    return new HrRefusedError("not_permitted", { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
