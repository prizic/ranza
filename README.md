# Ranza

Ranza is a multilingual, modular, white-label accommodation and hospitality ERP
delivered as one multi-tenant SaaS platform. Organizations operate one or more
Properties and subscribe to capabilities through plans and Entitlements.

[`RANZA_PRODUCT_BLUEPRINT.md`](docs/RANZA_PRODUCT_BLUEPRINT.md) is the source of truth
for product scope, domain language, and architecture. Read it before planning or
changing anything here.

Contributors and AI agents should start with [`AGENTS.md`](AGENTS.md), which
covers the authority order, the enforced architecture rules, the security
invariants, and the vocabulary that must not regress to pilot terms.

## Status

This branch is a rebuild. The previous student-dormitory pilot is archived at the
`v0-pilot-archive` tag and its domain model does not carry forward — see
[`docs/adr/`](docs/adr) for the decisions that replaced it.

The **walking skeleton** stands: Organization, Property, identity and
entitlement enforcement proven end to end through `apps/operator-workspace`, in
Turkish, English and Arabic. Next is blueprint Phase 2 — Accommodation Units,
Reservations, Stays and Folios.

## Layout

```text
apps/                     separately deployable applications
  operator-workspace/     the main authenticated application
  storefront/             the public site: Property pages, direct booking, demo requests (port 3003)
  guest-portal/           where a Guest or Resident sees their own Stay
  control-plane/          Prizic personnel: provision and suspend Organizations, support, audit
  worker/                 everything that is not inside a request (NestJS, no HTTP)
packages/
  platform/               host-agnostic reusable modules (generic subdomains)
    audit/                what was done, by whom, and why
    outbox/               a fact that happened, for somebody else to react to
    notifications/        a message that is owed, and the record of sending it
    files/                a file's record, three object stores, and the checks that make a file the one stored
    tasks/                work one department asks of another, and the note one shift leaves the next
    inventory/            items, locations, and an immutable ledger of stock movements
    procurement/          suppliers, requisitions, purchase orders, goods receipts into stock, and matched supplier invoices
  ranza/                  Ranza domain modules (core domain)
    core/                 Organization, Property, membership, Entitlement reads
    accommodation/        Accommodation Units inside a Property
    housekeeping/         whether a room needs cleaning, and marking it
    maintenance/          problems reported and worked, and rooms out of order
    guests/               the people a Reservation and a Stay are for
    crm/                  corporate accounts, consent, segments, campaigns and guest feedback
    payments/             online card payments: gateways, encrypted keys, signed provider deliveries
    distribution/         rate plans, seasonal rules, restrictions, channel sync and a revenue forecast
    stays/                Stays, and the Resident access path
    reservations/         Reservations, taking a booking, check-in, check-out
    folios/               the Folio: a Stay's financial record, and its lines
    staff/                who works here, what they may do, and where
    business-day/         closing a Property's business day (the night audit)
    turkey-pack/          Turkey: KBS police identity reporting, GIB e-Arsiv and e-Fatura, KVKK
    food-and-beverage/    outlets, menus, orders, the kitchen, and settling to a Folio
    rates/                what a night costs, per unit type
    guest-services/       service requests, priorities and guest request queue
    branding/             an Organization's colour and logo, drawn by the Portal
    imports/              rooms from a spreadsheet, previewed, then made by their uploader
    storefront/           a Property's public page, availability search and direct booking
    loyalty/              loyalty tiers, an append-only point ledger, and the add-ons a Stay can buy
    resources/            bookable things that are not rooms: meeting rooms, parking, cabanas
  adapters/               Ranza-to-platform mappings
    ranza-notifications/  Ranza's facts as messages in three languages, queued
    ranza-tasks/          tasks and handovers in a Property's terms: reach, departments, the people
    ranza-inventory/      a Property as the scope of stock, and the capability names
    ranza-procurement/    a Property as the scope of buying and receiving, and the capability names
  config, db, i18n, ui, observability
                          cross-cutting infrastructure
                          (ui is Tailwind + shadcn; there is no other CSS)
prisma/                   schema and migrations (RLS policies live in them)
tests/                    unit, database (pgTAP) and boundary fixtures
deploy/                   the container images and the hosted environment
```

Each tier has a README stating the rule that defines it. The one that matters
most: a `platform/` module may not reference `Property`, `Guest`, `Stay` or
`Folio` — see [packages/platform/README.md](packages/platform/README.md).

Tier boundaries are enforced, not documented: `.dependency-cruiser.cjs` rejects
forbidden imports and `scripts/dependency-boundaries.mjs` additionally rejects
Ranza vocabulary appearing inside a reusable platform module, and any module
reading `process.env`.

An application may reach the database only through its own server funnel — see
[ADR 0007](docs/adr/0007-a-session-becomes-a-request-context.md). That rule is
enforced by the same pair, with fixtures proving both fire.

## Where the project is

[`docs/roadmap.md`](docs/roadmap.md) — every bullet of the blueprint's five
phases, what is built, and what comes next. One page.

## Local development

Node.js 22 and pnpm through Corepack:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm db:up && pnpm db:setup
pnpm dev
```

`pnpm dev` reads `.env.development`, which is committed and points at the
database on this machine. It does not overwrite a variable that is already set,
so reaching any other database is a deliberate act — export it and yours wins.
The root `.env` is for the tooling that talks to a hosted project, and is not
what a dev server picks up.

`pnpm check` runs the full gate: formatting, linting, boundary rules, type
checking, tests, and build.

`pnpm check` does not touch a database. Schema, policy and auth changes are
covered by separate suites:

```sh
pnpm db:test          # pgTAP suites in tests/database
pnpm test:integration # tenant isolation and the auth flow, against a real database
pnpm test:browser     # the Operator Workspace in a browser, against the local database
pnpm test:browser:hardened # the same applications with no authentication control relaxed (ADR 0067)
```

`pnpm test:browser` starts the workspace itself and refuses any database that is
not on this machine — it signs in, checks a Guest in, and leaves history that
cannot be removed. With no arguments it runs the suite in four consecutive parts,
each against a fresh development server, because `next dev` holds on to about
11 MB of heap per test and restarts itself past 80% of its limit
(`scripts/test-browser.mjs`); with a spec or a `-g` it is one ordinary run.

That run starts both applications with sign-up open, the second factor not demanded and the rate limit off
(`ALLOW_PUBLIC_SIGNUP`, `RANZA_ENFORCE_PRIVILEGED_MFA=false`, `RANZA_DISABLE_AUTH_RATE_LIMIT`), as `pnpm dev` does
through `.env.development`; a host refuses to start in production with any of them set. `pnpm test:browser:hardened`
starts them with none, needs `WORKSPACE_URL` and `PORTAL_URL` set to addresses nothing else uses, and never reuses a server.

## Signing in locally

```sh
pnpm db:up && pnpm db:setup   # PostgreSQL, migrations, local role passwords
pnpm dev                      # the seed needs the app running (ADR 0005)
pnpm db:seed:dev              # an Organization, Properties, Units, a day's work
```

Nothing to copy or export first: `pnpm dev` loads `.env.development` itself.

Then sign in at `http://localhost:3000/tr/today` as:

|          |                                |
| -------- | ------------------------------ |
| Email    | `deniz@example.test`           |
| Password | `correct-horse-battery-staple` |

Hardcoded on purpose, and safe: `scripts/db-seed-dev.mjs` refuses to run against
anything but `localhost:54322`, so there is no environment it could leak into.
The account is created through the application's own sign-up route rather than
by writing the provider-subject mapping in SQL, because
[ADR 0005](docs/adr/0005-better-auth-with-provider-indirection.md) keeps that
mapping in one place — which is why `pnpm dev` has to be running first.

`.env` points at the hosted database by default. To work offline you need Docker
and the PostgreSQL client tools:

```sh
pnpm db:up      # PostgreSQL in Docker, built with pgTAP
pnpm db:setup   # apply migrations, set local role passwords
pnpm db:reset   # rebuild from scratch — local only
```

Ranza has no self-service sign-up by design, so a fresh database has nobody who
can sign in. With `pnpm dev` running, `pnpm db:seed:dev` creates a demo
Organization, two Properties and a Staff Member to sign in as — see
[apps/operator-workspace/README.md](apps/operator-workspace/README.md).

Prisma owns schema migrations; row-level security policies are hand-written SQL
appended into the same migration file. Generate with
`prisma migrate dev --create-only`, add the policy SQL, then apply. See
[ADR 0001](docs/adr/0001-prisma-owns-schema-sql-owns-rls.md).
