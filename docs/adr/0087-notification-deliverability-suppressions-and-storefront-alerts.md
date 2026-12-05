# 0087. A bounce is learned from the provider, a ceiling is the Organization's, a stale price is refused where it is written, and the people who must be told are told

Date: 2026-12-05

Status: Accepted — approved by Albaraa Zain on 2026-12-05 (local approver override)

Builds on [ADR 0006](0006-modules-take-dependencies-by-injection.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0016](0016-a-long-running-process-is-a-worker-not-a-second-backend.md),
[ADR 0017](0017-cross-module-facts-travel-through-a-transactional-outbox.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0069](0069-platform-notifications-and-account-recovery.md) and
[ADR 0082](0082-public-storefront-and-direct-booking-engine.md). The rows are in
[`notifications`](../features/notifications/edge-cases.csv) (`NT-DEF-01`, `-02`,
`-06`, `-07`, `-08`, `-13`), [`storefront`](../features/storefront/edge-cases.csv)
(`SF-DEF-02`, `-05`, `-06`) and [`inventory`](../features/inventory/edge-cases.csv)
(`INV-DEF-03`). The breaks that prove the tests can fail are in
[`sabotage.md`](../features/notifications/sabotage.md).

## Context

The queue of ADR 0069 sends what it is given and the storefront of ADR 0082
takes bookings, and between them they left nine things true that nobody should
have to discover in production. A guest who booked on the public page was never
written to. A Resident was never told their own instalment was overdue, though
their guardian was. A manager was never told a shelf was empty. An address that
bounced was written to again and again, which is what makes a mail provider stop
trusting the sending domain for every other message. One Organization in a loop
could spend the shared quota of all of them. A message that gave up was found in
a worker log. The link in an invitation sat in the table for ever. And two
storefront defects: a price that changed between the quote and the click was
checked and written by two statements, and the address a rate limit counts was
whichever the caller wrote at the left of a header.

## Decisions

**1. A storefront booking is written to by a worker subscriber that reads rows,
not the event.** `reservation.direct_booked` already existed. The subscriber
`notifications.writeToGuestOnDirectBooking` takes only the reservation id from
the payload, because any member may publish any event for their Organization,
and reads the rest through `app.direct_booking_notification_details()`: the
worker's, naming its Organization first, answering only a `direct_web`
reservation that has a storefront key, is confirmed or requested, is priced, and
whose guest has an address. An instant booking is told as a confirmation. A
request-only one is told as "we received your request", and says in the body that
the room is not held until the Property confirms: the two are different promises
and one must never read as the other. The language is the page the guest booked
from (`storefront_bookings.locale`, null before it was kept, then the
Organization's), and the total is in the booking's own currency. One email per
booking: the key is `direct_booking:<reservation>`. A desk booking is not
written to; its guest is in front of the staff.

**2. A Resident is told their own instalment is overdue, once.** A worker pass
every five minutes asks `app.resident_overdue_alerts_pending()` for the
Organization its transaction is scoped to. An instalment between one and thirty
days late, at a Property that keeps billing, with an address on the Resident's
Guest record and no message already queued for it, is due. Older than thirty days
is the desk's to chase, and a reminder every morning is a decision for a later
change. The key is `overdue_instalment:<instalment>:<channel>`, so the sms is a
message of its own beside the email and the same instalment is never decided
twice. The guardian's alert is unchanged.

**3. The people who reorder are told when stock is low.** The worker consumes
`inventory.low_stock_reached`, which is published only on the movement that
crosses the level, so a shelf that stays low is one message. The recipients are
read by `app.inventory_low_stock_alert_targets()` from the ledger row the
movement names: active Staff holding `inventory.manage`, with reach to the
Property, an address, and the inventory capability on there. The item, place and
quantities come from the ledger and not the payload. One message per movement and
person: `low_stock:<movement>:<user>`.

**4. A bounce is learned from the provider, and we do not write to that address
again.** `POST /api/webhooks/notifications/resend` verifies Resend's signature
(the Svix scheme: signed content `<id>.<timestamp>.<body>`, HMAC-SHA256 with the
base64 key after `whsec_`, several `v1,` entries while a secret rotates, five
minutes of tolerance in either direction) before it believes anything. A
permanent bounce or a spam complaint records a suppression through
`notifications.record_suppression()`, which is the worker's alone and resolves
the Organization and the address from the provider's message id in **our own
row**, never from the body: an event naming a message we did not send suppresses
nothing, and one Organization's suppression is not another's. `suppressions` is
append-only and keyed on the provider's event id. `claim_message()` refuses a
suppressed address, marks the message `suppressed` with the reason, and spends no
attempt, because nothing was attempted. A temporary bounce is the provider
retrying and says nothing of the address, and the delivery milestones are
acknowledged and ignored. With no `RESEND_WEBHOOK_SECRET` the endpoint answers 503
to every delivery, so the provider retries once the secret is set and nothing is
ever believed unsigned.

**5. An Organization has a ceiling, and it is its own.** Without an override, 1,000
messages in an hour and 5,000 in a day (`notifications.org_rate_limits` overrides
per Organization). `due_messages()` offers nothing for a capped Organization and
offers it again when the window passes, without anybody asking, and without its
backlog pushing another Organization out of the batch. A per-recipient budget is
not built.

**6. A dead letter is seen and put back by the person who manages integrations.**
The Integrations screen lists the messages the queue gave up on, with no body: the
recipient, the kind of message, the attempts and the last problem. `retry_dead_letter()`
is the one function of the module a request may call. It needs
`integrations.manage` in that Organization, raises `max_attempts` by three up to
twenty and never resets the attempts already spent (the attempt history is unique
on the attempt number, so a reset would collide with it), writes an audit entry
under the person who pressed it, and refuses in one word what cannot be put back:
a message not waiting, a suppressed address, a body that was blanked, one that has
spent every attempt there is.

**7. A link that works as a credential does not outlive its use.** Thirty days
after it was queued, the body of a finished invitation or reset is blanked by
`redact_expired_credentials()`, an hourly worker sweep, and `body_redacted_at` says
when. An invitation lives at most fourteen days, so the link is long dead. The
message, its recipient, its outcome and its attempts stay as evidence. A message
still waiting is given up on first, so the dispatcher can never send the word
"redacted" to a person. Nothing is deleted, and the append-only rule of ADR 0069
holds: the sweep is the one narrow, named exception for a body, and no other
column moves.

**8. A stale price is refused where the price is written.** The quoted total is
a parameter of the booking function, `p_expected_total_minor`, compared inside the
booking's own transaction after a repeat of a booking already made has been
answered and before anything is written. A rate edited between the check and the
insert is therefore refused as `price_changed` with nothing written, and the same
key books at the new total once the guest has seen it. The module's former
pre-check, which was a second statement, is gone. The function gained two
parameters, so it was dropped and recreated rather than overloaded: two functions
under one name would make every call ambiguous.

**9. The address a rate limit counts is the one our own proxies recorded.**
`TRUSTED_PROXY_COUNT` (default 1, Traefik; a whole number from 0 to 10, refused at
start-up otherwise) says how many reverse proxies stand in front of the
application. The caller is the entry at that depth from the **right** of
`X-Forwarded-For`; entries to its left are whatever the caller wrote, and a caller
who prepends addresses changes nothing. Zero trusts nothing, so every caller
shares one bucket, which is the strict direction to be wrong in.

## Consequences

- The Turkish and Arabic copy of every new message and of the new screen has not
  been read by a native speaker (NT-DEF-03 stays open).
- A guest whose booking is made with no language (an older client) is written to
  in the Organization's default, not in the language of the page they used.
- A Resident is written to once per instalment; the reminder every morning that
  the guardian's alert also does not send is a product decision, not a default.
- Redaction needs the worker. A deployment running no worker keeps its bodies.
- A suppression is for ever until a person removes it, and there is no screen for
  removing one: the first one that is wrong will be a database act. A screen is the
  next piece, and the row that owns it is open.
- `RESEND_WEBHOOK_SECRET` is optional by design. A host without it starts and
  learns no bounces; the endpoint says so with a 503, and nothing else breaks.
- The sending ceilings are defaults in a function and overrides in a table with no
  screen; changing one is a database act today.
- The migrations `20260916025500` to `20260916025700` are new and must be applied
  to the hosted database once, as written. `20260916025500` replaces
  `app.storefront_create_direct_booking()`: the web application and the database
  must move together, because the old call shape no longer exists.

## Alternatives not taken

- **Read the recipient from the webhook body.** A forged or replayed body could
  suppress anybody's address. The provider's message id names our row, and the row
  names the address.
- **Guess the client address from the first entry of the header.** That entry is
  the one the caller chose.
- **Compare the quoted price in the module and insert in the database.** Two
  statements: the rate can move between them, and the guest is then booked at a
  price they were never shown.
- **Reset a dead letter's attempts to retry it.** Each attempt is a row in an
  append-only history unique on its number, so the retry would collide with its
  own past. Raising the ceiling keeps the numbering true.
- **Delete a message once its link has lapsed.** The queue is evidence that a
  message was sent; blanking the body keeps the evidence and removes the credential.
- **A table of per-Organization caps with no defaults.** An Organization with no
  row would be uncapped, which is the case the cap exists for.
