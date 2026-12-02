import path from "node:path";

import { expect } from "@playwright/test";
import { test } from "./hydration";

import { psql } from "./local-database";
import { aResident, PORTAL_URL, signInToThePortal } from "./portal";

/**
 * The Portal and sign-in checks from the 2026-10-24 UX audit (PORTAL-04 to
 * PORTAL-09).
 *
 * Nothing here depends on another spec's rows: every Resident is made by the
 * test that uses them, and nothing reads the clock. The former Planned-screen
 * and pre-recovery forgotten-password checks were retired once every Workspace
 * destination shipped (ADR 0077) and real password recovery landed (ADR 0069,
 * covered by `guest-portal-ux.spec.ts` and `password-reset.spec.ts`).
 */

const EVIDENCE = path.resolve(
  __dirname,
  "../../docs/evidence/ux-audit-2026-10-24/portal-placeholders",
);

test("the Workspace sign-in says who can help with a password, in every language", async ({
  page,
}) => {
  const help = {
    en: "Forgot your password, or can't sign in? Contact Prizic support.",
    tr: "Parolanızı mı unuttunuz ya da giriş yapamıyor musunuz? Prizic desteğiyle iletişime geçin.",
    ar: "نسيت كلمة المرور أو لا تستطيع الدخول؟ تواصل مع دعم Prizic.",
  } as const;
  for (const [locale, sentence] of Object.entries(help)) {
    await page.goto(`/${locale}/sign-in`);
    const line = page.getByText(sentence);
    await expect(line).toBeVisible();
    const button = page.locator("form button[type='submit']");
    const lineBox = await line.boundingBox();
    const buttonBox = await button.boundingBox();
    expect(
      lineBox!.y,
      "the line sits under the button it is about",
    ).toBeGreaterThan(buttonBox!.y + buttonBox!.height - 1);
  }
  await page.goto("/ar/sign-in");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("main")).toHaveCSS("opacity", "1");
  await page.screenshot({
    path: path.join(EVIDENCE, "workspace-sign-in-ar.png"),
  });
});

test("changing language on the help page keeps the page and what its address carries", async ({
  page,
}) => {
  async function languageLinks(address: string): Promise<(string | null)[]> {
    await page.goto(`${PORTAL_URL}${address}`);
    await page.getByRole("button", { name: /Language/ }).click();
    return Promise.all(
      ["Türkçe", "العربية"].map((name) =>
        page.getByRole("menuitem", { name }).getAttribute("href"),
      ),
    );
  }

  expect(
    await languageLinks("/en/reset-password?token=abc%7Blocale%7D&step=1"),
  ).toEqual([
    "/tr/reset-password?token=abc%7Blocale%7D&step=1",
    "/ar/reset-password?token=abc%7Blocale%7D&step=1",
  ]);
  expect(await languageLinks("/en/reset-password")).toEqual([
    "/tr/reset-password",
    "/ar/reset-password",
  ]);
  expect(await languageLinks("/en/forgot-password")).toEqual([
    "/tr/forgot-password",
    "/ar/forgot-password",
  ]);

  await page.goto(`${PORTAL_URL}/en/reset-password?token=abc`);
  await page.getByRole("button", { name: /Language/ }).click();
  await page.getByRole("menuitem", { name: "Türkçe" }).click();
  await expect(page).toHaveURL(/\/tr\/reset-password\?token=abc$/);
});

test("an address that is no page is drawn in the Portal's frame, titled, and leads the visitor where they can go", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const response = await page.goto(`${PORTAL_URL}/en/rooms`);
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle("This page doesn't exist · Ranza");
  await expect(page.getByRole("banner").getByText("Ranza")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Language: English/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "This page doesn't exist" }),
  ).toBeVisible();
  const signIn = page.getByRole("link", { name: "Sign in" });
  await expect(
    page.getByRole("link", { name: "Go to my stay" }),
    "a signed-out visitor is not promised a stay",
  ).toHaveCount(0);
  const box = await signIn.boundingBox();
  expect(
    box!.height,
    "a phone's button is a touch target",
  ).toBeGreaterThanOrEqual(44);
  await expect(page.locator("main")).toHaveCSS("opacity", "1");
  await page.screenshot({ path: path.join(EVIDENCE, "portal-404-en-375.png") });

  await page.goto(`${PORTAL_URL}/ar/rooms`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page).toHaveTitle("هذه الصفحة غير موجودة · Ranza");
  await page.getByRole("button", { name: /اللغة/ }).click();
  await expect(page.getByRole("menuitem", { name: "English" })).toHaveAttribute(
    "href",
    "/en/sign-in",
  );
  await expect(page.locator("main")).toHaveCSS("opacity", "1");
  await page.screenshot({ path: path.join(EVIDENCE, "portal-404-ar-375.png") });
});

test("a signed-in Guest on an address that is no page is led back to their stay", async ({
  page,
  request,
}) => {
  const { email } = await aResident(request);
  await signInToThePortal(page, email);
  await page.goto(`${PORTAL_URL}/en/rooms`);
  await expect(
    page.getByRole("heading", { name: "This page doesn't exist" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  await page.getByRole("link", { name: "Go to my stay" }).click();
  await expect(page).toHaveURL(/\/en\/stay$/);
});

test("at a phone's width every language in the menu is a touch target, even under a mouse", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`${PORTAL_URL}/en/sign-in`);
  await page.getByRole("button", { name: /Language/ }).click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveCount(3);
  for (const item of await items.all()) {
    const box = await item.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test("the Guest's corner names them, not their address", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { email } = await aResident(request);
  const local = email.split("@")[0]!;

  // An account created with no name: the part before the @ stands in.
  psql(`update auth_user set name = '' where lower(email) = lower('${email}')`);
  await signInToThePortal(page, email);
  const account = page.locator("aside").getByText(local, { exact: true });
  await expect(account).toBeVisible();
  await expect(
    page.locator("aside").getByText(email, { exact: true }),
  ).toBeVisible();

  // An account with a name: the name leads, the address sits beneath it.
  psql(
    `update auth_user set name = 'Layla Hassan' where lower(email) = lower('${email}')`,
  );
  await page.reload();
  await expect(page.locator("aside").getByText("Layla Hassan")).toBeVisible();
  await expect(
    page.locator("aside").getByText(email, { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: path.join(EVIDENCE, "portal-account-en.png") });

  // A name that is itself an address is not printed twice.
  psql(
    `update auth_user set name = '${email}' where lower(email) = lower('${email}')`,
  );
  await page.reload();
  await expect(
    page.locator("aside").getByText(email, { exact: true }),
  ).toHaveCount(1);
});
