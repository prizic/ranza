# Preparing a Supabase project for Ranza

Supabase is used only as managed PostgreSQL (ADR 0002). None of its auth,
PostgREST, storage or realtime features are used, so nothing here depends on a
Supabase-specific API.

## The part that matters

**Supabase's `postgres` role has `BYPASSRLS = true`.** It is not a superuser, but
that flag alone is enough to switch off every policy. Connecting the application
as `postgres` produces a system that looks like it works and silently serves one
Organization's rows to another.

`tests/integration/tenant-isolation.test.ts` detects this. Pointed at `postgres`
it fails all four assertions; pointed at `ranza_app` it passes.

## Steps

1. **Find the region.** Every regional pooler hostname resolves in DNS whether or
   not it hosts your project, so DNS cannot tell you. Authenticate instead — the
   wrong region returns `FATAL: (ENOTFOUND) tenant/user postgres.<ref> not found`.

2. **Use the pooler for both connections.** The direct host
   `db.<ref>.supabase.co` is IPv6-only; `psql` reports "could not translate host
   name" on an IPv4-only path even though the AAAA record exists.

   | Purpose                                      | Port                   | Role                        |
   | -------------------------------------------- | ---------------------- | --------------------------- |
   | Runtime (`DATABASE_URL`)                     | 6543, transaction mode | `ranza_app.<ref>`           |
   | Worker (`WORKER_DATABASE_URL`)               | 6543, transaction mode | `ranza_worker.<ref>`        |
   | Control Plane (`CONTROL_PLANE_DATABASE_URL`) | 6543, transaction mode | `ranza_control_plane.<ref>` |
   | Migrations (`DIRECT_URL`)                    | 5432, session mode     | `postgres.<ref>`            |

   Append `?pgbouncer=true&connection_limit=1` to the runtime URL. Transaction
   mode cannot use prepared statements.

3. **Apply the migration** with the session connection.

4. **Give the four application roles passwords.** The migrations create
   `ranza_app`, `ranza_auth`, `ranza_worker` and `ranza_control_plane` without
   one, because each environment supplies its own:

   ```sql
   alter role ranza_app    with login password '<generated>';
   alter role ranza_auth   with login password '<generated>';
   alter role ranza_worker with login password '<generated>';
   alter role ranza_control_plane with login password '<generated>';
   ```

   Verify `rolsuper` and `rolbypassrls` are false on all four:

   ```sql
   select rolname, rolcanlogin, rolsuper, rolbypassrls
   from pg_roles where rolname in
     ('ranza_app', 'ranza_auth', 'ranza_worker', 'ranza_control_plane');
   ```

   They are separate on purpose. `ranza_auth` reaches the credential tables;
   `ranza_app` is the tenant query path and is granted nothing there, so a defect
   in application queries cannot read password hashes or session tokens;
   `ranza_worker` reaches the outbox and whatever a handler was explicitly
   granted, and is granted no execute on `app.set_request_context()` so it cannot
   impersonate a Staff Member ([ADR 0018](../adr/0018-the-worker-has-its-own-role-and-its-own-context.md)).
   `ranza_control_plane` is the Prizic Control Plane's and nobody else's: it is
   granted no table at all, and reaches the database only through the
   `control_plane.*` functions, each of which asks which operator is acting and
   writes an immutable audit record ([ADR 0070](../adr/0070-prizic-control-plane-and-audited-support-actions.md)).
   Confirm the separation actually holds rather than assuming the grants are
   right:

   ```sql
   -- as ranza_app, this must fail with "permission denied for table auth_account"
   select count(*) from public.auth_account;

   -- as ranza_worker, both of these must fail with "permission denied"
   select count(*) from public.folios;
   select app.set_request_context('00000000-0000-4000-8000-000000000000');

   -- as ranza_control_plane, every one of these must fail with "permission denied"
   select count(*) from public.auth_user;
   select count(*) from public.organizations;
   select count(*) from control_plane.operators;
   ```

   **The first Control Plane operator is added from outside the Control Plane**,
   by somebody holding `DIRECT_URL`, because nobody is an operator until a row
   says so and the Control Plane cannot add the first. Locally
   `pnpm db:seed:control-plane` does it; on a hosted database run the same two
   statements by hand — the person must already have signed in once, so that
   a `public.users` row exists — and write down who asked and why:

   ```sql
   insert into control_plane.operators (user_id, role)
   select id, 'platform_admin' from public.users where lower(email) = lower('<address>');
   ```

   That operator is then sent to enrol a second factor before anything else is
   reachable, in production unconditionally (ADR 0067, ADR 0070).

5. **Grant membership so tests can switch roles.** The pgTAP suites run
   `set local role ranza_app`, which `postgres` cannot do without membership
   because it is not a superuser here. **All three**, not two:

   ```sql
   grant ranza_app to postgres;
   grant ranza_worker to postgres;
   grant ranza_auth to postgres;
   grant ranza_control_plane to postgres;
   ```

   `ranza_auth` was missing here until 2026-09-19, and the manner it hid in is
   the part worth keeping. Creating a role as `postgres` leaves an automatic
   membership behind — granted by `supabase_admin`, with `inherit_option` and
   **`set_option` both false**. So `pg_auth_members` shows `postgres` as a
   member of all three and `\du` shows nothing amiss, while the role cannot
   actually be entered: `set role ranza_auth` is refused, because membership
   without `SET` is not membership you can use. Two of the three had a real grant on top of that; the credential role
   did not, and no local database has the shape, because locally `ranza` owns
   the cluster.

   It surfaced the first time a suite that switches into `ranza_auth` was run
   against the hosted database — `insert_grants.test.sql`, whose `ranza_app`
   half had already passed there. Check `set_option`, not membership:

   ```sql
   select r.rolname, m.rolname as member, am.inherit_option, am.set_option
     from pg_auth_members am
     join pg_roles r on r.oid = am.roleid
     join pg_roles m on m.oid = am.member
    where r.rolname in ('ranza_app', 'ranza_auth', 'ranza_worker', 'ranza_control_plane');
   ```

## Verifying

```sh
pnpm db:test          # pgTAP, uses DIRECT_URL
pnpm test:integration # uses all four connection strings
```

Five connection strings are needed, one per role: `DATABASE_URL` for the tenant
query path as `ranza_app`, `DIRECT_URL` for migrations as `postgres`,
`AUTH_DATABASE_URL` for credentials as `ranza_auth`, `WORKER_DATABASE_URL` for
the background worker as `ranza_worker`, and `CONTROL_PLANE_DATABASE_URL` for
the Prizic Control Plane as `ranza_control_plane`. The Control Plane, like the
worker, refuses to start if its URL equals `DIRECT_URL` or the role behind it is
a superuser, carries `BYPASSRLS` or owns a table. The worker refuses to start if the
last of those turns out to equal `DIRECT_URL`, or if the role behind it is a
superuser, carries `BYPASSRLS`, or owns a table — a URL cannot say any of that,
so it is asked of `pg_roles` at boot.

Then prove the guard still works by pointing `DATABASE_URL` at the `postgres`
role: all four integration assertions must fail. A tenant-isolation test that has
never been seen to fail is not evidence of anything.

## How each thing gets its connection string

Three separate mechanisms, and confusing them is what produced a dev server
answering "DATABASE_URL must be set" on every route while `.env` plainly had
one.

| What                                             | Reads                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `pnpm dev` — workspace, worker, portal           | `.env.development`, committed, localhost only                                              |
| `pnpm db:migrate`, `db:test`, `test:integration` | `.env`, which is yours and is where a hosted project goes                                  |
| `pnpm test:browser`                              | neither — `playwright.config.ts` passes `env:` explicitly and refuses a non-local database |

`.env.development` is loaded by `scripts/dev.mjs` before turbo starts, because
two things were both true and each alone was enough to break it. Turbo 2 runs in
strict env mode and forwarded none of these to the tasks it launched — `turbo
run dev --dry=json` reported `env: []` and `passThroughEnv: null`. And nothing
loaded a `.env` for them anyway: Next reads one from the application directory
rather than the repository root, and the worker reads `process.env` directly.
`turbo.json` now declares `globalPassThroughEnv` so they are forwarded, and
`scripts/dev.mjs` puts them there to forward.

It never overwrites a variable that is already set. To point a dev server at a
hosted database, export the variable — what you exported wins, there is no file
to edit, and so there is nothing to remember to change back.

## When a migration fails halfway

`prisma migrate deploy` records a start and a finish. A migration that errors
leaves a row with `started_at` set and `finished_at` null, and every later
`deploy` then refuses with **P3009** rather than applying anything — including
migrations with nothing to do with the failure.

The documented repair is `prisma migrate resolve --rolled-back <name>`. It does
not always target the row you mean. Locally, after a migration had failed once
and then succeeded, `resolve --rolled-back` marked the **already rolled-back**
row a second time and left the applied one untouched, so the next `deploy`
reported "No pending migrations to apply" against a database that was missing
the object it should have created. Check what actually changed before trusting
it:

```sql
select migration_name, started_at, finished_at, rolled_back_at
from _prisma_migrations
where migration_name = '<name>';
```

If the ledger and the database still disagree, the rows for that one migration
can be removed — `delete from _prisma_migrations where migration_name =
'<name>'` — and the migration re-applied with `pnpm db:migrate`, which also
rewrites its checksum.

**Locally that is an annoyance. On the hosted database it is production
surgery** — take a backup first, do it in a transaction, and expect to explain
it.

The prevention is the rule that already exists and is worth restating: **an
applied migration is never edited, comments included.** A comment-only edit
changes the checksum, and once file and ledger disagree there, a later real edit
hides in the same divergence. When the reasoning inside a migration turns out to
be wrong, correct it in the feature's `edge-cases.csv` row and in the code
comment beside the thing it describes. When the migration's own SQL must change,
the tool is a new migration written so that applying it anywhere is safe — see
`20260916000700_audit_append_only_trigger`.
