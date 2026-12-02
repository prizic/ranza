# 0067. An Owner enrols a second factor, an account is made by an invitation, and the Workspace names the Organization

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0005](0005-better-auth-with-provider-indirection.md),
[ADR 0006](0006-modules-take-dependencies-by-injection.md) and
[ADR 0010](0010-a-second-factor-belongs-to-the-person.md).
The rows are in
[`docs/features/organization-and-access/edge-cases.csv`](../features/organization-and-access/edge-cases.csv):
OA-DIFF-01 to 04, OA-NB-04, OA-S1-15, and the proposed rows OA-S1-22 to 24,
OA-S2-17 and OA-NB-06 to 08.

## Context

Five things were found open against blueprint 7.6 and 4.6 by reading the code
rather than by anything failing:

- the blueprint requires MFA for privileged roles, and nothing required it of
  an Owner (OA-DIFF-01);
- `POST /api/auth/sign-up/email` made an account for anybody on either host,
  which can pre-empt an address an Organization is about to invite (OA-DIFF-02,
  OA-S2-03);
- neither host passed `rateLimit`, so the throttle on which the second factor's
  strength rests was Better Auth's `NODE_ENV` default, on in a production build
  and off everywhere else, which is the inheritance ADR 0010's amendment says
  was removed (OA-DIFF-03);
- the Property switcher listed the Properties of two Organizations under the
  name of the first (OA-DIFF-04);
- `organizations.status` and `users.status` carried `suspended` and `archived`,
  and no policy, gate or reach function read either (OA-S1-15).

## Decision

**An Owner without a second factor is sent to enrol, and refused everywhere
else.** `requireViewer()` redirects them to `/security?required=1`; every
server action that calls it does the same; every API route answers 403 with no
body. `currentViewer()`, which every tenant read goes through, answers nobody
for them, so a route that forgot the check fails closed. Two things read the
raw session, because they must see somebody who has still to enrol: the page
that enrols, and an invitation page, which only compares the person with the
invited user. The exemption is a separate function, `requireEnrolingViewer`,
used by exactly two files and asserted to be, and **not** a test of the
request's path: the path a server action reports is the caller's to choose.
Who is an Owner is asked of the database as the viewer, only when the policy
is on and they have no second factor, so an enrolled person costs nothing.

**An account is made by an invitation.** The public sign-up route answers 403
`{error: "sign_up_closed"}` on both hosts under every spelling the router
accepts. A Staff Member's invitation creates its account in-process and is
unaffected. A Guest's invitation page posts to
`/api/portal-invitation/sign-up`, which makes an account only for somebody
holding a link that is still pending, by calling Better Auth on the server, so
the shared rate limit counts it by the same path.

**Three controls are on, and a developer may relax each outside production.**
`RANZA_ENFORCE_PRIVILEGED_MFA=false`, `RANZA_DISABLE_AUTH_RATE_LIMIT=true` and
`ALLOW_PUBLIC_SIGNUP=true`. Exactly that spelling relaxes, so a typo never turns
a control off, and a host started in production with any of them set **refuses
to start**, naming the variable, the shape `WEBHOOK_ALLOW_LOOPBACK_HTTP` already
has in the worker. The resolver takes the environment as an argument because no
module reads `process.env` (ADR 0006).

**A suspended person and a suspended Organization are denied by the database.**
`app.set_request_context` publishes nobody for a person who is not active;
`app.organization_is_operating` admits an Organization that is `pending` or
`active` and nothing else, and the Property reach, gate 1 of the capability
question and both Organization permission questions ask it. Nothing is deleted,
so reversing the status restores access.

**The switcher names each Property's Organization**, one labelled group per
Organization, keyed by id so two Organizations with one name stay two.

**The QR code is drawn by a 300-line encoder in the Workspace**, not a library.
The setup key and the backup codes stay beside it.

## Consequences

Against the brief, and for the owner to confirm:

- **`pending` operates.** The brief read `<> 'active'`. Nothing in the repository
  creates a pending Organization (every fixture and both seeds insert `active`),
  so nothing depends on this; it only protects the column's default.
  OA-S1-22.
- **API routes answer 403, pages redirect.** Both mean "enrol first"; 401 stays
  for nobody signed in.
- **`accessible_organization_ids` and the audit readers stay readable** for a
  suspended Organization, so the record is not lost and the screen that says why
  can name it. OA-S1-23.
- **A suspended person's session survives** and shows an empty Workspace.
  OA-S1-24.
- **Control Plane accounts are not covered**, though ADR 0010 names them
  privileged. OA-NB-07.
- **A Portal link's holder can register any address.** OA-S2-17, with OA-S2-03.
- **We own a QR encoder.** It is pinned by a golden hash and was decoded by an
  independent reader when written. OA-NB-04.

Every local server and the browser harness run with all three relaxations on,
and a separate Playwright configuration runs the hardened specs with none.

## Amendment to ADR 0010

ADR 0010 now carries an `Amended:` line pointing here (2026-12-02, approved by Albaraa Zain on 2026-12-02 (local approver override)). Nothing above
is accepted until the owner says so on the pull request.
