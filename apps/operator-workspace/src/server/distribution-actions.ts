"use server";

import { revalidatePath } from "next/cache";
import {
  CANCELLATION_POLICIES,
  CHANNEL_CODES,
  MEAL_BASES,
  RULE_KINDS,
  SYNC_MODES,
  UNIT_TYPES,
  type DistributionRefusal,
  type RatePlanInput,
  type RateRuleInput,
  type RestrictionInput,
  type StayQuote,
  type UnitType,
} from "@ranza/distribution";
import { isSupportedLocale } from "@ranza/i18n";
import { parseAmount } from "../lib/amount";
import { propertyCurrency } from "./accounting";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Distribution's writes: plans, rules, restrictions, channel connections and
 * their sync (ADR 0084).
 *
 * The same funnel as every other write here (ADR 0007): the session is resolved
 * and the module's command runs the definer in a request context. Nothing on
 * this path asks whether the viewer may; the definer does. What this file owns
 * is the shape of a typed form: a percentage turned into basis points, an
 * amount read by `lib/amount`, days of the week that are days of the week.
 */

export type DistributionOutcome =
  | "idle"
  | "done"
  | DistributionRefusal
  | "fieldMissing"
  | "invalid"
  | "percentInvalid"
  | "amountInvalid"
  | "dateInvalid"
  | "signedOut"
  | "failed";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Parsed<T> =
  { ok: true; value: T } | { ok: false; outcome: DistributionOutcome };

const text = (form: FormData, name: string): string =>
  String(form.get(name) ?? "").trim();

const optional = (form: FormData, name: string): string | null => {
  const value = text(form, name);
  return value === "" ? null : value;
};

function required(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return value === ""
    ? { ok: false, outcome: "fieldMissing" }
    : { ok: true, value };
}

function id(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return UUID.test(value)
    ? { ok: true, value }
    : { ok: false, outcome: "invalid" };
}

function optionalId(form: FormData, name: string): Parsed<string | null> {
  const value = text(form, name);
  if (value === "") return { ok: true, value: null };
  return UUID.test(value)
    ? { ok: true, value }
    : { ok: false, outcome: "invalid" };
}

function oneOf<T extends string>(
  form: FormData,
  name: string,
  allowed: readonly T[],
): Parsed<T> {
  const found = allowed.find((candidate) => candidate === text(form, name));
  return found ? { ok: true, value: found } : { ok: false, outcome: "invalid" };
}

function optionalUnitType(
  form: FormData,
  name: string,
): Parsed<UnitType | null> {
  if (text(form, name) === "") return { ok: true, value: null };
  return oneOf(form, name, UNIT_TYPES);
}

function date(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    ? { ok: true, value }
    : { ok: false, outcome: "dateInvalid" };
}

function optionalCount(form: FormData, name: string): Parsed<number | null> {
  const value = text(form, name);
  if (value === "") return { ok: true, value: null };
  return /^\d{1,3}$/.test(value) && Number(value) >= 1
    ? { ok: true, value: Number(value) }
    : { ok: false, outcome: "invalid" };
}

/** `-10`, `15` or `12,5` percent as signed basis points; exact, never a float product. */
function signedBasisPoints(raw: string): Parsed<number> {
  const match = /^(-)?(\d{1,3})(?:\.(\d{1,2}))?$/.exec(
    raw.trim().replace(",", "."),
  );
  if (!match) return { ok: false, outcome: "percentInvalid" };
  const magnitude =
    Number(match[2]) * 100 + Number((match[3] ?? "").padEnd(2, "0") || "0");
  return { ok: true, value: match[1] ? -magnitude : magnitude };
}

/** An amount that may be negative: a discount in money. */
function signedMinor(
  raw: string,
  currency: string,
  locale: string,
): Parsed<string> {
  const negative = raw.trim().startsWith("-");
  const parsed = parseAmount(raw.trim().replace(/^-/, ""), currency, locale);
  if (!parsed.ok) return { ok: false, outcome: "amountInvalid" };
  return { ok: true, value: String(negative ? -parsed.minor : parsed.minor) };
}

function refusalReason(error: unknown): DistributionRefusal | null {
  if (error instanceof Error && error.name === "DistributionRefusedError") {
    return (error as Error & { reason: DistributionRefusal }).reason;
  }
  return null;
}

async function run(
  command: string,
  form: FormData,
  work: (userId: string, locale: string) => Promise<void>,
  context: Record<string, string> = {},
): Promise<DistributionOutcome> {
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return "invalid";
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";
  try {
    await work(viewer.userId, locale);
    revalidatePath(`/${locale}/distribution`);
    return "done";
  } catch (error: unknown) {
    revalidatePath(`/${locale}/distribution`);
    const reason = refusalReason(error);
    if (reason) return reason;
    console.error(`distribution.${command}_failed`, {
      ...context,
      userId: viewer.userId,
      error,
    });
    return "failed";
  }
}

export async function saveRatePlan(
  _previous: DistributionOutcome,
  form: FormData,
): Promise<DistributionOutcome> {
  const property = id(form, "property");
  const planId = optionalId(form, "plan");
  const code = required(form, "code");
  const name = required(form, "name");
  const meal = oneOf(form, "mealBasis", MEAL_BASES);
  const policy = oneOf(form, "cancellationPolicy", CANCELLATION_POLICIES);
  const bps = signedBasisPoints(text(form, "adjustmentPercent") || "0");
  for (const part of [property, planId, code, name, meal, policy, bps]) {
    if (!part.ok) return part.outcome;
  }
  const input: RatePlanInput = {
    id: (planId as { value: string | null }).value,
    code: (code as { value: string }).value,
    name: (name as { value: string }).value,
    mealBasis: (meal as { value: RatePlanInput["mealBasis"] }).value,
    cancellationPolicy: (
      policy as { value: RatePlanInput["cancellationPolicy"] }
    ).value,
    adjustmentBps: (bps as { value: number }).value,
    isActive: text(form, "isActive") === "yes",
  };
  const propertyId = (property as { value: string }).value;
  return run(
    "save_plan",
    form,
    (userId) =>
      getComposition()
        .distribution.savePlan(userId, propertyId, input)
        .then(() => undefined),
    { propertyId },
  );
}

export async function saveRateRule(
  _previous: DistributionOutcome,
  form: FormData,
): Promise<DistributionOutcome> {
  const locale = text(form, "locale");
  const property = id(form, "property");
  const plan = id(form, "plan");
  const ruleId = optionalId(form, "rule");
  const name = required(form, "name");
  const unitType = optionalUnitType(form, "unitType");
  const from = date(form, "startsOn");
  const to = date(form, "endsOn");
  const kind = oneOf(form, "ruleKind", RULE_KINDS);
  for (const part of [property, plan, ruleId, name, unitType, from, to, kind]) {
    if (!part.ok) return part.outcome;
  }
  const propertyId = (property as { value: string }).value;
  const ruleKind = (kind as { value: RateRuleInput["ruleKind"] }).value;

  let valueAmount: string;
  if (ruleKind === "percent_bps") {
    const bps = signedBasisPoints(text(form, "value"));
    if (!bps.ok) return bps.outcome;
    valueAmount = String(bps.value);
  } else {
    const amount = signedMinor(
      text(form, "value"),
      await propertyCurrency(propertyId),
      locale,
    );
    if (!amount.ok) return amount.outcome;
    valueAmount = amount.value;
  }

  const days = form
    .getAll("day")
    .map(String)
    .filter((day) => /^[1-7]$/.test(day))
    .map(Number);
  const priority = Number(text(form, "priority") || "100");
  if (!Number.isInteger(priority) || priority < 0 || priority > 1000)
    return "invalid";

  const input: RateRuleInput = {
    id: (ruleId as { value: string | null }).value,
    unitType: (unitType as { value: UnitType | null }).value,
    name: (name as { value: string }).value,
    startsOn: (from as { value: string }).value,
    endsOn: (to as { value: string }).value,
    daysOfWeek: days.length === 0 || days.length === 7 ? null : days,
    ruleKind,
    valueAmount,
    priority,
    isActive: text(form, "isActive") === "yes",
  };
  const planId = (plan as { value: string }).value;
  return run(
    "save_rule",
    form,
    (userId) =>
      getComposition()
        .distribution.saveRule(userId, planId, input)
        .then(() => undefined),
    { propertyId },
  );
}

export async function saveRestriction(
  _previous: DistributionOutcome,
  form: FormData,
): Promise<DistributionOutcome> {
  const property = id(form, "property");
  const restrictionId = optionalId(form, "restriction");
  const plan = optionalId(form, "plan");
  const unitType = optionalUnitType(form, "unitType");
  const from = date(form, "startsOn");
  const to = date(form, "endsOn");
  const min = optionalCount(form, "minStay");
  const max = optionalCount(form, "maxStay");
  for (const part of [
    property,
    restrictionId,
    plan,
    unitType,
    from,
    to,
    min,
    max,
  ]) {
    if (!part.ok) return part.outcome;
  }
  const propertyId = (property as { value: string }).value;
  const input: RestrictionInput = {
    id: (restrictionId as { value: string | null }).value,
    ratePlanId: (plan as { value: string | null }).value,
    unitType: (unitType as { value: UnitType | null }).value,
    startsOn: (from as { value: string }).value,
    endsOn: (to as { value: string }).value,
    stopSell: text(form, "stopSell") === "yes",
    minStayNights: (min as { value: number | null }).value,
    maxStayNights: (max as { value: number | null }).value,
    closedToArrival: text(form, "closedToArrival") === "yes",
    closedToDeparture: text(form, "closedToDeparture") === "yes",
  };
  return run(
    "save_restriction",
    form,
    (userId) =>
      getComposition()
        .distribution.saveRestriction(userId, propertyId, input)
        .then(() => undefined),
    { propertyId },
  );
}

export async function removeRestriction(
  _previous: DistributionOutcome,
  form: FormData,
): Promise<DistributionOutcome> {
  const restriction = id(form, "restriction");
  if (!restriction.ok) return restriction.outcome;
  return run("remove_restriction", form, (userId) =>
    getComposition().distribution.removeRestriction(userId, restriction.value),
  );
}

export async function saveChannelConnection(
  _previous: DistributionOutcome,
  form: FormData,
): Promise<DistributionOutcome> {
  const property = id(form, "property");
  const connectionId = optionalId(form, "connection");
  const channel = oneOf(form, "channelCode", CHANNEL_CODES);
  const external = required(form, "externalPropertyId");
  const plan = optionalId(form, "plan");
  const mode = oneOf(form, "syncMode", SYNC_MODES);
  for (const part of [property, connectionId, channel, external, plan, mode]) {
    if (!part.ok) return part.outcome;
  }
  const propertyId = (property as { value: string }).value;
  return run(
    "save_connection",
    form,
    (userId) =>
      getComposition()
        .distribution.saveConnection(userId, propertyId, {
          id: (connectionId as { value: string | null }).value,
          channelCode: (channel as { value: (typeof CHANNEL_CODES)[number] })
            .value,
          externalPropertyId: (external as { value: string }).value,
          feedUrl: optional(form, "feedUrl"),
          defaultRatePlanId: (plan as { value: string | null }).value,
          syncMode: (mode as { value: (typeof SYNC_MODES)[number] }).value,
        })
        .then(() => undefined),
    { propertyId },
  );
}

export async function syncChannelNow(
  _previous: DistributionOutcome,
  form: FormData,
): Promise<DistributionOutcome> {
  const connection = id(form, "connection");
  if (!connection.ok) return connection.outcome;
  let failed = false;
  const outcome = await run("sync", form, async (userId) => {
    const result = await getComposition().distribution.syncChannel(
      userId,
      connection.value,
    );
    failed = result.outcome === "failed";
  });
  return outcome === "done" && failed ? "adapter_unavailable" : outcome;
}

export type QuoteAnswer =
  { ok: true; quote: StayQuote } | { ok: false; outcome: DistributionOutcome };

/** The live calculator: what a stay would cost, asked of the database's own function. */
export async function quoteStay(input: {
  propertyId: string;
  planId: string | null;
  unitType: string;
  checkIn: string;
  checkOut: string;
}): Promise<QuoteAnswer> {
  if (
    !UUID.test(input.propertyId) ||
    (input.planId !== null && !UUID.test(input.planId))
  ) {
    return { ok: false, outcome: "invalid" };
  }
  const unitType = UNIT_TYPES.find((candidate) => candidate === input.unitType);
  if (!unitType || !DATE.test(input.checkIn) || !DATE.test(input.checkOut)) {
    return { ok: false, outcome: "dateInvalid" };
  }
  const viewer = await currentViewer();
  if (!viewer) return { ok: false, outcome: "signedOut" };
  try {
    const quote = await getComposition().distribution.quote(
      viewer.userId,
      input.propertyId,
      input.planId,
      unitType,
      input.checkIn,
      input.checkOut,
    );
    return { ok: true, quote };
  } catch (error: unknown) {
    const reason = refusalReason(error);
    if (reason) return { ok: false, outcome: reason };
    console.error("distribution.quote_failed", {
      userId: viewer.userId,
      error,
    });
    return { ok: false, outcome: "failed" };
  }
}
