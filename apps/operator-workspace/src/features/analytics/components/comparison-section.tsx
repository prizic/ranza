"use client";

import { useTranslations } from "next-intl";
import { formatNumber, type SupportedLocale } from "@ranza/i18n";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import type {
  FigureChanges,
  Figures,
  PriorMonth,
  PriorWindow,
} from "../../../server/analytics";
import {
  formatMinorMoney,
  formatMonthTitle,
  formatPercentValue,
} from "../format";

type Row = {
  key:
    | "occupancy"
    | "roomRevenue"
    | "otherRevenue"
    | "totalRevenue"
    | "adr"
    | "revPar"
    | "collected";
  then: string;
  now: string;
  /** Percent of the prior, or points for occupancy; null where it reads as a dash. */
  change: number | null;
  unit: "percent" | "points";
};

/** A signed change with one decimal, exactly as the engine rounded it. */
function signed(value: number, locale: SupportedLocale): string {
  return formatNumber(value, locale, {
    signDisplay: "exceptZero",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function rowsOf(
  now: Figures,
  then: Figures,
  changes: FigureChanges,
  currency: string,
  locale: SupportedLocale,
  mayReadMoney: boolean,
): Row[] {
  const percent = (value: number | null) =>
    value === null ? "—" : formatPercentValue(value, locale);
  const money = (value: number | null) =>
    formatMinorMoney(value, currency, locale);
  const rows: Row[] = [
    {
      key: "occupancy",
      then: percent(then.occupancyPercent),
      now: percent(now.occupancyPercent),
      change: changes.occupancyPoints,
      unit: "points",
    },
  ];
  if (!mayReadMoney) return rows;
  return [
    ...rows,
    {
      key: "roomRevenue",
      then: money(then.roomRevenue?.netMinor ?? null),
      now: money(now.roomRevenue?.netMinor ?? null),
      change: changes.roomRevenuePercent,
      unit: "percent",
    },
    {
      key: "otherRevenue",
      then: money(then.otherRevenueMinor),
      now: money(now.otherRevenueMinor),
      change: changes.otherRevenuePercent,
      unit: "percent",
    },
    {
      key: "totalRevenue",
      then: money(then.totalRevenueMinor),
      now: money(now.totalRevenueMinor),
      change: changes.totalRevenuePercent,
      unit: "percent",
    },
    {
      key: "adr",
      then: money(then.adrMinor),
      now: money(now.adrMinor),
      change: changes.adrPercent,
      unit: "percent",
    },
    {
      key: "revPar",
      then: money(then.revParMinor),
      now: money(now.revParMinor),
      change: changes.revParPercent,
      unit: "percent",
    },
    {
      key: "collected",
      then: money(then.collectedMinor),
      now: money(now.collectedMinor),
      change: changes.collectedPercent,
      unit: "percent",
    },
  ];
}

/**
 * The period beside the same one a year earlier (a month) or the stretch of the
 * same length before it (a window), with each change exact and a dash where
 * there is nothing to change from.
 *
 * A month that is not over is held against the same first days of the earlier
 * one and says so: ten days of this month against thirty of last year's would
 * call every open month a decline.
 */
export function ComparisonSection({
  currency,
  figures,
  locale,
  mayReadMoney,
  priorWindow = null,
  priorYear = null,
}: {
  currency: string;
  figures: Figures;
  locale: SupportedLocale;
  mayReadMoney: boolean;
  priorWindow?: PriorWindow | null;
  priorYear?: PriorMonth | null;
}) {
  const t = useTranslations("analyticsCrossModule.comparison");
  const compared = priorYear ?? priorWindow;
  if (!compared) return null;

  const days = priorWindow
    ? Math.round(
        (Date.parse(`${priorWindow.endDate}T00:00:00Z`) -
          Date.parse(`${priorWindow.startDate}T00:00:00Z`)) /
          86_400_000,
      ) + 1
    : 0;
  const title = priorYear
    ? t("againstYear", { month: formatMonthTitle(priorYear.month, locale) })
    : t("againstWindow", { days });
  const then = compared.figures;
  const changes = compared.changes;

  return (
    <section aria-labelledby="comparison-heading" className="grid gap-3">
      <div>
        <h2 className="m-0 text-step-1 font-semibold" id="comparison-heading">
          {title}
        </h2>
        {priorYear?.sameElapsedDays && priorYear.comparedDays !== null ? (
          <p className="m-0 text-sm text-muted-foreground">
            {t("sameDays", { count: priorYear.comparedDays })}
          </p>
        ) : null}
      </div>
      {then && changes ? (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("figure")}</TableHead>
                <TableHead className="text-end">{t("then")}</TableHead>
                <TableHead className="text-end">{t("now")}</TableHead>
                <TableHead className="text-end">{t("change")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rowsOf(
                figures,
                then,
                changes,
                currency,
                locale,
                mayReadMoney,
              ).map((row) => (
                <TableRow key={row.key}>
                  <TableCell>{t(row.key)}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {row.then}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {row.now}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {row.change === null
                      ? "—"
                      : row.unit === "points"
                        ? `${signed(row.change, locale)} ${t("points")}`
                        : `${signed(row.change, locale)}%`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">{t("noPrior")}</p>
      )}
    </section>
  );
}
