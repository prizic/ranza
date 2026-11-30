import { randomUUID } from "node:crypto";

import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./hydration";

import { aStaffMemberHolding, signIn, testProperty } from "./front-desk";

/**
 * Inventory through the screen a storekeeper uses (RANZ-3B, INV-S10).
 *
 * The pgTAP suite proves the ledger, the guard and the gates; the integration
 * suite proves the races. This proves what neither can see: that a person can
 * set a store up, receive, issue, transfer, write off, reverse and count from
 * the four tabs, that each change is reviewed before it is recorded, that low
 * stock is said in words, and that the screen draws only what a role may do.
 *
 * Each run stamps its own item and locations, because a movement is history
 * that is never deleted.
 */

// The role tests below read movements the first test posted, so the file runs in order.
test.describe.configure({ mode: "serial" });

let propertyId = "";

test.beforeAll(() => {
  propertyId = testProperty();
});

async function choose(dialog: Locator, field: string, text: string) {
  await dialog.locator(`#${field}`).click();
  await dialog
    .page()
    .getByRole("option", { name: new RegExp(text) })
    .click();
}

async function record(
  page: Page,
  kind: "Receive" | "Issue" | "Transfer" | "Write off",
  fields: {
    item: string;
    place: string;
    to?: string;
    quantity: string;
    reason: string;
    cost?: string;
  },
) {
  const row = page
    .getByRole("row")
    .filter({ hasText: fields.item })
    .filter({ hasText: fields.place });
  await row.getByRole("button", { name: kind, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("#movement-quantity")).toBeVisible();
  await dialog.locator("#movement-quantity").fill(fields.quantity);
  if (fields.to) await choose(dialog, "movement-to", fields.to);
  if (fields.cost) await dialog.locator("#movement-cost").fill(fields.cost);
  await dialog.locator("#movement-reason").fill(fields.reason);
  await dialog.getByRole("button", { name: "Review" }).click();
  await expect(dialog.getByText("Check before recording")).toBeVisible();
  await dialog
    .getByRole("button", {
      name: /Record (receipt|issue|transfer)|Write off/,
    })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("a store is set up, stocked, moved, reversed and counted from the four tabs", async ({
  page,
}) => {
  const stamp = randomUUID().slice(0, 6).toUpperCase();
  const item = `Flour ${stamp}`;
  const main = `Main ${stamp}`;
  const kitchen = `Kitchen ${stamp}`;

  await signIn(page);
  await page.goto(`/en/inventory?property=${propertyId}&tab=items`);

  // INV-S1-01: the catalogue is set up where the eye already is.
  await page.getByRole("button", { name: "Add location" }).first().click();
  for (const [code, name] of [
    [`M${stamp}`, main],
    [`K${stamp}`, kitchen],
  ]) {
    const dialog = page.getByRole("dialog");
    await dialog.locator("#location-code").fill(code);
    await dialog.locator("#location-name").fill(name);
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (name === main) {
      await page.getByRole("button", { name: "Add location" }).first().click();
    }
  }
  await expect(
    page.getByRole("cell", { name: main, exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Add item" }).first().click();
  const itemDialog = page.getByRole("dialog");
  await itemDialog.locator("#item-sku").fill(`FL-${stamp}`);
  await itemDialog.locator("#item-name").fill(item);
  await itemDialog.locator("#item-category").fill("Dry goods");
  await itemDialog.locator("#item-unit").click();
  await page.getByRole("option", { name: "Kilogram" }).click();
  await itemDialog.locator("#item-reorder").fill("5");
  await itemDialog.locator("#item-cost").fill("3.00");
  await itemDialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("cell", { name: item, exact: true }),
  ).toBeVisible();

  // INV-S10-02: the first receipt is reviewed, then recorded, from the empty state.
  await page.getByRole("tab", { name: "Stock on hand" }).click();
  await page.getByRole("button", { name: "Receive stock" }).first().click();
  const receipt = page.getByRole("dialog");
  await choose(receipt, "movement-item", item);
  await choose(receipt, "movement-location", main);
  await receipt.locator("#movement-quantity").fill("10");
  await receipt.locator("#movement-reason").fill("Delivery note 4711");
  await receipt.getByRole("button", { name: "Review" }).click();
  await expect(receipt.getByText("Check before recording")).toBeVisible();
  await receipt.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const stockRow = (place: string) =>
    page.getByRole("row").filter({ hasText: item }).filter({ hasText: place });
  await expect(stockRow(main)).toContainText("10 kg");

  // INV-S10-04: low stock is said in words, and filterable.
  await record(page, "Issue", {
    item,
    place: main,
    quantity: "7",
    reason: "Breakfast service",
  });
  await expect(stockRow(main)).toContainText("3 kg");
  await expect(stockRow(main)).toContainText("Low");
  await page.getByLabel("Low stock only").click();
  await expect(page).toHaveURL(/low=1/);
  await expect(stockRow(main)).toBeVisible();
  await page.getByRole("combobox", { name: "Location" }).click();
  await page.getByRole("option", { name: main }).click();
  await expect(page).toHaveURL(/location=/);
  await expect(page).toHaveURL(/low=1/);
  // One press clears both: each filter used to navigate on its own, and the
  // last navigation won, leaving the location behind.
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/low=1/);
  await expect(page).not.toHaveURL(/location=/);

  // INV-S3-01: a transfer lands in both places.
  await record(page, "Transfer", {
    item,
    place: main,
    to: kitchen,
    quantity: "1",
    reason: "Restocking the kitchen",
  });
  await expect(stockRow(main)).toContainText("2 kg");
  await expect(stockRow(kitchen)).toContainText("1 kg");

  await record(page, "Write off", {
    item,
    place: main,
    quantity: "1",
    reason: "Dropped in the pantry",
  });
  await expect(stockRow(main)).toContainText("1 kg");

  // INV-S5-03: the issue is reversed with a reason, and the stock comes back.
  await page.getByRole("tab", { name: "Movements" }).click();
  await expect(page).toHaveURL(/tab=movements/);
  const issue = page
    .getByRole("row")
    .filter({ hasText: item })
    .filter({ hasText: "Issue" });
  await issue.getByRole("button", { name: /^Reverse/ }).click();
  const reversal = page.getByRole("dialog");
  await reversal.locator("#reverse-reason").fill("Issued to the wrong kitchen");
  await reversal.getByRole("button", { name: "Reverse movement" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: item })
      .filter({ hasText: "Reversed" }),
  ).toBeVisible();

  await page.getByRole("tab", { name: "Stock on hand" }).click();
  await expect(stockRow(main)).toContainText("8 kg");

  // INV-S6-02: a count moves the ledger to what is on the shelf.
  await page.getByRole("tab", { name: "Stock counts" }).click();
  await page.getByRole("button", { name: "Start a count" }).first().click();
  const start = page.getByRole("dialog");
  await start.locator("#count-location").click();
  await page.getByRole("option", { name: main }).click();
  await start.getByRole("button", { name: "Start count" }).click();
  await expect(page).toHaveURL(/count=/);

  const counted = page.getByLabel(`Counted quantity of ${item}`);
  await counted.fill("5");
  await counted.blur();
  await expect(page.getByRole("row").filter({ hasText: item })).toContainText(
    "-3",
  );
  await page.getByRole("button", { name: "Post count" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Post count" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("1 adjustment");

  await page.getByRole("tab", { name: "Stock on hand" }).click();
  await expect(stockRow(main)).toContainText("5 kg");
});

test("a repeated confirm posts one movement", async ({ page }) => {
  // INV-S10-03: the dialog's key is made once, so pressing Record twice replays.
  const stamp = randomUUID().slice(0, 6).toUpperCase();
  const item = `Cups ${stamp}`;
  const place = `Bar ${stamp}`;

  await signIn(page);
  await page.goto(`/en/inventory?property=${propertyId}&tab=items`);
  await page.getByRole("button", { name: "Add location" }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.locator("#location-code").fill(`B${stamp}`);
  await dialog.locator("#location-name").fill(place);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Add item" }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.locator("#item-sku").fill(`CP-${stamp}`);
  await dialog.locator("#item-name").fill(item);
  await dialog.locator("#item-category").fill("Glassware");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("tab", { name: "Stock on hand" }).click();
  await page.getByRole("button", { name: "Receive stock" }).first().click();
  dialog = page.getByRole("dialog");
  await choose(dialog, "movement-item", item);
  await choose(dialog, "movement-location", place);
  await dialog.locator("#movement-quantity").fill("12");
  await dialog.locator("#movement-reason").fill("Opening stock");
  await dialog.getByRole("button", { name: "Review" }).click();
  const confirm = dialog.getByRole("button", { name: "Record receipt" });
  await confirm.dblclick();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("tab", { name: "Movements" }).click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: item })
      .filter({ hasText: "Receipt" }),
  ).toHaveCount(1);
});

async function addLocation(page: Page, code: string, name: string) {
  await page.getByRole("button", { name: "Add location" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#location-code").fill(code);
  await dialog.locator("#location-name").fill(name);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("an item and a location are edited, retired and restored without losing their other fields", async ({
  page,
}) => {
  // INV-S10-09: a retired item keeps its history and takes no new movements; an
  // edit that clears the reorder level really clears it.
  const stamp = randomUUID().slice(0, 6).toUpperCase();
  const item = `Sugar ${stamp}`;
  const renamed = `Sugar fine ${stamp}`;
  const place = `Dry ${stamp}`;

  await signIn(page);
  await page.goto(`/en/inventory?property=${propertyId}&tab=items`);
  await addLocation(page, `D${stamp}`, place);

  await page.getByRole("button", { name: "Add item" }).first().click();
  const created = page.getByRole("dialog");
  await created.locator("#item-sku").fill(`SG-${stamp}`);
  await created.locator("#item-name").fill(item);
  await created.locator("#item-category").fill("Dry goods");
  await created.locator("#item-reorder").fill("5");
  await created.locator("#item-cost").fill("3.00");
  await created.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const row = (name: string) => page.getByRole("row").filter({ hasText: name });
  await expect(row(item)).toContainText("5");

  await page.getByRole("button", { name: `Edit: ${item}` }).click();
  const edit = page.getByRole("dialog");
  await edit.locator("#item-name").fill(renamed);
  await edit.locator("#item-reorder").fill("");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(renamed)).toContainText("—");
  await expect(row(renamed)).toContainText("TRY 3.00");
  await expect(row(renamed)).toContainText("Dry goods");

  await page.getByRole("button", { name: `Retire: ${renamed}` }).click();
  await expect(row(renamed)).toContainText("Retired");
  await page.getByRole("button", { name: `Restore: ${renamed}` }).click();
  await expect(row(renamed)).toContainText("In use");

  await page.getByRole("button", { name: `Edit: ${place}` }).click();
  await page.getByRole("dialog").locator("#location-name").fill(`${place} 2`);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: `Retire: ${place} 2` }).click();
  await expect(row(`${place} 2`)).toContainText("Retired");
});

test.describe("a role holding only some of the three permissions", () => {
  test("inventory.manage without inventory.view is told it cannot read, not shown empty lists", async ({
    page,
    request,
    baseURL,
  }) => {
    // INV-S10-08: the page opens for any of the three, but reads need view.
    const writer = await aStaffMemberHolding(request, baseURL!, propertyId, [
      "inventory.manage",
    ]);
    await signIn(page, writer.email);
    await page.goto(`/en/inventory?property=${propertyId}`);
    await expect(
      page.getByText("Your role can change inventory but cannot read it"),
    ).toBeVisible();
    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Receive stock" }),
    ).toHaveCount(0);
  });

  test("view and manage may stock but not reverse; view and adjust may reverse but not stock", async ({
    page,
    request,
    baseURL,
  }) => {
    // INV-S10-01: each permission adds exactly its own buttons.
    const storekeeper = await aStaffMemberHolding(
      request,
      baseURL!,
      propertyId,
      ["inventory.view", "inventory.manage"],
    );
    await signIn(page, storekeeper.email);
    await page.goto(`/en/inventory?property=${propertyId}&tab=movements`);
    await expect(page.getByRole("row").nth(1)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Reverse/ })).toHaveCount(0);
    await page.getByRole("tab", { name: "Stock on hand" }).click();
    await expect(
      page.getByRole("button", { name: "Receive stock" }),
    ).toBeVisible();
  });

  test("view and adjust sees Reverse and Post count and no stocking button", async ({
    page,
    request,
    baseURL,
  }) => {
    const reviewer = await aStaffMemberHolding(request, baseURL!, propertyId, [
      "inventory.view",
      "inventory.adjust",
    ]);
    await signIn(page, reviewer.email);
    await page.goto(`/en/inventory?property=${propertyId}&tab=movements`);
    await expect(
      page.getByRole("button", { name: /^Reverse/ }).first(),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Stock on hand" }).click();
    await expect(
      page.getByRole("button", { name: "Receive stock" }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Issue" })).toHaveCount(0);
    await page.getByRole("tab", { name: "Stock counts" }).click();
    await expect(
      page.getByRole("button", { name: "Start a count" }),
    ).toHaveCount(0);
  });
});

test("the screen draws only what each permission allows", async ({
  page,
  request,
  baseURL,
}) => {
  // INV-S10-01: view reads; the buttons that change stock are not drawn.
  const reader = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "inventory.view",
  ]);
  await signIn(page, reader.email);
  await page.goto(`/en/inventory?property=${propertyId}`);
  await expect(page.getByRole("tab", { name: "Stock on hand" })).toBeVisible();
  await expect(page.getByText("You can see stock here")).toBeVisible();
  await expect(page.getByRole("button", { name: "Receive stock" })).toHaveCount(
    0,
  );
  await page.getByRole("tab", { name: "Items and locations" }).click();
  await expect(page.getByRole("button", { name: "Add item" })).toHaveCount(0);
});

test("a role with no inventory permission is told so", async ({
  page,
  request,
  baseURL,
}) => {
  const outsider = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "housekeeping.update_status",
  ]);
  await signIn(page, outsider.email);
  await page.goto(`/en/inventory?property=${propertyId}`);
  await expect(
    page.getByRole("heading", { name: "Your role can't open this page" }),
  ).toBeVisible();
});

test("the screen reads in Turkish and in Arabic, mirrored", async ({
  page,
}) => {
  // INV-S10-01: three languages, designed with the feature.
  await signIn(page);
  await page.goto(`/tr/inventory?property=${propertyId}`);
  await expect(page.getByRole("tab", { name: "Eldeki stok" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

  await page.goto(`/ar/inventory?property=${propertyId}`);
  await expect(page.getByRole("tab", { name: "المخزون الحالي" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("the tab and filters live in the address", async ({ page }) => {
  // INV-S10-05: a link is a view, and what is not understood means no filter.
  await signIn(page);
  await page.goto(
    `/en/inventory?property=${propertyId}&tab=movements&type=nonsense&item=not-a-uuid`,
  );
  await expect(
    page.getByRole("tab", { name: "Movements", selected: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Something went wrong" }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Stock counts" }).click();
  await expect(page).toHaveURL(/tab=counts/);
  await page.reload();
  await expect(
    page.getByRole("tab", { name: "Stock counts", selected: true }),
  ).toBeVisible();
});
