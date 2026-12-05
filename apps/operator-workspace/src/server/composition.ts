import "server-only";
import { resolveTxt } from "node:dns/promises";
import {
  resolveFilesStorage,
  resolvePaymentsConfiguration,
  resolveWebhookEncryptionConfiguration,
} from "@ranza/config";
import {
  createFileService,
  createObjectStore,
  type FileService,
} from "@ranza/platform-files";
import { createAccommodationModule } from "@ranza/accommodation";
import { createAttendanceModule } from "@ranza/attendance";
import { createPaymentPlansModule } from "@ranza/payment-plans";
import {
  PaymentRefusedError,
  createIyzicoGateway,
  createPaymentWebhookHandler,
  createPaymentsModule,
  createResilientFetch,
  createSandboxFetch,
  createSecretCipher,
  createStripeGateway,
  parseEncryptionKey,
  type FetchLike,
  type PaymentWebhookHandler,
  type SecretCipher,
} from "@ranza/payments";
import { createTasksModule } from "@ranza/adapter-tasks";
import { createPropertyInventory } from "@ranza/adapter-inventory";
import { createPropertyProcurement } from "@ranza/adapter-procurement";
import {
  createPasswordResetSender,
  queuePortalInvitationEmail,
  queueStaffInvitationEmail,
} from "@ranza/adapter-notifications";
import {
  createAuthModule,
  PASSWORD_RESET_LIFETIME_MINUTES,
  resolveAuthPolicy,
} from "@ranza/auth";
import { createBrandingModule } from "@ranza/branding";
import { createBusinessDayModule } from "@ranza/business-day";
import { createCoreModule } from "@ranza/core";
import { createCrmModule } from "@ranza/crm";
import { createDataExportModule } from "@ranza/data-export";
import {
  createDistributionModule,
  createIcalFeedAdapter,
  createSafeIcalFetch,
} from "@ranza/distribution";
import {
  assertUnprivileged,
  createPrismaClient,
  withOrganizationContext,
} from "@ranza/db";
import { createFoliosModule } from "@ranza/folios";
import { createGuestServicesModule } from "@ranza/guest-services";
import { createGuestsModule } from "@ranza/guests";
import { createHousekeepingModule } from "@ranza/housekeeping";
import { createHrModule } from "@ranza/hr";
import { createFoodAndBeverageModule } from "@ranza/food-and-beverage";
import { createTurkeyPackModule } from "@ranza/turkey-pack";
import { createImportsModule } from "@ranza/imports";
import {
  createApiKeyCommands,
  createIntegrationsModule,
  createPublicApi,
  keyringFromConfiguration,
  type WebhookKeyring,
} from "@ranza/integrations";
import { createLoyaltyModule } from "@ranza/loyalty";
import { createResourcesModule } from "@ranza/resources";
import { createMaintenanceModule } from "@ranza/maintenance";
import { createStorefrontModule } from "@ranza/direct-booking";
import { createRatesModule } from "@ranza/rates";
import { createReservationsModule } from "@ranza/reservations";
import { createStaffModule } from "@ranza/staff";
import {
  createMailWebhookHandler,
  listMessages,
  resolveEmailTransport,
  retryDeadLetter,
  type MailWebhookHandler,
} from "@ranza/platform-notifications";
import { resolveResendWebhookSecret } from "@ranza/config";
import { createStaysModule } from "@ranza/stays";
import { telemetry } from "./telemetry";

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
 * serve a request would disable every policy at once while appearing to work.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} must be set before the workspace can serve a request`,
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
/**
 * The TXT records at a name, each record's chunks joined. A name or a record
 * that does not exist is an empty answer, which is what "the Organization has
 * not published it yet" looks like; any other failure (a timeout, a refusing
 * resolver) is thrown so the module can say the resolver was unavailable and
 * the cause is reported.
 */
async function lookupTxt(name: string): Promise<readonly string[]> {
  try {
    return (await resolveTxt(name)).map((chunks) => chunks.join(""));
  } catch (error: unknown) {
    const code = (error as { code?: unknown }).code;
    if (code === "ENOTFOUND" || code === "ENODATA") return [];
    throw error;
  }
}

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

/**
 * The keys a webhook signing secret is encrypted under, when any is configured
 * (ADR 0085, ADR 0086). A key of the wrong length stops the process from
 * starting rather than encrypting weakly; an absent one leaves secrets stored as
 * they were.
 */
function webhookKeyring(): WebhookKeyring | undefined {
  return keyringFromConfiguration(
    resolveWebhookEncryptionConfiguration(process.env),
  );
}

function compose() {
  const webhookKeys = webhookKeyring();
  const tenantDb = createPrismaClient(runtimeUrl("DATABASE_URL"));
  const withFiles = configuredFiles();
  const authDb = createPrismaClient(runtimeUrl("AUTH_DATABASE_URL"));

  const policy = authPolicy();
  const { auth, linkRanzaUser, linkInvitedUser, accountStatus } =
    createAuthModule({
      db: authDb,
      secret: required("BETTER_AUTH_SECRET"),
      rateLimit: policy.rateLimit,
      // A desk is shared: a session lasts a shift, and half an hour of use
      // keeps it going (OA-NB-03). Its own cookie name, so the Control Plane
      // on the same host never reads it (CP-NB-05).
      session: {
        cookiePrefix: "ranza_ws",
        expiresInSeconds: 60 * 60 * 12,
        updateAgeSeconds: 60 * 30,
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
    linkInvitedUser,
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
    /**
     * The email that goes with an invitation link (ADR 0069): queued in a
     * transaction of its own, as the person who made the link, because the
     * link was made by a module that owns its own transaction. The queue's
     * insert policy asks whether that person belongs to the Organization.
     */
    invitationMail: {
      staff: (
        userId: string,
        input: Parameters<typeof queueStaffInvitationEmail>[1],
      ) =>
        withOrganizationContext(tenantDb, { userId }, (tx) =>
          queueStaffInvitationEmail(tx, input),
        ),
      portal: (
        userId: string,
        input: Parameters<typeof queuePortalInvitationEmail>[1],
      ) =>
        withOrganizationContext(tenantDb, { userId }, (tx) =>
          queuePortalInvitationEmail(tx, input),
        ),
    },
    /**
     * What the Integrations screen shows of the mail queue and may do to it
     * (NT-DEF-06): the messages that gave up, and putting one back. Both run as
     * the person asking, so the queue's own policies decide whether they hold
     * `integrations.view` or `integrations.manage` in that Organization.
     */
    notificationQueue: {
      deadLetters: (userId: string, organizationId: string) =>
        withOrganizationContext(tenantDb, { userId }, (tx) =>
          listMessages(tx, {
            organizationId,
            status: "dead_letter",
            limit: 50,
          }),
        ),
      retry: (userId: string, organizationId: string, messageId: string) =>
        withOrganizationContext(tenantDb, { userId }, (tx) =>
          retryDeadLetter(tx, { organizationId, messageId }),
        ),
    },
    core: createCoreModule({ db: tenantDb }),
    // The same RLS-subject client. This module writes, so the guard above stops
    // mattering only for reads: pointing DATABASE_URL at the migration role
    // would now let one Organization write into another (ADR 0012).
    reservations: createReservationsModule({ db: tenantDb }),
    // And the same client again, where the stakes rise once more: the
    // append-only trigger on folio_lines is the only thing a privileged
    // connection would *not* walk through, and the policies around it are the
    // only thing standing between one Organization's money and another's.
    folios: createFoliosModule({ db: tenantDb }),
    // And again. This one writes the rows that decide what every other module
    // is allowed to do, which is the strongest argument yet for the guard
    // above: a privileged connection here would not merely read across
    // Organizations, it would let somebody grant themselves the right to.
    staff: createStaffModule({ db: tenantDb }),
    accommodation: createAccommodationModule({ db: tenantDb }),
    housekeeping: createHousekeepingModule({ db: tenantDb }),
    businessDay: createBusinessDayModule({ db: tenantDb }),
    attendance: createAttendanceModule({ db: tenantDb }),
    maintenance: createMaintenanceModule({ db: tenantDb, ...withFiles }),
    // Stock is held at a Property: the adapter says so, the database gates it.
    inventory: createPropertyInventory({ db: tenantDb }),
    // Buying is a Property's too, and receiving it posts stock through the
    // database, in one transaction with the receipt (ADR 0076).
    procurement: createPropertyProcurement({ db: tenantDb }),
    rates: createRatesModule({ db: tenantDb }),
    guestServices: createGuestServicesModule({ db: tenantDb }),
    // The people the Organization has served: read as a whole, corrected,
    // noted, held, merged and erased (ADR 0071). The same RLS-subject client.
    guests: createGuestsModule({ db: tenantDb }),
    paymentPlans: createPaymentPlansModule({ db: tenantDb }),
    integrations: createIntegrationsModule({
      db: tenantDb,
      ...(webhookKeys ? { encryptionKeyring: webhookKeys } : {}),
    }),
    // Loyalty points, add-ons, bookable resources and the keys of the public
    // API (ADR 0085). The same RLS-subject client: every write is a definer
    // that asks the gates.
    loyalty: createLoyaltyModule({ db: tenantDb }),
    resources: createResourcesModule({ db: tenantDb }),
    apiKeys: createApiKeyCommands({ db: tenantDb }),
    publicApi: createPublicApi({ db: tenantDb }),
    hr: createHrModule({ db: tenantDb }),
    // No transport is given, so every Property's reports and documents are
    // exported as files and a person records the outcome (ADR 0083). A host
    // that is enrolled with an authority injects one here.
    turkeyPack: createTurkeyPackModule({ db: tenantDb }),
    // Accounts, consent, segments, campaigns and feedback (ADR 0080). The
    // same RLS-subject client: every write is a definer that asks the gates.
    crm: createCrmModule({ db: tenantDb }),
    // Gateways, intents and the provider's deliveries (ADR 0084). The same
    // RLS-subject client; the keys, the transport and the reporter are injected.
    payments: createPaymentsModule({
      db: tenantDb,
      ...paymentsDependencies(),
    }),
    distribution: createDistributionModule({
      db: tenantDb,
      // The feed is fetched from inside this network, so the fetch refuses
      // every address that is not public, follows no redirect, and gives up
      // on a slow or oversized feed rather than holding the sync pass.
      adapters: [createIcalFeedAdapter({ fetch: createSafeIcalFetch() })],
      report: reportFailure,
    }),
    foodAndBeverage: createFoodAndBeverageModule({ db: tenantDb }),
    branding: createBrandingModule({ db: tenantDb, ...withFiles, lookupTxt }),
    dataExport: createDataExportModule({ db: tenantDb, ...withFiles }),
    tasks: createTasksModule({ db: tenantDb }),
    imports: createImportsModule({ db: tenantDb }),
    // The Resident's module, here for the other side of it: the desk makes the
    // link a student opens on the Portal (RANZ-87). It reads nothing the Portal
    // does not, and every refusal in it is the database's.
    stays: createStaysModule({ db: tenantDb }),
    // A Property's public page: the Staff side only here (the page itself is
    // served by apps/storefront), run in the acting user's request context.
    storefront: createStorefrontModule({ db: tenantDb }),
    db: tenantDb,
  };
}

function reportFailure(event: string, detail: Record<string, unknown>): void {
  telemetry().logger.error(event, { meta: detail });
}

/**
 * What taking a payment needs that is not a database: the key secrets are
 * encrypted under, and the provider transport (ADR 0084).
 *
 * A host with no key still composes: the cipher then refuses on use, with the
 * reason the gateway card says, so everything else keeps serving.
 */
function paymentsDependencies(): {
  cipher: SecretCipher;
  gateways: ReturnType<typeof paymentGateways>;
  report: typeof reportFailure;
} {
  const configuration = resolvePaymentsConfiguration(process.env);
  const cipher: SecretCipher =
    configuration.currentVersion === null
      ? {
          currentVersion: 0,
          encrypt: () => {
            throw new PaymentRefusedError("encryption_unavailable");
          },
          decrypt: () => {
            throw new PaymentRefusedError("encryption_unavailable");
          },
        }
      : createSecretCipher(
          new Map(
            Object.entries(configuration.keys).map(([version, hex]) => [
              Number(version),
              parseEncryptionKey(hex),
            ]),
          ),
          configuration.currentVersion,
        );
  return {
    cipher,
    gateways: paymentGateways(configuration.transport),
    report: reportFailure,
  };
}

function paymentGateways(transport: "live" | "sandbox") {
  const underlying: FetchLike =
    transport === "sandbox"
      ? createSandboxFetch()
      : (url, init) =>
          fetch(url, init).then((response) => ({
            status: response.status,
            text: () => response.text(),
          }));
  // One breaker per provider: a Stripe outage must never refuse an iyzico
  // checkout, and the failure report names the provider that failed.
  const resilientFor = (provider: "stripe" | "iyzico"): FetchLike =>
    createResilientFetch({
      fetch: underlying,
      onFailure: (failure) =>
        reportFailure("payments.provider_call_failed", {
          provider,
          host: new URL(failure.url).host,
          attempt: failure.attempt,
          status: failure.status,
        }),
    });
  return [
    createStripeGateway({ fetch: resilientFor("stripe") }),
    createIyzicoGateway({ fetch: resilientFor("iyzico") }),
  ];
}

const globalForWebhook = globalThis as typeof globalThis & {
  ranzaPaymentWebhook?: PaymentWebhookHandler;
  ranzaPaymentWebhookDb?: ReturnType<typeof createPrismaClient>;
  ranzaMailWebhook?: MailWebhookHandler;
  ranzaMailWebhookDb?: ReturnType<typeof createPrismaClient>;
};

/**
 * The handler for a provider's delivery, built the first time one arrives.
 *
 * A delivery has no signed-in user, so it runs as the worker role scoped to the
 * gateway's Organization. That client is opened here and not at start-up: a
 * workspace that takes no online payments never holds a second pool, and one
 * without `WORKER_DATABASE_URL` still starts, and answers a delivery 500 so the
 * provider retries once the host is fixed. Refused when it is the migration or
 * the runtime URL, for the reasons the worker refuses them.
 */
export function getPaymentWebhookHandler(): PaymentWebhookHandler {
  if (globalForWebhook.ranzaPaymentWebhook) {
    return globalForWebhook.ranzaPaymentWebhook;
  }
  const url = required("WORKER_DATABASE_URL");
  if (url === process.env.DIRECT_URL || url === process.env.DATABASE_URL) {
    throw new Error(
      "WORKER_DATABASE_URL must be the worker role's own connection, not the migration or runtime one",
    );
  }
  // Before the client is opened: a configuration that throws here must not
  // leave a pool behind that nothing will ever close.
  const dependencies = paymentsDependencies();
  const db = createPrismaClient(url);
  globalForWebhook.ranzaPaymentWebhookDb = db;
  return (globalForWebhook.ranzaPaymentWebhook = createPaymentWebhookHandler({
    db,
    ...dependencies,
  }));
}

/**
 * The handler for the mail provider's delivery notices (NT-DEF-13).
 *
 * Built on first use for the reasons the payment one is: a workspace that sends
 * no mail never holds a second pool. It writes through `ranza_worker`, the only
 * role `notifications.record_suppression()` is granted to. A missing
 * `RESEND_WEBHOOK_SECRET` does not stop the workspace starting: the handler
 * refuses every delivery, so the provider retries once the secret is set instead
 * of anything being believed unsigned.
 */
export function getMailWebhookHandler(): MailWebhookHandler {
  if (globalForWebhook.ranzaMailWebhook)
    return globalForWebhook.ranzaMailWebhook;
  const url = required("WORKER_DATABASE_URL");
  if (url === process.env.DIRECT_URL || url === process.env.DATABASE_URL) {
    throw new Error(
      "WORKER_DATABASE_URL must be the worker role's own connection, not the migration or runtime one",
    );
  }
  const secret = resolveResendWebhookSecret(process.env);
  const db = createPrismaClient(url);
  globalForWebhook.ranzaMailWebhookDb = db;
  return (globalForWebhook.ranzaMailWebhook = createMailWebhookHandler({
    db,
    secret,
  }));
}

/**
 * Where the Portal is served, as the link a student opens must name it: it is a
 * different host from this one, so nothing in a request can say what it is.
 * Null when it was never set, which the desk is told in words instead of being
 * handed a link to this workspace that would open nothing. Read when a link is
 * made and not at start-up, so a workspace without a Portal still serves.
 */
export function portalOrigin(): string | null {
  const configured = process.env.PORTAL_URL;
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch (error: unknown) {
    console.error("PORTAL_URL is not an address", { configured }, error);
    return null;
  }
}

/**
 * Where the public storefront is served, as the address a Property's page is
 * shared by must name it: a different host from this one. Null when it was
 * never set, which the card says in words rather than showing an address that
 * opens nothing.
 */
export function storefrontOrigin(): string | null {
  const configured = process.env.STOREFRONT_URL;
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch (error: unknown) {
    console.error("STOREFRONT_URL is not an address", { configured }, error);
    return null;
  }
}

type Composition = ReturnType<typeof compose>;

// Next's dev server re-evaluates modules on every edit. Without this the
// connection pool would grow with each save until the database refused more.
// It lives here rather than in packages/db because which process reuses a
// connection is an application concern (ADR 0006).
const globalForComposition = globalThis as typeof globalThis & {
  ranzaComposition?: Composition;
};

/** Built on first use, so a build never needs a reachable database. */
export function getComposition(): Composition {
  return (globalForComposition.ranzaComposition ??= compose());
}

/**
 * What `/api/ready` asks of the database, one question per role.
 *
 * Each runs `getComposition()` itself, so a Workspace whose configuration is
 * wrong reports that as a failed check rather than the probe throwing.
 */
export function readinessChecks(): Record<string, () => Promise<unknown>> {
  return {
    tenantDb: () => getComposition().probes.tenantDb(),
    authDb: () => getComposition().probes.authDb(),
  };
}

/**
 * Releases the connection pools, for a process that has been asked to stop.
 * Does nothing when nothing was ever composed: a Workspace that never served a
 * request holds no connections, and asking would open some in order to close
 * them.
 *
 * Two pools can exist independently: the request composition, and the worker
 * role's client a payment provider's first delivery opens (PG-S10-09). A
 * workspace that served only a webhook holds the second and not the first, so
 * each is released on its own, and one failing to close does not leave the
 * other open.
 */
export async function disconnectComposition(): Promise<void> {
  const composition = globalForComposition.ranzaComposition;
  const webhookDb = globalForWebhook.ranzaPaymentWebhookDb;
  const mailWebhookDb = globalForWebhook.ranzaMailWebhookDb;
  delete globalForComposition.ranzaComposition;
  delete globalForWebhook.ranzaPaymentWebhookDb;
  delete globalForWebhook.ranzaPaymentWebhook;
  delete globalForWebhook.ranzaMailWebhookDb;
  delete globalForWebhook.ranzaMailWebhook;
  const closing = await Promise.allSettled([
    composition?.disconnect(),
    webhookDb?.$disconnect(),
    mailWebhookDb?.$disconnect(),
  ]);
  const failed = closing.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}
