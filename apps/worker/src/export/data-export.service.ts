import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { ExportRunner } from "@ranza/data-export";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { DATA_EXPORT } from "./tokens";

/**
 * Produces the exports Staff Members asked for (ADR 0043).
 *
 * Like the outbox dispatcher and the day closer, this class decides *when* and
 * nothing else. Which exports are waiting, whether the requester may still have
 * what they asked for and what ends up in the file are the database's answers,
 * reached through `@ranza/data-export`. Every replica runs these intervals; the
 * claim on each export is what makes that safe, not these timers.
 *
 * Every export that did not finish is named here, with the reason the
 * database now holds for it and the exception behind it. The exception is the
 * only place the detail goes: the row says `internal_error` and nothing more,
 * so a failure nobody reads in this log is a failure nobody learns the cause of.
 */
@Injectable()
export class DataExportService implements OnApplicationShutdown {
  private stopping = false;
  private pendingPass: Promise<void> | null = null;
  private schedulePass: Promise<void> | null = null;
  private sweepPass: Promise<void> | null = null;

  constructor(
    @Inject(DATA_EXPORT) private readonly runner: ExportRunner,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  /** Produce the exports waiting, oldest first. */
  @Interval("data_export.pending", 15_000)
  async tickPending(): Promise<void> {
    if (this.stopping || this.pendingPass) return;
    this.pendingPass = this.runPending().finally(() => {
      this.pendingPass = null;
    });
    await this.pendingPass;
  }

  /** Start the exports that schedules say are due. */
  @Interval("data_export.schedules", 60_000)
  async tickSchedules(): Promise<void> {
    if (this.stopping || this.schedulePass) return;
    this.schedulePass = this.runSchedules().finally(() => {
      this.schedulePass = null;
    });
    await this.schedulePass;
  }

  /** Fail the exports a worker abandoned, and clear the ones past retention. */
  @Interval("data_export.sweep", 300_000)
  async tickSweep(): Promise<void> {
    if (this.stopping || this.sweepPass) return;
    this.sweepPass = this.runSweep().finally(() => {
      this.sweepPass = null;
    });
    await this.sweepPass;
  }

  // Each pass below could fail before it can even ask what is waiting — the
  // database is unreachable, or a grant has gone. `observePass` logs that
  // rather than throwing: a rejection in a scheduled callback takes the process
  // down.
  private async runPending(): Promise<void> {
    await observePass(this.telemetry, "data_export.pending", async (log) => {
      const report = await this.runner.processPendingExports();
      this.telemetry.metrics.incCounter(
        "worker.exports",
        { outcome: "finished" },
        report.succeeded,
      );
      this.telemetry.metrics.incCounter(
        "worker.exports",
        { outcome: "failed" },
        report.failures.length,
      );
      if (report.processed > 0) {
        log.info("data_export.pass_completed", {
          meta: {
            waiting: report.processed,
            finished: report.succeeded,
            failed: report.failures.length,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("data_export.failed", {
          meta: { exportId: failure.exportId, reason: failure.reason },
          error: failure.error,
        });
      }
      for (const lost of report.unrecorded) {
        // Still not marked failed; the sweep will settle it.
        log.error("data_export.failure_unrecorded", {
          meta: { exportId: lost.exportId },
          error: lost.error,
        });
      }
    });
  }

  private async runSchedules(): Promise<void> {
    await observePass(this.telemetry, "data_export.schedules", async (log) => {
      const report = await this.runner.processDueSchedules();
      if (report.exportsTriggered > 0) {
        log.info("data_export.schedules_started", {
          meta: {
            due: report.schedulesEvaluated,
            started: report.exportsTriggered,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("data_export.schedule_failed", {
          meta: { scheduleId: failure.scheduleId },
          error: failure.error,
        });
      }
    });
  }

  private async runSweep(): Promise<void> {
    await observePass(this.telemetry, "data_export.sweep", async (log) => {
      const report = await this.runner.sweepExports();
      if (report.stalled > 0 || report.expired > 0) {
        log.info("data_export.sweep_completed", {
          meta: {
            abandonedFailed: report.stalled,
            expired: report.expired,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("data_export.sweep_failed", {
          meta: { exportId: failure.exportId },
          error: failure.error,
        });
      }
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await Promise.all([this.pendingPass, this.schedulePass, this.sweepPass]);
  }
}
