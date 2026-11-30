import { describe, expect, it } from "vitest";
import { previewTax } from "../../apps/operator-workspace/src/lib/tax-preview";

describe("previewTax", () => {
  it("rounds an exclusive tax half up", () => {
    // 10% of 0.05 is 0.005, one minor unit once rounded half up.
    expect(previewTax(5, 1000, false)).toEqual({
      netMinor: 5,
      taxMinor: 1,
      totalMinor: 6,
    });
    expect(previewTax(4, 1000, false).taxMinor).toBe(0);
  });

  it("finds the tax inside an inclusive amount and keeps the total", () => {
    // 11.00 at 10% inclusive: 1.00 of tax, 10.00 net.
    expect(previewTax(1100, 1000, true)).toEqual({
      netMinor: 1000,
      taxMinor: 100,
      totalMinor: 1100,
    });
    const split = previewTax(9999, 1800, true);
    expect(split.netMinor + split.taxMinor).toBe(9999);
  });

  it("charges nothing at a zero rate", () => {
    expect(previewTax(12345, 0, false).taxMinor).toBe(0);
    expect(previewTax(12345, 0, true).taxMinor).toBe(0);
  });
});
