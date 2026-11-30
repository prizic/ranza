import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { test } from "./hydration";

import { anArrivalToday, signIn, testProperty } from "./front-desk";
import { checkIn, openFolioOf } from "./folio-ui";

/**
 * Taxes, discounts, refunds, receipts and the go-live checklist, as the person
 * at the desk meets them (ADR 0072, rows TX-S12-* and TX-S13-*).
 *
 * The database suites prove every rule. These prove the screens can be found
 * and used: a tax rule and a catalogue item made in Configuration are
 * chargeable at once, the Folio offers every billing act on itself with a
 * preview of the tax, the receipt is numbered and prints on its own, and the
 * checklist says in words why go-live is refused.
 *
 * Each test brings its own rule, item and Guest, because a code is unique per
 * Property and checking somebody in is not an act that repeats.
 */

/** The charge's own line; its tax line also names the item, so match the start. */
function chargeRow(page: Page, tag: string) {
  return page.getByRole("row", { name: new RegExp(`^Laundry ${tag}`) });
}

async function addRuleAndItem(page: Page, propertyId: string): Promise<string> {
  const tag = randomUUID().slice(0, 6);
  const RULE = `VAT_${tag.toUpperCase()}`;
  const ITEM = `LAUNDRY_${tag.toUpperCase()}`;
  await page.goto(`/en/configuration?property=${propertyId}`);
  const section = page.locator("#taxes");
  await section.getByRole("button", { name: "Add a tax rule" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Code").fill(RULE);
  await dialog.getByLabel("Name").fill(`Test VAT ${tag}`);
  await dialog.getByLabel("Rate (%)").fill("10");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText(`Test VAT ${tag}`)).toBeVisible();

  await section.getByRole("button", { name: "Add an item" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Code").fill(ITEM);
  await dialog.getByLabel("Name").fill(`Laundry ${tag}`);
  await dialog.getByLabel("Default amount").fill("50.00");
  await dialog.getByLabel("Tax", { exact: true }).selectOption({
    label: `Test VAT ${tag}`,
  });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText(`Laundry ${tag}`)).toBeVisible();
  return tag;
}

async function aCheckedInGuest(page: Page): Promise<{
  propertyId: string;
  folioId: string;
}> {
  const propertyId = testProperty();
  const guestName = anArrivalToday(propertyId);
  await signIn(page);
  await checkIn(page, propertyId, guestName);
  return { propertyId, folioId: openFolioOf(guestName) };
}

test("TX-S12-03: a rule and an item added in Configuration are chargeable at once", async ({
  page,
}) => {
  const { propertyId, folioId } = await aCheckedInGuest(page);
  const tag = await addRuleAndItem(page, propertyId);

  await page.goto(`/en/finance?property=${propertyId}&folio=${folioId}`);
  await page.getByRole("button", { name: "Charge from the catalogue" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Item").selectOption({ label: `Laundry ${tag}` });
  // The preview says what the bill will hold before anything is posted.
  await expect(dialog.getByText("50.00 plus")).toBeVisible();
  await expect(dialog.getByText("55.00")).toBeVisible();
  await dialog.getByRole("button", { name: "Post charge" }).click();

  await expect(chargeRow(page, tag)).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "Tax" }).first(),
  ).toBeVisible();
});

test("TX-S12-02: the desk charges from the catalogue, discounts and refunds from the Folio itself", async ({
  page,
}) => {
  const { propertyId, folioId } = await aCheckedInGuest(page);
  const tag = await addRuleAndItem(page, propertyId);
  await page.goto(`/en/finance?property=${propertyId}&folio=${folioId}`);

  await page.getByRole("button", { name: "Charge from the catalogue" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Item").selectOption({ label: `Laundry ${tag}` });
  await dialog.getByRole("button", { name: "Post charge" }).click();
  await expect(chargeRow(page, tag)).toBeVisible();

  await page.getByRole("button", { name: "Discount or credit" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount").fill("5.00");
  await dialog.getByLabel("Reason").fill("Slow service");
  await dialog.getByRole("button", { name: "Post adjustment" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "Discount" }),
  ).toBeVisible();

  // More than the bill holds is refused in words, and the dialog stays open.
  await page.getByRole("button", { name: "Discount or credit" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount").fill("500.00");
  await dialog.getByLabel("Reason").fill("Too much");
  await dialog.getByRole("button", { name: "Post adjustment" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Split the bill" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name of the bill").fill("Company");
  await dialog.getByLabel("Billed to").fill("Acme Ltd");
  await dialog.getByRole("button", { name: "Open bill" }).click();
  await expect(
    page.getByRole("navigation", { name: "Bills of this stay" }),
  ).toContainText("Acme Ltd");
});

test("TX-S12-01: the receipt lists the lines that stand and prints without the workspace around it", async ({
  page,
}) => {
  const { propertyId, folioId } = await aCheckedInGuest(page);
  const tag = await addRuleAndItem(page, propertyId);
  await page.goto(`/en/finance?property=${propertyId}&folio=${folioId}`);
  await page.getByRole("button", { name: "Charge from the catalogue" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Item").selectOption({ label: `Laundry ${tag}` });
  await dialog.getByRole("button", { name: "Post charge" }).click();
  await expect(chargeRow(page, tag)).toBeVisible();

  await page.getByTestId("receipt-link").click();
  await expect(page).toHaveURL(/\/receipt\?property=/);
  const number = page.getByTestId("receipt-number");
  await expect(number).toContainText(/\d{4}-\d{6}/);
  const issued = await number.textContent();
  await expect(page.getByTestId("receipt-totals")).toContainText("55.00");

  // Reading it again never burns a number.
  await page.reload();
  await expect(page.getByTestId("receipt-number")).toHaveText(issued ?? "");

  // On paper the receipt is the whole page.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("receipt")).toHaveCSS("position", "fixed");

  // The way up is the Folio it is for, not Today (ADR 0035).
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(new RegExp(`folio=${folioId}`));
});

test("TX-S13-01: go-live cannot be approved while another step is open", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page);
  await page.goto(`/en/configuration?property=${propertyId}`);
  const section = page.locator("#readiness");
  await expect(section.getByTestId("onboarding-progress")).toBeVisible();

  const step = section.locator('[data-step="go_live_approved"]');
  await step.getByLabel("Status").selectOption({ label: "Signed off" });
  await step.getByRole("button", { name: "Save step" }).click();
  await expect(step.getByRole("alert")).toContainText(
    "Every other step must be signed off",
  );
});
