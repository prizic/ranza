import path from "node:path";

import { devices, expect } from "@playwright/test";
import { createTranslator } from "next-intl";
import { test } from "./hydration";

import { messages as portalMessages } from "../../apps/guest-portal/src/messages";
import { aFreshProperty } from "./fresh-property";
import { psql } from "./local-database";
import { OWNER_EMAIL, PASSWORD, signIn } from "./front-desk";
import { aResident, PORTAL_URL, signInToThePortal } from "./portal";

/**
 * A Resident does for themselves what the Portal lets them (RANZ-97, PS-S6),
 * in all three languages, on a phone.
 *
 * The database tests prove each boundary and the integration suite proves the
 * modules; this proves what only a running Portal has: the page a Property
 * offers is in the navigation and the one it does not offer is not there, every
 * inner page has its way back, a form says what it did and the desk can see it,
 * the statement prints without the shell, and Arabic mirrors.
 */

const EVIDENCE = path.resolve(
  __dirname,
  "../../docs/evidence/portal-self-service",
);

const PHONE = {
  ...devices["iPhone 13"],
  viewport: { width: 390, height: 844 },
};

type Locale = "en" | "tr" | "ar";
const LANGUAGES: readonly Locale[] = ["en", "tr", "ar"];

const WITHOUT_DEV_BADGE = {
  style: "nextjs-portal { display: none !important }",
};

/** A Property that keeps everything a Resident can reach, and a Resident in it. */
function aPropertyThatOffersEverything(label: string) {
  const property = aFreshProperty(label, {
    capabilities: [
      "front_desk",
      "portal_stay_overview",
      "guest_experience",
      "maintenance",
      "attendance",
      "finance",
    ],
  });
  psql(
    `insert into public.entitlements (organization_id, module_key)
     select organization_id, module_key
       from public.properties
       cross join (values ('front_office'), ('guest_services'),
                          ('maintenance'), ('billing_folios')) as modules (module_key)
      where id = '${property.propertyId}'
     on conflict (organization_id, module_key) do update set status = 'active'`,
  );
  return property;
}

function tellEveryone(propertyId: string): void {
  psql(
    `insert into public.property_portal_info
       (property_id, organization_id, wifi_ssid, wifi_password, front_desk_phone)
     select id, organization_id, 'Residence-Guest', 'correct-horse', '+90 555 000 11 22'
       from public.properties where id = '${propertyId}'`,
  );
  // The row is stamped with whoever publishes it, so the insert is made as the
  // owner Staff Member the way the desk's own command would be.
  psql(
    `select set_config('app.user_id',
            (select id::text from public.users where email = 'e2e-owner@example.test'),
            false);
     insert into public.property_announcements
       (organization_id, property_id, title, body, severity, requires_acknowledgment)
     select organization_id, id, 'Water cut tonight',
            'Water is off from 22:00 to 06:00.', 'urgent', true
       from public.properties where id = '${propertyId}'`,
  );
}

/** A Folio with a term fee and a part payment, so there is a statement to print. */
function aStatement(stayId: string): void {
  psql(
    `with folio as (
       insert into public.folios (organization_id, property_id, stay_id, currency)
       select organization_id, property_id, id, 'TRY'
         from public.stays where id = '${stayId}'
       returning id, organization_id, property_id
     )
     insert into public.folio_lines
       (organization_id, property_id, folio_id, line_type, description,
        amount_minor, payment_method)
     select organization_id, property_id, id, 'charge', 'Term fee', 4500000, null
       from folio
     union all
     select organization_id, property_id, id, 'payment', 'First instalment',
            -1500000, 'bank_transfer'
       from folio`,
  );
}

/** The sign-in page in the Resident's language, which the shared helper reads only in English. */
async function signInInto(
  page: import("@playwright/test").Page,
  email: string,
  locale: Locale,
): Promise<void> {
  if (locale === "en") return signInToThePortal(page, email, locale);
  const words = portalMessages[locale];
  await page.goto(`${PORTAL_URL}/${locale}/sign-in`);
  await page.getByLabel(words.email).fill(email);
  await page.getByLabel(words.password, { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: words.signIn }).click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/stay$`));
}

for (const locale of LANGUAGES) {
  test(`a Resident reads, asks, reports and requests nights away from a phone, in ${locale}`, async ({
    browser,
    request,
  }) => {
    const words = portalMessages[locale];
    const say = createTranslator({
      locale,
      messages: portalMessages[locale] as never,
    }) as unknown as (key: string, values?: Record<string, unknown>) => string;
    const property = aPropertyThatOffersEverything(`portal ${locale}`);
    tellEveryone(property.propertyId);
    const resident = await aResident(request, property.propertyId);
    aStatement(resident.stayId);

    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await signInInto(page, resident.email, locale);
    if (locale === "ar") {
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    }

    // The Stay carries what the Property told everyone, and the way to each page.
    await expect(page.getByText("Residence-Guest")).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: say("noticeBanner.heading", { count: 1 }),
      }),
    ).toBeVisible();
    const nav = page.getByRole("navigation", { name: words.mainNavigation });
    for (const label of [
      words.pages.requests,
      words.pages.announcements,
      words.pages.leave,
      words.pages.folio,
    ]) {
      await expect(
        nav.getByRole("link", { name: label }).first(),
      ).toBeVisible();
    }
    await page.screenshot({
      path: path.join(EVIDENCE, `${locale}-stay.png`),
      ...WITHOUT_DEV_BADGE,
    });

    // The urgent notice must be answered, once, with one tap.
    await page.goto(`${PORTAL_URL}/${locale}/announcements`);
    await expect(page.getByText("Water cut tonight")).toBeVisible();
    await page.getByRole("button", { name: words.notices.confirm }).click();
    // Answered once: the button is gone and the page says when.
    await expect(
      page.getByRole("button", { name: words.notices.confirm }),
    ).toHaveCount(0);
    await expect(
      page.getByText(words.notices.confirmedAt.replace("{moment}", "").trim(), {
        exact: false,
      }),
    ).toBeVisible();
    expect(
      psql(
        `select count(*) from public.announcement_acknowledgments
          where stay_id = '${resident.stayId}'`,
      ),
    ).toBe("1");
    await page.screenshot({
      path: path.join(EVIDENCE, `${locale}-announcements.png`),
      ...WITHOUT_DEV_BADGE,
    });

    // A service request and a fault, each reaching the desk's own queue.
    await page.goto(`${PORTAL_URL}/${locale}/requests`);
    await page
      .getByLabel(words.requests.services.titleLabel)
      .fill("More towels please");
    await page
      .getByRole("button", { name: words.requests.services.submit })
      .click();
    await expect(page.getByText("More towels please").first()).toBeVisible();
    expect(
      psql(
        `select count(*) from public.service_requests
          where stay_id = '${resident.stayId}' and title = 'More towels please'`,
      ),
    ).toBe("1");

    await page.getByLabel(words.requests.faults.titleLabel).fill("Tap drips");
    await page
      .getByRole("button", { name: words.requests.faults.submit })
      .click();
    await expect(page.getByText("Tap drips").first()).toBeVisible();
    expect(
      psql(
        `select source_type from public.maintenance_requests
          where property_id = '${property.propertyId}' and title = 'Tap drips'`,
      ),
    ).toBe("portal");
    await page.screenshot({
      path: path.join(EVIDENCE, `${locale}-requests.png`),
      ...WITHOUT_DEV_BADGE,
    });

    // Nights away: asked for, and waiting for the desk.
    await page.goto(`${PORTAL_URL}/${locale}/leave`);
    await page
      .getByLabel(words.leave.reasonLabel)
      .fill("Family wedding in Ankara");
    await page.getByRole("button", { name: words.leave.submit }).click();
    await expect(page.getByText("Family wedding in Ankara")).toBeVisible();
    await expect
      .poll(() =>
        psql(
          `select status from public.attendance_leave_requests
            where stay_id = '${resident.stayId}'`,
        ),
      )
      .toBe("requested");
    await page.screenshot({
      path: path.join(EVIDENCE, `${locale}-leave.png`),
      ...WITHOUT_DEV_BADGE,
    });

    // Every inner page has its way back, and it goes to the Stay (ADR 0035).
    const back = page.getByRole("link", { name: words.back });
    await expect(back.first()).toBeVisible();
    await back.first().click();
    await expect(page).toHaveURL(new RegExp(`/${locale}/stay$`));

    // The statement prints without the shell around it.
    await page.goto(`${PORTAL_URL}/${locale}/folio`);
    await expect(
      page.getByRole("button", { name: words.folio.print }),
    ).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(
      page.getByRole("navigation", { name: words.mainNavigation }),
    ).toBeHidden();
    await context.close();
  });
}

test("a Property that keeps no attendance shows no nights-away page, and says nothing of one", async ({
  browser,
  request,
}) => {
  const words = portalMessages.en;
  const property = aFreshProperty("portal no leave", {
    capabilities: ["front_desk", "portal_stay_overview", "finance"],
  });
  psql(
    `insert into public.entitlements (organization_id, module_key)
     select organization_id, module_key
       from public.properties
       cross join (values ('front_office'), ('billing_folios')) as modules (module_key)
      where id = '${property.propertyId}'
     on conflict (organization_id, module_key) do update set status = 'active'`,
  );
  const resident = await aResident(request, property.propertyId);

  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await signInToThePortal(page, resident.email, "en");

  await expect(page.getByRole("link", { name: words.pages.leave })).toHaveCount(
    0,
  );
  const response = await page.goto(`${PORTAL_URL}/en/leave`);
  expect(response?.status()).toBe(404);
  // A Property that offers no services or faults has no such page either.
  expect((await page.goto(`${PORTAL_URL}/en/requests`))?.status()).toBe(404);
  await context.close();
});

test("a Resident asks for nights away on the phone and the desk approves it on the roll call, and the Resident sees it approved", async ({
  browser,
  request,
  page,
}) => {
  const words = portalMessages.en;
  const property = aPropertyThatOffersEverything("portal leave decision");
  const resident = await aResident(request, property.propertyId);

  const phone = await browser.newContext(PHONE);
  const portal = await phone.newPage();
  await signInInto(portal, resident.email, "en");
  await portal.goto(`${PORTAL_URL}/en/leave`);
  await portal
    .getByLabel(words.leave.reasonLabel)
    .fill("Brother's graduation in Izmir");
  await portal.getByRole("button", { name: words.leave.submit }).click();
  await expect(portal.getByText("Brother's graduation in Izmir")).toBeVisible();

  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/roll-call?property=${property.propertyId}`);
  await page.getByRole("button", { name: /^Approve leave for / }).click();
  await expect
    .poll(() =>
      psql(
        `select status from public.attendance_leave_requests
          where stay_id = '${resident.stayId}'`,
      ),
    )
    .toBe("approved");
  await page.screenshot({
    path: path.join(EVIDENCE, "en-desk-leave-decided.png"),
    ...WITHOUT_DEV_BADGE,
  });

  await portal.reload();
  await expect(
    portal.getByText(words.leave.status.approved).first(),
  ).toBeVisible();
  await phone.close();
});
