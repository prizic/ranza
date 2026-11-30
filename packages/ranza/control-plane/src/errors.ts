/**
 * Why the database refused, named by the SQLSTATE each `control_plane.*`
 * function raises (migration 20260916017000). The screen words each one; this
 * module only says which it was.
 *
 *   not_an_operator       CP001  the caller is not an active operator
 *   role_not_permitted    CP002  an operator whose role may not do this
 *   reason_required       CP003  a change carried no reason, or one too short
 *   not_found             CP004  the thing named does not exist
 *   invalid               CP005  an argument is not acceptable
 *   conflict              CP006  the thing is not in a state this can be done to
 */
export type ControlPlaneErrorCode =
  | "not_an_operator"
  | "role_not_permitted"
  | "reason_required"
  | "not_found"
  | "invalid"
  | "conflict";

const BY_SQLSTATE: Readonly<Record<string, ControlPlaneErrorCode>> = {
  CP001: "not_an_operator",
  CP002: "role_not_permitted",
  CP003: "reason_required",
  CP004: "not_found",
  CP005: "invalid",
  CP006: "conflict",
};

export class ControlPlaneError extends Error {
  readonly code: ControlPlaneErrorCode;

  constructor(code: ControlPlaneErrorCode, message: string) {
    super(message);
    this.name = "ControlPlaneError";
    this.code = code;
  }
}

/**
 * The SQLSTATE Prisma reports for a raw query the database refused. It arrives
 * as P2010 with the driver's own code under `meta.driverAdapterError.cause`,
 * which is where a state raised from PL/pgSQL is found — read that way so a
 * Prisma upgrade that moves it fails the integration suite, not a request.
 */
function sqlStateOf(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const meta = (error as { meta?: unknown }).meta;
  if (typeof meta !== "object" || meta === null) return null;
  const adapter = (meta as { driverAdapterError?: unknown }).driverAdapterError;
  if (typeof adapter !== "object" || adapter === null) return null;
  const cause = (adapter as { cause?: unknown }).cause;
  if (typeof cause !== "object" || cause === null) return null;
  const { originalCode, code } = cause as {
    originalCode?: unknown;
    code?: unknown;
  };
  if (typeof originalCode === "string") return originalCode;
  return typeof code === "string" ? code : null;
}

/** The database's own words for the refusal, which are written for a person. */
function messageOf(error: unknown): string {
  if (typeof error !== "object" || error === null) return "refused";
  const meta = (error as { meta?: unknown }).meta as
    { driverAdapterError?: { cause?: { message?: unknown } } } | undefined;
  const message = meta?.driverAdapterError?.cause?.message;
  return typeof message === "string" ? message : "refused";
}

/**
 * Runs a call and turns a refusal the Control Plane's functions raise into a
 * typed error. Anything else — a connection that dropped, a bug — is rethrown
 * untouched, so it is reported as the failure it is and never worded as a
 * refusal.
 */
export async function refusalsNamed<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const state = sqlStateOf(error);
    const code = state ? BY_SQLSTATE[state] : undefined;
    if (code) throw new ControlPlaneError(code, messageOf(error));
    throw error;
  }
}
