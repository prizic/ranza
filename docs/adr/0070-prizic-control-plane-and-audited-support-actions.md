# 0070. The Control Plane reaches the database through audited functions and no grant, and an operator is a person at Prizic

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0010](0010-a-second-factor-belongs-to-the-person.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0027](0027-the-worker-ends-a-session-through-one-function-and-no-grant.md),
[ADR 0035](0035-all-inner-pages-have-a-back-button-with-proper-routing.md),
[ADR 0066](0066-structured-observability-and-readiness-probes.md) and
[ADR 0067](0067-mandatory-mfa-closed-signup-and-org-switching.md).
The rows are [`docs/features/control-plane/edge-cases.csv`](../features/control-plane/edge-cases.csv),
the diagrams are beside them, and the breakages that proved each claim are in
[`sabotage.md`](../features/control-plane/sabotage.md).

## Context

Blueprint 4.4 says Prizic creates Organizations, their subscriptions and their
Entitlements, and that the Organization's Owner then invites staff. No
application did it: `apps/control-plane` was an empty directory, so a new
Organization was made by hand in SQL, a locked-out person had nobody who could
help (ADR 0010 left a lost authenticator and lost backup codes unrecoverable),
and a dead letter in the outbox was visible only to somebody with database
access.

An application that can suspend any business on the platform and remove any
person's second factor is the most dangerous one Ranza will have. Two rules in
the blueprint pull against each other here: Prizic permissions and Organization
staff permissions are separate systems and must never be mixed (4.4), and a
module must not write another module's tables (14).

## Decision

**An operator is a person at Prizic, not a Staff Member, and not an
Organization.** `control_plane.operators` holds one row per person with a role:
`platform_admin`, `billing_admin`, `support_agent` or `ops_readonly`. Owning an
Organization makes nobody an operator. The word is owner-mandated; it names
Prizic personnel only, and the pilot meaning (a dormitory operator) stays
superseded.

**The Control Plane's role holds no table.** `ranza_control_plane` is not a table
owner, does not bypass row-level security, and holds no privilege on any table,
view or column. Everything it does is one of twelve `SECURITY DEFINER` functions
with a pinned `search_path` and a granted `EXECUTE`. The schema is invisible to
every other runtime role. Two tables sit behind forced row-level security with no
policy, so a future grant would still show nothing.

**This is the one deliberate exception to "a module never writes another
module's tables."** The functions write Organization, Property, Entitlement,
subscription, invitation, credential and outbox rows. They do it because the
Control Plane is the one place that is allowed to, and because making it a
function means the exception is twelve named doors and not a role with reach.
The application, `packages/ranza/control-plane`, still holds no SQL beyond a
call to each function.

**Every change takes a reason of five to two thousand characters and writes one
record in the same transaction.** A refused call writes nothing. The record is
append-only: an update, delete or truncate is refused by trigger, even a
statement that matches no row. It holds who, what, why, before and after and the
request id; it never holds an address, a token or a secret. Reads are not
recorded. A refused call leaves no record in the database, so the application
logs each denial (`operator.access_denied`, `operator.action_refused`).

**The role matrix is enforced in the database and shown by the screen.**

| Act                                | platform_admin | billing_admin | support_agent | ops_readonly |
| ---------------------------------- | :------------: | :-----------: | :-----------: | :----------: |
| Read Organizations and trail       |      yes       |      yes      |      yes      |     yes      |
| Create an Organization             |      yes       |               |               |              |
| Suspend or reactivate              |      yes       |      yes      |               |              |
| Change plan, modules, capabilities |      yes       |      yes      |               |              |
| Reset a second factor              |      yes       |               |      yes      |              |
| Replay a dead letter               |      yes       |               |      yes      |              |

Only a `platform_admin` resets another operator's second factor, and nobody
resets their own. The screen offers a control only where the database would
accept the call.

**An operator signs in with a password and a second factor, always.** The funnel
requires an active operator row and `twoFactorEnabled`; a person who is not an
operator gets a 403 screen, and an operator without a second factor can reach
only the enrolment page. The Control Plane honours `RANZA_ENFORCE_PRIVILEGED_MFA`
like the other hosts, and refuses to start with that relaxed in production. It
opens no public sign-up and never links an account to a Ranza user (it only
resolves one).

**Operator-assisted second-factor reset closes the gap ADR 0010 left.** A
support agent finds a person by exact address, confirms their identity outside
the system (the dialog makes them say so), gives a reason, and the function
deletes the factor and every session of the person. The person signs in with
their password and is sent to enrol again. This is proposed as an amendment to
ADR 0010; it is not accepted until the owner says so.

**An Owner invitation link exists once.** The application mints the secret,
passes only its sha256 digest to the database, and shows the link in the result
of the create. Losing it means a new invitation, which is not built (CP-NB-03).

**Deployment.** A separate application on a separate host, a sixth compose
service behind the `control-plane` profile, off unless the host enables it, with
its own cookie host. It is given the credential role too, because signing in is
the one thing it shares with the other two. `/api/health` answers liveness;
`/api/ready` probes both roles. Logs are structured JSON with an `x-request-id`
carried into the audit record.

**The Control Plane never names the operating model.** The configuration feature's
row CF-S4-05 ([ADR 0057](0057-a-propertys-operating-model-sets-its-defaults-and-its-words-never-its-rules.md)) says nothing in the database may decide by `operating_model`, and its
pgTAP check fails on any function whose source names the column. The Control
Plane therefore neither sets nor shows it: a new Property takes the column's
default and its Owner switches it in Configuration (CF-S4-02). The cost is that
a dormitory customer is created as a hotel for the few minutes before that; a
provisioning choice in the create dialog is a proposal that needs the guard's
owner to say how a function may carry a value it does not decide by.

## Not decided here

- Plans and limits (CP-NB-01): an Entitlement is a module on or off.
- Managing operators from a screen (CP-NB-02): operators are created by
  `pnpm db:seed:control-plane` locally and by SQL on a hosted database.
- Re-issuing an Owner invitation (CP-NB-03), and audit entries an Organization
  can read about what Prizic did to it (CP-NB-04).
- Cookie separation on localhost (CP-NB-05): cookies are shared across ports, so
  a Workspace session cookie also reaches a Control Plane on the same hostname in
  development. An optional cookie prefix in `AuthDeps` would end it; it is a
  change to `packages/auth` and is left for the owner to schedule.
- A committed browser spec. The verification is recorded in `sabotage.md`; a spec
  is the proposed next step.

## Consequences

A stolen Control Plane connection can call twelve audited functions as whoever
the attacker can name, subject to the operator check inside each; it cannot read
a password hash, a second-factor secret, a session or a Staff Member list. A
compromised operator account is bounded by its role and by the fact that every
act it takes is recorded and cannot be edited.
The cost is that every new capability of the Control Plane is a migration and a
function, which is the intended friction.
