# 0078. The books close by period, are read as statements, and take receivables, payables and payroll without a second set of numbers

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0042](0042-a-general-ledger-records-balanced-postings-through-an-adapter.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0027](0027-the-worker-ends-a-session-through-one-function-and-no-grant.md),
[ADR 0044](0044-payroll-is-the-organizations-kept-in-minor-units-and-locked-once-approved.md)
and [ADR 0072](0072-a-bill-is-a-sum-of-typed-lines-and-money-that-moves-is-a-database-act.md).
The rows are
[`docs/features/accounting-completeness/edge-cases.csv`](../features/accounting-completeness/edge-cases.csv)
(`GL`), all `proposed`: nothing here is approved until the owner says so on the
pull request.

## Context

The ledger of ADR 0042 is append-only and balanced, and it was fed by one
thing: a Folio line. That left an accountant four things short. Nothing said a
month was finished, so a posting could land in a month already reported on. A
wrong entry could only be answered with another, and nothing paired the two.
There were no statements, so the only way to know whether the books agreed with
themselves was to add the lines up by hand. And two bodies of money the hotel
owes or is owed (a company's invoice, a supplier's bill) and the biggest cost it
has (wages, `payroll.approved`, emitted since ADR 0044 and consumed by nobody,
HR-DEF-02) were not in the ledger at all.

## Decision

### 1. A period is a span the Organization closes, and the lock is a trigger on the entry

`finance.accounting_periods` holds spans that may not overlap, each open or
closed. Closing is `app.close_accounting_period`: it needs whole-Organization
reach and the new permission `finance.manage_accounting`, the period must have
ended, and it writes down, per currency, how many entries and the equal totals
debited and credited, so a later audit can ask what the period held when it was
closed. Reopening needs a reason and is audited. Closing and reopening touch no
entry.

The lock is a `BEFORE INSERT` trigger on `journal_entries`, not a check in each
command, so no route around the commands (a new worker, a future import) can
miss it. It treats a person and the worker differently on purpose. A person
posting a date inside a closed period is refused (`RZA01`). The worker, posting
a Folio line or payroll for a day that has since closed, is not refused: a
charge a guest owes is real whether or not the month was closed, and a refusal
would lose it. The entry is dated the first open day after the closed span and
keeps the date it asked for in `redated_from`, shown on the entry.

### 2. A correction is a mirror, paired, and only of an entry nothing else owns

`app.reverse_journal_entry` posts the exact mirror of an entry (same accounts,
same amounts, every direction swapped) and `reverses_entry_id` plus a unique
partial index make it at most once, in the database, whoever calls it. A
reversal is never itself reversed. The ledger will reverse only a manual
adjustment or a payroll entry; an entry made from a Folio line or an invoice is
corrected where it was made, because reversing it here would leave the document
saying one thing and the books another.

`app.post_manual_journal_entry` posts an entry of two or more lines, balanced to
the minor unit (`RZA07`), by a person who keeps the books, with a memo and an
audit record.

### 3. Receivables and payables are documents that post, and their state is derived

An invoice (`ar_invoices`) and a bill (`ap_bills`), what is paid against them
(`ar_allocations`, `ap_allocations`) and a void are append-only tables written
only by definers, each posting its balanced entry in the same statement: invoice
debits Trade Receivables (1210) and credits revenue; a bill debits an expense
account and credits Accounts Payable (2000); a payment moves between the bank,
card or cash account and the control account. What is paid, what is outstanding
and whether a document is open, partly paid, paid or voided is **derived** by the
`ar_invoice_standing` and `ap_bill_standing` views and stored nowhere, so it
cannot disagree with the rows. The subledger and its control account reconcile
by construction, and a test says so.

A payment is bounded by what is outstanding (`RZA06`) under a row lock, is not
dated before the document or in the future, and carries an idempotency key unique
per Organization: the same key with the same content returns the payment that
exists, other content is refused. A document with a payment cannot be voided.

### 4. Payroll is posted by the worker, from an approved run, once

`app.post_payroll_run_to_ledger` is executable by `ranza_worker` alone. It names
the worker's Organization first, then requires the run to exist, to be in that
Organization and to be approved. It debits Salaries and Wages Expense (5100) the
gross, credits Salaries Payable (2100) the net and Statutory Payroll Taxes
Payable (2110) the withheld amount, leaves out a line of zero, returns nothing
for a run that pays nothing, is dated the last day of the month it pays, and is
idempotent on the run. The outbox handler is `finance.postPayrollRunToLedger`;
a refusal throws, which the dispatcher retries and then dead-letters, so a
payroll that cannot post is a visible failed operation and not a silent gap.

### 5. Statements are reads, per currency, in exact integers

`packages/platform/finance` gains the trial balance, the profit and loss with
the span before it beside it, the balance sheet and the two aging reports. Money
is summed as `bigint` and a total beyond 2^53 − 1 is refused rather than
rounded. A statement is for one currency and nothing adds across currencies. The
balance sheet shows what has been earned and not yet closed to equity as its own
line, because the ledger has no year-end close; with it, assets equal
liabilities plus equity to the minor unit, and when they do not the screen says
so in words. Aging asked for a past day is that day's books: invoices issued and
payments dated by then.

### 6. One permission, shipped on Owner and Finance

`finance.manage_accounting` (under `billing_folios`) is added to the shipped
Owner and Finance roles. A Manager reads the books (`finance.view_ledger`) and
does not close them. Every command also needs whole-Organization reach, because
a closed period and a chart are the Organization's.

## Consequences

The chart gains seven accounts (1210, 2000, 2100, 2110, 3000, 5000, 5100) in
`ensure_default_accounts`, backfilled to Organizations that already have a
chart. Twelve new `app.*` definers (and two invoker helpers nobody may call)
appear in `insert_grants`. `ranza_app` still
holds `SELECT` and nothing that writes on every ledger and subledger table.

Not built, each a candidate row: an entry of more than two lines from a screen
(the command takes any number); a year-end close that moves earnings to equity;
a statement across currencies with a rate; tax on invoices; sending an invoice;
matching a bank statement; per-property books; editing the chart.

## Alternatives considered

**Refusing the worker inside a closed period** keeps the lock simple and loses
real charges; it was rejected for re-dating forward with the original kept.
**Storing a document's status** is quicker to read and can disagree with the
payments; a derived view costs a join and cannot. **A single `payments` table
for both subledgers** would share code and let a bill be paid with a customer's
money; two tables with their own constraints cost more lines and cannot.
**Reversing any entry** would let the ledger and a Folio disagree.

## Open for the owner

- Whether Finance, as shipped, should close periods, or only Owner (proposed:
  both, as built).
- Whether an Organization with a period closed should refuse a payment dated in
  it for a document issued before it (proposed: refuse, as built; a payment is a
  new entry on its own date).
- Whether the sixteenth and later chart accounts should be editable by an
  Organization (proposed: not yet, ACC-DEF-03).
