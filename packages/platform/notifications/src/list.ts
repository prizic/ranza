import {
  MESSAGE_STATUSES,
  NotificationInputError,
  type MessageStatus,
  type MessageSummary,
  type NotificationChannel,
  type NotificationLocale,
} from "./contracts";
import type { TenantClient } from "@ranza/db";

/**
 * The state of delivery for one Organization, newest first.
 *
 * What comes back has no body and no lease, and that is the database's doing
 * and not this function's: a request holds no column grant on either, because
 * a body can carry a link that works as a credential. Reading is further bound
 * by the caller holding `integrations.view` there, so an empty list is what
 * somebody without it sees, not an error.
 */
export interface NotificationReadClient extends TenantClient {
  $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T>;
}

export interface ListMessagesQuery {
  organizationId: string;
  status?: MessageStatus;
  /** At most 200. Defaults to 50. */
  limit?: number;
}

interface MessageRow {
  id: string;
  organization_id: string;
  channel: NotificationChannel;
  recipient: string;
  locale: NotificationLocale;
  template_key: string;
  status: MessageStatus;
  attempts: number;
  max_attempts: number;
  next_attempt_at: Date;
  last_error: string | null;
  sent_at: Date | null;
  body_redacted_at: Date | null;
  created_at: Date;
}

const MAX_LIMIT = 200;

export async function listMessages(
  tx: NotificationReadClient,
  query: ListMessagesQuery,
): Promise<MessageSummary[]> {
  if (query.status !== undefined && !MESSAGE_STATUSES.includes(query.status)) {
    throw new NotificationInputError(`status ${query.status} is unknown`);
  }
  const limit = Math.min(Math.max(Math.trunc(query.limit ?? 50), 1), MAX_LIMIT);

  const rows = await tx.$queryRawUnsafe<MessageRow[]>(
    `select id, organization_id, channel, recipient, locale, template_key,
            status, attempts, max_attempts, next_attempt_at, last_error,
            sent_at, body_redacted_at, created_at
       from notifications.messages
      where organization_id = $1::uuid
        and ($2::text is null or status = $2)
      order by created_at desc, id
      limit $3::int`,
    query.organizationId,
    query.status ?? null,
    limit,
  );

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    channel: row.channel,
    recipient: row.recipient,
    locale: row.locale,
    templateKey: row.template_key,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    nextAttemptAt: row.next_attempt_at,
    lastError: row.last_error,
    sentAt: row.sent_at,
    bodyRedactedAt: row.body_redacted_at,
    createdAt: row.created_at,
  }));
}
