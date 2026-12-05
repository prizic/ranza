# @ranza/worker

Everything the product does that is not inside a request.

Today that is five things: draining `outbox.events`, closing each Property's
business day once its cutoff has passed and nothing is left open (ADR 0034),
producing the data exports Staff Members asked for (ADR 0043), and sending the
webhook deliveries Organizations subscribed to (ADR 0045), and sending the email
and sms that were queued (ADR 0069). It also forgets the rows of a guided import
seven days after anybody last touched it (ADR 0065). Retention will land here
too, and the rules below are what stop that turning into a second backend.

## Running it

```sh
pnpm --filter @ranza/worker build
pnpm --filter @ranza/worker start
```

It needs `WORKER_DATABASE_URL`, and refuses to start without it. Setting
`WEBHOOK_ALLOW_LOOPBACK_HTTP=true` lets a webhook be sent over plain http to this
machine, which a test needs to run a receiver; a worker with `NODE_ENV=production`
refuses to start with it set. It also refuses
to start when that URL is `DIRECT_URL` or `DATABASE_URL`, and when the role it
actually connected as turns out to be a superuser, to carry `BYPASSRLS`, or to
own — or be a member of the role that owns — a table in `public`. A connection
string cannot express any of that, so it is asked of `pg_roles` at boot rather
than trusted.

Sending mail and sms needs a provider, and **none is required to start**.
`RESEND_API_KEY` and `EMAIL_FROM` configure email; `SMS_PROVIDER` (`netgsm` or
`twilio`) with `NETGSM_USERCODE`, `NETGSM_PASSWORD`, `NETGSM_MSGHEADER` or
`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` configures sms. With
nothing set, a worker outside production logs each message as not sent and
carries on, and one with `NODE_ENV=production` _holds_ the messages in the queue
and says so at startup, because marking one sent that was not would be a lie in
the one table somebody reads to find out. `NOTIFICATIONS_LOG_BODIES=true` writes
message bodies to the log for a developer; production refuses to start with it.

That check is not paranoia about configuration. A privileged connection does not
fail; it works, with every policy silently not applying, which is a failure this
repository has already had in production once and could not see.

## What it reports

Every line is one JSON object (`@ranza/observability`), at `LOG_LEVEL` and above
(default `info`). Each scheduled pass is a unit: it gets a `requestId` that is on
every line it writes, a duration and an outcome in the metrics, and a pass that
throws is logged as `worker.pass_failed` and does not take the process down.

A `worker.heartbeat` line every minute carries uptime, memory, the metrics
snapshot and `deadLetters`, the number of outbox events given up on. It is
written at `error` while that number is above zero. SIGTERM lets the passes in
flight finish, releases the connection pool and exits 0; an uncaught exception
does the same and exits 1. How to read the lines and what to do about a dead
letter: [`docs/runbooks/production-operations.md`](../../docs/runbooks/production-operations.md).

## The rules

|                |                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------- |
| Bootstrap      | `NestFactory.createApplicationContext`. Never `create`, no controllers, no port              |
| Business rules | In `packages/ranza/*` and `packages/platform/*`. A handler maps one event to one module call |
| Authorization  | Row-level security. No `@UseGuards`, ever                                                    |
| Identity       | `app.set_worker_context()`. The worker is granted no execute on `app.set_request_context()`  |
| Connections    | `composition.ts` only — enforced, with a fixture that proves the rule fires                  |
| `@nestjs/*`    | `apps/worker/src/` only — likewise                                                           |

[ADR 0016](../../docs/adr/0016-a-long-running-process-is-a-worker-not-a-second-backend.md)
says why not listening is the only durable version of "this is not a second
backend", and
[ADR 0018](../../docs/adr/0018-the-worker-has-its-own-role-and-its-own-context.md)
says why the worker has no identity to impersonate.

## Layout

```text
src/
  main.ts                 the standalone context, and shutdown hooks
  worker.module.ts        scheduling, and the job modules
  composition.ts          the only file that reads env or opens a connection
  telemetry.ts            observePass, and Nest's own lines in our JSON shape
  heartbeat/              the minute line, and the dead-letter count
  composition.module.ts   provides the composition once, to every job module
  tokens.ts               the composition's injection token
  business-day/
    business-day.module.ts   wiring
    business-day.closer.ts   when to close due days: every minute. Not how:
                             that is @ranza/business-day and two functions
    tokens.ts                injection token
  export/
    data-export.module.ts    wiring
    data-export.service.ts   when to produce exports (15 s), start due schedules
                             (a minute) and sweep the abandoned and expired
                             (five). Not how: that is @ranza/data-export and
                             fourteen functions. Names every failure it logs
    tokens.ts                injection token
  guardian-alerts/
    guardian-alerts.module.ts     wiring
    guardian-alerts.service.ts    when to write to a guardian (five minutes).
                                  Not who or what: that is
                                  @ranza/adapter-notifications and two
                                  functions. Logs counts, and a failure by
                                  Organization, never a guardian or an address
    tokens.ts                     injection token
  maintenance/
    maintenance.module.ts                wiring
    preventive-maintenance.service.ts    when to raise a work order for a
                                         service that is falling due (an
                                         hour). Not whether it is due or
                                         already raised: that is
                                         @ranza/maintenance and two functions
    tokens.ts                            injection token
  imports/
    imports.module.ts           wiring
    import-sweeper.service.ts   when to forget old imports' rows (an hour). Not
                                which: that is @ranza/imports and two functions
    tokens.ts                   injection token
  notifications/
    notifications.module.ts           wiring
    notification-delivery.service.ts  when to send what is due (three seconds).
                                      Not how: that is
                                      @ranza/platform-notifications. Logs every
                                      message that was sent, will be retried or
                                      was given up on, by id and code, and never
                                      an address, a subject or a link
    tokens.ts                         injection token
  outbox/
    outbox.module.ts      wiring — every provider returns something already built
    outbox.dispatcher.ts  when to run. Not how: that is @ranza/platform-outbox
    subscriptions.ts      event type to handler, one database function each
    webhook-deliveries.ts one subscription per event an endpoint can ask for;
                          queues deliveries and nothing else
    tokens.ts             injection tokens
  webhooks/
    webhook-delivery.module.ts   wiring
    webhook-delivery.service.ts  when to send what is due (three seconds). Not
                                 how: that is @ranza/integrations. Logs every
                                 delivery that reached a final state, with ids
                                 and a code and never an address or a body
    webhook-key-rotation.service.ts  every five minutes: rewrites secrets stored
                                 under an older key. Logs counts only, never a
                                 secret, a key or a ciphertext
    tokens.ts                    injection tokens
```

`subscriptions.ts` landed empty on purpose: the lease, the idempotency and the
retry schedule were proved on their own before any handler, so the machinery
underneath was never taken on trust. The handlers since are each one event
mapped onto one database function — its comment lists them.

## Adding a job

1. Decide it is actually asynchronous —
   [ADR 0020](../../docs/adr/0020-sync-inside-the-transaction-or-async-through-the-outbox.md)
   has the two questions. A slow transaction is a performance problem, not an
   argument for an event.
2. Publish with `publishWithin(tx, …)` in the transaction that produced the fact.
3. Add a subscription whose `handle` calls one module `...Within(tx, …)`
   function. Name the consumer once and never rename it: `outbox.deliveries` is
   keyed on that name.
4. Grant `ranza_worker` exactly the tables and columns that handler writes, with
   its own policy scoped `to ranza_worker` carrying the commercial gates. The
   default for the worker on a new table is nothing at all, which is the friction
   that makes step 4 deliberate.
5. Make the handler idempotent beyond the delivery table. Delivery is at least
   once; a charge posted by a job needs a unique source key, not an assumption.

## Shutdown

`SIGTERM` stops it claiming and lets the current pass finish. Without that, every
deploy kills a pass mid-flight and each claimed event waits out its full lease
before another worker may take it.
