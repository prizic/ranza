import path from "node:path";

import { expect, type Page } from "@playwright/test";
import { test } from "./hydration";

import { messages } from "../../apps/operator-workspace/src/messages";
import { signStripePayload } from "../../packages/ranza/payments/src/signatures";
import {
  OWNER_EMAIL,
  anArrivalToday,
  propertyDay,
  signIn,
  testProperty,
} from "./front-desk";
import { checkIn, openFolioOf } from "./folio-ui";
import { psql } from "./local-database";

/**
 * Distribution and online payments in a browser (ADR 0084,
 * docs/features/payments-distribution).
 *
 * The rules are proved against a database in tests/database and
 * tests/integration, including two deliveries racing for one Folio. What only a
 * browser can show is that a person reaches them: the screen opens in each
 * language and mirrors in Arabic, a plan is made and its price read back by the
 * live calculator, a stop-sell turns the same stay into a refusal that says
 * why, a gateway's secret goes in and never comes back, and a payment link made
 * on a Folio becomes a payment on it only when a signed delivery says so.
 */

const EVIDENCE = path.resolve(
  __dirname,
  "../../docs/evidence/payments-distribution",
);
const LOCALES = ["en", "tr", "ar"] as const;
const words = messages.en.distributionScreen;
const payWords = messages.en.payments;

const WEBHOOK_SECRET = `whsec_browser_${Date.now()}`;
const SECRET_KEY = `sk_test_browser_${Date.now()}`;

function organizationOf(propertyId: string): string {
  return psql(
    `select organization_id from public.properties where id = '${propertyId}'`,
  );
}

/** Both modules bought by the Organization, switched on at the Property, and a list price to quote from. */
function paymentsAndDistributionAt(propertyId: string): void {
  const organization = organizationOf(propertyId);
  psql(
    `insert into public.entitlements (organization_id, module_key)
     values ('${organization}', 'payments'), ('${organization}', 'distribution')
     on conflict (organization_id, module_key) do nothing`,
  );
  psql(
    `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
     values ('${propertyId}', '${organization}', 'payments', true),
            ('${propertyId}', '${organization}', 'distribution', true)
     on conflict (property_id, capability_key) do update set enabled = true`,
  );
  psql(
    `insert into public.property_rates (organization_id, property_id, unit_type, amount_minor)
     select '${organization}', '${propertyId}', 'room', 100000
      where not exists (
        select 1 from public.property_rates
         where property_id = '${propertyId}' and unit_type = 'room' and room_capacity is null)`,
  );
  psql(
    `update public.property_rates set amount_minor = 100000
      where property_id = '${propertyId}' and unit_type = 'room' and room_capacity is null`,
  );
}

const distributionUrl = (propertyId: string, locale = "en", query = "") =>
  `/${locale}/distribution?property=${propertyId}${query}`;

// Leave the shared test Property without a list price, as `rates.spec.ts`
// expects to find it.
test.afterAll(() => {
  psql(
    `update public.property_rates set amount_minor = null
      where property_id = '${testProperty()}' and unit_type = 'room' and room_capacity is null`,
  );
});

test("every view opens in every language, mirrors in Arabic and has its way back", async ({
  page,
}) => {
  const property = testProperty();
  paymentsAndDistributionAt(property);
  await signIn(page, OWNER_EMAIL);

  for (const locale of LOCALES) {
    const t = messages[locale].distributionScreen;
    await page.goto(distributionUrl(property, locale));
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      locale === "ar" ? "rtl" : "ltr",
    );
    await expect(
      page.getByRole("navigation", { name: t.viewsLabel }),
    ).toBeVisible();
    for (const tab of ["restrictions", "channels", "forecast"] as const) {
      const response = await page.goto(
        distributionUrl(property, locale, `&tab=${tab}`),
      );
      expect(response?.status()).toBe(200);
      await expect(
        page.getByRole("link", { name: t.tabs[tab] }),
      ).toHaveAttribute("aria-current", "page");
      await expect(page.locator("main")).not.toBeEmpty();
    }
    await page.screenshot({
      path: path.join(EVIDENCE, `distribution-forecast-${locale}.png`),
    });
  }

  // An inner page carries its way back, keeping the Property (ADR 0035).
  await page.goto(distributionUrl(property));
  await expect(
    page.getByRole("link", { name: /back|geri|رجوع/i }).first(),
  ).toHaveAttribute("href", /\/today/);
});

test("a plan is made, priced by the live calculator, and a stop-sell turns the same stay into a refusal that says why", async ({
  page,
}) => {
  const property = testProperty();
  paymentsAndDistributionAt(property);
  await signIn(page, OWNER_EMAIL);

  const code = `BB${Date.now() % 1_000_000}`;
  await page.goto(distributionUrl(property));
  await page.getByRole("button", { name: words.plans.new }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(words.plan.code, { exact: true }).fill(code);
  await dialog
    .getByLabel(words.plan.name, { exact: true })
    .fill(`Breakfast ${code}`);
  await dialog.getByLabel(words.plan.adjustment).fill("-10");
  await dialog.getByRole("button", { name: words.plan.create }).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(`^Breakfast ${code}`) }),
  ).toBeVisible();

  // Two nights at 1,000.00 less ten per cent.
  const offset = 120 + (Date.now() % 150);
  const checkInDay = propertyDay(property, offset);
  const checkOutDay = propertyDay(property, offset + 2);
  const calculator = page.getByRole("region", { name: words.calculator.title });
  await calculator
    .getByLabel(words.calculator.plan)
    .selectOption({ label: `Breakfast ${code}` });
  await calculator.getByLabel(words.calculator.checkIn).fill(checkInDay);
  await calculator.getByLabel(words.calculator.checkOut).fill(checkOutDay);
  await expect(calculator).toContainText("TRY 1,800.00");
  await expect(calculator).toContainText(words.calculator.bookable);
  await page.screenshot({
    path: path.join(EVIDENCE, "distribution-quote.png"),
  });

  await page.goto(distributionUrl(property, "en", "&tab=restrictions"));
  await page.getByRole("button", { name: words.restrictions.new }).click();
  const restriction = page.getByRole("dialog");
  await restriction.getByLabel(words.restriction.startsOn).fill(checkInDay);
  await restriction.getByLabel(words.restriction.endsOn).fill(checkInDay);
  await restriction.getByLabel(words.restriction.stopSell).check();
  await restriction
    .getByRole("button", { name: words.restriction.create })
    .click();
  await expect(
    page.getByText(words.restrictions.stopSell).first(),
  ).toBeVisible();

  await page.goto(distributionUrl(property));
  await page.waitForLoadState("networkidle");
  const again = page.getByRole("region", { name: words.calculator.title });
  const checkInInput = again.getByLabel(words.calculator.checkIn);
  const checkOutInput = again.getByLabel(words.calculator.checkOut);
  await checkInInput.fill(checkInDay);
  await expect(checkInInput).toHaveValue(checkInDay);
  await checkOutInput.fill(checkOutDay);
  await expect(checkOutInput).toHaveValue(checkOutDay);
  await expect(again).toContainText(words.calculator.notBookable);
  await expect(again).toContainText(checkInDay);
});

test("a gateway's secret goes in and never comes back; a link made on a Folio becomes a payment only when a signed delivery says so", async ({
  page,
}) => {
  const property = testProperty();
  paymentsAndDistributionAt(property);
  await signIn(page, OWNER_EMAIL);

  // The gateway card, in Configuration.
  await page.goto(`/en/configuration?property=${property}`);
  await page.getByRole("button", { name: payWords.gateway.configure }).click();
  const gateway = page.getByRole("dialog");
  await gateway.getByLabel(payWords.gateway.form.label).fill("Stripe sandbox");
  await gateway
    .getByLabel(payWords.gateway.form.secretKey, { exact: true })
    .fill(SECRET_KEY);
  await gateway
    .getByLabel(payWords.gateway.form.webhookSecret)
    .fill(WEBHOOK_SECRET);
  await gateway.getByLabel(payWords.gateway.form.enabled).check();
  await gateway
    .getByRole("button", { name: payWords.gateway.form.save })
    .click();
  await expect(
    page.getByText(payWords.gateway.secretsSet).first(),
  ).toBeVisible();
  expect(await page.content()).not.toContain(SECRET_KEY);
  expect(await page.content()).not.toContain(WEBHOOK_SECRET);
  await page.screenshot({ path: path.join(EVIDENCE, "gateway-card.png") });

  const gatewayId = psql(
    `select id from public.payment_gateway_configs
      where property_id = '${property}' and provider = 'stripe'`,
  );
  expect(gatewayId).toMatch(/^[0-9a-f-]{36}$/);
  await expect(
    page.locator("code", {
      hasText: `/api/webhooks/payments/stripe?gateway=${gatewayId}`,
    }),
  ).toBeVisible();

  // A Guest in house, and a payment link on their Folio.
  const guestName = anArrivalToday(property);
  await checkIn(page, property, guestName);
  const folioId = openFolioOf(guestName);
  await page.goto(`/en/finance?property=${property}&folio=${folioId}`);
  await page.getByRole("button", { name: payWords.collect.action }).click();
  const collect = page.getByRole("dialog");
  await collect.getByLabel(/Amount/).fill("500.00");
  await collect.getByRole("button", { name: payWords.collect.create }).click();
  await expect(collect.getByText(payWords.collect.linkReady)).toBeVisible();
  await expect(collect.locator("code")).toContainText("https://");
  await page.screenshot({ path: path.join(EVIDENCE, "collect-link.png") });
  await page.keyboard.press("Escape");

  const paymentLines = () =>
    Number(
      psql(
        `select count(*) from public.folio_lines where folio_id = '${folioId}' and line_type = 'payment'`,
      ),
    );
  // A link is not a payment.
  expect(paymentLines()).toBe(0);

  const intentId = psql(
    `select id from public.payment_intents where folio_id = '${folioId}'`,
  );
  const rawBody = JSON.stringify({
    id: `evt_browser_${Date.now()}`,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_browser",
        client_reference_id: intentId,
        payment_status: "paid",
        amount_total: 50000,
        currency: "try",
        metadata: { ranza_intent_id: intentId },
      },
    },
  });
  const deliver = (secret: string, body = rawBody) =>
    page.request.post(`/api/webhooks/payments/stripe?gateway=${gatewayId}`, {
      data: body,
      headers: {
        "content-type": "application/json",
        "stripe-signature": signStripePayload(
          body,
          secret,
          Math.floor(Date.now() / 1000),
        ),
      },
    });

  // Signed with a key that is not the gateway's: refused, and nothing posted.
  expect((await deliver("whsec_not_it")).status()).toBe(400);
  expect(paymentLines()).toBe(0);

  expect((await deliver(WEBHOOK_SECRET)).status()).toBe(200);
  expect(paymentLines()).toBe(1);
  // The provider retries; the Folio still holds one payment.
  expect((await deliver(WEBHOOK_SECRET)).status()).toBe(200);
  expect(paymentLines()).toBe(1);

  await page.goto(`/en/finance?property=${property}&folio=${folioId}`);
  await expect(
    page.getByText(payWords.intents.statuses.succeeded).first(),
  ).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, "folio-paid-online.png") });
});

test("the online payments section speaks Arabic and mirrors", async ({
  page,
}: {
  page: Page;
}) => {
  const property = testProperty();
  paymentsAndDistributionAt(property);
  await signIn(page, OWNER_EMAIL);
  const guestName = anArrivalToday(property);
  await checkIn(page, property, guestName);
  const folioId = openFolioOf(guestName);
  await page.goto(`/ar/finance?property=${property}&folio=${folioId}`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    page.getByRole("button", { name: messages.ar.payments.collect.action }),
  ).toBeVisible();
});
