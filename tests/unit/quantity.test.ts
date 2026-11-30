import { describe, expect, it } from "vitest";
import { parseDecimal } from "../../apps/operator-workspace/src/lib/amount";
import {
  formatQuantity,
  toMilli,
  toTypedQuantity,
} from "../../apps/operator-workspace/src/lib/quantity";

/**
 * A stock quantity is whole milli-units: 12.5 kg is 12500, typed and shown with
 * at most three decimals and never through a float on the way to the ledger.
 */
describe("toMilli", () => {
  it.each([
    ["12", 12000],
    ["12.5", 12500],
    ["12,5", 12500],
    ["0.001", 1],
    ["0", 0],
    [" 7.250 ", 7250],
    ["٢٫٥", 2500],
  ])("reads %j as %i", (typed, milli) => {
    expect(toMilli(typed)).toBe(milli);
  });

  it.each(["", "abc", "1.2345", "-3", "1e3", "1..2"])("refuses %j", (typed) => {
    expect(toMilli(typed)).toBeNull();
  });

  it("does not pass through a float: 0.1 plus 0.2 is exactly 300", () => {
    expect((toMilli("0.1") ?? 0) + (toMilli("0.2") ?? 0)).toBe(300);
  });
});

describe("toTypedQuantity", () => {
  it.each([
    [12500, "12.5"],
    [12000, "12"],
    [1, "0.001"],
    [0, "0"],
    [-2500, "-2.5"],
    [1234567, "1234.567"],
  ])("writes %i as %j", (milli, typed) => {
    expect(toTypedQuantity(milli)).toBe(typed);
  });

  it("round-trips through toMilli for every quantity that has a typed form", () => {
    for (const milli of [0, 1, 10, 100, 999, 1000, 12500, 987654321]) {
      expect(toMilli(toTypedQuantity(milli))).toBe(milli);
    }
  });
});

describe("formatQuantity", () => {
  it("drops trailing zeros and keeps three decimals at most", () => {
    expect(formatQuantity(12500, "en")).toBe("12.5");
    expect(formatQuantity(12000, "en")).toBe("12");
    expect(formatQuantity(1, "en")).toBe("0.001");
  });

  it("uses the language's own separators", () => {
    expect(formatQuantity(12500, "tr")).toBe("12,5");
  });
});

describe("parseDecimal", () => {
  it("reads a typed number at any number of places", () => {
    expect(parseDecimal("1.5", 1)).toEqual({ ok: true, minor: 15 });
    expect(parseDecimal("1.5", 0)).toMatchObject({ ok: false });
    expect(parseDecimal("12", 3)).toEqual({ ok: true, minor: 12000 });
  });
});
