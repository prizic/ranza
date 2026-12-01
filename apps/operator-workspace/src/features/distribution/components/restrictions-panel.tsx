import { getTranslations } from "next-intl/server";
import type { SupportedLocale } from "@ranza/i18n";
import type { RatePlanRow, RestrictionRow } from "@ranza/distribution";
import { EmptyState } from "@ranza/ui";
import {
  RemoveRestrictionButton,
  RestrictionDialog,
} from "./restriction-dialogs";

/** Stop-sell, minimum and maximum stay, closed to arrival or departure, by date range (ADR 0084). */
export async function RestrictionsPanel({
  locale,
  mayManage,
  plans,
  propertyId,
  restrictions,
}: {
  locale: SupportedLocale;
  mayManage: boolean;
  plans: readonly RatePlanRow[];
  propertyId: string;
  restrictions: readonly RestrictionRow[];
}) {
  const t = await getTranslations("distributionScreen");

  const effects = (row: RestrictionRow): string[] =>
    [
      row.stopSell ? t("restrictions.stopSell") : null,
      row.minStayNights !== null
        ? t("restrictions.minStay", { count: row.minStayNights })
        : null,
      row.maxStayNights !== null
        ? t("restrictions.maxStay", { count: row.maxStayNights })
        : null,
      row.closedToArrival ? t("restrictions.closedToArrival") : null,
      row.closedToDeparture ? t("restrictions.closedToDeparture") : null,
    ].filter((effect): effect is string => effect !== null);

  return (
    <section aria-labelledby="restrictions-title" className="mt-6 grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold" id="restrictions-title">
            {t("restrictions.title")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("restrictions.hint")}
          </p>
        </div>
        {mayManage ? (
          <RestrictionDialog
            locale={locale}
            plans={plans}
            propertyId={propertyId}
            restriction={null}
          />
        ) : null}
      </div>

      {restrictions.length === 0 ? (
        <EmptyState
          description={t("restrictions.emptyDescription")}
          title={t("restrictions.emptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-start font-medium">
                  {t("restrictions.columns.dates")}
                </th>
                <th className="px-4 py-2 text-start font-medium">
                  {t("restrictions.columns.applies")}
                </th>
                <th className="px-4 py-2 text-start font-medium">
                  {t("restrictions.columns.rules")}
                </th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {restrictions.map((row) => (
                <tr className="border-t" key={row.id}>
                  <td className="px-4 py-2 tabular-nums">
                    {row.startsOn} → {row.endsOn}
                  </td>
                  <td className="px-4 py-2">
                    {row.ratePlanId
                      ? (plans.find((plan) => plan.id === row.ratePlanId)
                          ?.name ?? "—")
                      : t("restrictions.allPlans")}
                    {" · "}
                    {row.unitType
                      ? t(`unitTypes.${row.unitType}`)
                      : t("restrictions.allUnits")}
                  </td>
                  <td className="px-4 py-2">{effects(row).join(" · ")}</td>
                  <td className="px-4 py-2 text-end">
                    {mayManage ? (
                      <span className="inline-flex items-center gap-1">
                        <RestrictionDialog
                          locale={locale}
                          plans={plans}
                          propertyId={propertyId}
                          restriction={row}
                        />
                        <RemoveRestrictionButton
                          locale={locale}
                          restrictionId={row.id}
                        />
                      </span>
                    ) : null}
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
