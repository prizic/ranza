import {
  AssigneeOutOfReachError,
  HandoverAcknowledgedError,
  HandoverOwnNoteError,
  TaskInputError,
  TaskRefusedError,
  TaskTransitionError,
} from "./contracts";

/**
 * What the database says when it refuses a write, turned into this module's
 * errors. Every command reads from here, so a refusal means the same thing
 * wherever it is raised.
 */

/** A policy said no, or a column grant did. */
const INSUFFICIENT_PRIVILEGE = "42501";
/** A check constraint, or a trigger speaking for one. */
const CHECK_VIOLATION = "23514";
/** A foreign key: the task is not there. */
const FOREIGN_KEY_VIOLATION = "23503";
/** A trigger refused a state: a move the workflow does not draw, a second acknowledgement. */
const NOT_PERMITTED_BY_STATE = "55000";

/**
 * Whether a failure carries a particular SQLSTATE. Read from the code and from
 * the message as well as Prisma's `meta`: the driver adapter reports it in one
 * place or the other depending on how the error was raised.
 */
export function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  return (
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
 * Turns what a write can raise into this module's errors, and returns anything
 * it does not recognise untouched so the caller rethrows a defect as one.
 */
export function refusal(error: unknown): Error {
  if (raised(error, CHECK_VIOLATION)) {
    if (says(error, "assignee does not reach")) {
      return new AssigneeOutOfReachError();
    }
    if (says(error, "other than its author")) {
      return new HandoverOwnNoteError();
    }
    if (says(error, "tasks that exist here")) {
      return new TaskInputError("a handover names tasks that exist here");
    }
  }
  if (raised(error, NOT_PERMITTED_BY_STATE)) {
    if (says(error, "acknowledged once")) {
      return new HandoverAcknowledgedError();
    }
    if (says(error, "cannot go from")) {
      return new TaskTransitionError({ cause: error });
    }
    return new TaskRefusedError({ cause: error });
  }
  if (
    raised(error, INSUFFICIENT_PRIVILEGE) ||
    raised(error, FOREIGN_KEY_VIOLATION)
  ) {
    return new TaskRefusedError({ cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}
