/**
 * A term's fees as a monthly schedule (PP-S2-01, PP-S2-07).
 *
 * The first suggestion for a payment plan, which the desk then edits row by
 * row: integer arithmetic only, so the instalments always add up to the total
 * to the minor unit. Pure and in the app because the booking dialog is a client
 * component and may not import a module's values (ADR 0007).
 */

/**
 * `INSTALMENTS.max` in `@ranza/payment-plans`, restated for the reason the
 * booking dialog restates `GUEST_DETAILS`; `tests/unit/payment-plan-split.test.ts`
 * fails if they disagree.
 */
export const MAX_INSTALMENTS = 60;

export interface PlannedInstalment {
  amountMinor: number;
  dueOn: string;
}

const DAY_MS = 86_400_000;

function utc(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * `day` plus `months` calendar months, on the same day of the month or the last
 * one when the month is shorter: 31 January plus one month is 28 February, and
 * the next is 31 March again because each is counted from the start, not from
 * the one before.
 */
export function addMonths(day: string, months: number): string {
  const start = utc(day);
  const first = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1),
  );
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return dayOf(first);
}

/** The day after `day`. */
export function nextDay(day: string): string {
  return dayOf(new Date(utc(day).getTime() + DAY_MS));
}

/**
 * The fees split into one instalment a month from `from`, each due on the
 * same day of its month and all before `to`, the departure: an instalment due
 * the day the Resident leaves is charged for a term that is over. Whatever does
 * not divide evenly goes on the first, which is the one that falls due soonest.
 *
 * No schedule for a total that is not a positive amount, which is what a bed
 * the price list does not price gives: nothing is invented from a price that is
 * not there. A term shorter than a month is one instalment, due on arrival.
 */
export function splitTerm(
  totalMinor: number | null,
  from: string,
  to: string,
): PlannedInstalment[] {
  const dueDays: string[] = [from];
  while (dueDays.length < MAX_INSTALMENTS) {
    const next = addMonths(from, dueDays.length);
    if (next >= to) break;
    dueDays.push(next);
  }
  return spread(totalMinor, dueDays);
}

/**
 * `count` instalments a month apart from `from`, the remainder on the first.
 * Where they fall against the departure is the caller's to judge: an import
 * names the cell that does not fit rather than making fewer (IMP-S3-05).
 */
export function splitInto(
  totalMinor: number,
  count: number,
  from: string,
): PlannedInstalment[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_INSTALMENTS) {
    return [];
  }
  return spread(
    totalMinor,
    Array.from({ length: count }, (_, index) => addMonths(from, index)),
  );
}

/** The total shared over the days, whatever does not divide on the first. */
function spread(
  totalMinor: number | null,
  dueDays: readonly string[],
): PlannedInstalment[] {
  if (
    totalMinor === null ||
    !Number.isSafeInteger(totalMinor) ||
    totalMinor <= 0
  ) {
    return [];
  }
  const share = Math.floor(totalMinor / dueDays.length);
  const remainder = totalMinor - share * dueDays.length;
  return dueDays.map((dueOn, index) => ({
    amountMinor: index === 0 ? share + remainder : share,
    dueOn,
  }));
}

/**
 * The first day from `today` on that falls on `firstNight`'s day of the
 * month, or `firstNight` itself when it is later (IMP-S3-01). Somebody who
 * moved in on the 1st keeps paying on the 1st, so an import does not move the
 * day they pay to the day it runs. On that day itself the month is due today.
 */
export function nextMonthlyDay(firstNight: string, today: string): string {
  let months = 0;
  let day = firstNight;
  while (day < today) {
    months += 1;
    day = addMonths(firstNight, months);
  }
  return day;
}

/**
 * An imported plan's instalments (IMP-S3-01): the file's first date and
 * number when it gives them, otherwise the booking dialog's monthly split
 * from the next day of the month the person moved in on.
 */
export function importedSchedule(
  plan: { totalMinor: number; count: number | null; firstDue: string | null },
  dates: { firstNight: string; today: string; leaving: string },
): PlannedInstalment[] {
  const from = plan.firstDue ?? nextMonthlyDay(dates.firstNight, dates.today);
  return plan.count === null
    ? splitTerm(plan.totalMinor, from, dates.leaving)
    : splitInto(plan.totalMinor, plan.count, from);
}

/** Nights between two `YYYY-MM-DD` days, counted in UTC so no clock shifts them. */
export function nightsBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / DAY_MS);
}
