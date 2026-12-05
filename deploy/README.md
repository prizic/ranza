# Deploying Ranza

Everything here builds and runs the hosted environment described in
[`docs/runbooks/hetzner-staging.md`](../docs/runbooks/hetzner-staging.md).
That runbook is the operational side — the host, the first-time setup, how to
sign in, what to check when something is wrong. This directory is the
mechanism.

|                           |                                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dockerfile`              | One build stage, then six targets: `migrate`, `workspace`, `portal`, `storefront`, `control-plane`, `worker`. Build context is the repository root |
| `docker-compose.yml`      | The environment: PostgreSQL, the one-shot migration, the applications and the worker, with Traefik labels for the host's reverse proxy             |
| `.env.example`            | Every value the compose file needs. The real file lives at `/opt/apps/ranza/.env` on the host, outside the source tree, and is never committed     |
| `push.sh`                 | From a developer's machine: ships the commit at `HEAD` to the host and runs `apply.sh` there                                                       |
| `apply.sh`                | On the host: build, migrate, set the runtime role passwords, start, verify                                                                         |
| `backup.sh`               | On the host: a custom-format `pg_dump`, its checksum and a row-count manifest, pruned to the newest `BACKUP_KEEP`                                  |
| `restore-verify.sh`       | On the host: restores a backup into a temporary database and asserts what a restore must preserve, then drops it                                   |
| `docker-compose.prod.yml` | The dedicated production host: PgBouncer, two replicas of each public application, hardening. Beside the staging file, not instead of it           |
| `.env.prod.example`       | Every value `docker-compose.prod.yml` needs, and the four DNS names to create first                                                                |
| `pgbouncer/`              | PgBouncer's settings, the connection budget, the userlist template and `render-userlist.sh` ([README](pgbouncer/README.md))                        |
| `rollout.sh`              | On the production host: replaces replicas without a moment when none can serve                                                                     |
| `backup-offhost.sh`       | On the production host: backup, `age` encryption with a public key, upload to S3-compatible storage or rclone, size confirmed, failure alerted     |
| `restore-verify-cron.sh`  | Weekly drill: restores the newest (off-host, if configured) backup into a disposable container, runs the assertions and the pgTAP suites           |
| `post-deploy-verify.sh`   | After a deploy: `/api/health` and `/api/ready` on every host, and the pgTAP suites against the database                                            |
| `sre.env.example`         | Settings for the three scripts above and their timers; lives at `/opt/apps/ranza/sre.env`                                                          |
| `sre-lib.sh`              | Sourced by those scripts: the JSON alert and the textfile metrics                                                                                  |
| `systemd/`                | `ranza-backup-offhost` (daily) and `ranza-restore-verify` (weekly) service and timer units                                                         |
| `observability/`          | Vector log shipping with credential scrubbing, and the Prometheus alert rules ([README](observability/README.md))                                  |

## Deploying

```sh
deploy/push.sh
```

That is the whole procedure. `push.sh` sends a `git archive` of `HEAD` — never
the working tree, so what runs is a commit somebody can `git show` — and
`apply.sh` refuses to report success until the workspace, the portal and the
storefront answer `/api/ready` over HTTPS — which means their database roles
answered a query — and the worker has survived its own boot checks. The
storefront needs `STOREFRONT_HOST` in the host's `.env` (see `.env.example`);
the compose file refuses to start without it. It is given `ranza_app` alone: no
credential role and no auth secret.

Webhook signing secrets are encrypted at rest when `WEBHOOK_ENCRYPTION_KEY_V1`
is set in the host's `.env` (ADR 0085). The compose file hands the same values to
the workspace, which seals a secret, and to the worker, which opens it to sign a
delivery; a worker without the key a secret names sends nothing for it and
records `secret_unreadable`. A key is rotated by adding `WEBHOOK_ENCRYPTION_KEY_V2`
and then pointing `WEBHOOK_ENCRYPTION_KEY_CURRENT` at it: the worker rewrites
every secret stored under an older key (ADR 0086). The order matters and is in
`.env.example`.

Payment gateway credentials (ADR 0084) use `PAYMENTS_ENCRYPTION_KEY_V1` (and
optional `V2` + `PAYMENTS_ENCRYPTION_KEY_CURRENT`) on the workspace, alongside
`WORKER_DATABASE_URL` so incoming Stripe and iyzico webhook deliveries run
under `ranza_worker`. Transactional email (`RESEND_API_KEY`, `EMAIL_FROM`),
worker SMS (`SMS_PROVIDER`, `NETGSM_*` or `TWILIO_*`) and S3-compatible object
storage (`FILES_STORAGE_DRIVER`, `FILES_S3_*`) are all forwarded as optional
values from `/opt/apps/ranza/.env` and start cleanly when blank.

The Prizic Control Plane (ADR 0070) is a sixth service and is off until the
host's `.env` sets `COMPOSE_PROFILES=control-plane`, `CONTROL_PLANE_HOST` and
`RANZA_CONTROL_PLANE_PASSWORD`. `apply.sh` then sets its role's password and
refuses to report success until its `/api/ready` answers too. A host without
those three is deployed exactly as before.

`pnpm check` must pass before the commit exists, as always. Nothing here
re-runs it.

## What the image is

Both Next.js applications build with `output: "standalone"` (their
`next.config.ts`), so each runtime image holds `server.js` and only the
`node_modules` the build traced — not the workspace. The worker is the esbuild
bundle `apps/worker` already produces, plus `@prisma/client` — the only one of
its externals it actually imports.
The `Dockerfile` says why each stage looks the way it does; the short version
is that every stage is database-free, because composition roots build their
clients on first use.

## Roles and secrets

The four connection strings the compose file assembles are the four roles the
migrations create — see [`docs/runbooks/supabase-setup.md`](../docs/runbooks/supabase-setup.md)
for why they are separate and what each one is granted. The migrations create
the three runtime roles without a password; `apply.sh` sets those from `.env`
on every deploy, so rotating one is editing `.env` and deploying.

`DIRECT_URL`, the owner connection, is given to the `migrate` service and to
nothing else. The applications refuse to start when `DATABASE_URL` equals it;
not handing it to them at all is the stronger version of that check.

## The production host

`docker-compose.prod.yml` is not a rewrite of the staging file; both are kept. It
differs in four ways, each with its reason in the file: every database connection
goes through PgBouncer in transaction mode so several replicas fit inside
`max_connections=100`; the public applications have no `container_name`, so a
second replica can exist and Traefik shares load between the healthy ones;
`DIRECT_URL` reaches `migrate` alone and names the database, never the pooler;
and the services drop privileges they do not need. `rollout.sh` is what makes a
deploy rolling: `docker compose up -d` recreates every replica together.

Use it with `COMPOSE_FILE=docker-compose.prod.yml`, which `backup.sh`,
`restore-verify.sh` and `apply.sh` also honour. The procedure, the timers and
what was and was not exercised are in
[`docs/runbooks/production-operations.md`](../docs/runbooks/production-operations.md#the-production-host).

Two checks guard it before it runs: `pnpm check:migrations` (CI) refuses a
migration after `20260916025000` that drops or renames what the running version
reads, because during a rolling deploy two versions share one schema; and
`tests/unit/deploy-prod-compose.test.ts` fails if the replica counts, the
healthchecks, the grace periods, the variable list or the connection budget stop
adding up.

## Backups, and operating it

[`docs/runbooks/production-operations.md`](../docs/runbooks/production-operations.md)
is the page for `backup.sh` and `restore-verify.sh`, the readiness probes the
containers' healthchecks now ask, reading the logs, dead letters, rotating a
secret, and what a deploy looks like from the outside.
