import type { PrismaClient } from "@ranza/db";
import type { WebhookKeyring } from "./encryption";

/** What the workspace must provide (ADR 0006): the RLS-subject client, nothing else. */
export interface IntegrationsDeps {
  readonly db: PrismaClient;
  /**
   * The keys a signing secret is encrypted under, by version, with the one new
   * secrets are written under (ADR 0085, ADR 0086): built by the host from
   * `decodeEncryptionKey()` and `createWebhookKeyring()`. Absent where
   * encryption is not configured: the secret is then stored as it always was.
   */
  readonly encryptionKeyring?: WebhookKeyring;
}

/**
 * What the worker must provide.
 *
 * `db` is the worker's client (`ranza_worker`), never the runtime one.
 * `allowLoopbackHttp` exists so a test can run a receiver on this machine; the
 * worker's composition root refuses to set it in production (ADR 0045).
 */
export interface WebhookDeliveryDeps {
  readonly db: PrismaClient;
  readonly allowLoopbackHttp?: boolean;
  /** The keys that open an encrypted signing secret; see `IntegrationsDeps`. */
  readonly encryptionKeyring?: WebhookKeyring;
}

/** What the worker's key rotation pass must provide. */
export interface WebhookKeyRotationDeps {
  readonly db: PrismaClient;
  readonly encryptionKeyring: WebhookKeyring;
}
