# Platform Finance Module

Host-agnostic general ledger (blueprint 5.10): the chart of accounts and
double-entry journal entries.

**The ledger is written by database functions, never by a table grant.** A
charge on a bill, an approved payroll run and a reversed one reach it through
functions only the background worker may execute (`app.post_folio_line_to_ledger`,
`app.post_payroll_run_to_ledger`, `app.post_payroll_reversal_to_ledger`; ADR 0042,
ADR 0027, ADR 0078, ADR 0079). Everything a
person does to the books (an adjusting entry, a reversal, closing or reopening a
period, an invoice or a bill, a payment, a void) is one call to a definer that
checks reach and `finance.manage_accounting` itself; the `*Within` commands here
make that call on the caller's transaction and `refusalOf` turns the refusal
into a typed reason by its code. No application role holds a write grant on any
ledger or subledger table. Reads run under the caller's row-level security and
need `finance.view_ledger`.

The reads: `listJournalEntriesWithin` pages the journal newest first by
position, so an entry posted meanwhile does not move a page;
`getAccountBalancesWithin` takes a span of entry dates and one currency;
`listCurrenciesWithin` says which the ledger holds. The statements are
`getTrialBalanceWithin`, `getProfitAndLossWithin` (the equal span before it
beside it), `getBalanceSheetWithin` and the receivables and payables aging
reports as of any day. Every statement is for one currency, nothing adds across
currencies, money is summed as `bigint`, and a total beyond 2^53 - 1 is refused
rather than rounded.

## Module rules

A reusable platform module must not import or reference domain-specific host vocabulary (blueprint 9.8).
Translation between operational concepts and ledger postings belongs to the host,
here the `app.*` function above, not to this package.
