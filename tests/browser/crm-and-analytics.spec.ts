import path from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./hydration";

import { messages } from "../../apps/operator-workspace/src/messages";
import {
  OWNER_EMAIL,
  aStaffMemberHolding,
  analyticsAtTheTestProperty,
  signIn,
  testProperty,
} from "./front-desk";
import { psql } from "./local-database";
import { aSettledMonth } from "./reported-months";

/**
 * CRM and the cross-department figures in a browser (ADR 0080,
 * docs/features/crm).
 *
 * The rules are proved against a database in tests/database and
 * tests/integration. What only a browser can show is that a person reaches
 * them: the Customers screen opens in each language and mirrors in Arabic, an
 * account is made and opened where it is made, a reader who may not see money
 * is told so rather than shown a zero, and the CSV a download link points at
 * holds what the screen holds and no more.
 */

const EVIDENCE = path.resolve(__dirname, "../../docs/evidence/m1/RANZ-CRM");
const LOCALES = ["en", "tr", "ar"] as const;
const crmWords = messages.en.crm;
const crossWords = messages.en.analyticsCrossModule;

function organizationOf(propertyId: string): string {
  return psql(
    `select organization_id from public.properties where id = '${propertyId}'`,
  );
}

/** CRM bought by the Organization and switched on at the Property. */
function crmAt(propertyId: string): void {
  const organization = organizationOf(propertyId);
  psql(
    `insert into public.entitlements (organization_id, module_key)
     values ('${organization}', 'crm'), ('${organization}', 'maintenance')
     on conflict (organization_id, module_key) do nothing`,
  );
  psql(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ('${propertyId}', '${organization}', 'crm', true),
            ('${propertyId}', '${organization}', 'maintenance', true)
     on conflict (property_id, capability_key) do update set enabled = true`,
  );
}

const crmUrl = (propertyId: string, locale = "en", query = "") =>
  `/${locale}/crm?property=${propertyId}${query}`;

const reportUrl = (propertyId: string, locale = "en") =>
  `/${locale}/analytics?property=${propertyId}&month=2026-02`;

async function expectMirrored(page: Page, locale: string): Promise<void> {
  await expect(page.locator("html")).toHaveAttribute(
    "dir",
    locale === "ar" ? "rtl" : "ltr",
  );
}

test("an account is opened where it is made, and the screen reads in every language", async ({
  page,
}) => {
  const property = testProperty();
  crmAt(property);
  await signIn(page, OWNER_EMAIL);

  const name = `Acme Travel ${Date.now()}`;
  await page.goto(crmUrl(property));
  await expectMirrored(page, "en");
  await page.getByRole("button", { name: crmWords.account.new }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(crmWords.account.name, { exact: true }).fill(name);
  await dialog.getByRole("button", { name: crmWords.account.create }).click();

  await expect(page.getByRole("link", { name })).toBeVisible();
  await page.getByRole("link", { name }).click();
  // An inner page carries its way back, to the list, keeping the Property
  // (ADR 0035).
  const back = page.getByRole("link", { name: /back|geri|رجوع/i }).first();
  await expect(back).toHaveAttribute("href", /\/crm\?property=/);
  await page.screenshot({ path: path.join(EVIDENCE, "account-detail.png") });

  for (const locale of LOCALES) {
    await page.goto(crmUrl(property, locale));
    await expectMirrored(page, locale);
    const words = messages[locale].crm;
    await expect(
      page.getByRole("navigation", { name: words.viewsLabel }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: words.tabs.campaigns }),
    ).toBeVisible();
    await page.screenshot({ path: path.join(EVIDENCE, `crm-${locale}.png`) });
  }
});

test("each tab opens, and a tab with nothing says so rather than showing a blank", async ({
  page,
}) => {
  const property = testProperty();
  crmAt(property);
  await signIn(page, OWNER_EMAIL);
  for (const tab of ["consent", "campaigns", "feedback"] as const) {
    const response = await page.goto(crmUrl(property, "en", `&tab=${tab}`));
    expect(response?.status()).toBe(200);
    await expect(page.locator("main")).not.toBeEmpty();
    await expect(
      page.getByRole("link", { name: crmWords.tabs[tab] }),
    ).toHaveAttribute("aria-current", "page");
  }
});

test("the analytics screen sets what the other departments recorded beside the month", async ({
  page,
}) => {
  const property = aSettledMonth();
  crmAt(property.propertyId);
  await signIn(page, OWNER_EMAIL);
  await page.goto(reportUrl(property.propertyId));

  const section = page.getByRole("region", { name: crossWords.heading });
  await expect(section).toBeVisible();
  const revenue = section.getByRole("region", {
    name: crossWords.revenue.heading,
  });
  // Room nights 200.00 (A, after the correction) + 240.00 (B) + 200.00 (C);
  // other charges 30.00, the 20.00 that was reversed netting to nothing.
  await expect(revenue).toContainText("TRY 640.00");
  await expect(revenue).toContainText("TRY 30.00");
  await expect(revenue).toContainText("TRY 670.00");
  await expect(
    section.getByRole("region", { name: crossWords.outOfOrder.heading }),
  ).toContainText("0 nights out of order");
  await section.screenshot({
    path: path.join(EVIDENCE, "cross-module-en.png"),
  });

  const download = section.getByRole("link", { name: crossWords.download });
  await expect(download).toHaveAttribute(
    "href",
    `/api/analytics/export?property=${property.propertyId}&month=2026-02`,
  );
  const csv = await page.request.get(
    `/api/analytics/export?property=${property.propertyId}&month=2026-02`,
  );
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const body = await csv.text();
  expect(body.split("\r\n")[0]).toBe("section,key,value,currency,status");
  expect(body).toContain("revenue_by_category,room,64000,TRY,ok");
  expect(body).toContain("revenue_by_category,total,67000,TRY,ok");
});

test("a month is set beside the same month a year earlier", async ({
  page,
}) => {
  const property = aSettledMonth();
  crmAt(property.propertyId);
  await signIn(page, OWNER_EMAIL);
  await page.goto(reportUrl(property.propertyId));
  // February 2025 has no history here: the comparison says there is nothing
  // to compare, not a change of zero.
  const comparison = page.getByRole("region", {
    name: /February 2025/,
  });
  await expect(comparison).toContainText(
    messages.en.analyticsCrossModule.comparison.noPrior,
  );
});

test("a reader who may not see money is told so, and the file holds no figure for them", async ({
  page,
  request,
  baseURL,
}) => {
  const property = aSettledMonth();
  crmAt(property.propertyId);
  const { email } = await aStaffMemberHolding(
    request,
    baseURL!,
    property.propertyId,
    ["finance.view_ledger"],
  );
  await signIn(page, email);
  await page.goto(reportUrl(property.propertyId));

  const section = page.getByRole("region", { name: crossWords.heading });
  await expect(
    section.getByRole("region", { name: crossWords.revenue.heading }),
  ).toContainText(crossWords.notAvailable);
  await expect(
    section.getByRole("region", { name: crossWords.feedback.heading }),
  ).toContainText(crossWords.notAvailable);
  await expect(section).not.toContainText("TRY");

  const csv = await page.request.get(
    `/api/analytics/export?property=${property.propertyId}&month=2026-02`,
  );
  expect(csv.status()).toBe(200);
  const body = await csv.text();
  expect(body).toContain("revenue_by_category,all,,,not_available");
  expect(body).toContain("headline,total_revenue_minor,,,not_available");
  expect(body).not.toContain(",64000,");
});

test("the export refuses a stranger, and an unreachable Property is not told apart from a missing one", async ({
  page,
  request,
}) => {
  const property = aSettledMonth();
  const signedOut = await request.get(
    `/api/analytics/export?property=${property.propertyId}&month=2026-02`,
  );
  expect(signedOut.status()).toBe(401);

  await signIn(page, OWNER_EMAIL);
  const missing = await page.request.get(
    "/api/analytics/export?property=00000000-0000-4000-8000-000000000000",
  );
  expect(missing.status()).toBe(404);
  const notAnId = await page.request.get("/api/analytics/export?property=x");
  expect(notAnId.status()).toBe(404);
});

test("the analytics section reads in Turkish and mirrors in Arabic", async ({
  page,
}) => {
  const property = aSettledMonth();
  crmAt(property.propertyId);
  await signIn(page, OWNER_EMAIL);
  for (const locale of ["tr", "ar"] as const) {
    await page.goto(reportUrl(property.propertyId, locale));
    await expectMirrored(page, locale);
    await expect(
      page.getByRole("region", {
        name: messages[locale].analyticsCrossModule.heading,
      }),
    ).toBeVisible();
    await page
      .getByRole("region", {
        name: messages[locale].analyticsCrossModule.heading,
      })
      .screenshot({ path: path.join(EVIDENCE, `cross-module-${locale}.png`) });
  }
});

test("a draft is sent only after a confirmation that says it cannot be taken back", async ({
  page,
}) => {
  const property = testProperty();
  crmAt(property);
  await signIn(page, OWNER_EMAIL);
  const name = `Autumn offer ${Date.now()}`;
  await page.goto(crmUrl(property, "en", "&tab=campaigns"));
  await page.getByRole("button", { name: crmWords.campaign.new }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(crmWords.campaign.name, { exact: true }).fill(name);
  for (const language of ["Turkish", "English", "Arabic"]) {
    const subject = dialog.getByLabel(`Subject in ${language}`);
    if (await subject.count()) await subject.fill("Hello");
    const body = dialog.getByLabel(`Message in ${language}`);
    if (await body.count()) await body.fill("A short note");
  }
  await dialog.getByRole("button", { name: crmWords.campaign.create }).click();

  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText(crmWords.campaign.statuses.draft);
  await row.getByRole("button", { name: crmWords.send.trigger }).click();

  const confirm = page.getByRole("dialog");
  await expect(confirm).toContainText(crmWords.send.final);
  await page.screenshot({ path: path.join(EVIDENCE, "send-confirmation.png") });
  // Leaving without sending changes nothing: the draft is still a draft.
  await page.keyboard.press("Escape");
  await expect(row).toContainText(crmWords.campaign.statuses.draft);
});

test("a role that may only read customers is offered nothing that writes", async ({
  page,
  request,
  baseURL,
}) => {
  const property = testProperty();
  crmAt(property);
  const { email } = await aStaffMemberHolding(request, baseURL!, property, [
    "crm.view",
  ]);
  await signIn(page, email);
  for (const tab of ["accounts", "consent", "campaigns", "feedback"] as const) {
    await page.goto(crmUrl(property, "en", `&tab=${tab}`));
    await expect(page.locator("main")).toBeVisible();
    for (const writer of [
      crmWords.account.new,
      crmWords.campaign.new,
      crmWords.send.trigger,
      crmWords.feedback.record,
    ]) {
      await expect(
        page.getByRole("button", { name: writer, exact: true }),
      ).toHaveCount(0);
    }
  }
  // Accounts belong to the whole Organization and this role reaches one
  // Property: the screen says so instead of showing an empty list.
  await page.goto(crmUrl(property));
  await expect(page.locator("main")).toContainText(
    crmWords.accounts.wholeOrganizationTitle,
  );
});

test("a Guest's privacy tab says campaigns obey the consent log and links to it", async ({
  page,
}) => {
  const property = testProperty();
  crmAt(property);
  const guest = psql(
    `insert into public.guests (organization_id, full_name)
     select organization_id, 'Consent link ${Date.now()}'
       from public.properties where id = '${property}'
     returning id`,
  );
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/guests/${guest}?property=${property}`);
  await page.getByRole("tab", { name: "Privacy and KVKK" }).click();
  const link = page.getByRole("link", {
    name: messages.en.guests.privacy.consent.logLink,
  });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", new RegExp(`guest=${guest}`));
  await expect(page.locator("main")).toContainText(
    messages.en.guests.privacy.consent.logNote,
  );
  await link.click();
  await expect(page).toHaveURL(/\/crm\?.*tab=consent/);
});

/** Fills every language a campaign dialog offers, so the send language is covered. */
async function fillCampaignWords(dialog: Locator) {
  for (const language of ["Turkish", "English", "Arabic"]) {
    const subject = dialog.getByLabel(`Subject in ${language}`);
    if (await subject.count()) await subject.fill("Hello");
    const body = dialog.getByLabel(`Message in ${language}`);
    if (await body.count()) await body.fill("A short note");
  }
}

test("a campaign is drafted, edited, sent and cancelled, and each change is kept", async ({
  page,
}) => {
  const property = testProperty();
  crmAt(property);
  await signIn(page, OWNER_EMAIL);
  const stamp = Date.now();
  const sent = `Sent offer ${stamp}`;
  const edited = `Edited offer ${stamp}`;
  const withdrawn = `Withdrawn offer ${stamp}`;
  await page.goto(crmUrl(property, "en", "&tab=campaigns"));

  await page.getByRole("button", { name: crmWords.campaign.new }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel(crmWords.campaign.name, { exact: true }).fill(sent);
  await fillCampaignWords(dialog);
  await dialog.getByRole("button", { name: crmWords.campaign.create }).click();
  const row = page.getByRole("row").filter({ hasText: sent });
  await expect(row).toContainText(crmWords.campaign.statuses.draft);

  // Edit: the new name is what the list holds after a reload, not only on screen.
  await row.getByRole("button", { name: crmWords.campaign.edit }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel(crmWords.campaign.name, { exact: true }).fill(edited);
  await dialog
    .getByRole("button", { name: crmWords.campaign.saveChanges })
    .click();
  await page.reload();
  const editedRow = page.getByRole("row").filter({ hasText: edited });
  await expect(editedRow).toContainText(crmWords.campaign.statuses.draft);

  // Send: one confirmation, then the row says Sent and shows its counts.
  await editedRow.getByRole("button", { name: crmWords.send.trigger }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: crmWords.send.submit })
    .click();
  await expect(editedRow).toContainText(crmWords.campaign.statuses.sent);
  await page.reload();
  await expect(page.getByRole("row").filter({ hasText: edited })).toContainText(
    crmWords.campaign.statuses.sent,
  );
  await page.screenshot({ path: path.join(EVIDENCE, "campaign-sent.png") });

  // A second draft is cancelled and stays cancelled.
  await page.getByRole("button", { name: crmWords.campaign.new }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel(crmWords.campaign.name, { exact: true })
    .fill(withdrawn);
  await fillCampaignWords(dialog);
  await dialog.getByRole("button", { name: crmWords.campaign.create }).click();
  const second = page.getByRole("row").filter({ hasText: withdrawn });
  await second.getByRole("button", { name: crmWords.campaign.cancel }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: crmWords.campaign.cancelSubmit })
    .click();
  await page.reload();
  await expect(
    page.getByRole("row").filter({ hasText: withdrawn }),
  ).toContainText(crmWords.campaign.statuses.cancelled);
});

test("a segment is renamed and feedback is recorded and then answered, each kept", async ({
  page,
}) => {
  const property = testProperty();
  crmAt(property);
  await signIn(page, OWNER_EMAIL);
  const stamp = Date.now();

  await page.goto(crmUrl(property, "en", "&tab=consent"));
  await page.getByRole("button", { name: crmWords.segment.new }).click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel(crmWords.segment.name, { exact: true })
    .fill(`Regulars ${stamp}`);
  await dialog.getByRole("button", { name: crmWords.segment.create }).click();
  const segment = page
    .getByRole("row")
    .filter({ hasText: `Regulars ${stamp}` });
  await segment.getByRole("button", { name: crmWords.segment.edit }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel(crmWords.segment.name, { exact: true })
    .fill(`Loyal ${stamp}`);
  await dialog
    .getByRole("button", { name: crmWords.segment.saveChanges })
    .click();
  await page.reload();
  await expect(page.locator("main")).toContainText(`Loyal ${stamp}`);
  await expect(page.locator("main")).not.toContainText(`Regulars ${stamp}`);

  await page.goto(crmUrl(property, "en", "&tab=feedback"));
  await page.getByRole("button", { name: crmWords.feedback.record }).click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel(crmWords.feedback.comment, { exact: true })
    .fill(`Lovely stay ${stamp}`);
  await dialog
    .getByRole("button", { name: crmWords.feedback.recordSubmit })
    .click();
  const feedback = page
    .getByRole("listitem")
    .filter({ hasText: `Lovely stay ${stamp}` });
  await expect(feedback).toBeVisible();
  await feedback
    .getByRole("button", { name: crmWords.feedback.answer })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel(crmWords.feedback.response, { exact: true })
    .fill(`Thank you ${stamp}`);
  await dialog
    .getByRole("button", { name: crmWords.feedback.answerSubmit })
    .click();
  await page.reload();
  const answered = page
    .getByRole("listitem")
    .filter({ hasText: `Lovely stay ${stamp}` });
  await expect(answered).toContainText(`Thank you ${stamp}`);
  // Answered once: the answer is not offered a second time.
  await expect(
    answered.getByRole("button", { name: crmWords.feedback.answer }),
  ).toHaveCount(0);
});

test("a role that manages customers but may not send is offered no Send", async ({
  page,
  request,
  baseURL,
}) => {
  const property = testProperty();
  crmAt(property);
  const { email } = await aStaffMemberHolding(request, baseURL!, property, [
    "crm.view",
    "crm.manage",
  ]);
  await signIn(page, email);
  await page.goto(crmUrl(property, "en", "&tab=campaigns"));
  await expect(
    page.getByRole("button", { name: crmWords.campaign.new }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: crmWords.send.trigger, exact: true }),
  ).toHaveCount(0);
});

test("the readiness block reads the real housekeeping board", async ({
  page,
}) => {
  // Three rooms (Room 1, Room 2, Suite 1) at a Property with housekeeping on.
  const property = aSettledMonth();
  crmAt(property.propertyId);
  psql(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ('${property.propertyId}', '${organizationOf(property.propertyId)}', 'housekeeping', true)
     on conflict (property_id, capability_key) do update set enabled = true`,
  );
  await signIn(page, OWNER_EMAIL);
  await page.goto(reportUrl(property.propertyId));
  const readiness = page.getByRole("region", {
    name: crossWords.readiness.heading,
  });
  await expect(readiness).toContainText(/\d+ of 3 rooms in service/);
  await expect(readiness).not.toContainText(crossWords.notAvailable);
});

test("a period with no activity still shows the other departments, and says a Property with no board has none", async ({
  page,
}) => {
  // The browser tests' own Property has no rooms: its current month has no
  // activity and no board, so the report says so and still draws the rest.
  const property = testProperty();
  crmAt(property);
  analyticsAtTheTestProperty();
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/analytics?property=${property}`);
  await expect(page.locator("main")).toContainText(
    messages.en.analytics.month.noActivityDescription,
  );
  const section = page.getByRole("region", { name: crossWords.heading });
  await expect(section).toBeVisible();
  await expect(
    section.getByRole("region", { name: crossWords.outOfOrder.heading }),
  ).toContainText("0 nights out of order");
  await expect(
    section.getByRole("region", { name: crossWords.readiness.heading }),
  ).toContainText(crossWords.notAvailable);
});

test("the download link hands over the file", async ({ page }) => {
  const property = aSettledMonth();
  crmAt(property.propertyId);
  await signIn(page, OWNER_EMAIL);
  await page.goto(reportUrl(property.propertyId));
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: crossWords.download }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("analytics-2026-02.csv");
});
