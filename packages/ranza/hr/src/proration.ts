/**
 * What was earned in a period (ADR 0079).
 *
 * A wage is for a whole month. A person employed for part of it, or on
 * approved unpaid leave for some of it, earns the part they worked, counted in
 * CALENDAR days of that month: 31 for March, 28 or 29 for February. The basis
 * is stated, not assumed: it is the owner's and an accountant's to change, and
 * a payroll that counts every month as thirty days is a different rule, not a
 * different rounding.
 *
 *   earned = round half up (wage × days paid / days in the month)
 *
 * Done once, in integers. The two ways the wage is reduced are separated so a
 * payslip can say which was which, and so that they add up to the whole
 * reduction exactly:
 *
 *   proration deduction  = wage − round (wage × days employed / days in month)
 *   unpaid leave         = round (wage × days employed / days in month)
 *                          − round (wage × days paid / days in month)
 *   earned               = wage − proration deduction − unpaid leave
 */

const DAY_MS = 86_400_000;

export interface PayPeriodDays {
  /** Days in the month. */
  readonly calendarDays: number;
  /** Days of it the person was employed. */
  readonly employedDays: number;
  /** Days of those on approved unpaid leave. */
  readonly unpaidLeaveDays: number;
}

export interface EarnedGross {
  readonly grossMinor: number;
  readonly prorationDeductionMinor: number;
  readonly unpaidLeaveDeductionMinor: number;
}

function utcDay(value: Date): number {
  return Math.floor(value.getTime() / DAY_MS);
}

/** Whole days in `[from, to]`, both ends included; zero when `to` is before `from`. */
export function inclusiveDays(from: Date, to: Date): number {
  return Math.max(0, utcDay(to) - utcDay(from) + 1);
}

export interface LeaveSpan {
  readonly startsOn: Date;
  readonly endsOn: Date;
}

/**
 * The days of one month a person was employed and on unpaid leave.
 *
 * `unpaidLeave` is approved unpaid leave only. Approved leave of an employee
 * never overlaps itself (the database refuses it), so the days add up; they
 * are still clipped to the days employed, because leave dated before the
 * person was hired or after they left is not a deduction from anything.
 */
export function payPeriodDays(input: {
  readonly firstDay: Date;
  readonly lastDay: Date;
  readonly hiredOn: Date;
  readonly terminatedOn: Date | null;
  readonly unpaidLeave: readonly LeaveSpan[];
}): PayPeriodDays {
  const calendarDays = inclusiveDays(input.firstDay, input.lastDay);
  const employedFrom =
    utcDay(input.hiredOn) > utcDay(input.firstDay)
      ? input.hiredOn
      : input.firstDay;
  const employedTo =
    input.terminatedOn === null ||
    utcDay(input.terminatedOn) > utcDay(input.lastDay)
      ? input.lastDay
      : input.terminatedOn;
  const employedDays = inclusiveDays(employedFrom, employedTo);

  let unpaidLeaveDays = 0;
  if (employedDays > 0) {
    for (const leave of input.unpaidLeave) {
      const from =
        utcDay(leave.startsOn) > utcDay(employedFrom)
          ? leave.startsOn
          : employedFrom;
      const to =
        utcDay(leave.endsOn) < utcDay(employedTo) ? leave.endsOn : employedTo;
      unpaidLeaveDays += inclusiveDays(from, to);
    }
  }
  return {
    calendarDays,
    employedDays,
    unpaidLeaveDays: Math.min(unpaidLeaveDays, employedDays),
  };
}

/** `amount × numerator / denominator`, rounded half up, in BigInt. */
function ratio(amount: bigint, numerator: number, denominator: number): bigint {
  const top = amount * BigInt(numerator);
  const bottom = BigInt(denominator);
  return (top + bottom / 2n) / bottom;
}

/** What a wage earns over the days a person was paid for. */
export function earnedGross(
  wageMinor: number,
  days: PayPeriodDays,
): EarnedGross {
  if (!Number.isSafeInteger(wageMinor) || wageMinor < 0) {
    throw new RangeError("a wage must be a non-negative whole number");
  }
  if (
    days.calendarDays < 1 ||
    days.employedDays < 0 ||
    days.employedDays > days.calendarDays ||
    days.unpaidLeaveDays < 0 ||
    days.unpaidLeaveDays > days.employedDays
  ) {
    throw new RangeError("the days of a pay period do not add up");
  }
  const wage = BigInt(wageMinor);
  const paidDays = days.employedDays - days.unpaidLeaveDays;
  const employed = ratio(wage, days.employedDays, days.calendarDays);
  const paid = ratio(wage, paidDays, days.calendarDays);
  return {
    grossMinor: Number(paid),
    prorationDeductionMinor: Number(wage - employed),
    unpaidLeaveDeductionMinor: Number(employed - paid),
  };
}
