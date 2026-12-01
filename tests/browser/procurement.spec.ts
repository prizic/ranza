import { randomUUID } from "node:crypto";

import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./hydration";

import {
  aStaffMemberHolding,
  OWNER_EMAIL,
  signIn,
  testProperty,
} from "./front-desk";

/**
 * Procurement through the screen a purchaser and a storekeeper use (RANZ-3C).
 *
 * The pgTAP suite proves the gates and the ledger, the integration suite proves
 * the races. This proves what neither can see: that a person can buy, receive
 * into stock, and match an invoice from the screen, that every consequence is
 * reviewed before it is recorded, that the goods really are on the Inventory
 * screen afterwards, that a role sees only the buttons it may press, and that
 * the screen reads in three languages.
 *
 * Each run stamps its own supplier, item and location, because a receipt is
 * history that is never deleted.
 */
test.describe.configure({ mode: "serial" });

let propertyId = "";
let approvedInvoice = "";
let partlyReceived = "";

test.beforeAll(() => {
  propertyId = testProperty();
});

async function choose(scope: Locator, field: string, text: string | RegExp) {
  await scope.locator(`#${field}`).click();
  await scope.page().getByRole("option", { name: text }).first().click();
}

async function stockTheCatalogue(
  page: Page,
  stamp: string,
  item: string,
  place: string,
) {
  await page.goto(`/en/inventory?property=${propertyId}&tab=items`);
  await page.getByRole("button", { name: "Add location" }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.locator("#location-code").fill(`P${stamp}`);
  await dialog.locator("#location-name").fill(place);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Add item" }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.locator("#item-sku").fill(`RICE-${stamp}`);
  await dialog.locator("#item-name").fill(item);
  await dialog.locator("#item-category").fill("Dry goods");
  await dialog.locator("#item-unit").click();
  await page.getByRole("option", { name: "Kilogram" }).click();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("a purchase is raised, approved, received into stock and its invoice matched", async ({
  page,
}) => {
  const stamp = randomUUID().slice(0, 6).toUpperCase();
  const supplier = `Metro ${stamp}`;
  const item = `Rice ${stamp}`;
  const place = `Pantry ${stamp}`;

  await signIn(page);
  await stockTheCatalogue(page, stamp, item, place);

  // PR-S9-01: a supplier is added where the purchaser already is.
  await page.goto(`/en/procurement?property=${propertyId}&tab=suppliers`);
  await page.getByRole("button", { name: "Add a supplier" }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.locator("#supplier-code").fill(`M${stamp}`);
  await dialog.locator("#supplier-name").fill(supplier);
  await dialog.getByRole("button", { name: "Save the supplier" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("cell", { name: supplier, exact: true }),
  ).toBeVisible();

  // PR-S9-01: the order says who, what, how many and at what price.
  await page.getByRole("tab", { name: "Purchase orders" }).click();
  await page
    .getByRole("button", { name: "New purchase order" })
    .first()
    .click();
  dialog = page.getByRole("dialog");
  await choose(dialog, "order-supplier", supplier);
  await choose(dialog, "line-item-0", item);
  await dialog.getByLabel(/^Quantity 1/).fill("10");
  await dialog.getByLabel("Price per unit 1").fill("4.00");
  await dialog.getByLabel("Tax % 1").fill("0");
  await expect(dialog.getByText("Subtotal before tax")).toContainText("40");
  await dialog.getByRole("button", { name: "Raise the order" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const order = page.getByRole("row").filter({ hasText: supplier });
  await expect(order).toContainText("Draft");

  // PR-S9-01: with no threshold set, an order waits for somebody who may approve it.
  await order.getByRole("button", { name: "Submit" }).click();
  await expect(order).toContainText("Waiting for approval");
  await order.getByRole("button", { name: "Approve" }).click();
  await expect(order).toContainText("Approved");

  // PR-S9-01: goods are received with the quantity that came, reviewed first.
  await page.getByRole("tab", { name: "Goods receiving" }).click();
  const waiting = page.getByRole("row").filter({ hasText: supplier });
  await waiting.getByRole("button", { name: "Receive" }).click();
  dialog = page.getByRole("dialog");
  await choose(dialog, "goods-location", place);
  await dialog.getByLabel(new RegExp(item)).fill("4");
  await dialog.locator("#goods-note").fill(`DN-${stamp}`);
  await dialog.getByRole("button", { name: "Review" }).click();
  await expect(dialog.getByText("Check before you confirm")).toBeVisible();
  await dialog.getByRole("button", { name: "Put it in stock" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // PR-S9-01: the same transaction put the rice on the shelf.
  await page.goto(`/en/inventory?property=${propertyId}&tab=stock`);
  const shelf = page
    .getByRole("row")
    .filter({ hasText: item })
    .filter({ hasText: place });
  await expect(shelf).toContainText("4 kg");

  // PR-S9-01: an invoice for more than arrived is held for a reason.
  await page.goto(`/en/procurement?property=${propertyId}&tab=invoices`);
  await page.getByRole("button", { name: "Record an invoice" }).first().click();
  dialog = page.getByRole("dialog");
  await choose(dialog, "invoice-order", /PO-/);
  await dialog.locator("#invoice-number").fill(`INV-${stamp}`);
  await dialog.locator("#invoice-subtotal").fill("46.00");
  await dialog.locator("#invoice-tax").fill("0");
  await dialog.getByRole("button", { name: "Record and compare" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const invoice = page.getByRole("row").filter({ hasText: `INV-${stamp}` });
  await expect(invoice).toContainText("Differs");
  await invoice.getByRole("button", { name: "Approve the difference" }).click();
  dialog = page.getByRole("dialog");
  const accept = dialog.getByRole("button", { name: "Approve the invoice" });
  await expect(accept).toBeDisabled();
  await dialog
    .locator("#procurement-reason")
    .fill("Fuel surcharge agreed by phone");
  await accept.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(invoice).toContainText("Approved for payment");

  approvedInvoice = `INV-${stamp}`;
  partlyReceived = supplier;
});

test("an invoice is sent to payables only by someone who keeps the books", async ({
  page,
}) => {
  // PR-S9-06: a Manager may approve but is refused by finance, and is told why.
  await signIn(page);
  await page.goto(`/en/procurement?property=${propertyId}&tab=invoices`);
  let invoice = page.getByRole("row").filter({ hasText: approvedInvoice });
  await invoice.getByRole("button", { name: "Send to payables" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create the bill" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "accounting permission",
  );
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // PR-S9-06: the Owner sends it, once, after a review.
  await page.context().clearCookies();
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/procurement?property=${propertyId}&tab=invoices`);
  invoice = page.getByRole("row").filter({ hasText: approvedInvoice });
  await invoice.getByRole("button", { name: "Send to payables" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create the bill" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(invoice).toContainText("In payables");
  await expect(
    invoice.getByRole("button", { name: "Send to payables" }),
  ).toHaveCount(0);
});

test("a role that may only read sees no buttons that change anything", async ({
  page,
  request,
  baseURL,
}) => {
  // PR-S9-02: view reads; every button that writes is not drawn.
  const reader = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "procurement.view",
  ]);
  await signIn(page, reader.email);
  await page.goto(`/en/procurement?property=${propertyId}`);
  await expect(
    page.getByRole("tab", { name: "Purchase orders" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New purchase order" }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Suppliers and rules" }).click();
  await expect(
    page.getByRole("button", { name: "Add a supplier" }),
  ).toHaveCount(0);
});

test("a role that may only receive reads the screen and is offered no purchasing", async ({
  page,
  request,
  baseURL,
}) => {
  // PR-S9-03: any one of the four permissions opens the screen, so a receiver
  // does not land on an empty page; the buttons that buy are not drawn.
  const receiver = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "procurement.receive",
  ]);
  await signIn(page, receiver.email);
  await page.goto(`/en/procurement?property=${propertyId}`);
  await expect(
    page.getByRole("tab", { name: "Goods receiving" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New purchase order" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("You can read procurement here but not change it"),
  ).toHaveCount(0);

  // PR-S9-03: receiving also posts stock, so a receiver who cannot read the
  // locations is told what is missing rather than shown an empty picker.
  await page.getByRole("tab", { name: "Goods receiving" }).click();
  await page
    .getByRole("row")
    .filter({ hasText: partlyReceived })
    .getByRole("button", { name: "Receive" })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByText("There is no stock location you can put goods into"),
  ).toBeVisible();
});

test("a role with no procurement permission is told so", async ({
  page,
  request,
  baseURL,
}) => {
  // PR-S9-04: the page says the role cannot open it rather than showing nothing.
  const outsider = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "housekeeping.update_status",
  ]);
  await signIn(page, outsider.email);
  await page.goto(`/en/procurement?property=${propertyId}`);
  await expect(
    page.getByRole("heading", { name: "Your role can't open this page" }),
  ).toBeVisible();
});

test("the screen reads in Turkish and in Arabic, mirrored", async ({
  page,
}) => {
  // PR-S10-01: three languages, designed with the feature.
  await signIn(page);
  await page.goto(`/tr/procurement?property=${propertyId}`);
  await expect(
    page.getByRole("tab", { name: "Satın alma siparişleri" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

  await page.goto(`/ar/procurement?property=${propertyId}`);
  await expect(page.getByRole("tab", { name: "أوامر الشراء" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("the tab lives in the address and what is not understood means the first tab", async ({
  page,
}) => {
  // PR-S9-05: a link is a view, and what is not understood means the first tab.
  await signIn(page);
  await page.goto(`/en/procurement?property=${propertyId}&tab=nonsense`);
  await expect(
    page.getByRole("tab", { name: "Purchase orders", selected: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Requisitions" }).click();
  await expect(page).toHaveURL(/tab=requisitions/);
  await page.reload();
  await expect(
    page.getByRole("tab", { name: "Requisitions", selected: true }),
  ).toBeVisible();
});
