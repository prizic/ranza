import { telemetry } from "./telemetry";

/**
 * What a desk command did, for the screen to word in the reader's language.
 *
 * The outcome carries no English: the component chooses the sentence from
 * `status`, and every reason the modules can tell apart has a status of its
 * own. `failed` is the one that is not a reason: a fault nobody planned for,
 * recorded here and said to the person as a fault, with nothing changed.
 */
export type DeskStatus =
  | "done"
  /** Something typed is outside what the module accepts; `field` names it when it can. */
  | "invalid"
  /** The viewer's permission, or the page being older than the truth: said alike. */
  | "refused"
  /** A service request that is closed or was already raised to a work order. */
  | "unavailable"
  /** A service request with no room: the desk must name one. */
  | "needsRoom"
  /** A vendor of that name is already on the Property's list. */
  | "duplicate"
  /** A part cannot be recorded on a cancelled work order. */
  | "partRefused"
  | "failed";

export interface DeskOutcome {
  status: DeskStatus;
  field?: string;
  /** The work order a command raised, or recorded a part on. */
  number?: number;
}

/**
 * Matched by name and not by class: a class imported through a second copy of a
 * module in the server bundle is a different constructor.
 */
function named(error: unknown, name: string): error is Error {
  return error instanceof Error && error.name === name;
}

/**
 * What a command's failure becomes. Every refusal a module raises on purpose
 * maps to a status; anything else is a defect, so it is recorded by kind
 * and code and the person is told it failed. Only the operation is logged, never
 * what was typed: a notice, a leave reason and a Wi-Fi password are not for a
 * log.
 */
export function deskOutcomeOf(error: unknown, operation: string): DeskOutcome {
  if (named(error, "PortalNoticeInputError")) {
    const { field } = error as Error & { field?: unknown };
    return typeof field === "string"
      ? { status: "invalid", field }
      : { status: "invalid" };
  }
  if (
    named(error, "AttendanceInputError") ||
    named(error, "MaintenanceInputError")
  ) {
    return error.message.includes("already listed")
      ? { status: "duplicate" }
      : { status: "invalid" };
  }
  if (
    named(error, "ServiceRequestRefusedError") ||
    named(error, "AttendanceRefusedError") ||
    named(error, "GuestWriteError") ||
    named(error, "MaintenanceRefusedError")
  ) {
    return { status: "refused" };
  }
  if (named(error, "EscalationRefusedError")) {
    const { reason } = error as Error & { reason?: unknown };
    return { status: reason === "needs_room" ? "needsRoom" : "unavailable" };
  }
  if (named(error, "PartRefusedError")) return { status: "partRefused" };

  telemetry().logger.error("desk.command_failed", {
    operation,
    meta: describeFailure(error),
  });
  return { status: "failed" };
}

/**
 * The kind of failure and the database's own code, never its message: a
 * Postgres constraint error quotes the failing row, and the row may hold a
 * Wi-Fi password, a leave reason or a note about a Resident.
 */
function describeFailure(error: unknown): { errorName: string; code?: string } {
  const errorName = error instanceof Error ? error.name : typeof error;
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : undefined;
  return code === undefined ? { errorName } : { errorName, code };
}
