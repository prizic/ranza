import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import type { RecordPayoutInput } from "./contracts";
import {
  csvLine,
  decimal,
  ibanChecksumHolds,
  minorExponent,
  textCell,
} from "./csv";
import { HrInputError, HrRefusedError } from "./errors";
import { minorUnits } from "./input";
import type { HrDeps } from "./ports";
import { payrollAccess } from "./payroll";
import { refusal } from "./refusals";

/** Why a payslip is not in a bank file. */
export type BankExportSkip =
  "no_iban" | "invalid_iban" | "nothing_to_pay" | "already_paid";

export interface BankTransferExport {
  readonly runId: string;
  readonly period: string;
  readonly currency: string;
  readonly csv: string;
  readonly included: number;
  readonly totalMinor: number;
  readonly skipped: readonly {
    readonly employeeName: string;
    readonly reason: BankExportSkip;
  }[];
}

const BANK_HEADER = [
  "end_to_end_id",
  "beneficiary_name",
  "beneficiary_iban",
  "amount",
  "currency",
  "remittance_information",
];

/**
 * Paying the payslips of a run: record what happened to each, and write the
 * file a bank takes. Neither moves money; the bank does, and a person says so
 * afterwards by recording the outcome.
 */
export function createPayouts(deps: HrDeps) {
  /**
   * Records one attempt to pay one payslip. Retrying with the same key is the
   * same attempt; a different key for a payslip already paid is refused.
   * Returns the payout's id.
   */
  async function recordPayout(
    userId: string,
    input: RecordPayoutInput,
  ): Promise<string> {
    const key = input.idempotencyKey.trim();
    if (key.length < 8 || key.length > 120) {
      throw new HrInputError("idempotencyKey");
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const access = await payrollAccess(tx, input.organizationId);
      if (!access.available || !access.managePayroll) {
        throw new HrRefusedError("not_permitted");
      }
      if (!access.wholeOrganization) {
        throw new HrRefusedError("payroll_needs_organization_reach");
      }
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.record_payslip_payout(
            ${input.payslipId}::uuid, ${input.status}, ${input.paymentMethod},
            ${key}, ${input.bankReference ?? null}, ${input.paidAt ?? null}::timestamptz,
            ${input.failureReason ?? null}, ${input.batchReference ?? null}
          ) as id
        `;
        if (!row) throw new HrRefusedError("not_permitted");
        return row.id;
      } catch (error: unknown) {
        throw refusal(error);
      }
    });
  }

  /**
   * The transfers for an approved run, as one CSV: a line per payslip with a
   * valid IBAN and something to pay that has not been paid. The full IBAN
   * leaves the database only here, for a person who may record payouts, and
   * the export is itself audited with counts and the total, never the numbers
   * (HR-S1-30, ADR 0079).
   */
  async function bankTransferExport(
    userId: string,
    organizationId: string,
    runId: string,
  ): Promise<BankTransferExport> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const access = await payrollAccess(tx, organizationId);
      if (!access.available || !access.managePayroll) {
        throw new HrRefusedError("not_permitted");
      }
      if (!access.wholeOrganization) {
        throw new HrRefusedError("payroll_needs_organization_reach");
      }
      const run = await tx.hrPayrollRun.findFirst({
        where: { id: runId, organizationId, status: "approved" },
        include: {
          reversedBy: { where: { status: "approved" }, select: { id: true } },
          payslips: {
            where: { isReversal: false },
            include: {
              employee: { select: { firstName: true, lastName: true } },
              payouts: { where: { status: "paid" }, select: { id: true } },
            },
            orderBy: [{ employee: { firstName: "asc" } }, { id: "asc" }],
          },
        },
      });
      if (!run || run.runKind === "reversal") {
        throw new HrRefusedError("payroll_run_not_reversible");
      }
      if (run.reversedBy.length > 0) {
        throw new HrRefusedError("payout_not_payable");
      }

      const exponent = minorExponent(run.currency);
      const lines = [csvLine(BANK_HEADER)];
      const skipped: { employeeName: string; reason: BankExportSkip }[] = [];
      let totalMinor = 0;
      let included = 0;
      for (const payslip of run.payslips) {
        const name =
          `${payslip.employee.firstName} ${payslip.employee.lastName}`.trim();
        const net = minorUnits(payslip.netPayMinor);
        if (payslip.payouts.length > 0) {
          skipped.push({ employeeName: name, reason: "already_paid" });
        } else if (net <= 0) {
          skipped.push({ employeeName: name, reason: "nothing_to_pay" });
        } else if (payslip.iban === null) {
          skipped.push({ employeeName: name, reason: "no_iban" });
        } else if (!ibanChecksumHolds(payslip.iban)) {
          skipped.push({ employeeName: name, reason: "invalid_iban" });
        } else {
          lines.push(
            csvLine([
              textCell(payslip.id),
              textCell(name),
              textCell(payslip.iban),
              decimal(net, exponent),
              textCell(run.currency),
              textCell(`Salary ${run.period}`),
            ]),
          );
          included += 1;
          totalMinor += net;
        }
      }

      await recordWithin(tx, {
        organizationId,
        actorId: userId,
        action: "payroll_run.bank_file_exported",
        subjectType: "payroll_run",
        subjectId: run.id,
        context: {
          period: run.period,
          currency: run.currency,
          included,
          skipped: skipped.length,
          totalMinor,
        },
      });
      return {
        runId: run.id,
        period: run.period,
        currency: run.currency,
        csv: `${lines.join("\r\n")}\r\n`,
        included,
        totalMinor,
        skipped,
      };
    });
  }

  return { recordPayout, bankTransferExport };
}
