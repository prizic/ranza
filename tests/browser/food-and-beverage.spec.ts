import { randomUUID } from "node:crypto";

import { expect, test, type Locator } from "@playwright/test";

import { messages } from "../../apps/operator-workspace/src/messages";
import { aFreshProperty } from "./fresh-property";
import { aStaffMember, aStaffMemberHolding, signIn } from "./front-desk";
import { psql } from "./local-database";

/**
 * Food and beverage through the screen a waiter, a cook and a manager use
 * (ADR 0077, FB-S*).
 *
 * The pgTAP suite proves the commands and the gates; the integration suite
 * proves the races and the stock. This proves what neither can see: that a
 * manager sets an outlet and its menu up from the page, that an order is one
 * tap per item, that a ticket crosses the kitchen board a step at a time, that
 * settling to a room is one confirmed press and lands on the Folio, that a
 * Staff Member who may only look is shown no button that would refuse them,
 * and that the page draws in Turkish and Arabic with the layout mirrored.
 *
 * Every run brings its own Property, outlet, Guest and Folio, because an order
 * and a posted charge are history that is never deleted.
 */

test.describe.configure({ mode: "serial" });

const en = messages.en.foodAndBeverage;

interface Fixture {
  propertyId: string;
  stayId: string;
  folioId: string;
  roomName: string;
}

function aPropertyWithTheScreen(): Fixture {
  const { propertyId } = aFreshProperty("food", {
    capabilities: ["today", "food_and_beverage", "finance"],
  });
  const organization = psql(
    `select organization_id from public.properties where id = '${propertyId}'`,
  );
  psql(
    `insert into public.entitlements (organization_id, module_key, status)
     select '${organization}', module, 'active'
       from unnest(array['food_and_beverage', 'billing_folios']) as module
     on conflict (organization_id, module_key) do update set status = 'active';
     insert into public.property_tax_rules
       (organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category)
     values ('${organization}', '${propertyId}', 'KDV10', 'KDV 10%', 'vat', 1000, true, 'all')
     on conflict (property_id, code) do nothing`,
  );
  const tag = randomUUID().slice(0, 6).toUpperCase();
  const ids = {
    unit: randomUUID(),
    guest: randomUUID(),
    reservation: randomUUID(),
    stay: randomUUID(),
    folio: randomUUID(),
  };
  const roomName = `FB-${tag}`;
  psql(
    `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
       values ('${ids.unit}', '${propertyId}', '${organization}', '${roomName}', 'room', 2);
     insert into public.guests (id, organization_id, full_name)
       values ('${ids.guest}', '${organization}', 'Dining Guest ${tag}');
     insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on)
       values ('${ids.reservation}', '${organization}', '${propertyId}', '${ids.unit}', '${ids.guest}',
               'guest', 'checked_in', app.property_today('${propertyId}'), app.property_today('${propertyId}') + 3);
     insert into public.stays
       (id, organization_id, property_id, accommodation_unit_id, reservation_id, user_id, stay_type, status, starts_on, ends_on)
       values ('${ids.stay}', '${organization}', '${propertyId}', '${ids.unit}', '${ids.reservation}', null,
               'guest', 'in_house', app.property_today('${propertyId}'), app.property_today('${propertyId}') + 3);
     insert into public.folios (id, organization_id, property_id, stay_id, currency, status)
       values ('${ids.folio}', '${organization}', '${propertyId}', '${ids.stay}', 'TRY', 'open')`,
  );
  return { propertyId, stayId: ids.stay, folioId: ids.folio, roomName };
}

async function choose(scope: Locator, field: string, text: string | RegExp) {
  await scope.locator(`#${field}`).click();
  await scope.page().getByRole("option", { name: text }).click();
}

const address = (propertyId: string, tab: string, locale = "en") =>
  `/${locale}/food-and-beverage?property=${propertyId}&tab=${tab}`;

let fixture: Fixture;
let ownerEmail = "";
const stamp = randomUUID().slice(0, 5).toUpperCase();
const outletName = `Terrace ${stamp}`;
const itemName = `Kebab ${stamp}`;

test("FB-S14-01: a manager sets an outlet and a taxed menu item up from the Menus tab", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(240_000);
  fixture = aPropertyWithTheScreen();
  ownerEmail = (
    await aStaffMember(request, baseURL!, fixture.propertyId, "owner")
  ).email;
  await signIn(page, ownerEmail);
  await page.goto(address(fixture.propertyId, "menu"));

  // FB-S1: with no outlet the screen says what an outlet is and offers the first one.
  await expect(page.getByText(en.menu.noOutlets)).toBeVisible();
  await page.getByTestId("fnb-new-outlet").click();
  const outlet = page.getByRole("dialog");
  await outlet.locator("#fnb-outlet-name").fill(outletName);
  await outlet.locator("#fnb-outlet-code").fill(`T${stamp}`);
  await outlet.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByTestId("fnb-outlet").filter({ hasText: outletName }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("fnb-new-item").click();
  const item = page.getByRole("dialog");
  await item.locator("#fnb-item-sku").fill(`K-${stamp}`);
  await item.locator("#fnb-item-name").fill(itemName);
  await item.locator("#fnb-item-price").fill("110.00");
  await choose(item, "fnb-item-rule", /KDV10/);
  await choose(item, "fnb-item-station", en.stations.hot);
  await item.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const row = page.getByTestId("fnb-item-row").filter({ hasText: itemName });
  await expect(row).toContainText("110");
  await expect(row).toContainText("10%");

  // FB-S2: taking an item off sale is one press on its row, and says so.
  await row.getByRole("button", { name: en.menu.markUnavailable }).click();
  await expect(
    row.getByRole("button", { name: en.menu.markAvailable }),
  ).toBeVisible();
  await row.getByRole("button", { name: en.menu.markAvailable }).click();
  await expect(
    row.getByRole("button", { name: en.menu.markUnavailable }),
  ).toBeVisible();
});

test("FB-S14-02: an order is one tap per item, crosses the kitchen a step at a time and settles in cash", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signIn(page, ownerEmail);
  await page.goto(address(fixture.propertyId, "pos"));

  await page.getByTestId("fnb-new-order").first().click();
  const open = page.getByRole("dialog");
  await open.locator("#fnb-open-label").fill("T5");
  await open.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByTestId("fnb-order-panel")).toBeVisible();

  // FB-S5: the item with nothing to choose goes on with a single tap.
  await page.getByTestId("fnb-menu-item").filter({ hasText: itemName }).click();
  const line = page.getByTestId("fnb-line-row").filter({ hasText: itemName });
  await expect(line).toBeVisible();
  await expect(page.getByTestId("fnb-order-total")).toContainText("110");

  await page.getByTestId("fnb-fire").click();
  await expect(line).toContainText(en.kot.fired);

  // FB-S6: the kitchen sees the ticket and moves it one step at a time.
  await page.getByTestId("fnb-tab-kitchen").click();
  const ticket = page.getByTestId("fnb-ticket").filter({ hasText: itemName });
  await expect(ticket).toBeVisible();
  await ticket.getByTestId("fnb-advance-preparing").click();
  await expect(
    page
      .getByTestId("fnb-column-preparing")
      .getByTestId("fnb-ticket")
      .filter({ hasText: itemName }),
  ).toBeVisible();
  await page
    .getByTestId("fnb-column-preparing")
    .getByTestId("fnb-advance-ready")
    .click();
  await page
    .getByTestId("fnb-column-ready")
    .getByTestId("fnb-advance-served")
    .click();
  await expect(page.getByTestId("fnb-ticket")).toHaveCount(0);

  // FB-S9: settling is one confirmed press, and a settled order is final.
  await page.getByTestId("fnb-tab-pos").click();
  await page.getByTestId("fnb-order-row").first().click();
  await page.getByTestId("fnb-settle").click();
  const settle = page.getByRole("dialog");
  await choose(settle, "fnb-settle-method", en.methods.cash);
  await settle.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Settled: Cash.")).toBeVisible();
  await expect(page.getByTestId("fnb-settle")).toHaveCount(0);
});

test("FB-S14-03: a room order settles onto the Guest's Folio as one charge with its tax line", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signIn(page, ownerEmail);
  await page.goto(address(fixture.propertyId, "pos"));

  await page.getByTestId("fnb-new-order").first().click();
  const open = page.getByRole("dialog");
  await choose(open, "fnb-open-context", en.contexts.room_service);
  await choose(open, "fnb-open-stay", new RegExp(fixture.roomName));
  await open.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByTestId("fnb-order-panel")).toBeVisible();

  await page.getByTestId("fnb-menu-item").filter({ hasText: itemName }).click();
  await expect(
    page.getByTestId("fnb-line-row").filter({ hasText: itemName }),
  ).toBeVisible();

  // FB-S9: an order with something still unsent says why it cannot be settled yet.
  await expect(page.getByTestId("fnb-settle")).toBeDisabled();
  await expect(page.getByText(en.pos.settleNeedsFire)).toBeVisible();
  await page.getByTestId("fnb-fire").click();
  await expect(page.getByTestId("fnb-settle")).toBeEnabled();

  await page.getByTestId("fnb-settle").click();
  const settle = page.getByRole("dialog");
  await choose(settle, "fnb-settle-method", en.methods.folio_charge);
  await settle.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Settled: Charge to the room.")).toBeVisible();

  // 110.00 with 10% inside it is a charge of 100.00 and a tax line of 10.00.
  const posted = psql(
    `select string_agg(line_type || ':' || amount_minor, ',' order by line_type)
       from public.folio_lines where folio_id = '${fixture.folioId}'`,
  );
  expect(posted).toBe("charge:10000,tax:1000");
});

test("FB-S14-04: a Guest's meal plan is made, given to a room and ended with a reason", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signIn(page, ownerEmail);
  await page.goto(address(fixture.propertyId, "plans"));

  const planName = `Half board ${stamp}`;
  await page.getByTestId("fnb-new-plan").click();
  const plan = page.getByRole("dialog");
  await plan.locator("#fnb-plan-name").fill(planName);
  await plan.locator("#fnb-plan-code").fill(`HB${stamp}`);
  await plan.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByTestId("fnb-plan-row").filter({ hasText: planName }),
  ).toBeVisible();

  await page.getByTestId("fnb-assign-plan").click();
  const assign = page.getByRole("dialog");
  await choose(assign, "fnb-assign-stay", new RegExp(fixture.roomName));
  await choose(assign, "fnb-assign-plan", new RegExp(planName));
  await assign.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const given = page
    .getByTestId("fnb-assignment-row")
    .filter({ hasText: fixture.roomName });
  await expect(given).toContainText(planName);

  await given.getByRole("button", { name: en.plans.end }).click();
  const end = page.getByRole("dialog");
  await expect(end.getByTestId("fnb-dialog-submit")).toBeDisabled();
  await end.locator("#fnb-end-reason").fill("Guest moved to bed and breakfast");
  await end.getByTestId("fnb-dialog-submit").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page
      .getByTestId("fnb-assignment-row")
      .filter({ hasText: fixture.roomName }),
  ).toHaveCount(0);
});

test("FB-S14-05: somebody who may only look sees no button that would refuse them, and a role without the permissions is told so", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const looker = await aStaffMemberHolding(
    request,
    baseURL!,
    fixture.propertyId,
    ["fnb.view"],
  );
  await signIn(page, looker.email);
  await page.goto(address(fixture.propertyId, "pos"));
  // Every order of the run is settled by now, so they sit in the collapsed group.
  await page.getByText(/settled or voided order/).click();
  await expect(page.getByTestId("fnb-order-row").first()).toBeVisible();
  await expect(page.getByTestId("fnb-new-order")).toHaveCount(0);
  await page.getByTestId("fnb-order-row").first().click();
  await expect(page.getByTestId("fnb-order-panel")).toBeVisible();
  for (const control of ["fnb-fire", "fnb-settle", "fnb-discount"]) {
    await expect(page.getByTestId(control)).toHaveCount(0);
  }
  await page.getByTestId("fnb-tab-menu").click();
  await expect(page.getByTestId("fnb-new-item")).toHaveCount(0);
  await expect(page.getByTestId("fnb-edit-item")).toHaveCount(0);

  await page.context().clearCookies();
  const desk = await aStaffMember(
    request,
    baseURL!,
    fixture.propertyId,
    "front_desk",
  );
  await signIn(page, desk.email);
  await page.goto(address(fixture.propertyId, "pos"));
  await expect(page.getByTestId("fnb-new-order")).toHaveCount(0);
  await expect(page.getByTestId("fnb-order-panel")).toHaveCount(0);
});

test("FB-S14-06: the screen draws in Turkish and in Arabic with the layout mirrored and a way back to Today", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await signIn(page, ownerEmail);

  for (const locale of ["tr", "ar"] as const) {
    await page.goto(address(fixture.propertyId, "menu", locale));
    const copy = messages[locale].foodAndBeverage;
    await expect(page.getByTestId("fnb-tab-pos")).toContainText(copy.tabs.pos);
    await expect(
      page.getByTestId("fnb-item-row").filter({ hasText: itemName }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      locale === "ar" ? "rtl" : "ltr",
    );
    await expect(page.locator("main")).not.toContainText(en.heading);
    const back = page.locator("header a[aria-label]").first();
    await expect(back).toHaveAttribute("href", new RegExp(`^/${locale}/today`));
  }
});
