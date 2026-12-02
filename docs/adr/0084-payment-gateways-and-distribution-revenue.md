# 0084. Payment gateways and distribution: moving money is not recording it, and a price is computed in the database

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0015](0015-money-is-an-integer-a-balance-is-a-sum-and-a-correction-is-a-line.md)
and [ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md). The rows
are
[`docs/features/payments-distribution/edge-cases.csv`](../features/payments-distribution/edge-cases.csv)
(`PG`), all `proposed`: nothing here is approved until the owner says so on the
pull request. The runs that show the tests can fail are in
[`docs/features/payments-distribution/sabotage.md`](../features/payments-distribution/sabotage.md).

## Context

A Folio could record a card payment somebody had taken elsewhere; it could not
take one. A Property had one price list and no way to say that bed and breakfast
costs more, that the weekend costs more, that nothing is sold on a given night
or that a stay must be three nights. A booking from a channel was typed in by
hand. This adds two optional modules: payments (Stripe and iyzico, as hosted
checkout) and distribution (rate plans, seasonal rules, restrictions, channel
sync and a revenue forecast).

## Decision

### 1. Moving money and recording it are two things (blueprint 5.9)

`payment_intents` is the request to move money and what the provider said about
it. `folio_lines` is the record. A payment is a Folio line signed negative, with
the key `pi:<intent id>`, and the two are linked once, in
`app.reconcile_payment_webhook`, by `reconciled_folio_line_id`. Making a link
posts nothing to the Folio; only a signed delivery does. Money that arrives for a
Folio that has since closed is a failed delivery with a reason, not a lost one.

### 2. Secrets are ciphertext, in a table nobody can read

Provider keys are encrypted in the application with AES-256-GCM
(`v<n>.<iv>.<ciphertext>.<tag>`, base64url, the key versioned) and stored in
`payment_gateway_secrets`, which has row-level security and no grant to anyone
but its owner. Plaintext is refused by a check. The application cannot read the
table; the only way a secret reaches code is as the same ciphertext through a
definer that checks its caller. Keys come from `PAYMENTS_ENCRYPTION_KEY_V<n>`,
read in `packages/config` and injected through `deps`. Without one the
workspace starts and the gateway card says payments cannot be set up.

### 3. A provider's delivery is a worker, not a person

A webhook has no signed-in user. The route finds the gateway from its URL,
asks `app.payment_webhook_organization` which Organization owns it, scopes a
worker transaction to that Organization and verifies the signature in
TypeScript. The delivery is recorded first; a refusal is an outcome, not an
exception. Only the worker role may execute the reconciler. A replay is
recognised by a partial unique index on `(gateway_config_id, external_event_id)`
where the signature verified, so two deliveries racing on two connections leave
one payment (`two_deliveries_racing_on_two_connections_leave_one_payment`).

**Deviation, stated plainly:** the deduplication key includes the gateway. A
provider's event id alone would let one gateway's delivery suppress another's.

### 4. A price is computed in the database

`app.quote_stay_rate` is the authority: the list price per kind of Unit, a
plan's percentage or fixed adjustment, then the rules by priority (a rule naming
the kind of Unit beats one that names none), then the restrictions (stop-sell,
minimum and maximum stay, closed to arrival, closed to departure). Everything is
an integer in minor units and a half rounds up. A kind of Unit with no price has
no price, never zero. The calculator on the screen is a TypeScript mirror, and a
parity test holds the two together.

### 5. A channel booking is atomic and idempotent

`app.import_channel_booking` makes the Guest, the Reservation and the import row
together or leaves nothing; the same external id sent again is the booking it
already made. A booking the Property cannot take is kept as a conflict row with
its reason, and a pass that fails writes its terminal state to the sync ledger.
Imports and the ledger are append-only. A partial pass needs no failure code
(each conflict says why on its own row); a failed one must.

### 6. What this does not do, and what is not verified

- Only the `ical_feed` channel has an adapter. Booking.com, Expedia, Airbnb and
  Hotels.com fail visibly with `adapter_unavailable`.
- A booking from a feed names no kind of Unit; the import takes the kind of the
  first Unit that is not out of service.
- Stripe's `charge.refunded` is cumulative, so a second partial refund of one
  charge is ignored. Whether a charge carries the PaymentIntent's metadata is
  inferred from the documentation, not verified on a live account.
- The iyzico signature scheme follows the documentation as read; it has not been
  confirmed against a live notification.
- A Reservation does not carry its plan into the Folio; billing from a plan is
  not built.
- The workspace's webhook handler never disconnects its worker pool.
- Audit records of these subjects open no page.
- The Turkish and Arabic copy was not reviewed by a native speaker.

### 7. Observability

Every command writes an audit record and an outbox event in its own
transaction, and no record carries a key, a secret, ciphertext or anything
about the payer. A delivery is recorded whatever its outcome, and a sync pass
records its terminal state, so a stalled channel is a visible row and not an
absence.

## Consequences

- Two capabilities (`payments`, `distribution`) join the catalogue and are off
  until the Organization buys them and a Property switches them on; six
  permissions are granted to Owner and Manager only.
- The webhook is the one route that accepts an unauthenticated POST. Its
  boundary is the signature and the worker role, and its tests are the five
  that send a wrong or missing one.
- A provider's own reconciliation is not replaced: the Folio remains the record
  a person settles against.
