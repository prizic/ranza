/**
 * Every test the white-label, configuration and command-palette edge-case table
 * names is a real test, and nothing in it is approved but by the owner.
 *
 * `test_name` in docs/features/whitelabel-and-command-palette/edge-cases.csv is
 * a list of `<file>: <title>` entries. Nothing but this reads the two against
 * each other: a renamed assertion would leave a row pointing at nothing, and a
 * row that names a test is the most believable kind of untested.
 *
 * A title is found only as a whole quoted string on its own, the way a pgTAP
 * description or the first argument of `it` or `test` is written, so a title
 * that survives only in a comment does not count.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a .mjs script with no type declarations: shared tooling.
import { parseCsv } from "../../scripts/csv.mjs";

const root = path.resolve(__dirname, "../..");
const LOCATIONS = [
  "tests/database",
  "tests/integration",
  "tests/unit",
  "tests/browser",
];

const [header, ...rows] = parseCsv(
  readFileSync(
    path.join(
      root,
      "docs/features/whitelabel-and-command-palette/edge-cases.csv",
    ),
    "utf8",
  ),
) as string[][];
const COLUMN = Object.fromEntries(header!.map((name, index) => [name, index]));

function entriesOf(cell: string): { file: string; title: string }[] {
  return cell
    .split(/; (?=[\w.-]+\.(?:sql|ts|tsx): )/)
    .filter((entry) => entry.trim() !== "")
    .map((entry) => {
      const split = entry.indexOf(": ");
      return { file: entry.slice(0, split), title: entry.slice(split + 2) };
    });
}

function locate(file: string): string | undefined {
  return LOCATIONS.map((directory) => path.join(root, directory, file)).find(
    (candidate) => existsSync(candidate),
  );
}

function declares(file: string, text: string, title: string): boolean {
  if (file.endsWith(".sql")) {
    const quoted = `'${title.replaceAll("'", "''")}'`;
    return text
      .split("\n")
      .some((line) => line.trim().replace(/\)?;?$/, "") === quoted);
  }
  const quoted = JSON.stringify(title);
  return new RegExp(
    `(?:^|[^\\w.])(?:it|test)\\(\\s*${quoted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
  ).test(text);
}

describe("the white-label edge-case table and its tests", () => {
  it("has rows to read", () => {
    expect(rows.length).toBeGreaterThanOrEqual(50);
  });

  it("every row names tests, except a deferral, and every one exists", () => {
    const missing: string[] = [];
    for (const row of rows) {
      const id = row[COLUMN.id!]!;
      const entries = entriesOf(row[COLUMN.test_name!]!);
      if (id.startsWith("WL-DEF-")) {
        expect(entries, `${id} is a deferral and names no test`).toEqual([]);
        continue;
      }
      if (entries.length === 0) missing.push(`${id} names no test`);
      for (const { file, title } of entries) {
        const located = locate(file);
        if (/^WL-S\d-\d+: /.test(title) && !title.startsWith(`${id}: `)) {
          missing.push(`${id}: "${title}" is filed under another row`);
        } else if (!located) {
          missing.push(`${id}: no file ${file}`);
        } else if (!declares(file, readFileSync(located, "utf8"), title)) {
          missing.push(`${id}: ${file} has no test called "${title}"`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("every row is approved or deferred (approved by Albaraa Zain on 2026-12-02)", () => {
    const statuses = new Set(rows.map((row) => row[COLUMN.status!]));
    expect([...statuses].sort()).toEqual(["approved", "deferred"]);
  });
});
