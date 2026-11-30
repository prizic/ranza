# @ranza/platform-inventory

What is held, where, and every change to it. A reusable module: it knows an
item, a location, a scope and a quantity, and cannot say what a kitchen, a
Property or a minibar is.

## The ledger is the stock

There is no `quantity` column to keep right. Stock on hand is the sum of
`inventory.movements`, a table nothing can update, delete or truncate, from any
role. A mistake is answered by a second movement, a **reversal**, that names the
first. This is what lets the numbers be trusted after the fact: the history
cannot be edited into agreeing with the balance
([ADR 0075](../../../docs/adr/0075-platform-inventory-and-immutable-stock-movements.md)).

Quantities are whole **milli-units** of the item's unit (1.5 kg is `1500`). Money
is whole **minor units** of the item's currency, per whole unit of measure. No
float exists in the schema or the API; a figure that is not a safe integer is
refused.

## Contract

```ts
const inventory = createInventoryModule({ db }); // db connects as ranza_app

await inventory.postReceipt(actorId, {
  scopeId,
  itemId,
  locationId,
  quantityMilli: 12_500, // positive: the command applies the sign
  unitCostMinor: 300, // per whole unit; defaults to the item's cost
  reason: "Delivery GRN 4711",
  idempotencyKey: "grn:4711", // a retry finds the movement it already made
});
await inventory.postIssue(actorId, { ...same, quantityMilli: 2_000 });
await inventory.postTransfer(actorId, {
  itemId,
  fromLocationId,
  toLocationId,
  quantityMilli,
  reason,
});
await inventory.reverseMovement(actorId, movementId, "Wrong delivery note");
const { rows, valuation, lowCount } = await inventory.getStockBalances(
  actorId,
  { organizationId, scopeId },
);
```

Each command also exists as `…Within(tx, input)` for a host that must make a
movement share a transaction with something else. There is no `Within` read that
skips a gate, because no read has one in code: every gate is the database's.

## What the database guarantees

| Guarantee                                     | By                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Nothing but the commands writes               | `ranza_app` holds `SELECT` and nothing else; commands are `security definer`                      |
| The five gates of blueprint 3.5               | `inventory.gate()`: Subscription, Entitlement, capability, reach, permission, one refusal for all |
| Stock never goes negative                     | a trigger on the ledger takes a lock per (item, location) and refuses the insert (`RZI01`)        |
| A transfer is both legs or neither            | one transaction; a deferred foreign key makes each leg name the other                             |
| A retry is not a second movement              | unique `(organization, idempotency_key)`, and a key lock so a racing retry replays                |
| A movement is reversed once, both legs        | unique reversal per movement, and a lock per movement or pair                                     |
| A count posts its variance against the ledger | under the same locks, once; the lines are frozen when it posts                                    |
| Every command is audited and published        | `audit.records` and `outbox.events` in the command's own transaction                              |

Permissions: `inventory.view` reads, `inventory.manage` sets up and posts,
`inventory.adjust` reverses a movement and posts a count.

## Refusals

A command raises one of: `not_permitted` (any failed gate, said alike),
`insufficient_stock`, `key_reused`, `not_reversible`, `count_state`,
`bad_transfer`, `retired`, `duplicate`. They are read from the SQLSTATE, never
from a message, as `InventoryRefusedError.reason`. Input that is wrong before it
reaches the database is `InventoryInputError`, naming the field.

## Valuation

Weighted average cost of what has come in, rounded once, to the whole minor
unit, at the end. An issue is valued at the average at the moment it happens.
It is a **reporting** valuation, not a cost-layer ledger (FIFO), and a count
variance is valued at the average of its posting time, so a count posted late
values against that day's average. ADR 0075 records both.

## Events

`inventory.movement_posted` for every movement, and `inventory.low_stock_reached`
only when a location crosses its item's reorder level on the way down, not for
every movement below it.

## Vocabulary

This module may not say Property, Guest, Resident, Stay, Reservation,
AccommodationUnit or Folio (blueprint 9.8); `pnpm test:boundaries` scans for it.
`@ranza/adapter-inventory` is where a Property becomes a scope.
