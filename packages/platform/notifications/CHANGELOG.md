# @ranza/platform-notifications

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- Deliverability ([ADR 0087](../../../docs/adr/0087-notification-deliverability-suppressions-and-storefront-alerts.md)):
  `createMailWebhookHandler` verifies a provider's signed delivery notice (the Svix
  scheme, five minutes of tolerance) and records a suppression for a permanent
  bounce or a spam complaint; the `suppressed` message status, set by the claim
  when the address is one we must not write to, with no attempt spent;
  `notifications.suppressions`, append-only.
- A sending ceiling per Organization, an hour and a day, enforced where the
  dispatcher finds what is due (`notifications.org_rate_limits` overrides the
  defaults).
- `retryDeadLetter(tx, { organizationId, messageId })`: puts a message the queue
  gave up on back, and answers one word. `MessageSummary.bodyRedactedAt`.
- `createCredentialRedactor({ db }).redactExpired()`: blanks the body of a
  finished invitation or reset thirty days after it was queued, and says when.
- `enqueueWorkerMessageWithin` now needs the tagged `$queryRaw` of a client
  instead of `$queryRawUnsafe`, so an outbox handler's transaction can call it.

- The `notifications` schema: `notifications.messages`, written inside the
  transaction that made the message worth sending and unique on
  `(organization_id, idempotency_key)`, and `notifications.delivery_attempts`,
  append-only by trigger
  ([ADR 0069](../../../docs/adr/0069-platform-notifications-and-account-recovery.md)).
- `enqueueMessageWithin(tx, message)`: idempotent, and says whether it queued
  anything. There is deliberately no `enqueue()` that opens its own transaction.
- `listMessages(tx, query)`: the state of delivery, with no body.
- `createNotificationDispatcher({ db, emailTransport, smsTransport })`: lease
  under the worker context, send with no transaction open, record by the lease.
  The attempt is counted at the lease, so a worker that dies mid-send has still
  spent one, and a message that kills its worker cannot be retried for ever.
- Exponential backoff with jitter (`retryDelaySeconds`), and a per-channel
  circuit breaker that leaves a channel alone while its provider is down.
- Resend and Twilio transports, a Netgsm transport that is **not verified
  against a live account**, and memory and log sinks.
- Three `SECURITY DEFINER` functions through which the worker finds, leases and
  records, and no table grant for it at all.
