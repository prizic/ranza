import type { OutboxSubscription } from "@ranza/platform-outbox";

/**
 * A reversed payroll run takes its entry back out of the general ledger
 * (ADR 0079, ADR 0078).
 *
 * Like `payroll-run.ts`, it holds no rule of its own (ADR 0016): which entry is
 * mirrored, and when, is decided by `app.post_payroll_reversal_to_ledger()` from
 * the reversal run and the run it reverses. The payload is a pointer and
 * nothing else.
 *
 * Every failure is a throw. A reversal delivered before the run it reverses has
 * been posted is one of them on purpose: the dispatcher retries it, and a
 * handler that returned quietly would leave the books with wages that were
 * reversed and are still owed.
 */

/** Stable forever: `outbox.deliveries` is keyed on it (ADR 0017). */
const CONSUMER = "finance.postPayrollReversalToLedger";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const payrollRunReversedSubscription: OutboxSubscription = {
  consumer: CONSUMER,
  eventType: "payroll.reversed",
  async handle(tx, event) {
    const runId = event.payload.payrollRunId;
    if (typeof runId !== "string" || !UUID.test(runId)) {
      throw new Error(
        `payroll.reversed event ${event.eventId} names no payrollRunId to post`,
      );
    }
    await tx.$executeRawUnsafe(
      "select app.post_payroll_reversal_to_ledger($1::uuid)",
      runId,
    );
  },
};
