/**
 * The parts of food and beverage that need no database (ADR 0077).
 *
 * The same figures are asserted against the database in
 * tests/database/food_and_beverage.test.sql, so a screen's preview and the
 * stored order cannot drift: FB-S4-07/08/09 and FB-S5-04/05 use the numbers
 * below.
 */
import { describe, expect, it } from "vitest";
import {
  allocateDiscount,
  FoodAndBeverageInputError,
  FoodAndBeverageRefusedError,
  KITCHEN_STATIONS,
  lineTax,
  lineTotal,
  MEAL_PLAN_TYPES,
  MEALS,
  MENU_CATEGORIES,
  orderFigures,
  OUTLET_TYPES,
  SERVICE_CONTEXTS,
} from "../../packages/ranza/food-and-beverage/src";
import * as screen from "../../apps/operator-workspace/src/features/food-and-beverage/vocabulary";
import { refusal } from "../../packages/ranza/food-and-beverage/src/refusals";

describe("line tax, half up on integers", () => {
  it("adds the tax on top of an exclusive price", () => {
    expect(
      lineTax({ chargedMinor: 23000n, rateBps: 1000, inclusive: false }),
    ).toBe(2300n);
  });

  it("finds the tax inside an inclusive price", () => {
    expect(
      lineTax({ chargedMinor: 2000n, rateBps: 1000, inclusive: true }),
    ).toBe(182n);
  });

  it("rounds a half up, not to even", () => {
    expect(lineTax({ chargedMinor: 5n, rateBps: 1000, inclusive: false })).toBe(
      1n,
    );
    expect(
      lineTax({ chargedMinor: 15n, rateBps: 1000, inclusive: false }),
    ).toBe(2n);
  });

  it("charges no tax on a free line or at no rate", () => {
    expect(lineTax({ chargedMinor: 0n, rateBps: 1000, inclusive: true })).toBe(
      0n,
    );
    expect(lineTax({ chargedMinor: 900n, rateBps: 0, inclusive: false })).toBe(
      0n,
    );
  });

  it("stays exact where a double would not", () => {
    const big = 1_000_000_000_000n;
    expect(
      lineTax({ chargedMinor: big, rateBps: 10000, inclusive: false }),
    ).toBe(big);
  });
});

describe("a line", () => {
  it("is portions times the price and its modifiers", () => {
    expect(lineTotal(10000n, 1500n, 2)).toBe(23000n);
  });
});

describe("sharing a discount", () => {
  it("adds up to the discount exactly, the odd unit going to the largest fraction", () => {
    expect(allocateDiscount([10000n, 500n, 2000n], 1001n)).toEqual([
      801n,
      40n,
      160n,
    ]);
  });

  it("shares nothing when there is nothing to share or nothing to share it over", () => {
    expect(allocateDiscount([100n, 200n], 0n)).toEqual([0n, 0n]);
    expect(allocateDiscount([], 10n)).toEqual([]);
    expect(allocateDiscount([0n, 0n], 10n)).toEqual([0n, 0n]);
  });

  it("gives a tie to the earlier line", () => {
    expect(allocateDiscount([100n, 100n, 100n], 1n)).toEqual([1n, 0n, 0n]);
  });

  it("takes the whole of a line when the discount is the whole order", () => {
    expect(allocateDiscount([300n, 700n], 1000n)).toEqual([300n, 700n]);
  });

  it("never loses a unit, whatever the lines", () => {
    for (const discount of [1n, 7n, 99n, 1000n, 4321n]) {
      const shares = allocateDiscount([1234n, 777n, 5n, 4000n, 1n], discount);
      expect(shares.reduce((sum, share) => sum + share, 0n)).toBe(discount);
    }
  });
});

describe("an order's figures", () => {
  it("raises what is owed only by the tax added on top", () => {
    const figures = orderFigures([
      {
        totalMinor: 23000n,
        discountMinor: 0n,
        rateBps: 1000,
        inclusive: false,
      },
      { totalMinor: 2000n, discountMinor: 0n, rateBps: 1000, inclusive: true },
    ]);
    expect(figures).toEqual({
      subtotalMinor: 25000n,
      discountMinor: 0n,
      taxMinor: 2482n,
      totalMinor: 27300n,
    });
  });

  it("taxes what is charged after the discount", () => {
    const shares = allocateDiscount([10000n, 500n, 2000n], 1001n);
    const figures = orderFigures(
      [
        { totalMinor: 10000n, rateBps: 1000, inclusive: false },
        { totalMinor: 500n, rateBps: 0, inclusive: true },
        { totalMinor: 2000n, rateBps: 1000, inclusive: true },
      ].map((line, index) => ({ ...line, discountMinor: shares[index]! })),
    );
    expect(figures.totalMinor).toBe(12419n);
    expect(figures.taxMinor).toBe(1087n);
  });
});

describe("what the database says, in this module's words", () => {
  const raised = (code: string) => ({
    meta: { driverAdapterError: { cause: { code } } },
  });

  it("names each food and beverage refusal", () => {
    expect(refusal(raised("42501"))).toMatchObject({ reason: "not_permitted" });
    expect(refusal(raised("RZN03"))).toMatchObject({ reason: "order_final" });
    expect(refusal(raised("RZN06"))).toMatchObject({
      reason: "folio_unusable",
    });
    expect(refusal(raised("RZN08"))).toMatchObject({
      reason: "meal_not_included",
    });
    expect(refusal(raised("RZI01"))).toMatchObject({
      reason: "insufficient_stock",
    });
    expect(refusal(raised("23505"))).toMatchObject({
      reason: "already_exists",
    });
  });

  it("names the inputs that cannot be used", () => {
    expect(refusal(raised("RZN02"))).toBeInstanceOf(FoodAndBeverageInputError);
    expect(refusal({ message: "check violation 23514" })).toMatchObject({
      field: "value",
    });
  });

  it("rethrows what it does not know, unchanged", () => {
    const unknown = new Error("connection reset");
    expect(refusal(unknown)).toBe(unknown);
  });

  it("answers its own errors as they are", () => {
    const own = new FoodAndBeverageRefusedError("order_final");
    expect(refusal(own)).toBe(own);
  });
});

describe("the screen's lists are the module's lists", () => {
  // A client file may take no values from a package, so the screen keeps its
  // own copy of each list; this is what stops the copy drifting.
  it.each([
    ["outlet types", screen.OUTLET_TYPES, OUTLET_TYPES],
    ["menu categories", screen.MENU_CATEGORIES, MENU_CATEGORIES],
    ["kitchen stations", screen.KITCHEN_STATIONS, KITCHEN_STATIONS],
    ["service contexts", screen.SERVICE_CONTEXTS, SERVICE_CONTEXTS],
    ["meals", screen.MEALS, MEALS],
    ["meal plan types", screen.MEAL_PLAN_TYPES, MEAL_PLAN_TYPES],
  ] as const)("%s", (_name, onScreen, inModule) => {
    expect([...onScreen]).toEqual([...inModule]);
  });
});
