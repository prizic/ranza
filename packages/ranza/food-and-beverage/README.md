# @ranza/food-and-beverage

Selling food and drink at a Property (blueprint 5.6, ADR 0077): outlets, menus and
recipes, orders and the kitchen's tickets, discounts and voids, settlement to a Folio,
and the meal plans a Stay holds.

## What this module owns

The nine `fnb_*` tables (outlets, menu items, modifiers, recipe lines, meal plans, a
Stay's plan, orders, order lines, meal consumptions), their constraints, triggers and
policies, and the twenty `app.fnb_*` functions that write them, in
[`…020500`](../../../prisma/migrations/20260916020500_food_and_beverage_tables/migration.sql),
[`…020600`](../../../prisma/migrations/20260916020600_food_and_beverage_configuration_commands/migration.sql) and
[`…020700`](../../../prisma/migrations/20260916020700_food_and_beverage_order_commands/migration.sql).
The design is [`docs/features/food-and-beverage/`](../../../docs/features/food-and-beverage/edge-cases.csv)
and [ADR 0077](../../../docs/adr/0077-food-and-beverage-pos-kot-folio-posting-and-recipe-consumption.md).

## Who may reach it

All five gates of blueprint 3.5: the subscription, the `food_and_beverage` entitlement,
the `food_and_beverage` capability on the Property, the Property's reach, and an `fnb.*`
permission. Only the shipped `owner` and `manager` hold any, so no existing Organization
gains a page by this module existing.

| Permission             | Reads                | Writes                                    |
| ---------------------- | -------------------- | ----------------------------------------- |
| `fnb.view`             | orders, menus, plans | nothing                                   |
| `fnb.take_orders`      | + Guests in house    | open an order, add lines, fire, settle    |
| `fnb.kitchen`          | + the kitchen board  | move a ticket one step                    |
| `fnb.manage`           | + everything         | outlets, items, recipes, plans            |
| `fnb.void_or_discount` | —                    | void a line or an order, apply a discount |

## Invariants

- **Nothing sold is deleted.** An outlet is retired, a line and an order are voided with
  a reason, and a settled or voided order is final.
- **A line freezes what it sold.** Price, modifiers, tax rate and rule are copied when
  the line is added; a later price never rewrites it.
- **Firing is one act.** Every pending line is sent and every recipe ingredient issued
  from stock under `fnb_order_line:<line>:<item>`, or nothing is: a short or retired
  ingredient refuses the whole firing. A void does not give the stock back.
- **A Folio is charged the order's own figure or not at all.** One `charge` net of tax and
  a `tax` line per rule, to an open Folio of the Guest the order is for, in the Property's
  currency. The same key answers the same order and posts nothing more.
- **Money is integer minor units**, rounded half up, with a discount shared by largest
  remainder so its shares add up exactly.

## Contract

```ts
import { createFoodAndBeverageModule } from "@ranza/food-and-beverage";

const fnb = createFoodAndBeverageModule({ db });
const outlet = await fnb.createOutlet(userId, { propertyId, code, name, type });
const item = await fnb.createMenuItem(userId, {
  outletId,
  sku,
  name,
  category,
  priceMinor,
});
await fnb.setRecipeLine(userId, { itemId, inventoryItemId, quantityMilli });

const order = await fnb.openOrder(userId, {
  outletId,
  context: "table",
  label: "T4",
});
await fnb.addLine(userId, { orderId: order, menuItemId: item, portions: 2 });
await fnb.fireOrder(userId, order);
await fnb.advanceTicket(userId, { lineId, to: "preparing" });
await fnb.settleOrder(userId, { orderId: order, method: "cash" });
```

Also: `outlets`, `menu`, `orders`, `order`, `kitchenBoard`, `inHouseStays`, `openFolios`,
`taxRules`, `propertyCurrency`, `updateOutlet`, `updateMenuItem`, `createModifier`,
`updateModifier`, `removeRecipeLine`, `mealPlans`, `createMealPlan`, `updateMealPlan`,
`stayMealPlans`, `assignStayMealPlan`, `endStayMealPlan`, `voidLine`, `voidOrder` and
`applyDiscount`.

A refusal is a `FoodAndBeverageRefusedError` with a `reason`, and a bad input a
`FoodAndBeverageInputError` with a `field`; the host chooses the words.

## What it does not know

Splitting a bill, taking back a fired line, kitchen timing alerts, tips and service
charge, and posting cash or card to a general ledger are not built; ADR 0077 lists each
as a deferred row (`FB-DEF-*`).

## Rules

- `deps` carries the database client. Nothing here reads `process.env`, so the module
  cannot open a connection by itself.
- A command whose function returns `void` is sent with `$executeRaw`: Prisma cannot read a
  `void` column through `$queryRaw`, and only a call against a real database finds it.
