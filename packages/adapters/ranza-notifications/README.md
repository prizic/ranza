# @ranza/adapter-notifications

Ranza's facts, said in words and handed to the platform queue. The platform
module (`@ranza/platform-notifications`) stores a message and sends it and may
not name a Guest, a Stay or a Folio; this is the side of the line where those
words live.

## What it does

- **Renders** five messages in Turkish, English and Arabic, each as plain text
  and as HTML: a staff invitation, a guest-portal invitation, a password reset,
  a booking confirmation and an overdue-instalment alert (to the Resident, or to
  the person who answers for them, the _veli_). An SMS is the text alone, with no
  subject and no markup.
- **Writes to a guardian** (RANZ-112, ADR 0073): `createGuardianAlerts({ db })`
  is the worker's pass over what a Resident's guardian is owed: an instalment
  overdue for up to thirty days, a leave decided either way,
  and a night missed with no leave. It reads what is due through
  `app.guardian_alerts_pending()` in each Organization's context, renders in the
  Organization's language (a leave message names the nights and never the
  reason), and queues one message per channel the guardian has through
  `notifications.enqueue_for_worker()`, one transaction per alert. A cause is
  written once per channel however often the pass runs: the message key is the
  idempotency. A failure is reported by Organization and error, never by
  guardian, address or number.
- **Queues** four of them, through the caller's transaction:
  `queueStaffInvitationEmail`, `queuePortalInvitationEmail`,
  `queueBookingConfirmationEmail`, `queueOverdueInstalmentAlert`. A password
  reset is rendered here and never queued, because it is sent before any
  Organization is known (ADR 0069).

## What it guarantees

- **Arabic is right-to-left in the document, not by accident.** `lang="ar"`,
  `dir="rtl"` on the document, the body and the cell, and an explicit right
  alignment beside it, because no email client can be trusted with
  `text-align: start`.
- **A person's words cannot become markup.** Every name and value is escaped in
  the HTML and left as typed in the text; a link must be `http` or `https` or
  rendering refuses; a line break cannot reach a subject.
- **A link is never in a key.** An idempotency key is readable by a request, and
  an invitation link is a credential, so the key is a digest of it. A renewed
  link is a new message; the same link queued twice is one.
- **Dates and money read as the screen does.** Arabic is rendered with Western
  digits on the Gregorian calendar, and an amount is divided by its currency's
  own number of decimals, not by a hundred.

## What it does not do

It does not decide _when_ a message is owed. Nothing here is subscribed to an
event: `queueBookingConfirmationEmail` and `queueOverdueInstalmentAlert` exist
and are tested, and nothing yet calls them (NT-DEF-01, NT-DEF-02); the
guardian's alerts are written by the worker's own pass, described above. The two
invitations are called by the Workspace's own commands.

The Turkish and Arabic copy was written without a native reader's review.
`NT-DEF-03` records it.

## Rules

Adapters hold mapping logic only. Nothing may depend on one except an
application's server code; `packages/platform` and `packages/ranza` are
forbidden from importing this tier.
