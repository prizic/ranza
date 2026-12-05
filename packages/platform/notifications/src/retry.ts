import type { TenantClient } from "@ranza/db";

/**
 * Putting a message that gave up back in the queue (NT-DEF-06).
 *
 * A dead letter is a message the dispatcher stopped trying to send. Somebody who
 * manages the Organization's integrations can decide to try again, usually after
 * fixing what made it fail (a sender domain, a provider key). Whether they may,
 * and whether the message can be sent at all any more, is the database's answer
 * and comes back as one word, never a body.
 */
export const RETRY_OUTCOMES = [
  "requeued",
  "not_found",
  "not_dead_letter",
  "suppressed",
  "redacted",
  "exhausted",
] as const;
export type RetryOutcome = (typeof RETRY_OUTCOMES)[number];

export interface RetryClient extends TenantClient {
  $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export async function retryDeadLetter(
  tx: RetryClient,
  input: { organizationId: string; messageId: string },
): Promise<RetryOutcome> {
  const [row] = await tx.$queryRaw<{ outcome: string }[]>`
    select notifications.retry_dead_letter(
      ${input.organizationId}::uuid, ${input.messageId}::uuid) as outcome
  `;
  const outcome = row?.outcome;
  if (!(RETRY_OUTCOMES as readonly string[]).includes(outcome ?? "")) {
    throw new Error("retry_dead_letter answered with a word nobody knows");
  }
  return outcome as RetryOutcome;
}
