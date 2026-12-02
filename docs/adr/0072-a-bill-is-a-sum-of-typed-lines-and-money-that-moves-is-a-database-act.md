# 0072. A bill is a sum of typed lines, and every act that moves money is a database function with its own permission

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0015](0015-money-is-an-integer-a-balance-is-a-sum-and-a-correction-is-a-line.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md) and
[ADR 0068](0068-financial-currency-authority-and-reversible-front-office-actions.md).
The rows are in [`billing-taxes`](../features/billing-taxes/edge-cases.csv), under
the ids `TX-S1` to `TX-S14`, all `proposed`. Nothing here is approved until the
owner says so on the pull request.

## Context

A Folio could take two kinds of line, a charge and a payment, and a correction
was a reversal of one of them. That covered a hotel that charges rooms and
takes cash. It did not cover tax, which a Property must show on every bill and
pay over; a discount, which is not a negative charge because the tax and the
ledger treat it differently; a refund, which hands money back and so is not the
reversal of a payment; a company that pays for part of a stay; a numbered
receipt; a security deposit, which is held and not earned; or a cashier who
must account for a drawer. Each had been done outside the system, on paper, and
none could be audited.

## Decision

**1. A Folio line has nine types and the balance is still the sum of them.**
`charge`, `tax`, `discount`, `credit`, `payment`, `refund`, `reversal`,
`transfer_out` and `transfer_in`. Amounts are integer minor units, signed so
that a balance is `sum(amount_minor)` and nothing else (ADR 0015). A correction
is never an edit: a reversal line cancels a line of any of the other types, and
a line whose own children still stand cannot be reversed first (`RZT07`).

**2. Tax is basis points, rounded half up, in the database.** A rule is a rate
from 0 to 10 000 bp, inclusive or exclusive, applying to rooms, extras or
everything. Exclusive tax is `(2·N·r + 10000) / 20000`; inclusive tax is
`(2·G·r + D) / (2·D)` with `D = 10000 + r`, so net plus tax is always exactly
the gross. The browser's preview (`src/lib/tax-preview.ts`) uses the same formula and
a unit test pins it to the worked values the pgTAP suite asserts. A charge and its tax are posted by one function in one
transaction; the tax line points at the charge it taxes.

**3. Lines that move money are posted only by definer functions.** The insert
policy on `folio_lines` still admits a plain charge and a plain payment and
nothing else (`else false`). The new lines exist through `app.post_taxed_charge`,
`app.post_folio_adjustment`, `app.refund_payment`, `app.transfer_folio_charge`,
`app.reverse_folio_transfer`, and `app.record_deposit_event`. Each asks for the permission
the act deserves: posting a charge is `finance.post_charge`, taking money off a
bill is `finance.reverse_charge`, handing money back is `finance.reverse_payment`,
splitting or moving is `finance.manage_folio`. A role that can post a charge can
therefore not forge a refund by inserting one.

**4. Caps are asked of the data, not of the caller.** A refund is capped by what
was paid and not yet refunded, never by credit held: credit that nobody paid
(a data fix, a goodwill credit) does not become cash (`TX-S5-12`). A discount is
capped by its charge, a credit by what is owed, a deposit refund by what is held.

**5. A Stay may have several Folios, one of them primary.** A partial unique
index permits one primary Folio per Stay. Every lookup of "the Stay's Folio"
filters on it, so a second Folio can never be the one a night is charged to or
a check-out closes. A transfer moves a charge and its tax as an atomic pair that
nets to zero in the ledger and is undone as a pair, once.

**6. A receipt is numbered by the database.** One number per Property and year,
gap-free, issued the first time somebody asks and returned unchanged while
nothing new is posted. An issued receipt is never rewritten.

**7. A security deposit is its own ledger.** `security_deposit_events` is
append-only and holds `captured`, `deducted`, `refunded` and `applied_to_folio`.
The held amount is derived. A trigger refuses an overdraw for any writer. A
deposit applied to the bill becomes a payment line whose method is `deposit`.
Deposit events reach the ledger through the outbox (`deposit.event_recorded`),
like every Folio line.

**8. A cashier accounts for a drawer.** One open shift per cashier and Property
(a unique index). Expected cash is the float plus cash payments and cash
deposits taken in the shift; a card payment is not cash. Closing stores
expected, counted and the variance, requires a note when they differ, and is
final.

**9. Going live is a checklist whose last step is earned.** What the system can
see (rooms, rates, a tax rule, an import) is computed when the page is read and
stored nowhere. What only a person can judge is a row with owner, status,
blocker and sign-off stamped from the request. The database refuses to approve
go-live while any other step is open (`RZT09`).

**10. Residents an import made are invited through the desk's own command.** The
import module reports who is reachable; each invitation is the same
`app.invite_guest_to_portal` the desk uses for one booking, and the email goes
through `@ranza/adapter-notifications`. People with no address are counted and
reported, never silently skipped.

## Consequences

- Every new refusal has its own SQLSTATE (`RZT01` input, `RZT03` cap,
  `RZT04` unavailable, `RZT05` scope, `RZT06` done, `RZT07` dependent, `RZT08`
  shift, `RZT09` readiness), mapped to a word the screen can say.
- The ledger posts every new line type and deposit event, and `TX-S10` proves
  debits equal credits, tax payable equals the tax posted net of reversals, guest
  deposits held equals what the events say and receivables equal the sum of Folio
  balances.
- **Not built, on purpose:** tax on room nights (a night is still charged without
  tax, `TX-S14-01`); recomputing tax when a discount is applied (`TX-S14-02`);
  offering the reversal of a refund on the screen (`TX-S14-03`); a separate
  refund-to-original-method rule; multi-currency Folios.
- The first sabotage run found one assertion that passed for a different reason
  than its name (the refund cap was subsumed by the credit cap); `TX-S5-11` to
  `TX-S5-13` now make the two diverge. The record is
  [`docs/evidence/billing-taxes/sabotage.md`](../evidence/billing-taxes/sabotage.md).
