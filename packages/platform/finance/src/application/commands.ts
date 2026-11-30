import type { SettlementMethod } from "../domain/subledger";
import type { FinanceClient } from "../ports";

/**
 * Writing the books, inside the caller's own transaction (ADR 0078).
 *
 * Every function here is a single call to one of the definers the database
 * exposes to `ranza_app`. Who may call it, whether the date is open, whether the
 * entry balances and whether a payment exceeds what is owed are the definer's
 * answers and reach the caller as an error `refusalOf` can read. Nothing here
 * decides and nothing here posts a line itself: the application role has no
 * grant on the ledger tables.
 */

export interface ManualLine {
  accountId: string;
  direction: "debit" | "credit";
  amountMinor: number;
  description?: string | undefined;
}

async function idOf(rows: Promise<{ id: string }[]>): Promise<string> {
  const [row] = await rows;
  if (!row) throw new Error("the command returned nothing");
  return row.id;
}

export function postManualEntryWithin(
  tx: FinanceClient,
  organizationId: string,
  entry: {
    entryDate: string;
    currency: string;
    memo: string;
    lines: readonly ManualLine[];
  },
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.post_manual_journal_entry(
        ${organizationId}::uuid, ${entry.entryDate}::date, ${entry.currency},
        ${entry.memo}, ${JSON.stringify(entry.lines)}::jsonb) as id`,
  );
}

export function reverseEntryWithin(
  tx: FinanceClient,
  entryId: string,
  entryDate: string,
  reason: string,
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.reverse_journal_entry(
        ${entryId}::uuid, ${entryDate}::date, ${reason}) as id`,
  );
}

export function createPeriodWithin(
  tx: FinanceClient,
  organizationId: string,
  period: { code: string; name: string; startsOn: string; endsOn: string },
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.create_accounting_period(
        ${organizationId}::uuid, ${period.code}, ${period.name},
        ${period.startsOn}::date, ${period.endsOn}::date) as id`,
  );
}

export async function closePeriodWithin(
  tx: FinanceClient,
  periodId: string,
  note: string | null,
): Promise<void> {
  await tx.$queryRaw<
    { done: string }[]
  >`select app.close_accounting_period(${periodId}::uuid, ${note})::text as done`;
}

/** The standard chart for an Organization that has none; nothing when it has one. */
export async function openChartOfAccountsWithin(
  tx: FinanceClient,
  organizationId: string,
): Promise<void> {
  await tx.$queryRaw<
    { done: string }[]
  >`select app.open_chart_of_accounts(${organizationId}::uuid)::text as done`;
}

export async function reopenPeriodWithin(
  tx: FinanceClient,
  periodId: string,
  reason: string,
): Promise<void> {
  await tx.$queryRaw<
    { done: string }[]
  >`select app.reopen_accounting_period(${periodId}::uuid, ${reason})::text as done`;
}

export function recordInvoiceWithin(
  tx: FinanceClient,
  organizationId: string,
  invoice: {
    invoiceNumber: string;
    counterpartyName: string;
    counterpartyTaxId: string | null;
    issueDate: string;
    dueDate: string;
    currency: string;
    amountMinor: number;
    description: string | null;
  },
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.record_ar_invoice(
        ${organizationId}::uuid, ${invoice.invoiceNumber}, ${invoice.counterpartyName},
        ${invoice.counterpartyTaxId}, ${invoice.issueDate}::date, ${invoice.dueDate}::date,
        ${invoice.currency}, ${String(invoice.amountMinor)}::bigint, '4100',
        ${invoice.description}) as id`,
  );
}

export function recordInvoicePaymentWithin(
  tx: FinanceClient,
  invoiceId: string,
  payment: {
    amountMinor: number;
    paymentDate: string;
    method: SettlementMethod;
    reference: string | null;
    idempotencyKey: string;
  },
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.record_ar_payment(
        ${invoiceId}::uuid, ${String(payment.amountMinor)}::bigint, ${payment.paymentDate}::date,
        ${payment.method}, ${payment.reference}, ${payment.idempotencyKey}) as id`,
  );
}

export function voidInvoiceWithin(
  tx: FinanceClient,
  invoiceId: string,
  voidDate: string,
  reason: string,
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.void_ar_invoice(${invoiceId}::uuid, ${voidDate}::date, ${reason}) as id`,
  );
}

export function recordBillWithin(
  tx: FinanceClient,
  organizationId: string,
  bill: {
    billNumber: string;
    vendorName: string;
    vendorTaxId: string | null;
    billDate: string;
    dueDate: string;
    currency: string;
    amountMinor: number;
    description: string | null;
  },
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.record_ap_bill(
        ${organizationId}::uuid, ${bill.billNumber}, ${bill.vendorName},
        ${bill.vendorTaxId}, ${bill.billDate}::date, ${bill.dueDate}::date,
        ${bill.currency}, ${String(bill.amountMinor)}::bigint, '5000',
        ${bill.description}) as id`,
  );
}

export function recordBillPaymentWithin(
  tx: FinanceClient,
  billId: string,
  payment: {
    amountMinor: number;
    paymentDate: string;
    method: SettlementMethod;
    reference: string | null;
    idempotencyKey: string;
  },
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.record_ap_payment(
        ${billId}::uuid, ${String(payment.amountMinor)}::bigint, ${payment.paymentDate}::date,
        ${payment.method}, ${payment.reference}, ${payment.idempotencyKey}) as id`,
  );
}

export function voidBillWithin(
  tx: FinanceClient,
  billId: string,
  voidDate: string,
  reason: string,
): Promise<string> {
  return idOf(
    tx.$queryRaw<{ id: string }[]>`
      select app.void_ap_bill(${billId}::uuid, ${voidDate}::date, ${reason}) as id`,
  );
}
