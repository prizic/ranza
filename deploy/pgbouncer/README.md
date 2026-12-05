# PgBouncer for the production host

`deploy/docker-compose.prod.yml` runs every runtime connection through one
PgBouncer in **transaction pooling** mode. This directory is its configuration.

| File                   | What it is                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `pgbouncer.ini`        | The pool settings and the connection budget, mounted read-only                                         |
| `userlist.txt.example` | A template. The real `userlist.txt` is rendered on the host and never lives in the source tree         |
| `render-userlist.sh`   | Writes `/opt/apps/ranza/pgbouncer/userlist.txt` from the four role passwords in `/opt/apps/ranza/.env` |

## Why a pooler, and what it costs

Two replicas of the Workspace, the Portal and the storefront, a worker and the
Control Plane each hold their own pool of up to 20 connections. Added up that is
more than PostgreSQL's `max_connections=100`, and it grows with every replica.
PgBouncer holds the real connections and lends one to a client for the length of
one transaction, so the total PostgreSQL sees is `max_db_connections` however
many replicas exist.

The budget, which `tests/unit/deploy-prod-compose.test.ts` checks:

| Number                       | Value | Why                                                                     |
| ---------------------------- | ----- | ----------------------------------------------------------------------- |
| PostgreSQL `max_connections` | 100   | Set explicitly on the `db` service                                      |
| `max_db_connections`         | 80    | Everything through PgBouncer, at most                                   |
| `default_pool_size`          | 20    | Per role. Four roles pool separately, so 4 × 20 = 80                    |
| Left for direct connections  | 20    | `migrate`, `backup.sh`, restore drills, `post-deploy-verify.sh`, `psql` |

Transaction pooling is safe here because each tenant query sets the acting user
with a transaction-local setting (`packages/db/src/context.ts`) and every
advisory lock in the code is `pg_advisory_xact_lock`. Session state of any other
kind does not survive a pooler: no plain `SET`, no session-level advisory locks,
no `LISTEN`. Do not add one.

The cost is one more hop and one more process in front of every query. If
PgBouncer is down the applications are unready (`/api/ready` fails), which is the
right answer.

## `?pgbouncer=true` is not used

That parameter configures Prisma's own query engine. This repository uses the
`@prisma/adapter-pg` driver adapter, whose source has no reference to it, so on
these connection strings it would do nothing. The adapter sends unnamed
statements, which a transaction pooler handles;
`max_prepared_statements = 200` covers a named one if a caller ever adds one.
`DIRECT_URL`, used by `migrate` alone, names `db:5432` and never passes through
PgBouncer: it runs DDL.

## Statement timeout

`packages/db/src/client.ts` sends `statement_timeout=30000` as a connection
parameter. PgBouncer refuses a parameter it does not know
(`unsupported startup parameter: statement_timeout`, reproduced against
PgBouncer 1.25.2), so `pgbouncer.ini` lists it in `ignore_startup_parameters`.
That makes it a no-op, so the limit has to live on the roles. Once, on the
production database, as the owner:

```sql
alter role ranza_app           set statement_timeout = '30s';
alter role ranza_auth          set statement_timeout = '30s';
alter role ranza_worker        set statement_timeout = '30s';
alter role ranza_control_plane set statement_timeout = '30s';
```

This is role configuration, not a migration, and it survives restarts. Until it
is done, `query_timeout = 35` in `pgbouncer.ini` is the backstop: a query past it
is cancelled and its client dropped.

## First start, and rotating a password

```sh
deploy/pgbouncer/render-userlist.sh                  # reads /opt/apps/ranza/.env
```

After changing a role password in `.env`: run `deploy/apply.sh` (it sets the role
in the database), then `render-userlist.sh`, then
`docker compose kill -s HUP pgbouncer`. A reload keeps existing clients; a client
that opens a connection between the two steps fails to authenticate, so do them
back to back.

The userlist holds plain-text passwords because PgBouncer must log in to
PostgreSQL as each role while it authenticates its own clients with SCRAM. They
are no more exposed than the same passwords in `.env`, on the same host: the
file is mode 0644 inside a root-only 0700 directory.

## Looking inside

There is no admin console (`admin_users` is empty). To see pool use, count
connections from PostgreSQL instead:

```sql
select usename, count(*) from pg_stat_activity group by 1 order by 2 desc;
```
