import { randomUUID } from "node:crypto";
import { createHash, randomBytes } from "node:crypto";

import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { type APIRequestContext, type Page } from "@playwright/test";

import {
  encodeQr,
  qrPath,
} from "../../apps/operator-workspace/src/lib/qr-code";
import { messages } from "../../apps/operator-workspace/src/messages";
import { whenHydrated } from "../browser/front-desk";
import { expect, test } from "../browser/hydration";
import { psql } from "../browser/local-database";

/**
 * The authentication controls, as production runs them (OA-DIFF-01, -02, -04,
 * OA-NB-04, ADR 0067). `playwright.hardened.config.ts` starts both servers with
 * none of them relaxed; the ordinary browser suite starts them with all three.
 *
 * Accounts are made the way an account is made in production now: through the
 * Portal's invitation sign-up, with a link a desk issued. The public route is
 * closed, which is the first thing asked.
 */

const WORKSPACE = new URL(process.env.WORKSPACE_URL!).origin;
const PORTAL = new URL(process.env.PORTAL_URL!).origin;
const PASSWORD = "correct-horse-battery-staple";
const SHIPPED_ROLE_SCOPE = "00000000-0000-0000-0000-000000000000";
const en = messages.en;

/** A fresh Organization with an active Subscription and one Property open to Today. */
function anOrganization(name: string, propertyName: string) {
  const organizationId = randomUUID();
  const propertyId = randomUUID();
  psql(
    `with organization as (
       insert into public.organizations (id, name, status)
       values ('${organizationId}', '${name}', 'active') returning id
     ), subscription as (
       insert into public.subscriptions (organization_id, status)
       select id, 'active' from organization
     ), entitlement as (
       insert into public.entitlements (organization_id, module_key, status)
       select id, 'platform_core', 'active' from organization
     ), property as (
       insert into public.properties (id, organization_id, name)
       select '${propertyId}', id, '${propertyName}' from organization
       returning id, organization_id
     )
     insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     select id, organization_id, 'today', true from property`,
  );
  return { organizationId, propertyId };
}

/**
 * A person with a login, made by the route that makes logins now: a link a desk
 * issued for a Guest, taken to the Portal's invitation sign-up. Nothing else
 * could make one on these servers.
 */
async function aLogin(request: APIRequestContext): Promise<string> {
  const tag = randomUUID().slice(0, 8);
  const email = `hardened-${tag}@example.test`;
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  const guest = anOrganization(`Hardened Guests ${tag}`, `Hall ${tag}`);
  psql(
    `with desk as (
       insert into public.users (id, email)
       values (gen_random_uuid(), 'desk-${tag}@example.test') returning id
     ), person as (
       insert into public.guests (id, organization_id, full_name)
       values (gen_random_uuid(), '${guest.organizationId}', 'Hardened Guest ${tag}')
       returning id
     )
     insert into public.guest_portal_invitations
       (organization_id, guest_id, token_hash, status, expires_at, invited_by)
     select '${guest.organizationId}', person.id, '${hash}', 'pending',
            now() + interval '7 days', desk.id
     from desk, person`,
  );
  const made = await request.post(`${PORTAL}/api/portal-invitation/sign-up`, {
    headers: { origin: PORTAL },
    data: { token, name: `Hardened ${tag}`, email, password: PASSWORD },
  });
  expect(made.status(), `could not make the login for ${email}`).toBe(200);
  return email;
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto("/en/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/sign-in/);
}

/** The Ranza user the first signed-in request gave this login. */
async function ranzaUserOf(email: string): Promise<string> {
  await expect
    .poll(
      () =>
        psql(
          `select id from public.users where lower(email) = lower('${email}')`,
        ),
      { timeout: 30_000 },
    )
    .not.toBe("");
  return psql(
    `select id from public.users where lower(email) = lower('${email}')`,
  );
}

function grant(
  userId: string,
  organizationId: string,
  role: "owner" | "manager",
): void {
  psql(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope)
     values ('${organizationId}', '${userId}', '${role}',
             '${SHIPPED_ROLE_SCOPE}', 'organization_wide')`,
  );
}

/** What the authenticator app would show for a setup key. */
async function codeFor(setupKey: string): Promise<string> {
  const secret = new TextDecoder().decode(base32.decode(setupKey));
  return createOTP(secret).totp();
}

test("OA-DIFF-02: neither server will make an account for the public", async ({
  request,
}) => {
  for (const origin of [WORKSPACE, PORTAL]) {
    const response = await request.post(`${origin}/api/auth/sign-up/email`, {
      headers: { origin },
      data: {
        email: `public-${randomUUID()}@example.test`,
        password: PASSWORD,
        name: "Anybody",
      },
    });
    expect(response.status(), origin).toBe(403);
    expect(await response.json()).toEqual({ error: "sign_up_closed" });
  }
});

test("OA-DIFF-01, OA-NB-04: an Owner without a second factor is sent to enrol, sees a QR code that is their key, and is let in once it is on", async ({
  page,
  playwright,
  request,
}) => {
  const email = await aLogin(request);
  const { organizationId } = anOrganization(
    `Hardened Owner ${randomUUID().slice(0, 6)}`,
    "Kadıköy",
  );
  // The first signed-in request is what gives a login its Ranza user.
  await signIn(page, email);
  grant(await ranzaUserOf(email), organizationId, "owner");

  // Every page sends them to enrol, with the reason.
  await page.goto("/en/today");
  await expect(page).toHaveURL(/\/en\/security\?required=1/);
  const alert = page.locator("main").getByRole("alert");
  await expect(alert).toContainText(en.mfaRequiredTitle);

  // Every API route refuses them, and says why: 403, where a signed-out visitor
  // is 401.
  const api = await page.request.get(`${WORKSPACE}/api/today/properties`);
  expect(api.status()).toBe(403);
  // A clean context: `request` holds the cookie the sign-up above handed back,
  // and cookies are per host, not per port, so it is signed in as this Owner.
  const stranger = await playwright.request.newContext();
  expect(
    (await stranger.get(`${WORKSPACE}/api/today/properties`)).status(),
  ).toBe(401);
  await stranger.dispose();

  // Turn it on: the key, the link, the codes and a QR code of that link.
  await page.getByLabel(en.confirmWithPassword).fill(PASSWORD);
  await page.getByRole("button", { name: "Turn on" }).click();
  const setupKey = (await page.locator("main code").first().innerText()).trim();
  expect(setupKey).toMatch(/^[A-Z2-7]+$/);
  const uri = await page
    .getByRole("link", { name: en.openAuthenticator })
    .getAttribute("href");
  expect(uri).toMatch(/^otpauth:\/\/totp\//);

  const qr = page.getByRole("img", { name: en.scanQrLabel });
  await expect(qr).toBeVisible();
  // It is the code of THIS key: the path is the encoder's, drawn from the link
  // the page itself offers. A picture of anything else would not match.
  expect(await qr.locator("path").getAttribute("d")).toBe(
    qrPath(encodeQr(uri!)),
  );
  const box = await qr.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(160);
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1);
  await expect(page.locator("main ul code")).toHaveCount(10);
  await page.screenshot({
    path: "test-results/hardened/mfa-required-qr-en.png",
  });

  await page.getByLabel(en.codesSaved).check();
  await page.getByLabel("Code", { exact: true }).fill(await codeFor(setupKey));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Two-step verification is on" }),
  ).toBeVisible();

  // And now they are in: the continue link goes to the Workspace, which serves
  // them, and the API no longer refuses.
  await page.getByRole("link", { name: en.mfaContinue }).click();
  await expect(page).not.toHaveURL(/security/);
  await page.goto("/en/today");
  await expect(page).toHaveURL(/\/en\/today/);
  expect(
    (await page.request.get(`${WORKSPACE}/api/today/properties`)).status(),
  ).toBe(200);
});

test("OA-DIFF-01: somebody who is not an Owner is not asked for a second factor", async ({
  page,
  request,
}) => {
  const email = await aLogin(request);
  const { organizationId } = anOrganization(
    `Hardened Manager ${randomUUID().slice(0, 6)}`,
    "Moda",
  );
  await signIn(page, email);
  grant(await ranzaUserOf(email), organizationId, "manager");

  await page.goto("/en/today");
  await expect(page).toHaveURL(/\/en\/today/);
  expect(
    (await page.request.get(`${WORKSPACE}/api/today/properties`)).status(),
  ).toBe(200);
});

test("OA-DIFF-04: a Staff Member of two Organizations sees each Property under its own, in English, Turkish and Arabic", async ({
  page,
  request,
}) => {
  const tag = randomUUID().slice(0, 6);
  const email = await aLogin(request);
  const deniz = anOrganization(`Deniz Otelleri ${tag}`, `Kadıköy ${tag}`);
  const ada = anOrganization(`Ada Otelleri ${tag}`, `Moda ${tag}`);
  await signIn(page, email);
  const userId = await ranzaUserOf(email);
  grant(userId, deniz.organizationId, "manager");
  grant(userId, ada.organizationId, "manager");

  for (const locale of ["en", "tr", "ar"] as const) {
    await page.goto(`/${locale}/today`);
    // Today redirects a bare address to `?property=<default>` (OA-S3-01), so
    // wait for that redirect to land before checking hydration on the switcher.
    await expect(page).toHaveURL(
      new RegExp(`/${locale}/today\\?property=[0-9a-f-]+$`),
    );
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      locale === "ar" ? "rtl" : "ltr",
    );
    // A press on the trigger before React has taken it over is lost, and the
    // menu simply never opens.
    const trigger = page.getByRole("button", {
      name: messages[locale].propertySwitcher,
    });
    await whenHydrated(trigger);
    await trigger.click();

    const groups = {
      deniz: page.getByRole("group", { name: `Deniz Otelleri ${tag}` }),
      ada: page.getByRole("group", { name: `Ada Otelleri ${tag}` }),
    };
    // Two groups, each holding exactly its own Property and not the other's.
    await expect(groups.deniz.getByText(`Kadıköy ${tag}`)).toBeVisible();
    await expect(groups.ada.getByText(`Moda ${tag}`)).toBeVisible();
    await expect(groups.deniz.getByText(`Moda ${tag}`)).toHaveCount(0);
    await expect(groups.ada.getByText(`Kadıköy ${tag}`)).toHaveCount(0);

    // Logical properties only: the menu opens from the end edge the language
    // reads from, so in Arabic it sits at the left of the page.
    const menu = page.getByRole("menu");
    const menuBox = (await menu.boundingBox())!;
    const viewport = page.viewportSize()!;
    if (locale === "ar") {
      expect(menuBox.x + menuBox.width / 2).toBeLessThan(viewport.width / 2);
    } else {
      expect(menuBox.x + menuBox.width / 2).toBeGreaterThan(viewport.width / 2);
    }
    await page.screenshot({
      path: `test-results/hardened/org-switcher-${locale}.png`,
    });

    // Choosing the other Organization's Property lands on it.
    await groups.ada.getByRole("menuitem", { name: `Moda ${tag}` }).click();
    await expect(page).toHaveURL(new RegExp(`property=${ada.propertyId}`));
  }
});
