# 0071. A Guest is edited, noted, held, merged and erased by commands that ask the five gates, and a booking carries its party, can be a quote, and can belong to a group

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0024](0024-a-guest-belongs-to-an-organization-and-a-reservation-holds-its-nights.md)
and [ADR 0039](0039-a-booking-is-amended-through-commands-that-check-their-caller.md).
The rows are in
[`guests-360`](../features/guests-360/edge-cases.csv) under `GU-S1-*`, all
`proposed`.

## Context

Until now nothing edited a Guest. `ranza_app` held `update (gender, updated_at)`
and a booking could only recognise an exact email. The directory, the profile,
duplicate review (blueprint 18.7), KVKK retention and anonymization, and the
booking form's party, source and notes were all unbuilt, and so were quotes and
group bookings, which `RG-DEF-04` deferred on purpose. They share one shape —
a person's record is changed, and the change must say who, why and what, without
the log becoming a second copy of the person — so one decision covers them.

## Decision

**Every change to a Guest is a command, not a statement.** `app.update_guest`,
`app.set_guest_legal_hold`, `app.set_guest_consent`, `app.anonymize_guest` and
`app.merge_guests` are security-definer functions with an empty `search_path`.
Each asks the five gates of blueprint 3.5 (Organization active, Property
reached, capability on, permission held) before it touches a row, writes its
audit record in the same transaction, and refuses with a code a form can name:
`RZG01` reason out of bounds, `RZG02` the Guest is retired, `RZG03` the email
is another Guest's, `RZG04` a legal hold, `RZG05` a booking, stay or open Folio
outstanding, `RZG06` not two Guests of one Organization, `RZG07` a conflict a
person must resolve. A reason of three to five hundred characters is part of
the call.

**A policy bounds rows; a grant bounds columns.** `ranza_app` loses its
table-level `SELECT` on `guests` and keeps a column list, and holds no `UPDATE`
on any column but `gender` and `updated_at`. A consequence found the hard way:
without table-level `SELECT`, `on conflict … do update … returning xmax` and
`returning *` are refused, so `identifyGuestWithin` inserts first and reads the
existing Guest in a second statement. The legal-hold reason is not in the
column list; it is read through `app.guest_privacy_status`, which asks for
`guests.privacy_manage`, while the fact that a hold exists is readable by anyone
who may book, because a booking must be able to say so.

**The audit record names fields, never values.** `guest.updated` carries
`changed: ["phone", …]` and the reason. An address in the log could not be
erased with its owner, and anonymization would otherwise have to rewrite an
append-only table. `guest.anonymized` and `guest.merged` carry counts. A save
that changes nothing writes nothing.

**Notes are append-only and read by visibility.** `guest_notes` has three
visibilities: `front_desk` (read by `front_desk.book`), `management`
(`guests.read_management_notes`) and `finance`. The finance note is read with
`finance.view_ledger`, not `finance.manage_folio`: the brief named the latter,
but that is the permission to _change_ a Folio, held by roles that should not
read a note about a bill they may not touch, and it is what the shipped Finance
role does not hold. A note is written only for a visibility its writer can read,
so nobody saves into a place they cannot see. The listing keeps a note whose
author the reader cannot see (`left join users`) and shows a blank label.

**Merging is manual, previewed, and refuses what it cannot do whole.** The
suggestions compare names and the last ten digits of a telephone number, so a
country code or a leading zero does not hide a pair; they are offered only to
`guests.merge` (Owner, Manager). `app.preview_guest_merge` and `app.merge_guests`
refuse the same pairs, so a preview that shows is a merge that can run: not
the same Organization, the same Guest, an anonymized or already merged Guest,
two different genders (a person says which is right), and a duplicate that has a
Guest Portal login (the Guest with the login is the survivor). The merge moves
bookings, folios, particulars, requests and notes to the survivor, which keeps
its own address and preferences and takes what it lacked; the duplicate stays,
marked `merged_into_guest_id`, with no address. A booking the survivor's gender
would strand in a single-gender room is refused by the room's own trigger and
the whole command rolls back.

**Anonymization erases what identifies and keeps what must stay.** The name
becomes `Anonymized Guest #<first eight of the id>`; the address, telephone,
preferences, accessibility notes, particulars, identity document, staff notes
and what was written on bookings are erased. The row, its bookings and its
folios stay, joined to the same id, because financial and operational history is
never deleted. A legal hold, a booking to come, a stay in house or an open Folio
each stop it. It is a person's act, with a reason.

**A quote is a booking that does not hold a room.** A tentative booking is
written `requested` with `hold_expires_at`, and `reservations_no_double_booking`
(confirmed only) is untouched: two quotes over one room are allowed, and
confirming the first leaves the second refused because the room has been taken
since — `app.confirm_tentative_reservation` re-checks availability. A lapsed
quote cannot be confirmed, `app.release_expired_holds` cancels the lapsed ones
and no live one, and a quote cannot be checked in before it is confirmed.

**A group is a code and the bookings that name it.** `booking_groups` carries a
code the database gives it to read out; each room is a booking joined to it, all
or none, and a booking cannot name another Organization's group.

**Bookings carry their party, source and note.** Adults, children, one of six
sources and a note up to a stated length, checked by the table.

## Not decided here

Deferred, and written as `deferred` rows so the omission is a position:
unmerging (a merge moves history, so reversing it is a design of its own);
a retention schedule that anonymizes on a timer, which needs the
Organization's own period; and the reach of anonymization beyond the Guest row
— an accepted portal login remains until its owner is removed, and free text
on a service request is not scrubbed. The screen's warning names both.

## Consequences

- `guests` is no longer readable by table; any new column is unreadable until it
  is added to the grant, which is the default wanted.
- A migration that adds an audit action needs the label in
  `features/audit-log/actions.ts`; `audit-writers.test.ts` now also reads
  `insert into audit.records` in migrations, so a database-written action
  cannot be unlabelled.
- The migrations are `20260916017500` to `20260916017700`.
