/**
 * The two subledgers as a reader sees them: a document, and what it is now.
 *
 * What a document is now (open, partially paid, paid, voided) and what is still
 * owed on it are derived by the database from the document and the payments and
 * void written against it. Nothing here stores a balance.
 */

export type DocumentStatus = "open" | "partially_paid" | "paid" | "voided";

export type SettlementMethod = "cash" | "bank_transfer" | "card";

export interface ReceivableInvoice {
  id: string;
  invoiceNumber: string;
  counterpartyName: string;
  counterpartyTaxId: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  amountMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  status: DocumentStatus;
  description: string | null;
  journalEntryId: string;
}

export interface PayableBill {
  id: string;
  billNumber: string;
  vendorName: string;
  vendorTaxId: string | null;
  billDate: string;
  dueDate: string;
  currency: string;
  amountMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  status: DocumentStatus;
  expenseAccountCode: string;
  description: string | null;
  journalEntryId: string;
}

export interface DocumentPayment {
  id: string;
  amountMinor: number;
  paymentDate: string;
  method: SettlementMethod;
  reference: string | null;
  journalEntryId: string;
}

export interface SubledgerFilter {
  currency?: string | undefined;
  status?: DocumentStatus | undefined;
}

/** What an accounting period is: a span of dates the Organization closes. */
export type PeriodStatus = "open" | "closed";

export interface PeriodSnapshotTotals {
  currency: string;
  entryCount: number;
  debitMinor: number;
  creditMinor: number;
}

export interface AccountingPeriod {
  id: string;
  code: string;
  name: string;
  startsOn: string;
  endsOn: string;
  status: PeriodStatus;
  closedAt: Date | null;
  closeNote: string | null;
  closeSnapshot: readonly PeriodSnapshotTotals[] | null;
  reopenedAt: Date | null;
  reopenReason: string | null;
}
