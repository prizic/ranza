# @ranza/direct-booking

The public face of a Property that sells direct (blueprint 13, ADR 0082): what a
person with no account may read about a published Property, search, book, and
ask, and the one Staff command that publishes a page.

[ADR 0082](../../../docs/adr/0082-public-storefront-and-direct-booking-engine.md)
says why it is shaped this way; [`docs/features/storefront/`](../../../docs/features/storefront/edge-cases.csv)
says what it owes.

## What this module owns

`storefront_properties`, `storefront_leads`, and the two tables with no grant at
all (`storefront_rate_limits`, `storefront_bookings`), and the six `app.storefront_*`
definers over them, in
[`20260916023000`](../../../prisma/migrations/20260916023000_storefront_listing_tables_and_direct_web_source/migration.sql),
[`…023100`](../../../prisma/migrations/20260916023100_storefront_public_reads_and_publishing/migration.sql) and
[`…023200`](../../../prisma/migrations/20260916023200_storefront_leads_and_direct_booking/migration.sql).

A visitor has no session, so nothing here can use a policy to bound them. The
boundary is that the role this module runs as (`ranza_app`) has **no grant** on
any of those tables, and the definers are the only door: each re-asks
`capability_is_available(property, 'front_office', 'direct_booking')` for the
Property it was named for, so a Property that is unpublished, switched off, or
whose Organization is not operating answers exactly as one that does not exist.

## Contract

```ts
import {
  createStorefrontModule,
  createTurnstileVerifier,
} from "@ranza/direct-booking";

const storefront = createStorefrontModule({
  db, // ranza_app, never a privileged role
  antiBot: createTurnstileVerifier({ secret, onUnreachable: report }), // optional
  callerSalt, // optional; hashed with the caller's address into a rate-limit key
});

// Public: no session.
await storefront.resolveProperty(host, slug); // page, or null for every reason it may not be shown
await storefront.listProperties(host); // a company's own domain: its published Properties
await storefront.searchAvailability({ slug, startsOn, endsOn, guests }); // rooms with exact prices
await storefront.createBooking(request, { ip, antiBotToken }); // confirmation, or a refusal value
await storefront.submitLead(request, { ip, antiBotToken });

// Staff, inside the acting user's request context.
await storefront.listingSettings(userId, propertyId);
await storefront.saveListing(userId, input);
```

- **Refusals are values.** `createBooking` and `submitLead` return
  `rate_limited`, `unavailable`, `price_changed`, `idempotency_conflict`,
  `not_found` rather than throwing: a raise would roll back the counter that
  limits the caller, so the limit would never accumulate.
- **Idempotent.** The page mints one key per booking attempt; repeating it
  returns the first booking (`replayed: true`), and reusing it for a different
  request is `idempotency_conflict`.
- **Money is integer minor units and a date is `YYYY-MM-DD`.** Never a float,
  never an instant.
- Input is validated here first with the database's own bounds
  (`STOREFRONT_BOUNDS`); the database is still the boundary.
- `TurnstileVerifier` fails closed with a timeout, and reports an unreachable
  provider through `onUnreachable`.

The module reads no environment variable and opens no connection (ADR 0006).
