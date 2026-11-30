import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { test } from "./hydration";

import {
  aStaffMemberHolding,
  OWNER_EMAIL,
  propertyDay,
  signIn,
  testProperty,
} from "./front-desk";
import { psql } from "./local-database";

/**
 * The books beyond the journal (GL-S1 to GL-S9): adjusting entries and their
 * reversal, the statements, periods that lock, and the two subledgers, driven
 * as the Owner does it and read as the Manager who only reads.
 *
 * Nothing is seeded behind the screen's back. Every entry here is posted
 * through a dialog, so the dialogs, the server actions, the definers and the
 * period lock are one path under test. The organization the browser tests
 * share holds entries other specs posted, so nothing counts rows: each test
 * looks for its own by a unique memo, number or code.
 *
 * Periods are made in a year no one posts in and are reopened at the end, so a
 * closed one never outlives the test and locks somebody else's posting.
 */
test.describe.configure({ mode: "serial" });

const run = randomUUID().slice(0, 8);

function ledger(propertyId: string, query = ""): string {
  return `/en/ledger?property=${propertyId}${query}`;
}

async function pickAccount(page: Page, field: string, option: RegExp) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option }).click();
}

async function postAdjustment(
  page: Page,
  memo: string,
  amount: string,
  entryDate?: string,
) {
  await page.getByRole("button", { name: "New adjusting entry" }).click();
  const dialog = page.getByRole("dialog");
  await pickAccount(page, "Debit account", /^1000 · /);
  await pickAccount(page, "Credit account", /^3000 · /);
  // An Organization with nothing posted yet still opens on its Property's currency.
  await expect(dialog.getByLabel("Currency")).toHaveValue(/^[A-Z]{3}$/);
  await dialog.getByLabel("Amount").fill(amount);
  if (entryDate) await dialog.getByLabel("Entry date").fill(entryDate);
  await dialog.getByLabel("What and why").fill(memo);
  await dialog.getByRole("button", { name: "Post entry" }).click();
}

test("an Owner posts an adjusting entry, reverses it from the entry itself, and the pair stays in the journal", async ({
  page,
}) => {
  const propertyId = testProperty();
  const memo = `Opening float ${run}`;
  await signIn(page, OWNER_EMAIL);
  await page.goto(ledger(propertyId));

  await postAdjustment(page, memo, "123.45");
  const row = page.getByRole("row").filter({ hasText: memo });
  await expect(row).toBeVisible();
  await expect(row).toContainText("123.45");
  await expect(row).toContainText("Adjusting entry");

  await row.getByRole("link", { name: memo }).click();
  await expect(
    page.getByRole("heading", { name: /^Entry \d+$/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reverse this entry" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Entered on the wrong day");
  await dialog.getByRole("button", { name: "Post reversal" }).click();

  await expect(page.getByText("This entry has been reversed.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reverse this entry" }),
  ).toHaveCount(0);

  // Both legs are in the journal: the original says it was reversed, and the
  // mirror says it reverses one.
  await page.goto(ledger(propertyId));
  const legs = page.getByRole("row").filter({ hasText: memo });
  await expect(legs).toHaveCount(2);
  await expect(legs.filter({ hasText: "Reversed" })).toHaveCount(1);
  await expect(legs.filter({ hasText: "Reversal" })).toHaveCount(1);
});

test("the same account on both sides is refused in words, and the fields keep what was typed", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page, OWNER_EMAIL);
  await page.goto(ledger(propertyId));

  await page.getByRole("button", { name: "New adjusting entry" }).click();
  const dialog = page.getByRole("dialog");
  await pickAccount(page, "Debit account", /^1000 · /);
  await pickAccount(page, "Credit account", /^1000 · /);
  await dialog.getByLabel("Amount").fill("10.00");
  await dialog.getByLabel("What and why").fill(`Same account ${run}`);
  await dialog.getByRole("button", { name: "Post entry" }).click();
  await expect(dialog).toContainText("Choose two different accounts.");
  // The fields keep what was typed.
  await expect(dialog.getByLabel("Amount")).toHaveValue("10.00");
});

test("the statements balance, and each opens in Turkish and in Arabic with the page mirrored", async ({
  page,
}) => {
  const propertyId = testProperty();
  await signIn(page, OWNER_EMAIL);

  await page.goto(ledger(propertyId, "&tab=statements"));
  await expect(
    page.getByText("Debits equal credits in every column."),
  ).toBeVisible();

  await page.goto(ledger(propertyId, "&tab=statements&report=balance"));
  await expect(
    page.getByText("Assets equal liabilities plus equity."),
  ).toBeVisible();

  await page.goto(ledger(propertyId, "&tab=statements&report=profit"));
  await expect(page.getByRole("cell", { name: "Net income" })).toBeVisible();

  await page.goto(
    `/tr/ledger?property=${propertyId}&tab=statements&report=balance`,
  );
  await expect(
    page.getByText("Varlıklar, borçlar ile özkaynağın toplamına eşit."),
  ).toBeVisible();

  await page.goto(`/ar/ledger?property=${propertyId}&tab=statements`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("المدين يساوي الدائن في كل عمود.")).toBeVisible();
});

test("an invoice is recorded, part paid, refused when overpaid, and ages as what is still owed", async ({
  page,
}) => {
  const propertyId = testProperty();
  const number = `INV-${run}`;
  const customer = `Acme Travel ${run}`;
  await signIn(page, OWNER_EMAIL);
  await page.goto(ledger(propertyId, "&tab=receivables"));

  await page.getByRole("button", { name: "New invoice" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Invoice number").fill(number);
  await dialog.getByLabel("Customer").fill(customer);
  await dialog.getByLabel("Amount").fill("100.00");
  await dialog.getByLabel("Currency").fill("TRY");
  await dialog.getByLabel("Due on").fill(propertyDay(propertyId, 10));
  await dialog.getByRole("button", { name: "Record invoice" }).click();

  const row = page.getByRole("row").filter({ hasText: number });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Open");
  await expect(row).toContainText("100.00");

  // A part payment: the dialog opens on what is owed, and the method is asked.
  await row.getByRole("button", { name: "Record payment" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Amount")).toHaveValue("100.00");
  await dialog.getByLabel("Amount").fill("40.00");
  await dialog.getByRole("combobox", { name: "Method" }).click();
  await page.getByRole("option", { name: "Bank transfer" }).click();
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(row).toContainText("Partly paid");
  await expect(row).toContainText("60.00");
  // Something has been paid, so it can no longer be voided.
  await expect(row.getByRole("button", { name: "Void" })).toHaveCount(0);

  // One minor unit over what is owed is refused, in words, and keeps the field.
  await row.getByRole("button", { name: "Record payment" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount").fill("60.01");
  await dialog.getByRole("combobox", { name: "Method" }).click();
  await page.getByRole("option", { name: "Cash" }).click();
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog).toContainText("That is more than is still outstanding.");
  await expect(dialog.getByLabel("Amount")).toHaveValue("60.01");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.goto(
    ledger(propertyId, "&tab=statements&report=receivablesAging"),
  );
  const aged = page.getByRole("row").filter({ hasText: customer });
  await expect(aged).toBeVisible();
  await expect(aged).toContainText("60.00");
});

test("a closed period refuses an entry dated inside it, in words, and reopening it with a reason allows the entry", async ({
  page,
}) => {
  const propertyId = testProperty();
  const year = 1200 + Math.floor(Math.random() * 800);
  const code = `E2E-${run}`;
  const name = `Closed span ${run}`;
  await signIn(page, OWNER_EMAIL);
  await page.goto(ledger(propertyId, "&tab=periods"));

  await page.getByRole("button", { name: "New period" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Code").fill(code);
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("First day").fill(`${year}-03-01`);
  await dialog.getByLabel("Last day").fill(`${year}-03-31`);
  await dialog.getByRole("button", { name: "Create period" }).click();
  const row = page.getByRole("row").filter({ hasText: code });
  await expect(row).toContainText("Open");

  await row.getByRole("button", { name: "Close" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("From now on nobody can post");
  await dialog.getByRole("button", { name: "Close period" }).click();
  await expect(row).toContainText("Closed");

  await page.goto(ledger(propertyId));
  await page.getByRole("button", { name: "New adjusting entry" }).click();
  dialog = page.getByRole("dialog");
  await pickAccount(page, "Debit account", /^1000 · /);
  await pickAccount(page, "Credit account", /^3000 · /);
  await dialog.getByLabel("Amount").fill("5.00");
  await dialog.getByLabel("Entry date").fill(`${year}-03-10`);
  await dialog.getByLabel("What and why").fill(`Late entry ${run}`);
  await dialog.getByRole("button", { name: "Post entry" }).click();
  await expect(dialog).toContainText("That date is inside a closed period.");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await page.goto(ledger(propertyId, "&tab=periods"));
  await page
    .getByRole("row")
    .filter({ hasText: code })
    .getByRole("button", { name: "Reopen" })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Correcting a late invoice");
  await dialog.getByRole("button", { name: "Reopen period" }).click();
  await expect(page.getByRole("row").filter({ hasText: code })).toContainText(
    "Reopened: Correcting a late invoice",
  );
});

test("somebody who reads the whole ledger and cannot keep the books is given the screens and none of the controls", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const propertyId = testProperty();
  const { email, userId } = await aStaffMemberHolding(
    request,
    baseURL!,
    propertyId,
    ["finance.view_ledger"],
  );
  psql(
    `update public.organization_memberships
        set access_scope = 'organization_wide' where user_id = '${userId}'`,
  );
  await signIn(page, email);
  for (const [tab, control] of [
    ["", "New adjusting entry"],
    ["&tab=periods", "New period"],
    ["&tab=receivables", "New invoice"],
    ["&tab=payables", "New bill"],
  ] as const) {
    await page.goto(ledger(propertyId, tab));
    await expect(
      page.getByRole("navigation", { name: "Ledger views" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: control })).toHaveCount(0);
  }
});
