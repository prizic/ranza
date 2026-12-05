import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BASELINE,
  blankCommentsAndStrings,
  checkFiles,
  findViolations,
  listMigrations,
} from "../../scripts/migration-expand-only-check.mjs";

const SCRIPT = path.join(
  process.cwd(),
  "scripts/migration-expand-only-check.mjs",
);

const rules = (sql: string) => findViolations(sql).map((v) => v.rule);

describe("expand-only migration check: what it refuses", () => {
  it.each([
    ["DROP TABLE", "drop table guests;", "drop-table"],
    ["DROP TABLE IF EXISTS", "drop table if exists guests;", "drop-table"],
    ["DROP COLUMN", "alter table guests drop column nickname;", "drop-column"],
    [
      "DROP COLUMN IF EXISTS",
      "alter table guests drop column if exists nickname;",
      "drop-column",
    ],
    [
      "a DROP with the COLUMN keyword left out",
      "alter table guests drop nickname;",
      "drop-column",
    ],
    [
      "RENAME COLUMN",
      "alter table guests rename column name to full_name;",
      "rename-column",
    ],
    [
      "a column rename with the COLUMN keyword left out",
      "alter table guests rename name to full_name;",
      "rename-column",
    ],
    ["RENAME TO", "alter table guests rename to people;", "rename-to"],
    [
      "ALTER COLUMN TYPE",
      "alter table guests alter column name type varchar(10);",
      "alter-column-type",
    ],
    [
      "ALTER COLUMN SET DATA TYPE",
      'alter table guests alter column "name" set data type text;',
      "alter-column-type",
    ],
  ])("fails RED on %s", (_label, sql, rule) => {
    expect(rules(sql)).toEqual([rule]);
  });

  it("reports the line of the operation, not of the statement", () => {
    const sql = [
      "-- add a note column",
      "alter table guests add column note text;",
      "",
      "alter table guests",
      "  add column other text,",
      "  drop column nickname;",
    ].join("\n");
    expect(findViolations(sql)).toEqual([
      expect.objectContaining({ line: 6, rule: "drop-column" }),
    ]);
  });

  it("reads a statement split over several lines as one", () => {
    expect(
      rules("alter table guests\n  alter column name\n  type text;"),
    ).toEqual(["alter-column-type"]);
    expect(rules("DROP\n  TABLE guests;")).toEqual(["drop-table"]);
  });

  it("finds a destructive statement inside a DO block", () => {
    const sql = "do $$ begin drop table guests; end $$;";
    expect(rules(sql)).toEqual(["drop-table"]);
  });

  it("reports every operation in one ALTER TABLE", () => {
    const sql = "alter table t drop column a, drop column b;";
    expect(rules(sql)).toEqual(["drop-column", "drop-column"]);
  });
});

describe("expand-only migration check: what it lets through", () => {
  it.each([
    "create table tags (id uuid primary key, name text not null);",
    "alter table guests add column nickname text;",
    "alter table guests add column nickname text not null default '';",
    "create index guests_name_idx on guests (name);",
    "create or replace function app.f() returns int language sql as $$ select 1 $$;",
    "alter table guests alter column name set default 'x';",
    "alter table guests alter column name drop not null;",
    "alter table guests drop constraint guests_name_check;",
    "alter table guests alter column id drop identity;",
    "drop trigger if exists guests_audit on guests;",
    "drop policy if exists guests_read on guests;",
    "drop index if exists guests_name_idx;",
    "drop function if exists app.f();",
    "alter table guests rename constraint a to b;",
    "grant select on guests to ranza_app;",
    "insert into guests (name) values ('drop table guests');",
    "comment on table guests is 'rename to something; drop column x';",
  ])("passes GREEN: %s", (sql) => {
    expect(findViolations(sql)).toEqual([]);
  });

  it("ignores operations that are only in comments", () => {
    const sql = [
      "-- drop table guests;",
      "/* alter table guests",
      "     drop column nickname; */",
      "select 1; -- rename to nothing",
      "/* outer /* nested drop table x */ still a comment drop table y */",
    ].join("\n");
    expect(findViolations(sql)).toEqual([]);
  });

  it("does not take -- or /* inside a string for a comment", () => {
    const sql = "insert into t values ('--'); drop table t;";
    expect(rules(sql)).toEqual(["drop-table"]);
  });

  it("keeps line numbers when it blanks comments and strings", () => {
    const sql = "/* a\nb */\nselect 'x\ny';\ndrop table z;";
    const blanked = blankCommentsAndStrings(sql);
    expect(blanked.length).toBe(sql.length);
    expect(blanked.split("\n").length).toBe(sql.split("\n").length);
    expect(findViolations(sql)).toEqual([
      expect.objectContaining({ line: 5, rule: "drop-table" }),
    ]);
  });
});

describe("expand-only migration check: the override", () => {
  it("lets a contract migration through when the line above says why", () => {
    const sql = [
      "-- expand-only-override: v1 reader removed in release 2026.12",
      "alter table guests drop column nickname;",
    ].join("\n");
    expect(findViolations(sql)).toEqual([]);
  });

  it("accepts the override above the statement for an operation lower down", () => {
    const sql = [
      "-- expand-only-override: both columns unread since release 2026.12",
      "alter table guests",
      "  drop column a,",
      "  drop column b;",
    ].join("\n");
    expect(findViolations(sql)).toEqual([]);
  });

  it("is read from the raw file, before comments are stripped", () => {
    const sql = "-- expand-only-override: gone\ndrop table legacy;";
    expect(blankCommentsAndStrings(sql)).not.toContain("expand-only");
    expect(findViolations(sql)).toEqual([]);
  });

  it("does not reach past the line directly above", () => {
    const sql = [
      "-- expand-only-override: this one only",
      "alter table guests drop column a;",
      "alter table guests drop column b;",
    ].join("\n");
    expect(findViolations(sql)).toEqual([
      expect.objectContaining({ line: 3, rule: "drop-column" }),
    ]);
  });

  it("is not satisfied by a blank line between comment and statement", () => {
    const sql = "-- expand-only-override: gone\n\ndrop table legacy;";
    expect(rules(sql)).toEqual(["drop-table"]);
  });

  it("refuses an override with no reason", () => {
    const sql = "-- expand-only-override:\ndrop table legacy;";
    const [violation] = findViolations(sql);
    expect(violation.message).toContain("needs a reason");
  });

  it("covers only the rule's own statement, not a safe-looking neighbour", () => {
    const sql = [
      "-- expand-only-override: gone",
      "alter table a drop column x;",
      "alter table b rename to c;",
    ].join("\n");
    expect(rules(sql)).toEqual(["rename-to"]);
  });
});

describe("expand-only migration check: which files it reads", () => {
  let dir: string;
  const migration = (name: string, sql: string) => {
    mkdirSync(path.join(dir, name), { recursive: true });
    writeFileSync(path.join(dir, name, "migration.sql"), sql);
    return path.join(dir, name, "migration.sql");
  };

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "expand-only-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("checks only migrations strictly after the baseline", () => {
    const at = migration(`${BASELINE}_at_baseline`, "drop table a;");
    const before = migration("20260101000000_old", "drop table b;");
    const after = migration("20990101000000_new", "drop table c;");
    migration("not-a-migration-folder", "drop table d;");
    writeFileSync(path.join(dir, "migration_lock.toml"), "provider");

    const listed = listMigrations(dir);
    expect(listed.files).toEqual([after]);
    expect(listed.historical).toBe(2);

    const report = checkFiles([at, before, after]);
    expect(report.checked).toBe(1);
    expect(report.skipped).toBe(2);
    expect(report.violations.map((v: { file: string }) => v.file)).toEqual([
      after,
    ]);
  });

  it("checks a file whose folder has no timestamp, rather than guess", () => {
    const stray = path.join(dir, "stray.sql");
    writeFileSync(stray, "drop table e;");
    expect(checkFiles([stray]).violations).toHaveLength(1);
  });

  describe("as a command", () => {
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [SCRIPT, ...args], {
        encoding: "utf8",
        cwd: dir,
      });

    it("exits non-zero with file:line for a violation", () => {
      const file = migration(
        "20990202000000_drops_a_column",
        "select 1;\nalter table guests drop column nickname;\n",
      );
      const result = run("--files", file);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        "20990202000000_drops_a_column/migration.sql:2: DROP COLUMN",
      );
      expect(result.stderr).toContain("expand-only-override:");
    });

    it("exits zero for safe DDL", () => {
      const file = migration(
        "20990303000000_adds_a_column",
        "alter table guests add column nickname text;\n",
      );
      const result = run("--files", file);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("PASS 1 migration(s)");
    });

    it("exits zero for a deliberate contract migration", () => {
      const file = migration(
        "20990404000000_contracts",
        "-- expand-only-override: reader removed in release 2026.12\ndrop table legacy;\n",
      );
      expect(run("--files", file).status).toBe(0);
    });

    it("honours --baseline, so the scan can be shown to see real files", () => {
      const file = migration("20260505000000_midway", "drop table midway;");
      expect(run("--files", file).status).toBe(0);
      expect(run("--files", file, "--baseline", "20260101000000").status).toBe(
        1,
      );
    });

    it("exits 2 for arguments it cannot read", () => {
      expect(run("--files").status).toBe(2);
      expect(run("--baseline", "tomorrow").status).toBe(2);
      expect(run("--files", path.join(dir, "missing.sql")).status).toBe(2);
      expect(run("--nonsense").status).toBe(2);
    });
  });

  it("passes on the repository as it stands", () => {
    const result = spawnSync(process.execPath, [SCRIPT], {
      encoding: "utf8",
      cwd: process.cwd(),
    });
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });
});
