import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { GuardianAlerts } from "@ranza/adapter-notifications";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { GUARDIAN_ALERTS } from "./tokens";

/**
 * Writes to a Resident's guardian when something they would want to know has
 * happened (RANZ-112): an instalment overdue, a leave decided, a night with no
 * leave and no one in.
 *
 * This class decides *when* and nothing else. What is due, to whom, in which
 * words and whether it was already sent are answered by
 * `@ranza/adapter-notifications` and the database; the unique idempotency key
 * on the queue, not this timer, is what makes every replica running this
 * interval safe.
 *
 * Five minutes: an overdue instalment and a night not accounted for are news
 * of the hour, not of the minute, and a pass with nobody to write to costs one
 * query. The message itself leaves through the notification dispatcher, which
 * has its own retry and backoff.
 *
 * No name, address or number reaches a log line: the pass reports counts, and a
 * failure names the Organization, the kind of alert and the error.
 */
@Injectable()
export class GuardianAlertsService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(GUARDIAN_ALERTS) private readonly alerts: GuardianAlerts,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("guardian_alerts.queue", 300_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    await observePass(this.telemetry, "guardian_alerts.queue", async (log) => {
      const report = await this.alerts.queueDueAlerts();
      this.telemetry.metrics.incCounter(
        "worker.guardian_alerts.queued",
        {},
        report.queued,
      );
      if (report.queued > 0 || report.failures.length > 0) {
        log.info("guardian_alerts.pass_completed", {
          meta: {
            organizations: report.organizations,
            queued: report.queued,
            alreadyQueued: report.alreadyQueued,
            failed: report.failures.length,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("guardian_alerts.queue_failed", {
          meta: {
            organizationId: failure.organizationId,
            kind: failure.kind,
          },
          error: failure.error,
        });
      }
    });
  }

  /** Stop starting passes, and let the current one finish. */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}
