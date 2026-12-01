import { randomUUID } from "node:crypto";

import { expect } from "@playwright/test";

import { test } from "./hydration";
import { PASSWORD, signIn } from "./front-desk";
import { psql } from "./local-database";
import { aResident, PORTAL_URL, signInToThePortal } from "./portal";

/**
 * Loyalty, add-ons, bookable resources and the public API, through the screens
 * a person uses (ADR 0085, rows LY-S7-*).
 *
 * The pgTAP suite proves who may touch which row, the integration suite proves
 * the commands against a real connection and two of them racing, and the unit
 * tests prove the key format, the envelope and the OpenAPI document. This proves
 * what none of them can see: that a form posts what the server action wants,
 * that the raw key is on the screen once and nowhere afterwards, that a refusal
 * is said in words, and that a Resident can ask for an add-on and take it back.
 *
 * Each run brings its own Organization, so nothing here depends on, or leaves
 * behind, anything another spec reads.
 */
const SUFFIX = randomUUID().slice(0, 8);
const OWNER_EMAIL = `e2e-loyalty-${SUFFIX}@example.test`;
const ORGANIZATION = randomUUID();
const PROPERTY = randomUUID();
const GUEST = randomUUID();
const BOARDROOM = randomUUID();

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL });
  const signedUp = await request.post("/api/auth/sign-up/email", {
    headers: { origin: new URL("/", baseURL).origin },
    data: { email: OWNER_EMAIL, password: PASSWORD, name: "loyalty owner" },
  });
  expect(signedUp.ok(), `could not sign up ${OWNER_EMAIL}`).toBe(true);
  await request.get("/en/today");
  await request.dispose();
  expect(
    psql(`select count(*) from public.users where email = '${OWNER_EMAIL}'`),
    "the workspace did not create a Ranza user",
  ).toBe("1");

  psql(
    `with org as (
       insert into public.organizations (id, name, status)
       values ('${ORGANIZATION}', 'E2E Loyalty ${SUFFIX}', 'active') returning id
     ), sub as (
       insert into public.subscriptions (organization_id, status)
       select id, 'active' from org
     ), ent as (
       insert into public.entitlements (organization_id, module_key, status)
       select org.id, module.key, 'active'
         from org, (values ('platform_core'), ('front_office'),
                           ('billing_folios'), ('loyalty'), ('resources'),
                           ('integrations')) as module (key)
     ), prop as (
       insert into public.properties (id, organization_id, name, currency, timezone)
       select '${PROPERTY}', id, 'E2E Loyalty Property ${SUFFIX}', 'TRY', 'Europe/Istanbul'
         from org returning id
     ), caps as (
       insert into public.property_capabilities
         (property_id, organization_id, capability_key, enabled)
       select '${PROPERTY}', org.id, wanted.key, true
         from org, (values ('integrations'), ('today'), ('loyalty'),
                           ('resources'), ('finance')) as wanted (key)
     )
     insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope)
     select org.id, person.id, 'owner',
            '00000000-0000-0000-0000-000000000000'::uuid, 'organization_wide'
       from org, public.users as person
      where person.email = '${OWNER_EMAIL}'`,
  );
  psql(
    `insert into public.guests (id, organization_id, full_name, email)
     values ('${GUEST}', '${ORGANIZATION}', 'Ada Loyal ${SUFFIX}', 'ada-${SUFFIX}@example.test')`,
  );
  psql(
    `insert into public.bookable_resources
       (id, organization_id, property_id, code, name, resource_kind, capacity,
        hourly_rate_minor, currency, status, created_by)
     select '${BOARDROOM}', '${ORGANIZATION}', '${PROPERTY}', 'boardroom',
            'Boardroom ${SUFFIX}', 'meeting_room', 12, 50000, 'TRY', 'active', id
       from public.users where email = '${OWNER_EMAIL}'`,
  );
});

function tomorrow(): string {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 2);
  return day.toISOString().slice(0, 10);
}

test("LY-S7-01: a manager records an earn and a redemption, and an over-redemption is refused in words", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/loyalty?property=${PROPERTY}`);
  await expect(
    page.getByRole("heading", { name: "Tiers" }).first(),
  ).toBeVisible();

  const row = page.getByRole("row", {
    name: new RegExp(`Ada Loyal ${SUFFIX}`),
  });
  await row
    .getByRole("button", { name: `Record points for Ada Loyal ${SUFFIX}` })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Points", { exact: true }).fill("600");
  await dialog.getByLabel("Reason").fill("Stay bonus");
  await dialog.getByRole("button", { name: "Record points" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toContainText("600");

  // More than the balance is refused with words, and the balance stays.
  await row
    .getByRole("button", { name: `Record points for Ada Loyal ${SUFFIX}` })
    .click();
  await dialog.locator("label", { hasText: "Redeemed" }).click();
  await dialog.getByLabel("Points", { exact: true }).fill("5000");
  await dialog.getByLabel("Reason").fill("Too many");
  await dialog.getByRole("button", { name: "Record points" }).click();
  await expect(
    dialog.getByText("The guest does not hold that many points."),
  ).toBeVisible();
  await dialog.getByLabel("Points", { exact: true }).fill("150");
  await dialog.getByLabel("Reason").fill("Free breakfast");
  await dialog.getByRole("button", { name: "Record points" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toContainText("450");
  expect(
    psql(
      `select coalesce(sum(points_delta), 0) from public.loyalty_point_ledger
        where guest_id = '${GUEST}'`,
    ),
  ).toBe("450");

  // The screen is a page of its own: it carries the way back (ADR 0035).
  await expect(page.getByRole("link", { name: "Back" }).first()).toBeVisible();
});

test("LY-S7-02: a second booking of a taken slot is refused and the first stays", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/resources?property=${PROPERTY}`);
  await expect(page.getByText(`Boardroom ${SUFFIX}`).first()).toBeVisible();

  async function book(name: string) {
    await page.getByLabel("Booked for").fill(name);
    await page.getByLabel("Day").fill(tomorrow());
    await page.getByLabel("Starts at").fill("10:00");
    await page.getByLabel("Minutes").fill("60");
    await page.getByRole("button", { name: "Book", exact: true }).click();
  }

  await book("First Booker");
  await expect(
    page.getByText(`Booked Boardroom ${SUFFIX} for First Booker.`),
  ).toBeVisible();

  await book("Second Booker");
  await expect(
    page.getByText(/is already booked for part of that time/).first(),
  ).toBeVisible();
  expect(
    psql(
      `select count(*) from public.resource_bookings
        where resource_id = '${BOARDROOM}' and status = 'confirmed'`,
    ),
  ).toBe("1");

  // The time typed is the Property's own clock, not this machine's and not UTC:
  // 10:00 in Istanbul is stored as the instant that reads 10:00 there, so the
  // same run passes in CI, which keeps UTC.
  expect(
    psql(
      `select to_char(starts_at at time zone 'Europe/Istanbul', 'YYYY-MM-DD HH24:MI')
              || ' to ' || to_char(ends_at at time zone 'Europe/Istanbul', 'HH24:MI')
         from public.resource_bookings
        where resource_id = '${BOARDROOM}' and status = 'confirmed'`,
    ),
  ).toBe(`${tomorrow()} 10:00 to 11:00`);
});

test("LY-S7-03: an owner issues an API key, sees it once, it works, and revoking it stops it", async ({
  page,
  request,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/integrations?property=${PROPERTY}`);

  await page.getByRole("button", { name: "Issue a key" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(`Channel partner ${SUFFIX}`);
  await dialog.getByRole("checkbox").first().click();
  await dialog.getByRole("button", { name: "Issue key" }).click();

  const raw = dialog.getByTestId("api-key-raw");
  await expect(raw).toBeVisible();
  const key = (await raw.textContent())!.trim();
  expect(key).toMatch(/^rk_live_[A-Za-z0-9_-]{43}$/);

  // Escape and an outside click do not lose the only copy.
  await page.keyboard.press("Escape");
  await expect(raw).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(raw).toBeVisible();

  // The database holds the hash and the prefix, not the key.
  const stored = psql(
    `select key_prefix || '|' || length(key_hash)
       from public.public_api_keys where organization_id = '${ORGANIZATION}'
      order by created_at desc limit 1`,
  );
  expect(stored).toBe(`${key.slice(0, 12)}|64`);
  expect(
    psql(
      `select count(*) from public.public_api_keys
        where organization_id = '${ORGANIZATION}' and key_hash like '%${key.slice(8, 20)}%'`,
    ),
  ).toBe("0");

  await dialog.getByTestId("api-key-done").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(`Channel partner ${SUFFIX}`)).toBeVisible();

  // And never again: not on the page and not after a reload.
  await page.reload();
  expect(await page.content()).not.toContain(key);

  // The key works at once, and sees this Organization's Property and no other.
  const live = await request.get("/api/v1/properties", {
    headers: { authorization: `Bearer ${key}` },
  });
  expect(live.status()).toBe(200);
  const body = await live.json();
  expect(
    body.data.map((property: { propertyId: string }) => property.propertyId),
  ).toEqual([PROPERTY]);
  expect(live.headers()["x-request-id"]).toBeTruthy();

  // Revoking it stops it on the very next call.
  await page
    .getByRole("button", { name: `Revoke key Channel partner ${SUFFIX}` })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Revoke key" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const refused = await request.get("/api/v1/properties", {
    headers: { authorization: `Bearer ${key}` },
  });
  expect(refused.status()).toBe(401);
});

test("LY-S7-04: the OpenAPI document is linked from the keys section and served for this host", async ({
  page,
  request,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/integrations?property=${PROPERTY}`);
  const link = page.getByRole("link", { name: /OpenAPI/ }).first();
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  expect(href).toMatch(/\/api\/v1\/openapi\.json$/);

  const response = await request.get(href!);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("no-store");
  const document = await response.json();
  expect(document.openapi).toBe("3.1.0");
  expect(document.servers[0].url).toBe(new URL(page.url()).origin);

  // Without a key the API answers 401 with the request id to quote.
  const refused = await request.get("/api/v1/properties");
  expect(refused.status()).toBe(401);
  expect(refused.headers()["x-request-id"]).toBeTruthy();
});

test("LY-S7-05: a Resident asks for an add-on and withdraws it before the desk answers", async ({
  page,
  request,
}) => {
  psql(
    `insert into public.upsell_offers
       (organization_id, property_id, code, title_en, title_tr, title_ar,
        price_minor, currency, category, created_by)
     select '${ORGANIZATION}', '${PROPERTY}', 'late_checkout',
            'Late checkout', 'Geç çıkış', 'مغادرة متأخرة',
            75000, 'TRY', 'late_checkout', id
       from public.users where email = '${OWNER_EMAIL}'`,
  );
  const { email, stayId } = await aResident(request, PROPERTY);
  await signInToThePortal(page, email);

  // The Stay offers it as a quick action, not as a sixth entry in the dock.
  await page.getByRole("link", { name: "Ask for an add-on" }).click();
  await expect(page).toHaveURL(/\/en\/addons$/);
  await expect(
    page.getByRole("heading", { name: "Add-ons", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Late checkout")).toBeVisible();
  await expect(page.getByText("No requests yet")).toBeVisible();

  // The total is the price times the quantity, shown before anything is sent.
  await page.getByLabel("Quantity").fill("2");
  await expect(page.getByText(/1[.,]500/)).toBeVisible();
  await page.getByRole("button", { name: "Request" }).click();
  await expect(
    page.getByText("Your request has gone to the front desk."),
  ).toBeVisible();
  await expect(page.getByText("2 × Late checkout")).toBeVisible();
  await expect(page.getByText("Waiting for the front desk")).toBeVisible();

  // Asking is not charging: nothing is on the Folio until the desk accepts.
  expect(
    psql(
      `select count(*) from public.upsell_orders
        where stay_id = '${stayId}' and status = 'requested' and folio_line_id is null`,
    ),
  ).toBe("1");

  // Taking it back asks once.
  await page.getByRole("button", { name: "Withdraw request" }).click();
  await expect(page.getByText("Withdraw this request?")).toBeVisible();
  await page.getByRole("button", { name: "Yes, withdraw" }).click();
  await expect(page.getByText("Withdrawn")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Withdraw request" }),
  ).toHaveCount(0);
  expect(
    psql(`select status from public.upsell_orders where stay_id = '${stayId}'`),
  ).toBe("cancelled");

  // And the page is the Portal's, in the reader's language and direction.
  await page.goto(`${PORTAL_URL}/ar/addons`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("مغادرة متأخرة").first()).toBeVisible();
});

test("LY-S7-06: approving an add-on order charges the Stay's Folio for exactly the total, once", async ({
  page,
  request,
}) => {
  const { stayId } = await aResident(request, PROPERTY);
  psql(
    `insert into public.folios (organization_id, property_id, stay_id, currency)
     select '${ORGANIZATION}', '${PROPERTY}', '${stayId}', 'TRY'
      where not exists (
        select 1 from public.folios where stay_id = '${stayId}' and status = 'open')`,
  );
  const order = randomUUID();
  psql(
    `insert into public.upsell_orders
       (id, organization_id, property_id, stay_id, offer_id, quantity,
        unit_price_minor, total_minor, currency, status, requested_by)
     select '${order}', '${ORGANIZATION}', '${PROPERTY}', '${stayId}', offer.id,
            3, 75000, 225000, 'TRY', 'requested', person.id
       from public.upsell_offers as offer, public.users as person
      where offer.organization_id = '${ORGANIZATION}'
        and offer.code = 'late_checkout' and person.email = '${OWNER_EMAIL}'`,
  );

  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/loyalty?property=${PROPERTY}`);
  await page.getByRole("button", { name: /^Approve: Late checkout/ }).click();
  const dialog = page.getByRole("dialog");
  // The dialog states the money consequence before anything is charged.
  await expect(dialog).toContainText(/2[.,]250/);
  expect(
    psql(
      `select folio_line_id is null from public.upsell_orders where id = '${order}'`,
    ),
  ).toBe("t");
  await dialog.getByRole("button", { name: "Approve and charge" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  expect(
    psql(
      `select o.status || '|' || l.amount_minor || '|' || (f.stay_id = o.stay_id)
         from public.upsell_orders as o
         join public.folio_lines as l on l.id = o.folio_line_id
         join public.folios as f on f.id = l.folio_id
        where o.id = '${order}'`,
    ),
  ).toBe("approved|225000|true");
  expect(
    psql(
      `select count(*) from public.folio_lines as l
         join public.upsell_orders as o on o.folio_line_id = l.id
        where o.id = '${order}'`,
    ),
  ).toBe("1");
});

test("LY-S7-07: the loyalty, resources and keys screens read in Arabic, mirrored, and in Turkish", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  for (const [path, arabic, turkish] of [
    ["loyalty", "طلبات الخدمات الإضافية", "Ek hizmet siparişleri"],
    ["resources", "الموارد", "Kaynaklar"],
    ["integrations", "مفاتيح API", "API anahtarları"],
  ] as const) {
    await page.goto(`/ar/${path}?property=${PROPERTY}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByText(arabic, { exact: true }).first()).toBeVisible();
    await page.goto(`/tr/${path}?property=${PROPERTY}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(
      page.getByText(turkish, { exact: true }).first(),
    ).toBeVisible();
  }
});
