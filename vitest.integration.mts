import { defineConfig } from "vitest/config";

// Separate from the unit config: these need a running database and the node
// environment, so they must not run by default in pnpm check.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    // Refuses a database that is not this machine's, before a suite is loaded
    // — the same guard test:browser gets by importing tests/browser/local-
    // database.ts from its config, and for the same reason. These suites take
    // bookings, check people in and post charges, and none of it can be
    // deleted afterwards.
    //
    // globalSetup rather than setupFiles: it runs once, before anything, so the
    // refusal names the variable instead of arriving as fourteen failed
    // connections.
    globalSetup: ["./tests/integration/local-database.ts"],
    fileParallelism: false,
    // These tests talk to a real database, and CI's runs on a shared machine:
    // in the first CI run of this suite, two Reservations-list tests took 2.7s
    // per list query (50 to 190ms on a developer machine) and a test that
    // lists twice crossed vitest's 5s default. A timeout is a ceiling on a
    // hang, not a budget — a test that hangs still fails, a few seconds later.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
