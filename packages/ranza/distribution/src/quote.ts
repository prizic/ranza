import type {
  QuoteNight,
  QuoteViolation,
  RateRuleRow,
  RestrictionRow,
  StayQuote,
  UnitType,
} from "./contracts";

/**
 * The stay's price, in integers, the way `app.quote_stay_rate` computes it.
 *
 * Order: the Property's list price, then the plan's basis points, then the one
 * winning rule for that night. Half rounds up: `(x * (10000 + bps) + 5000) /
 * 10000` on whole minor units, so ten per cent off 15 is 14 and ten per cent
 * off 5 is 5. No floating point appears anywhere a price is made.
 *
 * The database's function is the one the product trusts; this one exists so a
 * screen can show a quote as a person edits a form without a round trip, and a
 * parity test holds the two to the same answer on the same inputs.
 */
export interface QuoteInput {
  currency: string;
  /** The list price of the unit type, whole minor units; null when unpriced. */
  baseMinor: bigint | null;
  planAdjustmentBps: number;
  planActive: boolean;
  unitType: UnitType;
  /** `YYYY-MM-DD`. */
  checkIn: string;
  checkOut: string;
  rules: readonly Pick<
    RateRuleRow,
    | "id"
    | "name"
    | "unitType"
    | "startsOn"
    | "endsOn"
    | "daysOfWeek"
    | "ruleKind"
    | "valueAmount"
    | "priority"
    | "isActive"
  >[];
  restrictions: readonly Pick<
    RestrictionRow,
    | "unitType"
    | "startsOn"
    | "endsOn"
    | "stopSell"
    | "minStayNights"
    | "maxStayNights"
    | "closedToArrival"
    | "closedToDeparture"
  >[];
}

const DAY_MS = 86_400_000;

const toUtc = (date: string): number => Date.parse(`${date}T00:00:00Z`);
const toDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** ISO weekday, Monday 1 to Sunday 7. */
export function isoWeekday(date: string): number {
  const day = new Date(toUtc(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

const halfUp = (value: bigint, bps: bigint): bigint =>
  (value * (10000n + bps) + 5000n) / 10000n;

const within = (date: string, from: string, to: string): boolean =>
  date >= from && date <= to;

export function calculateStayQuote(input: QuoteInput): StayQuote {
  const start = toUtc(input.checkIn);
  const end = toUtc(input.checkOut);
  const stayNights = Math.round((end - start) / DAY_MS);
  if (!(stayNights >= 1 && stayNights <= 366)) {
    throw new RangeError("A stay is between one and 366 nights");
  }

  const violations: QuoteViolation[] = [];
  if (!input.planActive) violations.push({ code: "plan_inactive" });
  if (input.baseMinor === null) violations.push({ code: "no_base_rate" });

  const nights: QuoteNight[] = [];
  const nightDates = Array.from({ length: stayNights }, (_, index) =>
    toDate(start + index * DAY_MS),
  );
  let total = 0n;
  let priced = true;
  let negative = false;

  for (const date of nightDates) {
    if (input.baseMinor === null) {
      nights.push({
        date,
        baseMinor: null,
        planMinor: null,
        ruleId: null,
        ruleName: null,
        amountMinor: null,
      });
      priced = false;
      continue;
    }
    const planPrice = halfUp(input.baseMinor, BigInt(input.planAdjustmentBps));
    const winner = input.rules
      .filter(
        (rule) =>
          rule.isActive &&
          within(date, rule.startsOn, rule.endsOn) &&
          (rule.daysOfWeek === null ||
            rule.daysOfWeek.includes(isoWeekday(date))) &&
          (rule.unitType === null || rule.unitType === input.unitType),
      )
      .sort(
        (a, b) =>
          b.priority - a.priority ||
          Number(b.unitType !== null) - Number(a.unitType !== null) ||
          (a.id < b.id ? -1 : 1),
      )[0];

    let price = planPrice;
    if (winner) {
      const value = BigInt(winner.valueAmount);
      price =
        winner.ruleKind === "override_minor"
          ? value
          : winner.ruleKind === "delta_minor"
            ? planPrice + value
            : halfUp(planPrice, value);
    }
    if (price < 0n) negative = true;
    total += price;
    nights.push({
      date,
      baseMinor: input.baseMinor.toString(),
      planMinor: planPrice.toString(),
      ruleId: winner?.id ?? null,
      ruleName: winner?.name ?? null,
      amountMinor: price.toString(),
    });
  }

  const applies = (r: (typeof input.restrictions)[number]) =>
    r.unitType === null || r.unitType === input.unitType;

  for (const date of nightDates) {
    if (
      input.restrictions.some(
        (r) => r.stopSell && applies(r) && within(date, r.startsOn, r.endsOn),
      )
    ) {
      violations.push({ code: "stop_sell", date });
    }
  }

  const arrival = input.restrictions.filter(
    (r) => applies(r) && within(input.checkIn, r.startsOn, r.endsOn),
  );
  const minimums = arrival.flatMap((r) =>
    r.minStayNights === null ? [] : [r.minStayNights],
  );
  const maximums = arrival.flatMap((r) =>
    r.maxStayNights === null ? [] : [r.maxStayNights],
  );
  const required = minimums.length > 0 ? Math.max(...minimums) : null;
  const allowed = maximums.length > 0 ? Math.min(...maximums) : null;
  if (required !== null && stayNights < required)
    violations.push({ code: "min_stay", required });
  if (allowed !== null && stayNights > allowed)
    violations.push({ code: "max_stay", allowed });
  if (arrival.some((r) => r.closedToArrival))
    violations.push({ code: "closed_to_arrival", date: input.checkIn });
  if (
    input.restrictions.some(
      (r) =>
        r.closedToDeparture &&
        applies(r) &&
        within(input.checkOut, r.startsOn, r.endsOn),
    )
  ) {
    violations.push({ code: "closed_to_departure", date: input.checkOut });
  }
  if (negative) violations.push({ code: "negative_rate" });

  return {
    currency: input.currency,
    nights,
    totalMinor: priced ? total.toString() : null,
    violations,
    bookable: violations.length === 0,
  };
}
