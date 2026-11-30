import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import type {
  PayrollRunKind,
  StatutorySummary,
  StatutorySummaryRow,
  StatutorySummaryTotals,
} from "./contracts";
import { csvLine, decimal, minorExponent, textCell } from "./csv";
import { HrRefusedError } from "./errors";
import { minorUnits } from "./input";
import { payrollAccess } from "./payroll";
import type { HrDeps } from "./ports";

type Amounts = StatutorySummaryTotals;

const ZERO: Amounts = {
  grossMinor: 0,
  socialSecurityEmployeeMinor: 0,
  unemploymentEmployeeMinor: 0,
  incomeTaxMinor: 0,
  stampTaxMinor: 0,
  netMinor: 0,
  socialSecurityEmployerMinor: 0,
  unemploymentEmployerMinor: 0,
  employerCostMinor: 0,
};

const AMOUNT_COLUMNS: readonly (readonly [keyof Amounts, string])[] = [
  ["grossMinor", "gross"],
  ["socialSecurityEmployeeMinor", "sgk_employee"],
  ["unemploymentEmployeeMinor", "unemployment_employee"],
  ["incomeTaxMinor", "income_tax"],
  ["stampTaxMinor", "stamp_tax"],
  ["netMinor", "net"],
  ["socialSecurityEmployerMinor", "sgk_employer"],
  ["unemploymentEmployerMinor", "unemployment_employer"],
  ["employerCostMinor", "employer_cost"],
];

function add(left: Amounts, right: Amounts): Amounts {
  const sum: Record<string, number> = {};
  for (const [key] of AMOUNT_COLUMNS) sum[key] = left[key] + right[key];
  return sum as unknown as Amounts;
}

/** The statutory summary of a run as a CSV, one row per payslip and a total. */
export function statutoryCsv(summary: StatutorySummary): string {
  const exponent = minorExponent(summary.currency);
  const header = csvLine([
    "employee",
    "department",
    "position",
    ...AMOUNT_COLUMNS.map(([, name]) => name),
  ]);
  const line = (
    label: string,
    department: string,
    position: string,
    amounts: Amounts,
  ) =>
    csvLine([
      textCell(label),
      textCell(department),
      textCell(position),
      ...AMOUNT_COLUMNS.map(([key]) => decimal(amounts[key], exponent)),
    ]);
  return `${[
    header,
    ...summary.rows.map((row) =>
      line(row.employeeName, row.department, row.position, row),
    ),
    line("TOTAL", "", "", summary.totals),
  ].join("\r\n")}\r\n`;
}

/**
 * What a run withheld and what the employer owes on top, per person, for the
 * filing an accountant makes. It is as sensitive as the payslips themselves
 * (wages, by name), so it takes `hr.manage_payroll` or `hr.approve_payroll`
 * across the whole Organization, and each export is audited with the counts
 * and totals, never the names (ADR 0079).
 */
export function createStatutory(deps: HrDeps) {
  async function statutorySummary(
    userId: string,
    organizationId: string,
    runId: string,
  ): Promise<StatutorySummary> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const access = await payrollAccess(tx, organizationId);
      if (
        !access.available ||
        !(access.managePayroll || access.approvePayroll)
      ) {
        throw new HrRefusedError("not_permitted");
      }
      if (!access.wholeOrganization) {
        throw new HrRefusedError("payroll_needs_organization_reach");
      }
      const run = await tx.hrPayrollRun.findFirst({
        where: { id: runId, organizationId, status: "approved" },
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
      if (!run) throw new HrRefusedError("not_permitted");

      const rows: StatutorySummaryRow[] = run.payslips.map((payslip) => {
        const byCode = new Map<string, number>();
        const lines = Array.isArray(payslip.deductionBreakdown)
          ? (payslip.deductionBreakdown as {
              code: string;
              amountMinor: number;
            }[])
          : [];
        for (const entry of lines) {
          byCode.set(
            entry.code,
            (byCode.get(entry.code) ?? 0) + entry.amountMinor,
          );
        }
        const amount = (code: string) => byCode.get(code) ?? 0;
        return {
          employeeName:
            `${payslip.employee.firstName} ${payslip.employee.lastName}`.trim(),
          department: payslip.employee.department,
          position: payslip.employee.position,
          grossMinor: minorUnits(payslip.grossPayMinor),
          socialSecurityEmployeeMinor: amount("SGK_EMPLOYEE"),
          unemploymentEmployeeMinor: amount("UNEMPLOYMENT_EMPLOYEE"),
          incomeTaxMinor: minorUnits(payslip.taxDeductionMinor),
          stampTaxMinor: minorUnits(payslip.stampDutyMinor),
          netMinor: minorUnits(payslip.netPayMinor),
          socialSecurityEmployerMinor: amount("SGK_EMPLOYER"),
          unemploymentEmployerMinor: amount("UNEMPLOYMENT_EMPLOYER"),
          employerCostMinor: minorUnits(payslip.employerCostMinor),
        };
      });
      const totals = rows.reduce<Amounts>(add, ZERO);

      await recordWithin(tx, {
        organizationId,
        actorId: userId,
        action: "payroll_run.statutory_exported",
        subjectType: "payroll_run",
        subjectId: run.id,
        context: {
          period: run.period,
          currency: run.currency,
          runKind: run.runKind,
          employeeCount: rows.length,
          grossMinor: totals.grossMinor,
          netMinor: totals.netMinor,
        },
      });
      return {
        organizationId,
        runId: run.id,
        period: run.period,
        currency: run.currency,
        runKind: run.runKind as PayrollRunKind,
        rows,
        totals,
      };
    });
  }

  return { statutorySummary };
}
