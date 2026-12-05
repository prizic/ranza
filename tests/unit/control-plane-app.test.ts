import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AUDIT_ACTION_KEYS } from "../../apps/control-plane/src/lib/audit-actions";
import { OPERATOR_ROLES, mayDo } from "../../packages/ranza/control-plane/src";
import { messages } from "../../apps/control-plane/src/messages";
import {
  first,
  pageOf,
  queryString,
} from "../../apps/control-plane/src/lib/search-params";

function keysOf(tree: unknown, prefix = ""): string[] {
  if (typeof tree !== "object" || tree === null) return [prefix];
  return Object.entries(tree).flatMap(([key, value]) =>
    keysOf(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe("the Control Plane's words", () => {
  it("are the same set in Turkish, English and Arabic", () => {
    const english = keysOf(messages.en).sort();
    expect(keysOf(messages.tr).sort()).toEqual(english);
    expect(keysOf(messages.ar).sort()).toEqual(english);
  });

  it("are non-empty in every language", () => {
    const empty = (["en", "tr", "ar"] as const).flatMap((locale) =>
      keysOf(messages[locale])
        .filter((key) => {
          const value = key
            .split(".")
            .reduce<unknown>(
              (node, part) => (node as Record<string, unknown>)[part],
              messages[locale],
            );
          return typeof value !== "string" || value.trim() === "";
        })
        .map((key) => `${locale}:${key}`),
    );
    expect(empty).toEqual([]);
  });

  it("have a label for every audit action the database can write", () => {
    // The actions are read out of the migrations that define the Control
    // Plane's functions, so a new action added there and not labelled here is
    // caught as a raw "noun.verb" in the trail rather than found by an operator.
    const migrations = path.resolve(__dirname, "../../prisma/migrations");
    const written = new Set<string>();
    for (const directory of readdirSync(migrations)) {
      if (!/^202609160(17\d{3})/.test(directory)) continue;
      const sql = readFileSync(
        path.join(migrations, directory, "migration.sql"),
        "utf8",
      );
      for (const match of sql.matchAll(
        /'((?:organization|subscription|user|outbox|operator)\.[a-z_]+)'/g,
      )) {
        written.add(match[1]!);
      }
    }
    expect(written.size).toBeGreaterThanOrEqual(6);
    const unlabelled = [...written].filter(
      (action) => !(action in AUDIT_ACTION_KEYS),
    );
    expect(unlabelled).toEqual([]);
  });

  it("have a message under every key the audit map points at", () => {
    const missing = Object.values(AUDIT_ACTION_KEYS).filter(
      (key) =>
        !(
          key.split(".")[1]! in
          (messages.en as unknown as Record<string, Record<string, string>>)[
            key.split(".")[0]!
          ]!
        ),
    );
    expect(missing).toEqual([]);
  });
});

describe("a list's query string", () => {
  it("takes the first of a repeated value", () => {
    expect(first(["a", "b"])).toBe("a");
    expect(first(undefined)).toBeUndefined();
  });

  it("falls back to the first page for anything that is not a page", () => {
    for (const bad of [undefined, "0", "-3", "1.5", "abc", "99999", ["x"]]) {
      expect(pageOf(bad)).toBe(1);
    }
    expect(pageOf("7")).toBe(7);
  });

  it("leaves out what is empty", () => {
    expect(queryString({ q: "", status: undefined })).toBe("");
    expect(queryString({ q: "a b", page: 2 })).toBe("?q=a+b&page=2");
  });
});

describe("who may suspend a person", () => {
  it("OA-S1-24: a platform administrator, and no other role is offered it", () => {
    expect(
      OPERATOR_ROLES.filter((role) => mayDo(role, "setUserStatus")),
    ).toEqual(["platform_admin"]);
  });
});
