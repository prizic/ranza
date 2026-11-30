# Operating Ranza in production

What a person on call needs: whether it is up, what it is saying, how to take
and prove a backup, what to do with an event that was given up on, how to rotate
a secret, and what a deploy should look like from the outside. The mechanism is
[`deploy/`](../../deploy/README.md); the hosted environment it describes is
[`hetzner-staging.md`](hetzner-staging.md). Where this page and a script
disagree, the script is what runs.

The decision behind most of this is
[ADR 0066](../adr/0066-structured-observability-and-readiness-probes.md), which
is **proposed**, not accepted.

## What there is to look at

| Question                   | Where it is answered                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is the process running?    | `GET /api/health` on the Workspace, the Portal and the Control Plane: 200, never touches a database                                                 |
| Can it serve?              | `GET /api/ready`: 200 when `ranza_app` and `ranza_auth` both answer, 503 when not (the Control Plane probes `ranza_control_plane` and `ranza_auth`) |
| Is the worker alive?       | A `worker.heartbeat` line every minute. None for three minutes is a worker that is down                                                             |
| Is any work being lost?    | The heartbeat's `deadLetters`. Above zero it is written at `error`                                                                                  |
| What failed, and for whom? | `request.failed` and the other `level":"error"` lines, joined by `requestId`                                                                        |

Both probes answer `Cache-Control: no-store` and carry an `x-request-id`.

### Readiness

```sh
curl -sS https://ranza.46-225-168-54.nip.io/api/ready
```

```json
{
  "status": "unhealthy",
  "application": "operator-workspace",
  "timestamp": "2026-11-30T12:00:00.000Z",
  "checks": {
    "tenantDb": { "ok": false, "latencyMs": 5001, "error": "timeout" },
    "authDb": { "ok": true, "latencyMs": 3 }
  }
}
```

`error` is a classification and never a message: `timeout`, or `failed:` and a
driver or SQLSTATE code (`failed:ECONNREFUSED`, `failed:28P01` for a wrong
password). The detail is in the application's own log, as a
`readiness.check_failed` line with the same `requestId` as the response.

The container healthcheck asks readiness, so a host that cannot reach its
database goes `unhealthy`, which takes it out of Traefik's rotation. It is not
restarted, because a restart does not fix a database. Point an external monitor
at `/api/ready` on both hosts and alert on anything but 200; the container
healthcheck sees the host from inside, and an external one sees what a person
sees.

### Logs

Every line is one JSON object on standard output or error:

```json
{
  "timestamp": "…",
  "level": "error",
  "service": "operator-workspace",
  "event": "request.failed",
  "requestId": "…",
  "operation": "GET /[locale]/today",
  "meta": { "digest": "4242", "path": "/tr/today" },
  "error": { "name": "Error", "message": "…", "stack": "…" }
}
```

```sh
docker logs ranza-workspace --since 1h 2>&1 | jq -c 'select(.level == "error")'
docker logs ranza-workspace 2>&1 | jq -c 'select(.requestId == "<id from the x-request-id response header>")'
docker logs ranza-workspace 2>&1 | jq -c 'select(.meta.digest == "<reference the error screen showed>")'
docker logs ranza-control-plane --since 1h 2>&1 | jq -c 'select(.event | startswith("operator."))'
docker logs ranza-worker --since 10m 2>&1 | jq -c 'select(.event == "worker.heartbeat")'
```

A person who closes the tab while a page is still streaming is `request.aborted` at `info` and counted apart from failures, so `level == "error"` is faults and not navigation.

`LOG_LEVEL` (`debug`, `info`, `warn`, `error`, `silent`; default `info`) is read
from the environment file. A value that is not a level is ignored, not refused.

Passwords, tokens, secrets, cookies, authorization headers, API keys, document
numbers, card numbers and Turkish identity numbers are replaced with
`[REDACTED]` by the logger, whatever key they arrive under. An email keeps its
local part only. If one of them ever turns up in a log, that is a bug in the
redaction and not a reason to have logged less: fix `packages/observability`.

## Backups

```sh
deploy/backup.sh
```

On the host, from the source tree. It writes `ranza-<UTC timestamp>.dump` (a
custom-format `pg_dump`), `.dump.sha256` and `.counts` into
`/opt/apps/ranza/backups`, mode 0600 in a 0700 directory, and prunes all but the
newest `BACKUP_KEEP` (default 14). It confirms `pg_restore` can read what it
wrote and keeps nothing if it cannot. A backup holds every Organization's data,
personal data included: treat the directory like the database.

Schedule it. A daily run from cron on the host:

```cron
15 3 * * *  /opt/apps/ranza/src/deploy/backup.sh >> /var/log/ranza-backup.log 2>&1
```

**Copy the directory off the host.** A backup on the machine that holds the
database survives a bad migration and a deleted table. It does not survive
losing the machine. This repository does not do the copy, because where it goes
is a decision about who may hold the data; until it exists, the recovery
guarantee is only against mistakes.

Take one by hand immediately before any deploy that carries a migration.

## Proving a backup restores

```sh
deploy/restore-verify.sh                       # the newest
deploy/restore-verify.sh /opt/apps/ranza/backups/ranza-20261130T031500Z.dump
```

It restores into a database it creates beside the live one, named
`ranza_restore_check_…`, never over it, and drops it afterwards whatever
happened. It asserts that:

- the checksum matches;
- every migration finished;
- every key constraint is validated;
- row-level security is on for every table with an `organization_id`;
- `ranza_app`, `ranza_auth` and `ranza_worker` are neither superuser nor
  `BYPASSRLS`, and the grants that bound them survived: `ranza_app` cannot read
  the outbox and `ranza_worker` can. A dump that restores without its grants
  gives a database that works and enforces nothing;
- the append-only tables (found by their triggers, not by a list) are still
  append-only, and hold at least the rows they held when the backup began.

Run it weekly, and after any change to how backups are taken. A drill that has
never been run is not a backup. It costs disk and I/O proportional to the size
of the database, on the same host, so run it off-peak. To run it elsewhere, copy
a dump (with its `.sha256` and `.counts`) to a machine with a disposable
PostgreSQL container and set `RESTORE_CONTAINER=<its name>`.

## Restoring for real

This loses everything written since the backup. Say so to whoever owns the
decision before starting.

1. Stop what writes: `docker compose --env-file /opt/apps/ranza/.env stop workspace portal worker`.
2. Keep the damaged database, do not drop it. In `psql` as `ranza` on `postgres`:
   terminate its connections, then `alter database ranza rename to ranza_damaged_<date>`.
3. `create database ranza owner ranza`, then restore:
   `docker compose --env-file /opt/apps/ranza/.env exec -T db pg_restore -U ranza -d ranza --exit-on-error < <dump>`.
   On a new cluster the three runtime roles must exist first
   (`create role ranza_app login;` and likewise `ranza_auth`, `ranza_worker`);
   the next step gives them their passwords.
4. `deploy/apply.sh`. It applies any migration newer than the backup, sets the
   runtime role passwords, starts every service and refuses to report success
   until `/api/ready` answers on both hosts.
5. Check the outbox. Events delivered after the backup was taken are in the
   restored queue as undelivered, and their consumers' delivery rows are gone
   with them, so they run again. Consumers inside the database are idempotent on
   the event. A webhook goes out a second time, with the same `Idempotency-Key`.

## Dead letters

An outbox event that fails its attempts (eight) is left dead. It is never
deleted: it is the only evidence of what went wrong. The worker's heartbeat
reports how many there are, and is an `error` while there are any.

```sql
-- as the owner, from `docker compose … exec db psql -U ranza -d ranza`
select id, organization_id, event_type, attempts, last_error, occurred_at, dead_at
  from outbox.events
 where dead_at is not null and published_at is null
 order by dead_at;
```

For each one, decide by the cause in `last_error`, not by volume:

| Cause                                                      | Do                                                                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| A dependency was down and is back                          | Replay it                                                                                                |
| A bug in a consumer, now fixed and deployed                | Replay it, after the fix is live: replaying before it only kills the event again                         |
| The event refers to something that does not exist (poison) | Do not replay. Record why, in the ticket; leave it dead. A dead letter is not an error to be tidied away |

Replay is the statement `replayDeadLetter` in `@ranza/platform-outbox` runs, and
it is the only supported way to put one back:

```sql
update outbox.events
   set dead_at = null, attempts = 0, available_at = now(), claimed_until = null
 where id = '<event id>' and dead_at is not null and published_at is null;
```

The worker picks it up within two seconds. A consumer that had already succeeded
before the event died is skipped, not repeated. Replay one, watch it complete
(`published_at` set, heartbeat's `deadLetters` down by one), then the rest. There
is no screen or command for this yet; it is a statement, run by a person who has
read the cause.

## Rotating a secret

| Secret                                                               | How                                                                                                                                                | Effect                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `RANZA_APP_PASSWORD`, `RANZA_AUTH_PASSWORD`, `RANZA_WORKER_PASSWORD` | Edit `/opt/apps/ranza/.env`, then `deploy/apply.sh`. It runs `alter role … password` on every deploy                                               | A short restart of the service that uses it      |
| `POSTGRES_PASSWORD` (the owner)                                      | `alter role ranza password '…'` inside the database **first**, then edit `.env`, then deploy. Editing `.env` alone changes nothing in the database | `migrate` uses the new one                       |
| `BETTER_AUTH_SECRET`                                                 | Edit `.env`, deploy both applications together: they share it                                                                                      | **Every session ends.** Everybody signs in again |

Before rotating anything that stopped working, check for a lockout or expiry
first. Rotating a credential that was not the problem makes a second problem.
After any rotation, `GET /api/ready` on both hosts is the check: it fails with
`failed:28P01` when a role's password does not match.

## Connections

Each client holds up to 20 connections, closes idle ones after 30 seconds, waits
10 seconds for one, and the server cancels any statement over 30 seconds. The
Workspace and the Portal hold two clients each and the worker one, so the ceiling
is 100, which is PostgreSQL's default `max_connections`. They are ceilings. If
`remaining connection slots are reserved` appears in a log, lower a pool in the
composition root or raise `max_connections`; do not raise the statement timeout
to make a slow query succeed.

## A deploy, from the outside

This is **not** zero-downtime. There is one replica of each service and compose
recreates it in place; expect the Workspace and the Portal to be unavailable for
the seconds a container takes to start and become ready. What readiness gives is
that traffic reaches a new instance only once it can serve. A true zero-downtime
deploy needs two replicas behind Traefik, which is not built.

Before:

- `main` is green in CI, including the `database` job (pgTAP, integration, browser).
- `/api/ready` answers 200 on both hosts, and the worker heartbeat shows no dead
  letters. Do not deploy onto a problem you have not looked at.
- A migration in the release is **expand-only**: it adds, it does not remove or
  rename what the running version reads. The old version runs against the new
  schema for the length of the deploy, and again if you roll back.
- `deploy/backup.sh` has just run.

Deploy with `deploy/push.sh`. It stops, with the cause, if the migration fails,
if either host's `/api/ready` is not 200 within a minute, if a sign-in cannot
reach `ranza_auth`, or if the worker does not survive its boot checks.

After, for ten minutes:

- `jq 'select(.level == "error")'` on all three containers. Anything new is the
  deploy's until shown otherwise.
- The worker heartbeat arrives, and `deadLetters` has not moved.
- Sign in to the Workspace and open Today.

Rolling back is checking out the previous commit and deploying it. Migrations
are forward-only: a rollback past one that is not backward compatible is a
restore from the backup taken before it, with the loss that carries.
