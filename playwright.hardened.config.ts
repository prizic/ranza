import { defineConfig, devices } from "@playwright/test";

import {
  AUTH_DATABASE_URL,
  DATABASE_URL,
} from "./tests/browser/local-database";
import { portalUrl } from "./tests/browser/portal-url";

/**
 * The Workspace and the Portal as they run in production: no relaxation of any
 * authentication control (ADR 0067).
 *
 * `playwright.config.ts` starts both servers with sign-up open, the second
 * factor not demanded and the rate limit off, because the rest of the browser
 * suite makes its accounts through the public route and signs them in over and
 * over. That is the right harness for those specs and the wrong one for these:
 * a hardened spec run against a relaxed server passes for the wrong reason.
 *
 * So this is a configuration of its own, and its servers are never reused. A
 * server a developer left running with the relaxations on would otherwise
 * become the server under test on the same port and answer every assertion
 * here the other way round; the first test also asks the running servers
 * whether sign-up is closed, so a reused one would fail loudly rather than
 * silently pass.
 *
 * Both addresses are required: the defaults are the ports `pnpm dev` and the
 * ordinary suite use, and a hardened run must not be able to meet either.
 */
function required(name: "WORKSPACE_URL" | "PORTAL_URL"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} must be set for the hardened browser run, to an address no other server is using`,
    );
  }
  return new URL(value).origin;
}

const WORKSPACE = required("WORKSPACE_URL");
const PORTAL = portalUrl(required("PORTAL_URL"));

const SECRET =
  process.env.BETTER_AUTH_SECRET ??
  "browser-tests-only-and-never-a-real-secret";

export default defineConfig({
  testDir: "./tests/browser-hardened",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { baseURL: WORKSPACE, trace: "retain-on-failure" },
  projects: [{ name: "hardened", use: devices["Desktop Chrome"] }],
  webServer: [
    {
      command: `pnpm --filter @ranza/db generate && pnpm --filter @ranza/operator-workspace exec next dev --port ${new URL(WORKSPACE).port}`,
      url: `${WORKSPACE}/en/sign-in`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        DATABASE_URL,
        AUTH_DATABASE_URL,
        BETTER_AUTH_SECRET: SECRET,
        BETTER_AUTH_URL: WORKSPACE,
        PORTAL_URL: PORTAL,
        // The three controls, explicitly unset: an inherited shell variable
        // must not relax a server this configuration exists to harden.
        ALLOW_PUBLIC_SIGNUP: "",
        RANZA_ENFORCE_PRIVILEGED_MFA: "",
        RANZA_DISABLE_AUTH_RATE_LIMIT: "",
      },
    },
    {
      command: `pnpm --filter @ranza/guest-portal exec next dev --port ${new URL(PORTAL).port}`,
      url: `${PORTAL}/en/sign-in`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        DATABASE_URL,
        AUTH_DATABASE_URL,
        BETTER_AUTH_SECRET: SECRET,
        BETTER_AUTH_URL: PORTAL,
        ALLOW_PUBLIC_SIGNUP: "",
        RANZA_ENFORCE_PRIVILEGED_MFA: "",
        RANZA_DISABLE_AUTH_RATE_LIMIT: "",
      },
    },
  ],
});
