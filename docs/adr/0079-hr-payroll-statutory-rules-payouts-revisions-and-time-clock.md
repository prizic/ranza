# 0079. Payroll takes its deductions from rules an accountant edits, is corrected by records, and records how it was paid

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0015](0015-money-is-an-integer-a-balance-is-a-sum-and-a-correction-is-a-line.md),
[ADR 0031](0031-an-audit-record-carries-its-location-and-is-read-by-permission.md)
and [ADR 0044](0044-payroll-is-the-organizations-kept-in-minor-units-and-locked-once-approved.md).
It supersedes, as proposals, the deferred rows HR-DEF-01, 02 (in part), 03, 04, 05, 07, 08 and
10 of [`docs/features/hr/`](../features/hr/edge-cases.csv). The design is
[`docs/features/hr-payroll-production/`](../features/hr-payroll-production/edge-cases.csv).

## Context

ADR 0044 made payroll the Organization's, kept it in integer minor units and
locked it once approved, and left the rest as deferred rows: the deductions were
placeholders in a function (HR-DEF-03), a run was in one currency and a mixed
period was refused (HR-DEF-04), a part month and unpaid leave were not
calculated (HR-DEF-05), nothing could correct an approved run (HR-DEF-10),
nothing recorded that anyone was paid (HR-DEF-01) and a whole IBAN could never
leave the server (HR-DEF-07). A payroll that cannot be corrected, cannot be paid
in a second currency and cannot be taken to a bank is a ledger of figures, not
payroll.

These are decisions the code now assumes. The owner has not made them.

## Decision

### Deductions are rows, and a payslip keeps the ones it used

`hr_deduction_rules` holds an Organization's rules by currency and by the day
they begin: social security and unemployment (employee and employer), income tax
and stamp tax. A rule is a percentage, a progressive table or a flat amount,
with an optional monthly ceiling, and says whether it reduces the base income
tax is charged on. An edit is a new row from a date; the rule in force is closed
the day before and its figures are never rewritten, because the grant does not
name them. A rule goes with its Organization (`on delete cascade`, migration `…021700`), because it is configuration seeded without being asked and a payslip keeps its own copy; runs, payslips, payouts and time entries still stop an Organization being removed (HP-S1-84). An exclusion constraint makes two active rules for one code and
currency on one day impossible. Reading and writing them are the whole
Organization's, so they need reach to every Property, and writing takes
`hr.manage_payroll`.

A payslip copies what it was calculated from, as a breakdown of lines (rule,
base, rate, amount), the employer's cost and how the gross was earned. A trigger
refuses a payslip whose columns are not the sum of its lines. A rule changed
next month restates nothing that was paid.

**Rates are parts per million, not a percent column.** The brief named a
percentage; the stamp tax is 0.759%, which is 75.9 basis points and cannot be
held in a whole number of them. 7,590 parts per million holds it exactly, and
every figure given in basis points is the same figure times a hundred. The
screen shows and accepts a percentage with up to four decimals and converts by
string work, never through a float.

**The seeded Turkish figures are unverified defaults.** They were entered
without an accountant's check and every screen that shows them says so; the
approval dialog asks the approver to confirm they have checked the rules. Which
rules apply, and in what amount, is the owner's and an accountant's decision
(HP-DEF-01). A currency with no rule in force on a month's last day is not
calculated and the screen says why.

### The arithmetic

Everything is integer minor units, held as `BigInt` while it is calculated. A
line is `(base × ratePpm + 500,000) / 1,000,000`, rounded half up once, so a
payslip's parts add up to its gross exactly.

- **Income tax is cumulative over the year.** A month is taxed on the base it
  adds to what the year already held: the tax on the cumulative base less the
  tax on the base before it, each rounded once. The months of a year add up to
  the year's tax whatever the order they were paid in, and a month that crosses
  a bracket pays at both rates. The base to date comes from the person's own
  approved, non-reversed payslips of that year.
- **A part month and unpaid leave are counted in calendar days.** The wage is
  for a whole month: earned = wage × days paid ÷ days in the month, half up.
  The reduction is kept as two figures, for the days not employed and for
  approved unpaid leave (clipped to the days employed), which add up to it
  exactly. A 30-day month would be a different rule, not a different rounding;
  the basis is the owner's to change.
- **Deductions are taken from the earned gross**, not the wage.

### A run is per currency, and a correction is a record

One regular run per Organization, period and currency, so a period with lira and
euro employees is two runs. An approved run is never changed. It is corrected by
two more runs of the same period and currency:

- A **reversal** mirrors the run with every amount negated, written once and
  only by `app.reverse_payroll_run()`, with a reason of three to 500 characters
  that is kept in the audit record and not in the event. The function takes
  `hr.approve_payroll` across the Organization and checks it before it reads a
  payslip. `payroll.reversed` is emitted; the reversal is never announced as an
  approval.
- An **adjustment** pays the period again after its run was reversed,
  calculated afresh from what is true now, and replaces the reversed run. It
  takes `hr.approve_payroll` and does not restate later months already approved.

Approving a month stays `hr.manage`, as ADR 0044 left it (HR-DEF-08). The two
new permissions, `hr.manage_payroll` and `hr.approve_payroll`, are held by the
shipped Owner role and no other: a Manager keeps what they had, and an
Organization that wants a payroll officer makes a role of its own. Finance is
not given them on purpose, because a manager hands out only roles within their
own permissions.

### Paying is a record, and Ranza moves no money

`hr_payroll_payouts` is append-only. `app.record_payslip_payout()` is the only
way a row exists: idempotent by key, refusing a second payment of one payslip,
refusing a reversed run, and writing an audit record for each outcome. A failed
attempt is a record and the payslip is paid by a new one. The bank takes a file
and moves the money; a person then says what happened.

The **bank transfer file** is a CSV with one line per payslip that has a valid
IBAN (checked by its checksum) and something left to pay. It carries the whole
IBAN, to a holder of `hr.manage_payroll` and to nobody else, and the export is
audited with counts and the total and never the number. This reverses HR-S1-30
and HR-DEF-07 for this one path: the number is still masked everywhere a page
shows it, and the page does not contain it. A name that a spreadsheet would run
as a formula is written as text.

The **statutory summary** (CSV and JSON) lists each person's withholding and the
employer's share for an approved run, to a holder of `hr.manage_payroll` or
`hr.approve_payroll`, audited the same way.

### A person clocks in, and a manager approves

`hr_time_entries`: one open entry per employee, a break, and approval within the
Property a manager reaches. A person with no HR permission clocks in through two
definers that find their own employee record, because the directory is not
theirs to read; nobody approves their own hours; an approved entry never changes,
even for the table owner. Hours are recorded and approved and are **not**
multiplied into pay (HP-DEF-03): wages are monthly. The payroll card says how
many entries of the month are unapproved.

## Consequences

- The Operator Workspace's HR screen has six tabs: Employees, Rota, Leave,
  Payroll, Deduction rules and Time clock. On a phone the tab bar scrolls inside
  itself and the page does not.
- **The clock is a tab of the HR screen, so it needs `hr.view` to reach.** A
  receptionist with no HR permission has a clock card nowhere (HP-DEF-04).
- An employee with no Property has nowhere to clock in.
- Manager-entered hours are admitted by the database and have no module or
  screen yet (HP-DEF-02).
- A reversal does not recall money already recorded as paid; the dialog says so
  and the audit record counts the payslips that had been paid.
- **The books follow a reversal.** ADR 0078 posts an approved run to the ledger. `payroll.reversed` is consumed by the worker (`finance.postPayrollReversalToLedger`, migration `…025000`), which has the finance module write the exact mirror of the entry the reversed run made, named by the reversal run, dated as the run was and refused a second time if somebody already reversed the entry by hand. Without it the reversed wages stayed in the accounts and the adjustment that paid the month again booked it twice (HP-S1-85). What is still not booked: the employer's share, which the run's gross does not include, and a payout, so paying out does not yet clear salaries payable (HP-DEF-05).
- Rules exist only for the six Turkish codes. Another country's rules are a
  migration and a decision (HP-DEF-07).
- The seeded rules begin on 2026-01-01, so a run for an earlier month is refused as having no rules; the tests that approve older months copy the rules back first.

## Not decided

Which rates, ceilings and brackets are right; whether a month is counted in
calendar days or thirty; whether a rule revised in the middle of a month applies
to that whole month (today it does: rules are read on a period's last day);
whether hours should ever drive pay; and whether the clock belongs on Today.
