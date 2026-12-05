import "server-only";
import { createBrandingModule } from "@ranza/branding";
import { resolveTrustedProxyCount } from "@ranza/config";
import { assertUnprivileged, createPrismaClient } from "@ranza/db";
import {
  createStorefrontModule,
  createTurnstileVerifier,
} from "@ranza/direct-booking";
import { telemetry } from "./telemetry";

/**
 * The composition root.
 *
 * Modules receive their dependencies and never discover them (ADR 0006), so
 * this is the one place in the application that reads the environment and opens
 * a connection. There is one role here, `ranza_app` (DATABASE_URL), and that is
 * the security boundary rather than a tidiness preference: every public read and
 * write this application makes is a definer that role was granted, and the
 * tables behind them carry no grant for it at all. A privileged connection
 * would answer every page correctly and silently turn the policies off.
 *
 * DIRECT_URL (the migration role, which owns the tables) is deliberately absent
 * and AUTH_DATABASE_URL too: a visitor has no account, so nothing here may reach
 * credentials.
 *
 * Optional, and the application starts without them:
 *   TURNSTILE_SECRET_KEY, TURNSTILE_SITE_KEY  an anti-bot check on the forms,
 *                                             both or neither (see `antiBot`)
 *   STOREFRONT_CALLER_SALT                    mixed into the hash of a caller's
 *                                             address before it is stored
 *   TRUSTED_PROXY_COUNT                       how many reverse proxies stand in
 *                                             front of this application, which
 *                                             decides how much of
 *                                             X-Forwarded-For is believed
 *                                             (default 1, see `trustedProxyCount`)
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} must be set before the storefront can serve a request`,
    );
  }
  return value;
}

/**
 * The runtime URL, refused by name when it is the migration one: its role owns
 * the tables, so row-level security would not apply. Owners and BYPASSRLS roles
 * cannot be told from a URL; `verifyConnections` asks the database about those.
 */
function runtimeUrl(): string {
  const url = required("DATABASE_URL");
  if (url === process.env.DIRECT_URL) {
    throw new Error(
      "DATABASE_URL must not be the migration connection: its role owns the tables, so row-level security would not apply",
    );
  }
  return url;
}

/**
 * An anti-bot check is configured as a pair or not at all. A secret without a
 * site key would refuse every form for want of a token the page could not get,
 * and a site key without a secret would show a widget that checks nothing.
 */
export function antiBotConfiguration(): { siteKey: string } | null {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  const siteKey = process.env.TURNSTILE_SITE_KEY;
  if (!secret && !siteKey) return null;
  if (!secret || !siteKey) {
    throw new Error(
      "TURNSTILE_SECRET_KEY and TURNSTILE_SITE_KEY must be set together",
    );
  }
  return { siteKey };
}

/**
 * How many reverse proxies are in front of this application. Read once and
 * refused at start-up when it is not a whole number (`verifyConnections`), so a
 * typo stops the process instead of quietly trusting a header the caller wrote.
 */
export function trustedProxyCount(): number {
  return (globalForProxy.ranzaStorefrontTrustedProxies ??=
    resolveTrustedProxyCount(process.env));
}

const globalForProxy = globalThis as typeof globalThis & {
  ranzaStorefrontTrustedProxies?: number;
};

/**
 * Asks the database what the runtime connection actually connects as, and
 * refuses a superuser, a BYPASSRLS role, or one that owns a table.
 * `src/instrumentation.ts` runs it once, before the first request. Its own
 * short-lived client, so that asking does not hand a raw client to anything
 * that could reach past the module.
 */
export async function verifyConnections(): Promise<void> {
  antiBotConfiguration();
  trustedProxyCount();
  const db = createPrismaClient(runtimeUrl());
  try {
    await assertUnprivileged(db, "DATABASE_URL");
  } finally {
    await db.$disconnect();
  }
}

function compose() {
  const db = createPrismaClient(runtimeUrl());
  const antiBot = antiBotConfiguration();
  const secret = process.env.TURNSTILE_SECRET_KEY;
  const callerSalt = process.env.STOREFRONT_CALLER_SALT;

  return {
    antiBotSiteKey: antiBot?.siteKey ?? null,
    // What readiness asks, as a closure and not a client: the probe needs to
    // know the role answers, and a raw client would be a way past the module.
    probes: { tenantDb: () => db.$queryRaw`SELECT 1` },
    disconnect: () => db.$disconnect(),
    branding: createBrandingModule({ db }),
    storefront: createStorefrontModule({
      db,
      ...(callerSalt ? { callerSalt } : {}),
      ...(secret
        ? {
            antiBot: createTurnstileVerifier({
              secret,
              onUnreachable: (error) =>
                telemetry().logger.error("storefront.anti_bot_unreachable", {
                  error,
                }),
            }),
          }
        : {}),
    }),
  };
}

type Composition = ReturnType<typeof compose>;

// Next's dev server re-evaluates modules on every edit; without this the
// connection pool would grow with each save until the database refused more.
const globalForComposition = globalThis as typeof globalThis & {
  ranzaStorefrontComposition?: Composition;
};

/** Built on first use, so a build never needs a reachable database. */
export function getComposition(): Composition {
  return (globalForComposition.ranzaStorefrontComposition ??= compose());
}

/** What `/api/ready` asks of the database. */
export function readinessChecks(): Record<string, () => Promise<unknown>> {
  return { tenantDb: () => getComposition().probes.tenantDb() };
}

/** Releases the connection pool for a process that has been asked to stop. */
export async function disconnectComposition(): Promise<void> {
  const composition = globalForComposition.ranzaStorefrontComposition;
  if (!composition) return;
  delete globalForComposition.ranzaStorefrontComposition;
  await composition.disconnect();
}
