# 0069. A message is a queued row the worker sends through functions and no grant, and a lost password is reset by an emailed link

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0016](0016-a-long-running-process-is-a-worker-not-a-second-backend.md),
[ADR 0017](0017-cross-module-facts-travel-through-a-transactional-outbox.md),
[ADR 0018](0018-the-worker-has-its-own-role-and-its-own-context.md),
[ADR 0026](0026-a-role-is-a-named-set-of-permissions-and-reach-is-taken-away-for-free.md),
[ADR 0027](0027-the-worker-ends-a-session-through-one-function-and-no-grant.md),
[ADR 0045](0045-the-first-integration-is-a-signed-outbound-webhook-the-worker-sends-and-refuses-private-addresses.md)
and [ADR 0060](0060-a-resident-gets-the-portal-by-an-invitation-of-their-guest.md).
The rows are [`docs/features/notifications/edge-cases.csv`](../features/notifications/edge-cases.csv).

## Context

Nothing in Ranza could send a message. A Staff Member's invitation was a link the
desk copied by hand; a Portal invitation the same; and a person who forgot a
password had a page that told them to ask the front desk, which cannot reset one
(OA-NB-02). Three product needs arrive together: an invitation that reaches the
person, a password that can be recovered, and the two alerts the dormitory model
promises (a booking confirmation, an overdue instalment to the Resident and to
the guardian, by email and by SMS, in Turkish, English and Arabic).

A message carries things a tenant row does not. The body of an invitation or a
reset is a **credential**: whoever reads it can sign in. A message is sent to a
provider that can be slow, down, or wrong. And a password reset happens before
anybody is signed in, so there is no Organization to scope it to.

## Decision

### 1. A queue of rows, in a platform module

`notifications.messages` holds what is owed; `notifications.delivery_attempts`
holds what happened. Both are append-only in the sense that matters: a message is
never deleted and an attempt is never rewritten, by anybody including the owner
(triggers, NT-S1-07/08). The module lives in `packages/platform/notifications`
and knows no hospitality word; the Ranza words (the five templates, the three
languages, which fact causes which message) are in `packages/adapters/ranza-notifications`.

A message is queued **in the transaction of the Staff Member who caused it**, with
an idempotency key built from the cause (a digest of an invitation's link, never
the link), so doing it twice is one message (NT-S1-06, 12, 56, 58).

### 2. The worker reaches the queue through three functions and no grant

`ranza_worker` holds no grant on either table. It calls `due_messages`,
`claim_message` and `record_attempt`, `SECURITY DEFINER`, each of which refuses
unless `app.worker_organization_id()` says it is the worker, and denies on a null
scope instead of widening (NT-S1-18, 20, 21). The reason is the same as ADR 0027:
a grant would let a compromised worker read every Organization's bodies, which
are credentials. A function that returns one leased message returns one.

### 3. At-least-once, with the provider as the deduplicator

The attempt is **counted when it is leased**, not when it ends, so a worker that
dies mid-send has still spent an attempt and a message that kills its worker
cannot be retried for ever (NT-S1-24, 31, 34). A lease that expires is taken
over as the next attempt and the attempt that never reported is written into the
history so the numbering has no gap. An outcome is accepted only under the lease
it was given, so a worker that wakes after losing it overwrites nothing
(NT-S1-25, 32, 33).

Delivery is therefore **at least once**. A send that succeeded but whose outcome
was never written is sent again, and the message id is sent as the provider's
idempotency key so the provider can drop the second one. That is the guarantee
and it is a provider's, not ours; an SMS provider without such a key can
double-send. Which SMS providers honour such a key is not checked (NT-DEF-04).

### 4. Backoff, a dead letter, and a breaker

Retry waits 30 seconds doubling to a ceiling of six hours, the whole delay drawn
between half and all of it, because when a provider recovers every failed message
is due in the same few seconds (NT-S1-35). Six attempts by default (a column, one
to twenty), then a **dead letter**: a row, not a deletion. A permanent refusal
(422, a number the provider will not message) is a dead letter on the first
attempt. A provider's longer retry advice wins over ours.

A per-channel circuit breaker stops leasing a channel whose provider has failed a
run of attempts, so an outage does not spend every message's attempts in a few
minutes (NT-S1-36, 50). Only provider faults count; one message's own refusal
does not. It is per worker process (NT-DEF-09).

A **401 or 403 from the provider is retryable, not a dead letter**: it means our
key is wrong, which is ours to fix, and every message the provider refused for
that reason would otherwise be dead for something that was never their fault
(NT-S1-37).

### 5. A deployment with no provider holds, and says so

The transport is resolved once, in the host's composition root, from settings the
host read (a package never reads the environment). Configured: it sends.
Not configured outside production: a log transport says a message would have gone
and keeps the recipient and body out of the log unless asked. Not configured **in
production: there is no transport**, so messages are held, with no attempt spent,
and go out when one is configured. Nothing is marked sent that was not, and an
instance that cannot send does not quietly drop an invitation (NT-S1-51, 62).
Message bodies are refused in a production log.

### 6. Reading the queue is by permission, and never shows a body

A request role reads messages and attempts under `integrations.view` or
`integrations.manage` in its own Organization, and the grant is column-limited:
no subject, no body, no lease, no provider id (NT-S1-15, 16). **Causing** a
message is not reading the queue: any member may queue one, because the command
that does it (invite a colleague) has already asked whether they may, and a
policy that demanded `integrations.view` of everyone who invites would stop the
front desk inviting. The cost is that any member's command path can queue mail to
any address; a budget for that is NT-DEF-07 and is the owner's decision. A
request cannot write status, attempts or the next attempt time, so it cannot give
itself more attempts or defer a message for ever (NT-S1-14).

### 7. A lost password is reset by an emailed link, sent outside the queue

Better Auth's `/request-password-reset` and `/reset-password` are enabled in
`packages/auth` through an injected `sendResetPassword`, so the module knows
nothing about email. The reset email is **sent straight to the provider, not
queued**: nobody is signed in, so there is no Organization to own the message,
and a row with a null owner is exactly what the policies are built to forbid.
The cost is that a failed reset email is not retried; the person asks again, and
the failure is reported (NT-S1-67).

Four properties are deliberate:

- **One answer for every address.** The response does not say whether an account
  exists (NT-S1-65), and the sender is **not awaited** (Better Auth runs it in the
  background), because waiting would let anyone distinguish an address with an
  account by how long the answer takes. The integration test proves the answer
  does not wait for a sender that takes a second and a half (NT-S1-67).
- **The link is built from configuration, not from the request.** Better Auth
  builds a reset link from the request's origin unless told otherwise, so a
  forged `Host` header could mail somebody a link to another site carrying a
  working token. The link uses a configured public origin; with none configured
  it is refused in production and allowed only on a developer's machine
  (NT-S1-57).
- **A reset ends every session** the account had (NT-S1-66), and the token works
  once and for an hour (NT-S1-64).
- **Asking is limited** to three links in ten minutes from one place, in the
  shared rate-limit table so two instances share the count (NT-S1-69). It is per
  place, not per address (NT-DEF-07).

The token is in the URL query, as the library defines it. Rather than strip it
client-side after load, the reset pages set `referrer: "no-referrer"` in their
metadata, so the address is not sent as a referrer to anything the page loads.

### 8. An invitation is also an email, and the link is never lost for want of one

The desk still sees the link and the QR code. When the invitee's address is known
the same link is **also queued**, and the screen says it is _being_ emailed,
never that it was, since a queue is not a delivery. The queue write is its own
transaction after the link was made, so a queue that is down never costs the desk
the link; the screen then says no email was sent and why. This is **not atomic**
with the invitation (NT-DEF-12), and that is the price of not making the staff and
stays modules depend on the queue's transaction. The email is written in the
inviter's language because the recipient's is not recorded (NT-DEF-11).

### 9. Templates

Five templates in three languages, rendered by the adapter into text and html.
Html uses inline styles only (mail clients strip the rest), carries
`dir="rtl"` on the document, body and cell with an explicit right alignment
because some clients ignore the attribute, escapes every person-supplied value,
accepts only `http` and `https` links, keeps line breaks out of the subject
(header injection), and writes Arabic with Western digits on the Gregorian
calendar as the screens do (NT-S1-52 to 55). `booking_confirmation` and
`overdue_instalment_alert` exist and are tested but nothing sends them
(NT-DEF-01, 02), because wiring them needs an outbox subscription each and, for
the guardian, a telephone number the product does not yet capture.

## Consequences

- Every message and attempt is permanent. The queue grows for ever until an
  archive is designed (NT-DEF-10), and a sent body, which is a credential that
  can no longer work, stays in the table (NT-DEF-08).
- Sent means the provider accepted it. A later bounce is not received (NT-DEF-13).
- Nobody can see a dead letter on a screen yet (NT-DEF-06); until then it is in
  the worker's log and the table.
- The Netgsm transport accepts only response codes 00, 01 and 02 and
  dead-letters any other. It was written from documentation and has **not been
  run against an account**; run one before turning SMS on (NT-DEF-04).
- The Turkish and Arabic copy has been checked for direction, escaping and
  format, not read by a native speaker (NT-DEF-03).

## Owner to confirm

1. A queued row plus a worker is the delivery mechanism, not a call from the
   request.
2. The worker reaches the queue through functions only, no grant.
3. Delivery is at least once, with the provider's idempotency key doing the
   deduplication.
4. Six attempts, 30 s doubling to six hours, then a dead letter.
5. In production with no provider configured, messages are held, not failed.
6. Any member who may invite may queue mail; only `integrations.view` or
   `integrations.manage` reads the queue, and never a body.
7. A reset email is sent directly, not queued, and is not retried.
8. The reset link is built on a configured origin and refused in production
   without one.
9. A reset ends every session.
10. The invitation email is queued after the link is made, not in its transaction.
11. An invitation is written in the inviter's language until a person has one.
12. Email through Resend and SMS through Netgsm or Twilio, behind the transport
    port, so a provider is replaceable without touching the queue.
