import { isSupportedLocale } from "@ranza/i18n";
import { telemetry } from "./telemetry";
import { currentViewer, permittedProperties } from "./viewer";

/**
 * What the loyalty, resources and API-key commands share (ADR 0085).
 *
 * An outcome carries no English: the screen chooses the words from `status` and
 * the reason, and the exception behind `error` goes to the log and never to the
 * page. Nothing here decides whether the viewer may: the function in the
 * database does (ADR 0012), and this file only refuses a call that cannot be
 * real before spending a round trip on it.
 */

export type CommandOutcome =
  | { status: "idle" }
  | { status: "done" }
  /** The database or the module refused, and said why. */
  | { status: "refused"; reason: string }
  /** A value the module cannot use, named by field. */
  | { status: "invalid"; field: string }
  /** Something nobody expected; it has been reported. */
  | { status: "error" };

export const REFUSED: CommandOutcome = {
  status: "refused",
  reason: "not_permitted",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export interface CommandActor {
  readonly userId: string;
  readonly organizationId: string;
}

/**
 * The signed-in user and the Organization of the Property they are working in.
 * The Organization is never taken from the request: it is found among the
 * Properties where the viewer holds the permission, so a forged id finds none.
 */
export async function commandActor(
  locale: string,
  permission: string,
  propertyId: string,
  ...ids: readonly unknown[]
): Promise<CommandActor | null> {
  if (
    !isSupportedLocale(locale) ||
    !isUuid(propertyId) ||
    !ids.every(isUuid)
  ) {
    return null;
  }
  const viewer = await currentViewer();
  if (!viewer) return null;
  const permitted = await permittedProperties(permission);
  const organizationId = permitted.find(
    (property) => property.propertyId === propertyId,
  )?.organizationId;
  return organizationId ? { userId: viewer.userId, organizationId } : null;
}

function named(error: unknown, suffix: string): error is Error {
  return error instanceof Error && error.name.endsWith(suffix);
}

/** Maps a module's error to an outcome; anything else is reported and answered `error`. */
export function outcomeOf(
  command: string,
  context: Record<string, string>,
  error: unknown,
): CommandOutcome {
  if (named(error, "RefusedError")) {
    const reason = (error as Error & { reason?: unknown }).reason;
    return {
      status: "refused",
      reason: typeof reason === "string" ? reason : "not_permitted",
    };
  }
  if (named(error, "InputError")) {
    const field = (error as Error & { field?: unknown }).field;
    return {
      status: "invalid",
      field: typeof field === "string" ? field : "unknown",
    };
  }
  telemetry().logger.error(`${command}_failed`, { ...context, error });
  return { status: "error" };
}
