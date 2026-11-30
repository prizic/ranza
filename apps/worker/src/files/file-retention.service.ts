import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { RetentionSweeper } from "@ranza/platform-files";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { FILE_RETENTION } from "./tokens";

/**
 * Removes the bytes of files that are past their retention, so an export that
 * has expired stops being held in the object store as well as in the table
 * (ADR 0074).
 *
 * This class decides *when* and nothing else. Which files are due is the
 * database's answer, reached through `@ranza/platform-files`, and each removal
 * runs under the Organization that owns the file. Every replica runs this
 * interval; a file already removed is not listed again, which is what makes
 * that safe.
 *
 * Without an object store there is nothing to sweep, and the pass is a no-op:
 * a deployment that keeps files in the database loses nothing by it.
 */
@Injectable()
export class FileRetentionService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(FILE_RETENTION) private readonly sweeper: RetentionSweeper | null,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  /** Ten minutes: a retention is counted in days, and a pass with nothing due is one query. */
  @Interval("files.retention", 600_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass || !this.sweeper) return;
    const sweeper = this.sweeper;
    this.pass = this.run(sweeper).finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(sweeper: RetentionSweeper): Promise<void> {
    await observePass(this.telemetry, "files.retention", async (log) => {
      const report = await sweeper.sweep();
      this.telemetry.metrics.incCounter(
        "worker.files_removed",
        { outcome: "removed" },
        report.deleted,
      );
      this.telemetry.metrics.incCounter(
        "worker.files_removed",
        { outcome: "failed" },
        report.failures.length,
      );
      if (report.examined > 0) {
        log.info("files.retention_completed", {
          meta: {
            due: report.examined,
            removed: report.deleted,
            inAnotherStore: report.elsewhere,
            failed: report.failures.length,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("files.retention_failed", {
          meta: { objectId: failure.objectId },
          error: failure.error,
        });
      }
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}
