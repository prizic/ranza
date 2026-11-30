# guest-portal

The Guest/Resident Portal (blueprint section 4.3): a mobile-first web
application where a Guest or Resident sees their own Stay. Separately
deployable, and it imports nothing from `operator-workspace` —
`.dependency-cruiser.cjs` rejects that.

## What it shows

A Resident's own Stay and what they can do about it (blueprint 4.3, RANZ-97,
[ADR 0073](../../docs/adr/0073-guest-portal-self-service-guardian-alerts-and-maintenance-escalation.md),
proposed). Each page after the first is drawn only when the Stay's Property
offers it (`OwnStay.offers`), so a Resident is never shown a page that would
refuse them; the database refuses all the same.

- **`/stay`** is the viewer's own current Stay: the room, and the bed in it when
  the Unit is a bed ([ADR 0025](../../docs/adr/0025-a-bed-is-a-unit-under-a-room.md)),
  the building and floor, arrival and departure (or no end date), and what the
  Folio stands at, as one figure in its own currency labelled owed, in credit or
  settled. The balance is left out, never drawn as a zero, when the database
  returned none: no Folio yet, billing not held, or finance off at the Property
  ([ADR 0015](../../docs/adr/0015-money-is-an-integer-a-balance-is-a-sum-and-a-correction-is-a-line.md)).
  Under the balance, when the booking has a payment plan, the next instalment:
  what is still owed on it, its place in the plan and the day it falls due, with
  an overdue one said in words and a warning edge on the side the language starts
  from, never in a colour alone
  ([ADR 0059](../../docs/adr/0059-a-resident-pays-by-instalments-the-worker-charges-on-their-due-dates.md)).
  It also carries the Property's own facts (Wi-Fi, phones, check-in instructions,
  house rules), a banner for a notice that needs an answer, and one row for each
  page the Property offers.
- **`/requests`** asks for a service and reports a fault, each only where the
  Property offers it, and lists the Resident's own with their state. A fault
  reaches maintenance; a status the page does not know reads as being looked at,
  never as a raw value.
- **`/announcements`** lists the notices that have begun and not ended, urgent
  first. A notice that asks for an answer is answered once, with one tap, and
  says when afterwards.
- **`/leave`** asks for nights away, and withdraws a request still waiting. It
  exists only where the Property keeps attendance and the Stay is a Resident's;
  anywhere else it is a missing page.
- **`/folio`** is the statement with a running balance, and the instalment
  schedule. It is printable: the shell is hidden on paper. A line is worded from
  its kind, never from the description the desk typed.

Every page after the first carries a back link to the Stay at the leading edge
of its bar ([ADR 0035](../../docs/adr/0035-all-inner-pages-have-a-back-button-with-proper-routing.md)),
and the rail on a wide screen is a bottom bar on a phone.

The Stay comes from two reads in [`src/server/viewer.ts`](src/server/viewer.ts),
both bounded by the viewer's own Stay: `ownStays`, and `stayBrands`, the colour
and logo of the Organization each Stay is with
([ADR 0046](../../docs/adr/0046-an-organization-brands-the-portal-with-one-colour-and-one-logo.md)).
The logo is served by `app/api/brand/[stayId]/logo`, which is keyed by Stay too:
a Resident is not told which Organization they are with. Everything else a
Resident reads or does is in [`src/server/self-service.ts`](src/server/self-service.ts)
and [`self-service-actions.ts`](src/server/self-service-actions.ts): each call
names one Stay and the database proves it is theirs. A refusal is an answer the
screen words; a failure is logged by kind and code, never by what was typed.

## How a Guest gets in

The front desk hands a Guest a link, `/<language>/invite/<token>`
([ADR 0060](../../docs/adr/0060-a-resident-gets-the-portal-by-an-invitation-of-their-guest.md),
proposed). The page behind it creates an account or signs in and connects that
account to the Guest in one step; every link that does not work says why, in
Turkish, English or Arabic.

Two things in [`src/server/portal-invitation.ts`](src/server/portal-invitation.ts)
are not bounded by the viewer's own Stay, and each is narrow on purpose. Reading
a link's state takes no session, because the person holding it cannot sign in
yet; its argument is a digest of 256 random bits, so nobody can name a row they
do not hold, and it names the Guest and the Organization and nothing else.
Accepting is made as the signed-in user, never as an argument, through
`app/api/portal-invitation/accept`, which refuses a request from another site
or one that is not JSON and logs a fault without the token.

An account is made the same way and no other: `/api/auth/sign-up/email` answers 403
(`sign_up_closed`), and `app/api/portal-invitation/sign-up` calls Better Auth's sign-up on
the server for somebody holding a link that is still pending, with the same two guards.
The open route is reopened only by `ALLOW_PUBLIC_SIGNUP=true` outside production
(ADR 0067).

## The boundary that defines this application

The Portal must never expose staff controls or Prizic operations
(blueprint 4.3). That is enforced in three places rather than observed in one:

1. **The composition root does not compose `@ranza/core`.** The strongest form
   of "the Portal cannot show staff data" is an application that cannot express
   the question. Nothing here can answer "which Properties may this Staff
   Member reach".
2. **The database gives a Resident different rows.** They authenticate through
   the same Better Auth instance and map to the same kind of Ranza user, then
   reach their own Stay and nothing else — their own policies, not a widening
   of the Staff ones. See
   [ADR 0009](../../docs/adr/0009-a-resident-reaches-their-own-stay-not-an-organization.md).
3. **A Staff Member signing in here gets an empty state.** A membership is not
   a Stay, so the Portal grants them no capability at all. That is asserted in
   `tests/integration/portal-access.test.ts`, not assumed.

The empty state is deliberately ambiguous. No Stay, a departed Stay, a revoked
Entitlement and a Property that never enabled the capability all render the
same thing: what a viewer may not reach should not be distinguishable from what
does not exist. The cost is that Portal problems cannot be diagnosed from the
interface — the database tests are where those four cases are told apart.

## Shape

```text
src/
  instrumentation.ts      runs once per server: refuses a privileged connection
  server/composition.ts   the one place that reads the environment (ADR 0006)
  server/startup.ts       the refusal instrumentation.ts runs, and the exit
  server/viewer.ts        session -> Ranza user -> request context (ADR 0007)
  server/self-service.ts  a Resident's own reads: notices, Wi-Fi, requests, leave, statement
  server/self-service-actions.ts  their writes, as server actions
  server/brand.ts         the logo route's answer, from the Resident's own policies
  server/portal-invitation.ts  the link's state, and accepting it (ADR 0060)
  lib/brand-style.ts      an Organization's colour as the two theme tokens it sets
  app/[locale]/           every route is locale-prefixed
    (portal)/stay/        the Stay
    (portal)/requests/    services and faults
    (portal)/announcements/  notices, and answering one
    (portal)/leave/       nights away, only where attendance is offered
    (portal)/folio/       the statement, printable
    sign-in/              outside (portal): the shell above it requires a viewer
    invite/[token]/       outside (portal) for the same reason: the visitor may have no account
  app/api/brand/          the logo of a Stay's Organization, versioned by its hash
  app/api/portal-invitation/accept/  connects the signed-in account to the Guest
  messages.ts             tr, en and ar — no fallback locale
  i18n/request.ts         what next-intl reads per request (ADR 0023)
  app/globals.css         the shared theme, plus this app's Tailwind scan path
```

`src/server/viewer.ts` is this application's own funnel. ADR 0007 requires one
per application and forbids reusing the Workspace's; the three steps are the
same but land on different policies. Nothing outside `src/server/` may import
`@ranza/db` or a Ranza domain module, which is a build failure with a fixture
proving the rule fires.

## Localization and layout

Turkish, English and Arabic, with `dir="rtl"` set on `<html>` for Arabic from
the first render rather than by a client effect. Every directional utility is a
logical one — `ps`/`pe`, `border-s`, `text-start` — so Arabic mirrors by
construction rather than through a second stylesheet.

Designed at 390px and allowed to grow. Most of that comes free from
`@ranza/ui`: `FactList` is `auto-fit` and reflows on its own, and the chrome is
already fluid. What genuinely differs on a phone is set on the page — a Property
name needs a smaller voice than the Workspace's weekday, and the Unit takes the
place the Workspace gives the clock.

Calendar dates are formatted in UTC because a Stay's arrival is a date, not an
instant — anything else shifts it by a day for a viewer west of the meridian.

It has a web manifest and icons, so a phone can add it to the home screen. It
has no service worker and works offline not at all: every page is read from the
database, and a Resident on a bad connection is told so by the browser.

## Running it

```sh
pnpm dev
```

Serves on port 3001, so it can run beside `operator-workspace` on 3000.
`DATABASE_URL`, `AUTH_DATABASE_URL` and `BETTER_AUTH_SECRET` must be set — see
[`.env.example`](../../.env.example). Before it serves, `src/instrumentation.ts`
asks the database what both connections connect as and exits when either is a
superuser, bypasses row-level security or owns a table ([ADR 0018](../../docs/adr/0018-the-worker-has-its-own-role-and-its-own-context.md),
amended).
