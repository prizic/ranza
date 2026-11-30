import type { MonthReport, WindowReport } from "./analytics";
import type { CrossModuleReport, Reading } from "./analytics-cross-module";

/**
 * An analytics report as CSV, for the viewer who was given it and nobody else.
 *
 * The route builds this from the same reports the screen reads, through the
 * same gates, so the file holds no figure the screen would not show. A figure
 * the viewer may not read has its place in the file with an empty value and
 * the word `not_available` (or `failed`), never a zero: a spreadsheet sums an
 * empty cell as nothing and a zero as a measurement.
 *
 * Amounts are whole minor units of the Property's currency, as the database
 * holds them; rates are tenths or hundredths as the report states.
 */

export type Cell = string | number | null;

/** The characters a spreadsheet reads as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One cell, quoted for CSV. A text cell that would open as a formula is
 * prefixed with an apostrophe so the sheet shows it as text (OWASP, CSV
 * injection). A number is whole digits written by this code and is never
 * text from somebody else, so a negative amount keeps its sign and stays a
 * number.
 */
export function csvCell(value: Cell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csvLine(cells: readonly Cell[]): string {
  return cells.map(csvCell).join(",");
}

type Row = readonly [
  section: string,
  key: string,
  value: Cell,
  currency: Cell,
  status: string,
];

function reading<T>(
  section: string,
  value: Reading<T>,
  rows: (value: T) => readonly [key: string, value: Cell, currency?: Cell][],
  keyWhenAbsent: string,
): Row[] {
  if (!value.ok) {
    return [
      [
        section,
        keyWhenAbsent,
        null,
        null,
        value.reason === "denied" ? "not_available" : "failed",
      ],
    ];
  }
  return rows(value.value).map(
    ([key, amount, currency = null]) =>
      [section, key, amount, currency, "ok"] as const,
  );
}

export function analyticsCsv(
  report: MonthReport | WindowReport,
  cross: CrossModuleReport,
): string {
  const rows: Row[] = [];
  const { figures, currency, mayReadMoney } = report;
  if (figures) {
    rows.push([
      "headline",
      "occupancy_percent",
      figures.occupancyPercent,
      null,
      "ok",
    ]);
    const money: [string, number | null][] = [
      ["room_revenue_minor", figures.roomRevenue?.netMinor ?? null],
      ["other_revenue_minor", figures.otherRevenueMinor],
      ["total_revenue_minor", figures.totalRevenueMinor],
      ["adr_minor", figures.adrMinor],
      ["revpar_minor", figures.revParMinor],
      ["collected_minor", figures.collectedMinor],
    ];
    for (const [key, value] of money) {
      rows.push(
        mayReadMoney
          ? ["headline", key, value, currency, "ok"]
          : ["headline", key, null, null, "not_available"],
      );
    }
  }
  rows.push(
    ...reading(
      "revenue_by_category",
      cross.revenueByCategory,
      (value) => [
        ...value.rows.map(
          (row) =>
            [row.category, row.netMinor, value.currency] as [
              string,
              number,
              string,
            ],
        ),
        ["total", value.totalMinor, value.currency] as [string, number, string],
      ],
      "all",
    ),
    ...reading(
      "out_of_order",
      cross.outOfOrder,
      (value) => [
        ["nights", value.nights],
        ["holds_started", value.holdsStarted],
        ["rooms_out_now", value.outNow],
      ],
      "all",
    ),
    ...reading(
      "readiness_now",
      cross.readiness,
      (value) => Object.entries(value),
      "all",
    ),
    ...reading(
      "feedback",
      cross.feedback,
      (value) => [
        ["count", value.count],
        ["answered", value.answered],
        ["average_tenths", value.averageTenths],
      ],
      "all",
    ),
    ...reading(
      "arrival_mix",
      cross.mix,
      (value) => [["total", value.total], ...Object.entries(value.byClass)],
      "all",
    ),
  );
  if (cross.hr) {
    rows.push(
      ...reading(
        "people",
        cross.hr,
        (value) => [
          ["headcount", value.headcount],
          [
            "approved_payroll_gross_minor",
            value.payroll?.grossMinor ?? null,
            value.payroll?.currency ?? null,
          ],
        ],
        "all",
      ),
    );
  }
  return `${[csvLine(["section", "key", "value", "currency", "status"]), ...rows.map(csvLine)].join("\r\n")}\r\n`;
}
