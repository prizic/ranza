// Fails the build when a migration would break a rolling deploy.
//
// A rolling deploy runs two versions of the application against one database:
// the new migration is applied first, then replicas are replaced one at a time,
// and a rollback runs the old version against the new schema again. So every
// migration has to be EXPAND-ONLY: it may add, never remove or rename what the
// running version still reads. This script reads the SQL and refuses the
// statements that cannot be that:
//
//   DROP TABLE, DROP COLUMN, RENAME COLUMN, RENAME TO, ALTER COLUMN ... TYPE
//
// A deliberate contract migration (the old version is gone everywhere and the
// column really is unused) is acknowledged with a comment on the line directly
// above the statement, or above the line that carries the operation:
//
//   -- expand-only-override: payroll_v1 was dropped from every release in 2026-11
//   alter table payroll_runs drop column legacy_total;
//
// Only migrations strictly after BASELINE are checked. Everything up to and
// including it was applied before rolling deploys existed, and an applied
// migration is never edited (AGENTS.md), so there is nothing to gain from
// flagging it. Until a migration lands past the baseline a full scan checks
// zero files and says so; `--baseline` lowers it to prove the scan sees real
// files.
//
//   node scripts/migration-expand-only-check.mjs
//   node scripts/migration-expand-only-check.mjs --files prisma/migrations/<m>/migration.sql ...
//   node scripts/migration-expand-only-check.mjs --baseline 20260101000000
//
// Not covered, deliberately: DROP SCHEMA/TYPE/VIEW, TRUNCATE, SET NOT NULL and
// ADD COLUMN ... NOT NULL without a default. They break old writers or readers
// too; extending this list is a decision for the person who owns the deploy
// procedure, not a side effect of this file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const BASELINE = "20260916025000";
export const OVERRIDE_MARKER = "expand-only-override:";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const IDENT = String.raw`(?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*)`;

const RULES = [
  {
    id: "drop-table",
    message: "DROP TABLE removes a table the running version still reads",
    pattern: /\bDROP\s+TABLE\b/gi,
  },
  {
    id: "drop-column",
    message: "DROP COLUMN removes a column the running version still reads",
    pattern: /\bDROP\s+COLUMN\b/gi,
  },
  {
    id: "rename-column",
    message: "RENAME COLUMN breaks the running version's queries",
    pattern: /\bRENAME\s+COLUMN\b/gi,
  },
  {
    id: "rename-to",
    message: "RENAME TO breaks the running version's references",
    pattern: /\bRENAME\s+TO\b/gi,
  },
  {
    id: "alter-column-type",
    message:
      "ALTER COLUMN ... TYPE rewrites a column the running version still reads",
    pattern: new RegExp(
      String.raw`\bALTER\s+COLUMN\s+${IDENT}\s+(?:SET\s+DATA\s+)?TYPE\b`,
      "gi",
    ),
  },
];

// `ALTER TABLE t DROP c` and `ALTER TABLE t RENAME c TO d` are legal with the
// COLUMN keyword left out, so they only show up when the verb is read in the
// context of its statement.
const BARE_DROP_COLUMN =
  /\bDROP\s+(?!COLUMN\b|CONSTRAINT\b|DEFAULT\b|NOT\b|IDENTITY\b|EXPRESSION\b)/gi;
const BARE_RENAME_COLUMN = new RegExp(
  String.raw`\bRENAME\s+(?!COLUMN\b|CONSTRAINT\b|TO\b)${IDENT}\s+TO\b`,
  "gi",
);

/**
 * Replaces comments and string literals with spaces, keeping every newline and
 * every other character position, so a match in the result points at the same
 * line and column in the original file. `--` and `/* *\/` inside a string are
 * not comments and a keyword inside a string is not a statement. Dollar-quoted
 * bodies are kept: a `DO $$ ... drop table ... $$` block runs.
 */
export function blankCommentsAndStrings(sql) {
  let out = "";
  let i = 0;
  const blank = (text) => text.replace(/[^\n]/g, " ");
  while (i < sql.length) {
    const two = sql.slice(i, i + 2);
    if (two === "--") {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      out += blank(sql.slice(i, stop));
      i = stop;
    } else if (two === "/*") {
      let depth = 1;
      let j = i + 2;
      while (j < sql.length && depth > 0) {
        if (sql.startsWith("/*", j)) {
          depth += 1;
          j += 2;
        } else if (sql.startsWith("*/", j)) {
          depth -= 1;
          j += 2;
        } else {
          j += 1;
        }
      }
      out += blank(sql.slice(i, j));
      i = j;
    } else if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j += 1;
      }
      const stop = Math.min(j + 1, sql.length);
      out += blank(sql.slice(i, stop));
      i = stop;
    } else {
      out += sql[i];
      i += 1;
    }
  }
  return out;
}

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n") starts.push(i + 1);
  }
  return starts;
}

function lineOf(starts, index) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (starts[mid] <= index) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

// Statements, split on `;` outside dollar quotes, with the offset each starts
// at. A DO block keeps its inner semicolons because it is one statement.
function statements(clean) {
  const found = [];
  let start = 0;
  let tag = null;
  let i = 0;
  while (i < clean.length) {
    if (tag) {
      if (clean.startsWith(tag, i)) {
        i += tag.length;
        tag = null;
      } else {
        i += 1;
      }
      continue;
    }
    if (clean[i] === "$") {
      const open = /^\$[A-Za-z_]*\$/.exec(clean.slice(i, i + 64));
      if (open) {
        tag = open[0];
        i += tag.length;
        continue;
      }
    }
    if (clean[i] === ";") {
      found.push({ start, end: i + 1 });
      start = i + 1;
    }
    i += 1;
  }
  if (start < clean.length) found.push({ start, end: clean.length });
  return found;
}

function overrideOn(lines, lineNumber) {
  const above = lines[lineNumber - 2];
  if (above === undefined) return null;
  const match = /^\s*--\s*expand-only-override:(.*)$/i.exec(above);
  if (!match) return null;
  return match[1].trim();
}

/**
 * Every expand-only violation in one migration's SQL.
 * Returns [{ line, rule, message }], line being 1-based.
 */
export function findViolations(sql) {
  const lines = sql.split("\n");
  const clean = blankCommentsAndStrings(sql);
  const starts = lineStarts(clean);
  const hits = [];

  for (const rule of RULES) {
    for (const match of clean.matchAll(rule.pattern)) {
      hits.push({ index: match.index, rule: rule.id, message: rule.message });
    }
  }
  for (const statement of statements(clean)) {
    const text = clean.slice(statement.start, statement.end);
    if (!/^\s*ALTER\s+TABLE\b/i.test(text)) continue;
    for (const match of text.matchAll(BARE_DROP_COLUMN)) {
      hits.push({
        index: statement.start + match.index,
        rule: "drop-column",
        message: RULES[1].message,
      });
    }
    for (const match of text.matchAll(BARE_RENAME_COLUMN)) {
      hits.push({
        index: statement.start + match.index,
        rule: "rename-column",
        message: RULES[2].message,
      });
    }
  }

  const spans = statements(clean);
  const violations = [];
  const seen = new Set();
  for (const hit of hits.sort((a, b) => a.index - b.index)) {
    const key = `${hit.index}:${hit.rule}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const line = lineOf(starts, hit.index);
    const statement = spans.find(
      (span) => span.start <= hit.index && hit.index < span.end,
    );
    const statementFirstIndex = statement
      ? statement.start + clean.slice(statement.start).search(/\S/)
      : hit.index;
    const statementLine = lineOf(starts, statementFirstIndex);

    const reason =
      overrideOn(lines, line) ?? overrideOn(lines, statementLine) ?? null;
    if (reason === null) {
      violations.push({ line, rule: hit.rule, message: hit.message });
    } else if (reason === "") {
      violations.push({
        line,
        rule: hit.rule,
        message: `${OVERRIDE_MARKER} needs a reason after the colon`,
      });
    }
  }
  return violations;
}

function timestampOf(file) {
  const folder = path.basename(path.dirname(file));
  const match = /^(\d{14})_/.exec(folder);
  return match ? match[1] : null;
}

/** Migration SQL files strictly after the baseline, plus how many were older. */
export function listMigrations(migrationsDir, baseline = BASELINE) {
  const files = [];
  let historical = 0;
  for (const entry of readdirSync(migrationsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const timestamp = /^(\d{14})_/.exec(entry.name)?.[1];
    if (!timestamp) continue;
    const file = path.join(migrationsDir, entry.name, "migration.sql");
    if (!existsSync(file)) continue;
    if (timestamp > baseline) files.push(file);
    else historical += 1;
  }
  return { files: files.sort(), historical };
}

/**
 * Checks files and reports. `baseline` filters explicit files too: a file whose
 * folder carries no timestamp cannot be placed, so it is checked (fail closed).
 */
export function checkFiles(files, baseline = BASELINE) {
  const report = { checked: 0, skipped: 0, violations: [] };
  for (const file of files) {
    const timestamp = timestampOf(file);
    if (timestamp !== null && timestamp <= baseline) {
      report.skipped += 1;
      continue;
    }
    report.checked += 1;
    const sql = readFileSync(file, "utf8");
    for (const violation of findViolations(sql)) {
      report.violations.push({ file, ...violation });
    }
  }
  return report;
}

function parseArguments(argv) {
  const options = { files: null, baseline: BASELINE };
  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i];
    if (argument === "--files") {
      options.files = [];
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) {
        options.files.push(argv[++i]);
      }
      if (options.files.length === 0) {
        throw new Error("--files needs at least one path");
      }
    } else if (argument === "--baseline") {
      const value = argv[++i];
      if (!/^\d{14}$/.test(value ?? "")) {
        throw new Error("--baseline needs a 14-digit migration timestamp");
      }
      options.baseline = value;
    } else {
      throw new Error(`unknown argument ${argument}`);
    }
  }
  return options;
}

function main(argv) {
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    console.error(`${error.message}
usage: migration-expand-only-check.mjs [--files <migration.sql>...] [--baseline <14 digits>]`);
    return 2;
  }

  let files;
  let historical = 0;
  if (options.files) {
    files = options.files.map((file) => path.resolve(file));
    const missing = files.filter((file) => !existsSync(file));
    if (missing.length > 0) {
      console.error(`no such file: ${missing.join(", ")}`);
      return 2;
    }
  } else {
    const migrationsDir = path.join(root, "prisma/migrations");
    if (!existsSync(migrationsDir)) {
      console.error(`${migrationsDir} does not exist`);
      return 2;
    }
    ({ files, historical } = listMigrations(migrationsDir, options.baseline));
  }

  const report = checkFiles(files, options.baseline);
  for (const violation of report.violations) {
    const relative = path.relative(process.cwd(), violation.file);
    console.error(`${relative}:${violation.line}: ${violation.message}`);
  }
  if (report.violations.length > 0) {
    console.error(`
FAIL ${report.violations.length} expand-only violation(s).
A rolling deploy runs the old version against the new schema, so a migration
may add but not remove or rename. If the old version is gone everywhere, say so
on the line above the statement:
  -- ${OVERRIDE_MARKER} <why this is safe>`);
    return 1;
  }
  const older = options.files ? report.skipped : historical;
  console.log(
    `PASS ${report.checked} migration(s) after baseline ${options.baseline} are expand-only (${older} at or before it not checked)`,
  );
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exit(main(process.argv.slice(2)));
}
