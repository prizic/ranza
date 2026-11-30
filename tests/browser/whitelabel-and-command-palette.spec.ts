import path from "node:path";

import { expect } from "@playwright/test";
import { test } from "./hydration";

import { OWNER_EMAIL, signIn, testProperty } from "./front-desk";
import { psql } from "./local-database";
import { PORTAL_URL, theOrganization } from "./portal";
import { messages } from "../../apps/operator-workspace/src/messages";

/**
 * White-label, Feature Configuration and the Command Palette in a browser
 * (Lane 4D, ADR 0081, WL-*).
 *
 * The pgTAP and integration suites prove what is stored and who may. This
 * proves what only a browser can: that the screens take what is typed, that a
 * typeface preview draws in the face it names, that the palette opens from the
 * keyboard and answers in the viewer's language, and that all of it mirrors in
 * Arabic.
 */

const EVIDENCE = path.resolve(
  __dirname,
  "../../docs/evidence/whitelabel-and-command-palette",
);

test("WL-S1-02: the Branding screen previews the typeface it names and saves a brand name", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/branding?property=${testProperty()}`);
  await expect(page.locator("h1")).toHaveText("Branding");

  const preview = page.getByTestId("typography-preview");
  await page.getByLabel("Brand name").fill("Kadıköy Yurt");
  await expect(preview).toContainText("Welcome to Kadıköy Yurt");

  await page.getByRole("radio", { name: "Editorial serif" }).check();
  await expect
    .poll(() => preview.evaluate((node) => getComputedStyle(node).fontFamily))
    .toContain("Newsreader");

  await page.screenshot({
    fullPage: true,
    path: path.join(EVIDENCE, "branding-en.png"),
  });

  const organization = theOrganization();
  try {
    await page
      .locator("#identity")
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(page.locator("#identity").getByText("Saved.")).toBeVisible();
    expect(
      psql(
        `select brand_name || '|' || typography_preset from public.organization_brands
          where organization_id = '${organization}'`,
      ),
    ).toBe("Kadıköy Yurt|editorial_serif");
  } finally {
    psql(
      `update public.organization_brands
          set brand_name = null, typography_preset = 'geist'
        where organization_id = '${organization}'`,
    );
  }
});

test("WL-S3-18: Ctrl+K opens the palette, finds a Guest, and Enter opens them", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/today?property=${testProperty()}`);

  await page.getByRole("button", { name: "Search and commands" }).waitFor();
  await page.keyboard.press("Control+K");
  const dialog = page.getByRole("dialog", { name: "Search and commands" });
  await expect(dialog).toBeVisible();

  // Pages first, before anything is typed.
  await expect(dialog.getByRole("option").first()).toBeVisible();

  await dialog.getByRole("combobox").fill("Ada");
  const hit = dialog.getByRole("option", { name: /Ada Lovelace/ });
  await expect(hit).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, "palette-en.png") });

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/guests\/[0-9a-f-]{36}/);

  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Search and commands" }),
  ).toBeHidden();
});

test("WL-S3-13: a record opened from the palette is offered next time, from memory", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/en/today?property=${testProperty()}`);
  await hydrated(page, "main");
  await page.keyboard.press("Control+K");
  const dialog = page.getByRole("dialog", { name: "Search and commands" });
  await dialog.getByRole("combobox").fill("Ada");
  await dialog.getByRole("option", { name: /Ada Lovelace/ }).click();
  await expect(page).toHaveURL(/\/en\/guests\/[0-9a-f-]{36}/);
  await hydrated(page, "main");

  await page.keyboard.press("Control+K");
  await expect(
    page
      .getByRole("dialog", { name: "Search and commands" })
      .getByRole("option", { name: /Ada Lovelace/ }),
  ).toBeVisible();
});

test("WL-S3-19: the palette is Arabic and right to left in Arabic", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/ar/today?property=${testProperty()}`);
  await page.getByRole("button", { name: messages.ar.palette.open }).waitFor();
  await page.keyboard.press("Control+K");
  const dialog = page.getByRole("dialog", { name: messages.ar.palette.title });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByPlaceholder(messages.ar.palette.placeholder),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.screenshot({ path: path.join(EVIDENCE, "palette-ar.png") });
});

test("WL-S3-20: a view is saved from the filters in the address and applied again", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  const name = `Owing ${Date.now()}`;
  await page.goto(`/en/finance?property=${testProperty()}&show=owing`);
  await page.getByRole("button", { name: "Save the current filters" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Save view" }).click();
  await expect(page.getByText("View saved.")).toBeVisible();

  await page.goto(`/en/finance?property=${testProperty()}`);
  await page.getByRole("button", { name: `Apply ${name}` }).click();
  await expect(page).toHaveURL(/show=owing/);

  await page.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(page.getByText("View removed.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Apply ${name}` })).toHaveCount(
    0,
  );
});

test("WL-S3-21: the Reservations tab follows the address in both directions", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  // The seeded Property with bookings on its list: the tabs are offered only
  // where there is something to narrow.
  const withBookings = psql(
    `select property.id from public.properties as property
       join public.reservations as reservation
         on reservation.property_id = property.id
      where exists (
        select 1 from public.property_assignments as assignment
          join public.users as member on member.id = assignment.user_id
         where assignment.property_id = property.id
           and lower(member.email) = lower('${OWNER_EMAIL}'))
      group by property.id
      order by count(*) desc limit 1`,
  );
  const base = `/en/reservations?property=${withBookings}`;
  const arriving = page.getByRole("tab", {
    name: messages.en.reservationsTab.arriving,
  });

  // An address that names a tab opens on it, as an applied view does.
  await page.goto(`${base}&tab=arriving`);
  await expect(arriving).toHaveAttribute("aria-selected", "true");

  // Picking another writes it back, so what a person saves is what they see.
  await page
    .getByRole("tab", {
      name: new RegExp(`^${messages.en.reservationsTab.all}`),
    })
    .click();
  await expect(page).not.toHaveURL(/tab=/);
  await expect(arriving).toHaveAttribute("aria-selected", "false");

  await arriving.click();
  await expect(page).toHaveURL(/tab=arriving/);
});

test("WL-S2-01: Configuration lists only entitled capabilities and records a language and a setting with a reason", async ({
  page,
}) => {
  await signIn(page, OWNER_EMAIL);
  const property = testProperty();
  await page.goto(`/en/configuration?property=${property}`);
  const card = page.locator("#features");
  await expect(card).toBeVisible();

  // The reason is asked once and kept for the next change.
  await card
    .getByLabel("Reason for the change")
    .fill("Guests read Arabic first");
  await card.getByRole("combobox", { name: "Default language" }).click();
  await page.getByRole("option", { name: "العربية" }).click();
  await card.getByRole("button", { name: "Save language" }).click();
  await expect(card.getByText("Saved.")).toBeVisible();

  await card.getByRole("combobox", { name: "Default language" }).click();
  await page.getByRole("option", { name: "Türkçe" }).click();
  await card.getByRole("button", { name: "Save language" }).click();
  await expect(card.getByText("Saved.")).toBeVisible();

  const hold = card
    .locator("div.rounded-lg.border")
    .filter({ hasText: "Booking hold, in hours" });
  await hold.getByLabel("Value").fill("12");
  await hold.getByRole("button", { name: "Set value" }).click();
  await expect(card.getByText("Saved.")).toBeVisible();
  await expect(hold.getByText("This Property: 12")).toBeVisible();
  await page.screenshot({
    fullPage: true,
    path: path.join(EVIDENCE, "configuration-en.png"),
  });

  await hold.getByRole("button", { name: "Clear value" }).click();
  await expect(hold.getByText(/Nothing is set at these scopes/)).toBeVisible();
});

test("WL-S1-10: a verified hostname opens the Portal in the Organization's name, typeface and language, and a pending one does not", async ({
  playwright,
}) => {
  const organization = theOrganization();
  const stamp = Date.now();
  const verified = `stay-${stamp}.wltest.example`;
  const pending = `wait-${stamp}.wltest.example`;
  const owner = `(select id from public.users where lower(email) = lower('${OWNER_EMAIL}'))`;
  const before = psql(
    `select default_locale from public.organizations where id = '${organization}'`,
  );
  psql(
    `insert into public.organization_brands
       (organization_id, brand_name, typography_preset, updated_by)
     values ('${organization}', 'Kadıköy Yurt', 'inter', ${owner})
     on conflict (organization_id) do update
       set brand_name = excluded.brand_name,
           typography_preset = excluded.typography_preset`,
  );
  psql(
    `update public.organizations set default_locale = 'ar' where id = '${organization}'`,
  );
  psql(
    `insert into public.brand_custom_domains
       (organization_id, hostname, status, verified_at, created_by)
     values ('${organization}', '${verified}', 'verified', now(), ${owner}),
            ('${organization}', '${pending}', 'pending_dns', null, ${owner})`,
  );

  const portal = await playwright.request.newContext({
    baseURL: PORTAL_URL,
    maxRedirects: 0,
  });
  try {
    // A bare link with no language chosen goes to the Organization's own.
    const bare = await portal.get("/", { headers: { host: verified } });
    expect(bare.status()).toBe(307);
    expect(bare.headers()["location"]).toContain("/ar/stay");

    // The visitor's own language still wins over the Organization's.
    const chosen = await portal.get("/", {
      headers: { host: verified, "accept-language": "en" },
    });
    expect(chosen.headers()["location"]).toContain("/en/stay");

    const page = await portal.get("/en/sign-in", {
      headers: { host: verified },
    });
    const html = await page.text();
    expect(html).toContain("Kadıköy Yurt");
    expect(html).toMatch(/--font-stack:\s*var\(--font-inter\)/);

    // Pending DNS, the product's own address: neither draws the brand.
    for (const headers of [{ host: pending }, {}]) {
      const other = await (await portal.get("/en/sign-in", { headers })).text();
      expect(other).not.toContain("Kadıköy Yurt");
      expect(other).not.toMatch(/--font-stack:\s*var\(--font-inter\)/);
    }
  } finally {
    await portal.dispose();
    psql(
      `delete from public.brand_custom_domains where hostname in ('${verified}', '${pending}')`,
    );
    psql(
      `update public.organization_brands
          set brand_name = null, typography_preset = 'geist'
        where organization_id = '${organization}'`,
    );
    psql(
      `update public.organizations set default_locale = '${before}' where id = '${organization}'`,
    );
  }
});

test("WL-S1-08: a domain is added, shows the record the database chose, stays pending when DNS does not carry it, and is disabled", async ({
  page,
}) => {
  const organization = theOrganization();
  const hostname = `stay-${Date.now()}.wltest.example`;
  try {
    await signIn(page, OWNER_EMAIL);
    await page.goto(`/en/branding?property=${testProperty()}`);
    const card = page.locator("#domains");

    await card.getByLabel("Domain", { exact: true }).fill(hostname);
    await card.getByRole("button", { name: "Add domain" }).click();
    await expect(card.getByText("Domain added.")).toBeVisible();

    // The record shown is the one the database minted, not one the page made up.
    const token = psql(
      `select verification_token from public.brand_custom_domains
        where hostname = '${hostname}' and organization_id = '${organization}'`,
    );
    await expect(card.getByText(`ranza-verify=${token}`)).toBeVisible();
    await expect(card.getByText(`_ranza.${hostname}`)).toBeVisible();
    await expect(
      card.getByRole("row", { name: new RegExp(hostname) }),
    ).toContainText("Waiting for DNS");

    // Nobody has published the record, so verifying proves nothing.
    await card.getByRole("button", { name: `Verify ${hostname}` }).click();
    await expect(
      card.getByText(/The record is not there yet|DNS could not be reached/),
    ).toBeVisible();
    expect(
      psql(
        `select status from public.brand_custom_domains where hostname = '${hostname}'`,
      ),
    ).toBe("pending_dns");

    await card.getByRole("button", { name: `Disable ${hostname}` }).click();
    await expect(
      card.getByText("Disabled. The domain no longer"),
    ).toBeVisible();
    expect(
      psql(
        `select status from public.brand_custom_domains where hostname = '${hostname}'`,
      ),
    ).toBe("disabled");
    await page.screenshot({
      fullPage: true,
      path: path.join(EVIDENCE, "domains-en.png"),
    });
  } finally {
    psql(
      `delete from public.brand_custom_domains where hostname = '${hostname}'`,
    );
  }
});

test("WL-S2-14: revoking an Entitlement removes the module's capabilities from the panel", async ({
  page,
}) => {
  const organization = theOrganization();
  const property = testProperty();
  const rows = card(page);
  try {
    await signIn(page, OWNER_EMAIL);
    await page.goto(`/en/configuration?property=${property}`);
    // Not a fixed number: every capability the catalogue gains is one more
    // row here, and what this proves is that revoking removes exactly the
    // module's own.
    await expect(
      page.getByRole("button", { name: "Switch off Analytics" }),
    ).toBeVisible();
    const before = await rows.count();

    psql(
      `update public.entitlements set status = 'revoked'
        where organization_id = '${organization}' and module_key = 'analytics'`,
    );
    await page.goto(`/en/configuration?property=${property}`);
    await expect(rows).toHaveCount(before - 1);
    await expect(page.locator("#feature-capabilities")).not.toContainText(
      "Analytics",
    );
  } finally {
    psql(
      `update public.entitlements set status = 'active'
        where organization_id = '${organization}' and module_key = 'analytics'`,
    );
  }
});

test("WL-S2-03: a capability is switched off and on with a reason, and the database records both", async ({
  page,
}) => {
  const property = testProperty();
  const organization = theOrganization();
  const startedAt = psql("select now()");
  try {
    await signIn(page, OWNER_EMAIL);
    await page.goto(`/en/configuration?property=${property}`);
    const features = page.locator("#features");
    await features
      .getByLabel("Reason for the change")
      .fill("Not used at this Property");

    await features
      .getByRole("button", { name: "Switch off Analytics" })
      .click();
    await expect(features.getByText("Saved.")).toBeVisible();
    expect(capabilityState(property, "analytics")).toBe("false");

    await features.getByRole("button", { name: "Switch on Analytics" }).click();
    await expect
      .poll(() => capabilityState(property, "analytics"))
      .toBe("true");

    // The first destination cannot be switched off: it says why and offers no switch.
    await expect(
      features.getByRole("button", { name: "Switch off Configuration" }),
    ).toHaveCount(0);
    await expect(features.getByText(/lock you out/).first()).toBeVisible();
    expect(
      Number(
        psql(
          `select count(*) from audit.records
            where organization_id = '${organization}'
              and action = 'configuration.capability_changed'
              and occurred_at >= '${startedAt}'`,
        ),
      ),
    ).toBe(2);
  } finally {
    psql(
      `update public.property_capabilities set enabled = true
        where property_id = '${property}' and capability_key = 'analytics'`,
    );
  }
});

test("WL-S1-13: a Property is given its own name in the Overrides card and the Organization's stays", async ({
  page,
}) => {
  const property = testProperty();
  try {
    await signIn(page, OWNER_EMAIL);
    await page.goto(`/en/branding?property=${property}`);
    const form = page.locator("#overrides").getByRole("form", {
      name: "E2E Test Property",
      exact: true,
    });
    await form.getByLabel("Name").fill("Kadıköy Annex");
    await form.getByLabel("Accent colour").fill("#116b4f");
    await form.getByRole("button", { name: /^Save/ }).click();
    await expect(form.getByText("Saved.")).toBeVisible();
    expect(
      psql(
        `select brand_name || '|' || accent_color from public.property_brand_overrides
          where property_id = '${property}'`,
      ),
    ).toBe("Kadıköy Annex|#116b4f");
  } finally {
    psql(
      `update public.property_brand_overrides
          set brand_name = null, accent_color = null, typography_preset = null
        where property_id = '${property}'`,
    );
  }
});

async function featureConfigurationReadsIn(
  page: import("@playwright/test").Page,
  locale: "tr" | "ar",
): Promise<void> {
  await signIn(page, OWNER_EMAIL);
  await page.goto(`/${locale}/configuration?property=${testProperty()}`);
  const features = page.locator("#features");
  await expect(features).toBeVisible();
  await expect(
    features.getByRole("heading", {
      name: messages[locale].featureConfig.language.title,
    }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "dir",
    locale === "ar" ? "rtl" : "ltr",
  );
  await expect(features).not.toContainText("featureConfig.");
}

test("WL-S2-15: Feature Configuration reads in Turkish", async ({ page }) => {
  await featureConfigurationReadsIn(page, "tr");
});

test("WL-S2-15: Feature Configuration reads in Arabic, right to left", async ({
  page,
}) => {
  await featureConfigurationReadsIn(page, "ar");
});

function card(page: import("@playwright/test").Page) {
  return page.locator("#feature-capabilities ~ div li");
}

function capabilityState(property: string, capability: string): string {
  return psql(
    `select enabled::text from public.property_capabilities
      where property_id = '${property}' and capability_key = '${capability}'`,
  );
}

/**
 * Waits until React has taken over a server-rendered element. A shortcut
 * pressed before that opens a dialog that sets attributes on `<body>` while the
 * rest of the tree is still hydrating, which Next reports as a mismatch.
 */
async function hydrated(
  page: import("@playwright/test").Page,
  selector: string,
): Promise<void> {
  await page.waitForFunction((css) => {
    const node = document.querySelector(css);
    return (
      node !== null &&
      Object.keys(node).some((key) => key.startsWith("__reactFiber"))
    );
  }, selector);
}

test("WL-S3-12: a page the Subscription does not include is not offered by the palette", async ({
  page,
}) => {
  const organization = theOrganization();
  const property = testProperty();
  const search = async () => {
    await page.goto(`/en/today?property=${property}`);
    await hydrated(page, "main");
    await page.keyboard.press("Control+K");
    const dialog = page.getByRole("dialog", { name: "Search and commands" });
    await dialog.getByRole("combobox").fill("Analytics");
    return dialog;
  };
  try {
    await signIn(page, OWNER_EMAIL);
    await expect(
      (await search()).getByRole("option", { name: /Analytics/ }),
    ).toBeVisible();

    psql(
      `update public.entitlements set status = 'revoked'
        where organization_id = '${organization}' and module_key = 'analytics'`,
    );
    await expect((await search()).getByText("Nothing matches")).toBeVisible();
  } finally {
    psql(
      `update public.entitlements set status = 'active'
        where organization_id = '${organization}' and module_key = 'analytics'`,
    );
  }
});
