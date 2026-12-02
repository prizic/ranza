# 0066. A process reports itself in structured lines and answers a readiness probe

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0006](0006-modules-take-dependencies-by-injection.md),
[ADR 0016](0016-a-long-running-process-is-a-worker-not-a-second-backend.md),
[ADR 0017](0017-cross-module-facts-travel-through-a-transactional-outbox.md) and
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md).

## Context

Ranza has three processes, two of them serving people, and until now each
reported on itself in its own way. The request hosts wrote `console.error` with
a free-text name and a loose object; the worker wrote Nest's plain-text lines;
`@ranza/observability` was seven lines returning `{ status: "ok" }` and nothing
imported it. Four things followed, each of which has already cost, or would
cost, an incident:

- **A failure could not be followed.** An error screen shows a person a
  reference, and the log held it, but a request that crossed a redirect, a
  server action and an API route left lines that nothing joined.
- **"Up" meant "something answered".** The deploy and the container healthcheck
  asked `/api/auth/ok`, which answers without touching a database. A host whose
  database role had lost its password was healthy by every check Docker made.
- **A queue could lose work and look fine.** An outbox event that exhausts its
  attempts is left dead, never deleted, and read by nothing. Every other line in
  the log stays green while it sits there.
- **Nothing proved a backup could be restored,** and nothing stopped the
  database pool from waiting forever on a connection, or a statement from running
  forever once it had one.

The constraint that shapes the answer is ADR 0006: a package receives what it
needs and never reads the environment. Observability is the package most
tempted to, because a log level feels like ambient configuration.

## Decision

- **`@ranza/observability` is a library the host configures.** It holds a JSON
  logger, an in-process metrics registry, a readiness check, a request-id
  resolver and the redaction they share. It reads no environment: the host
  decides the level and the sink and passes them in, and each host's composition
  root (or, for the request hosts, `src/server/telemetry.ts`) is where that
  happens. It sits below every module and imports none.
- **A log line is one JSON object**: `timestamp`, `level`, `service`, `event`,
  and where they apply `requestId`, `operation`, `durationMs`, `meta` and
  `error`. Events are named `noun.verb` (`readiness.check_failed`,
  `outbox.events_dead`); failure is an event, not an absence of one.
- **Redaction is by key and by value, strictly, at the logger.** A key naming a
  password, token, secret, authorization, cookie, API key, document number,
  card, `ssn` or Turkish identity number is replaced with `[REDACTED]` whatever
  its type; credentials inside URLs and bearer tokens inside strings are
  scrubbed; an email keeps its local part only. Callers are not trusted to have
  done it, because the logger is the one place that sees every line.
- **A request is named at the proxy.** Both `proxy.ts` files give every request
  an `x-request-id`, repeating a caller's only when it is safe to put in a log
  line and a header, and set it on the request the server sees and on the
  response, redirects included. Both matchers now include `/api`, which each
  proxy names and otherwise leaves alone.
- **Two probes, answering different questions.** `GET /api/health` is liveness:
  it touches nothing and answers 200. `GET /api/ready` is readiness: it runs
  `SELECT 1` as `ranza_app` and as `ranza_auth`, each under a five second limit,
  and answers 200 or 503. Both are `no-store`. The readiness report carries a
  classification of a failure (`timeout`, `failed:ECONNREFUSED`), never a driver
  message, a role name or a query; the detail goes to the host's own log under
  the request id. The probe reaches the database only through `src/server/`,
  as the funnel rule requires.
- **The container healthcheck and the deploy ask readiness.** An instance that
  cannot reach its database is unhealthy, which takes it out of Traefik's
  rotation, and is not restarted: a restart does not fix a database.
- **The worker reports like the hosts do, and says it is alive.** Every pass is
  a unit with a correlation id, a duration and an outcome; a failed pass is
  logged and counted and does not take the process down. A heartbeat is written
  every minute, with uptime, memory, the metrics snapshot and the number of dead
  letters, and is written at `error` while that number is above zero.
- **A dead letter is visible and replayable.** The outbox dispatcher gains
  `countDeadLetters`, `listDeadLetters` (without payloads) and
  `replayDeadLetter`. Replay touches only the dispatch columns the worker already
  holds a grant on, and only an event that is dead and was never delivered;
  consumers stay idempotent on `(consumer, event_id)`, so a consumer that had
  already succeeded is skipped. Retry delays are spread by a quarter either way
  so events that failed together do not retry together.
- **A connection pool has limits.** `createPrismaClient(url, options?)` bounds
  the pool (20 connections, 30 seconds idle, 10 seconds to obtain one) and the
  server enforces a 30 second statement timeout, sent as a connection
  parameter. A caller passing nothing gets the defaults; a host behind a
  transaction-mode pooler that refuses startup parameters passes `0`.
- **Processes say how they die and release what they hold.** The request hosts
  log an unhandled rejection and an uncaught exception without changing Next's
  policy of carrying on, and, when the deploy sets `NEXT_MANUAL_SIG_HANDLE`,
  close both database pools on SIGTERM before exiting. The worker does the same
  and exits non-zero on an uncaught exception.
- **Both hosts send security headers** (`nosniff`, `DENY`, a strict referrer
  policy, a permissions policy, HSTS in production) and a Content-Security-Policy
  of `'self'` throughout, with the two exceptions Next needs below, and both link
  a web manifest.
- **A backup is taken, and proven by restoring it.** `deploy/backup.sh` writes a
  custom-format dump, its SHA-256 and a manifest of row counts for the
  append-only tables, and prunes by count. `deploy/restore-verify.sh` restores
  into a temporary database that it always drops, and asserts what a restore must
  preserve: every migration finished, every key validated, row-level security on
  for every table with an `organization_id`, the runtime roles ordinary and their
  grants intact, and the append-only tables still append-only and no smaller than
  when the backup began.
- **The integration suites run in CI.** They were only ever run by hand, which
  is how a deploy-only fault can pass every check CI makes.

## What this does not do, and what it costs

- **Nothing collects the metrics.** The registry is read by the heartbeat and
  by nothing else: there is no scrape endpoint, deliberately, because a route
  that serves counters is a route that needs an authorization decision this
  decision does not make. Request counts and latencies are recorded for the
  probes and failed requests are counted; a latency histogram for every route
  waits on a collector, which a reverse proxy already provides for the cost of
  turning it on.
- **Nothing alerts.** A dead letter is an `error` heartbeat, which is only as
  good as whoever is reading the log. Wiring it to the notifier is the next
  step and is not taken here.
- **`script-src` and `style-src` allow `'unsafe-inline'`.** The App Router
  streams its payload in inline scripts and a brand colour reaches the page as an
  inline style. A nonce would remove the first and would make every page dynamic,
  which the statically rendered ones do not survive. `'unsafe-eval'` is allowed
  in development only.
- **`countDeadLetters` scans.** `outbox.events` has no index on `dead_at`, so the
  once-a-minute count reads the table. It is cheap now and will not be at a few
  million rows; a partial index on `dead_at` is a migration, which this decision
  does not carry, and is owed before the table is large.
- **The pools add up.** Each process may hold 20 connections per client: the
  Workspace and the Portal two clients each and the worker one is 100 at the
  ceiling, which is PostgreSQL's default `max_connections`. They are ceilings, not
  reservations, and idle connections close after 30 seconds, but a host that sees
  sustained load should pass smaller numbers or raise the limit.
- **Backups on the host protect against mistakes, not against losing the host.**
  The runbook says to copy them off it. The restore drill runs beside the live
  database unless pointed elsewhere, and costs disk and I/O while it runs.
- **This is not zero-downtime deployment.** One replica of each service is
  recreated in place. Readiness gating means traffic reaches the new instance
  only once it is ready; it does not mean the old one stays up meanwhile.

## Alternatives considered

- **A logging framework** (pino, winston). A dependency to do what two hundred
  lines do, with redaction that is opt-in by path rather than by key name, and
  with its own idea of how it is configured. Rejected on the same ground as every
  other package that would read the environment.
- **A `/metrics` endpoint now.** Rejected above: it is an authorization decision
  smuggled in as an observability one.
- **Liveness and readiness as one probe.** Rejected: one that fails on a database
  outage restarts a healthy process into a worse state, and one that does not
  cannot gate a deploy.
- **`pg_dumpall` for backups.** It takes the roles as well, which is attractive,
  and also takes every other database on the cluster. The roles are created by the
  migrations and given their passwords by `apply.sh`, so they are rebuilt rather
  than restored.
