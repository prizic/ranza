/**
 * The stay quote in integers, the restrictions on it and the calendar feed it
 * can be fed by (ADR 0084). The same cases are put to the database's own
 * function in tests/integration/payments-and-distribution.test.ts, so the two
 * are held to one answer.
 */
import { describe, expect, it } from "vitest";
import {
  calculateStayQuote,
  isoWeekday,
  parseIcalBookings,
  type QuoteInput,
} from "../../packages/ranza/distribution/src";

const base = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  currency: "TRY",
  baseMinor: 100000n,
  planAdjustmentBps: 0,
  planActive: true,
  unitType: "room",
  checkIn: "2030-06-07",
  checkOut: "2030-06-08",
  rules: [],
  restrictions: [],
  ...over,
});

const rule = (
  over: Partial<QuoteInput["rules"][number]> = {},
): QuoteInput["rules"][number] => ({
  id: "rule-a",
  name: "Rule",
  unitType: null,
  startsOn: "2030-01-01",
  endsOn: "2030-12-31",
  daysOfWeek: null,
  ruleKind: "delta_minor",
  valueAmount: "0",
  priority: 100,
  isActive: true,
  ...over,
});

const restriction = (
  over: Partial<QuoteInput["restrictions"][number]> = {},
): QuoteInput["restrictions"][number] => ({
  unitType: null,
  startsOn: "2030-01-01",
  endsOn: "2030-12-31",
  stopSell: false,
  minStayNights: null,
  maxStayNights: null,
  closedToArrival: false,
  closedToDeparture: false,
  ...over,
});

const total = (input: QuoteInput) => calculateStayQuote(input).totalMinor;

describe("the plan's basis points", () => {
  it("adds and takes off exactly", () => {
    expect(total(base({ planAdjustmentBps: 1500 }))).toBe("115000");
    expect(total(base({ planAdjustmentBps: -1000 }))).toBe("90000");
  });

  it("rounds a half up: ten per cent off 15 is 14, off 5 is 5, and 15 per cent on 3 is 3", () => {
    expect(total(base({ baseMinor: 15n, planAdjustmentBps: -1000 }))).toBe(
      "14",
    );
    expect(total(base({ baseMinor: 5n, planAdjustmentBps: -1000 }))).toBe("5");
    expect(total(base({ baseMinor: 3n, planAdjustmentBps: 1500 }))).toBe("3");
    expect(total(base({ baseMinor: 10n, planAdjustmentBps: 1500 }))).toBe("12");
  });

  it("is exact on amounts a float would lose", () => {
    expect(
      total(base({ baseMinor: 9_007_199_254_740_993n, planAdjustmentBps: 0 })),
    ).toBe("9007199254740993");
  });
});

describe("rules", () => {
  it("a weekend rule hits Friday and Saturday (ISO 5 and 6) and not Sunday", () => {
    const quote = calculateStayQuote(
      base({
        checkIn: "2030-06-07",
        checkOut: "2030-06-10",
        rules: [rule({ daysOfWeek: [5, 6], valueAmount: "20000" })],
      }),
    );
    expect(quote.nights.map((n) => n.amountMinor)).toEqual([
      "120000",
      "120000",
      "100000",
    ]);
    expect(isoWeekday("2030-06-09")).toBe(7);
  });

  it("the higher priority wins, then the rule naming the unit type, then the lower id", () => {
    const night = (rules: QuoteInput["rules"]) =>
      calculateStayQuote(base({ rules })).nights[0]?.ruleId;
    expect(
      night([
        rule({ id: "a", priority: 100 }),
        rule({ id: "b", priority: 200 }),
      ]),
    ).toBe("b");
    expect(
      night([rule({ id: "a" }), rule({ id: "b", unitType: "room" })]),
    ).toBe("b");
    expect(night([rule({ id: "z" }), rule({ id: "m" })])).toBe("m");
  });

  it("an override replaces the plan figure; a percentage is basis points on it, half up", () => {
    expect(
      total(
        base({
          rules: [rule({ ruleKind: "override_minor", valueAmount: "99900" })],
        }),
      ),
    ).toBe("99900");
    expect(
      total(
        base({
          baseMinor: 15n,
          rules: [rule({ ruleKind: "percent_bps", valueAmount: "-1000" })],
        }),
      ),
    ).toBe("14");
  });

  it("ignores an inactive rule, another unit type and a date outside its season", () => {
    expect(
      total(base({ rules: [rule({ isActive: false, valueAmount: "1" })] })),
    ).toBe("100000");
    expect(
      total(base({ rules: [rule({ unitType: "suite", valueAmount: "1" })] })),
    ).toBe("100000");
    expect(
      total(
        base({
          rules: [
            rule({
              startsOn: "2030-07-01",
              endsOn: "2030-07-31",
              valueAmount: "1",
            }),
          ],
        }),
      ),
    ).toBe("100000");
  });

  it("reports a night taken below nothing", () => {
    const quote = calculateStayQuote(
      base({ rules: [rule({ valueAmount: "-999999" })] }),
    );
    expect(quote.violations.map((v) => v.code)).toContain("negative_rate");
    expect(quote.bookable).toBe(false);
  });
});

describe("no price", () => {
  it("is no price, never zero", () => {
    const quote = calculateStayQuote(base({ baseMinor: null }));
    expect(quote.totalMinor).toBeNull();
    expect(quote.violations).toEqual([{ code: "no_base_rate" }]);
    expect(quote.nights[0]?.amountMinor).toBeNull();
  });

  it("is a refusal of a stay with no nights or more than a year", () => {
    expect(() => calculateStayQuote(base({ checkOut: "2030-06-07" }))).toThrow(
      RangeError,
    );
    expect(() => calculateStayQuote(base({ checkOut: "2031-06-09" }))).toThrow(
      RangeError,
    );
  });
});

describe("restrictions", () => {
  it("a stop-sell is reported with the night it is on", () => {
    const quote = calculateStayQuote(
      base({
        checkIn: "2030-06-06",
        checkOut: "2030-06-09",
        restrictions: [
          restriction({
            startsOn: "2030-06-07",
            endsOn: "2030-06-07",
            stopSell: true,
          }),
        ],
      }),
    );
    expect(quote.violations).toEqual([
      { code: "stop_sell", date: "2030-06-07" },
    ]);
  });

  it("minimum and maximum stay and closed to arrival are judged on the day of arrival", () => {
    const restrictions = [
      restriction({
        startsOn: "2030-06-07",
        endsOn: "2030-06-10",
        minStayNights: 3,
        maxStayNights: 5,
        closedToArrival: true,
      }),
    ];
    const codes = (checkIn: string, checkOut: string) =>
      calculateStayQuote(base({ checkIn, checkOut, restrictions }))
        .violations.map((v) => v.code)
        .sort();
    expect(codes("2030-06-07", "2030-06-09")).toEqual([
      "closed_to_arrival",
      "min_stay",
    ]);
    expect(codes("2030-06-11", "2030-06-20")).toEqual([]);
    expect(codes("2030-06-07", "2030-06-14")).toEqual([
      "closed_to_arrival",
      "max_stay",
    ]);
  });

  it("closed to departure is judged on the day of departure", () => {
    const quote = calculateStayQuote(
      base({
        checkOut: "2030-06-08",
        restrictions: [
          restriction({
            startsOn: "2030-06-08",
            endsOn: "2030-06-08",
            closedToDeparture: true,
          }),
        ],
      }),
    );
    expect(quote.violations).toEqual([
      { code: "closed_to_departure", date: "2030-06-08" },
    ]);
  });

  it("an inactive plan is reported but still priced", () => {
    const quote = calculateStayQuote(base({ planActive: false }));
    expect(quote.violations).toEqual([{ code: "plan_inactive" }]);
    expect(quote.totalMinor).toBe("100000");
  });
});

describe("calendar feed", () => {
  const FEED = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT",
    "UID:abc-1@channel",
    "DTSTART;VALUE=DATE:20300610",
    "DTEND;VALUE=DATE:20300613",
    "SUMMARY:Ayse Demir",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:blocked-2",
    "DTSTART:20300701T000000Z",
    "DTEND:20300703T000000Z",
    "SUMMARY:Not available",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:cancelled-3",
    "DTSTART;VALUE=DATE:20300801",
    "DTEND;VALUE=DATE:20300803",
    "STATUS:CANCELLED",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:backwards-4",
    "DTSTART;VALUE=DATE:20300805",
    "DTEND;VALUE=DATE:20300804",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  it("reads dates and a name, calls a block by no name, and drops a cancelled or backwards event", () => {
    expect(parseIcalBookings(FEED)).toEqual([
      {
        externalBookingId: "abc-1@channel",
        startsOn: "2030-06-10",
        endsOn: "2030-06-13",
        guestName: "Ayse Demir",
        guestEmail: null,
        guestPhone: null,
      },
      {
        externalBookingId: "blocked-2",
        startsOn: "2030-07-01",
        endsOn: "2030-07-03",
        guestName: "Channel guest",
        guestEmail: null,
        guestPhone: null,
      },
    ]);
  });

  it("unfolds long lines and reads an empty feed as nothing", () => {
    const folded =
      "BEGIN:VEVENT\nUID:long\nDTSTART;VALUE=DATE:20300610\nDTEND;VALUE=DATE:20300612\nSUMMARY:Maria\n  Lopez\nEND:VEVENT";
    expect(parseIcalBookings(folded)[0]?.guestName).toBe("Maria Lopez");
    expect(parseIcalBookings("")).toEqual([]);
  });
});
