import type { PrismaClient } from "@ranza/db";

/**
 * The worker's half of the service plan (MT-DEF-12).
 *
 * One pass asks which Organizations have a service falling due, ids and
 * nothing else, and raises a work order for each inside its own Organization's
 * context, one transaction per Organization. Whether a service is due, and that
 * one is raised once per item and due date however often this runs, are the
 * database's answer (`app.worker_generate_preventive_maintenance()`).
 */

export const PREVENTIVE_MAINTENANCE_JOB = "preventive-maintenance";

const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

export interface PreventiveMaintenanceDeps {
  /** `ranza_worker`: the worker's own role (ADR 0018), and nothing else. */
  db: PrismaClient;
}

export interface PreventiveMaintenanceReport {
  /** Organizations with a service to plan this pass. */
  organizations: number;
  /** Work orders raised. */
  raised: number;
  failures: { organizationId: string; error: unknown }[];
}

export function createPreventiveMaintenance(deps: PreventiveMaintenanceDeps) {
  async function planDueServices(): Promise<PreventiveMaintenanceReport> {
    const due = await deps.db.$queryRaw<{ organizationId: string }[]>`
      select organization_id as "organizationId"
        from app.organizations_with_preventive_maintenance_due()
    `;
    const report: PreventiveMaintenanceReport = {
      organizations: due.length,
      raised: 0,
      failures: [],
    };

    // One Organization's failure is recorded and the pass goes on: a plan that
    // cannot be raised for one says nothing about the next.
    for (const { organizationId } of due) {
      try {
        const raised = await deps.db.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(
            "select app.set_worker_context($1::uuid, $2)",
            organizationId,
            PREVENTIVE_MAINTENANCE_JOB,
          );
          const [row] = await tx.$queryRaw<{ raised: number }[]>`
            select app.worker_generate_preventive_maintenance() as raised
          `;
          if (!row) {
            throw new Error(
              "app.worker_generate_preventive_maintenance returned no row",
            );
          }
          return row.raised;
        }, TRANSACTION);
        report.raised += raised;
      } catch (error) {
        report.failures.push({ organizationId, error });
      }
    }
    return report;
  }

  return { planDueServices };
}

export type PreventiveMaintenance = ReturnType<
  typeof createPreventiveMaintenance
>;
