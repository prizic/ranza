import {
  createGuardianAlerts,
  createResidentOverdueAlerts,
  type GuardianAlerts,
  type ResidentOverdueAlerts,
} from "@ranza/adapter-notifications";
import { createDayCloser, type DayCloser } from "@ranza/business-day";
import {
  assertUnprivileged,
  createPrismaClient,
  type PrismaClient,
} from "@ranza/db";
import { Logger } from "@nestjs/common";
import {
  createCredentialRedactor,
  createNotificationDispatcher,
  resolveEmailTransport,
  resolveSmsTransport,
  type CredentialRedactor,
  type NotificationDispatcher,
} from "@ranza/platform-notifications";
import {
  createOutboxDispatcher,
  type OutboxDispatcher,
} from "@ranza/platform-outbox";
import {
  createPreventiveMaintenance,
  type PreventiveMaintenance,
} from "@ranza/maintenance";
import {
  resolveFilesStorage,
  resolveWebhookEncryptionConfiguration,
} from "@ranza/config";
import { createExportRunner, type ExportRunner } from "@ranza/data-export";
import {
  createFileService,
  createObjectStore,
  createRetentionSweeper,
  type FileService,
  type RetentionSweeper,
} from "@ranza/platform-files";
import { createImportSweeper, type ImportSweeper } from "@ranza/imports";
import {
  createLogger,
  createMetricsRegistry,
  parseLogLevel,
} from "@ranza/observability";
import {
  createInstalmentPoster,
  type InstalmentPoster,
} from "@ranza/payment-plans";
import {
  createWebhookDelivery,
  createWebhookKeyRotation,
  keyringFromConfiguration,
  type WebhookDelivery,
  type WebhookKeyring,
  type WebhookKeyRotation,
} from "@ranza/integrations";
import type { WorkerTelemetry } from "./telemetry";

/**
 * The composition root, and the only file in this application that reads the
 * environment or opens a connection (ADR 0006). A boundary fixture proves the
 * rule fires, because "only this file" is otherwise a convention.
 *
 * It mirrors `apps/operator-workspace/src/server/composition.ts`, including
 * the role check both request hosts make before they serve (`assertUnprivileged`
 * from `@ranza/db`, ADR 0018), and adds a refusal they do not need: the runtime
 * connection, whose role has no worker context. A worker runs unattended —
 * nobody watches its first request succeed — so it makes its checks before it
 * dispatches anything.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} must be set before the worker can run`);
  }
  return value;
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

/**
 * Whether a webhook may be sent over plain http to this machine, which exists
 * so a test can run a receiver here. A deployment sets NODE_ENV=production, and
 * a production worker told to allow it refuses to start rather than quietly
 * widening the one guard standing between an endpoint's URL and the network the
 * worker lives in (ADR 0045).
 */
function allowsLoopbackWebhooks(): boolean {
  if (process.env.WEBHOOK_ALLOW_LOOPBACK_HTTP !== "true") return false;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "WEBHOOK_ALLOW_LOOPBACK_HTTP must not be set in production: it lets a webhook reach this machine",
    );
  }
  return true;
}

/**
 * The worker's logger and metrics, built once and shared: `main.ts` needs them
 * before the composition exists, to report a start-up that was refused, and the
 * jobs need the very same instances afterwards.
 */
let telemetry: WorkerTelemetry | undefined;
export function workerTelemetry(): WorkerTelemetry {
  if (!telemetry) {
    const configured = parseLogLevel(process.env.LOG_LEVEL);
    telemetry = {
      logger: createLogger({
        service: "worker",
        ...(configured ? { level: configured } : {}),
      }),
      metrics: createMetricsRegistry(),
    };
  }
  return telemetry;
}

/**
 * Email and sms, from what the deployment was given (ADR 0069).
 *
 * Every setting is optional, and that is the point: a worker must start before
 * anybody has a provider account. What it does with none is decided by
 * `resolveEmailTransport` and `resolveSmsTransport`, and said once, here, in
 * words an operator will read: a laptop logs messages as not sent; production
 * holds them in the queue until a key arrives, and never marks one sent that
 * was not.
 */
function notificationTransports() {
  const logger = new Logger("Notifications");
  const production = process.env.NODE_ENV === "production";
  const log = (entry: Readonly<Record<string, unknown>>) =>
    logger.log(JSON.stringify(entry));
  const includeBody = process.env.NOTIFICATIONS_LOG_BODIES === "true";

  const email = resolveEmailTransport({
    production,
    log,
    includeBody,
    apiKey: process.env.RESEND_API_KEY,
    fromAddress: process.env.EMAIL_FROM,
  });
  const sms = resolveSmsTransport({
    production,
    log,
    includeBody,
    provider: process.env.SMS_PROVIDER,
    netgsm: {
      usercode: process.env.NETGSM_USERCODE,
      password: process.env.NETGSM_PASSWORD,
      msgheader: process.env.NETGSM_MSGHEADER,
    },
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      from: process.env.TWILIO_FROM,
    },
  });

  for (const resolved of [email, sms]) {
    if (resolved.notice) {
      if (production) logger.error(resolved.notice);
      else logger.warn(resolved.notice);
    }
  }
  return { email: email.transport, sms: sms.transport };
}

export interface Composition {
  telemetry: WorkerTelemetry;
  db: PrismaClient;
  outbox: OutboxDispatcher;
  notifications: NotificationDispatcher;
  closer: DayCloser;
  instalments: InstalmentPoster;
  guardianAlerts: GuardianAlerts;
  residentOverdueAlerts: ResidentOverdueAlerts;
  credentialRedactor: CredentialRedactor;
  preventiveMaintenance: PreventiveMaintenance;
  dataExport: ExportRunner;
  /** Absent where no object store is configured: there is nothing to sweep. */
  fileRetention: RetentionSweeper | null;
  webhooks: WebhookDelivery;
  /** Absent where no webhook key is configured: nothing is encrypted to rewrite. */
  webhookKeyRotation: WebhookKeyRotation | null;
  imports: ImportSweeper;
  disconnect(): Promise<void>;
}

export async function createComposition(): Promise<Composition> {
  const url = required("WORKER_DATABASE_URL");

  // DIRECT_URL is the migration connection and its role owns the tables. The
  // check below would catch it anyway; this one names the mistake, because
  // "you pasted the wrong URL" is more useful than "your role owns tables".
  if (url === process.env.DIRECT_URL) {
    throw new Error(
      "WORKER_DATABASE_URL must not be the migration connection: its role owns the tables, so row-level security would not apply",
    );
  }

  // Nor ranza_app's. The worker has no acting user, so under that role every
  // policy would deny and the queue would look permanently empty — a failure
  // that produces silence rather than an error.
  if (url === process.env.DATABASE_URL) {
    throw new Error(
      "WORKER_DATABASE_URL must not be the runtime connection: ranza_app has no worker context and would reach nothing",
    );
  }

  // Refused here, before a connection is opened, so a half-set store stops the
  // worker at start-up and not on the first export it cannot store.
  const storage = resolveFilesStorage(process.env);
  const store = createObjectStore(storage);
  const files: FileService | undefined = store
    ? createFileService({ store })
    : undefined;

  const allowLoopbackHttp = allowsLoopbackWebhooks();
  const encryptionKeyring = webhookKeyring();
  const transports = notificationTransports();

  const db = createPrismaClient(url);
  try {
    await assertUnprivileged(db, "WORKER_DATABASE_URL");
  } catch (error) {
    await db.$disconnect();
    throw error;
  }

  return {
    telemetry: workerTelemetry(),
    db,
    outbox: createOutboxDispatcher({ db }),
    notifications: createNotificationDispatcher({
      db,
      ...(transports.email ? { emailTransport: transports.email } : {}),
      ...(transports.sms ? { smsTransport: transports.sms } : {}),
    }),
    closer: createDayCloser({ db }),
    instalments: createInstalmentPoster({ db }),
    guardianAlerts: createGuardianAlerts({ db }),
    residentOverdueAlerts: createResidentOverdueAlerts({ db }),
    credentialRedactor: createCredentialRedactor({ db }),
    preventiveMaintenance: createPreventiveMaintenance({ db }),
    dataExport: createExportRunner({ db, ...(files ? { files } : {}) }),
    fileRetention: store ? createRetentionSweeper({ db, store }) : null,
    webhooks: createWebhookDelivery({
      db,
      allowLoopbackHttp,
      ...(encryptionKeyring ? { encryptionKeyring } : {}),
    }),
    webhookKeyRotation: encryptionKeyring
      ? createWebhookKeyRotation({ db, encryptionKeyring })
      : null,
    imports: createImportSweeper({ db }),
    disconnect: () => db.$disconnect(),
  };
}
