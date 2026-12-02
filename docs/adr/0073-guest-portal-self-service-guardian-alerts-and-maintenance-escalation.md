# 0073. The Portal does what a Resident may do for themselves, a guardian is written to by the worker, and a fault reaches maintenance from where it is found

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0009](0009-a-resident-reaches-their-own-stay-not-an-organization.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0035](0035-all-inner-pages-have-a-back-button-with-proper-routing.md),
[ADR 0057](0057-a-propertys-operating-model-sets-its-defaults-and-its-words-never-its-rules.md),
[ADR 0064](0064-leave-and-the-roll-call-are-records-added-to-and-never-changed.md)
and [ADR 0069](0069-platform-notifications-and-account-recovery.md).
The rows are [`docs/features/portal-self-service/edge-cases.csv`](../features/portal-self-service/edge-cases.csv)
(`PS-S1` to `PS-S6`) and `MT-S6` in
[`docs/features/maintenance/edge-cases.csv`](../features/maintenance/edge-cases.csv).
Every one is `proposed`: this ADR and those rows are the owner's to approve, on
the pull request.

## Context

Three things were asked of the Portal and the desk together (RANZ-97, RANZ-112,
MT-DEF-12). A Resident should be able to read what the Property tells everyone,
answer a notice, ask for a service, report a fault, ask for nights away and read
their statement, on a phone. A guardian should be written to when a payment is
late, when leave is decided and when the Resident was not in. A fault found by
the desk or by housekeeping should become a work order without being typed
again, and the service plan should raise its own.

The constraint that shapes all three is ADR 0009: `ranza_app` is the role a
Staff Member and a Resident both run as, so nothing granted to it for the
Resident is a grant withheld from nobody. A Resident's own writes cannot be a
widening of a Staff policy.

## Decision

**A Resident acts through functions, never through tables.** Every Resident
read and write is a `security definer` function with an empty search path that
asks, in its own body, who is calling and whether the Stay is theirs
(`app.resident_own_stay()`, granted to nobody), then asks the Resident form of
the capability gate for its module. The function returns columns chosen one by
one. No table grant is added for a Resident; the tables a Resident touches
(`property_announcements`, `announcement_acknowledgments`,
`attendance_leave_requests`, `property_portal_info`) are readable to Staff by
policy and to a Resident not at all. SQLSTATE class `RZR` (01 to 05) says why a
request was refused, and the module words it; the database never words it.

**What the Property tells everyone is data, not copy.** One row per Property
(`property_portal_info`: Wi-Fi, phones, check-in instructions, house rules),
edited with `configuration.manage`. A notice
(`property_announcements`) is never rewritten and never deleted: a wrong one is
ended, and its correction is a new notice, because Residents may already have
answered the first. An urgent notice must be answered (a check constraint).
An answer is one row per Stay and notice, append-only, and a second tap returns
the first moment and writes nothing.

**Nights away are asked for, then decided.** A request is a table of its own
(`attendance_leave_requests`) because asking and granting are different facts
made by different people (ADR 0064 keeps the granted leave immutable). A request
moves once, from waiting to approved, declined or withdrawn. It has no update
grant, so `app.decide_leave_request()` is the only way to decide it, and it
asks the five gates again in its own body and writes the leave and its reason in
the same transaction: an approval cannot exist without the leave it promises.
The reason is read with `leave.grant` alone, as a leave's is (KVKK).

**Limits that protect the desk.** A Resident may have ten service requests and
ten faults open and five leave requests waiting. The eleventh is refused as
`too_many_open`, so one Resident cannot bury the desk.

**A statement is what the system knows.** The Portal statement
(`app.resident_folio_statement`) returns the kind, amount, date, running balance
and the instalment a line was for. It never returns the description a person
typed at the desk, which can be about somebody else ("waived the late fee for
her mother").

**A guardian is written to by the worker, and the queue is the record.** Three
causes: an instalment the payment-plan standing calls overdue, a leave decided
either way, and a night marked absent with no leave and no later answer. The
worker reads them through `app.guardian_alerts_pending()`, inside its
Organization's context, and queues each through
`notifications.enqueue_for_worker()`, one transaction per alert with both
channels together. Idempotency is the message key, `guardian_<cause>_v1:<subject>:<channel>`:
a cause is written to once per channel however often the pass runs, and keyed
per Stay and night for an absence. There is no events table; the queue is the
record, and a message that was queued is a message that exists.

- _Reach._ `ranza_worker` holds no table grant. It reads a guardian's contact
  only through those two functions, and the candidate list is granted to nobody.
- _Switch._ `guest_particulars.guardian_alerts` defaults to on, and a guardian
  with no email and no number is not an error. Turning alerts back on writes
  about a night that was missed meanwhile (the window is three days), not about
  older ones.
- _First pass._ An overdue instalment is written about for thirty days after it
  falls due and not after (20260916018900). Without a bound, the first pass
  after this ships writes to every guardian once per historic overdue
  instalment, about payments a family may have settled at the desk months ago.
  Older than a month is the desk's to chase.
- _Absence timing._ An absence is queued on the worker's next pass (five
  minutes) after the mark, so a mark corrected within that pass is not written
  about, and one corrected after is. This is deliberately not a curfew plus a
  grace period: the roll call is the warden's act at a time the desk set, and the
  alert should follow the record, not second-guess it.
- _Words._ Templates in Turkish, English and Arabic. A leave message names the
  nights and never the reason; an absence names the night. A guardian's
  message carries nothing the Resident or the desk wrote.
- _Logs._ A pass reports counts, and a failure names the Organization and the
  error, never a guardian, an address, a number or a Resident.

**A fault reaches maintenance from where it is found.** Work orders gain a
source (`manual`, `portal`, `guest_service`, `housekeeping`, `preventive`), the
service request they were raised from, and the date a planned service was due.
`source_type`, `stay_id` and the link are in no request role's insert grant: only
the functions that raise a work order can say where it came from.

- _From a service request._ `app.escalate_service_request_to_maintenance()`
  asks the gates of both screens (guest experience and `guest_services.manage_requests`,
  and maintenance and `maintenance.report`), raises one work order, and refuses
  a closed request or one already raised. A request with no room is raised once
  the desk names one. A cancelled first work order does not stop it being raised
  again. The service request is left unchanged, and the link is on the work
  order, because a request is the Resident's record and a work order is the
  technicians'.
- _From a room._ The housekeeping "room issue" has no table. It is a work order
  with source `housekeeping`, raised by `app.report_room_issue_to_maintenance()`.
- _Vendors._ `maintenance_vendors` belong to a Property and are read and written
  with `maintenance.manage`; they are retired and never deleted. A work order's
  vendor name follows the vendor picked; typing a name instead lets go of the
  pick, so free text keeps working.
- _Parts._ `maintenance_parts_used` is append-only, with no price: what a repair
  cost is recorded once, on the work order's `cost_minor`, and a part has one
  fewer place to disagree with it. A part is not recorded on a cancelled order.
- _The plan raises its own._ `app.worker_generate_preventive_maintenance()` raises
  one work order per item and due date for the Organization the worker is scoped
  to, and a unique key on the item and its due date is what makes that safe
  across replicas, not the timer. A plan's work order has no reporter, and that
  is the only work order that may (`reported_by` is null only for source
  `preventive`). A service done moves the next one half a year on and is not
  raised early; a cancelled plan order is not raised again for the same date.

**Hiding is courtesy.** `OwnStay.offers` says which Portal pages a Property
offers, so a Resident is not shown a page that would refuse them. The functions
refuse all the same.

## Alternatives considered

- _Widen the Staff policies for the Resident._ Rejected: `ranza_app` is both, so
  it widens them for Staff too, and ADR 0009 forbids it.
- _Update grants on a request, decided in the application._ Rejected: an
  approval could then be written without its leave, and a Resident told
  "approved" would be called absent that night.
- _A separate events table for guardian alerts._ Rejected: the queue already is
  the record and is unique on its key; a second table would drift from it.
- _Alert on the absence at the curfew, plus a grace period._ Not built; see the
  timing note above. It is a reasonable amendment if wardens correct marks
  often.
- _Reuse the 11-argument `record_guest_particulars` for the guardian's email._
  Rejected: recreating it changes a signature other callers depend on.
  `app.record_guardian_contact()` takes the same gates and is called beside it in
  one transaction.

## Consequences

- The definer inventory in `tests/database/insert_grants.test.sql` is 137, fifty
  of them writers. Each new one is pinned by name, with the reason above.
- The Portal can express no staff question: it composes `@ranza/stays` and
  nothing else (blueprint 4.3).
- A guardian's opt-out must be reachable after the booking. It is reachable from
  the reservation's guest particulars (see the screens in the feature folder).
- Rows `MT-DEF-02`, `MT-DEF-05`, `MT-DEF-06` and `MT-DEF-12` close once this is
  merged and approved. They are not marked here: only the owner approves.

## Not decided here

- Whether a guardian may choose SMS only or email only. Both are sent where both
  exist.
- Spare-part stock, supplier prices and purchase orders (Procurement and
  Inventory, blueprint 5.x). Vendors and parts here are a record, not a stock.
- Push notifications to the Resident. Notices are read in the Portal.
