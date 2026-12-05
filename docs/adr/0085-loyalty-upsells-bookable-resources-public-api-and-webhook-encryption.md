# 0085. Points are a ledger, an add-on is charged when the desk accepts it, a resource is not a room, a key is a hash, and a secret is sealed

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Amended: 2026-12-05 — the single key is now a keyring that rotates, and the worker rewrites what is stored under an older key ([ADR 0086](0086-webhook-keys-rotate-endpoints-are-edited-and-a-provider-outage-stays-its-own.md), LY-DEF-05).
Builds on [ADR 0006](0006-modules-take-dependencies-by-injection.md),
[ADR 0009](0009-a-resident-reaches-their-own-stay-not-an-organization.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0045](0045-the-first-integration-is-a-signed-outbound-webhook-the-worker-sends-and-refuses-private-addresses.md)
and [ADR 0082](0082-public-storefront-and-direct-booking-engine.md). The rows are
[`docs/features/loyalty-resources-api/edge-cases.csv`](../features/loyalty-resources-api/edge-cases.csv)
(`LY-S0` to `LY-S7`, `LY-DEF`). Every one is `proposed` or `deferred`: this ADR and
those rows are the owner's to approve, on the pull request. The breaks that prove
the tests can fail are in
[`sabotage.md`](../features/loyalty-resources-api/sabotage.md).

## Context

Blueprint phase 5 asks for four things that look unrelated and share one hazard:
each lets something outside the desk's own hands change money, history or a
secret. A loyalty programme turns stays into balances that are spent. An add-on
sold to a Resident puts a charge on their Folio. A bookable resource (a
boardroom, a hall) is rented by the hour beside the rooms. A public API lets a
partner's software read availability and place a reservation. The existing
webhook already stores a signing secret in the clear in a table every migration
role can read.

## Decisions

**1. Points are an append-only ledger and a balance is a sum.** There is no
balance column to drift. `loyalty_point_ledger` takes entries only through
`app.loyalty_record_points`; a trigger refuses `update` and `delete`, another
refuses `truncate`, and `ranza_app` holds no write grant (a catalogue assertion
asks the grant separately from the policy, because the policy alone would have
answered the same refusal: LY-S1-22b). A correction is a new entry of the other
sign. The tier is derived from the balance on read, so lowering a tier's
threshold re-ranks everyone without a rewrite. A redemption that would take the
balance below zero is refused (`RZY02`) under a per-Guest advisory lock, so two
redemptions at once leave one entry (LY-S1-26). An entry carries an idempotency
key; the same key with the same facts answers with the entry, the same key with
different facts is refused (`RZY03`), never a second entry. The sign belongs to
the kind (an earn is positive, a redemption negative), not to the caller.

**2. An add-on is charged when the desk accepts it, and for exactly what was
asked.** An order copies the offer's price and totals it at the time of the
request (`total_minor`); a later price change does not move it. A request charges
nothing. `app.decide_upsell_order` posts that exact total to the Stay's open Folio
once, idempotently, under the Stay lock, and writes the audit record and the
outbox event in the same transaction; repeating a decision answers with the order
as it is. A Stay with no open Folio refuses the decision rather than leave an
uncharged order approved. The desk may fulfil an approved order or decline a
requested one; a declined order carries no charge.

**3. The Resident's path is definers only.** A Resident reads and orders through
`app.resident_*` functions that start from `app.resident_own_stay`, so the offers
a Resident sees are those of their own Stay's Property and nothing else
(LY-S2-21 proves ownership, not Property, is what explains it). `ranza_app` is
granted nothing on the offer or order tables for a Resident, and a direct read
returns nothing (LY-S2-22). A Resident may ask ahead of arrival (the order is
only "requested"; nothing is charged until the desk accepts), may withdraw their
own order while it is still requested, and cannot withdraw one that has been
accepted. Asking and withdrawing are audited (`upsell.order_requested`,
`upsell.order_decided`), so a request that arrives from the Portal is as visible
to the desk's audit log as one the desk made.

**4. A resource is not an Accommodation Unit.** Resources have their own table,
their own capability (`resources`), their own permissions and their own
bookings. Nothing in this module creates, reads or locks a Unit (LY-S3-03).
Double booking is refused by a `btree_gist` exclusion constraint over
(resource, time range) for confirmed bookings, so two people booking the same
hour from two connections end with one booking and one refusal from Postgres
(`RZQ02`), not from whichever application looked first (LY-S3-22). Ranges are
half-open, so one booking that starts when another ends sits beside it. A
cancelled booking holds nothing. A booking may charge a Stay's Folio at the
resource's hourly price; it is refused, and writes no booking, when the Stay has
not arrived, belongs to another Property, or has no open Folio.

**5. A public API key is a hash and a scope list, and nothing else of it is
stored.** A key is `rk_live_` and 43 base64url characters. Only its SHA-256 hex
is stored (a check refuses a value that is not 64 hex characters, so a raw key
cannot be stored by mistake: LY-S4-03) and a 12-character prefix is kept to tell
keys apart. `ranza_app` holds a column grant that names every column except
`key_hash`. The raw key is shown once, in the response that creates it, in a
dialog that Escape, an outside click and a close button cannot dismiss: only
"Done" does, so a stray click cannot lose the only copy, and nothing can show
it again. Revocation is a command and takes effect on the next call.
A key reads only the Organization it was issued in; the Organization is never
read from the request.

**6. Every API call is authenticated in its own committed statement first.**
`app.authenticate_public_api_key` never raises: it answers `ok`, `invalid`,
`forbidden_organization`, `forbidden_scope` or `rate_limited`, which the route
maps to 401, 403 and 429. It counts the call before it answers, so a refused call
still counts and a rate-limited caller cannot go on probing for free; reads and
writes are counted apart (120 and 30 a minute) so a busy writer can still read.
A key of an Organization that is suspended, or that has lost the Integrations
entitlement, is forbidden; a `past_due` Subscription is a grace period and the
key still works, as everywhere else in the product.

**7. An API reservation is a direct booking with a recorded origin.** It is
stored with `booking_source = 'direct'` and a row in `public_api_reservations`
that holds the key's Idempotency-Key and the request's facts. Replaying the key
with the same request answers with the booking priced as quoted; replaying it
with a different request is refused. The API does not add a new booking source:
the source vocabulary is shared with the storefront and the desk, and widening it
is a decision for the owner, not a side effect of an endpoint.

**8. The API describes itself, and the description is checked against the
routes.** `GET /api/v1/openapi.json` serves an OpenAPI 3.1.0 document built from
the same scope list the database enforces, never cached because it names the
host it was fetched from. A unit test fails when a route exists that the document
does not describe, or the reverse. Every answer carries `x-request-id`.

**9. A webhook signing secret is sealed at rest.** With `WEBHOOK_ENCRYPTION_KEY_V1`
set (32 bytes, as 64 hex characters or base64), a secret is stored as
`enc:v1:<iv>:<tag>:<ciphertext>`: AES-256-GCM, a fresh IV each time, the version
naming the key and the format together. Nothing in `packages/` reads the
environment; the key arrives as `deps`. A secret stored before the key was set
(`whsec_...`) is read as it is, so turning encryption on breaks no endpoint. A
secret that cannot be opened (no key, the wrong key, or changed text) is never
sent with: the delivery records `failure: "secret_unreadable"`, carrying no
secret, key or ciphertext. **The workspace and the worker must be given the same
key**; the compose file hands both the same variable. A key of the wrong length
stops the process from starting rather than encrypting weakly.
[ADR 0045](0045-the-first-integration-is-a-signed-outbound-webhook-the-worker-sends-and-refuses-private-addresses.md)
and rows INT-S1-60 and INT-DEF-03 describe the secret as stored in plain text;
both are still `Proposed`, so this ADR is the record of that change for any
deployment that sets the key, and is the owner's to approve with them.

**10. Permissions are shipped to the owner and the manager only.** `loyalty.view`,
`loyalty.manage`, `resources.view`, `resources.manage`, `resources.book` and
`api_keys.manage` are on Owner and Manager and on no front desk, housekeeping or
finance role (LY-S0-01, LY-S0-02). Loyalty and Resources are capabilities the
Subscription must hold and a Property must have switched on (blueprint 3.5, gates
2 and 3). Not found, out of reach and not permitted are all `42501`, so a refusal
does not say which.

## Consequences

- A Guest's balance is only as fresh as the ledger read; nothing caches it.
- Merging two Guests does not move points yet (LY-DEF-01), and an accepted
  add-on is corrected by the desk with a Folio reversal line, not undone from the
  Portal (LY-DEF-02).
- Tiers and the ledger belong to the Organization, so `loyalty.manage` reaches
  all of it; a manager of one Property cannot run the programme for that Property
  alone (LY-DEF-03).
- The Portal offers the Add-ons page only while an offer is on sale, so a
  Resident with past orders and nothing on sale cannot reach them from the rail
  (LY-DEF-04). The Stay's quick actions carry the link, not the rail: the rail is
  kept to the pages a phone's dock holds (`offeredPages`), and a sixth entry
  would not fit it.
- There is one encryption key and no rotation (LY-DEF-05). Changing it makes
  stored encrypted secrets unreadable until each endpoint is registered again.
- Rate limits are fixed in the database function (LY-DEF-06). Bookings are single
  intervals (LY-DEF-07).
- The migrations `20260916024500` to `20260916024900` are new; migration `024600`
  was edited after it was written and before it was merged or deployed, which this
  repository allows only for a migration that has reached no database but a
  developer's. It must be applied to the hosted database once, as written.

## Alternatives not taken

- **A balance column kept up to date by the ledger's writer.** Faster to read and
  the first thing to drift; a sum over an indexed ledger is fast enough, and a
  mismatch between column and ledger has no right answer.
- **Charging the Folio at request time.** The Resident would be billed for
  something the desk may decline, and withdrawing would need a reversal.
- **Modelling a resource as a Unit with a flag.** It would put a boardroom in
  every occupancy figure, the room calendar and the night audit, and every report
  would need to subtract it.
- **Storing the raw API key encrypted.** Whoever can open it can use it; a hash
  cannot be used, which is the point.
- **A new `booking_source` for the API.** See decision 7.
