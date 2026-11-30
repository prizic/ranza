import { createEmployees } from "./employees";
import { createLeave } from "./leave";
import { createPayouts } from "./payouts";
import { createPayroll } from "./payroll";
import type { HrDeps } from "./ports";
import { createRules } from "./rules";
import { createShifts } from "./shifts";
import { createStatutory } from "./statutory";
import { createTimeClock } from "./timeclock";
import { createWorkplace } from "./workplace";

/**
 * Human resources and payroll (blueprint 5.11).
 *
 * Every command runs inside the acting user's request context (ADR 0007), so
 * the row-level policies decide what lands (ADR 0012) and nothing here asks a
 * permission of its own except to name a refusal's reason.
 */
export function createHrModule(deps: HrDeps) {
  return {
    ...createEmployees(deps),
    ...createShifts(deps),
    ...createLeave(deps),
    ...createPayroll(deps),
    ...createRules(deps),
    ...createPayouts(deps),
    ...createStatutory(deps),
    ...createTimeClock(deps),
    ...createWorkplace(deps),
  };
}

export type HrModule = ReturnType<typeof createHrModule>;
