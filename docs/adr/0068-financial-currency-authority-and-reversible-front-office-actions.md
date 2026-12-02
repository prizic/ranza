# 0068. A Folio's currency is the database's, a close is an act of its own, and the front desk's irreversible acts get a way back

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md) and
[ADR 0030](0030-a-check-out-confirms-the-bill-it-reviewed.md).
The rows are in
[`check-out`](../features/check-out/edge-cases.csv),
[`close-the-day`](../features/close-the-day/edge-cases.csv),
[`folios`](../features/folios/edge-cases.csv),
[`check-in`](../features/check-in/edge-cases.csv) and
[`reservations-and-guests`](../features/reservations-and-guests/edge-cases.csv),
under the ids the sections below name.

## Context

An audit of the front desk found two kinds of defect that share a cause: a
rule that was written down and enforced somewhere nobody could break, and a
mistake that could be made in one press and never taken back.

The first kind. The Finance forms carried the Folio's currency as a hidden
field and scaled the typed amount by it, so a hand-made post naming KWD
turned `12.5` into 12 500 minor units on a TRY Folio. ADR 0030 said the
front desk closes only a settled Folio, and the shipped `front_desk` role
could close any, because the exemption in the trigger was
`finance.manage_folio`, a permission that role must hold for four screens to
show a balance at all. The test proved the rule for a custom role nobody
ships. A poll answered 401 left the previous tenant's rows on the screen.

The second kind. A check-out, a close of the day and a cancellation were each
final. The desk that pressed one by mistake had no way back short of a database
session, and the answer given to the owner each time was "it is final".

## Decision

- **The Folio's currency is read where the Folio is stored.** The charge and
  payment forms do not carry it; `server/finance.ts` asks the folios module for
  it inside the request context, and a Folio the viewer cannot read has none
  (FO-DIFF-01). A field a browser can set must not decide what a number means.
- **Closing a Folio whatever its balance is its own permission,
  `finance.close_folio`.** `finance.manage_folio` stays what lets a balance
  through on four screens. The shipped owner, manager and finance roles hold
  the new one, so does an Organization's own role that held
  `finance.manage_folio` and is not a desk, and the shipped `front_desk` does
  not (FO-DIFF-02, migration 20260916015500). A role that can check somebody in
  or out is a desk and keeps the settled-only rule; an Organization that wants
  one to override grants the permission (FO-DIFF-03).
- **A read answered 401 clears every cached tenant query** and shows the
  session-ended dialog, rather than leaving the last rows on screen
  (CI-DIFF-01).
- **A check-out can be reversed by the owner or the manager**, with a reason,
  by a command and by nothing else (CO-DIFF-06, PRE-07, migration
  20260916015600). `front_desk.reverse_check_out` is not held by the shipped
  desk. The Stay comes back in house on its planned departure, the Reservation
  checked in, the Folio the check-out closed open. The planned departure is read
  from `stay_status_history`, which is append-only and is written by every
  status change from this migration on. The arrow back is drawn for the command
  alone, through `app.runs_as_owner_of`, so a role holding both permissions is
  still refused a direct update. It is refused, each with its own answer, when
  the departure's day is closed, the Unit is taken by a Stay or a booking, a
  Folio was closed since the check-out, or the Stay is not departed.
- **The most recent closed day can be reopened by the owner or the manager**,
  with a reason (CD-DEF-02, CD-DEF-03, migration 20260916015700). The close is
  kept as history with `reopened_at` set; `business_day_reopenings` records who,
  when and why and is append-only; every reader looks past a reopened close.
  The worker does not close a day a person reopened. The room nights the close
  charged stay on the Folios and are corrected by reversal, and closing again
  does not charge them twice because a room-night line is unique per Folio and
  day.
- **A cancelled or no-show booking can be reinstated** by whoever holds
  `front_desk.amend`, with a reason of 3 to 500 characters (RG-S4-37,
  RG-S4-38, migration 20260916015800). It always returns to `confirmed`, on the
  same nights, Unit and price, and holds its nights again, so a competing
  booking over them is refused. Checking in is a separate act.
- **The check-out review takes the payment that settles it** for a viewer who
  holds `finance.post_payment` (CO-S1-41). It posts through the Finance action,
  so every Finance rule holds, and the review's balance falls by what was taken.

## What this does not do

- **Withdrawn payment-plan instalments are not restored** by a reversed
  check-out or a reinstated booking (CO-S1-42, RG-S4-39). A plan is a promise a
  person made; an undo that re-made it would be guessing. The reinstate dialog
  says so before the reason is asked; the Undo check-out dialog does not yet,
  and a note there is a proposal.
- **No history is invented for Stays checked out before 20260916015600**
  (CO-S1-43). They reverse to their Reservation's `ends_on`, which a check-out
  never moves, and a Stay with no Reservation to the day it left on.
- **Reopening a day does not take room nights back.** A night charged to a
  Guest is corrected by a reversal line the desk can see, not by deleting a
  line (the repository rule that corrections use reversal or revision records, never deletion).
- **An owner-role database session passes the `runs_as_owner_of` guard.** The
  pgTAP superuser is one, so the tests that prove a direct update is refused
  run as `ranza_app`. This is how the guard was always going to read and is
  recorded here so nobody reads a green superuser test as a boundary.

## Consequences

- The wording CD-S1-36 was approved with, "a close is final until reopening
  exists", is no longer true. CD-S1-57 proposes the replacement and the owner
  confirms it.
- Three migrations add a reachable way back from an act the product called
  final. Each is audited and published as an event, each refuses with a named
  SQLSTATE the module maps to its own answer, and each is covered by a pgTAP
  suite whose sabotage was run (the guard, the history write, the day check).
- A viewer's `mayReverse`, `mayReopen`, `mayReinstate` and `mayPostPayment`
  are presentation. The command decides at the moment of asking.
