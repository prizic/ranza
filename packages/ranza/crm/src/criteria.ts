import {
  ACCOUNT_TYPES,
  GUEST_TYPES,
  type AccountType,
  type GuestType,
  type SegmentCriteria,
} from "./contracts";

/**
 * Whether a segment's criteria are ones the evaluator knows, with the same
 * answer as `app.crm_segment_criteria_are_valid()`. The database is the
 * authority and refuses a segment this accepts and it does not; this exists so
 * a form can say which field is wrong before a round trip, and so a typed
 * criteria object can be built from form fields without a cast.
 */

const KNOWN = [
  "guestType",
  "minStays",
  "accountType",
  "hasEmailConsent",
  "hasSmsConsent",
  "lastStayWithinDays",
] as const;

export type CriteriaFault =
  | { kind: "unknown_criterion"; key: string }
  | { kind: "wrong_shape"; key: (typeof KNOWN)[number] }
  | { kind: "not_an_object" };

export type ParsedCriteria =
  { ok: true; criteria: SegmentCriteria } | { ok: false; fault: CriteriaFault };

function isCount(value: unknown, least: number, most: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= least &&
    value <= most
  );
}

export function parseSegmentCriteria(input: unknown): ParsedCriteria {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, fault: { kind: "not_an_object" } };
  }
  const record = input as Record<string, unknown>;
  const criteria: SegmentCriteria = {};

  for (const key of Object.keys(record)) {
    if (!(KNOWN as readonly string[]).includes(key)) {
      return { ok: false, fault: { kind: "unknown_criterion", key } };
    }
  }

  const wrong = (key: (typeof KNOWN)[number]): ParsedCriteria => ({
    ok: false,
    fault: { kind: "wrong_shape", key },
  });

  if ("guestType" in record) {
    const value = record.guestType;
    if (!(GUEST_TYPES as readonly unknown[]).includes(value)) {
      return wrong("guestType");
    }
    criteria.guestType = value as GuestType;
  }
  if ("minStays" in record) {
    if (!isCount(record.minStays, 0, 9999)) return wrong("minStays");
    criteria.minStays = record.minStays;
  }
  if ("accountType" in record) {
    const value = record.accountType;
    if (!(ACCOUNT_TYPES as readonly unknown[]).includes(value)) {
      return wrong("accountType");
    }
    criteria.accountType = value as AccountType;
  }
  if ("hasEmailConsent" in record) {
    if (typeof record.hasEmailConsent !== "boolean") {
      return wrong("hasEmailConsent");
    }
    criteria.hasEmailConsent = record.hasEmailConsent;
  }
  if ("hasSmsConsent" in record) {
    if (typeof record.hasSmsConsent !== "boolean") {
      return wrong("hasSmsConsent");
    }
    criteria.hasSmsConsent = record.hasSmsConsent;
  }
  if ("lastStayWithinDays" in record) {
    if (!isCount(record.lastStayWithinDays, 1, 3650)) {
      return wrong("lastStayWithinDays");
    }
    criteria.lastStayWithinDays = record.lastStayWithinDays;
  }
  return { ok: true, criteria };
}
