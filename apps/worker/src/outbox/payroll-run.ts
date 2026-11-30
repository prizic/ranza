import type { OutboxSubscription } from "@ranza/platform-outbox";

/**
 * An approved payroll run produces a balanced journal entry in the general
 * ledger (blueprint 5.10 and 5.11, ADR 0078).
 *
 * It holds no rule of its own (ADR 0016). Which accounts the run touches, the
 * amounts, the currency and the date are decided by
 * `app.post_payroll_run_to_ledger()` from the run and its payslips, which are
 * final once approved. The event's payload is a pointer and nothing else:
 * `ranza_app` may publish any event for its own Organization, so a ledger
 * posted from the payload's figures would be as forgeable as one `ranza_app`
 * could write directly. The most a forged event can do is name a real, approved
 * run of this Organization, which owes exactly that entry.
 *
 * Every failure is a throw, for the reasons `folio-line.ts` gives. A payload
 * that names no run, a run that is not there or not approved, an Organization
 * that is not this event's: each is a raise inside the function or here, so the
 * dispatcher records it, retries, and leaves the event dead rather than
 * delivered. A handler that returned quietly would leave the books a month of
 * wages short with nothing to say so.
 */

/** Stable forever: `outbox.deliveries` is keyed on it (ADR 0017). */
const CONSUMER = "finance.postPayrollRunToLedger";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const payrollRunApprovedSubscription: OutboxSubscription = {
  consumer: CONSUMER,
  eventType: "payroll.approved",
  async handle(tx, event) {
    const runId = event.payload.payrollRunId;
    if (typeof runId !== "string" || !UUID.test(runId)) {
      throw new Error(
        `payroll.approved event ${event.eventId} names no payrollRunId to post`,
      );
    }
    // Inside the dispatcher's transaction, with the delivery record, so the
    // entry and the record of having posted it commit or roll back together.
    await tx.$executeRawUnsafe(
      "select app.post_payroll_run_to_ledger($1::uuid)",
      runId,
    );
  },
};
