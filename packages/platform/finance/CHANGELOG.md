# Changelog

## 0.3.0

- Statements, as exact per-currency reads: `getTrialBalanceWithin`,
  `getProfitAndLossWithin` (with the equal span before it beside it),
  `getBalanceSheetWithin` and `getReceivablesAgingWithin` /
  `getPayablesAgingWithin` (as of any day). Money is summed as `bigint` and a
  total beyond 2^53 - 1 is refused, never rounded.
- Subledger and period reads: `listReceivableInvoicesWithin`,
  `listPayableBillsWithin`, `listInvoicePaymentsWithin`,
  `listBillPaymentsWithin`, `listAccountingPeriodsWithin`.
- Commands that call the database's definers on the caller's own transaction
  (`postManualEntryWithin`, `reverseEntryWithin`, the period, invoice, bill,
  payment and void commands), and `refusalOf`, which reads a refusal's code
  (`RZA01` to `RZA07`, `42501`) and never its wording.
- A journal entry now carries `reversesEntryId`, `reversedByEntryId` and
  `redatedFrom`, and `isReversible` says whether the ledger may reverse it.

## 0.2.0

- Reads for a ledger screen: `listJournalEntriesWithin` (newest first, narrowed
  by date, source, currency and account, paged by position) and
  `listCurrenciesWithin`.
- `getAccountBalancesWithin` takes a span of entry dates, and narrowing by
  currency no longer drops an account nothing was posted to in that currency:
  it is listed at nothing.

## 0.1.0

- The ledger is read by permission (`finance.view_ledger`) and written only by
  the worker's `app.post_folio_line_to_ledger()`. The write API
  (`postJournalEntryWithin`, `ensureDefaultAccountsWithin`, `assertPostableEntry`
  and the entry-input types and errors that served them) is removed: no runtime
  role holds the grants it needed.

## 0.0.0

- Platform finance foundations (blueprint 5.10).
- Schema `finance`: chart of accounts, journal entries, journal lines.
- Enforced double-entry balance invariant: sum of debits must equal sum of credits.
- Append-only immutability triggers on journal entries and journal lines.
