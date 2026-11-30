import { retryDelaySeconds } from "./backoff";
import {
  createCircuitBreaker,
  type CircuitBreaker,
  type CircuitState,
} from "./circuit-breaker";
import type {
  NotificationChannel,
  NotificationLocale,
  TransportOutcome,
} from "./contracts";
import type { DispatcherDeps } from "./ports";

/**
 * Sending what is due.
 *
 * The algorithm is here rather than in the host because it is the part that is
 * easy to get subtly wrong: the lease, the send made outside any transaction,
 * the outcome recorded under the lease it was given, and a channel left alone
 * while its provider is down. A host schedules it and supplies the transports;
 * it does not re-implement any of this (ADR 0017).
 *
 * Three steps per message, each its own short transaction, because the send
 * between them is a call to another company and a connection must not be pinned
 * across it:
 *
 *   1. claim   — set the worker context for the message's Organization and lease
 *                the message. The attempt is counted here, so a worker that dies
 *                mid-send has still spent one.
 *   2. send    — no transaction open.
 *   3. record  — set the context again and record the outcome by the lease. A
 *                worker whose lease ended while it was sending records nothing,
 *                which is what keeps it from overwriting the next worker.
 *
 * Delivery is at least once. The one window is "the provider accepted it and the
 * worker died before step 3": the lease expires, the message is sent again with
 * the same idempotency key, and a provider that honours the key answers with the
 * first send's result.
 */

export interface DispatchedMessage {
  messageId: string;
  organizationId: string;
  channel: NotificationChannel;
  templateKey: string;
  attempt: number;
  /** What the message became: `sent`, `failed` (another attempt is scheduled) or `dead_letter`. */
  status: "sent" | "failed" | "dead_letter";
  providerStatus: string;
}

export interface DispatchReport {
  /** How many messages were leased this pass. */
  claimed: number;
  sent: number;
  retrying: number;
  deadLettered: number;
  /** Channels not attempted because their circuit was open. */
  pausedChannels: NotificationChannel[];
  /** Leased and attempted, but the outcome could not be written down. */
  unrecorded: { messageId: string; error: unknown }[];
  outcomes: DispatchedMessage[];
}

interface QueryClient {
  $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

interface DueRow {
  message_id: string;
  organization_id: string;
  channel: NotificationChannel;
}

interface ClaimedRow {
  channel: NotificationChannel;
  recipient: string;
  locale: NotificationLocale;
  template_key: string;
  subject: string;
  body_text: string;
  body_html: string | null;
  attempt: number;
  max_attempts: number;
  lease_id: string;
}

const DEFAULT_BATCH_SIZE = 20;
const DEFAULT_FAILURE_THRESHOLD = 5;
const DEFAULT_COOLDOWN_MS = 60_000;
const SENDABLE: readonly NotificationChannel[] = ["email", "sms"];

function summarise(error: unknown): string {
  return error instanceof Error ? error.name : "unknown error";
}

export function createNotificationDispatcher(deps: DispatcherDeps) {
  const random = deps.random ?? Math.random;
  const batchSize = deps.batchSize ?? DEFAULT_BATCH_SIZE;

  const breakers: Partial<Record<NotificationChannel, CircuitBreaker>> = {};
  for (const channel of SENDABLE) {
    breakers[channel] = createCircuitBreaker({
      failureThreshold:
        deps.circuitFailureThreshold ?? DEFAULT_FAILURE_THRESHOLD,
      cooldownMs: deps.circuitCooldownMs ?? DEFAULT_COOLDOWN_MS,
      ...(deps.now ? { now: deps.now } : {}),
    });
  }

  function transportFor(channel: NotificationChannel) {
    if (channel === "email") return deps.emailTransport;
    if (channel === "sms") return deps.smsTransport;
    return undefined;
  }

  /** In one transaction, so the context it sets is the context it is read under. */
  async function inContext<T>(
    organizationId: string,
    job: string,
    work: (tx: QueryClient) => Promise<T>,
  ): Promise<T> {
    return deps.db.$transaction(async (tx) => {
      const client = tx as unknown as QueryClient;
      await client.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, $2)",
        organizationId,
        job,
      );
      return work(client);
    });
  }

  async function claim(due: DueRow): Promise<ClaimedRow | null> {
    const rows = await inContext(
      due.organization_id,
      "notifications.claim",
      (tx) =>
        tx.$queryRawUnsafe<ClaimedRow[]>(
          "select * from notifications.claim_message($1::uuid)",
          due.message_id,
        ),
    );
    return rows[0] ?? null;
  }

  async function attempt(
    channel: NotificationChannel,
    messageId: string,
    claimed: ClaimedRow,
  ): Promise<TransportOutcome> {
    try {
      if (channel === "email" && deps.emailTransport) {
        return await deps.emailTransport.send({
          to: claimed.recipient,
          subject: claimed.subject,
          text: claimed.body_text,
          html: claimed.body_html,
          locale: claimed.locale,
          idempotencyKey: messageId,
        });
      }
      if (channel === "sms" && deps.smsTransport) {
        return await deps.smsTransport.send({
          to: claimed.recipient,
          text: claimed.body_text,
          locale: claimed.locale,
          idempotencyKey: messageId,
        });
      }
      return {
        outcome: "permanent",
        providerStatus: "no_transport",
        summary: `no transport is configured for ${channel}`,
      };
    } catch (error) {
      // A transport is meant to report rather than throw. One that throws has a
      // bug, and the message is not at fault: retried, and named by its error
      // class only, because a message can quote the body it choked on.
      return {
        outcome: "retryable",
        providerStatus: "transport_threw",
        summary: `the transport failed with ${summarise(error)}`,
      };
    }
  }

  async function record(
    due: DueRow,
    claimed: ClaimedRow,
    outcome: TransportOutcome,
    durationMs: number,
  ): Promise<DispatchedMessage["status"] | null> {
    const retryAfter =
      outcome.outcome === "retryable"
        ? Math.min(
            Math.max(
              retryDelaySeconds(claimed.attempt, random),
              outcome.retryAfterSeconds ?? 0,
            ),
            86_400,
          )
        : null;

    const rows = await inContext(
      due.organization_id,
      "notifications.record",
      (tx) =>
        tx.$queryRawUnsafe<{ status: string | null }[]>(
          `select notifications.record_attempt(
             $1::uuid, $2::uuid, $3, $4, $5, $6, $7::int, $8::int
           ) as status`,
          due.message_id,
          claimed.lease_id,
          outcome.outcome,
          outcome.providerStatus,
          outcome.outcome === "sent" ? outcome.providerMessageId : null,
          outcome.outcome === "sent"
            ? null
            : outcome.summary || "the transport gave no reason",
          Math.round(durationMs),
          retryAfter,
        ),
    );
    return (rows[0]?.status ?? null) as DispatchedMessage["status"] | null;
  }

  async function dispatch(): Promise<DispatchReport> {
    const report: DispatchReport = {
      claimed: 0,
      sent: 0,
      retrying: 0,
      deadLettered: 0,
      pausedChannels: [],
      unrecorded: [],
      outcomes: [],
    };

    // A channel with no transport is not asked for at all, so its messages stay
    // queued. A channel whose circuit is open is not asked for either, and that
    // is read without consuming the half-open probe: `allows()` is called per
    // message below, where the probe is actually used.
    const wanted = SENDABLE.filter((channel) => {
      if (!transportFor(channel)) return false;
      const state: CircuitState | undefined = breakers[channel]?.state();
      if (state === "open") {
        report.pausedChannels.push(channel);
        return false;
      }
      return true;
    });
    if (wanted.length === 0) return report;

    const due = await deps.db.$queryRawUnsafe<DueRow[]>(
      "select message_id, organization_id, channel from notifications.due_messages($1::int, $2::text[])",
      batchSize,
      wanted,
    );

    for (const item of due) {
      const channel = item.channel;
      const breaker = breakers[channel];

      // Asked before the claim, because a claim spends an attempt: a message
      // that is never sent must not lose one to a circuit that opened halfway
      // through the pass. Its lease is never taken, so it is due again at once.
      if (breaker?.allows() === false) {
        if (!report.pausedChannels.includes(channel)) {
          report.pausedChannels.push(channel);
        }
        continue;
      }

      const claimed = await claim(item);
      if (!claimed) {
        breaker?.cancelProbe();
        continue;
      }
      report.claimed += 1;

      const started = Date.now();
      const outcome = await attempt(channel, item.message_id, claimed);

      // A refusal that is the message's own fault says nothing about the
      // provider, so it neither opens nor resets the circuit.
      if (outcome.outcome === "sent") breaker?.recordSuccess();
      else if (outcome.outcome === "retryable") breaker?.recordFailure();
      else breaker?.cancelProbe();

      try {
        const status = await record(
          item,
          claimed,
          outcome,
          Date.now() - started,
        );
        if (status === null) continue;
        report.outcomes.push({
          messageId: item.message_id,
          organizationId: item.organization_id,
          channel,
          templateKey: claimed.template_key,
          attempt: claimed.attempt,
          status,
          providerStatus: outcome.providerStatus,
        });
        if (status === "sent") report.sent += 1;
        else if (status === "failed") report.retrying += 1;
        else report.deadLettered += 1;
      } catch (error) {
        report.unrecorded.push({ messageId: item.message_id, error });
      }
    }

    return report;
  }

  return { dispatch };
}

export type NotificationDispatcher = ReturnType<
  typeof createNotificationDispatcher
>;
