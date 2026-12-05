# @ranza/distribution

Distribution and revenue management: rate plans, seasonal rules, restrictions, channel sync and the revenue forecast (blueprint 5.16, ADR 0084).

## What this module owns

The `rate_plans`, `rate_rules`, `rate_restrictions`, `channel_connections`, `channel_sync_logs` and `channel_booking_imports` tables, their constraints, row-level security policies and the security-definer functions and invoker functions that write and read them, in
[`prisma/migrations/20260916024200_distribution_rate_plans_restrictions_and_channels`](../../../prisma/migrations/20260916024200_distribution_rate_plans_restrictions_and_channels/migration.sql) and
[`…024300_distribution_commands_quote_and_forecast`](../../../prisma/migrations/20260916024300_distribution_commands_quote_and_forecast/migration.sql), which state the end state. The design is [`docs/features/payments-distribution/`](../../../docs/features/payments-distribution/edge-cases.csv) and [ADR 0084](../../../docs/adr/0084-payment-gateways-and-distribution-revenue.md).

## Invariant: a price is integers, in one order, with one winner

`app.quote_stay_rate` prices a stay night by night: the Property's list price for the unit type, then the plan's basis points, then the single rule that wins that night, half rounding up on whole minor units (`(x * (10000 + bps) + 5000) / 10000`). The winner is chosen by priority, then by naming the unit type over naming none, then by id, so two rules never blend. A unit type with no list price is `no_base_rate` and a null total, never zero. Stop-sell is judged on every night; minimum and maximum stay and closed-to-arrival on the day of arrival; closed-to-departure on the day of departure. `calculateStayQuote` is the same arithmetic in TypeScript for a form that quotes as it is edited; a parity test holds the two to one answer, and the database's function is the one the product trusts.

## Invariant: a channel booking is one Reservation, or the reason it is not

`app.import_channel_booking` writes the Guest and the Reservation in one attempt and rolls both back when no unit is free, so a conflict leaves no Guest behind. It is idempotent on the channel's booking id, a conflict is a row that says why (`stop_sell`, `no_unit_available`, `dates_in_the_past`, `no_base_rate`, …) and can be reconsidered when what blocked it is lifted, and an imported row is history. An overbooking is a conflict a person sees, never a second Reservation on a taken night.

## Contract

```ts
import {
  createDistributionModule,
  createIcalFeedAdapter,
  createSafeIcalFetch,
  calculateStayQuote,
} from "@ranza/distribution";

const distribution = createDistributionModule({
  db,
  adapters: [createIcalFeedAdapter({ fetch: createSafeIcalFetch() })],
  report,
});
await distribution.savePlan(userId, propertyId, input);
const quote = await distribution.quote(
  userId,
  propertyId,
  planId,
  "room",
  checkIn,
  checkOut,
);
const forecast = await distribution.forecast(userId, propertyId, today);
const result = await distribution.syncChannel(userId, connectionId);
```

The forecast is what is on the books for the next 30, 60 and 90 days over the Property's sellable units, in integers; it predicts nothing.

## What is and is not a channel

`ical_feed` is real: a feed over HTTPS is read for bookings. The feed is fetched from inside the host's network, so a host passes `createSafeIcalFetch()`: it refuses an address that is not public https before resolving it, refuses every non-public address a name resolves to inside the lookup the socket connects through, follows no redirect, gives each attempt a 10 s deadline and the body a 5 MiB cap, retries a 5xx, 429 or dropped connection twice with full jitter, and rests a host that failed five calls in a row for 30 s. A refused address is `feed_not_public`, at save and at sync (PG-S8-20 to PG-S8-25). Booking.com, Expedia, Airbnb and Hotels.com need a certified partner connection that a Property cannot obtain by pasting a key, so no such adapter is shipped: a connection to one records a failed pass with `adapter_unavailable`, visibly, and `createSandboxChannelAdapter` stands in for tests. Pushing availability and prices to a channel is a capability of an adapter (`push`), and a `two_way` connection whose adapter has none says so rather than pretending.
