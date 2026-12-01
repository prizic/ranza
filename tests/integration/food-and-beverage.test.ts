/**
 * Food and beverage against a real database, as `ranza_app` (ADR 0077, FB-S*).
 *
 * The pgTAP suite proves what each function, policy and grant admits one
 * statement at a time. This proves the paths they sit on, through the module a
 * screen calls: that a day's work (menu, recipe, order, kitchen, Folio) runs
 * end to end with stock drawn once; that every command the module sends to a
 * `void` function really reaches it (Prisma cannot read a `void` column, which
 * only a real call finds); that two people firing or settling the same order at
 * once do it once; that an order the shelf cannot fill sends nothing; and that
 * who may read and write is the database's answer, not the module's.
 *
 * Each run brings its own Organizations, because an order, a stock movement and
 * a posted charge are history that is never deleted.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  createFoodAndBeverageModule,
  FoodAndBeverageInputError,
  FoodAndBeverageRefusedError,
} from "../../packages/ranza/food-and-beverage/src";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const fnb = createFoodAndBeverageModule({ db: prisma });

const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

interface Fixture {
  organization: string;
  property: string;
  manager: string;
  waiter: string;
  cook: string;
  desk: string;
  taxRule: string;
  location: string;
  flour: string;
  stay: string;
  folio: string;
}

async function exec(sql: string, ...values: unknown[]): Promise<void> {
  await owner.$executeRawUnsafe(sql, ...values);
}

async function scalar<T>(sql: string, ...values: unknown[]): Promise<T> {
  const [row] = await owner.$queryRawUnsafe<{ v: T }[]>(sql, ...values);
  if (row === undefined) throw new Error("no row");
  return row.v;
}

async function seed(label: string): Promise<Fixture> {
  const f: Fixture = {
    organization: randomUUID(),
    property: randomUUID(),
    manager: randomUUID(),
    waiter: randomUUID(),
    cook: randomUUID(),
    desk: randomUUID(),
    taxRule: randomUUID(),
    location: "",
    flour: "",
    stay: randomUUID(),
    folio: randomUUID(),
  };
  for (const [id, who] of [
    [f.manager, "manager"],
    [f.waiter, "waiter"],
    [f.cook, "cook"],
    [f.desk, "desk"],
  ] as const) {
    await exec(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `fb-${TAG}-${label}-${who}@example.test`,
    );
  }
  await exec(
    `insert into public.organizations (id, name, status) values ($1::uuid, $2, 'active')`,
    f.organization,
    `Food Integration ${label} ${TAG}`,
  );
  await exec(
    `insert into public.subscriptions (organization_id, status) values ($1::uuid, 'active')`,
    f.organization,
  );
  await exec(
    `insert into public.entitlements (organization_id, module_key, status) values
       ($1::uuid, 'food_and_beverage', 'active'), ($1::uuid, 'inventory', 'active'),
       ($1::uuid, 'billing_folios', 'active'), ($1::uuid, 'front_office', 'active')`,
    f.organization,
  );
  await exec(
    `insert into public.properties (id, organization_id, name, currency, timezone)
     values ($1::uuid, $2::uuid, 'Galata Hotel', 'TRY', 'Europe/Istanbul')`,
    f.property,
    f.organization,
  );
  await exec(
    `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
     select $1::uuid, $2::uuid, key, true
       from unnest(array['food_and_beverage','inventory','finance','front_desk']) as key`,
    f.property,
    f.organization,
  );
  await exec(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
       ($1::uuid, 'waiter', $1::uuid, 'Waiter', array['fnb.take_orders']),
       ($1::uuid, 'cook', $1::uuid, 'Cook', array['fnb.kitchen'])`,
    f.organization,
  );
  await exec(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1::uuid, $2::uuid, 'owner', $6::uuid, 'organization_wide'),
       ($1::uuid, $3::uuid, 'waiter', $1::uuid, 'organization_wide'),
       ($1::uuid, $4::uuid, 'cook', $1::uuid, 'organization_wide'),
       ($1::uuid, $5::uuid, 'front_desk', $6::uuid, 'organization_wide')`,
    f.organization,
    f.manager,
    f.waiter,
    f.cook,
    f.desk,
    SHIPPED,
  );
  await exec(
    `insert into public.property_tax_rules
       (id, organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category)
     values ($1::uuid, $2::uuid, $3::uuid, 'KDV10', 'KDV 10%', 'vat', 1000, true, 'all')`,
    f.taxRule,
    f.organization,
    f.property,
  );

  // A Guest in house with an open Folio.
  const unit = randomUUID();
  const guest = randomUUID();
  const reservation = randomUUID();
  await exec(
    `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
    unit,
    f.property,
    f.organization,
    `R-${unit.slice(0, 6)}`,
  );
  await exec(
    `insert into public.guests (id, organization_id, full_name) values ($1::uuid, $2::uuid, 'Dining Guest')`,
    guest,
    f.organization,
  );
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `insert into public.reservations
         (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'guest', 'checked_in',
               app.property_today($3::uuid), app.property_today($3::uuid) + 3)`,
      reservation,
      f.organization,
      f.property,
      unit,
      guest,
    );
    await tx.$executeRawUnsafe(
      `insert into public.stays
         (id, organization_id, property_id, accommodation_unit_id, reservation_id, user_id, stay_type, status, starts_on, ends_on)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, null, 'guest', 'in_house',
               app.property_today($3::uuid), app.property_today($3::uuid) + 3)`,
      f.stay,
      f.organization,
      f.property,
      unit,
      reservation,
    );
  });
  await exec(
    `insert into public.folios (id, organization_id, property_id, stay_id, currency, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'TRY', 'open')`,
    f.folio,
    f.organization,
    f.property,
    f.stay,
  );

  // A kitchen holding ten kilos of flour, received as the manager.
  await withOrganizationContext(prisma, { userId: f.manager }, async (tx) => {
    const [place] = await tx.$queryRaw<{ id: string }[]>`
        select app.inventory_create_location(${f.organization}::uuid, ${f.property}::uuid,
          'KITCHEN', 'Kitchen', 'kitchen') as id`;
    const [item] = await tx.$queryRaw<{ id: string }[]>`
        select app.inventory_create_item(${f.organization}::uuid, 'FLOUR', 'Flour',
          'dry goods', 'kg', 0, 300, 'TRY') as id`;
    f.location = place!.id;
    f.flour = item!.id;
    await tx.$queryRaw`
        select app.inventory_post_movement(${f.property}::uuid, ${f.flour}::uuid,
          ${f.location}::uuid, 'receipt', 10000, 300, 'Delivery of flour')`;
  });
  return f;
}

/** An outlet that draws on the kitchen, and one hot dish at 110.00 with 10% inside it and 0.5 kg of flour per portion. */
async function aMenu(f: Fixture): Promise<{ outlet: string; dish: string }> {
  const outlet = await fnb.createOutlet(f.manager, {
    propertyId: f.property,
    code: `T${randomUUID().slice(0, 5).toUpperCase()}`,
    name: "Terrace",
    type: "restaurant",
    stockLocationId: f.location,
  });
  const dish = await fnb.createMenuItem(f.manager, {
    outletId: outlet,
    sku: `D-${randomUUID().slice(0, 6)}`,
    name: "Gözleme",
    category: "main",
    priceMinor: 11000,
    taxRuleId: f.taxRule,
    station: "hot",
  });
  await fnb.setRecipeLine(f.manager, {
    itemId: dish,
    inventoryItemId: f.flour,
    quantityMilli: 500,
  });
  return { outlet, dish };
}

async function onHand(f: Fixture): Promise<number> {
  return Number(
    await scalar<bigint>(
      `select coalesce(sum(delta_milli), 0)::bigint as v from inventory.movements where item_id = $1::uuid`,
      f.flour,
    ),
  );
}

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("a day's work through the module", () => {
  it("FB-S13-01: menu, recipe, order, kitchen and Folio run end to end, and stock is drawn once", async () => {
    const f = await seed("day");
    const { outlet, dish } = await aMenu(f);

    const order = await fnb.openOrder(f.waiter, {
      outletId: outlet,
      context: "room_service",
      stayId: f.stay,
      idempotencyKey: `open-${randomUUID()}`,
    });
    await fnb.addLine(f.waiter, {
      orderId: order,
      menuItemId: dish,
      portions: 2,
    });
    expect(await fnb.fireOrder(f.waiter, order)).toBe(1);
    // Two portions of half a kilo.
    expect(await onHand(f)).toBe(9000);

    const [ticket] = await fnb.kitchenBoard(f.cook, f.property);
    expect(ticket?.status).toBe("fired");
    for (const to of ["preparing", "ready", "served"] as const) {
      await fnb.advanceTicket(f.cook, { lineId: ticket!.lineId, to });
    }
    expect(await fnb.kitchenBoard(f.cook, f.property)).toHaveLength(0);

    await fnb.settleOrder(f.waiter, {
      orderId: order,
      method: "folio_charge",
      folioId: f.folio,
      idempotencyKey: `settle-${randomUUID()}`,
    });
    const settled = await fnb.order(f.waiter, order);
    expect(settled?.status).toBe("settled");
    expect(settled?.totalMinor).toBe(22000);
    // 220.00 with 10% inside it: a charge of 200.00 and a tax line of 20.00.
    expect(
      await scalar<string>(
        `select string_agg(line_type || ':' || amount_minor, ',' order by line_type) as v
           from public.folio_lines where folio_id = $1::uuid`,
        f.folio,
      ),
    ).toBe("charge:20000,tax:2000");
  });

  it("FB-S13-02: a waiter reads the Guests in house and their open Folios, and a cook cannot take an order", async () => {
    const f = await seed("reads");
    const { outlet } = await aMenu(f);
    const stays = await fnb.inHouseStays(f.waiter, f.property);
    expect(stays).toHaveLength(1);
    expect(await fnb.openFolios(f.waiter, f.stay)).toHaveLength(1);
    await expect(
      fnb.openOrder(f.cook, {
        outletId: outlet,
        context: "table",
        label: "T1",
      }),
    ).rejects.toMatchObject({ reason: "not_permitted" });
  });
});

describe("every command that returns nothing reaches its function", () => {
  it("FB-S13-03: void, discount, retire, availability, recipe removal and plan end all run", async () => {
    const f = await seed("voids");
    const { outlet, dish } = await aMenu(f);

    const order = await fnb.openOrder(f.waiter, {
      outletId: outlet,
      context: "table",
      label: "T7",
    });
    await fnb.addLine(f.waiter, {
      orderId: order,
      menuItemId: dish,
      portions: 2,
    });
    await fnb.applyDiscount(f.manager, {
      orderId: order,
      amountMinor: 2200,
      reason: "Birthday",
    });
    expect((await fnb.order(f.manager, order))?.discountMinor).toBe(2200);

    const [line] = (await fnb.order(f.manager, order))!.lines;
    await fnb.voidLine(f.manager, { lineId: line!.id, reason: "Wrong dish" });
    expect((await fnb.order(f.manager, order))?.lines[0]?.status).toBe(
      "voided",
    );
    await fnb.voidOrder(f.manager, { orderId: order, reason: "Guest left" });
    expect((await fnb.order(f.manager, order))?.status).toBe("voided");

    const modifier = await fnb.createModifier(f.manager, {
      itemId: dish,
      name: "Extra cheese",
      priceDeltaMinor: 1500,
    });
    await fnb.updateModifier(f.manager, {
      modifierId: modifier,
      priceDeltaMinor: 2000,
      isActive: false,
    });
    const [dressed] = await fnb.menu(f.manager, outlet);
    expect(dressed?.modifiers[0]).toMatchObject({
      priceDeltaMinor: 2000,
      isActive: false,
    });

    await fnb.updateMenuItem(f.manager, { itemId: dish, isAvailable: false });
    const [item] = await fnb.menu(f.manager, outlet);
    expect(item?.isAvailable).toBe(false);

    const recipeId = item!.recipe[0]!.id;
    await fnb.removeRecipeLine(f.manager, recipeId);
    expect((await fnb.menu(f.manager, outlet))[0]?.recipe).toHaveLength(0);

    await fnb.updateOutlet(f.manager, { outletId: outlet, isActive: false });
    expect((await fnb.outlets(f.manager, f.property))[0]?.isActive).toBe(false);

    const plan = await fnb.createMealPlan(f.manager, {
      propertyId: f.property,
      code: "HB",
      name: "Half board",
      type: "hb",
      includesBreakfast: true,
      includesLunch: false,
      includesDinner: true,
      dailyRateMinor: 0,
    });
    const today = await scalar<string>(
      `select app.property_today($1::uuid)::text as v`,
      f.property,
    );
    await fnb.updateMealPlan(f.manager, {
      planId: plan,
      name: "Half board plus",
    });
    expect((await fnb.mealPlans(f.manager, f.property))[0]?.name).toBe(
      "Half board plus",
    );
    const assignment = await fnb.assignStayMealPlan(f.manager, {
      stayId: f.stay,
      planId: plan,
      from: today,
      to: today,
    });
    await fnb.endStayMealPlan(f.manager, {
      assignmentId: assignment,
      reason: "Guest changed plan",
    });
    expect(await fnb.stayMealPlans(f.manager, f.property)).toHaveLength(0);
  });
});

describe("two people at once", () => {
  it("FB-S13-04: two fires of one order draw stock once", async () => {
    const f = await seed("fire");
    const { outlet, dish } = await aMenu(f);
    const order = await fnb.openOrder(f.waiter, {
      outletId: outlet,
      context: "table",
      label: "T2",
    });
    await fnb.addLine(f.waiter, {
      orderId: order,
      menuItemId: dish,
      portions: 2,
    });

    const results = await Promise.allSettled([
      fnb.fireOrder(f.waiter, order),
      fnb.fireOrder(f.waiter, order),
    ]);
    // The second press finds nothing left to send, whichever order they land in.
    expect(results.filter((one) => one.status === "fulfilled")).toHaveLength(1);
    expect(await onHand(f)).toBe(9000);
    expect(
      await scalar<number>(
        `select count(*)::int as v from inventory.movements where reference_type = 'fnb_order_line'
            and reference_id in (select id from public.fnb_order_lines where order_id = $1::uuid)`,
        order,
      ),
    ).toBe(1);
  });

  it("FB-S13-05: two settlements of one order post one charge to the Folio", async () => {
    const f = await seed("settle");
    const { outlet, dish } = await aMenu(f);
    const order = await fnb.openOrder(f.waiter, {
      outletId: outlet,
      context: "room_service",
      stayId: f.stay,
    });
    await fnb.addLine(f.waiter, {
      orderId: order,
      menuItemId: dish,
      portions: 1,
    });
    await fnb.fireOrder(f.waiter, order);

    const results = await Promise.allSettled([
      fnb.settleOrder(f.waiter, {
        orderId: order,
        method: "folio_charge",
        folioId: f.folio,
        idempotencyKey: `s-${randomUUID()}`,
      }),
      fnb.settleOrder(f.waiter, {
        orderId: order,
        method: "folio_charge",
        folioId: f.folio,
        idempotencyKey: `s-${randomUUID()}`,
      }),
    ]);
    expect(results.filter((one) => one.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((one) => one.status === "rejected");
    expect(lost).toMatchObject({
      reason: expect.objectContaining({ reason: "order_final" }),
    });
    expect(
      await scalar<number>(
        `select count(*)::int as v from public.folio_lines where folio_id = $1::uuid and line_type = 'charge'`,
        f.folio,
      ),
    ).toBe(1);
  });
});

describe("what the shelf cannot fill", () => {
  it("FB-S13-06: an order that needs more than is on hand sends nothing and draws nothing", async () => {
    const f = await seed("short");
    const { outlet, dish } = await aMenu(f);
    const order = await fnb.openOrder(f.waiter, {
      outletId: outlet,
      context: "table",
      label: "T3",
    });
    // Twenty-one portions of half a kilo, against ten kilos.
    await fnb.addLine(f.waiter, {
      orderId: order,
      menuItemId: dish,
      portions: 21,
    });

    await expect(fnb.fireOrder(f.waiter, order)).rejects.toBeInstanceOf(
      FoodAndBeverageRefusedError,
    );
    await expect(fnb.fireOrder(f.waiter, order)).rejects.toMatchObject({
      reason: "insufficient_stock",
    });
    expect(await onHand(f)).toBe(10000);
    expect(
      (await fnb.order(f.waiter, order))?.lines.every(
        (line) => line.status === "pending",
      ),
    ).toBe(true);
  });
});

describe("who may see and do what", () => {
  it("FB-S13-07: another Organization reads nothing and settles nothing, and a bad value is an input error", async () => {
    const f = await seed("mine");
    const other = await seed("theirs");
    const { outlet, dish } = await aMenu(f);
    const order = await fnb.openOrder(f.waiter, {
      outletId: outlet,
      context: "table",
      label: "T4",
    });
    await fnb.addLine(f.waiter, {
      orderId: order,
      menuItemId: dish,
      portions: 1,
    });

    expect(await fnb.orders(other.manager, { propertyId: f.property })).toEqual(
      [],
    );
    expect(await fnb.order(other.manager, order)).toBeNull();
    await expect(
      fnb.settleOrder(other.manager, { orderId: order, method: "cash" }),
    ).rejects.toMatchObject({ reason: "not_permitted" });

    // Somebody with no food and beverage permission sees no orders at all.
    expect(await fnb.orders(f.desk, { propertyId: f.property })).toEqual([]);

    await expect(
      fnb.addLine(f.waiter, { orderId: order, menuItemId: dish, portions: 0 }),
    ).rejects.toBeInstanceOf(FoodAndBeverageInputError);
  });
});
