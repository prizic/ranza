import { getTranslations } from "next-intl/server";
import { formatMoney, formatNumber, type SupportedLocale } from "@ranza/i18n";
import type { ForecastRow } from "@ranza/distribution";
import { EmptyState } from "@ranza/ui";

/**
 * What is on the books for the next 30, 60 and 90 days (ADR 0084). Occupancy,
 * ADR and RevPAR are integer arithmetic done in the database; this only formats
 * them. A Property with nothing to sell has no rate, shown as a dash, not a zero.
 */
export async function ForecastPanel({
  from,
  locale,
  rows,
}: {
  from: string;
  locale: SupportedLocale;
  rows: readonly ForecastRow[];
}) {
  const t = await getTranslations("distributionScreen");
  const money = (minor: string | null, currency: string): string =>
    minor === null
      ? t("forecast.none")
      : formatMoney(Number(minor), currency, locale);
  const empty =
    rows.length === 0 || rows.every((row) => row.availableNights === 0);

  return (
    <section aria-labelledby="forecast-title" className="mt-6 grid gap-4">
      <div className="max-w-2xl">
        <h2 className="text-lg font-semibold" id="forecast-title">
          {t("forecast.title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("forecast.hint", { from })}
        </p>
      </div>
      {empty ? (
        <EmptyState
          description={t("forecast.emptyDescription")}
          title={t("forecast.emptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-start font-medium">
                  {t("forecast.columns.horizon")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("forecast.columns.available")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("forecast.columns.booked")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("forecast.columns.occupancy")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("forecast.columns.adr")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("forecast.columns.revpar")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("forecast.columns.revenue")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr className="border-t" key={row.horizonDays}>
                  <td className="px-4 py-2 font-medium">
                    {t("forecast.days", { count: row.horizonDays })}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {formatNumber(row.availableNights, locale)}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {formatNumber(row.bookedNights, locale)}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {formatNumber(row.occupancyBps / 100, locale, {
                      maximumFractionDigits: 1,
                    })}
                    %
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {money(row.adrMinor, row.currency)}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {money(row.revparMinor, row.currency)}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {money(row.revenueMinor, row.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
