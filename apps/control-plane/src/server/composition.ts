import "server-only";
import {
  createAuthModule,
  resolveAuthPolicy,
  type AuthPolicy,
} from "@ranza/auth";
import {
  assertControlPlaneRoleSafety,
  createControlPlaneModule,
} from "@ranza/control-plane";
import { assertUnprivileged, createPrismaClient } from "@ranza/db";

/**
 * The composition root.
 *
 * Two roles, two clients, and the separation is the security boundary:
 *
 *   CONTROL_PLANE_DATABASE_URL  ranza_control_plane  the control_plane.*
 *                               functions and nothing else — it holds no table
 *   AUTH_DATABASE_URL           ranza_auth           credentials, to sign an
 *                               operator in
 *
 * DATABASE_URL (the tenant role) is absent on purpose. This application has no
 * business reading a Property's rows as a member of its Organization; every
 * look it takes at tenant data is a function that asks which operator is
 * asking and writes a record of the answer (ADR 0070). DIRECT_URL is the
 * migration connection and owns the tables: serving a request with it would
 * switch every check off while appearing to work.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} must be set before the control plane can serve a request`,
    );
  }
  return value;
}

/**
 * A runtime connection's URL, refused by name when it is the migration one or
 * the other runtime role's. A role cannot be read from a URL, so
 * `verifyConnections` asks the database as well; "you pasted the wrong URL" is
 * the more useful refusal when it is that.
 */
function runtimeUrl(
  name: "CONTROL_PLANE_DATABASE_URL" | "AUTH_DATABASE_URL",
): string {
  const url = required(name);
  if (url === process.env.DIRECT_URL) {
    throw new Error(
      `${name} must not be the migration connection: its role owns the tables, so row-level security would not apply`,
    );
  }
  if (
    name === "CONTROL_PLANE_DATABASE_URL" &&
    url === process.env.AUTH_DATABASE_URL
  ) {
    throw new Error(
      "CONTROL_PLANE_DATABASE_URL must not be AUTH_DATABASE_URL: the control plane's role reaches the database only through control_plane.* functions, and the credential role holds tables",
    );
  }
  return url;
}

/**
 * Asks the database what both connections actually connect as, and refuses a
 * role that is not as designed. `src/instrumentation.ts` runs it once before the
 * server takes its first request.
 *
 * Its own short-lived clients rather than the composition's, so that asking does
 * not hand a raw client to anything that could reach past the modules.
 */
export async function verifyConnections(): Promise<void> {
  authPolicy();
  const controlPlaneDb = createPrismaClient(
    runtimeUrl("CONTROL_PLANE_DATABASE_URL"),
  );
  try {
    await assertControlPlaneRoleSafety(
      controlPlaneDb,
      "CONTROL_PLANE_DATABASE_URL",
    );
  } finally {
    await controlPlaneDb.$disconnect();
  }
  const authDb = createPrismaClient(runtimeUrl("AUTH_DATABASE_URL"));
  try {
    await assertUnprivileged(authDb, "AUTH_DATABASE_URL");
  } finally {
    await authDb.$disconnect();
  }
}

/**
 * The authentication controls this process runs under (ADR 0067). Resolved from
 * the environment on every call, which throws in production when one has been
 * switched off, so a misconfigured deployment stops at start-up.
 */
export function authPolicy(): AuthPolicy {
  return resolveAuthPolicy(process.env);
}

function compose() {
  const controlPlaneDb = createPrismaClient(
    runtimeUrl("CONTROL_PLANE_DATABASE_URL"),
  );
  const authDb = createPrismaClient(runtimeUrl("AUTH_DATABASE_URL"));
  const policy = authPolicy();

  const { auth, resolveRanzaUserId } = createAuthModule({
    db: authDb,
    secret: required("BETTER_AUTH_SECRET"),
    rateLimit: policy.rateLimit,
    // Prizic personnel acting across every Organization: the shortest life,
    // refreshed every quarter hour of use (OA-NB-03), under a cookie name the
    // Workspace on the same host never reads (CP-NB-05).
    session: {
      cookiePrefix: "ranza_cp",
      expiresInSeconds: 60 * 60 * 8,
      updateAgeSeconds: 60 * 15,
    },
    ...(process.env.BETTER_AUTH_URL
      ? { baseURL: process.env.BETTER_AUTH_URL }
      : {}),
  });

  return {
    auth,
    authPolicy: policy,
    // Resolve, never link: signing in here must not make a Ranza user for a
    // stranger. A person with no user is not an operator.
    resolveRanzaUserId,
    controlPlane: createControlPlaneModule({ db: controlPlaneDb }),
    probes: {
      controlPlaneDb: () => controlPlaneDb.$queryRaw`SELECT 1`,
      authDb: () => authDb.$queryRaw`SELECT 1`,
    },
    disconnect: () =>
      Promise.all([controlPlaneDb.$disconnect(), authDb.$disconnect()]),
  };
}

type Composition = ReturnType<typeof compose>;

// Next's dev server re-evaluates modules on every edit; without this the pools
// would grow with each save until the database refused more.
const globalForComposition = globalThis as typeof globalThis & {
  ranzaControlPlaneComposition?: Composition;
};

/** Built on first use, so a build never needs a reachable database. */
export function getComposition(): Composition {
  return (globalForComposition.ranzaControlPlaneComposition ??= compose());
}

/**
 * What `/api/ready` asks of the database, one question per role. Each runs
 * `getComposition()` itself, so a control plane whose configuration is wrong
 * reports that as a failed check rather than the probe throwing.
 */
export function readinessChecks(): Record<string, () => Promise<unknown>> {
  return {
    controlPlaneDb: () => getComposition().probes.controlPlaneDb(),
    authDb: () => getComposition().probes.authDb(),
  };
}

/** Releases the pools for a process asked to stop; nothing if nothing was composed. */
export async function disconnectComposition(): Promise<void> {
  const composition = globalForComposition.ranzaControlPlaneComposition;
  if (!composition) return;
  delete globalForComposition.ranzaControlPlaneComposition;
  await composition.disconnect();
}
