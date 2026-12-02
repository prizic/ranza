# Deploying Ranza

Everything here builds and runs the hosted environment described in
[`docs/runbooks/hetzner-staging.md`](../docs/runbooks/hetzner-staging.md).
That runbook is the operational side — the host, the first-time setup, how to
sign in, what to check when something is wrong. This directory is the
mechanism.

|                      |                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dockerfile`         | One build stage, then six targets: `migrate`, `workspace`, `portal`, `storefront`, `control-plane`, `worker`. Build context is the repository root |
| `docker-compose.yml` | The environment: PostgreSQL, the one-shot migration, the applications and the worker, with Traefik labels for the host's reverse proxy             |
| `.env.example`       | Every value the compose file needs. The real file lives at `/opt/apps/ranza/.env` on the host, outside the source tree, and is never committed     |
| `push.sh`            | From a developer's machine: ships the commit at `HEAD` to the host and runs `apply.sh` there                                                       |
| `apply.sh`           | On the host: build, migrate, set the runtime role passwords, start, verify                                                                         |
| `backup.sh`          | On the host: a custom-format `pg_dump`, its checksum and a row-count manifest, pruned to the newest `BACKUP_KEEP`                                  |
| `restore-verify.sh`  | On the host: restores a backup into a temporary database and asserts what a restore must preserve, then drops it                                   |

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
is set in the host's `.env` (ADR 0085). The compose file hands the same value to
the workspace, which seals a secret, and to the worker, which opens it to sign a
delivery; a worker without it sends nothing for an encrypted secret and records
`secret_unreadable`. There is no rotation yet: changing the key means
registering each endpoint's secret again.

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

## Backups, and operating it

[`docs/runbooks/production-operations.md`](../docs/runbooks/production-operations.md)
is the page for `backup.sh` and `restore-verify.sh`, the readiness probes the
containers' healthchecks now ask, reading the logs, dead letters, rotating a
secret, and what a deploy looks like from the outside.
