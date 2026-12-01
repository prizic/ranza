/**
 * Every action a Ranza module records has a name on the audit log screen.
 *
 * The screen's vocabulary is a list in the host (`KNOWN_ACTIONS`) and the
 * modules write their actions as string literals; nothing but a test ties the
 * two together, and the first version of the list shipped seven short. So this
 * reads the writers. A module records an action in one of two shapes —
 * `action: "noun.verb"` in a `recordWithin` entry, or the literal alone on its
 * own line as an argument to a helper that takes the action by position — and
 * both are read here. A third shape would not be seen; the comment in
 * `actions.ts` says so, which is the honest limit of a text scan.
 *
 * Deliberately not every dotted literal: an outbox `eventType` and a
 * permission key are dotted too and are not actions.
 *
 * The facts a record carries are read the same way: every key of a
 * `context: { ... }` literal is either given a name on the record screen,
 * hidden on purpose, or shown by the action's own layout. A key that is none
 * of them would print as itself, `toEndsOn` where a reader needs "Departure
 * after" (AUDIT-01), and it was the first thing an owner saw of a stay's
 * history. A context built elsewhere and handed over by name is a shape this
 * scan does not see.
 *
 * Every source file of a module is read, not only `module.ts`: a write
 * contract a caller runs inside its own transaction (`write.ts`) records its
 * own action, and a scan of one file would call that action's label an
 * orphan. `contracts.ts` and `index.ts` are left out because they write
 * nothing and are where a dotted constant would sit.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { KNOWN_ACTIONS } from "../../apps/operator-workspace/src/features/audit-log/actions";
import {
  CONTEXT_KEYS,
  HIDDEN_CONTEXT_KEYS,
  isAccountedFor,
  STRUCTURED_CONTEXT_KEYS,
} from "../../apps/operator-workspace/src/features/audit-log/context-keys";

const ranza = path.resolve(__dirname, "../../packages/ranza");

const RECORDED = /^\s*action: "([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)",?\s*$/;
const POSITIONAL = /^\s*"([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)",\s*$/;

function actionsWrittenBy(file: string): string[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line) => {
      const match = RECORDED.exec(line) ?? POSITIONAL.exec(line);
      return match ? [match[1]!] : [];
    });
}

const NOT_WRITERS = new Set(["contracts.ts", "index.ts"]);

function sourcesIn(directory: string): string[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith(".ts") && !NOT_WRITERS.has(file))
    .map((file) => path.join(directory, file));
}

function sourcesOf(module: string): string[] {
  return sourcesIn(path.join(ranza, module, "src"));
}

/**
 * The platform modules that record actions of their own. Tasks writes its own
 * audit records inside the caller's transaction, as a Ranza module does, so its
 * actions are on this screen like any other (ADR 0074).
 */
const platformWriters = [
  path.resolve(__dirname, "../../packages/platform/tasks/src"),
];

const allWriterSources = [
  ...readdirSync(ranza, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => sourcesOf(entry.name)),
  ...platformWriters.flatMap(sourcesIn),
];

/**
 * A security-definer function that writes its own audit record, in the
 * statement that makes the change, calls `app.record_webhook_audit(` with the
 * action as its third argument (ADR 0045). That is a fourth shape, and a
 * migration is where it is read.
 */
const SQL_AUDIT_CALL =
  /record_webhook_audit\(\s*[^,]+,\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;

/**
 * A security-definer function that inserts its own `audit.records` row names
 * the action as the third value (ADR 0071): organization, actor, action.
 */
const SQL_AUDIT_INSERT =
  /insert into audit\.records\s*\([^)]*\)\s*values\s*\(\s*[^,]+,\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;

/** The same insert, with the action chosen by `case when … then 'a' else 'b' end`. */
const SQL_AUDIT_CASE =
  /insert into audit\.records\s*\([^)]*\)\s*values\s*\(\s*[^,]+,\s*[^,]+,\s*case when [^']+then\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'\s*else\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'\s*end/g;

/**
 * The inventory module's commands are security-definer functions in
 * `packages/platform`'s own schema and record through `inventory.record_audit(`,
 * with the action as its third argument and the facts as one
 * `jsonb_build_object(` literal (ADR 0075).
 */
const SQL_INVENTORY_AUDIT_CALL =
  /inventory\.record_audit\(\s*[^,]+,\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'[^;]*?jsonb_build_object\(([^;]*?)\)\);/g;

/**
 * CRM's definers record through one helper, `app.crm_record(organization,
 * action, subject_type, ...)`, so the action is its second argument (ADR 0080).
 */
const SQL_CRM_RECORD =
  /app\.crm_record\(\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;

/**
<<<<<<< HEAD
 * The procurement module's commands are the same shape in their own schema:
 * each is one `procurement.record_audit(` call, whose action is the third
 * argument (or the two a `case when` chooses between) and whose facts are an
 * optional `jsonb_build_object(` literal (ADR 0076).
 */
const SQL_PROCUREMENT_AUDIT_CALL = /procurement\.record_audit\(([^;]*?)\);/g;
const SQL_QUOTED_ACTION = /'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;
const SQL_FACTS = /jsonb_build_object\(([^;]*)\)$/;

/**
 * Online payments and Distribution record through `app.payments_record(` and
 * `app.distribution_record(`, with the action as the second argument (ADR 0084).
 */
const SQL_PAYMENTS_DISTRIBUTION_RECORD =
  /app\.(?:payments|distribution)_record\(\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;

/** Their actions when computed: `case when ... then 'a' else 'b' end`, in any argument, or `then null else 'b'`. */
const SQL_PAYMENTS_DISTRIBUTION_CASE =
  /case when [^']+then\s*'((?:payments|distribution)\.[a-z][a-z0-9_]*)'\s*else\s*'((?:payments|distribution)\.[a-z][a-z0-9_]*)'\s*end/g;
const SQL_DISTRIBUTION_CASE_NULL_THEN =
  /then null else\s*'((?:payments|distribution)\.[a-z][a-z0-9_]*)'\s*end/g;

/**
 * Food and beverage's commands are security-definer functions that record
 * through `fnb.record_audit(`, with the action as its third argument (ADR
 * 0077).
 */
const SQL_FNB_AUDIT_CALL =
  /fnb\.record_audit\(\s*[^,]+,\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;
=======
 * Loyalty, resources and the API keys record through `app.audit_and_publish(
 * organization, action, subject_type, subject_id, context, ...)` (ADR 0085):
 * the action is its second argument. The facts are the `jsonb_build_object(`
 * that follows the subject id; a second one, further on, is the outbox payload
 * and is not what the log shows.
 */
const SQL_AUDIT_AND_PUBLISH =
  /app\.audit_and_publish\(\s*[^,]+,\s*'([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)'/g;
const SQL_AUDIT_AND_PUBLISH_FACTS =
  /app\.audit_and_publish\(\s*[^,]+,\s*'[a-z0-9_.]+'\s*,\s*'[a-z_]+'\s*,\s*[^,]+,\s*pg_catalog\.jsonb_build_object\(([^;]*?)\)\s*(?:,|\))/g;
>>>>>>> 6a252f1e (feat(workspace,portal): loyalty, resources and API keys screens with audit entries and TR/EN/AR; the offer categories and resource kinds are the database's, with tests that read the constraints; Add-ons page renders; Playwright spec for the lane)

function migrationSources(): string[] {
  const migrations = path.resolve(__dirname, "../../prisma/migrations");
  return readdirSync(migrations, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) =>
      readFileSync(path.join(migrations, entry.name, "migration.sql"), "utf8"),
    );
}

function actionsWrittenBySql(): string[] {
  return migrationSources().flatMap((sql) => [
    ...[...sql.matchAll(SQL_AUDIT_CALL)].map((match) => match[1]!),
    ...[...sql.matchAll(SQL_AUDIT_INSERT)].map((match) => match[1]!),
    ...[...sql.matchAll(SQL_CRM_RECORD)].map((match) => match[1]!),
<<<<<<< HEAD
    ...[...sql.matchAll(SQL_PAYMENTS_DISTRIBUTION_RECORD)].map(
      (match) => match[1]!,
    ),
    ...[...sql.matchAll(SQL_PAYMENTS_DISTRIBUTION_CASE)].flatMap((match) => [
      match[1]!,
      match[2]!,
    ]),
    ...[...sql.matchAll(SQL_DISTRIBUTION_CASE_NULL_THEN)].map(
      (match) => match[1]!,
    ),
=======
    ...[...sql.matchAll(SQL_AUDIT_AND_PUBLISH)].map((match) => match[1]!),
>>>>>>> 6a252f1e (feat(workspace,portal): loyalty, resources and API keys screens with audit entries and TR/EN/AR; the offer categories and resource kinds are the database's, with tests that read the constraints; Add-ons page renders; Playwright spec for the lane)
    ...[...sql.matchAll(SQL_AUDIT_CASE)].flatMap((match) => [
      match[1]!,
      match[2]!,
    ]),
    ...[...sql.matchAll(SQL_INVENTORY_AUDIT_CALL)].map((match) => match[1]!),
    ...[...sql.matchAll(SQL_PROCUREMENT_AUDIT_CALL)].flatMap((call) =>
      [...call[1]!.matchAll(SQL_QUOTED_ACTION)].map((match) => match[1]!),
    ),
    ...[...sql.matchAll(SQL_FNB_AUDIT_CALL)].map((match) => match[1]!),
  ]);
}

/** The facts of a food and beverage record: the `jsonb_build_object(` of its `fnb.record_audit(` call. */
const SQL_FNB_AUDIT_FACTS =
  /fnb\.record_audit\([^;]*?'fnb\.[a-z_]+'[^;]*?jsonb_build_object\(([^;]*?)\)\);/g;

/** The keys of each `jsonb_build_object('key', value, ...)` an inventory, procurement or F&B command records. */
function sqlContextKeys(): string[] {
<<<<<<< HEAD
  const keysOf = (facts: string) =>
    [...facts.matchAll(/(?:^|,)\s*'(\w+)'\s*,/g)].map((key) => key[1]!);
=======
  const keysOf = (body: string) =>
    [...body.matchAll(/(?:^|,)\s*'(\w+)'\s*,/g)].map((key) => key[1]!);
>>>>>>> 6a252f1e (feat(workspace,portal): loyalty, resources and API keys screens with audit entries and TR/EN/AR; the offer categories and resource kinds are the database's, with tests that read the constraints; Add-ons page renders; Playwright spec for the lane)
  return migrationSources().flatMap((sql) => [
    ...[...sql.matchAll(SQL_INVENTORY_AUDIT_CALL)].flatMap((match) =>
      keysOf(match[2]!),
    ),
<<<<<<< HEAD
    ...[...sql.matchAll(SQL_PROCUREMENT_AUDIT_CALL)].flatMap((call) => {
      const facts = SQL_FACTS.exec(call[1]!.trimEnd());
      return facts ? keysOf(facts[1]!) : [];
    }),
    ...[...sql.matchAll(SQL_FNB_AUDIT_FACTS)].flatMap((match) =>
=======
    ...[...sql.matchAll(SQL_AUDIT_AND_PUBLISH_FACTS)].flatMap((match) =>
>>>>>>> 6a252f1e (feat(workspace,portal): loyalty, resources and API keys screens with audit entries and TR/EN/AR; the offer categories and resource kinds are the database's, with tests that read the constraints; Add-ons page renders; Playwright spec for the lane)
      keysOf(match[1]!),
    ),
  ]);
}

/**
 * `app.record_payslip_payout` names its action `'payroll_payout.' || status`
 * (ADR 0079), a fifth shape no text scan can read. The three it can write are
 * listed here so that their labels are not called orphans.
 */
const COMPUTED_SQL_ACTIONS = [
  "payroll_payout.pending",
  "payroll_payout.paid",
  "payroll_payout.failed",
];

const written = new Set([
  ...COMPUTED_SQL_ACTIONS,
  ...allWriterSources.flatMap(actionsWrittenBy),
  ...actionsWrittenBySql(),
]);

describe("the modules and the screen agree on what is written", () => {
  it("finds the writers at all", () => {
    // A scan that matched nothing would pass the next test for free.
    expect(written.size).toBeGreaterThanOrEqual(9);
  });

  it("every recorded action has a label", () => {
    const unlabelled = [...written].filter(
      (action) => !(KNOWN_ACTIONS as readonly string[]).includes(action),
    );
    expect(unlabelled).toEqual([]);
  });

  it("every label is for an action somebody writes", () => {
    const orphaned = KNOWN_ACTIONS.filter((action) => !written.has(action));
    expect(orphaned).toEqual([]);
  });
});

/**
 * The keys of every `context: { ... }` literal: those at the top of the object
 * (`key: value` and the shorthand `key,`), and those inside a conditional
 * spread (`...(x ? { key: value } : {})`), which is how an optional fact is
 * written. A nested object's own keys are the shape of one fact and not
 * facts of the record.
 */
function contextKeysWrittenBy(file: string): string[] {
  // A comment between two facts has commas of its own, which would split the
  // fact after it into a sentence and hide its key: `nightsCharged` was
  // unlabelled on the record screen for that reason.
  const text = readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "");
  const keys: string[] = [];
  for (const start of text.matchAll(/context: \{/g)) {
    const open = start.index + start[0].length - 1;
    let depth = 0;
    let close = open;
    for (; close < text.length; close += 1) {
      if (text[close] === "{") depth += 1;
      else if (text[close] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = text.slice(open + 1, close);
    const entries: string[] = [];
    let entry = "";
    let nesting = 0;
    for (const character of body) {
      if ("{([".includes(character)) nesting += 1;
      if ("})]".includes(character)) nesting -= 1;
      if (character === "," && nesting === 0) {
        entries.push(entry);
        entry = "";
      } else {
        entry += character;
      }
    }
    entries.push(entry);
    for (const raw of entries) {
      const part = raw.trim();
      const named = /^(\w+)\s*(:|$)/.exec(part);
      if (named) keys.push(named[1]!);
      else if (part.startsWith("...")) {
        for (const spread of part.matchAll(/[{,]\s*(\w+)\s*:/g)) {
          keys.push(spread[1]!);
        }
      }
    }
  }
  return keys;
}

const contextKeys = new Set([
  ...allWriterSources.flatMap(contextKeysWrittenBy),
  ...sqlContextKeys(),
]);

describe("the modules and the screen agree on what a record says", () => {
  it("finds the contexts at all", () => {
    expect(contextKeys.size).toBeGreaterThanOrEqual(40);
    expect(contextKeys.has("toEndsOn")).toBe(true);
  });

  it("every fact a writer records is named, hidden or shown by the action's own layout", () => {
    expect([...contextKeys].filter((key) => !isAccountedFor(key))).toEqual([]);
  });

  it("no key is both named and hidden, and none is named for nothing", () => {
    expect(
      CONTEXT_KEYS.filter(
        (key) =>
          HIDDEN_CONTEXT_KEYS.has(key) || STRUCTURED_CONTEXT_KEYS.has(key),
      ),
    ).toEqual([]);
    // `role`, `from`, `to` and the like are named and written; a name nobody
    // writes is a label for a fact that no longer exists. Keys written through
    // a context built elsewhere are named by hand, so the exceptions are listed.
    // `method` and `payslipsAlreadyPaid` are written by the payout and reversal
    // functions in SQL, which this scan does not read for context, and so are
    // the Turkey pack's.
    const writtenElsewhere = new Set([
      "added",
      "removed",
      "properties",
      "method",
      "payslipsAlreadyPaid",
      // Written by the database commands in 20260916022600, not by a module.
      "moduleKey",
      "capabilityKey",
      "configKey",
      "scopeType",
      "scopeKey",
      // The Turkey pack's functions write their facts in SQL (ADR 0083).
      "facilityType",
      "endpointMode",
      "enabled",
      "eventKind",
      "documentType",
      "documentKind",
      "documentNumber",
      "fiscalYear",
      "seriesPrefix",
      "wasStatus",
      "recordCategory",
      "retentionDays",
      "wasRetentionDays",
      "requestType",
      "dueOn",
      "anonymized",
    ]);
    expect(
      CONTEXT_KEYS.filter(
        (key) => !contextKeys.has(key) && !writtenElsewhere.has(key),
      ),
    ).toEqual([]);
  });
});
