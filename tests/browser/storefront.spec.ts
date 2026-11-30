import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { test } from "./hydration";

import { aFreshProperty, type FreshProperty } from "./fresh-property";
import { OWNER_EMAIL, signIn, whenHydrated } from "./front-desk";
import { psql } from "./local-database";
import { storefrontUrl } from "./storefront-url";

/**
 * The public storefront in a browser (ADR 0082, SF-*).
 *
 * The pgTAP and integration suites prove what each definer admits and that two
 * strangers end with one booking. This proves what only a browser can: that an
 * Owner publishes from the Configuration card and a stranger sees the page
 * minutes later, that taking Direct booking away removes the page at once, that
 * the booking form is one booking however hard it is pressed, that Arabic
 * mirrors, that a phone does not scroll sideways, and that the product's own
 * address takes a demo request.
 *
 * Every test brings a Property of its own: a Reservation is never deleted, and
 * a reused Property would carry the last run's bookings into this run's rooms.
 *
 * Sabotaged during the run (each restored, and the suite shown green again):
 *   the Published checkbox no longer disabled while Direct booking is off   SF-S1-07 (the box could be ticked)
 *   dir="rtl" replaced by "ltr" in the storefront layout                    SF-S2-21 (the attribute was wrong)
 *   a new idempotency key on every press and the button never disabled      SF-S4-26 (the second press was refused and replaced the confirmation)
 *   With the key kept and only the disabled state removed the test stays green:
 *   the stored key answers the second press with the first booking, which is
 *   the layering the test is there to prove.
 */

const STOREFRONT = storefrontUrl();

/**
 * With no proxy in front of the dev server a visitor has no address, so every
 * request this suite makes is one caller and shares one hourly allowance (six
 * bookings, five leads). A second run inside the hour would then be refused by
 * the limit it is not testing; the limit itself is proved in pgTAP and in the
 * integration suite, so each test starts with an empty count.
 */
test.beforeEach(() => {
  psql(
    `delete from public.storefront_rate_limits
      where bucket_key like 'sf:booking:%' or bucket_key like 'sf:lead:%'`,
  );
});

interface Listing {
  property: FreshProperty;
  slug: string;
}

/** A Property selling two rooms at 1500.00 a night, published under its own address. */
function aSellingProperty(label: string): Listing {
  const property = aFreshProperty(`storefront ${label}`, {
    capabilities: ["configuration", "direct_booking"],
  });
  const slug = `sf-e2e-${label}-${randomUUID().slice(0, 8)}`;
  for (const name of ["E2E-1", "E2E-2"]) {
    psql(
      `insert into public.accommodation_units
         (property_id, organization_id, name, unit_type, capacity)
       select id, organization_id, '${name}', 'room', 2
         from public.properties where id = '${property.propertyId}'`,
    );
  }
  psql(
    `insert into public.property_rates (organization_id, property_id, unit_type, amount_minor)
     select organization_id, id, 'room', 150000
       from public.properties where id = '${property.propertyId}'`,
  );
  return { property, slug };
}

function publish(
  listing: Listing,
  headlines: { en: string; ar?: string },
): void {
  psql(
    `insert into public.storefront_properties
       (property_id, organization_id, slug, is_published, headline_en, headline_ar,
        city, booking_mode, updated_by)
     select p.id, p.organization_id, '${listing.slug}', true, '${headlines.en}',
            ${headlines.ar ? `'${headlines.ar}'` : "null"}, 'Istanbul',
            'instant_confirmed',
            (select id from public.users where lower(email) = lower('${OWNER_EMAIL}'))
       from public.properties as p where p.id = '${listing.property.propertyId}'`,
  );
}

function setDirectBooking(listing: Listing, enabled: boolean): void {
  psql(
    `update public.property_capabilities set enabled = ${enabled}
      where property_id = '${listing.property.propertyId}'
        and capability_key = 'direct_booking'`,
  );
}

function aDay(daysFromToday: number): string {
  return psql(`select to_char(current_date + ${daysFromToday}, 'YYYY-MM-DD')`);
}

function pageAddress(listing: Listing, locale = "en", from = 10, to = 12) {
  return `${STOREFRONT}/${locale}/p/${listing.slug}?from=${aDay(from)}&to=${aDay(to)}&guests=2`;
}

function webBookings(listing: Listing): number {
  return Number(
    psql(
      `select count(*) from public.reservations
        where property_id = '${listing.property.propertyId}'
          and booking_source = 'direct_web'`,
    ),
  );
}

async function openCard(page: Page, listing: Listing) {
  await page.goto(
    `/en/configuration?property=${listing.property.propertyId}#storefront`,
  );
  const card = page.locator("#storefront");
  await expect(card).toBeVisible();
  return card;
}

test("SF-S1-01: an Owner publishes from the Configuration card and a stranger reads the page", async ({
  page,
}) => {
  const listing = aSellingProperty("publish");
  await signIn(page, OWNER_EMAIL);
  const card = await openCard(page, listing);

  await card.getByLabel("Address", { exact: true }).fill(listing.slug);
  await card.getByLabel("English").first().fill("Quiet rooms by the sea");
  await card.getByRole("checkbox", { name: "Published" }).click();
  await card.getByRole("button", { name: "Save page" }).click();
  await expect(card.getByText("Saved.")).toBeVisible();

  expect(
    psql(
      `select slug || '|' || is_published from public.storefront_properties
        where property_id = '${listing.property.propertyId}'`,
    ),
  ).toBe(`${listing.slug}|true`);

  const stranger = await page.context().browser()!.newContext();
  try {
    const visitor = await stranger.newPage();
    const response = await visitor.goto(pageAddress(listing));
    expect(response?.status()).toBe(200);
    await expect(visitor.locator("h1")).toHaveText("Quiet rooms by the sea");
    await expect(visitor.getByText("E2E-1")).toBeVisible();
    await expect(visitor.getByText("E2E-2")).toBeVisible();
    await expect(visitor.getByText(/3,000/).first()).toBeVisible();
  } finally {
    await stranger.close();
  }
});

test("SF-S1-07: with Direct booking off the card says so and the page cannot be published", async ({
  page,
}) => {
  const listing = aSellingProperty("gated");
  setDirectBooking(listing, false);
  await signIn(page, OWNER_EMAIL);
  const card = await openCard(page, listing);

  await expect(
    card.getByText(/Direct booking is not switched on/),
  ).toBeVisible();
  await expect(
    card.getByRole("checkbox", { name: "Published" }),
  ).toBeDisabled();
  expect(
    psql(
      `select count(*) from public.storefront_properties
        where property_id = '${listing.property.propertyId}'`,
    ),
  ).toBe("0");
});

test("SF-S2-04b: switching Direct booking off removes the page at once, and on brings it back", async ({
  page,
}) => {
  const listing = aSellingProperty("toggle");
  publish(listing, { en: "Always open" });

  const response = await page.goto(pageAddress(listing));
  expect(response?.status()).toBe(200);
  await expect(page.locator("h1")).toHaveText("Always open");

  setDirectBooking(listing, false);
  const gone = await page.goto(pageAddress(listing));
  expect(gone?.status()).toBe(404);
  await expect(page.getByText("This page does not exist")).toBeVisible();

  setDirectBooking(listing, true);
  const back = await page.goto(pageAddress(listing));
  expect(back?.status()).toBe(200);
  await expect(page.locator("h1")).toHaveText("Always open");
});

test("SF-S4-26: a stranger books a room, the confirmation says so, a second press is not a second booking, and the room is gone from the list", async ({
  page,
}) => {
  const listing = aSellingProperty("book");
  publish(listing, { en: "Book direct" });

  await page.goto(pageAddress(listing));
  await expect(page.getByText("E2E-1")).toBeVisible();
  await expect(page.getByText("E2E-2")).toBeVisible();
  await page
    .getByRole("listitem")
    .filter({ hasText: "E2E-1" })
    .getByRole("link", { name: "Book this room" })
    .click();

  await expect(page.getByRole("heading", { name: "Your stay" })).toBeVisible();
  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Last name").fill("Browser");
  await page
    .getByLabel("Email")
    .fill(`ada-${randomUUID().slice(0, 8)}@example.test`);

  const confirm = page.getByRole("button", { name: "Confirm booking" });
  await whenHydrated(confirm);
  await confirm.dblclick();

  await expect(
    page.getByRole("heading", { name: "Booking confirmed" }),
  ).toBeVisible();
  const code = (await page.locator("p.font-mono").innerText()).trim();
  expect(code).toMatch(/\S{4,}/);
  expect(webBookings(listing)).toBe(1);
  expect(
    psql(
      `select status || '|' || booking_source || '|' || nightly_rate_minor || '|' || reference
         from public.reservations
        where property_id = '${listing.property.propertyId}'`,
    ),
  ).toBe(`confirmed|direct_web|150000|${code}`);

  await page.goto(pageAddress(listing));
  await expect(page.getByText("E2E-1")).toHaveCount(0);
  await expect(page.getByText("E2E-2")).toBeVisible();
});

test("SF-S2-21: the Arabic page is right-to-left, in Arabic, and the Property's own Arabic headline is the one shown", async ({
  page,
}) => {
  const listing = aSellingProperty("arabic");
  publish(listing, { en: "Quiet rooms", ar: "غرف هادئة" });

  await page.goto(pageAddress(listing, "ar"));
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("h1")).toHaveText("غرف هادئة");
  await expect(
    page.getByRole("button", { name: "اعرض الغرف المتاحة" }),
  ).toBeVisible();
});

test("SF-S2-22: on a phone the Property page and the booking form do not scroll sideways", async ({
  page,
}) => {
  const listing = aSellingProperty("phone");
  publish(listing, { en: "Small screen friendly" });
  await page.setViewportSize({ width: 375, height: 812 });

  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );

  await page.goto(pageAddress(listing));
  await expect(page.getByText("E2E-1")).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page
    .getByRole("listitem")
    .filter({ hasText: "E2E-1" })
    .getByRole("link", { name: "Book this room" })
    .click();
  await expect(page.getByRole("heading", { name: "Your stay" })).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("SF-S6-01: the product's own address takes a demo request and keeps it against no Organization", async ({
  page,
}) => {
  const company = `E2E Demo ${randomUUID().slice(0, 8)}`;
  await page.goto(`${STOREFRONT}/en`);
  await page.getByRole("link", { name: "Request a demo" }).first().click();

  const form = page.locator("#demo");
  await form.getByLabel("Full name").fill("Demo Visitor");
  await form
    .getByLabel("Email")
    .fill(`demo-${randomUUID().slice(0, 8)}@example.test`);
  await form.getByLabel("Company or Property name").fill(company);
  await form.getByLabel("How many Properties").fill("4");
  await form.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("Request received")).toBeVisible();
  expect(
    psql(
      `select lead_kind || '|' || coalesce(organization_id::text, 'none') || '|' || property_count
         from public.storefront_leads where company_name = '${company}'`,
    ),
  ).toBe("platform_demo|none|4");
});

test("SF-S4-35: a Property that is not published answers 404 to a stranger, and an address nobody has answers the same", async ({
  page,
}) => {
  const listing = aSellingProperty("draft");
  psql(
    `insert into public.storefront_properties
       (property_id, organization_id, slug, is_published, headline_en, booking_mode, updated_by)
     select p.id, p.organization_id, '${listing.slug}', false, 'Not yet', 'instant_confirmed',
            (select id from public.users where lower(email) = lower('${OWNER_EMAIL}'))
       from public.properties as p where p.id = '${listing.property.propertyId}'`,
  );
  const draft = await page.goto(pageAddress(listing));
  const missing = await page.goto(
    `${STOREFRONT}/en/p/sf-nobody-${randomUUID().slice(0, 8)}`,
  );
  expect(draft?.status()).toBe(404);
  expect(missing?.status()).toBe(404);
});
