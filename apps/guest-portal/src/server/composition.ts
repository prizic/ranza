import "server-only";
import { resolveFilesStorage } from "@ranza/config";
import {
  createFileService,
  createObjectStore,
  type FileService,
} from "@ranza/platform-files";
import { createPasswordResetSender } from "@ranza/adapter-notifications";
import {
  createAuthModule,
  PASSWORD_RESET_LIFETIME_MINUTES,
  resolveAuthPolicy,
} from "@ranza/auth";
import { createBrandingModule } from "@ranza/branding";
import { assertUnprivileged, createPrismaClient } from "@ranza/db";
import { resolveEmailTransport } from "@ranza/platform-notifications";
import { createLoyaltyModule } from "@ranza/loyalty";
import { createStaysModule } from "@ranza/stays";

/**
 * The composition root.
 *
 * Modules receive their dependencies and never discover them (ADR 0006), so
 * this is the one place in the application that reads the environment and opens
 * a connection. Three roles, three clients, and the separation is the security
 * boundary rather than a tidiness preference:
 *
 *   DATABASE_URL       ranza_app   tenant queries — RLS-subject, SELECT only
 *   AUTH_DATABASE_URL  ranza_auth  credentials — granted nothing tenant-owned
 *   DIRECT_URL         owner       migrations only; never opened here
 *
 * DIRECT_URL is deliberately absent below. It is the migration connection and
 * its role owns the tables, which means RLS does not apply to it. Using it to
 * serve a request would disable every policy at once while appearing to work —
 * and in this application the policies are the only thing between one Resident
 * and another (ADR 0009).
 *
 * @ranza/core is deliberately absent too. The Portal must never expose staff
 * controls (blueprint 4.3), and the strongest form of that is an application
 * which cannot express the question: nothing composed here can answer "which
 * Properties may this Staff Member reach".
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} must be set before the portal can serve a request`,
    );
  }
  return value;
}

/**
 * A runtime connection's URL, refused by name when it is the migration one.
 *
 * A privileged runtime connection is the failure this repository has already
 * seen once: policies stay correct and stop applying. Owners and BYPASSRLS
 * roles cannot be detected from a URL — `verifyConnections` asks the database
 * about those — but the migration role can, and "you pasted the wrong URL" is a
 * more useful refusal than "your role owns tables".
 */
function runtimeUrl(name: "DATABASE_URL" | "AUTH_DATABASE_URL"): string {
  const url = required(name);
  if (url === process.env.DIRECT_URL) {
    throw new Error(
      `${name} must not be the migration connection: its role owns the tables, so row-level security would not apply`,
    );
  }
  return url;
}

/**
 * Asks the database what both runtime connections actually connect as, and
 * refuses a superuser, a BYPASSRLS role, or one that owns a table — the check
 * the worker makes (ADR 0018, amended; OA-S1-05). `src/instrumentation.ts`
 * runs it once, before the server takes its first request.
 *
 * Its own short-lived clients rather than the composition's, so that asking
 * does not hand a raw client to anything that could reach past the modules.
 */
export async function verifyConnections(): Promise<void> {
  authPolicy();
  for (const name of ["DATABASE_URL", "AUTH_DATABASE_URL"] as const) {
    const db = createPrismaClient(runtimeUrl(name));
    try {
      await assertUnprivileged(db, name);
    } finally {
      await db.$disconnect();
    }
  }
}

/**
 * The authentication controls this process runs under (ADR 0067).
 *
 * Resolved from the environment on every call, which throws in production when
 * a control has been switched off: `verifyConnections` asks it at start-up, so
 * a misconfigured deployment stops there and not at its first sign-in.
 */
export function authPolicy() {
  return resolveAuthPolicy(process.env);
}

/**
 * What happens when somebody asks to reset a password (ADR 0069).
 *
 * The auth module is handed a function and never learns what email is. The
 * provider's settings are read here, once, and are all optional: an
 * application must start before anybody has a provider account. Outside
 * production a reset is logged as not sent, so a developer can follow the flow
 * with `NOTIFICATIONS_LOG_BODIES=true`; in production with no provider there is
 * no transport, the send fails, and the failure is reported by the auth module
 * (the person is told nothing either way, so nobody can learn which addresses
 * have accounts).
 */
function passwordResetSender() {
  const production = process.env.NODE_ENV === "production";
  const email = resolveEmailTransport({
    production,
    log: (entry) => console.info("notifications", JSON.stringify(entry)),
    includeBody: process.env.NOTIFICATIONS_LOG_BODIES === "true",
    apiKey: process.env.RESEND_API_KEY,
    fromAddress: process.env.EMAIL_FROM,
  });
  if (email.notice) {
    (production ? console.error : console.warn)(email.notice);
  }
  return createPasswordResetSender({
    emailTransport: email.transport,
    fallbackLocale: "tr",
    expiresInMinutes: PASSWORD_RESET_LIFETIME_MINUTES,
    publicOrigin: process.env.BETTER_AUTH_URL,
    allowRequestOrigin: !production,
  });
}

/**
 * The object store this process was configured with, or nothing (ADR 0074).
 * Read once per composition, and refused at start-up when half set: a store the
 * first upload would discover is broken is a store the operator learns about
 * from a user.
 */
function configuredFiles(): { files: FileService } | Record<string, never> {
  const store = createObjectStore(resolveFilesStorage(process.env));
  return store ? { files: createFileService({ store }) } : {};
}

function compose() {
  const tenantDb = createPrismaClient(runtimeUrl("DATABASE_URL"));
  const withFiles = configuredFiles();
  const authDb = createPrismaClient(runtimeUrl("AUTH_DATABASE_URL"));

  const policy = authPolicy();
  const { auth, linkRanzaUser, accountStatus } = createAuthModule({
    db: authDb,
    secret: required("BETTER_AUTH_SECRET"),
    rateLimit: policy.rateLimit,
    // A Guest's own phone: a week, refreshed once a day of use (OA-NB-03).
    session: {
      cookiePrefix: "ranza_gp",
      expiresInSeconds: 60 * 60 * 24 * 7,
      updateAgeSeconds: 60 * 60 * 24,
    },
    sendResetPassword: passwordResetSender(),
    ...(process.env.BETTER_AUTH_URL
      ? { baseURL: process.env.BETTER_AUTH_URL }
      : {}),
  });

  return {
    auth,
    authPolicy: policy,
    linkRanzaUser,
    accountStatus,
    // What readiness asks, as closures and not as clients: the probe needs to
    // know a role answers, and handing it the raw client would be handing the
    // route a way past the modules.
    probes: {
      tenantDb: () => tenantDb.$queryRaw`SELECT 1`,
      authDb: () => authDb.$queryRaw`SELECT 1`,
    },
    disconnect: () =>
      Promise.all([tenantDb.$disconnect(), authDb.$disconnect()]),
    branding: createBrandingModule({ db: tenantDb, ...withFiles }),
    stays: createStaysModule({ db: tenantDb }),
    loyalty: createLoyaltyModule({ db: tenantDb }),
  };
}

type Composition = ReturnType<typeof compose>;

// Next's dev server re-evaluates modules on every edit. Without this the
// connection pool would grow with each save until the database refused more.
// It lives here rather than in packages/db because which process reuses a
// connection is an application concern (ADR 0006).
const globalForComposition = globalThis as typeof globalThis & {
  ranzaPortalComposition?: Composition;
};

/** Built on first use, so a build never needs a reachable database. */
export function getComposition(): Composition {
  return (globalForComposition.ranzaPortalComposition ??= compose());
}

/**
 * What `/api/ready` asks of the database, one question per role.
 *
 * Each runs `getComposition()` itself, so a Portal whose configuration is wrong
 * reports that as a failed check rather than the probe throwing.
 */
export function readinessChecks(): Record<string, () => Promise<unknown>> {
  return {
    tenantDb: () => getComposition().probes.tenantDb(),
    authDb: () => getComposition().probes.authDb(),
  };
}

/**
 * Releases the connection pools, for a process that has been asked to stop.
 * Does nothing when nothing was ever composed: a Portal that never served a
 * request holds no connections, and asking would open some in order to close
 * them.
 */
export async function disconnectComposition(): Promise<void> {
  const composition = globalForComposition.ranzaPortalComposition;
  if (!composition) return;
  delete globalForComposition.ranzaPortalComposition;
  await composition.disconnect();
}
