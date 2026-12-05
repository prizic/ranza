import type { PrismaClient } from "@ranza/db";

/**
 * A link that works as a credential does not outlive its usefulness (NT-DEF-13).
 *
 * Invitations and resets carry one in their body, and a delivered message is
 * kept for ever as evidence that it was sent. Thirty days after one was queued
 * its link has lapsed long since, so the database blanks the body and says when
 * (`body_redacted_at`); the message, its recipient, its outcome and its attempts
 * stay. Returns how many bodies it blanked.
 */
export function createCredentialRedactor(deps: { db: PrismaClient }) {
  return {
    async redactExpired(): Promise<number> {
      const [row] = await deps.db.$queryRaw<{ blanked: number }[]>`
        select notifications.redact_expired_credentials() as blanked
      `;
      return row?.blanked ?? 0;
    },
  };
}

export type CredentialRedactor = ReturnType<typeof createCredentialRedactor>;
