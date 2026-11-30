import type { OutboxSubscription } from "@ranza/platform-outbox";

/**
 * A recorded security deposit event produces a balanced journal entry (ADR 0072).
 *
 * Money held for a Guest is a liability, not revenue, and it reaches the books
 * the way a Folio line does: the worker names the event and
 * `app.post_deposit_event_to_ledger()` reads the row, which nothing can rewrite,
 * and decides the accounts, the amount and the date. Capture and refund move
 * cash and the deposit liability; a deduction moves the liability to revenue.
 * Applying a deposit to the bill is a payment line, so it reaches the books as
 * `folio.line_posted` and this does not post it a second time.
 *
 * Every failure is a throw, for the reasons `folio-line.ts` gives: the
 * dispatcher records it, retries, and leaves the event dead rather than
 * delivered, so a missing entry is never a quiet one.
 */

/** Stable forever: `outbox.deliveries` is keyed on it (ADR 0017). */
const CONSUMER = "finance.postDepositEventToLedger";

export const depositEventRecordedSubscription: OutboxSubscription = {
  consumer: CONSUMER,
  eventType: "deposit.event_recorded",
  async handle(tx, event) {
    await tx.$executeRawUnsafe(
      "select app.post_deposit_event_to_ledger($1::uuid)",
      event.eventId,
    );
  },
};
