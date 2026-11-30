import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import type {
  AdjustPayrollInput,
  ApprovePayrollInput,
  PayrollBlocker,
  PayrollCorrection,
  PayrollCurrencyState,
  PayrollPeriodSummary,
  PayrollRunKind,
  PayrollStatus,
  PayslipLine,
  PayslipPayout,
  PayslipRecord,
  PaymentMethod,
  PayoutStatus,
  ReversePayrollInput,
} from "./contracts";
import { computeDeductions, type DeductionRule } from "./deductions";
import { HrInputError, HrRefusedError } from "./errors";
import { toWageChanges, wageFor } from "./employees";
import { maskIban } from "./iban";
import { minorUnits, validPeriod } from "./input";
import type { HrDeps, HrTransaction } from "./ports";
import { earnedGross, payPeriodDays, type PayPeriodDays } from "./proration";
import { refusal } from "./refusals";
import { rulesInForce } from "./rules";
import { organizationToday as today } from "./clock";

interface PayrollAccess {
  /** Blueprint 3.5 gates 1-3: the Subscription, the Entitlement and a Property with HR on. */
  available: boolean;
  wholeOrganization: boolean;
  view: boolean;
  manage: boolean;
  managePayroll: boolean;
  approvePayroll: boolean;
}

const NO_ACCESS: PayrollAccess = {
  available: false,
  wholeOrganization: false,
  view: false,
  manage: false,
  managePayroll: false,
  approvePayroll: false,
};

/**
 * What the acting Staff Member may do about payroll, asked of the database in
 * the transaction that is about to rely on it. Payroll is the whole
 * Organization's, so it takes reach to the whole Organization as well as the
 * permission (HR-S1-24). The policies say the same; this is what lets a refusal
 * name its reason instead of arriving as a row that is not there.
 */
export async function payrollAccess(
  tx: HrTransaction,
  organizationId: string,
): Promise<PayrollAccess> {
  const [access] = await tx.$queryRaw<PayrollAccess[]>`
    select app.can_use_capability_in_organization(
             ${organizationId}::uuid, 'human_resources', 'staff_administration')
             as available,
           app.has_organization_wide_reach(${organizationId}::uuid)
             as "wholeOrganization",
           app.has_organization_permission(${organizationId}::uuid, 'hr.view')
             as view,
           app.has_organization_permission(${organizationId}::uuid, 'hr.manage')
             as manage,
           app.has_organization_permission(${organizationId}::uuid, 'hr.manage_payroll')
             as "managePayroll",
           app.has_organization_permission(${organizationId}::uuid, 'hr.approve_payroll')
             as "approvePayroll"
  `;
  return access ?? NO_ACCESS;
}

interface Payable {
  id: string;
  firstName: string;
  lastName: string;
  department: string;
  position: string;
  hiredOn: Date;
  terminatedOn: Date | null;
  /** The wage in force for the month, for a whole month. */
  wageMinor: number;
  currency: string;
  iban: string | null;
}

/**
 * Everyone a run covers: every employee of the Organization who was employed at
 * any point in the period — hired by its last day, and not ended before its
 * first. A person who joined or left in the middle of it is paid for the days
 * they were employed (ADR 0079), and the run is unique per period and
 * currency, so one that left a Property out would leave it without payslips for
 * good (HR-S1-24).
 */
async function payableEmployees(
  tx: HrTransaction,
  organizationId: string,
  firstDay: Date,
  lastDay: Date,
): Promise<Payable[]> {
  const employees = await tx.hrEmployee.findMany({
    where: {
      organizationId,
      hiredOn: { lte: lastDay },
      OR: [{ terminatedOn: null }, { terminatedOn: { gte: firstDay } }],
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
  });
  // The pay in force for the period, from the dated changes, so a raise that
  // starts later does not change what an earlier month says (HR-03).
  const changes = await tx.hrWageChange.findMany({
    where: {
      organizationId,
      employeeId: { in: employees.map((employee) => employee.id) },
    },
    orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }],
    select: { employeeId: true, effectiveFrom: true, grossPayMinor: true },
  });
  const month = firstDay.toISOString().slice(0, 7);
  return employees.map((employee) => ({
    id: employee.id,
    firstName: employee.firstName,
    lastName: employee.lastName,
    department: employee.department,
    position: employee.position,
    hiredOn: employee.hiredOn,
    terminatedOn: employee.terminatedOn,
    currency: employee.currency,
    iban: employee.iban,
    wageMinor: wageFor(
      minorUnits(employee.grossPayMinor),
      toWageChanges(
        changes.filter((change) => change.employeeId === employee.id),
      ),
      month,
    ),
  }));
}

/** The tax base each employee's year held before this month (ADR 0079). */
async function taxBaseToDate(
  tx: HrTransaction,
  organizationId: string,
  employeeIds: readonly string[],
  currency: string,
  period: string,
): Promise<Map<string, number>> {
  const slips = await tx.hrPayslip.findMany({
    where: {
      organizationId,
      employeeId: { in: [...employeeIds] },
      isReversal: false,
      payrollRun: {
        currency,
        status: "approved",
        runKind: { in: ["regular", "adjustment"] },
        period: { gte: `${period.slice(0, 4)}-01`, lt: period },
        // A run that was reversed counts for nothing; the adjustment that
        // replaced it does.
        reversedBy: { none: {} },
      },
    },
    select: { employeeId: true, deductionBreakdown: true },
  });
  const totals = new Map<string, number>();
  for (const slip of slips) {
    for (const line of linesOf(slip.deductionBreakdown)) {
      if (line.code === "INCOME_TAX_BRACKET") {
        totals.set(
          slip.employeeId,
          (totals.get(slip.employeeId) ?? 0) + line.baseMinor,
        );
      }
    }
  }
  return totals;
}

function linesOf(value: unknown): PayslipLine[] {
  return Array.isArray(value) ? (value as PayslipLine[]) : [];
}

interface Slip {
  employee: Payable;
  days: PayPeriodDays;
  fullGrossMinor: number;
  grossPayMinor: number;
  prorationDeductionMinor: number;
  unpaidLeaveDeductionMinor: number;
  lines: PayslipLine[];
  socialSecurityDeductionMinor: number;
  taxDeductionMinor: number;
  stampDutyMinor: number;
  employerCostMinor: number;
  netPayMinor: number;
}

/**
 * What each employee earned in the month and what is taken from it: their
 * wage, the days they were employed, their approved unpaid leave, and the
 * Organization's rules for that day (ADR 0079).
 */
async function slipsFor(
  tx: HrTransaction,
  organizationId: string,
  period: string,
  firstDay: Date,
  lastDay: Date,
  employees: readonly Payable[],
  rules: readonly DeductionRule[],
  currency: string,
): Promise<Slip[]> {
  const ids = employees.map((employee) => employee.id);
  const leaves = await tx.hrLeaveRequest.findMany({
    where: {
      organizationId,
      employeeId: { in: ids },
      leaveType: "unpaid",
      status: "approved",
      startsOn: { lte: lastDay },
      endsOn: { gte: firstDay },
    },
    select: { employeeId: true, startsOn: true, endsOn: true },
  });
  const toDate = await taxBaseToDate(tx, organizationId, ids, currency, period);

  return employees.map((employee) => {
    const days = payPeriodDays({
      firstDay,
      lastDay,
      hiredOn: employee.hiredOn,
      terminatedOn: employee.terminatedOn,
      unpaidLeave: leaves.filter((leave) => leave.employeeId === employee.id),
    });
    const earned = earnedGross(employee.wageMinor, days);
    const deductions = computeDeductions({
      grossMinor: earned.grossMinor,
      rules,
      taxBaseToDateMinor: toDate.get(employee.id) ?? 0,
    });
    return {
      employee,
      days,
      fullGrossMinor: employee.wageMinor,
      grossPayMinor: earned.grossMinor,
      prorationDeductionMinor: earned.prorationDeductionMinor,
      unpaidLeaveDeductionMinor: earned.unpaidLeaveDeductionMinor,
      lines: deductions.lines.map((line) => ({
        ruleId: line.ruleId,
        code: line.code,
        label: line.label,
        isEmployerCost: line.isEmployerCost,
        baseMinor: line.baseMinor,
        ratePpm: line.ratePpm,
        amountMinor: line.amountMinor,
      })),
      socialSecurityDeductionMinor: deductions.socialSecurityMinor,
      taxDeductionMinor: deductions.incomeTaxMinor,
      stampDutyMinor: deductions.stampDutyMinor,
      employerCostMinor: deductions.employerCostMinor,
      netPayMinor: deductions.netMinor,
    };
  });
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function draftRecord(slip: Slip): PayslipRecord {
  return {
    id: `draft-${slip.employee.id}`,
    employeeId: slip.employee.id,
    employeeName: `${slip.employee.firstName} ${slip.employee.lastName}`.trim(),
    department: slip.employee.department,
    position: slip.employee.position,
    grossPayMinor: slip.grossPayMinor,
    socialSecurityDeductionMinor: slip.socialSecurityDeductionMinor,
    taxDeductionMinor: slip.taxDeductionMinor,
    stampDutyMinor: slip.stampDutyMinor,
    netPayMinor: slip.netPayMinor,
    ibanMasked: maskIban(slip.employee.iban),
    fullGrossMinor: slip.fullGrossMinor,
    calendarDays: slip.days.calendarDays,
    employedDays: slip.days.employedDays,
    unpaidLeaveDays: slip.days.unpaidLeaveDays,
    prorationDeductionMinor: slip.prorationDeductionMinor,
    unpaidLeaveDeductionMinor: slip.unpaidLeaveDeductionMinor,
    employerCostMinor: slip.employerCostMinor,
    lines: slip.lines,
    isReversal: false,
    payout: null,
  };
}

function emptySummary(
  period: string,
  currency: string | null,
  blocker: PayrollBlocker,
  currencies: readonly PayrollCurrencyState[],
  unapprovedTimeEntries: number,
): PayrollPeriodSummary {
  return {
    period,
    status: "draft",
    currency,
    runId: null,
    kind: "regular",
    totalGrossMinor: 0,
    totalNetMinor: 0,
    totalEmployerCostMinor: 0,
    approvedAt: null,
    payslips: [],
    blocker,
    currencies,
    corrections: [],
    reversed: false,
    unapprovedTimeEntries,
  };
}

interface RunRow {
  id: string;
  period: string;
  currency: string;
  status: string;
  runKind: string;
  reversesRunId: string | null;
  revisesRunId: string | null;
  reason: string | null;
  totalGrossMinor: bigint;
  totalNetMinor: bigint;
  approvedAt: Date | null;
}

function correctionOf(run: RunRow): PayrollCorrection {
  return {
    id: run.id,
    kind: run.runKind as PayrollCorrection["kind"],
    status: run.status as PayrollStatus,
    totalGrossMinor: minorUnits(run.totalGrossMinor),
    totalNetMinor: minorUnits(run.totalNetMinor),
    approvedAt: run.approvedAt,
    reason: run.reason,
    sourceRunId: run.reversesRunId ?? run.revisesRunId ?? run.id,
  };
}

/** The newest payout row of each payslip, for somebody who may read them. */
async function latestPayouts(
  tx: HrTransaction,
  payslipIds: readonly string[],
): Promise<Map<string, PayslipPayout>> {
  const rows = await tx.hrPayrollPayout.findMany({
    where: { payslipId: { in: [...payslipIds] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const latest = new Map<string, PayslipPayout>();
  for (const row of rows) {
    if (latest.has(row.payslipId)) continue;
    latest.set(row.payslipId, {
      status: row.status as PayoutStatus,
      paymentMethod: row.paymentMethod as PaymentMethod,
      bankReference: row.bankReference,
      paidAt: row.paidAt,
      failureReason: row.failureReason,
    });
  }
  return latest;
}

async function readRun(
  tx: HrTransaction,
  organizationId: string,
  where: { id: string } | { period: string; currency: string },
  access: PayrollAccess,
  currencies: readonly PayrollCurrencyState[],
  unapprovedTimeEntries: number,
): Promise<PayrollPeriodSummary | null> {
  const run = await tx.hrPayrollRun.findFirst({
    where:
      "id" in where
        ? { organizationId, id: where.id }
        : {
            organizationId,
            period: where.period,
            currency: where.currency,
            runKind: "regular",
          },
    include: {
      payslips: {
        include: {
          employee: {
            select: {
              firstName: true,
              lastName: true,
              department: true,
              position: true,
            },
          },
        },
        orderBy: [{ employee: { firstName: "asc" } }, { id: "asc" }],
      },
    },
  });
  if (!run) return null;

  const related = await tx.hrPayrollRun.findMany({
    where: {
      organizationId,
      period: run.period,
      currency: run.currency,
      runKind: { in: ["reversal", "adjustment"] },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const payouts =
    access.managePayroll || access.approvePayroll
      ? await latestPayouts(
          tx,
          run.payslips.map((payslip) => payslip.id),
        )
      : new Map<string, PayslipPayout>();

  return {
    period: run.period,
    status: run.status as PayrollStatus,
    currency: run.currency,
    runId: run.id,
    kind: run.runKind as PayrollRunKind,
    totalGrossMinor: minorUnits(run.totalGrossMinor),
    totalNetMinor: minorUnits(run.totalNetMinor),
    totalEmployerCostMinor: sum(
      run.payslips.map((payslip) => minorUnits(payslip.employerCostMinor)),
    ),
    approvedAt: run.approvedAt,
    payslips: run.payslips.map((payslip): PayslipRecord => ({
      id: payslip.id,
      employeeId: payslip.employeeId,
      employeeName:
        `${payslip.employee.firstName} ${payslip.employee.lastName}`.trim(),
      department: payslip.employee.department,
      position: payslip.employee.position,
      grossPayMinor: minorUnits(payslip.grossPayMinor),
      socialSecurityDeductionMinor: minorUnits(
        payslip.socialSecurityDeductionMinor,
      ),
      taxDeductionMinor: minorUnits(payslip.taxDeductionMinor),
      stampDutyMinor: minorUnits(payslip.stampDutyMinor),
      netPayMinor: minorUnits(payslip.netPayMinor),
      ibanMasked: maskIban(payslip.iban),
      fullGrossMinor:
        payslip.fullGrossMinor === null
          ? null
          : minorUnits(payslip.fullGrossMinor),
      calendarDays: payslip.calendarDays,
      employedDays: payslip.employedDays,
      unpaidLeaveDays: payslip.unpaidLeaveDays,
      prorationDeductionMinor: minorUnits(payslip.prorationDeductionMinor),
      unpaidLeaveDeductionMinor: minorUnits(payslip.unpaidLeaveDeductionMinor),
      employerCostMinor: minorUnits(payslip.employerCostMinor),
      lines: linesOf(payslip.deductionBreakdown),
      isReversal: payslip.isReversal,
      payout: payouts.get(payslip.id) ?? null,
    })),
    blocker: null,
    currencies,
    corrections: related.map(correctionOf),
    reversed: related.some(
      (other) => other.reversesRunId === run.id && other.status === "approved",
    ),
    unapprovedTimeEntries,
  };
}

/** Everything a write of a run needs, once a currency and its employees are known. */
interface RunWrite {
  organizationId: string;
  userId: string;
  period: string;
  currency: string;
  kind: Extract<PayrollRunKind, "regular" | "adjustment">;
  revisesRunId: string | null;
  slips: readonly Slip[];
}

/**
 * Opens the run as a draft with its payslips and approves it, because the
 * database checks the totals against the payslips at that moment and refuses a
 * run that was inserted already approved. Returns the run's id.
 */
async function writeRun(tx: HrTransaction, run: RunWrite): Promise<string> {
  const { organizationId, userId, slips } = run;
  const totalGrossMinor = sum(slips.map((slip) => slip.grossPayMinor));
  const totalNetMinor = sum(slips.map((slip) => slip.netPayMinor));
  const text = (pick: (slip: Slip) => number): string[] =>
    slips.map((slip) => String(pick(slip)));

  const [created] = await tx.$queryRaw<{ id: string }[]>`
    insert into public.hr_payroll_runs
      (organization_id, period, currency, total_gross_minor, total_net_minor,
       run_kind, revises_run_id)
    values (
      ${organizationId}::uuid, ${run.period}, ${run.currency},
      ${totalGrossMinor}::bigint, ${totalNetMinor}::bigint,
      ${run.kind}, ${run.revisesRunId}::uuid
    )
    returning id
  `;
  if (!created) throw new HrRefusedError("not_permitted");

  // Amounts travel as text and become bigint here: a JavaScript number is not
  // an integer to the driver once it is in an array.
  await tx.$executeRaw`
    insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor,
       social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor,
       net_pay_minor, iban, full_gross_minor, calendar_days, employed_days,
       unpaid_leave_days, proration_deduction_minor,
       unpaid_leave_deduction_minor, employer_cost_minor, deduction_breakdown)
    select ${organizationId}::uuid, ${created.id}::uuid, slip.employee_id,
           slip.gross, slip.social_security, slip.tax, slip.stamp_duty,
           slip.net, slip.iban, slip.full_gross, slip.calendar_days,
           slip.employed_days, slip.unpaid_days, slip.proration,
           slip.unpaid_leave, slip.employer_cost, slip.breakdown::jsonb
      from unnest(
        ${slips.map((slip) => slip.employee.id)}::uuid[],
        ${text((slip) => slip.grossPayMinor)}::bigint[],
        ${text((slip) => slip.socialSecurityDeductionMinor)}::bigint[],
        ${text((slip) => slip.taxDeductionMinor)}::bigint[],
        ${text((slip) => slip.stampDutyMinor)}::bigint[],
        ${text((slip) => slip.netPayMinor)}::bigint[],
        ${slips.map((slip) => slip.employee.iban)}::text[],
        ${text((slip) => slip.fullGrossMinor)}::bigint[],
        ${text((slip) => slip.days.calendarDays)}::smallint[],
        ${text((slip) => slip.days.employedDays)}::smallint[],
        ${text((slip) => slip.days.unpaidLeaveDays)}::smallint[],
        ${text((slip) => slip.prorationDeductionMinor)}::bigint[],
        ${text((slip) => slip.unpaidLeaveDeductionMinor)}::bigint[],
        ${text((slip) => slip.employerCostMinor)}::bigint[],
        ${slips.map((slip) => JSON.stringify(slip.lines))}::text[]
      ) as slip(employee_id, gross, social_security, tax, stamp_duty, net, iban,
                full_gross, calendar_days, employed_days, unpaid_days,
                proration, unpaid_leave, employer_cost, breakdown)
  `;

  const approved = await tx.$executeRaw`
    update public.hr_payroll_runs
       set status = 'approved', approved_at = now(),
           approved_by = ${userId}::uuid, updated_at = now()
     where id = ${created.id}::uuid and status = 'draft'
  `;
  if (approved !== 1) throw new HrRefusedError("not_permitted");

  // Ids, counts and amounts; never a name or an account number. The run has no
  // Property, so only whoever reaches the whole Organization may read this
  // record.
  const entry = {
    organizationId,
    actorId: userId,
    subjectType: "payroll_run",
    subjectId: created.id,
    context: {
      period: run.period,
      currency: run.currency,
      employeeCount: slips.length,
      totalGrossMinor,
      totalNetMinor,
      employerCostMinor: sum(slips.map((slip) => slip.employerCostMinor)),
      unpaidLeaveDays: sum(slips.map((slip) => slip.days.unpaidLeaveDays)),
      ...(run.revisesRunId ? { revisesRunId: run.revisesRunId } : {}),
    },
  };
  if (run.kind === "adjustment") {
    await recordWithin(tx, {
      ...entry,
      action: "payroll_run.adjusted",
    });
  } else {
    await recordWithin(tx, {
      ...entry,
      action: "payroll_run.approved",
    });
  }
  return created.id;
}

/**
 * The currency a command means. A period whose employees are all paid in one
 * says so itself; one with several asks to be told which, because adding
 * lira to euros is never a default (ADR 0015, HR-DEF-04).
 */
function chooseCurrency(
  requested: string | undefined,
  available: readonly string[],
): string {
  if (requested !== undefined) {
    if (!available.includes(requested)) {
      throw new HrRefusedError("payroll_no_employees");
    }
    return requested;
  }
  const [only, ...others] = available;
  if (only === undefined) throw new HrRefusedError("payroll_no_employees");
  if (others.length > 0) throw new HrRefusedError("payroll_currency_required");
  return only;
}

/** Payroll runs, approved once for the whole Organization and then locked. */
export function createPayroll(deps: HrDeps) {
  /**
   * The most recent period that has ended, `YYYY-MM`: the one a person opening
   * payroll most likely means, and the latest one that can be approved.
   */
  async function latestEndedPeriod(
    userId: string,
    organizationId: string,
  ): Promise<string> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const [year = 0, month = 1] = (await today(tx, organizationId))
        .split("-")
        .map(Number);
      return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
    });
  }

  /**
   * One period of payroll in one currency as it stands: the approved run if
   * there is one, otherwise what approving it now would produce.
   *
   * Null for somebody who does not reach the whole Organization or may not
   * view HR: a payroll run has no Property to narrow to, so there is nothing
   * of it that such a person may be shown.
   *
   * With no currency named it is the first the period has; `currencies` lists
   * them all so the screen can offer the others. With a run named, that run:
   * a reversal or an adjustment is read the same way.
   */
  async function payrollSummary(
    userId: string,
    organizationId: string,
    period: string,
    options: { currency?: string | undefined; runId?: string | undefined } = {},
  ): Promise<PayrollPeriodSummary | null> {
    const { firstDay, lastDay, nextPeriodStarts } = validPeriod(period);

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const access = await payrollAccess(tx, organizationId);
      if (!access.available || !access.wholeOrganization || !access.view) {
        return null;
      }

      const [employees, runs, unapprovedTimeEntries] = await Promise.all([
        payableEmployees(tx, organizationId, firstDay, lastDay),
        tx.hrPayrollRun.findMany({
          where: { organizationId, period, runKind: "regular" },
          select: { currency: true, status: true },
        }),
        tx.hrTimeEntry.count({
          where: {
            organizationId,
            approvedAt: null,
            clockOutAt: { not: null },
            clockInAt: { gte: firstDay, lt: new Date(nextPeriodStarts) },
          },
        }),
      ]);

      const states = new Map<string, PayrollCurrencyState>();
      for (const employee of employees) {
        const known = states.get(employee.currency);
        states.set(employee.currency, {
          currency: employee.currency,
          status: "draft",
          employeeCount: (known?.employeeCount ?? 0) + 1,
        });
      }
      for (const run of runs) {
        const known = states.get(run.currency);
        states.set(run.currency, {
          currency: run.currency,
          status: run.status as PayrollStatus,
          employeeCount: known?.employeeCount ?? 0,
        });
      }
      const currencies = [...states.values()].sort((a, b) =>
        a.currency.localeCompare(b.currency),
      );

      if (options.runId) {
        return readRun(
          tx,
          organizationId,
          { id: options.runId },
          access,
          currencies,
          unapprovedTimeEntries,
        );
      }

      const currency = options.currency ?? currencies[0]?.currency ?? null;
      if (currency === null) {
        return emptySummary(
          period,
          null,
          "no_employees",
          currencies,
          unapprovedTimeEntries,
        );
      }

      const approved = await readRun(
        tx,
        organizationId,
        { period, currency },
        access,
        currencies,
        unapprovedTimeEntries,
      );
      if (approved) return approved;

      if (nextPeriodStarts > (await today(tx, organizationId))) {
        return emptySummary(
          period,
          currency,
          "period_not_ended",
          currencies,
          unapprovedTimeEntries,
        );
      }
      const rules = await rulesInForce(tx, organizationId, currency, lastDay);
      if (rules.length === 0) {
        return emptySummary(
          period,
          currency,
          "no_deduction_rules",
          currencies,
          unapprovedTimeEntries,
        );
      }
      const inCurrency = employees.filter(
        (employee) => employee.currency === currency,
      );
      const slips = await slipsFor(
        tx,
        organizationId,
        period,
        firstDay,
        lastDay,
        inCurrency,
        rules,
        currency,
      );
      return {
        period,
        status: "draft",
        currency,
        runId: null,
        kind: "regular",
        totalGrossMinor: sum(slips.map((slip) => slip.grossPayMinor)),
        totalNetMinor: sum(slips.map((slip) => slip.netPayMinor)),
        totalEmployerCostMinor: sum(
          slips.map((slip) => slip.employerCostMinor),
        ),
        approvedAt: null,
        payslips: slips.map(draftRecord),
        blocker: null,
        currencies,
        corrections: [],
        reversed: false,
        unapprovedTimeEntries,
      } satisfies PayrollPeriodSummary;
    });
  }

  /**
   * Approves the period for every active employee of the Organization paid in
   * one currency, once.
   *
   * Approving again returns the approved run and writes nothing, so a second
   * click, a retry and a rival colleague are all the same as the first. The
   * advisory lock is what makes that true for two at once: the second waits for
   * the first to commit and then finds its run.
   */
  async function approvePayroll(
    userId: string,
    input: ApprovePayrollInput,
  ): Promise<PayrollPeriodSummary> {
    const { period, firstDay, lastDay, nextPeriodStarts } = validPeriod(
      input.period,
    );
    const { organizationId } = input;

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      // The Organization's payroll lock, before the wages are read: a wage dated
      // into this month takes it too, so the two cannot both succeed and leave a
      // run that paid the old wage under a history that says otherwise.
      await tx.$executeRaw`
        select pg_advisory_xact_lock(
          hashtextextended(${`payroll:${organizationId}:${period}`}, 0))
      `;
      await tx.$executeRaw`
        select pg_advisory_xact_lock(
          hashtextextended(${`hr_payroll:${organizationId}`}, 0))
      `;

      const access = await payrollAccess(tx, organizationId);
      if (!access.available || !access.manage || !access.view) {
        throw new HrRefusedError("not_permitted");
      }
      if (!access.wholeOrganization) {
        throw new HrRefusedError("payroll_needs_organization_reach");
      }

      const employees = await payableEmployees(
        tx,
        organizationId,
        firstDay,
        lastDay,
      );
      const states = await tx.hrPayrollRun.findMany({
        where: { organizationId, period, runKind: "regular" },
        select: { currency: true },
      });
      const currency = chooseCurrency(
        input.currency,
        [
          ...new Set([
            ...employees.map((employee) => employee.currency),
            ...states.map((run) => run.currency),
          ]),
        ].sort(),
      );

      const existing = await readRun(
        tx,
        organizationId,
        { period, currency },
        access,
        [],
        0,
      );
      if (existing?.status === "approved") return existing;
      if (existing) throw new HrRefusedError("payroll_draft_exists");

      // A run is locked once approved, so a period that is still running is not
      // approved: its headcount is still changing and only a reversal can undo it.
      if (nextPeriodStarts > (await today(tx, organizationId))) {
        throw new HrRefusedError("payroll_period_not_ended");
      }

      const inCurrency = employees.filter(
        (employee) => employee.currency === currency,
      );
      if (inCurrency.length === 0) {
        throw new HrRefusedError("payroll_no_employees");
      }
      const rules = await rulesInForce(tx, organizationId, currency, lastDay);
      if (rules.length === 0) {
        throw new HrRefusedError("payroll_no_deduction_rules");
      }
      const slips = await slipsFor(
        tx,
        organizationId,
        period,
        firstDay,
        lastDay,
        inCurrency,
        rules,
        currency,
      );

      try {
        const runId = await writeRun(tx, {
          organizationId,
          userId,
          period,
          currency,
          kind: "regular",
          revisesRunId: null,
          slips,
        });
        const approved = await readRun(
          tx,
          organizationId,
          { id: runId },
          access,
          [],
          0,
        );
        if (!approved) throw new HrRefusedError("not_permitted");
        return approved;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * Reverses one approved run: a mirror run with every amount negated, written
   * by the database's own function, with who and why. The run it reverses is
   * not touched, and a person who reverses it takes `hr.approve_payroll` and
   * reach to the whole Organization, which the function checks before it reads
   * a payslip. Returns the reversal's id.
   */
  async function reversePayroll(
    userId: string,
    input: ReversePayrollInput,
  ): Promise<string> {
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 500) {
      throw new HrInputError("reason");
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const access = await payrollAccess(tx, input.organizationId);
      if (!access.available || !access.approvePayroll) {
        throw new HrRefusedError("not_permitted");
      }
      if (!access.wholeOrganization) {
        throw new HrRefusedError("payroll_needs_organization_reach");
      }
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.reverse_payroll_run(${input.runId}::uuid, ${reason}) as id
        `;
        if (!row) throw new HrRefusedError("not_permitted");
        return row.id;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * Pays a period again, after the run that covered it was reversed: the
   * month is calculated from what is true now (a decided leave, a corrected
   * record, a revised rule) and written as an adjustment that revises the
   * reversed run. Months already approved after it are not restated.
   */
  async function adjustPayroll(
    userId: string,
    input: AdjustPayrollInput,
  ): Promise<PayrollPeriodSummary> {
    const { period, firstDay, lastDay } = validPeriod(input.period);
    const { organizationId, currency } = input;

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      await tx.$executeRaw`
        select pg_advisory_xact_lock(
          hashtextextended(${`hr_payroll:${organizationId}`}, 0))
      `;
      const access = await payrollAccess(tx, organizationId);
      if (
        !access.available ||
        !access.approvePayroll ||
        !access.view ||
        !access.manage
      ) {
        throw new HrRefusedError("not_permitted");
      }
      if (!access.wholeOrganization) {
        throw new HrRefusedError("payroll_needs_organization_reach");
      }

      // The run this one replaces: the newest of the period and currency that
      // has been reversed and not yet followed by an adjustment.
      const reversed = await tx.hrPayrollRun.findMany({
        where: {
          organizationId,
          period,
          currency,
          runKind: { in: ["regular", "adjustment"] },
          status: "approved",
          reversedBy: { some: { status: "approved" } },
        },
        include: { revisedBy: { select: { id: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (reversed.length === 0)
        throw new HrRefusedError("payroll_not_reversed");
      const target = reversed.find((run) => run.revisedBy.length === 0);
      if (!target) throw new HrRefusedError("payroll_already_adjusted");
      // Only the newest word on a period is adjusted: an older reversed run
      // already has its adjustment, and that adjustment's own state decides.
      const stillStanding = await tx.hrPayrollRun.count({
        where: {
          organizationId,
          period,
          currency,
          status: "approved",
          runKind: { in: ["regular", "adjustment"] },
          reversedBy: { none: {} },
        },
      });
      if (stillStanding > 0)
        throw new HrRefusedError("payroll_already_adjusted");

      const employees = (
        await payableEmployees(tx, organizationId, firstDay, lastDay)
      ).filter((employee) => employee.currency === currency);
      if (employees.length === 0) {
        throw new HrRefusedError("payroll_no_employees");
      }
      const rules = await rulesInForce(tx, organizationId, currency, lastDay);
      if (rules.length === 0) {
        throw new HrRefusedError("payroll_no_deduction_rules");
      }
      const slips = await slipsFor(
        tx,
        organizationId,
        period,
        firstDay,
        lastDay,
        employees,
        rules,
        currency,
      );

      try {
        const runId = await writeRun(tx, {
          organizationId,
          userId,
          period,
          currency,
          kind: "adjustment",
          revisesRunId: target.id,
          slips,
        });
        const written = await readRun(
          tx,
          organizationId,
          { id: runId },
          access,
          [],
          0,
        );
        if (!written) throw new HrRefusedError("not_permitted");
        return written;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  return {
    payrollSummary,
    approvePayroll,
    reversePayroll,
    adjustPayroll,
    latestEndedPeriod,
  };
}
