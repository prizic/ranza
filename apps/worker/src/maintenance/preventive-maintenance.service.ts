import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { PreventiveMaintenance } from "@ranza/maintenance";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { PREVENTIVE_MAINTENANCE } from "./tokens";

/**
 * Raises a work order when an item's service falls due (MT-DEF-12).
 *
 * This class decides *when* and nothing else. Whether a service is due, and
 * that one is raised once per item and due date however many replicas run this
 * interval, are the database's answers, reached through `@ranza/maintenance`;
 * the unique key on the item and its due date is what makes that safe, not this
 * timer.
 *
 * An hour: a service is planned in months and is raised two weeks ahead, so a
 * pass is never urgent, and a pass with nothing due costs one query.
 *
 * Nothing about a person or an item reaches a log line: the pass reports
 * counts, and a failure names the Organization and the error.
 */
@Injectable()
export class PreventiveMaintenanceService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(PREVENTIVE_MAINTENANCE)
    private readonly planner: PreventiveMaintenance,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("maintenance.preventive", 3_600_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    await observePass(this.telemetry, "maintenance.preventive", async (log) => {
      const report = await this.planner.planDueServices();
      this.telemetry.metrics.incCounter(
        "worker.maintenance.preventive_raised",
        {},
        report.raised,
      );
      if (report.raised > 0 || report.failures.length > 0) {
        log.info("maintenance.preventive_pass_completed", {
          meta: {
            organizations: report.organizations,
            raised: report.raised,
            failed: report.failures.length,
          },
        });
      }
      for (const failure of report.failures) {
        log.error("maintenance.preventive_failed", {
          meta: { organizationId: failure.organizationId },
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
