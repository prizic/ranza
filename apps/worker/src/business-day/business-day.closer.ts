import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { DayCloser } from "@ranza/business-day";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { DAY_CLOSER } from "./tokens";

/**
 * Closes each Property's quiet day a little after its cutoff (ADR 0034).
 *
 * Like the outbox dispatcher, this class decides *when* and nothing else.
 * Which days are due, whether one may close and what it records are the
 * database's answers, reached through `@ranza/business-day`. Every replica
 * runs this interval; the unique close per Property and day is what makes
 * that safe, not this timer.
 *
 * A minute, because a day becomes due at its cutoff and a desk resolving the
 * last open item at 09:00 expects the day closed soon after, not at the next
 * cutoff. A pass over Properties with nothing due costs one query.
 */
@Injectable()
export class BusinessDayCloserService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(DAY_CLOSER) private readonly closer: DayCloser,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  /** One pass at a time in a process, for the dispatcher's reason. */
  @Interval("business_day.close", 60_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    // The pass could not even ask what is due — the database is unreachable, or
    // a grant has gone. `observePass` logs it rather than throwing, for the
    // dispatcher's reason: a rejection in a scheduled callback takes the
    // process down.
    await observePass(this.telemetry, "business_day.close", async (log) => {
      const report = await this.closer.closeDueDays();
      this.telemetry.metrics.incCounter(
        "worker.business_day.closed",
        {},
        report.closed,
      );
      // Quiet when nothing happened: a Property waiting on its desk is asked
      // every minute, and a line a minute about it would bury the ones that
      // matter.
      if (report.closed > 0 || report.failures.length > 0) {
        log.info("business_day.pass_completed", {
          meta: {
            due: report.due,
            closed: report.closed,
            waitingOnDesk: report.open,
            failed: report.failures.length,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("business_day.close_failed", {
          meta: { propertyId: failure.propertyId },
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
