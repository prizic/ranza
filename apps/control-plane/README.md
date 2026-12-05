# control-plane

The Prizic Control Plane: where Prizic personnel provision Organizations, change
what they have bought, suspend them, help a locked-out person back in and replay
what the queue gave up on (blueprint 4.4, [ADR 0070](../../docs/adr/0070-prizic-control-plane-and-audited-support-actions.md)).
It is a separate application on a separate host and never a route of the
Workspace. Next.js App Router, Turkish, English and Arabic with RTL.

```sh
pnpm --filter @ranza/control-plane-app dev   # http://localhost:3002
pnpm db:seed:control-plane                   # an operator to sign in as (local database only)
```

It needs `CONTROL_PLANE_DATABASE_URL`, `AUTH_DATABASE_URL`, `BETTER_AUTH_SECRET`
and `BETTER_AUTH_URL`, and `WORKSPACE_URL` for the Owner invitation link — see
[`.env.example`](../../.env.example). Before it takes a request,
`src/instrumentation.ts` asks the database what each connection connects as and
exits when the Control Plane's is anything but `ranza_control_plane`, or is the
credential role's own string.

## What it may and may not do

`ranza_control_plane` holds no table. It calls thirteen audited functions, each of
which checks the operator's role, insists on a reason and writes one immutable
record. Nothing under `src/` outside `src/server/` imports the database, the
auth package or the module.

An operator signs in with a password and a second factor. A person who is not an
operator gets a 403; an operator without a second factor can reach only
`/security/mfa`. There is no sign-up and no way to disable a second factor here.

## Screens

`/sign-in`, `/security/mfa`, `/overview`, `/organizations`,
`/organizations/[id]`, `/support`, `/outbox`, `/audit`. A role that may not do an
act does not see its control.

## Operations

`/api/health` is liveness. `/api/ready` probes the Control Plane's and the
credential role's connections and answers 503 when either fails. Logs are one
JSON line per event; `x-request-id` is carried into the audit record. On
SIGTERM the pools are closed before the process exits.
