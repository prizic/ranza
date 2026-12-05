import type { TenantClient } from "@ranza/db";
import { assertEnqueueable, type EnqueueMessage } from "./contracts";

/**
 * Queueing, for a caller that owns the transaction.
 *
 * It takes the transaction instead of opening one, for the reason
 * `publishWithin` does: either the thing that made the message worth sending
 * and the message are one commit, or they are two things that can disagree. An
 * invitation committed with its email lost in a crash, or an email sent about
 * an invitation that rolled back, are the two ways of getting that wrong, and
 * there is deliberately no `enqueue()` that opens its own transaction.
 *
 * The caller is responsible for the request context. Without one the insert
 * policy sees a null acting user and denies, which is the safe direction.
 */
/**
 * Idempotent on `(organizationId, idempotencyKey)`: asking a second time is not
 * an error and queues nothing, and the answer says which happened.
 *
 * It counts rows rather than reading one back, and that is a consequence of the
 * security model: a request may enqueue and may not read a body, and
 * `INSERT ... RETURNING` needs a SELECT policy on every column it returns.
 */
export async function enqueueMessageWithin(
  tx: TenantClient,
  message: EnqueueMessage,
): Promise<{ enqueued: boolean }> {
  assertEnqueueable(message);

  const written = await tx.$executeRawUnsafe(
    `insert into notifications.messages
       (organization_id, channel, recipient, locale, template_key,
        subject, body_text, body_html, idempotency_key)
     values ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (organization_id, idempotency_key) do nothing`,
    message.organizationId,
    message.channel,
    message.recipient.trim(),
    message.locale,
    message.templateKey,
    message.subject ?? "",
    message.bodyText,
    message.bodyHtml ?? null,
    message.idempotencyKey,
  );

  return { enqueued: written === 1 };
}

/** What the worker's queueing needs of a transaction: it reads one answer back. */
export interface WorkerQueueClient extends TenantClient {
  $queryRaw<TResult = unknown>(
    query: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<TResult>;
}

/**
 * Queueing, for the worker, inside the Organization context its transaction was
 * scoped to by `app.set_worker_context()` (RANZ-112).
 *
 * The same message and the same idempotency as `enqueueMessageWithin`, by a
 * different door: a request queues under its own membership, and the worker is
 * nobody's member. The database refuses an Organization the transaction is not
 * scoped to, so this cannot be pointed at somebody else's queue, and says which
 * of "queued" and "already queued" happened because the function it calls can
 * read the row back where a request cannot.
 */
export async function enqueueWorkerMessageWithin(
  tx: WorkerQueueClient,
  message: EnqueueMessage,
): Promise<{ enqueued: boolean }> {
  assertEnqueueable(message);

  const [row] = await tx.$queryRaw<{ enqueued: boolean }[]>`
    select notifications.enqueue_for_worker(
      ${message.organizationId}::uuid, ${message.channel}::text,
      ${message.recipient.trim()}::text, ${message.locale}::text,
      ${message.templateKey}::text, ${message.subject ?? ""}::text,
      ${message.bodyText}::text, ${message.bodyHtml ?? null}::text,
      ${message.idempotencyKey}::text) as enqueued
  `;
  return { enqueued: row?.enqueued === true };
}
