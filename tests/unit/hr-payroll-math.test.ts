/**
 * The payroll arithmetic of ADR 0079: deduction rules, cumulative-year
 * progressive tax, proration by calendar days, unpaid leave, the bank file's
 * amounts. All of it is integer minor units; nothing here touches a database.
 */
import { describe, expect, it } from "vitest";
import {
  computeDeductions,
  progressiveTax,
  type DeductionRule,
} from "../../packages/ranza/hr/src/deductions";
import { BRACKETS, TURKEY, rule } from "./hr-turkish-rules";
import {
  decimal,
  ibanChecksumHolds,
  minorExponent,
  textCell,
} from "../../packages/ranza/hr/src/csv";
import {
  earnedGross,
  payPeriodDays,
} from "../../packages/ranza/hr/src/proration";

const line = (code: string, result: ReturnType<typeof computeDeductions>) =>
  result.lines.find((entry) => entry.code === code);

describe("deduction rules", () => {
  it("HP-S1-01: a gross of 35,000 is split by the rules as the placeholder split it", () => {
    const result = computeDeductions({ grossMinor: 3_500_000, rules: TURKEY });
    expect(result.socialSecurityMinor).toBe(525_000);
    expect(result.incomeTaxMinor).toBe(446_250);
    expect(result.stampDutyMinor).toBe(26_565);
    expect(result.netMinor).toBe(2_502_185);
    expect(result.taxableBaseMinor).toBe(2_975_000);
  });

  it("HP-S1-01: the employer's share is on top of the gross and never taken from the net", () => {
    const result = computeDeductions({ grossMinor: 3_500_000, rules: TURKEY });
    expect(result.employerCostMinor).toBe(726_250 + 70_000);
    expect(
      result.netMinor +
        result.socialSecurityMinor +
        result.incomeTaxMinor +
        result.stampDutyMinor,
    ).toBe(3_500_000);
  });

  it("HP-S1-02: every line records what it was applied to, so a rule edited later restates nothing", () => {
    const result = computeDeductions({ grossMinor: 3_500_000, rules: TURKEY });
    expect(line("SGK_EMPLOYEE", result)).toMatchObject({
      baseMinor: 3_500_000,
      ratePpm: 140_000,
      amountMinor: 490_000,
      isEmployerCost: false,
    });
    expect(line("INCOME_TAX_BRACKET", result)).toMatchObject({
      baseMinor: 2_975_000,
      ratePpm: null,
    });
  });

  it("HP-S1-03: the social security ceiling stops the contribution", () => {
    const above = computeDeductions({ grossMinor: 40_000_000, rules: TURKEY });
    expect(line("SGK_EMPLOYEE", above)).toMatchObject({
      baseMinor: 24_772_500,
      amountMinor: 3_468_150,
    });
  });

  it("HP-S1-04: rounds half up once per line, in integers", () => {
    // 14% of 10 is 1.4 → 1; 0.759% of 1,000,000 is 7,590 exactly; of 659 it
    // is 5.002 → 5; a half rounds up: 10% of 5 is 0.5 → 1.
    const tenth = [rule("STAMP_TAX", { ratePpm: 100_000 })];
    expect(
      computeDeductions({ grossMinor: 5, rules: tenth }).stampDutyMinor,
    ).toBe(1);
    expect(
      computeDeductions({ grossMinor: 4, rules: tenth }).stampDutyMinor,
    ).toBe(0);
  });

  it("HP-S1-05: for every gross the parts add up and nothing is fractional", () => {
    const grosses = [0, 1, 7, 33, 199, 1005, 10_001, 1_234_567, 9_999_999_999];
    for (let i = 0; i < 400; i += 1) grosses.push(i * 4_321 + 3);
    for (const gross of grosses) {
      const result = computeDeductions({ grossMinor: gross, rules: TURKEY });
      for (const value of [
        result.socialSecurityMinor,
        result.incomeTaxMinor,
        result.stampDutyMinor,
        result.employerCostMinor,
        result.netMinor,
      ]) {
        expect(Number.isSafeInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
      }
      expect(
        result.netMinor +
          result.socialSecurityMinor +
          result.incomeTaxMinor +
          result.stampDutyMinor,
      ).toBe(gross);
    }
  });

  it("HP-S1-06: a flat amount is taken once, and nothing from no pay", () => {
    const flat = [
      rule("STAMP_TAX", { ruleType: "flat_minor", flatMinor: 500 }),
    ];
    expect(
      computeDeductions({ grossMinor: 10_000, rules: flat }).stampDutyMinor,
    ).toBe(500);
    expect(
      computeDeductions({ grossMinor: 0, rules: flat }).stampDutyMinor,
    ).toBe(0);
  });

  it("HP-S1-07: deductions larger than the pay, two rules for a code and a fractional gross are refused", () => {
    const heavy = [
      rule("STAMP_TAX", { ruleType: "flat_minor", flatMinor: 900 }),
    ];
    expect(() => computeDeductions({ grossMinor: 100, rules: heavy })).toThrow(
      RangeError,
    );
    expect(() =>
      computeDeductions({
        grossMinor: 100,
        rules: [
          rule("STAMP_TAX", { ratePpm: 1 }),
          rule("STAMP_TAX", { ratePpm: 2 }),
        ],
      }),
    ).toThrow(RangeError);
    expect(() =>
      computeDeductions({ grossMinor: 10.5, rules: TURKEY }),
    ).toThrow(RangeError);
    expect(() => computeDeductions({ grossMinor: -1, rules: TURKEY })).toThrow(
      RangeError,
    );
  });
});

describe("progressive income tax over the year", () => {
  it("HP-S1-08: the tax on a year's base is each band's slice at its rate", () => {
    expect(progressiveTax(0n, BRACKETS)).toBe(0n);
    expect(progressiveTax(19_000_000n, BRACKETS)).toBe(2_850_000n);
    expect(progressiveTax(20_000_000n, BRACKETS)).toBe(2_850_000n + 200_000n);
    expect(progressiveTax(600_000_000n, BRACKETS)).toBe(
      2_850_000n + 4_200_000n + 29_700_000n + 133_000_000n + 28_000_000n,
    );
  });

  it("HP-S1-08: a month that crosses a bracket is taxed at both rates", () => {
    const result = computeDeductions({
      grossMinor: 3_500_000,
      rules: TURKEY,
      taxBaseToDateMinor: 18_000_000,
    });
    expect(result.incomeTaxMinor).toBe(545_000);
  });

  it("HP-S1-09: the months of a year add up to the year's tax whatever the grouping", () => {
    let toDate = 0;
    let total = 0;
    for (let month = 0; month < 12; month += 1) {
      const result = computeDeductions({
        grossMinor: 4_000_000,
        rules: TURKEY,
        taxBaseToDateMinor: toDate,
      });
      total += result.incomeTaxMinor;
      toDate += result.taxableBaseMinor;
    }
    expect(BigInt(total)).toBe(progressiveTax(BigInt(toDate), BRACKETS));
  });
});

describe("proration and unpaid leave", () => {
  const day = (value: string) => new Date(`${value}T00:00:00Z`);
  const march = { firstDay: day("2026-03-01"), lastDay: day("2026-03-31") };

  it("HP-S1-10: a person employed all month and on no unpaid leave earns the whole wage", () => {
    const days = payPeriodDays({
      ...march,
      hiredOn: day("2020-01-01"),
      terminatedOn: null,
      unpaidLeave: [],
    });
    expect(days).toEqual({
      calendarDays: 31,
      employedDays: 31,
      unpaidLeaveDays: 0,
    });
    expect(earnedGross(3_100_000, days)).toEqual({
      grossMinor: 3_100_000,
      prorationDeductionMinor: 0,
      unpaidLeaveDeductionMinor: 0,
    });
  });

  it("HP-S1-11: a mid-month hire is paid for the calendar days from the hire date, inclusive", () => {
    const days = payPeriodDays({
      ...march,
      hiredOn: day("2026-03-16"),
      terminatedOn: null,
      unpaidLeave: [],
    });
    expect(days.employedDays).toBe(16);
    expect(earnedGross(3_100_000, days)).toEqual({
      grossMinor: 1_600_000,
      prorationDeductionMinor: 1_500_000,
      unpaidLeaveDeductionMinor: 0,
    });
  });

  it("HP-S1-12: a termination mid-month pays up to and including the last day", () => {
    const days = payPeriodDays({
      ...march,
      hiredOn: day("2020-01-01"),
      terminatedOn: day("2026-03-10"),
      unpaidLeave: [],
    });
    expect(days.employedDays).toBe(10);
  });

  it("HP-S1-13: approved unpaid leave comes off, separately from proration, and the two add up", () => {
    const days = payPeriodDays({
      ...march,
      hiredOn: day("2026-03-16"),
      terminatedOn: null,
      unpaidLeave: [{ startsOn: day("2026-03-20"), endsOn: day("2026-03-21") }],
    });
    expect(days).toEqual({
      calendarDays: 31,
      employedDays: 16,
      unpaidLeaveDays: 2,
    });
    const earned = earnedGross(3_100_000, days);
    expect(earned).toEqual({
      grossMinor: 1_400_000,
      prorationDeductionMinor: 1_500_000,
      unpaidLeaveDeductionMinor: 200_000,
    });
    expect(
      earned.grossMinor +
        earned.prorationDeductionMinor +
        earned.unpaidLeaveDeductionMinor,
    ).toBe(3_100_000);
  });

  it("HP-S1-14: leave that spans months only costs the days inside this one, and never more than were employed", () => {
    const days = payPeriodDays({
      ...march,
      hiredOn: day("2020-01-01"),
      terminatedOn: null,
      unpaidLeave: [{ startsOn: day("2026-02-20"), endsOn: day("2026-03-05") }],
    });
    expect(days.unpaidLeaveDays).toBe(5);
    const before = payPeriodDays({
      ...march,
      hiredOn: day("2026-03-30"),
      terminatedOn: null,
      unpaidLeave: [{ startsOn: day("2026-03-01"), endsOn: day("2026-03-31") }],
    });
    expect(before).toEqual({
      calendarDays: 31,
      employedDays: 2,
      unpaidLeaveDays: 2,
    });
  });

  it("HP-S1-15: February is counted as 28 or 29 days and the rounding is half up", () => {
    const february = (year: string, lastDay: string) =>
      payPeriodDays({
        firstDay: day(`${year}-02-01`),
        lastDay: day(`${year}-${lastDay}`),
        hiredOn: day(`${year}-02-19`),
        terminatedOn: null,
        unpaidLeave: [],
      });
    expect(february("2026", "02-28").calendarDays).toBe(28);
    expect(february("2028", "02-29").calendarDays).toBe(29);
    // 1000 × 10 / 28 = 357.14 → 357; 1000 × 14 / 28 = 500 exactly.
    expect(
      earnedGross(1_000, {
        calendarDays: 28,
        employedDays: 10,
        unpaidLeaveDays: 0,
      }).grossMinor,
    ).toBe(357);
    // 5 × 1 / 2 = 2.5 → 3.
    expect(
      earnedGross(5, { calendarDays: 2, employedDays: 1, unpaidLeaveDays: 0 })
        .grossMinor,
    ).toBe(3);
  });

  it("HP-S1-16: a person not employed at all in the month earns nothing, and impossible days are refused", () => {
    const none = payPeriodDays({
      ...march,
      hiredOn: day("2026-04-01"),
      terminatedOn: null,
      unpaidLeave: [],
    });
    expect(none.employedDays).toBe(0);
    expect(earnedGross(3_100_000, none).grossMinor).toBe(0);
    expect(() =>
      earnedGross(100, {
        calendarDays: 30,
        employedDays: 31,
        unpaidLeaveDays: 0,
      }),
    ).toThrow(RangeError);
    expect(() =>
      earnedGross(-1, {
        calendarDays: 30,
        employedDays: 30,
        unpaidLeaveDays: 0,
      }),
    ).toThrow(RangeError);
  });
});

describe("what goes in a bank file", () => {
  it("HP-S1-17: amounts are written from integer minor units with the currency's own decimals", () => {
    expect(minorExponent("TRY")).toBe(2);
    expect(minorExponent("JPY")).toBe(0);
    expect(minorExponent("KWD")).toBe(3);
    expect(decimal(2_502_185, 2)).toBe("25021.85");
    expect(decimal(5, 2)).toBe("0.05");
    expect(decimal(-1_234, 2)).toBe("-12.34");
    expect(decimal(500, 0)).toBe("500");
    expect(decimal(1_500, 3)).toBe("1.500");
  });

  it("HP-S1-18: a name that a spreadsheet would run as a formula is written as text", () => {
    expect(textCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(textCell("+90 555")).toBe("'+90 555");
    expect(textCell("@sum")).toBe("'@sum");
    expect(textCell("Ayşe, Yılmaz")).toBe('"Ayşe, Yılmaz"');
    expect(textCell("Ayşe Yılmaz")).toBe("Ayşe Yılmaz");
  });

  it("HP-S1-19: an IBAN is checked by its checksum before it goes to a bank", () => {
    expect(ibanChecksumHolds("TR330006100519786457841326")).toBe(true);
    expect(ibanChecksumHolds("DE89370400440532013000")).toBe(true);
    expect(ibanChecksumHolds("TR330006100519786457841327")).toBe(false);
  });
});
