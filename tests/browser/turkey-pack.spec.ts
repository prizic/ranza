import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { messages } from "../../apps/operator-workspace/src/messages";
import {
  aStaffMemberHolding,
  EMAIL,
  OWNER_EMAIL,
  signIn,
  testProperty,
  whenHydrated,
} from "./front-desk";
import { psql } from "./local-database";

/**
 * The Turkey pack, through the screens a front office and its accountant use
 * (ADR 0083, TR-S5-*): police identity reporting, e-Arşiv / e-Fatura and KVKK.
 *
 * The pgTAP suite proves the database, the integration suite the module and the
 * unit suites the words and the arithmetic. This proves what none of them can
 * see: that the tabs exist and open, that "Prepare and download" is one press
 * and the file arrives with the whole identity number while the page and the
 * ledger show it masked, that a Folio offers its own way to an invoice and the
 * document's totals are the Folio's, that a cancelled document keeps its
 * number on the list, that a KVKK request carries its thirty days, and that
 * somebody whose role holds no compliance permission is shown neither the
 * screen nor the link.
 *
 * Each run brings its own Guests, Unit, Folio and series prefix, because a
 * dispatch and a fiscal document are history that is never deleted.
 */

const c = messages.en.compliance;
const PASSPORT_PREFIX = "U";

function organizationOf(propertyId: string): string {
  return psql(
    `select organization_id from public.properties where id = '${propertyId}'`,
  );
}

/** The pack switched on for the Organization and the Property, as a purchase and a switch would. */
function withThePack(propertyId: string): string {
  const organization = organizationOf(propertyId);
  psql(
    `insert into public.entitlements (organization_id, module_key, status)
     values ('${organization}', 'turkey_pack', 'active')
     on conflict (organization_id, module_key) do update set status = 'active'`,
  );
  psql(
    `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
     values ('${propertyId}', '${organization}', 'turkey_pack', true)
     on conflict (property_id, capability_key) do update set enabled = true`,
  );
  return organization;
}

interface Resident {
  guestName: string;
  passport: string;
  folioId: string;
}

/** A foreign Guest in house with a Folio carrying a taxed charge of 1,000.00 plus 10%. */
function aGuestInHouse(propertyId: string): Resident {
  const tag = randomUUID().slice(0, 8);
  const guestName = `Turkey Guest ${tag}`;
  const passport = `${PASSPORT_PREFIX}${Math.floor(1_000_000 + Math.random() * 8_999_999)}`;
  const ids = {
    unit: randomUUID(),
    guest: randomUUID(),
    reservation: randomUUID(),
    stay: randomUUID(),
    folio: randomUUID(),
  };
  const organization = organizationOf(propertyId);
  const manager = psql(
    `select id from public.users where lower(email) = lower('${EMAIL}')`,
  );
  psql(
    `insert into public.property_tax_rules
       (organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category)
     values ('${organization}', '${propertyId}', 'KDV10', 'KDV 10%', 'vat', 1000, false, 'all')
     on conflict (property_id, code) do nothing`,
  );
  psql(
    `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
       values ('${ids.unit}', '${propertyId}', '${organization}', 'TR-${tag}', 'room', 2);
     insert into public.guests (id, organization_id, full_name)
       values ('${ids.guest}', '${organization}', '${guestName}');
     insert into public.guest_particulars
       (guest_id, organization_id, date_of_birth, nationality, document_type, document_number)
       values ('${ids.guest}', '${organization}', '1985-11-02', 'GB', 'passport', '${passport}');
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
  psql(
    `begin;
     select app.set_request_context('${manager}');
     set local role ranza_app;
     select app.post_taxed_charge('${ids.folio}', 'Room, 3 nights', 100000,
       (select id from public.property_tax_rules where property_id = '${propertyId}' and code = 'KDV10'),
       null, 'tr-room-${tag}');
     commit`,
  );
  return { guestName, passport, folioId: ids.folio };
}

async function downloadedText(
  page: Page,
  press: () => Promise<void>,
): Promise<{ name: string; text: string }> {
  const download = page.waitForEvent("download");
  await press();
  const file = await download;
  return {
    name: file.suggestedFilename(),
    text: readFileSync((await file.path())!, "utf8"),
  };
}

function compliance(propertyId: string, query = ""): string {
  return `/en/compliance?property=${propertyId}${query}`;
}

test.describe.configure({ mode: "serial" });

let propertyId: string;

test.beforeAll(() => {
  propertyId = testProperty();
  withThePack(propertyId);
});

test("TR-S5-30: the owner turns reporting on, prepares a report in one press and the ledger holds the number masked", async ({
  page,
}) => {
  const guest = aGuestInHouse(propertyId);
  await signIn(page, OWNER_EMAIL);
  await page.goto(compliance(propertyId));

  await expect(page.getByRole("tab", { name: c.tabs.kbs })).toBeVisible();
  await expect(page.getByRole("tab", { name: c.tabs.gib })).toBeVisible();
  await expect(page.getByRole("tab", { name: c.tabs.kvkk })).toBeVisible();

  await page.getByLabel(c.kbs.facilityCode).fill("KBS-E2E-01");
  const enabled = page.getByLabel(c.kbs.enabled);
  await whenHydrated(enabled);
  await enabled.check();
  await page.getByRole("button", { name: c.common.save, exact: true }).click();
  await expect(page.getByText(c.kbs.saved)).toBeVisible();

  const row = page
    .getByTestId("kbs-queue-row")
    .filter({ hasText: guest.guestName });
  await expect(row).toBeVisible();
  // The queue describes the document and never shows the number.
  await expect(row).toContainText(c.kbs.docTypes.passport);
  await expect(row).not.toContainText(guest.passport);

  const prepare = row.getByRole("button", { name: c.kbs.prepare });
  await whenHydrated(prepare);
  const file = await downloadedText(page, () => prepare.click());
  expect(file.name).toMatch(/^kbs-check_in-.*\.xml$/);
  // The file is the report, so it carries the whole number.
  expect(file.text).toContain(guest.passport);

  // The ledger holds it masked, and the page nowhere shows the whole number.
  const ledger = page.getByTestId("kbs-ledger-row").first();
  await expect(ledger).toContainText(c.kbs.statuses.pending);
  await expect(ledger).toContainText(guest.passport.slice(-4));
  await expect(page.locator("body")).not.toContainText(guest.passport);
  await expect(row).toHaveCount(0);
});

test("TR-S5-31: a report is marked as reported with the authority's reference, and the file can be downloaded again", async ({
  page,
}) => {
  const guest = aGuestInHouse(propertyId);
  await signIn(page, OWNER_EMAIL);
  await page.goto(compliance(propertyId));
  const row = page
    .getByTestId("kbs-queue-row")
    .filter({ hasText: guest.guestName });
  await whenHydrated(row.getByRole("button", { name: c.kbs.prepare }));
  await downloadedText(page, () =>
    row.getByRole("button", { name: c.kbs.prepare }).click(),
  );

  // The refresh that moves the Guest from the queue to the ledger has landed
  // when the queue row is gone; the first ledger row is this run's before that.
  await expect(row).toHaveCount(0);
  const ledger = page.getByTestId("kbs-ledger-row").first();
  await ledger.getByRole("button", { name: c.kbs.markReported }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(c.kbs.reportedDialog.label).fill("EMN-2026-0042");
  await dialog
    .getByRole("button", { name: c.kbs.reportedDialog.submit })
    .click();
  await expect(ledger).toContainText(c.kbs.statuses.acknowledged);
  await expect(ledger).toContainText("EMN-2026-0042");

  const again = await downloadedText(page, () =>
    ledger.getByRole("button", { name: c.kbs.download }).click(),
  );
  expect(again.text).toContain(guest.passport);
});

test("TR-S5-32: a Folio offers an invoice, the totals are the Folio's, the document is numbered and a cancelled one keeps its number", async ({
  page,
}) => {
  const guest = aGuestInHouse(propertyId);
  const prefix = Array.from({ length: 3 }, () =>
    "ABCDEFGHJKLMNPQRSTUVWXYZ".charAt(Math.floor(Math.random() * 24)),
  ).join("");
  await signIn(page, OWNER_EMAIL);

  // The series first, from the screen itself.
  await page.goto(compliance(propertyId, "&tab=gib"));
  await page.getByRole("button", { name: c.gib.addSeries }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(c.gib.prefix).fill(prefix);
  await dialog.getByLabel(c.gib.issuerVkn).fill("1234567890");
  await dialog.getByLabel(c.gib.issuerTitle).fill("E2E Otelcilik A.S.");
  await dialog.getByLabel(c.gib.issuerTaxOffice).fill("Beyoglu");
  await dialog
    .getByRole("button", { name: c.common.save, exact: true })
    .click();
  await expect(
    page.getByTestId("gib-series-row").filter({ hasText: prefix }),
  ).toBeVisible();

  // The Folio's own way in.
  await page.goto(`/en/finance?property=${propertyId}&folio=${guest.folioId}`);
  const link = page.getByTestId("issue-fiscal-document-link");
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/en\/compliance\?.*tab=gib/);

  const panel = page.getByTestId("gib-invoice-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("gib-subtotal")).toContainText("1,000.00");
  await expect(panel.getByTestId("gib-tax")).toContainText("100.00");
  await expect(panel.getByTestId("gib-total")).toContainText("1,100.00");
  // Prefilled from the Guest, so the common case is one press.
  await expect(panel.getByLabel(c.gib.invoice.buyerName)).toHaveValue(
    guest.guestName,
  );
  // The series chosen is the first listed: choose this run's.
  await panel.getByLabel(c.gib.invoice.series).click();
  await page.getByRole("option", { name: new RegExp(prefix) }).click();

  const issue = panel.getByTestId("gib-issue");
  await whenHydrated(issue);
  await issue.click();

  const documentRow = page
    .getByTestId("gib-document-row")
    .filter({ hasText: guest.guestName });
  await expect(documentRow).toBeVisible();
  const number = (await documentRow.locator("td").first().innerText())
    .split("\n")[0]!
    .trim();
  expect(number).toMatch(new RegExp(`^${prefix}\\d{4}\\d{9}$`));
  await expect(documentRow).toContainText("1,100.00");

  const file = await downloadedText(page, () =>
    documentRow.getByRole("button", { name: c.gib.download }).click(),
  );
  expect(file.text).toContain(number);
  expect(file.text).not.toContain("@@DOCUMENT_NUMBER@@");

  // Cancelling asks for a reason, and the document keeps its number.
  await documentRow.getByRole("button", { name: c.gib.cancel }).click();
  const cancel = page.getByRole("dialog");
  await cancel
    .getByLabel(c.gib.dialogs.cancel.label)
    .fill("Issued to the wrong buyer");
  await cancel
    .getByRole("button", { name: c.gib.dialogs.cancel.submit })
    .click();
  await expect(documentRow).toContainText(c.gib.statuses.cancelled);
  await expect(documentRow).toContainText(number);
});

test("TR-S5-33: a retention period is set, and a KVKK request is registered with its thirty days and answered", async ({
  page,
}) => {
  const guest = aGuestInHouse(propertyId);
  await signIn(page, OWNER_EMAIL);
  await page.goto(compliance(propertyId, "&tab=kvkk"));

  const retention = page.getByTestId("kvkk-retention-edit-guest_identity");
  await whenHydrated(retention);
  await retention.click();
  const set = page.getByRole("dialog");
  await set.getByLabel(c.kvkk.retentionColumns.days).fill("3650");
  await set
    .getByLabel(c.kvkk.retentionColumns.basis)
    .fill("Law 5651, article 2");
  await set.getByRole("button", { name: c.common.save, exact: true }).click();
  await expect(
    page
      .getByTestId("kvkk-retention-row")
      .filter({ hasText: c.kvkk.categories.guest_identity }),
  ).toContainText("3,650 days");

  await page.getByRole("button", { name: c.kvkk.newRequest }).click();
  const request = page.getByRole("dialog");
  await request.getByLabel(c.kvkk.guestSearch).fill(guest.guestName);
  await request.getByRole("button", { name: guest.guestName }).click();
  await expect(request.getByTestId("kvkk-chosen-guest")).toHaveText(
    guest.guestName,
  );
  await request.getByRole("button", { name: c.kvkk.register }).click();

  const row = page
    .getByTestId("kvkk-request-row")
    .filter({ hasText: guest.guestName });
  await expect(row).toBeVisible();
  await expect(row).toContainText(c.kvkk.statuses.open);
  await expect(row).toContainText("30 days left");

  await row.getByRole("button", { name: c.kvkk.answer }).click();
  const answer = page.getByRole("dialog");
  await answer.getByLabel(c.kvkk.decision).click();
  await page.getByRole("option", { name: c.kvkk.decisions.fulfilled }).click();
  await answer.getByLabel(c.kvkk.answerNote).fill("Copy sent by email");
  await answer.getByRole("button", { name: c.kvkk.submitAnswer }).click();
  await expect(answer.getByTestId("kvkk-answer-result")).toHaveText(
    c.kvkk.results.fulfilled,
  );
  // The dialog's own corner control is also called Close; the footer's is first.
  await answer.getByRole("button", { name: c.common.close }).first().click();
  await expect(row).toContainText(c.kvkk.statuses.fulfilled);
});

test("TR-S5-34: a role holding no compliance permission is shown neither the screen nor the Folio's link", async ({
  page,
  request,
  baseURL,
}) => {
  const guest = aGuestInHouse(propertyId);
  // Finance, so the Folio opens; nothing of compliance.
  const member = await aStaffMemberHolding(request, baseURL!, propertyId, [
    "finance.post_charge",
    "finance.manage_folio",
  ]);
  await signIn(page, member.email);

  await page.goto(`/en/finance?property=${propertyId}&folio=${guest.folioId}`);
  await expect(page.getByText("Room, 3 nights").first()).toBeVisible();
  await expect(page.getByTestId("issue-fiscal-document-link")).toHaveCount(0);

  const response = await page.goto(compliance(propertyId));
  expect(response?.status()).toBeLessThan(500);
  await expect(page.getByRole("tab", { name: c.tabs.kbs })).toHaveCount(0);
  await expect(page.getByTestId("kbs-queue-row")).toHaveCount(0);
});

test("TR-S5-35: the screen reads in Turkish and in Arabic, the latter right to left", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);

  await page.goto(`/tr/compliance?property=${propertyId}`);
  await expect(
    page.getByRole("tab", { name: messages.tr.compliance.tabs.kbs }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");

  await page.goto(`/ar/compliance?property=${propertyId}`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    page.getByRole("tab", { name: messages.ar.compliance.tabs.kbs }),
  ).toBeVisible();
  await expect(
    page.getByText(messages.ar.compliance.kbs.settingsTitle),
  ).toBeVisible();
});
