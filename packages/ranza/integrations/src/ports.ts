import type { PrismaClient } from "@ranza/db";

/** What the workspace must provide (ADR 0006): the RLS-subject client, nothing else. */
export interface IntegrationsDeps {
  readonly db: PrismaClient;
  /**
   * The 32-byte key a new signing secret is encrypted under (ADR 0085), decoded
   * by the host with `decodeEncryptionKey()`. Absent where encryption is not
   * configured: the secret is then stored as it always was.
   */
  readonly encryptionKey?: Buffer;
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
  /** The key that opens an encrypted signing secret; see `IntegrationsDeps`. */
  readonly encryptionKey?: Buffer;
}
