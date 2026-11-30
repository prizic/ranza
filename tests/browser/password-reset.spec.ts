import { randomUUID } from "node:crypto";
import path from "node:path";

import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { messages as portalMessages } from "../../apps/guest-portal/src/messages";
import { messages as workspaceMessages } from "../../apps/operator-workspace/src/messages";
import { aStaffMember, PASSWORD, testProperty } from "./front-desk";
import { test } from "./hydration";
import { psql } from "./local-database";
import { aResident, PORTAL_URL } from "./portal";

/**
 * Getting back in when the password is lost (ADR 0069, OA-NB-02).
 *
 * The auth module and the sender are proved against a real database in
 * `tests/integration/notifications.test.ts`, and each template by the unit
 * suite. This proves the journey only two running applications have: the link
 * under the password field, the form that asks, the answer that is the same for
 * an address with an account and one without, the page the link lands on, and
 * the sign-in that then works with the new password and no longer with the old.
 *
 * The token is read from the database rather than from the email. Nothing is
 * sent in this environment (no provider is configured, so each message is
 * logged as not sent), and the email's content and link are the unit suite's
 * business. What the browser must prove is that the token works on the page.
 */

const EVIDENCE = path.resolve(__dirname, "../../docs/evidence/notifications");
const NEW_PASSWORD = "a-new-long-passphrase-42";

const WITHOUT_DEV_BADGE = {
  style: "nextjs-portal { display: none !important }",
};

/** Until nothing on the page is still animating in, so evidence is not a half-faded frame. */
async function settled(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.getAnimations().every((each) => each.playState !== "running"),
      ),
    )
    .toBe(true);
}

/** The token of the newest reset link asked for by `email`, as the database holds it. */
async function resetTokenOf(email: string): Promise<string> {
  let identifier = "";
  await expect
    .poll(
      () => {
        identifier = psql(
          `select identifier from public.auth_verification
            where identifier like 'reset-password:%'
              and value = (select id from public.auth_user
                            where lower(email) = lower('${email}'))
            order by "createdAt" desc limit 1`,
        );
        return identifier;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  return identifier.replace("reset-password:", "");
}

async function askForALink(
  page: Page,
  address: string,
  origin: string,
  locale = "en",
) {
  const words = (origin === "" ? workspaceMessages : portalMessages)[
    locale as "en" | "tr" | "ar"
  ];
  await page.goto(`${origin}/${locale}/forgot-password`);
  await page.getByLabel(words.email).fill(address);
  const send = page.getByRole("button", { name: words.forgotSubmit });
  await send.waitFor();
  await send.click();
  return words;
}

async function saveNewPassword(
  page: Page,
  origin: string,
  token: string,
  password: string,
  repeated = password,
  locale = "en",
) {
  const words = (origin === "" ? workspaceMessages : portalMessages)[
    locale as "en" | "tr" | "ar"
  ];
  await page.goto(`${origin}/${locale}/reset-password?token=${token}`);
  await page.getByLabel(words.newPassword, { exact: true }).fill(password);
  await page.getByLabel(words.confirmPassword).fill(repeated);
  await page.getByRole("button", { name: words.resetSubmit }).click();
  return words;
}

async function signInWith(
  page: Page,
  origin: string,
  email: string,
  password: string,
) {
  await page.goto(`${origin}/en/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** An account of this run's own, in the application that serves `request`. */
async function anAccount(
  request: APIRequestContext,
  origin: string,
): Promise<string> {
  const email = `e2e-reset-${randomUUID().slice(0, 8)}@example.test`;
  const signedUp = await request.post(`${origin}/api/auth/sign-up/email`, {
    headers: { origin },
    data: { email, password: PASSWORD, name: "Reset Tester" },
  });
  expect(signedUp.ok(), `could not sign up ${email}`).toBe(true);
  return email;
}

test("NT-S1-70: a Staff Member who lost the password asks for a link, is told the same whatever the address, and signs in with the new one", async ({
  baseURL,
  browser,
  page,
  request,
}) => {
  const { email } = await aStaffMember(
    request,
    baseURL!,
    testProperty(),
    "front_desk",
  );
  const en = workspaceMessages.en;

  await page.goto("/en/sign-in");
  await page.getByRole("link", { name: en.forgotPassword }).click();
  await expect(page).toHaveURL(/\/en\/forgot-password$/);
  await expect(
    page.getByRole("heading", { name: en.forgotTitle }),
  ).toBeVisible();

  await askForALink(page, email, "");
  const sent = page.getByText(en.forgotSent.replace("{minutes}", "60"));
  await expect(sent).toBeVisible();
  await settled(page);
  await page.screenshot({
    path: path.join(EVIDENCE, "workspace-en-forgot-sent.png"),
    ...WITHOUT_DEV_BADGE,
  });

  // Somebody typing an address with no account is told exactly the same.
  await askForALink(
    page,
    `nobody-${randomUUID().slice(0, 8)}@example.test`,
    "",
  );
  await expect(sent).toBeVisible();

  const token = await resetTokenOf(email);

  // Two fields that differ are caught before anything is sent.
  await saveNewPassword(page, "", token, NEW_PASSWORD, `${NEW_PASSWORD}x`);
  await expect(page.getByText(en.resetMismatch)).toBeVisible();
  await saveNewPassword(page, "", token, "short");
  await expect(
    page.getByText(en.resetTooShort.replace("{min}", "8")),
  ).toBeVisible();

  await saveNewPassword(page, "", token, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/en\/sign-in\?reset=done$/);
  await expect(page.getByText(en.resetDone)).toBeVisible();

  await signInWith(page, "", email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/en\/today/);

  // The old password is no longer one, in a browser that holds no session.
  const stranger = await browser.newContext();
  const fresh = await stranger.newPage();
  await signInWith(fresh, baseURL!, email, PASSWORD);
  await expect(fresh.getByText(en.signInFailed)).toBeVisible();
  await stranger.close();

  // The link is spent: it says so and offers a new one.
  await saveNewPassword(page, "", token, "yet-another-passphrase-7");
  await expect(page.getByText(en.resetInvalidLink)).toBeVisible();
  await page.getByRole("link", { name: en.requestNewLink }).click();
  await expect(page).toHaveURL(/\/en\/forgot-password$/);
});

test("NT-S1-71: a link that is not one says it has ended and offers a new one, in the Workspace", async ({
  page,
}) => {
  const en = workspaceMessages.en;
  await saveNewPassword(page, "", "not-a-real-token", NEW_PASSWORD);
  await expect(page.getByText(en.resetInvalidLink)).toBeVisible();
  await expect(
    page.getByRole("link", { name: en.requestNewLink }),
  ).toHaveAttribute("href", "/en/forgot-password");

  // And a page opened with no token at all says the same, without a form.
  await page.goto("/en/reset-password");
  await expect(page.getByText(en.resetInvalidLink)).toBeVisible();
  await expect(page.getByLabel(en.newPassword, { exact: true })).toHaveCount(0);

  // A person who remembered the password is not stranded on either state.
  await page.goto("/en/reset-password?token=anything");
  await page.getByRole("link", { name: en.backToSignIn }).click();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
});

test("NT-S1-72: a Resident resets the Portal password, and the front desk stays on the page for a guest whose email is not on the account", async ({
  page,
  request,
}) => {
  const { email } = await aResident(request);
  const en = portalMessages.en;

  await page.goto(`${PORTAL_URL}/en/sign-in`);
  await page.getByRole("link", { name: en.forgotPassword }).click();
  await expect(page).toHaveURL(/\/en\/forgot-password$/);
  await expect(page.getByText(en.signInHelp)).toBeVisible();

  await askForALink(page, email, PORTAL_URL);
  await expect(
    page.getByText(en.forgotSent.replace("{minutes}", "60")),
  ).toBeVisible();

  const token = await resetTokenOf(email);
  await saveNewPassword(page, PORTAL_URL, token, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/en\/sign-in\?reset=done$/);
  await expect(page.getByText(en.resetDone)).toBeVisible();

  await signInWith(page, PORTAL_URL, email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/en\/stay$/);

  await saveNewPassword(page, PORTAL_URL, token, "yet-another-passphrase-7");
  await expect(page.getByText(en.resetInvalidLink)).toBeVisible();
});

for (const [name, origin] of [
  ["the Workspace", ""],
  ["the Portal", PORTAL_URL],
] as const) {
  test(`NT-S1-73: ${name} recovers a password in Arabic, mirrored, and in Turkish`, async ({
    page,
  }) => {
    for (const locale of ["ar", "tr"] as const) {
      const words = (origin === "" ? workspaceMessages : portalMessages)[
        locale
      ];
      const slug = origin === "" ? "workspace" : "portal";

      await page.goto(`${origin}/${locale}/sign-in`);
      const direction = locale === "ar" ? "rtl" : "ltr";
      await expect(page.locator("html")).toHaveAttribute("dir", direction);

      // The link sits at the end of the password field: the left in Arabic,
      // the right in the other two.
      const link = page.getByRole("link", { name: words.forgotPassword });
      const field = page.getByLabel(words.password, { exact: true });
      const [linkBox, fieldBox] = await Promise.all([
        link.boundingBox(),
        field.boundingBox(),
      ]);
      const linkCentre = linkBox!.x + linkBox!.width / 2;
      const fieldCentre = fieldBox!.x + fieldBox!.width / 2;
      if (locale === "ar") expect(linkCentre).toBeLessThan(fieldCentre);
      else expect(linkCentre).toBeGreaterThan(fieldCentre);

      await link.click();
      await expect(page).toHaveURL(new RegExp(`/${locale}/forgot-password$`));
      await expect(page.locator("html")).toHaveAttribute("dir", direction);
      await expect(
        page.getByRole("heading", { name: words.forgotTitle }),
      ).toBeVisible();
      await settled(page);
      await page.screenshot({
        path: path.join(EVIDENCE, `${slug}-${locale}-forgot.png`),
        ...WITHOUT_DEV_BADGE,
      });

      await page.goto(`${origin}/${locale}/reset-password?token=anything`);
      await expect(page.locator("html")).toHaveAttribute("dir", direction);
      await expect(
        page.getByRole("heading", { name: words.resetTitle }),
      ).toBeVisible();
      await page
        .getByLabel(words.newPassword, { exact: true })
        .fill("abcdefgh-1");
      await page.getByLabel(words.confirmPassword).fill("abcdefgh-2");
      await page.getByRole("button", { name: words.resetSubmit }).click();
      await expect(page.getByText(words.resetMismatch)).toBeVisible();
      await settled(page);
      await page.screenshot({
        path: path.join(EVIDENCE, `${slug}-${locale}-reset.png`),
        ...WITHOUT_DEV_BADGE,
      });
    }
  });
}
