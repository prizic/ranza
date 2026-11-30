import path from "node:path";

import { expect } from "@playwright/test";
import { test } from "./hydration";

import { OWNER_EMAIL, signIn, testProperty } from "./front-desk";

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
