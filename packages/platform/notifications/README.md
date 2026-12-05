# @ranza/platform-notifications

A message that is owed to somebody, and the record of trying to deliver it. A
reusable module: it sends text it was handed to an address it was handed, and
cannot say what either one means.

## Why a table

There is no arrangement of two systems that makes "the thing happened" and "the
message was sent" atomic. Send inline and the request holds a transaction across
a provider's slowest answer, or commits and then loses the message in a crash
with nothing recording that it was owed. One arrangement makes them the same
write: the message is a row, inserted by the transaction that made it worth
sending, and the worker sends it afterwards, at least once
([ADR 0069](../../../docs/adr/0069-platform-notifications-and-account-recovery.md),
after [ADR 0017](../../../docs/adr/0017-cross-module-facts-travel-through-a-transactional-outbox.md)).

## Contract

Queueing, for a caller that owns the transaction:

```ts
const { enqueued } = await enqueueMessageWithin(tx, {
  organizationId, // opaque tenancy scope
  channel: "email", // email | sms | in_app
  recipient,
  locale: "ar", // tr | en | ar
  templateKey: "password_reset", // lower case and underscores
  subject,
  bodyText, // rendered in full, here — the worker renders nothing
  bodyHtml,
  idempotencyKey: "staff_invitation:<id>", // a name, never a secret
});
```

`enqueued` is `false` when that key was already queued for the Organization.
Asking twice is not an error and sends once. There is no `enqueue()` that opens
its own transaction, deliberately.

Sending, for the worker:

```ts
const dispatcher = createNotificationDispatcher({
  db, // connected as ranza_worker
  emailTransport, // a channel with no transport is not attempted
  smsTransport,
});
const report = await dispatcher.dispatch(); // one pass; the host schedules it
```

Reading, for a screen: `listMessages(tx, { organizationId, status?, limit? })`
returns the state of delivery. It has no body in it and cannot: see below.

## What a pass does

1. Ask which messages are due, on the channels that have a transport and a
   circuit that is not open. Ids and a channel, nothing else.
2. For each: lease it under that Organization's worker context. The attempt is
   counted **here**, so a worker that dies mid-send has still spent one.
3. Send, with no transaction open.
4. Record the outcome by the lease it was given. A worker whose lease ended
   while it was sending records nothing, so it cannot overwrite the next one.

Delivery is at least once. The one window is "the provider accepted it and the
worker died before step 4": the lease expires, the message is sent again, and
the idempotency key (the message id, stable across attempts) lets a provider
that honours one answer with the first send's result. Resend does, for
twenty-four hours.

- **Backoff** is exponential from thirty seconds, capped at six hours, drawn at
  random between half and all of it so a recovered provider is not met by a
  burst. A provider's `Retry-After` wins when it is longer.
- **The circuit** is per channel and in process. Five consecutive failures open
  it for a minute, during which nothing on that channel is leased and no attempt
  is spent; then one probe goes through. A message's _own_ refusal (a bad
  address) does not count against the provider.
- **Every HTTP call** is bounded at ten seconds with `AbortSignal.timeout`.

## What the database enforces

| The worker              | A request                                        |
| ----------------------- | ------------------------------------------------ |
| holds **no grant** on   | enqueues into its own Organization, nine columns |
| either table            | reads state of delivery where it holds           |
| finds, leases and       | `integrations.view`, and **never a body** — a    |
| records through three   | body can carry a link that works as a credential |
| definer functions that  | cannot move a message through its states, edit   |
| name its worker context | one, remove one, or write the history            |

`notifications.delivery_attempts` is append-only by trigger, so even the owner
cannot rewrite it; `notifications.messages` is never deleted. The pgTAP suite
`tests/database/platform_notifications.test.sql` states each of these and was
checked by breaking the thing it asserts.

## Transports

All are the platform `fetch` and no SDK. All return an outcome rather than
throwing, because "try again" and "never again" are knowledge only the transport
has.

| Transport                    | Notes                                                                                                                                                            |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createResendEmailTransport` | `POST /emails` with `Idempotency-Key`.                                                                                                                           |
| `createTwilioSmsTransport`   | Messages resource, form body, basic auth.                                                                                                                        |
| `createNetgsmSmsTransport`   | **Not verified against a live account.** Only `00`, `01`, `02` count as accepted; any other code is a permanent failure, so it is dead-lettered and not guessed. |
| `createMemorySink*`          | Records what it was handed. For tests.                                                                                                                           |
| `createLogSink*`             | Says a message would have gone, and no more unless `includeBody` is set. For a machine with no provider.                                                         |

A 401 or 403 is **retryable**: the key is wrong, which is not the message's
fault, and dead-lettering the queue because of a rotated key would be the worse
outage. The circuit contains the attempts it burns.

## Deliverability

A provider that accepted a message may still be told by the recipient's server
that the address is gone, or by the recipient that the message is unwanted, and
writing to that address again is what damages a sending domain for every other
message it carries. `createMailWebhookHandler({ db, secret })` verifies the
provider's signature (the signed content is `<id>.<timestamp>.<body>`, HMAC-SHA256
with the base64 key after `whsec_`, any one of several `v1,` entries, five minutes
of tolerance either way) and, for a permanent bounce or a complaint, hands the
database the provider's own message id. Which message, so which Organization and
which address, is decided there from the row this module wrote when it sent it,
never from the body. A suppressed address is not handed to a transport, and no
attempt is spent on it. With no secret the handler refuses everything.

`retryDeadLetter` puts a message that gave up back in the queue for a person who
may manage the Organization's integrations, raising its ceiling by three attempts
and never rewriting the attempts already spent. `createCredentialRedactor` blanks
the body of a finished invitation or reset thirty days after it was queued, and
nothing else about the message moves. Each Organization has a ceiling on what it
may send in an hour and in a day, and the dispatcher is offered nothing for one
that has reached it.

## Not here

A password reset. Better Auth issues it before any Organization is known
([ADR 0005](../../../docs/adr/0005-better-auth-with-provider-indirection.md)),
so it has no scope to enqueue under; the auth module sends it through an
injected transport and never touches this schema.

Rendering. A template is a host concern; the adapter in
`packages/adapters/ranza-notifications` turns Ranza facts into words.

## What this module may not name

Nothing of the host's: it is a platform module, and
`scripts/dependency-boundaries.mjs` fails the build if Ranza vocabulary appears
in its source.
