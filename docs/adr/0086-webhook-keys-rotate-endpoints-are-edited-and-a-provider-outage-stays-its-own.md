# 0086. Webhook keys rotate, endpoints are edited, a lapsed Subscription stops sending, and a provider outage stays its own

Date: 2026-12-05

Status: Accepted — approved by Albaraa Zain on 2026-12-05 (local approver override)

Builds on [ADR 0006](0006-modules-take-dependencies-by-injection.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0045](0045-the-first-integration-is-a-signed-outbound-webhook-the-worker-sends-and-refuses-private-addresses.md),
[ADR 0084](0084-payment-gateways-and-distribution-revenue.md) and
[ADR 0085](0085-loyalty-upsells-bookable-resources-public-api-and-webhook-encryption.md).
The rows are `INT-DEF-01`, `INT-DEF-02`, `INT-DEF-04`, `INT-DEF-06`, `INT-S1-83`
and `INT-S1-84` in [`docs/features/integrations/edge-cases.csv`](../features/integrations/edge-cases.csv),
`LY-DEF-05` in [`docs/features/loyalty-resources-api/edge-cases.csv`](../features/loyalty-resources-api/edge-cases.csv)
and `PG-S10-09` to `PG-S10-11` in [`docs/features/payments-distribution/edge-cases.csv`](../features/payments-distribution/edge-cases.csv).
The rows stay `proposed` where they were deferred: that is the product owner's
to approve on the pull request. The breaks that prove the tests can fail are in
[`sabotage.md`](../features/integrations/sabotage.md).

## Context

ADR 0085 sealed webhook signing secrets under one key and said, in the same
breath, what it did not do: changing the key made every stored secret unreadable
until its endpoint was registered again, an endpoint could not be edited or given
a new secret, deliveries went on after a Subscription lapsed, and an endpoint
received every Property's events. Each of those is a thing an operator hits in
the first year, and the first is a thing nobody can do safely at all. A key that
cannot be rotated is a key that is never rotated, and a leaked one stays live.

Separately, the payment gateways shared one circuit breaker, so a Stripe outage
stopped iyzico, and the webhook route opened a database pool the process never
closed.

## Decisions

**1. The webhook keys are a keyring, and a secret names its key.**
`WEBHOOK_ENCRYPTION_KEY_V<n>` holds each key in use and
`WEBHOOK_ENCRYPTION_KEY_CURRENT` the one new secrets are written under; with only
`_V1` set the current version is 1 and the stored text is exactly what ADR 0085
wrote. A secret is opened with the key its own `enc:v<n>:` prefix names, never by
trying keys in turn, so a wrong key fails as `authentication_failed` and a key
that was dropped fails as `no_key`; neither is read as another's. Resolving the
environment is `packages/config`'s (`resolveWebhookEncryptionConfiguration`);
the integrations module is handed a built `WebhookKeyring` and reads no
environment (ADR 0006). A key of the wrong length, a `_CURRENT` that names no key
and version 0 stop the process from starting rather than encrypting weakly.

**2. The database never holds a key, so the worker rewrites.** A pass lists the
Organizations that hold a secret under another key or in the clear
(`app.webhook_organizations_to_reencrypt`), then in each Organization's own
worker context reads a batch (`app.webhook_secrets_to_reencrypt`) and writes each
back (`app.reencrypt_webhook_secrets`). The write is a compare-and-swap on both
the secret and the previous secret: if either is no longer what was read, nothing
is written and the row is read again next pass, so a rotation made in between is
not undone by the rewrite of the secret it replaced. A secret whose key is not
configured is counted, logged as `webhook.secrets_unreadable` and left alone;
guessing would destroy the only copy. The three functions are `ranza_worker`'s
alone. The pass runs every five minutes on every replica; with nothing stale it
is one query.

**Retiring a key is the operator's act and the deploy README says in what order:**
add `_V2` beside `_V1` on the workspace and the worker with `_CURRENT=1`, then
set `_CURRENT=2`, then remove `_V1` only after a pass logs no unreadable secret
and rewrites none. Removing it sooner makes the secrets still under it unreadable.
We did not automate the last step: the one thing the worker cannot see is another
replica that still runs the old configuration.

**3. Rotating a secret gives a day of two signatures.**
`app.rotate_webhook_endpoint_secret` moves the secret to
`previous_signing_secret` and stamps `previous_secret_expires_at` twenty-four
hours on (a check constraint refuses one without the other, so a previous secret
cannot sign for ever). While the window is open the signature header holds the
new secret's signature and the previous one's, comma separated; a receiver
accepts a delivery when either matches the secret it holds, so it can be moved
over without a gap. Only the secret before the latest is kept: a second rotation
inside the window replaces it, which is the point of rotating a secret that
leaked. The worker reads the previous secret through a function that asks for the
lease it took (`app.webhook_delivery_previous_secret`), and a manager is told
when a window ends (`app.webhook_endpoint_grace`) and never the secret. A
previous secret that cannot be opened is left out: the new secret alone is a
complete signature, and holding back every delivery for a secret on its way out
would cost more than it protects.

**4. An endpoint is edited in one statement.** `app.update_webhook_endpoint`
changes name, address, events, the one Property it reports for and whether it is
on, behind the gates registering has (`integrations.manage` with the whole
Organization in reach), and writes one audit record naming the host and which
fields changed. It refuses another Organization's Property and an address another
active endpoint uses. The secret is not touched, so the receiver notices nothing.

**5. An endpoint reports for one Property, or all of them.** `property_id` is
null for every Property's events. It is a composite foreign key with
`organization_id`, so an endpoint cannot point at another Organization's Property
whatever the function does. Events are filtered at queueing, and a forged event
filed at a Property the endpoint does not report for is refused for it.

**6. A lapsed Subscription stops sending; it does not lose.** Nothing is queued
for an Organization that is suspended or whose Subscription is not `trialing`,
`active` or `past_due` (`app.webhook_dispatch_is_allowed`: the Organization operates, and `past_due`
is a grace period as [ADR 0040](0040-what-admits-a-subscription-status-and-an-active-property.md)
makes it for the capability gate). A delivery already
queued is not offered and cannot be leased, and is sent when the Organization
operates again. A switched-off endpoint is held the same way. What happens while
an endpoint is switched off is not replayed when it is switched on: the screen
says so where the switch is.

**7. The dead-letter count reads a partial index.** `outbox_events_dead_idx`
indexes only the dead rows, so the heartbeat's count is bounded by the number of
dead letters, not by the size of the outbox. That is not constant time, and the
index is not claimed to make it so.

**8. Each payment provider has its own breaker.** The composition root builds one
resilient fetch per gateway, so a Stripe outage opens Stripe's breaker and leaves
iyzico's closed, and a failure is logged with the provider's name and the host,
never the path or a credential. Backoff between attempts is full jitter, a random
time between zero and a capped exponential ceiling, with the random source
injectable so the bounds are testable. The Turkey pack's transport gets the same
backoff. The webhook route's worker connection is tracked with the request
composition and `disconnectComposition` closes both, even when one fails to
close.

**9. Payment and distribution audit subjects open their screens.** Rates,
restrictions, channel connections and imports, gateway configurations and
webhook events, and payment intents each open the screen that shows them, when the
reader may use that screen and not otherwise. A link that leads to a page the
reader would be refused is worse than no link.

## What this does not do

- It does not rotate a key by itself. Nothing here changes `_CURRENT`; a person
  does, after both keys are on every replica.
- It does not drop a previous secret early. An operator who rotated because a
  secret leaked has twenty-four hours of the leaked one signing; shortening the
  window is a decision we have not been asked for. Rotating again replaces it.
- It does not give an endpoint more than one Property. One or all.
- It does not replay events from while an endpoint was switched off, or from
  while a Subscription had lapsed beyond what was already queued.
- The Turkish and Arabic copy of the new screens has not been read by a native
  speaker, as the API keys section's has not.

## Consequences

Deployments that set only `WEBHOOK_ENCRYPTION_KEY_V1` change nothing. A
deployment that adds a second key must give it to the workspace and the worker
before pointing `_CURRENT` at it; the compose file passes `_V2` and `_CURRENT`
to both. The worker gains one more scheduled pass, which is one query when idle.
