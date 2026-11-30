# @ranza/reservations

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Changed

- `createReservation` refuses a caller whose role reaches the Unit and may not
  book with `ReservationRefusedError`, as it refuses every other caller. The
  policy on the Guest it would write used to surface as the database's own
  error.

### Added

- `checkInWithin(tx, userId, reservationId, options?)`: the check-in command
  in a transaction its caller holds, so an import checks a person in in one
  act with their booking (IMP-S3-07). `checkIn` is it in a transaction of its
  own.
- `createReservation(userId, booking, alongside?)`: an optional step the host
  runs in the booking's own transaction, once the booking exists and before it
  commits, so something sold with a booking (a payment plan, PP-S2-05) is made
  in one act with it. Handed the transaction and the new ids; imports nothing.
- `RoomCalendarReservationBar.reference` and `.expectedArrival`, so a move
  dragged on the room calendar can open Change booking without reading the
  booking again (RC-S3-01).
- `RoomCalendarNight.booked`: how many sellable Units in use a booking or a
  Stay holds on a night, beside `free`, so a night's booked occupancy is one
  definition with the free count it complements (TD-S3-04).
- `listDepartedToday()`: the Stays checked out on the Property's business date,
  latest first. It replaces `countDepartedToday()`, so the dashboard's "out of
  due" number is the length of the list it opens and not a second query that
  could drift from it (TD-S5-02).
- An expected arrival: `NewReservation.expectedArrival` (`HH:MM` on the
  Property's clock, optional), `Arrival.expectedArrival` and
  `Arrival.expectedArrivalPassed` (read from the database's clock and the
  Property's timezone), `ReservationRow.expectedArrival`,
  `ChangePreview.expectedArrival` and `BookingChange.expectedArrival` (omitted
  leaves it, null clears it). `amendBooking()` changes it through
  `app.change_expected_arrival()`, which leaves a revision of kind
  `arrival_time_changed` and the audit action `reservation.arrival_time_changed`;
  a save that changes the nights too runs both in one transaction.
  `ExpectedArrivalError` names a malformed time (FD-S6-*).
- `bookingDay()`: the Property's business date for the booking form, null
  where the viewer cannot book (RG-S1-10).
- `CheckInTooEarlyError`, a `CheckInError` carrying the booking's start date,
  for a check-in pressed before its first business date by somebody who could
  check it in on that day (CI-S1-07).
- `previewMove()` and `moveGuest()`: an in-house Guest moves to another Unit
  from tonight through `app.move_stay()`, keeping the Stay, its Folio and its
  price; the room must be ready (`UnitNotReadyError`). Publishes `stay.moved`
  (ids only), which the worker turns into the room left being marked dirty,
  and records the audit action of the same name. The room calendar draws a
  moved Stay once per room it was in.
- `previewDeparture()` and `changeDeparture()`: an in-house Guest's planned
  departure is extended, shortened, or given an end or has it taken away (a
  Resident's only), through `app.change_departure()`, with the booking's end
  moved with it. Extra nights are charged at the booking's own price as each
  closes; a booking holding a night the extension would add refuses it
  (`UnitHasOccupantError`). Publishes `stay.departure_changed` (ids only) and
  records the audit action of the same name. `mayAmend` on departures and on
  the room calendar says who may.
- `previewChange()` and `amendBooking()`: changing a booking that has not
  arrived — its nights, its Unit, or both — through `app.amend_reservation()`
  ([ADR 0039](../../../docs/adr/0039-a-booking-is-amended-through-commands-that-check-their-caller.md)).
  The preview says which Units are free for the nights asked and what a night
  would cost; saving compares the price with the quote (`PriceChangedError`)
  and a stale version is `BookingChangedError`. Only another kind of Unit
  changes the price. `mayAmend` on the booking list and arrivals says who may.
- `CheckInDayClosedError`: `reverseCheckIn()` refuses to withdraw a check-in
  whose business day has been closed
  ([ADR 0034](../../../docs/adr/0034-a-business-day-closes-after-its-cutoff.md)),
  told apart from the charges refusal. `checkIn()` and `checkOut()` answer the
  same database refusal, `RZ001`, with `CheckInError` and `CheckOutError`: it
  is met only by one that began before the cutoff and commits after the day
  closed, and pressing again succeeds on the new day.
- `listRoomCalendar()`: the room calendar's read (RANZ-25). Units against a
  window of days, bookings and Stays as bars, the named gap marked as an
  overlap rather than hidden, and nightly free counts. Read-only; no table and
  no policy of its own.
- `createReservation()`: the first thing in the product that creates one. A
  Guest and a Reservation in one transaction, with the audit record and the
  outbox event inside it. Created `confirmed`, because a front desk taking a
  booking is allocating the Unit.
- `reservations_no_double_booking`, an exclusion constraint making two confirmed
  Reservations overlapping on one Accommodation Unit unrepresentable. Left out
  by [ADR 0012](../../../docs/adr/0012-a-write-is-bounded-by-a-policy-not-a-check.md)
  while nothing created a Reservation; decided now by
  [ADR 0024](../../../docs/adr/0024-a-guest-belongs-to-an-organization-and-a-reservation-holds-its-nights.md).
- `listReservations()` and `listBookableUnits()`: the booking screen's two
  reads.
- `UnitHasOccupantError` and `UnitNotInServiceError`. `checkIn()` and
  `createReservation()` now say when a Unit has somebody in it, or is blocked,
  rather than refusing generically
  ([ADR 0033](../../../docs/adr/0033-an-in-house-stay-holds-its-unit-until-it-is-checked-out.md)).

### Changed

- `createReservation()` refuses a Guest booking with no departure
  (`ReservationPeriodError`); only a Resident's may be open-ended (RG-S1-11).
  The database refuses it too, and refuses a booking on a closed business day.
- `checkIn()` asks about a room that is not ready only after the Stay is
  accepted, so an occupied or out-of-service room is refused first (CI-S1-19).
- `checkOut()` takes a `CheckOutConfirmation`: the Folio's line count the desk
  reviewed, an early-departure acknowledgement, and a reason when a balance is
  left open. It ends the Reservation with the Stay (`checked_out`) and closes a
  settled Folio in the same transaction. New refusals: `FolioChangedError`,
  `EarlyDepartureError`, `BalanceReasonError`
  ([ADR 0030](../../../docs/adr/0030-a-check-out-confirms-the-bill-it-reviewed.md)).
- `listDepartures()` takes a view — `due` or `in_house` — so an early leaver and
  an open-ended Resident can be checked out, and carries the reference, the
  room a bed is in, the Folio's line count and whether the viewer may check out.
  Balances are read as text, so a large one no longer overflows.

- A Reservation names a `Guest` rather than carrying a `guest_name` string. The
  table is owned by [`@ranza/guests`](../guests/README.md); this module writes
  through `identifyGuestWithin()`.
- `reservations_period_check` requires a night: `ends_on > starts_on` rather
  than `>=`. A zero-night booking produced an empty daterange, which overlaps
  nothing, so it held no Unit while looking exactly like one that did.
- `UnitUnavailableError` is no longer a subclass of `CheckInError`. It is now
  the answer to two questions — a check-in and a booking — because availability
  is one question about a Unit and a period.

### Fixed

- Check-in refuses a Reservation whose last night is already behind it —
  `ends_on > today`, not `>=`. Somebody arriving on the day their booking ends
  has no night left, so the Stay was `[today, today)`: an empty daterange, which
  overlaps nothing, so `stays_no_double_booking` had no opinion and the Unit took
  a second `in_house` Stay the same night. The same bug the date rule exists to
  close, arriving through the one date nobody tested.
  `stays_in_house_has_a_night` refuses the row for every role.
- `listArrivals` shows today's Reservations, plus a late arrival for as long as
  check-in would still take them. Only today's left every late arrival invisible
  on the one screen that exists to handle them; every Reservation whose start
  date had passed — the first attempt at that — made the list grow by a day's
  check-ins every day and never shrink, with expired bookings sitting on it
  offering a button `checkIn` refuses.
- `canCheckIn` is the predicate `checkIn` applies, dates included, rather than
  `status = 'confirmed'`. The two had drifted, and the row that showed it was a
  booking arriving and leaving on the same day: listed, offered, and refused.
- The departure date published on `stay.checked_out` is formatted by the
  database rather than by `toISOString()`. The value was correct — the adapter
  returns UTC midnight — but it depended on a third-party parsing choice, and an
  upgrade that returned local midnight instead would have shifted it by a day
  for every host east of UTC with nothing failing.

### Added

- `Arrival.stayId`: the Stay a Reservation's check-in produced while it is still
  in house, and null otherwise. `reverseCheckIn` takes a Stay, so without this
  an arrivals row knew the thing that happened and not the thing to undo.
  Presentation, on the same footing as `canCheckIn`: it says whether there is a
  check-in to offer taking back, never whether it may be taken back.

- `REVERSAL_REASON`, the bounds `reverseCheckIn` accepts a reason between. The
  audit column's own, published because a screen has to stop somebody typing
  past them and has to say which way a reason missed — restating 3 and 2000 in
  an application is how a form and the rule it describes drift apart.

- `reverseCheckIn(userId, stayId, reason)`: withdrawing a check-in that should
  not have happened. The Stay becomes `cancelled` — never deleted, never edited
  back to `reserved` — and the Reservation returns to `confirmed`, in one
  transaction with the audit record and a `stay.check_in_reversed` event
  ([ADR 0022](../../../docs/adr/0022-a-mistaken-check-in-is-reversed-not-deleted.md)).
  Refused once anything has been posted to the Stay's Folio, which arrives as
  `StayHasChargesError` because it is the one refusal a front desk can act on.
  `checked_in` is no longer terminal.

- Check-in and check-out publish `stay.checked_in` and `stay.checked_out`
  through `publishWithin`, in the transaction that produced the fact
  ([ADR 0017](../../../docs/adr/0017-cross-module-facts-travel-through-a-transactional-outbox.md)).
  Published after the commit instead, a crash in between would lose the fact
  with nothing recording that anything was owed; published before it, a rollback
  would announce something that did not happen. The payloads carry ids and
  dates, never a name: the queue is the one table a single process reads across
  every Organization.

### Changed

- `listArrivals` keeps a Reservation whose Stay began today, whatever the
  Reservation planned. A late arrival — somebody due yesterday — left the list
  the moment they were checked in, because every clause that kept them on it
  required them not to be `checked_in`. That took the only way to withdraw the
  check-in with it: a mistake made at 09:00 and noticed at 09:01 had nowhere to
  be corrected, on the one screen that exists to correct it.

- `checkIn` refuses a Reservation whose first night has not arrived, and one
  whose last night has passed. Without the first, a booking three weeks out
  became an `in_house` Stay with future dates and a second Guest could take the
  same Unit tonight, because `stays_no_double_booking` sees two ranges that do
  not overlap. `stays_insert_front_desk` refuses the same row independently
  (`20260916001300_check_in_on_the_day`); the predicate here is what makes the
  refusal an empty result rather than a constraint violation to decode.
- The Stay now starts on the day the Guest actually arrived, not the day they
  were booked for. Somebody two days late began their Stay today, and recording
  the planned date held the Unit over two nights nobody slept in.
- Check-in opens the Stay's Folio through `openFolioWithin` (blueprint 6.1
  step 5), in the same transaction as everything else it does. `CheckedIn`
  gained `folioId`, which is null where the Property does not do billing —
  `front_desk` and `finance` are separate Entitlements, and a check-in must not
  depend on the second.
- `checkOut` no longer turns every failure into `CheckOutError`. A bare `catch`
  also swallowed constraint violations and lost connections, reporting both to
  the front desk as "you cannot" and to the logs as nothing at all; only
  `StayWriteError` is translated now.

### Added

- The `reservations` table: a planned allocation of an Accommodation Unit for a
  period, with the same composite foreign keys as every other Property-scoped
  row, and the lifecycle `requested → confirmed → cancelled | no_show |
checked_in`.
- The product's first write policies. `INSERT` and `UPDATE` on `reservations`
  and `INSERT` on `stays` are bounded by a `WITH CHECK` carrying all four of
  blueprint 3.5's gates, because a write has no surrounding query to carry them
  ([ADR 0012](../../../docs/adr/0012-a-write-is-bounded-by-a-policy-not-a-check.md)).
- `stays_no_double_booking`, an exclusion constraint over `btree_gist` and a
  half-open `daterange`. Two current Stays on one Accommodation Unit over
  overlapping nights are now unrepresentable rather than checked.
- `stays.reservation_id`, unique, so a Reservation produces at most one Stay.
- `listArrivals()`, `checkIn()` and `FRONT_DESK_CAPABILITY`.

No availability search, no group reservations, no quotations, deposits,
extensions, room moves or check-out. `no_show` is a status value nothing sets
yet.

- `checkOut()` and `listDepartures()`. Check-out ends the Stay, records the
  departure date and writes one audit record, in a single transaction; the Unit
  is free the moment it commits. Departures include Stays already past their
  planned end, flagged `overdue`.
- `ranza_app` may `UPDATE` a Stay's `status`, `ends_on` and `updated_at` and
  nothing else, by a column-level grant — so a check-out cannot become a room
  move, which a row-level policy cannot express
  ([ADR 0012](../../../docs/adr/0012-a-write-is-bounded-by-a-policy-not-a-check.md)).
