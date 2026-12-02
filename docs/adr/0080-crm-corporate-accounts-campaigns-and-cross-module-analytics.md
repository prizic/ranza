# 0080. Customers: accounts, an append-only consent log, and a campaign that cannot write to a Guest who did not agree

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0015](0015-money-is-an-integer-a-balance-is-a-sum-and-a-correction-is-a-line.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0071](0071-guest-360-profile-editing-manual-merge-kvkk-and-group-bookings.md)
and [ADR 0074](0074-platform-files-object-storage-and-cross-department-tasks.md).
The rows are [`docs/features/crm/edge-cases.csv`](../features/crm/edge-cases.csv)
(`CR`), all `proposed`: nothing here is approved until the owner says so on the
pull request. The runs that show the tests can fail are in
[`docs/features/crm/sabotage.md`](../features/crm/sabotage.md).

## Context

Ranza knew a Guest as a person who stays. It did not know the company that pays
for ten of them, the agency that sends them, or whether a Guest ever agreed to
be written to. The Guest profile carried one flag, `marketing_consent`, with a
date. A flag is not evidence: it says nothing of when, how, or on which channel,
and a flag that is switched back leaves nothing behind. Under KVKK the
Organization has to be able to show what a person said and when, and it must
never write to someone who did not agree. There was also nowhere to keep what a
Guest said about a stay, or what staff said back.

## Decision

### 1. Nine tables, and the application writes none of them

Accounts (corporate, travel agency, university, partner) with an agreed
discount in basis points and a credit limit in minor units; the Guests and the
group bookings linked to an account; the consent log; segments; campaigns and
the ledger of who each campaign reached; interactions; Guest feedback. Row-level
security is enabled and forced on all nine. The application role holds `SELECT`
and nothing that writes; every change is a security-definer function that asks
the five gates of blueprint 3.5 itself (permission, reach, entitlement, the
`crm` capability, the Organization), and writes its own audit record and outbox
event in the same transaction (ADR 0012). The permissions are `crm.view`,
`crm.manage` and, separately, `crm.send_campaigns`: drafting does not carry the
power to write to Guests. Owner and Manager hold all three; the front desk
holds none (CR-S1-05 asks whether it should hold `crm.view`).

An absent record and one the caller cannot reach give the same answer
(`42501`), so a name cannot be probed.

### 2. Consent is a log, and the log decides

`guest_marketing_consents` appends a row for every grant and every withdrawal,
per Guest and channel (email, sms), with its source and its time. The latest row
decides, by time, never by id. A trigger refuses an update, a delete and a
truncate, from any role including the table's owner (CR-S3-07). On email, the
profile flag must also be set, and `app.record_guest_marketing_consent` keeps
the two in step; SMS is the log alone. Erasure under KVKK appends a withdrawal on
every channel that was granted. Consent is not carried across a merge
(CR-DEF-03) and the old flags are not backfilled (CR-DEF-04): a flag set before
the log existed was never evidence of when, how or to what.

The Guest 360 consent switch still sets the profile flag. It does not write the
log, so on its own it does not make a Guest writable-to. The screen says so and
links to the log (CR-S9-01, CR-DEF-08). Making the switch write the log is a
decision for the owner.

### 3. A campaign writes only to a Guest who agreed, and one function decides it

`app.send_crm_campaign` runs in one transaction in the Organization's own language
(`default_locale`). For each Guest the segment reaches, `app.crm_decide`
decides once, in this order: erased is `skipped_anonymized`; not agreed is
`skipped_no_consent`; nowhere to write is `failed`; otherwise `dispatched`. The
decision is a row in the ledger whether or not a message follows, and a message
is queued only for `dispatched`, under an idempotency key `crm_campaign:<c>:<g>`
so a retry cannot write twice. The ledger holds no address and no word; the
audit record and the event carry counts. A campaign is sent once and is never
removed. The audience preview uses the same function, so what a person is shown
before sending is what sending does (CR-S5-02).

A segment is a short fixed list of criteria (guest type, minimum stays, account
type, email consent, SMS consent, a recent stay), validated by the database on
create and on edit alike. A criterion the evaluator does not know cannot be
stored.

### 4. What the sabotage found

Removing `crm_decide`'s erased clause turns seven assertions red, but never the
one that counts queued messages (sabotage A). The clause is therefore not what
keeps a message from an erased Guest: an erased row cannot hold an address or
the flag (`guests_anonymized_hold_nothing`) and erasure has appended a
withdrawal. What the clause alone guards is the ledger's reason, erased and not
unconsenting. It stays, because a future change to either of the other two
guarantees would otherwise widen the send without a failing test (CR-DEF-01).

### 5. Production is read, not stored

An account's production is its Guests' stays and its group bookings' stays, each
counted once, per currency. The billed amount is read only for a role that may
read Folios (CR-S8-02); for any other the screen says it is not shown to that
role and the stays still are.

### 6. Analytics reads other departments, and a figure that is not the viewer's is absent

The Analytics screen sets beside a period what the other departments recorded in
the same days: revenue by the category of the charge, rooms out of order, rooms
ready, Guest feedback, arrivals by source and, on a month, the Organization's
headcount and approved payroll. Each is a reading that is either a value or the
reason it is not one, `denied` or `failed`, and the screen says which. It never
draws a zero for a figure the viewer may not read, because a zero is a
measurement.

- **One attribution.** Revenue by category comes from the same query as the
  headline's revenue (`readMoneyDetail`), so the categories add up to it by
  construction, a reversal is counted in the category of the charge it reverses
  as it is counted on the night of the charge, and a room night is a room
  whatever its category field says. A runtime check logs
  `analytics.cross_module.categories_do_not_add_up` if they ever disagree.
- **Out-of-order nights sit beside the available nights and are never taken from
  them.** The available nights are the Property's own count, which today's
  figure already treats a room out tonight as excluded from; subtracting again
  would count the same room twice.
- **Each gate is asked before the read.** Money needs `finance.manage_folio`;
  feedback needs `crm.view` at the Property; the arrival mix needs `crm.view`
  across the whole Organization, because an account is the Organization's; the
  people block needs `hr.view` across the whole Organization (the HR module
  refuses anything else) and only an approved payroll is a figure. A trailing
  window has no people figure because payroll is monthly.
- **Year over year follows the month's rule.** A month that is not over is
  compared with the same elapsed days of the month a year before, never with all
  of it, and a month with nothing a year before says so instead of showing a
  change of zero.
- **The CSV is the screen.** One route builds it from the same reports under the
  same gates, so it holds no figure the screen would not show; a masked figure is
  an empty cell marked `not_available`. A text cell that a spreadsheet would read
  as a formula is prefixed with an apostrophe, a number is not.
- **Housekeeping readiness is the board as it stands now.** No snapshot of past
  readiness is kept, and the block says so (CR-DEF-09).

Running the module against a real database found what the pgTAP suite could not:
four commands return `void`, and `$queryRaw` fails reading an empty result after
the work is done, which rolls the work back, so cancelling a campaign, answering
feedback and editing a campaign or a segment could never persist. They are run
with `$executeRaw` and `tests/integration/crm.test.ts` holds each (CR-S10-18).

## Consequences

- A campaign cannot be sent to someone who did not agree, by any setting, role
  or edit to a segment. Two of its three guarantees are in the database and the
  third is a clause kept on purpose.
- SMS needs a transport the worker configures. Without one the message fails
  as `no_transport` and is recorded (CR-DEF-07). A segment cannot filter by a
  Guest's language because the profile holds none (CR-DEF-02), so a campaign is
  sent in one language (CR-DEF-06).
- The Turkish and Arabic copy has not been read by a native speaker (CR-DEF-05).
- An Organization with Properties it does not reach in full sees its accounts
  as "not available", never as none.
- The people block is the Organization's and is shown at every Property of it;
  readiness has no history; payroll is monthly (CR-DEF-09, CR-DEF-10).
