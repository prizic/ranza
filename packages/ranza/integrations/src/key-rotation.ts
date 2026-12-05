import type { PrismaClient } from "@ranza/db";
import {
  SecretUnreadableError,
  isStaleSecret,
  reencryptWebhookSecret,
} from "./encryption";
import type { WebhookKeyRotationDeps } from "./ports";

/**
 * Rewrites stored webhook signing secrets under the keyring's current key
 * (ADR 0086, LY-DEF-05).
 *
 * The database never holds a key, so it cannot do this itself. It says which
 * Organizations have secrets under another key, hands the worker one
 * Organization's at a time in that Organization's own worker context, and takes
 * each back only if it is still what was read (`app.reencrypt_webhook_secrets`),
 * so a rotation made in between is not undone by a rewrite of the secret it
 * replaced. Only the worker's role can call any of the three.
 *
 * A secret the keyring cannot open (its key is not configured here, or the text
 * was altered) is counted and left as it is: rewriting it is impossible, and
 * guessing would destroy the only copy. The delivery pass reports such a secret
 * to an operator as `secret_unreadable` the next time it is due.
 */

const JOB = "integrations.reencryptWebhookSecrets";
const BATCH_SIZE = 50;
const MAX_BATCHES_PER_ORGANIZATION = 20;

export interface KeyRotationPass {
  /** Secrets, or previous secrets, written back under the current key. */
  readonly rewritten: number;
  /** Previous secrets whose grace window had closed, dropped. */
  readonly dropped: number;
  /** Changed by somebody between being read and being written: read again next pass. */
  readonly raced: number;
  /** Not openable with the keys configured here. */
  readonly unreadable: number;
  readonly organizations: number;
}

interface StaleSecretRow {
  endpointId: string;
  secret: string;
  previous: string | null;
  previousExpired: boolean;
}

type WorkerTransaction = Parameters<
  Parameters<PrismaClient["$transaction"]>[0]
>[0];

export function createWebhookKeyRotation({
  db,
  encryptionKeyring,
}: WebhookKeyRotationDeps) {
  const currentVersion = encryptionKeyring.currentVersion;

  function inContext<T>(
    organizationId: string,
    run: (tx: WorkerTransaction) => Promise<T>,
  ): Promise<T> {
    return db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, $2)",
        organizationId,
        JOB,
      );
      return run(tx);
    });
  }

  /**
   * What to write for one stored row: the secret under the current key, and the
   * previous secret under it too, or nothing when its window has closed. Null
   * when a secret that must be rewritten cannot be opened.
   */
  function rewrite(
    row: StaleSecretRow,
  ): { secret: string; previous: string | null; dropped: boolean } | null {
    try {
      const secret = isStaleSecret(row.secret, encryptionKeyring)
        ? reencryptWebhookSecret(row.secret, encryptionKeyring)
        : row.secret;
      if (row.previous === null) {
        return { secret, previous: null, dropped: false };
      }
      if (row.previousExpired) {
        return { secret, previous: null, dropped: true };
      }
      const previous = isStaleSecret(row.previous, encryptionKeyring)
        ? reencryptWebhookSecret(row.previous, encryptionKeyring)
        : row.previous;
      return { secret, previous, dropped: false };
    } catch (error) {
      if (error instanceof SecretUnreadableError) return null;
      throw error;
    }
  }

  async function rewriteOrganization(organizationId: string) {
    const totals = { rewritten: 0, dropped: 0, raced: 0, unreadable: 0 };
    const skipped = new Set<string>();
    for (let batch = 0; batch < MAX_BATCHES_PER_ORGANIZATION; batch += 1) {
      const rows = (
        await inContext(
          organizationId,
          (tx) =>
            tx.$queryRaw<StaleSecretRow[]>`
              select endpoint_id as "endpointId", secret,
                     previous_signing_secret as previous,
                     previous_expired as "previousExpired"
                from app.webhook_secrets_to_reencrypt(
                       ${currentVersion}::int, ${BATCH_SIZE}::int)`,
        )
      ).filter((row) => !skipped.has(row.endpointId));
      if (rows.length === 0) break;

      for (const row of rows) {
        const written = rewrite(row);
        if (written === null) {
          skipped.add(row.endpointId);
          totals.unreadable += 1;
          continue;
        }
        const [result] = await inContext(
          organizationId,
          (tx) =>
            tx.$queryRaw<{ swapped: boolean }[]>`
              select app.reencrypt_webhook_secrets(
                       ${row.endpointId}::uuid, ${row.secret}::text, ${written.secret}::text,
                       ${row.previous}::text, ${written.previous}::text) as swapped`,
        );
        if (result?.swapped) {
          totals.rewritten += 1;
          if (written.dropped) totals.dropped += 1;
        } else {
          skipped.add(row.endpointId);
          totals.raced += 1;
        }
      }
    }
    return totals;
  }

  /**
   * One pass over every Organization that has a secret under another key.
   * Nothing is written when none does, which is the usual pass.
   */
  async function reencryptStaleSecrets(): Promise<KeyRotationPass> {
    const organizations = await db.$queryRaw<{ organizationId: string }[]>`
      select organization_id as "organizationId"
        from app.webhook_organizations_to_reencrypt(${currentVersion}::int)`;
    const pass = {
      rewritten: 0,
      dropped: 0,
      raced: 0,
      unreadable: 0,
      organizations: organizations.length,
    };
    for (const { organizationId } of organizations) {
      const done = await rewriteOrganization(organizationId);
      pass.rewritten += done.rewritten;
      pass.dropped += done.dropped;
      pass.raced += done.raced;
      pass.unreadable += done.unreadable;
    }
    return pass;
  }

  return { reencryptStaleSecrets };
}

export type WebhookKeyRotation = ReturnType<typeof createWebhookKeyRotation>;
