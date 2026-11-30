import path from "node:path";

import { expect } from "@playwright/test";
import { test } from "./hydration";

import { OWNER_EMAIL, signIn, testProperty } from "./front-desk";
import { psql } from "./local-database";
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
});

test("WL-S3-09: Ctrl+K opens the palette, finds a Guest, and Enter opens them", async ({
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

  // Recent records are offered next time, from memory.
  await page.keyboard.press("Control+K");
  await expect(
    page
      .getByRole("dialog", { name: "Search and commands" })
      .getByRole("option", { name: /Ada Lovelace/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Search and commands" }),
  ).toBeHidden();
});

test("WL-S3-10: the palette is Arabic and right to left in Arabic", async ({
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

test("WL-S3-04: a view is saved from the filters in the address and applied again", async ({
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

test("WL-S3-04: the Reservations tab follows the address in both directions", async ({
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
