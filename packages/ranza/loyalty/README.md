# @ranza/loyalty

Loyalty points and add-on sales (blueprint 5.12 and 5.18, ADR 0085): an
Organization's tiers, an append-only ledger of points a Guest earns and spends,
and the add-ons a Property sells to a Stay, from the Resident's request to the
charge on the Folio.

[ADR 0085](../../../docs/adr/0085-loyalty-upsells-bookable-resources-public-api-and-webhook-encryption.md)
says why it is shaped this way;
[`docs/features/loyalty-resources-api/`](../../../docs/features/loyalty-resources-api/edge-cases.csv)
says what it owes.

## What this module owns

`loyalty_tiers`, `loyalty_point_ledger`, `upsell_offers`, `upsell_orders`, and
the `app.save_loyalty_tier`, `app.loyalty_record_points`, `app.save_upsell_offer`,
`app.create_upsell_order`, `app.decide_upsell_order` and `app.resident_*`
definers over them, in
[`20260916024500`](../../../prisma/migrations/20260916024500_loyalty_and_upsell_tables/migration.sql)
and
[`20260916024600`](../../../prisma/migrations/20260916024600_loyalty_and_upsell_commands/migration.sql).

The ledger is history: a trigger refuses UPDATE, DELETE and TRUNCATE for every
role including the table's owner, and a Guest's balance is the sum of its rows.
Redeeming takes a per-Guest lock, so two redemptions at once cannot spend the
same points. Approving an order posts exactly its total to the Stay's open Folio
once, under the Stay's lock.

A Resident reaches their own Stay's add-ons through three definers
(`resident_upsell_offers`, `resident_request_upsell`, `resident_upsell_orders`)
and has no policy on the tables, so nothing a Staff Member typed can be read by
a Resident (ADR 0009).

## Contract

```ts
import { createLoyaltyModule } from "@ranza/loyalty";

const loyalty = createLoyaltyModule({ db }); // ranza_app, never a privileged role

await loyalty.recordPoints(userId, {
  guestId,
  propertyId,
  entryKind: "earn",
  pointsDelta: 600,
  reason,
  idempotencyKey,
});
await loyalty.decideOrder(userId, orderId, "approved");
await loyalty.residentRequest(userId, {
  stayId,
  offerId,
  quantity: 2,
  note: null,
  requestKey,
});
```

A refusal is a `LoyaltyRefusedError` with a `reason`; the database's SQLSTATE is
the contract, never the text of its message.

## Rules

- Receives its client; never reads the environment (ADR 0006).
- Row-level security and the functions' own checks are the boundary; this
  module checks no permission.
- Points are never edited or removed. A correction is an `adjust` entry.
