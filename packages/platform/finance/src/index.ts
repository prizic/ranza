export {
  createFinanceModule,
  getAccountBalancesWithin,
  getJournalEntryBySourceWithin,
  getJournalEntryWithin,
  listAccountsWithin,
  listCurrenciesWithin,
  listJournalEntriesWithin,
} from "./application/ledger";
export type { FinanceModule, PageRequest } from "./application/ledger";

export {
  getBalanceSheetWithin,
  getPayablesAgingWithin,
  getProfitAndLossWithin,
  getReceivablesAgingWithin,
  getTrialBalanceWithin,
  listAccountingPeriodsWithin,
  listBillPaymentsWithin,
  listInvoicePaymentsWithin,
  listPayableBillsWithin,
  listReceivableInvoicesWithin,
} from "./application/statements";

export { AGING_BUCKETS, buildAgingReport } from "./domain/aging";
export type {
  AgingActivity,
  AgingBucket,
  AgingReport,
  AgingRow,
} from "./domain/aging";

export { sumMinor, toMinor } from "./domain/money";

export {
  buildBalanceSheet,
  buildProfitAndLoss,
  buildTrialBalance,
  previousSpan,
} from "./domain/statements";
export type {
  AccountActivity,
  BalanceSheet,
  BalanceSheetLine,
  ProfitAndLoss,
  ProfitAndLossLine,
  TrialBalance,
  TrialBalanceLine,
  TrialBalanceTotals,
} from "./domain/statements";

export type {
  AccountingPeriod,
  DocumentPayment,
  DocumentStatus,
  PayableBill,
  PeriodSnapshotTotals,
  PeriodStatus,
  ReceivableInvoice,
  SettlementMethod,
  SubledgerFilter,
} from "./domain/subledger";

export type {
  Account,
  AccountBalance,
  AccountType,
  BalanceDirection,
  DateRange,
  JournalEntry,
  JournalEntrySummary,
  JournalFilter,
  JournalLine,
  JournalPage,
} from "./domain/entry";
export { isReversible, REVERSIBLE_SOURCES } from "./domain/entry";

export type { FinanceClient, FinanceDeps } from "./ports";
