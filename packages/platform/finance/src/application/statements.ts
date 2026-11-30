import { buildAgingReport, type AgingReport } from "../domain/aging";
import {
  buildBalanceSheet,
  buildProfitAndLoss,
  buildTrialBalance,
  previousSpan,
  type BalanceSheet,
  type ProfitAndLoss,
  type TrialBalance,
} from "../domain/statements";
import type {
  AccountingPeriod,
  DocumentPayment,
  PayableBill,
  ReceivableInvoice,
  SubledgerFilter,
} from "../domain/subledger";
import {
  dayOrNull,
  getAccountActivity,
  getPayablesAging,
  getReceivablesAging,
  listAccountingPeriods,
  listBillPayments,
  listInvoicePayments,
  listPayableBills,
  listReceivableInvoices,
} from "../infrastructure/statements";
import type { FinanceClient } from "../ports";

/**
 * The statements, the aging reports, the periods and the subledgers, read
 * inside the caller's own transaction and so under the caller's own policies:
 * a Staff Member who may not read the ledger gets empty statements, not an
 * error and not somebody else's numbers.
 *
 * A statement is for one currency. Choosing which is the caller's, and a
 * caller that asks for none gets none, because there is no right answer to
 * "what is the trial balance" when the ledger holds liras and euros.
 */

/** A trial balance for one currency over a span of entry dates. */
export async function getTrialBalanceWithin(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  span: { from?: string | undefined; to?: string | undefined } = {},
): Promise<TrialBalance> {
  const from = dayOrNull(span.from);
  const to = dayOrNull(span.to);
  const activity = await getAccountActivity(tx, organizationId, currency, {
    from,
    to,
  });
  return buildTrialBalance(currency, { from, to }, activity);
}

/**
 * Revenue less expense over a span, beside the same over the equal span before
 * it. With no start or no end there is no span before, and the comparison is
 * left out rather than invented.
 */
export async function getProfitAndLossWithin(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  span: { from?: string | undefined; to?: string | undefined } = {},
): Promise<ProfitAndLoss> {
  const from = dayOrNull(span.from);
  const to = dayOrNull(span.to);
  const current = await getAccountActivity(tx, organizationId, currency, {
    from,
    to,
  });
  const before = previousSpan({ from, to });
  const previous =
    before.from && before.to
      ? await getAccountActivity(tx, organizationId, currency, before)
      : null;
  return buildProfitAndLoss(currency, { from, to }, current, previous);
}

/** Assets, liabilities and equity on a day, with what was earned and not yet closed to equity. */
export async function getBalanceSheetWithin(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  asOf?: string | undefined,
): Promise<BalanceSheet> {
  const to = dayOrNull(asOf);
  const cumulative = await getAccountActivity(tx, organizationId, currency, {
    from: null,
    to,
  });
  return buildBalanceSheet(currency, to, cumulative);
}

/** What customers owed on a day, by how overdue it was. */
export async function getReceivablesAgingWithin(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  asOf: string,
): Promise<AgingReport> {
  const day = dayOrNull(asOf);
  if (!day) throw new RangeError("an aging report is as of a day, YYYY-MM-DD");
  return buildAgingReport(
    currency,
    day,
    await getReceivablesAging(tx, organizationId, currency, day),
  );
}

/** What was owed to suppliers on a day, by how overdue it was. */
export async function getPayablesAgingWithin(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  asOf: string,
): Promise<AgingReport> {
  const day = dayOrNull(asOf);
  if (!day) throw new RangeError("an aging report is as of a day, YYYY-MM-DD");
  return buildAgingReport(
    currency,
    day,
    await getPayablesAging(tx, organizationId, currency, day),
  );
}

export async function listAccountingPeriodsWithin(
  tx: FinanceClient,
  organizationId: string,
): Promise<AccountingPeriod[]> {
  return listAccountingPeriods(tx, organizationId);
}

export async function listReceivableInvoicesWithin(
  tx: FinanceClient,
  organizationId: string,
  filter: SubledgerFilter = {},
): Promise<ReceivableInvoice[]> {
  return listReceivableInvoices(tx, organizationId, filter);
}

export async function listPayableBillsWithin(
  tx: FinanceClient,
  organizationId: string,
  filter: SubledgerFilter = {},
): Promise<PayableBill[]> {
  return listPayableBills(tx, organizationId, filter);
}

export async function listInvoicePaymentsWithin(
  tx: FinanceClient,
  organizationId: string,
  invoiceId: string,
): Promise<DocumentPayment[]> {
  return listInvoicePayments(tx, organizationId, invoiceId);
}

export async function listBillPaymentsWithin(
  tx: FinanceClient,
  organizationId: string,
  billId: string,
): Promise<DocumentPayment[]> {
  return listBillPayments(tx, organizationId, billId);
}
