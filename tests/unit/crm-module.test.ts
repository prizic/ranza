/**
 * The parts of the CRM module that need no database (ADR 0080).
 *
 * What the module does with a database is in tests/integration/crm.test.ts and
 * tests/database/crm_and_cross_module_analytics.test.sql. This holds the rules a
 * regression in would not announce itself by failing a query: which criteria a
 * segment may carry, and what a refusal is called.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUDIENCE_BUCKETS,
  CrmRefusedError,
  parseSegmentCriteria,
  refusal,
} from "../../packages/ranza/crm/src";

describe("segment criteria", () => {
  it("accepts the empty segment: everybody", () => {
    expect(parseSegmentCriteria({})).toEqual({ ok: true, criteria: {} });
  });

  it("accepts every known criterion in its own shape", () => {
    const criteria = {
      guestType: "resident",
      minStays: 2,
      accountType: "university",
      hasEmailConsent: true,
      hasSmsConsent: false,
      lastStayWithinDays: 90,
    };
    expect(parseSegmentCriteria(criteria)).toEqual({ ok: true, criteria });
  });

  it("refuses a criterion the evaluator does not know, by name", () => {
    expect(parseSegmentCriteria({ favouriteColour: "green" })).toEqual({
      ok: false,
      fault: { kind: "unknown_criterion", key: "favouriteColour" },
    });
  });

  it.each([
    ["guestType", "student"],
    ["minStays", "many"],
    ["minStays", 1.5],
    ["minStays", -1],
    ["accountType", "airline"],
    ["hasEmailConsent", "yes"],
    ["lastStayWithinDays", 0],
    ["lastStayWithinDays", 3651],
  ])("refuses %s of %j", (key, value) => {
    expect(parseSegmentCriteria({ [key]: value })).toEqual({
      ok: false,
      fault: { kind: "wrong_shape", key },
    });
  });

  it("allows a segment of people who have never stayed (minStays 0)", () => {
    expect(parseSegmentCriteria({ minStays: 0 }).ok).toBe(true);
  });

  it.each([null, [], "text", 4])("refuses %j as not an object", (value) => {
    expect(parseSegmentCriteria(value)).toEqual({
      ok: false,
      fault: { kind: "not_an_object" },
    });
  });
});

describe("what the database refuses is named, not re-worded", () => {
  it.each([
    ["42501", "not_permitted"],
    ["RZC01", "out_of_bounds"],
    ["RZC03", "name_taken"],
    ["RZC04", "campaign_not_draft"],
    ["RZC05", "no_words_in_language"],
    ["RZC07", "already_answered"],
    ["RZC08", "history"],
    ["RZG02", "guest_erased"],
  ])("%s is %s", (code, reason) => {
    const result = refusal(Object.assign(new Error(`boom ${code}`), { code }));
    expect(result).toBeInstanceOf(CrmRefusedError);
    expect((result as CrmRefusedError).reason).toBe(reason);
  });

  it("reads the code Prisma buries in a driver error", () => {
    const wrapped = Object.assign(new Error("failed"), {
      meta: { driverAdapterError: { cause: { code: "RZC04" } } },
    });
    expect((refusal(wrapped) as CrmRefusedError).reason).toBe(
      "campaign_not_draft",
    );
  });

  it("hands back what it does not recognise, untouched, for the host to report", () => {
    const strange = new Error("connection reset");
    expect(refusal(strange)).toBe(strange);
  });
});

describe("a send is counted in four buckets and no more", () => {
  it("lists them", () => {
    expect([...AUDIENCE_BUCKETS].sort()).toEqual([
      "dispatched",
      "failed",
      "skipped_anonymized",
      "skipped_no_consent",
    ]);
  });
});

describe("the Customers screen's vocabulary", () => {
  it("is the module's, so a value the database accepts is never missing from a form", async () => {
    const vocabulary =
      await import("../../apps/operator-workspace/src/lib/crm-vocabulary");
    const module = await import("../../packages/ranza/crm/src");
    for (const name of [
      "ACCOUNT_TYPES",
      "ACCOUNT_STATUSES",
      "CONSENT_CHANNELS",
      "INTERACTION_KINDS",
      "FEEDBACK_CATEGORIES",
      "GUEST_TYPES",
      "AUDIENCE_BUCKETS",
    ] as const) {
      expect([...vocabulary[name]], name).toEqual([...module[name]]);
    }
  });
});

describe("the Customers screen's dates", () => {
  // formatDate supplies day, month and year itself, and Intl refuses those
  // beside dateStyle or timeStyle, so a screen that passes either throws as it
  // renders a row that has a date: a sent campaign, a consent record, feedback.
  // None of them is on screen until the data exists, which is how this reached
  // a browser run before it reached a person.
  it("never hands formatDate a dateStyle or a timeStyle", () => {
    const directory = path.resolve(
      __dirname,
      "../../apps/operator-workspace/src/features/crm/components",
    );
    const offenders = readdirSync(directory)
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) =>
        /\b(dateStyle|timeStyle)\b/.test(
          readFileSync(path.join(directory, file), "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
