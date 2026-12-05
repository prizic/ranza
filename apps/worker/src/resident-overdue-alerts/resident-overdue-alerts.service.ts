import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { ResidentOverdueAlerts } from "@ranza/adapter-notifications";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { RESIDENT_OVERDUE_ALERTS } from "./tokens";

/**
 * Writes to a Resident when their own instalment has fallen overdue (NT-DEF-02).
 *
 * This class decides *when* and nothing else: what is due, to whom, in which
 * words and whether it was already queued are answered by
 * `@ranza/adapter-notifications` and the database, and the queue's unique
 * idempotency key, not this timer, is what makes every replica running this
 * interval safe.
 *
 * Five minutes, like the guardian's pass beside it: an overdue instalment is
 * news of the hour, and a pass with nobody to write to costs one query. No name,
 * address or amount reaches a log line: the pass reports counts, and a failure
 * names the Organization, the kind and the error.
 */
@Injectable()
export class ResidentOverdueAlertsService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(RESIDENT_OVERDUE_ALERTS)
    private readonly alerts: ResidentOverdueAlerts,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("resident_overdue_alerts.queue", 300_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    await observePass(
      this.telemetry,
      "resident_overdue_alerts.queue",
      async (log) => {
        const report = await this.alerts.queueDueAlerts();
        this.telemetry.metrics.incCounter(
          "worker.resident_overdue_alerts.queued",
          {},
          report.queued,
        );
        if (report.queued > 0 || report.failures.length > 0) {
          log.info("resident_overdue_alerts.pass_completed", {
            meta: {
              organizations: report.organizations,
              queued: report.queued,
              alreadyQueued: report.alreadyQueued,
              failed: report.failures.length,
            },
          });
        }
        for (const failure of report.failures) {
          log.error("resident_overdue_alerts.queue_failed", {
            meta: {
              organizationId: failure.organizationId,
              kind: failure.kind,
            },
            error: failure.error,
          });
        }
      },
    );
  }

  /** Stop starting passes, and let the current one finish. */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}
