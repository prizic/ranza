# 0088. Each host keeps its own session for its own time, a Portal link makes an account only for its Guest's address, and a suspended person is told so

Date: 2026-12-05

Status: Accepted — approved by Albaraa Zain on 2026-12-05 (local approver override)

Builds on [ADR 0010](0010-a-second-factor-belongs-to-the-person.md),
[ADR 0060](0060-a-resident-gets-the-portal-by-an-invitation-of-their-guest.md),
[ADR 0067](0067-mandatory-mfa-closed-signup-and-org-switching.md) and
[ADR 0070](0070-prizic-control-plane-and-audited-support-actions.md). The rows
are in
[`organization-and-access/edge-cases.csv`](../features/organization-and-access/edge-cases.csv)
(`OA-NB-02`, `OA-NB-03`, `OA-S1-24`, `OA-S2-17`) and
[`control-plane/edge-cases.csv`](../features/control-plane/edge-cases.csv)
(`CP-NB-05`).

## Context

Four gaps in how a person is signed in, each left open by an earlier decision
that did not need to close it:

- All three hosts used Better Auth's defaults: a session lasted a week and was
  renewed daily, and every host wrote a cookie of the same name. A shared front
  desk machine stayed signed in for a week. On one host name, the Workspace, the
  Portal and the Control Plane would each read the others' cookie.
- The Security page could only point at "Forgot password?". A person who
  thought somebody else knew their password could not change it while signed
  in, and the other sessions holding it stayed alive.
- The Portal's invitation sign-up checked that a link was pending, not that the
  address being registered was the Guest's. The page behind the link also
  printed the Guest's recorded address and filled it in. So whoever held the
  link could register the Guest's own address before the Guest did, or put an
  address of their own in the Guest's place.
- `users.status = 'suspended'` already made a person nobody to every policy
  (OA-S1-15). But nothing except a hand-written database operation could set
  it, the person's sessions survived it, and the Workspace showed them an empty
  shell with no reason.

## Decision

**Each host has its own session policy**, passed to the auth module as
`AuthDeps.session` and never read from the environment inside it:

| Host          | Cookie prefix | Lasts    | Renewed after |
| ------------- | ------------- | -------- | ------------- |
| Workspace     | `ranza_ws`    | 12 hours | 30 minutes    |
| Guest Portal  | `ranza_gp`    | 7 days   | 24 hours      |
| Control Plane | `ranza_cp`    | 8 hours  | 15 minutes    |

The Workspace is a shared desk, so a shift is its unit. The Portal is a
Resident's own phone, so it keeps Better Auth's week. The Control Plane reaches
every Organization, so it is the shortest. Because the cookie names change,
every existing session ends once when this is deployed.

**A known password is changed on the Security page.** The person gives the
current password and the new one twice. The form checks the new one against
Better Auth's own bounds (8–128 characters) before sending anything. The
request asks Better Auth to end every other session (`revokeOtherSessions`).
`auth.password_changed` records the account id and nothing else.

**A Portal link makes an account only for the Guest's own address.**
`app.portal_invitation_state` no longer returns the address. It says only
whether one is on file. `app.portal_invitation_matches_email` answers whether a
given address may be registered through a live link: true when the Guest has no
address on file, or when the address matches theirs, compared trimmed and
without regard to case. The invitation sign-up route asks it before Better Auth
is called and answers 403 `EMAIL_MISMATCH` on a mismatch. Neither the answer nor
the page names the address. The email that goes with a link reads the address
in the desk user's own request context, through
`stays.invitationRecipient`.

**A platform administrator suspends and reactivates a person.**
`control_plane.set_user_status` is granted to `ranza_control_plane` only and
checks for `platform_admin`. It sets `users.status`, deletes every
`auth_session` the person holds in the same transaction, and writes
`user.suspended` or `user.reactivated` with the reason and the number of
sessions ended. It refuses one's own account, an archived person and a change
to the status already held. It takes an advisory lock before reading anything
and refuses to leave no active platform administrator. Memberships, Stays and
operator rows are not touched, so a reactivation restores everything.

Better Auth knows nothing of `users.status` and signs a suspended person in
again. So both hosts read the status in their viewer funnel. To every read and
route the person is nobody: the Workspace answers an API route 403, not 401,
because they are signed in. Every page sends them to `/suspended`. That page sits
outside the signed-in shell, says why in Turkish, English and Arabic, offers
Sign out, and sends anybody who is not suspended elsewhere, so it cannot loop.

## Consequences

- A suspension takes effect on the person's next request, not when a cookie
  expires.
- Each request makes one more primary-key read (`users.status`), cached for the
  request.
- The last-administrator refusal cannot fire today. It would need the caller
  to suspend themselves, which is refused first, and the lock makes concurrent
  mutual suspension serial. It is kept so that a later change to either rule
  does not quietly allow it.
- The email check is a yes-or-no answer about one address per request to
  whoever holds a link. It is answered before Better Auth, so Better Auth's rate
  limit does not count those guesses. The exposure is bounded by who holds a
  256-bit link, and it is recorded in `OA-S2-17` rather than throttled here.
- Accepting a link is still bound only to the signed-in user (ADR 0060). A
  link holder who already has an account can still accept a link they were
  handed. Binding acceptance to the address too is a separate decision.
- `OA-S2-03` stays open: its staff-invitation half is not addressed here.
