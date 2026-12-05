# @ranza/control-plane

What the Prizic Control Plane may ask of the database (blueprint 4.4, 7.5; ADR
[0070](../../../docs/adr/0070-prizic-control-plane-and-audited-support-actions.md)).
Prizic Control Plane permissions and Organization staff permissions are separate
systems and are never mixed (blueprint 14): nothing here reads
`organization_memberships`, and an Organization's Owner is not an operator.

**"Operator" here is a person at Prizic who uses the Control Plane.** It is not
an Organization.

[`docs/features/control-plane/`](../../../docs/features/control-plane/edge-cases.csv)
says what it owes.

## What this module owns

The `control_plane` schema, its two tables (`operators`, `audit_records`) and its
thirteen functions, in
[`20260916017000`](../../../prisma/migrations/20260916017000_prizic_control_plane_foundation/migration.sql),
[`20260916017100`](../../../prisma/migrations/20260916017100_control_plane_organization_lifecycle/migration.sql),
[`20260916017200`](../../../prisma/migrations/20260916017200_control_plane_support_actions/migration.sql) and
[`20260916025100`](../../../prisma/migrations/20260916025100_user_suspension_and_portal_invite_email/migration.sql),
and the `ranza_control_plane` role. The role holds **no table grant at all**:
every call below is a `SECURITY DEFINER` function that asks which operator is
acting before it touches anything, insists on a reason when it changes something,
and writes its immutable audit record in the same transaction.

Two of those functions write tables other modules own (Organizations,
Subscriptions, Entitlements, Memberships, the outbox). That is the one named
exception to blueprint 14's "no module updates another's tables", and its
justification is in the ADR.

## Contract

```ts
import {
  assertControlPlaneRoleSafety,
  createControlPlaneModule,
  ControlPlaneError,
} from "@ranza/control-plane";

await assertControlPlaneRoleSafety(db, "CONTROL_PLANE_DATABASE_URL"); // at start-up
const controlPlane = createControlPlaneModule({ db });

const operator = await controlPlane.whoami(userId); // null: not an operator
await controlPlane.listOrganizations(userId, { search, status });
await controlPlane.createOrganization(userId, { …, ownerEmail, reason });
await controlPlane.setOrganizationStatus(userId, { organizationId, status: "suspended", reason });
await controlPlane.updateSubscription(userId, { organizationId, entitlements: { front_office: "revoked" }, reason });
await controlPlane.lookupUser(userId, "person@example.com");
await controlPlane.resetUserMfa(userId, { targetUserId, reason });
await controlPlane.setUserStatus(userId, { targetUserId, status: "suspended", reason }); // platform_admin only; ends their sessions
await controlPlane.listDeadLetters(userId);
await controlPlane.replayDeadLetter(userId, { eventId, reason });
await controlPlane.platformHealth(userId);
await controlPlane.listAuditRecords(userId, { action, organizationId });
```

A refusal is a `ControlPlaneError` whose `code` is one of `not_an_operator`,
`role_not_permitted`, `reason_required`, `not_found`, `invalid`, `conflict`.
Anything else is thrown untouched.

## Rules

- Receives its client; never reads `process.env` (ADR 0006).
- Holds no SQL that reads or writes a table. A new capability is a new
  `control_plane.*` function with its own role check, reason check and audit
  record, a new grant to the role, and a new line in the pgTAP list of functions
  it may execute — which fails on a function left at the PUBLIC default.
- `operatorUserId` is the Ranza user the server funnel resolved from the session,
  never a value from a request.
- The secret in an Owner's invitation link is minted here and only its digest
  reaches the database. `createOrganization` returns it once.
- The audit record never carries a token, a digest, an address, a secret or a
  payload.
