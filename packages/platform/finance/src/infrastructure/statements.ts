import type {
  AccountingPeriod,
  DocumentPayment,
  DocumentStatus,
  PayableBill,
  PeriodSnapshotTotals,
  ReceivableInvoice,
  SettlementMethod,
  SubledgerFilter,
} from "../domain/subledger";
import type { AgingActivity } from "../domain/aging";
import type { AccountActivity } from "../domain/statements";
import { toMinor } from "../domain/money";
import type { AccountType } from "../domain/entry";
import type { FinanceClient } from "../ports";

/**
 * Reads behind the statements, the subledgers and the periods, under the
 * caller's own row-level security.
 *
 * Money crosses the driver as text and is read back as a `bigint`, never as a
 * float: a sum of minor units is an integer, and a float would round the last
 * one away at a size nobody checks for.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A day, or null. A malformed day is no filter, as it is in the journal. */
export function dayOrNull(value: string | null | undefined): string | null {
  return value !== null && value !== undefined && DAY.test(value)
    ? value
    : null;
}

interface ActivityRow {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  openingDebit: string;
  openingCredit: string;
  periodDebit: string;
  periodCredit: string;
}

/**
 * Every account's debits and credits for one currency: before `from` (the
 * opening) and from `from` to `to` inclusive (the period). A missing `from`
 * means there is no opening and the period runs from the beginning; a missing
 * `to` means it runs to now.
 *
 * Accounts nothing was posted to in that currency are returned at nothing, so
 * the caller decides what to hide.
 */
export async function getAccountActivity(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  span: { from: string | null; to: string | null },
): Promise<AccountActivity[]> {
  const from = dayOrNull(span.from);
  const to = dayOrNull(span.to);
  const rows = await tx.$queryRaw<ActivityRow[]>`
    select
      acc.id   as "accountId",
      acc.code as "accountCode",
      acc.name as "accountName",
      acc.type as "accountType",
      coalesce(sum(jl.amount_minor) filter (
        where jl.direction = 'debit'
          and ${from}::date is not null and je.entry_date < ${from}::date), 0)::text as "openingDebit",
      coalesce(sum(jl.amount_minor) filter (
        where jl.direction = 'credit'
          and ${from}::date is not null and je.entry_date < ${from}::date), 0)::text as "openingCredit",
      coalesce(sum(jl.amount_minor) filter (
        where jl.direction = 'debit'
          and (${from}::date is null or je.entry_date >= ${from}::date)
          and (${to}::date is null or je.entry_date <= ${to}::date)), 0)::text as "periodDebit",
      coalesce(sum(jl.amount_minor) filter (
        where jl.direction = 'credit'
          and (${from}::date is null or je.entry_date >= ${from}::date)
          and (${to}::date is null or je.entry_date <= ${to}::date)), 0)::text as "periodCredit"
    from finance.accounts as acc
    left join finance.journal_entries as je
      on je.organization_id = acc.organization_id
     and je.currency = ${currency}
    left join finance.journal_lines as jl
      on jl.journal_entry_id = je.id
     and jl.account_id = acc.id
    where acc.organization_id = ${organizationId}::uuid
    group by acc.id, acc.code, acc.name, acc.type
    order by acc.code asc
  `;
  return rows.map((row) => ({
    accountId: row.accountId,
    accountCode: row.accountCode,
    accountName: row.accountName,
    accountType: row.accountType,
    openingDebit: BigInt(row.openingDebit),
    openingCredit: BigInt(row.openingCredit),
    periodDebit: BigInt(row.periodDebit),
    periodCredit: BigInt(row.periodCredit),
  }));
}

interface AgingRow {
  counterparty: string;
  current: string;
  days1to30: string;
  days31to60: string;
  days61to90: string;
  over90: string;
}

function agingActivity(rows: readonly AgingRow[]): AgingActivity[] {
  return rows.map((row) => ({
    counterparty: row.counterparty,
    current: BigInt(row.current),
    days1to30: BigInt(row.days1to30),
    days31to60: BigInt(row.days31to60),
    days61to90: BigInt(row.days61to90),
    over90: BigInt(row.over90),
  }));
}

/**
 * What customers owed on `asOf`, by how overdue it was that day. A payment
 * counts only if it was dated on or before the day, and a void only if its
 * entry was; an invoice counts only from its issue date. So the report for a
 * past day is what that day's books would have said, not today's.
 */
export async function getReceivablesAging(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  asOf: string,
): Promise<AgingActivity[]> {
  const rows = await tx.$queryRaw<AgingRow[]>`
    select
      owed.party as counterparty,
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date <= 0), 0)::text as "current",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date between 1 and 30), 0)::text as "days1to30",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date between 31 and 60), 0)::text as "days31to60",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date between 61 and 90), 0)::text as "days61to90",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date > 90), 0)::text as "over90"
    from (
      select invoice.counterparty_name as party,
             invoice.due_date,
             invoice.amount_minor - coalesce((
               select sum(allocation.amount_minor)
                 from finance.ar_allocations as allocation
                where allocation.invoice_id = invoice.id
                  and allocation.payment_date <= ${asOf}::date), 0) as open_minor
        from finance.ar_invoices as invoice
       where invoice.organization_id = ${organizationId}::uuid
         and invoice.currency = ${currency}
         and invoice.issue_date <= ${asOf}::date
         and not exists (
           select 1
             from finance.ar_invoice_voids as void
             join finance.journal_entries as entry on entry.id = void.journal_entry_id
            where void.invoice_id = invoice.id
              and entry.entry_date <= ${asOf}::date)
    ) as owed
    where owed.open_minor > 0
    group by owed.party
    order by owed.party asc
  `;
  return agingActivity(rows);
}

/** What was owed to suppliers on `asOf`, by how overdue it was that day. */
export async function getPayablesAging(
  tx: FinanceClient,
  organizationId: string,
  currency: string,
  asOf: string,
): Promise<AgingActivity[]> {
  const rows = await tx.$queryRaw<AgingRow[]>`
    select
      owed.party as counterparty,
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date <= 0), 0)::text as "current",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date between 1 and 30), 0)::text as "days1to30",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date between 31 and 60), 0)::text as "days31to60",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date between 61 and 90), 0)::text as "days61to90",
      coalesce(sum(owed.open_minor) filter (where ${asOf}::date - owed.due_date > 90), 0)::text as "over90"
    from (
      select bill.vendor_name as party,
             bill.due_date,
             bill.amount_minor - coalesce((
               select sum(allocation.amount_minor)
                 from finance.ap_allocations as allocation
                where allocation.bill_id = bill.id
                  and allocation.payment_date <= ${asOf}::date), 0) as open_minor
        from finance.ap_bills as bill
       where bill.organization_id = ${organizationId}::uuid
         and bill.currency = ${currency}
         and bill.bill_date <= ${asOf}::date
         and not exists (
           select 1
             from finance.ap_bill_voids as void
             join finance.journal_entries as entry on entry.id = void.journal_entry_id
            where void.bill_id = bill.id
              and entry.entry_date <= ${asOf}::date)
    ) as owed
    where owed.open_minor > 0
    group by owed.party
    order by owed.party asc
  `;
  return agingActivity(rows);
}

// ---------------------------------------------------------------------------
// Periods
// ---------------------------------------------------------------------------

interface PeriodRow {
  id: string;
  code: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: "open" | "closed";
  closedAt: Date | null;
  closeNote: string | null;
  closeSnapshot: unknown;
  reopenedAt: Date | null;
  reopenReason: string | null;
}

function snapshotOf(value: unknown): PeriodSnapshotTotals[] | null {
  if (!Array.isArray(value)) return null;
  return value.map((item) => {
    const total = item as Record<string, string | number>;
    return {
      currency: String(total.currency),
      entryCount: toMinor(total.entryCount ?? 0),
      debitMinor: toMinor(total.debitMinor ?? 0),
      creditMinor: toMinor(total.creditMinor ?? 0),
    };
  });
}

export async function listAccountingPeriods(
  tx: FinanceClient,
  organizationId: string,
): Promise<AccountingPeriod[]> {
  const rows = await tx.$queryRaw<PeriodRow[]>`
    select
      period.id,
      period.code,
      period.name,
      to_char(period.starts_on, 'YYYY-MM-DD') as "startsOn",
      to_char(period.ends_on, 'YYYY-MM-DD')   as "endsOn",
      period.status,
      period.closed_at     as "closedAt",
      period.close_note    as "closeNote",
      period.close_snapshot as "closeSnapshot",
      period.reopened_at   as "reopenedAt",
      period.reopen_reason as "reopenReason"
    from finance.accounting_periods as period
    where period.organization_id = ${organizationId}::uuid
    order by period.starts_on desc
  `;
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    status: row.status,
    closedAt: row.closedAt ? new Date(row.closedAt) : null,
    closeNote: row.closeNote,
    closeSnapshot: snapshotOf(row.closeSnapshot),
    reopenedAt: row.reopenedAt ? new Date(row.reopenedAt) : null,
    reopenReason: row.reopenReason,
  }));
}

// ---------------------------------------------------------------------------
// Subledger documents
// ---------------------------------------------------------------------------

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  counterpartyName: string;
  counterpartyTaxId: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  amountMinor: string;
  paidMinor: string;
  outstandingMinor: string;
  status: DocumentStatus;
  description: string | null;
  journalEntryId: string;
}

interface BillRow {
  id: string;
  billNumber: string;
  vendorName: string;
  vendorTaxId: string | null;
  billDate: string;
  dueDate: string;
  currency: string;
  amountMinor: string;
  paidMinor: string;
  outstandingMinor: string;
  status: DocumentStatus;
  expenseAccountCode: string;
  description: string | null;
  journalEntryId: string;
}

interface PaymentRow {
  id: string;
  amountMinor: string;
  paymentDate: string;
  method: SettlementMethod;
  reference: string | null;
  journalEntryId: string;
}

const SUBLEDGER_PAGE = 200;
const STATUSES: readonly DocumentStatus[] = [
  "open",
  "partially_paid",
  "paid",
  "voided",
];

function statusOrNull(value: DocumentStatus | undefined): string | null {
  return value !== undefined && STATUSES.includes(value) ? value : null;
}

export async function listReceivableInvoices(
  tx: FinanceClient,
  organizationId: string,
  filter: SubledgerFilter,
): Promise<ReceivableInvoice[]> {
  const rows = await tx.$queryRaw<InvoiceRow[]>`
    select
      standing.id,
      standing.invoice_number      as "invoiceNumber",
      standing.counterparty_name   as "counterpartyName",
      standing.counterparty_tax_id as "counterpartyTaxId",
      to_char(standing.issue_date, 'YYYY-MM-DD') as "issueDate",
      to_char(standing.due_date, 'YYYY-MM-DD')   as "dueDate",
      standing.currency,
      standing.amount_minor::text      as "amountMinor",
      standing.paid_minor::text        as "paidMinor",
      standing.outstanding_minor::text as "outstandingMinor",
      standing.status,
      standing.description,
      standing.journal_entry_id as "journalEntryId"
    from finance.ar_invoice_standing as standing
    where standing.organization_id = ${organizationId}::uuid
      and (${filter.currency ?? null}::text is null or standing.currency = ${filter.currency ?? null}::text)
      and (${statusOrNull(filter.status)}::text is null or standing.status = ${statusOrNull(filter.status)}::text)
    order by standing.due_date asc, standing.invoice_number asc
    limit ${SUBLEDGER_PAGE}
  `;
  return rows.map((row) => ({
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    counterpartyName: row.counterpartyName,
    counterpartyTaxId: row.counterpartyTaxId,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    currency: row.currency.trim(),
    amountMinor: toMinor(row.amountMinor),
    paidMinor: toMinor(row.paidMinor),
    outstandingMinor: toMinor(row.outstandingMinor),
    status: row.status,
    description: row.description,
    journalEntryId: row.journalEntryId,
  }));
}

export async function listPayableBills(
  tx: FinanceClient,
  organizationId: string,
  filter: SubledgerFilter,
): Promise<PayableBill[]> {
  const rows = await tx.$queryRaw<BillRow[]>`
    select
      standing.id,
      standing.bill_number    as "billNumber",
      standing.vendor_name    as "vendorName",
      standing.vendor_tax_id  as "vendorTaxId",
      to_char(standing.bill_date, 'YYYY-MM-DD') as "billDate",
      to_char(standing.due_date, 'YYYY-MM-DD')  as "dueDate",
      standing.currency,
      standing.amount_minor::text      as "amountMinor",
      standing.paid_minor::text        as "paidMinor",
      standing.outstanding_minor::text as "outstandingMinor",
      standing.status,
      standing.expense_account_code as "expenseAccountCode",
      standing.description,
      standing.journal_entry_id as "journalEntryId"
    from finance.ap_bill_standing as standing
    where standing.organization_id = ${organizationId}::uuid
      and (${filter.currency ?? null}::text is null or standing.currency = ${filter.currency ?? null}::text)
      and (${statusOrNull(filter.status)}::text is null or standing.status = ${statusOrNull(filter.status)}::text)
    order by standing.due_date asc, standing.bill_number asc
    limit ${SUBLEDGER_PAGE}
  `;
  return rows.map((row) => ({
    id: row.id,
    billNumber: row.billNumber,
    vendorName: row.vendorName,
    vendorTaxId: row.vendorTaxId,
    billDate: row.billDate,
    dueDate: row.dueDate,
    currency: row.currency.trim(),
    amountMinor: toMinor(row.amountMinor),
    paidMinor: toMinor(row.paidMinor),
    outstandingMinor: toMinor(row.outstandingMinor),
    status: row.status,
    expenseAccountCode: row.expenseAccountCode,
    description: row.description,
    journalEntryId: row.journalEntryId,
  }));
}

function payments(rows: readonly PaymentRow[]): DocumentPayment[] {
  return rows.map((row) => ({
    id: row.id,
    amountMinor: toMinor(row.amountMinor),
    paymentDate: row.paymentDate,
    method: row.method,
    reference: row.reference,
    journalEntryId: row.journalEntryId,
  }));
}

export async function listInvoicePayments(
  tx: FinanceClient,
  organizationId: string,
  invoiceId: string,
): Promise<DocumentPayment[]> {
  return payments(
    await tx.$queryRaw<PaymentRow[]>`
      select
        allocation.id,
        allocation.amount_minor::text as "amountMinor",
        to_char(allocation.payment_date, 'YYYY-MM-DD') as "paymentDate",
        allocation.method,
        allocation.reference,
        allocation.journal_entry_id as "journalEntryId"
      from finance.ar_allocations as allocation
      where allocation.organization_id = ${organizationId}::uuid
        and allocation.invoice_id = ${invoiceId}::uuid
      order by allocation.created_at asc
    `,
  );
}

export async function listBillPayments(
  tx: FinanceClient,
  organizationId: string,
  billId: string,
): Promise<DocumentPayment[]> {
  return payments(
    await tx.$queryRaw<PaymentRow[]>`
      select
        allocation.id,
        allocation.amount_minor::text as "amountMinor",
        to_char(allocation.payment_date, 'YYYY-MM-DD') as "paymentDate",
        allocation.method,
        allocation.reference,
        allocation.journal_entry_id as "journalEntryId"
      from finance.ap_allocations as allocation
      where allocation.organization_id = ${organizationId}::uuid
        and allocation.bill_id = ${billId}::uuid
      order by allocation.created_at asc
    `,
  );
}
