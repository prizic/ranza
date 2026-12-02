# 0082. A stranger reaches the database only through definers that name their gates first, and a refusal a person can act on is a value

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0006](0006-modules-take-dependencies-by-injection.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md) and
[ADR 0081](0081-white-label-domains-feature-configuration-and-command-palette.md).
The rows are
[`docs/features/storefront/edge-cases.csv`](../features/storefront/edge-cases.csv)
(`SF-S1` to `SF-S7`, `SF-DEF`). Every one is `proposed` or `deferred`: this ADR
and those rows are the owner's to approve, on the pull request.

## Context

Blueprint 4.1 asks for a public page per Property where a person with no account
sees the rooms that are free and books one, and for the product's own address to
take a demo request. It is the first surface in this repository reached by
somebody the database knows nothing about. Everything else runs as a signed-in
Staff Member or Resident, and row-level security is built on that: a policy sees
a user and decides. A stranger has no user, so any approach that makes a table
readable "for the public" widens a policy that every other screen shares.

## Decisions

**1. No table is opened to the public. Every public read and write is a
definer.** The storefront runs as `ranza_app` like every other application, with
no session. The tables it stands on (`storefront_properties`,
`storefront_rate_limits`, `storefront_bookings`, `storefront_leads`) are `FORCE`
row-level security with no grant a stranger's request could use. Reads and writes
go through `app.storefront_*` functions that are `security definer`, set
`search_path = ''`, are revoked from `public` and granted to `ranza_app` only.
Each names its gates first, answers `nothing` for every reason a page may not be
shown (a draft, an address nobody has, a suspended Subscription and a switched-off
capability look the same), and returns the few fields the page draws and never an
identifier of an Organization or a Property. A pgTAP assertion asks the tables
directly with no identity and expects nothing.

**2. The gate is the same one the desk and the Portal get.** A Property is shown
only while `app.capability_is_available(property, 'front_office',
'direct_booking')` holds, which is blueprint 3.5's gates 1 to 3: the Organization
is operating, the Subscription is in good standing (a `past_due` one still sells,
as for every other module) and holds the Entitlement, and the Property has
Direct booking switched on. Switching it off removes the page at once and without
editing it; switching it back on restores it. Publishing is a Staff command that
asks reach, `configuration.manage`, the Configuration capability and Direct
booking; taking a page down asks none of the last, so it can always be done.

**3. A booking is one unit of work, taken in a fixed order.** Validate, resolve
the Property through the gates, count the caller and the Property in their
buckets, lock the room, ask the idempotency key, check the nights, then insert the
Guest, the Reservation, the key and the events together. The key is asked **after**
the lock and not before: a double press is two transactions that take turns on
one room, and the second must see the first's booking and answer with it rather
than find the room taken. A key reused for a different booking is refused, not
answered with the first (`SF-S4-04`). The nights are held by the table's
exclusion constraint and the occupancy trigger, as for a desk booking; the
function's own check only chooses a better answer. A booking is `direct_web`
(a source no input can name: see 7), `confirmed`, and stamped with the nightly
price the page quoted; a request-only Property records a quote that lapses and
holds nothing, as a quote at the desk does.

**4. A refusal a person can act on is a value, not an error.** `rate_limited`,
`unavailable`, `price_changed`, `idempotency_conflict` and `not_found` are
returned as outcomes. An error rolls the transaction back and with it the count
that was meant to stop a flood, so a refusal raised as an exception would be a
limit that forgets. The counters commit; `SF-S4-23` asserts that a refusal stays
a refusal on the next call. The same holds in the module, which turns outcomes
into a typed union and raises only for an input no form this product draws would
send.

**5. Limits are sliding buckets in the database, and a provider is a second
layer.** A caller is hashed (`callerKeyOf`, with a host-supplied salt) and
counted: 6 bookings an hour per caller and 120 per Property (so no set of
addresses walks around the Property's door), 5 leads an hour per caller, 300 for
the demo door and 60 per Property. The database's buckets need no provider. A
host may add an anti-bot check (`TurnstileVerifier`); it fails closed with a
timeout, is told when the provider is unreachable so an outage is a report, and
refuses before any statement runs. Shipped disabled: no key, no check.

**6. Money is integer minor units, dates are `YYYY-MM-DD`.** The price shown is
nightly times nights in the Property's currency, computed once in the database.
The page sends the total it showed; the module compares it with a fresh search
and answers `price_changed` on a difference. That comparison and the insert are
two statements (see "What is not done").

**7. `direct_web` is a source that can be read and never named.** The
reservations contract gains the type `BookingSource = DeskBookingSource |
"direct_web"`, and `BOOKING_SOURCES` stays the desk's list. The desk's form, a
group booking and every command take `DeskBookingSource`, so no input can claim
the source; only the storefront's definer writes it. The table's check
constraint allows it.

**8. The price stamp is a transaction-local setting, and it opens no door.**
`app.reservation_is_priced_when_taken()` prices a booking only for a Property the
caller reaches. A stranger reaches none, so the definer sets
`app.storefront_booking_property` for the one Property it just resolved and the
trigger honours that too. A signed-in caller who set it for themselves would
gain nothing: it only lets the stamp be read for that Property, and the same
caller cannot insert the row unless their own policy already admits it. A
pgTAP test asserts that (`SF-S7-01`).

**9. A custom domain resolves a page only once DNS has proved it** (ADR 0081),
and scopes by what it was claimed for: a domain held for one Property serves that
Property; one held for the whole Organization serves any of its published
Properties and, with no address, lists them (or shows the only one); another
Organization's page asked at it is nothing. A domain that is only claimed names
nothing.

**10. The storefront holds `ranza_app` alone.** It is a Next application of its
own (port 3003, `output: "standalone"`), flat, with its own image and a compose
service. It is given no credential role and no auth secret, because a visitor has
no account and a compromised storefront should reach exactly what `ranza_app` is
granted. It refuses to start on a role that is a superuser, has `BYPASSRLS` or
owns tenant tables, so a privileged `DATABASE_URL` cannot quietly make the
policies inert (verified: started as the owner role it exits with
`startup.refused`). Readiness asks the database; the deploy script now refuses to
report success until the storefront answers `/api/ready` over HTTPS.

**11. It reports its own failures.** A global error handler and an error
boundary exist before the first route; the app's own request chokepoint and a
client reporter post failures to `/api/client-error`; server errors, a refused
booking and a lead emit semantic events (`storefront.booking_*`, `storefront.lead_*`)
with ids, outcomes and counts and no name, email, message or free text. A
database event for a booking is `reservation.direct_booked` with ids and the mode
only.

## What is not done, and why

- **No online payment** (SF-DEF-01). The page says the room is paid at the
  Property and nothing is charged now. Taking money needs a provider decision and
  the folio to receive it.
- **No confirmation email** (SF-DEF-02). The code is on the page and the outbox
  carries `reservation.direct_booked`; no consumer sends mail yet.
- **No TLS for a custom domain** (SF-DEF-03). Resolving a verified hostname to a
  page is built; issuing a certificate for a customer's hostname is not. Traefik
  has no per-domain resolver wired for them, and doing it needs an ACME decision
  for the shared box. Until then a custom domain works only where a certificate
  is put in front of it.
- **Demo requests have no reader** (SF-DEF-04). They are stored with kind
  `platform_demo` and no Organization, and no policy gives a tenant access. A Control
  Plane screen is needed to read them.
- **The stale-price check is not atomic** (SF-DEF-05). The comparison and the
  insert are two statements; a rate changed between them is booked at the new
  price, which the confirmation then states. It narrows the window a page left
  open creates; it does not close it.
- **The rate limit trusts exactly one proxy** (SF-DEF-06). The caller's address
  is the rightmost `X-Forwarded-For` entry, right behind Traefik alone as
  deployed; a second proxy would make the proxy the caller.
- **A public booking has no audit record** (SF-DEF-07). An audit record names an
  actor and a stranger is none. The Reservation, the outbox event and the stored
  idempotency key are the record. A staff-side save of a listing is audited
  (`storefront.listing_saved`, with the unchanged save too).
- **The tables use `on delete restrict`**, not cascade, so removing a Property
  or an Organization never silently takes its listing, buckets or bookings with
  it; history is never deleted here.
- **Two guards that no test can tell from their neighbours** (SF-DEF-08, SF-DEF-09): the booking definer's lock and overlap pre-check, and the publish command's explicit reach clause. Both are implied by something stronger and both stay, for the reason in the sabotage record.
- **No guest self-service lookup.** A guest keeps the code; there is no page to
  cancel or change a booking with it.

## Migrations

`20260916023000_storefront_listing_tables_and_direct_web_source`,
`20260916023100_storefront_public_reads_and_publishing` and
`20260916023200_storefront_leads_and_direct_booking`. Policies and definers are
hand-written SQL in the same files; `schema.prisma` carries the four models and
`db:drift` is clean. The pgTAP suite is `tests/database/storefront.test.sql`
(108 assertions); each break's red result is in
[`docs/features/storefront/sabotage.md`](../features/storefront/sabotage.md).

## Needs the owner

Approval of this ADR and the `SF-` rows. A decision on whether custom-domain TLS
is the next slice (SF-DEF-03) or waits for the payments provider choice
(SF-DEF-01), since both change what a stranger can actually complete.
