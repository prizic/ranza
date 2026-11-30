import { describe, expect, it, vi } from "vitest";
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({}),
}));

import {
  buildCrossModuleReport,
  categoryRevenueOf,
  type CrossModulePorts,
  type CrossModuleReport,
} from "../../apps/operator-workspace/src/server/analytics-cross-module";
import {
  analyticsCsv,
  csvCell,
} from "../../apps/operator-workspace/src/server/analytics-csv";
import {
  percentChange,
  pointChange,
} from "../../apps/operator-workspace/src/server/analytics-months";
import type { Reader } from "../../apps/operator-workspace/src/server/analytics-engine";
import type { MonthReport } from "../../apps/operator-workspace/src/server/analytics";

const gateRow = (open: boolean) => ({
  organizationId: "00000000-0000-4000-8000-000000000001",
  timezone: "Europe/Istanbul",
  maintenance: open,
  feedback: open,
  accounts: open,
});

/** A transaction that answers the gate query and refuses every other. */
function gateOnly(open: boolean): { tx: Reader; queries: () => number } {
  let count = 0;
  const tx = {
    $queryRaw: async () => {
      count += 1;
      if (count > 1) throw new Error("a gated read ran");
      return [gateRow(open)];
    },
  } as unknown as Reader;
  return { tx, queries: () => count };
}

function ports(over: Partial<CrossModulePorts> = {}): CrossModulePorts {
  return {
    housekeepingBoard: async () => ({ rooms: [] }),
    hrPayroll: async () => null,
    hrHeadcount: async () => 12,
    ...over,
  };
}

const report = {
  propertyId: "00000000-0000-4000-8000-0000000000aa",
  currency: "TRY",
  mayReadMoney: false,
  today: "2026-11-10",
  daysWaiting: 0,
  mayCloseDay: false,
  days: [],
  figures: null,
  month: "2026-11",
} as unknown as MonthReport;

const period = { start: "2026-11-01", end: "2026-11-30" };

describe("year over year, exactly", () => {
  it("is the change from the prior as a tenth of a percent", () => {
    expect(percentChange(115_000, 100_000)).toBe(15);
    expect(percentChange(84_321, 100_000)).toBe(-15.7);
  });

  it("is a dash, not zero or infinity, where there is nothing to change from", () => {
    expect(percentChange(5_000, 0)).toBeNull();
    expect(percentChange(5_000, null)).toBeNull();
    expect(percentChange(null, 5_000)).toBeNull();
  });

  it("measures occupancy in points, not percent of a percent", () => {
    expect(pointChange(72.5, 60)).toBe(12.5);
    expect(pointChange(null, 60)).toBeNull();
  });
});

describe("revenue by category", () => {
  const categories = new Map([
    [
      "2026-11-01",
      new Map([
        ["room", 10_000],
        ["minibar", 1_500],
      ]),
    ],
    [
      "2026-11-02",
      new Map([
        ["room", 9_000],
        ["minibar", -500],
      ]),
    ],
    ["2026-11-03", new Map([["room", 99_999]])],
  ]);

  it("adds up to the revenue it is a breakdown of, over the closed days only", () => {
    const closed = new Set(["2026-11-01", "2026-11-02"]);
    const revenue = categoryRevenueOf(closed, categories, 20_000, "TRY");
    expect(revenue.totalMinor).toBe(20_000);
    expect(revenue.reconciles).toBe(true);
    expect(revenue.rows).toEqual([
      { category: "room", netMinor: 19_000 },
      { category: "minibar", netMinor: 1_000 },
    ]);
  });

  it("says so when the categories and the revenue disagree", () => {
    const revenue = categoryRevenueOf(
      new Set(["2026-11-01"]),
      categories,
      12_000,
      "TRY",
    );
    expect(revenue.reconciles).toBe(false);
  });

  it("leaves out a category that nets to nothing", () => {
    const flat = new Map([["2026-11-01", new Map([["parking", 0]])]]);
    expect(
      categoryRevenueOf(new Set(["2026-11-01"]), flat, 0, "TRY").rows,
    ).toEqual([]);
  });
});

describe("permission masking: absent, never zero", () => {
  it("reads nothing a viewer is gated from, and says denied", async () => {
    const { tx, queries } = gateOnly(false);
    const housekeepingBoard = vi.fn(async () => ({ rooms: [] }));
    const result = await buildCrossModuleReport(
      tx,
      ports({ housekeepingBoard }),
      { report, period, month: "2026-11" },
    );
    expect(queries()).toBe(1);
    expect(result.revenueByCategory).toEqual({ ok: false, reason: "denied" });
    expect(result.outOfOrder).toEqual({ ok: false, reason: "denied" });
    expect(result.feedback).toEqual({ ok: false, reason: "denied" });
    expect(result.mix).toEqual({ ok: false, reason: "denied" });
    expect(result.readiness).toEqual({ ok: false, reason: "denied" });
    expect(result.hr).toEqual({ ok: false, reason: "denied" });
  });

  it("has no people figure for a trailing window, not a made-up one", async () => {
    const { tx } = gateOnly(false);
    const result = await buildCrossModuleReport(tx, ports(), {
      report,
      period,
      month: null,
    });
    expect(result.hr).toBeNull();
  });

  it("shows a payroll that is not approved as not approved, never as a sum", async () => {
    const { tx } = gateOnly(false);
    const result = await buildCrossModuleReport(
      tx,
      ports({
        hrPayroll: async () =>
          ({
            status: "draft",
            currency: "TRY",
            totalGrossMinor: 9_999_00,
          }) as never,
      }),
      { report, period, month: "2026-11" },
    );
    expect(result.hr).toEqual({
      ok: true,
      value: { headcount: 12, payroll: null },
    });
  });

  it("answers failed, and records it, when a read breaks", async () => {
    const { tx } = gateOnly(false);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await buildCrossModuleReport(
      tx,
      ports({
        housekeepingBoard: async () => {
          throw new Error("board unavailable");
        },
      }),
      { report, period, month: null },
    );
    expect(result.readiness).toEqual({ ok: false, reason: "failed" });
    expect(logged).toHaveBeenCalledWith(
      "analytics.cross_module.readiness_failed",
      expect.objectContaining({ propertyId: report.propertyId }),
    );
    logged.mockRestore();
  });

  it("counts rooms by what the board says, an out-of-service room not as dirty", async () => {
    const { tx } = gateOnly(false);
    const result = await buildCrossModuleReport(
      tx,
      ports({
        housekeepingBoard: async () => ({
          rooms: [
            {
              outOfService: false,
              inHouse: false,
              status: "clean",
              ready: true,
            },
            {
              outOfService: false,
              inHouse: false,
              status: "dirty",
              ready: false,
            },
            {
              outOfService: false,
              inHouse: true,
              status: "dirty",
              ready: false,
            },
            {
              outOfService: true,
              inHouse: false,
              status: "dirty",
              ready: false,
            },
          ],
        }),
      }),
      { report, period, month: null },
    );
    expect(result.readiness).toEqual({
      ok: true,
      value: {
        inService: 3,
        ready: 1,
        awaitingInspection: 0,
        dirty: 1,
        occupied: 1,
        outOfService: 1,
      },
    });
  });
});

describe("the CSV", () => {
  it("neutralises a text cell a spreadsheet would read as a formula", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    for (const lead of ["+", "-", "@", "\t", "\r"]) {
      expect(csvCell(`${lead}1`).replace(/^"/, "")).toMatch(/^'/);
    }
  });

  it("keeps a negative amount a number", () => {
    expect(csvCell(-500)).toBe("-500");
  });

  it("quotes commas, quotes and line breaks and leaves a plain word alone", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell(null)).toBe("");
  });

  it("holds a masked figure as an empty cell marked not_available", () => {
    const denied = { ok: false, reason: "denied" } as const;
    const cross: CrossModuleReport = {
      revenueByCategory: denied,
      outOfOrder: denied,
      readiness: denied,
      feedback: { ok: false, reason: "failed" },
      mix: denied,
      hr: null,
    };
    const csv = analyticsCsv(
      {
        ...report,
        figures: {
          occupancyPercent: 50,
          roomRevenue: { netMinor: 1 },
          otherRevenueMinor: 1,
          totalRevenueMinor: 1,
          adrMinor: 1,
          revParMinor: 1,
          collectedMinor: 1,
        },
      } as never,
      cross,
    );
    const lines = csv.trim().split("\r\n");
    expect(lines).toContain("headline,total_revenue_minor,,,not_available");
    expect(lines).toContain("headline,occupancy_percent,50,,ok");
    expect(lines).toContain("feedback,all,,,failed");
    expect(lines).toContain("revenue_by_category,all,,,not_available");
    expect(lines.some((line) => /,0,/.test(line))).toBe(false);
  });
});
