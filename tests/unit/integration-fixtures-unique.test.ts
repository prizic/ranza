/**
 * Integration suites share one local PostgreSQL database and run in arbitrary
 * order. Two suites that hardcode the same fixture UUID (or pass the same hex
 * prefix to `billingFixtureIds`) overwrite or collide on each other's users,
 * Organizations and Properties — seen when `onboarding-checklist.test.ts` and
 * `check-out-reversal.test.ts` both chose prefix `"d9"`, plus five latent
 * collisions across other suites.
 *
 * This guard reads every `tests/integration/*.test.ts` file statically so a
 * duplicate fixture UUID fails `pnpm check` before it ever reaches a database.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const INTEGRATION_DIR = join(process.cwd(), "tests/integration");
/** Shared constant for shipped role scope, never a per-suite fixture row. */
const SHIPPED_ROLE_SCOPE = "00000000-0000-0000-0000-000000000000";

const UUID_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const BILLING_PREFIX_PATTERN =
  /billingFixtureIds\(\s*["']([0-9a-f]{2})["']\s*(?:,\s*(\d+))?\)/gi;

export function fixtureUuidsIn(source: string): Set<string> {
  const uuids = new Set<string>();
  for (const match of source.matchAll(UUID_PATTERN)) {
    const id = match[0].toLowerCase();
    if (id !== SHIPPED_ROLE_SCOPE) uuids.add(id);
  }
  for (const match of source.matchAll(BILLING_PREFIX_PATTERN)) {
    const prefix = match[1]!.toLowerCase();
    const units = match[2] ? Number(match[2]) : 6;
    for (let i = 1; i <= 3; i += 1) {
      uuids.add(
        `${prefix}000001-0000-4000-8000-${String(i).padStart(12, "0")}`,
      );
    }
    uuids.add(`${prefix}000002-0000-4000-8000-000000000001`);
    uuids.add(`${prefix}000002-0000-4000-8000-000000000002`);
    uuids.add(`${prefix}000003-0000-4000-8000-000000000001`);
    for (let i = 0; i < units; i += 1) {
      uuids.add(
        `${prefix}000004-0000-4000-8000-${String(10 + i).padStart(12, "0")}`,
      );
    }
  }
  return uuids;
}

export function findUuidCollisions(
  files: ReadonlyArray<{ name: string; source: string }>,
): string[] {
  const owners = new Map<string, string[]>();
  for (const file of files) {
    for (const uuid of fixtureUuidsIn(file.source)) {
      const list = owners.get(uuid) ?? [];
      list.push(file.name);
      owners.set(uuid, list);
    }
  }
  const collisions: string[] = [];
  for (const [uuid, names] of owners) {
    if (names.length > 1) {
      collisions.push(`${uuid}: ${names.join(", ")}`);
    }
  }
  return collisions.sort();
}

describe("integration test fixture UUID isolation", () => {
  const suiteFiles = readdirSync(INTEGRATION_DIR)
    .filter((name) => name.endsWith(".test.ts"))
    .sort()
    .map((name) => ({
      name,
      source: readFileSync(join(INTEGRATION_DIR, name), "utf8"),
    }));

  it("scans the integration suites and finds real fixture UUIDs", () => {
    expect(suiteFiles.length).toBeGreaterThan(50);
    const total = suiteFiles.reduce(
      (sum, file) => sum + fixtureUuidsIn(file.source).size,
      0,
    );
    expect(total).toBeGreaterThan(100);
  });

  it("gives every integration suite disjoint fixture UUIDs", () => {
    expect(findUuidCollisions(suiteFiles)).toEqual([]);
  });

  it("catches both literal UUID collisions and billingFixtureIds prefix collisions", () => {
    const literal = findUuidCollisions([
      {
        name: "a.test.ts",
        source: 'const ORG = "d9000002-0000-4000-8000-000000000001";',
      },
      { name: "b.test.ts", source: 'const f = billingFixtureIds("d9", 6);' },
    ]);
    expect(literal).toEqual([
      "d9000002-0000-4000-8000-000000000001: a.test.ts, b.test.ts",
    ]);
  });
});
