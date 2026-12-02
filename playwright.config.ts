import os from "node:os";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

import {
  AUTH_DATABASE_URL,
  DATABASE_URL,
  WORKER_DATABASE_URL,
} from "./tests/browser/local-database";
import { portalUrl } from "./tests/browser/portal-url";
import { storefrontUrl } from "./tests/browser/storefront-url";

/**
 * The Operator Workspace in a browser.
 *
 * Separate from `pnpm check` for the same reason `db:test` and
 * `test:integration` are: it needs a real database, and this one needs the
 * application running in front of it as well. Importing the module above is
 * what refuses a database that is not local — before a browser opens, so the
 * refusal names the variable rather than arriving as a failed assertion.
 *
 * The server is started here rather than assumed, so the test says what it ran
 * against. A developer already running `pnpm dev` keeps it: that server is
 * theirs, pointed wherever their environment says, and the test fails plainly
 * if it is not this database — the seeded arrival simply will not be on the
 * list.
 *
 * `WORKSPACE_URL` moves it, as `db:seed:dev` reads it too: two worktrees each
 * running the suite would otherwise share port 3000, and `reuseExistingServer`
 * would quietly test one worktree's code against the other's spec.
 */
const WORKSPACE = new URL(process.env.WORKSPACE_URL ?? "http://localhost:3000")
  .origin;

/**
 * The Guest/Resident Portal, started beside the Workspace for the specs that
 * look at what a Guest sees (RANZ-47). The same database, a server of its own,
 * and a port of its own: `tests/browser/portal.ts` reads the same address.
 */
const PORTAL = portalUrl();

/**
 * The public storefront, which the Workspace's Configuration card links to and
 * the specs about a Property's page open in the same browser (ADR 0082). It
 * has no sign-in and holds `ranza_app` alone, so unlike the other two it is
 * given no auth database and no secret.
 */
const STOREFRONT = storefrontUrl();

export default defineConfig({
  testDir: "./tests/browser",
  // Generous, because `next dev` compiles a route the first time it is asked
  // for and CI asks with an empty cache. It is a ceiling on a hang, not a
  // budget the run spends: a warm machine finishes this in seconds.
  timeout: 90_000,
  // Longer than the 5s default for the same reason as the test timeout, and it
  // is the one that bites: a server action is compiled the first time it is
  // submitted, which happens inside an assertion rather than inside a
  // navigation. One run failed here after `pnpm check` had rebuilt `.next`
  // underneath the dev server.
  expect: { timeout: 15_000 },
  // One at a time, and not for isolation — these tests share a seeded account
  // and a Property on purpose, and each brings its own Reservation.
  //
  // `next dev` compiles a route the first time it is asked for, and three
  // workers asking for three different routes against a cold `.next` race on a
  // build manifest: every page then fails with `SyntaxError: Unexpected
  // non-whitespace character after JSON`, which reads like an application
  // defect and is not one. Warm, the same three workers pass. CI is never warm.
  //
  // The whole suite runs in about thirteen seconds serially, so there is
  // nothing to buy back. Revisit if that stops being true.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    baseURL: WORKSPACE,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "seed", testMatch: /seed\.setup\.ts/ },
    {
      name: "workspace",
      use: devices["Desktop Chrome"],
      dependencies: ["seed"],
    },
  ],
  webServer: [
    {
      // Prisma Client is generated, not committed, and the workspace cannot
      // import `@ranza/db` without it. That is the one way this has produced a
      // server which starts, stays up, and serves nothing but a module-not-found:
      // Playwright waits for a URL that answers, a dev server answering 500 is
      // still answering, and the wait ends in a timeout with the real error
      // scrolled past above it. Generating takes under a second and makes the
      // case unreachable — reproduced by deleting the directory, which failed
      // exactly as CI did, and passes now.
      //
      // A server that *exits* needs nothing here. Playwright fails in about a
      // second and says why — `Process from config.webServer was not able to
      // start. Exit code: 1` — measured rather than assumed, so that nobody adds
      // configuration for a case the tool already covers.
      command: `pnpm --filter @ranza/db generate && pnpm --filter @ranza/operator-workspace exec next dev --port ${new URL(WORKSPACE).port || "3000"}`,
      url: `${WORKSPACE}/en/sign-in`,
      reuseExistingServer: !process.env.CI,
      // A cold `next dev` compiles the route before it answers, and CI starts
      // with no cache at all.
      timeout: 180_000,
      env: {
        DATABASE_URL,
        AUTH_DATABASE_URL,
        // Local, throwaway, and never a real one — the same reasoning that lets
        // `db:seed:dev` hardcode a password, and true for the same reason: the
        // import above refuses to run against anything but this machine.
        BETTER_AUTH_SECRET:
          process.env.BETTER_AUTH_SECRET ??
          "browser-tests-only-and-never-a-real-secret",
        BETTER_AUTH_URL: WORKSPACE,
        // Online payments (ADR 0084): a key that only encrypts the throwaway
        // secrets these specs type in, the in-memory provider transport so no
        // request leaves the machine, and the worker role the provider's
        // delivery runs as, since it has no signed-in user.
        PAYMENTS_ENCRYPTION_KEY_V1: "0".repeat(32) + "1".repeat(32),
        PAYMENTS_TRANSPORT: "sandbox",
        WORKER_DATABASE_URL,
        // Files on this machine's disk, so a work order takes a photograph,
        // attachment specs have something to attach it to, and uploaded brand
        // logos stored in object storage are readable from both the Workspace
        // and the Portal (ADR 0074).
        FILES_STORAGE_DRIVER: "local",
        FILES_LOCAL_DIR: path.join(os.tmpdir(), "ranza-browser-files"),
        // The desk's invitation link names the Portal, which is a server of its
        // own here (RANZ-87).
        PORTAL_URL: PORTAL,
        STOREFRONT_URL: STOREFRONT,
        // The harness makes its accounts through the public sign-up route and
        // signs them in over and over, and none of them enrols a second factor.
        // Each of these defaults to the safe answer and each is refused at
        // start-up when NODE_ENV is production (ADR 0067); the hardened specs
        // run with none of them (playwright.hardened.config.ts).
        ALLOW_PUBLIC_SIGNUP: "true",
        RANZA_ENFORCE_PRIVILEGED_MFA: "false",
        RANZA_DISABLE_AUTH_RATE_LIMIT: "true",
      },
    },
    {
      // The Portal needs the generated client for the same reason, which the
      // Workspace's command above has already made by the time this is asked.
      command: `pnpm --filter @ranza/guest-portal exec next dev --port ${new URL(PORTAL).port}`,
      url: `${PORTAL}/en/sign-in`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        DATABASE_URL,
        AUTH_DATABASE_URL,
        BETTER_AUTH_SECRET:
          process.env.BETTER_AUTH_SECRET ??
          "browser-tests-only-and-never-a-real-secret",
        BETTER_AUTH_URL: PORTAL,
        // Same local object store as the Workspace so brand logos uploaded
        // through the Workspace (stored as file_objects, ADR 0074) are served
        // by the Portal's logo endpoint.
        FILES_STORAGE_DRIVER: "local",
        FILES_LOCAL_DIR: path.join(os.tmpdir(), "ranza-browser-files"),
        // The harness makes its accounts through the public sign-up route and
        // signs them in over and over, and none of them enrols a second factor.
        // Each of these defaults to the safe answer and each is refused at
        // start-up when NODE_ENV is production (ADR 0067); the hardened specs
        // run with none of them (playwright.hardened.config.ts).
        ALLOW_PUBLIC_SIGNUP: "true",
        RANZA_ENFORCE_PRIVILEGED_MFA: "false",
        RANZA_DISABLE_AUTH_RATE_LIMIT: "true",
      },
    },
    {
      command: `pnpm --filter @ranza/storefront exec next dev --port ${new URL(STOREFRONT).port}`,
      url: `${STOREFRONT}/api/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: { DATABASE_URL },
    },
  ],
});
