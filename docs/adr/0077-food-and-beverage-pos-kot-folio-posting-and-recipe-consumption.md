# 0077. Food and beverage sells through gated commands, posts to a Folio as one charge, and takes its recipe from stock once

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0009](0009-a-resident-reaches-their-own-stay-not-an-organization.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0013](0013-an-interface-is-shadcn-a-feature-folder-and-a-shared-kit.md),
[ADR 0035](0035-all-inner-pages-have-a-back-button-with-proper-routing.md),
[ADR 0072](0072-a-bill-is-a-sum-of-typed-lines-and-money-that-moves-is-a-database-act.md)
and [ADR 0075](0075-platform-inventory-and-immutable-stock-movements.md).
The rows are [`docs/features/food-and-beverage/edge-cases.csv`](../features/food-and-beverage/edge-cases.csv).
Every row is `proposed`: it becomes `approved` when the owner accepts this
decision on the pull request.

## Context

Blueprint 5.6 lists Food and beverage as a Property-facing module and the
Operator Workspace had a rail place for it with nothing behind it. A restaurant,
a bar and room service share three facts that go wrong quietly. A sold item is
history, so a quantity or price edited afterwards changes what was charged. A
kitchen firing that takes stock twice, or takes none, is invisible until the
shelf is counted. And a charge posted to a Guest's Folio twice is money.

ADR 0075 already gives stock an append-only ledger written by gated commands, and
ADR 0072 says money that moves is a database act. This decision applies both to
selling food, in the Ranza tier because it speaks of Stays and Folios.

## Decision

**One module, one schema of tables, twenty commands.** `packages/ranza/food-and-beverage`
holds the module. Nine `fnb_*` tables hold outlets, menu items, modifiers, recipe
lines, meal plans, a Stay's plan, orders, order lines and meal consumptions.
`ranza_app` can only `select` from them. Every write goes through an
`app.fnb_*` security-definer function that checks the five gates of blueprint
3.5, writes `audit.records` and publishes `outbox.events` in the same
transaction. A policy bounds rows and a grant bounds columns, as ADR 0012 asks.

**Five permissions, seeded on the shipped Owner and Manager only.** `fnb.view`,
`fnb.take_orders`, `fnb.kitchen`, `fnb.manage`, `fnb.void_or_discount`. A waiter
takes orders and a cook moves tickets; neither voids or discounts.

**An order is a sum of lines, and a line freezes what it sold.** A line copies
the price, the modifiers, the tax rate and the tax rule at the moment it is
added, so a later price change rewrites nothing. A line's tax is rounded half up
on integers; an inclusive price holds its tax, and only tax added on top raises
the total. A check constraint makes an order's total equal its lines less the
discount plus that tax, so the arithmetic is the table's rule.

**Nothing sold is deleted.** An outlet is retired, a line is voided with a
reason, an order is voided with a reason. Delete triggers refuse on every table,
and an order that is settled or voided is final: only the kitchen's progress on a
settled order's tickets still moves.

**Firing takes the recipe from stock, once, or not at all.** Firing sends every
pending line to the kitchen and, for each recipe ingredient, writes an `issue`
movement through `inventory.write_movement` under the key
`fnb_order_line:<line>:<item>`, so a retry after a crash takes nothing twice. If
any ingredient is short, retired or unusable the whole firing is refused with the
ledger's own answer and nothing is fired, marked or taken. A Property that keeps
no stock fires and takes nothing, and the audit record says stock was not tracked.

**Settling is one of four ways.** `folio_charge` posts to an open Folio of the
Guest the order is for, in the Property's currency, while that Guest is in house,
and only where the Property uses `finance` and the Organization holds
`billing_folios`. It writes one `charge` line net of tax plus one `tax` line per
tax rule, under the order's own figure, and the ledger sees it through the
Folio's own event. `cash` and `card` settle the order and post nothing to any
Folio. `meal_plan_included` settles an order made of a plan's meals. The same
idempotency key answers the same order and posts nothing more; the same key for a
different way of paying is refused.

**A meal plan belongs to a Stay.** A Stay holds one plan at a time, over nights
inside the Stay, and a meal is included once a day. A consumption is a fact and
is never rewritten.

**The kitchen is a board of tickets.** A ticket with a station moves
`fired`, `preparing`, `ready`, `served`, one step at a time and never back. A line
with no station is served the moment it is fired. Kitchen progress is published
as an outbox event and is not an audit record.

**The screen** is `/food-and-beverage` with four tabs: POS and orders, Kitchen
board, Outlets, menus and recipes, Meal plans. It reads through
`foodAndBeverageViewData` on the server and writes through server actions that
return outcome unions, as the other screens do. It is Turkish, English and
Arabic, mirrors in right-to-left, and carries the back link of ADR 0035.

## Where this differs from what a reader might expect

These are choices, not oversights, and each is open to the owner:

- **Tax is held on the item** (`tax_rule_id`, `tax_bps`, `tax_inclusive`), copied
  from the rule when one is named. An item with a rate and no rule can be paid in
  cash or by card but is refused for a Folio, so an untaxed charge is never posted
  as if it were untaxed.
- **The Folio lines are inserted directly**, with category `dining` or `minibar`,
  rather than through `post_taxed_charge`, because an order carries several rules
  and one charge.
- **A void does not give stock back.** Returning flour to the shelf is a wastage
  or a receipt by someone who may adjust stock, so it stays a deliberate act
  (row FB-DEF-01).
- **Cash and card are not posted to the general ledger.** There is no cashier
  session for them to land in yet (FB-DEF-02).
- **A discount is one amount per order**, shared over its live lines by largest
  remainder so the shares add up exactly. A per-line or percentage discount is
  later (FB-DEF-04).
- **Stock is linked by a trigger, not a foreign key.** The inventory module owns
  its own schema, so `fnb_outlets.stock_location_id` and a recipe's
  `inventory_item_id` are validated by a trigger that checks the same
  Organization and, for a location, the same Property.
- **Settling allows lines that are fired but not yet served**, so a bill can be
  closed while the kitchen finishes. It refuses a line still `pending`.
- **Plans are for a Stay**, the general case. Meals by the bed in a dormitory are
  a specialisation and are deferred (FB-DEF-03).

## Not decided here

Splitting a bill (FB-DEF-07), taking back a fired line (FB-DEF-06), kitchen
timing alerts (FB-DEF-05), printed tickets, tips, service charge, and any payment
processor. None has an approved specification.

## Evidence

Each proof below was a break, a run that went red, and a restore that was checked.

- **`pnpm db:test`**, `tests/database/food_and_beverage.test.sql`, 150 assertions, each
  carrying its row id. Ten boundaries were broken in a rolled-back copy and each went
  red; the list, with the assertions that failed, is the header of the file. Two of them
  (the permission check on a void, and the Stay match on the Folio) abort the suite on a
  later step after going red, because the broken command let something through that the
  next step could not take. The unbroken file passes on a database that already holds
  food and beverage data, because its counts are scoped to its own Organizations.
- **`pnpm test:integration`**, `tests/integration/food-and-beverage.test.ts`, 7 cases
  through the module as `ranza_app`: a day end to end, each command that returns
  nothing, two fires and two settlements at once, a short shelf, and another
  Organization. Breaks: pointing `DATABASE_URL` at the owner role turned FB-S13-07 red;
  returning `voidLine`, then `updateModifier` and `updateMealPlan`, to `$queryRaw`
  turned FB-S13-03 red with Prisma's own `Failed to deserialize column of type 'void'`,
  which is why those commands use `$executeRaw`; removing the order's `for update` from
  `app.fnb_settle_order` turned FB-S13-05 red.
- **The same break on `app.fnb_fire_order` left FB-S13-04 green**, and that is a finding,
  not a pass. Without the order lock, a second firing still takes stock once because the
  ledger answers a repeated key (`fnb_order_line:<line>:<item>`) with the movement it
  already wrote, and the last update only touches lines still `pending`. The lock makes
  the second firing refuse early instead of doing that work; a test cannot tell the two
  apart, so what binds the single draw is the key, and FB-S6-12 asserts that directly.
- **`pnpm test:unit`**, `tests/unit/food-and-beverage.test.ts`: turning half-up into
  floor in the inclusive tax went red in two tests; removing the largest-remainder step
  went red in four; dropping an outlet type from the screen's list went red in the drift
  test.
- **`pnpm test:browser`**, `tests/browser/food-and-beverage.spec.ts`, six tests. Forcing
  the screen's abilities on for every role turned FB-S14-05 (a view-only role sees no
  button that would refuse them) red. The six tests depend on one another through the
  fixture the first one builds, so a single test cannot be run alone.

## Consequences

- An order's history is complete and correct by construction; the cost is that a
  mistake is reversed by a new record, never by editing the old one.
- The module depends on the inventory ledger's idempotency and on the Folio's
  event, so a change to either has to be read against this decision.
- Until FB-DEF-01 and FB-DEF-02 are decided, stock after a void and takings in
  cash are reconciled by a person, and the screen says nothing about them.
