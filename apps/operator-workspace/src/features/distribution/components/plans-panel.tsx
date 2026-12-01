import { getTranslations } from "next-intl/server";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import type { RatePlanRow, RateRuleRow } from "@ranza/distribution";
import { CircleCheck, CirclePause } from "lucide-react";
import { EmptyState, StatusBadge } from "@ranza/ui";
import { signedPercent } from "../query";
import { PlanDialog, RuleDialog } from "./plan-dialogs";
import { QuoteCalculator } from "./quote-calculator";

const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/**
 * Rate plans and their seasonal rules, with the live quote calculator beside
 * them so a change is checked where it is made (ADR 0084). A plan or rule is
 * switched off, never deleted; the price history of a booking depends on it.
 */
export async function PlansPanel({
  currency,
  locale,
  mayManage,
  plans,
  propertyId,
  rules,
  today,
  unitTypes,
}: {
  currency: string;
  locale: SupportedLocale;
  mayManage: boolean;
  plans: readonly RatePlanRow[];
  propertyId: string;
  rules: readonly RateRuleRow[];
  today: string;
  unitTypes: readonly string[];
}) {
  const t = await getTranslations("distributionScreen");

  const change = (rule: RateRuleRow): string => {
    if (rule.ruleKind === "percent_bps") {
      return t("plans.percent", {
        percent: signedPercent(Number(rule.valueAmount)),
      });
    }
    const amount = formatMoney(Number(rule.valueAmount), currency, locale);
    return rule.ruleKind === "override_minor"
      ? t("plans.override", { amount })
      : t("plans.delta", { amount });
  };

  const days = (rule: RateRuleRow): string =>
    rule.daysOfWeek === null
      ? t("plans.everyDay")
      : rule.daysOfWeek
          .map((day) => t(`days.${WEEKDAY_KEYS[day - 1] ?? "mon"}`))
          .join(", ");

  return (
    <div className="mt-6 grid gap-6">
      <QuoteCalculator
        locale={locale}
        plans={plans}
        propertyId={propertyId}
        today={today}
        unitTypes={unitTypes}
      />

      <section aria-labelledby="plans-title" className="grid gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold" id="plans-title">
              {t("plans.title")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("plans.hint")}
            </p>
          </div>
          {mayManage ? (
            <PlanDialog locale={locale} plan={null} propertyId={propertyId} />
          ) : null}
        </div>

        {plans.length === 0 ? (
          <EmptyState
            description={t("plans.emptyDescription")}
            title={t("plans.emptyTitle")}
          />
        ) : (
          plans.map((plan) => {
            const planRules = rules.filter(
              (rule) => rule.ratePlanId === plan.id,
            );
            return (
              <article className="rounded-xl border bg-card p-5" key={plan.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">
                      {plan.name}{" "}
                      <span className="font-normal text-muted-foreground">
                        · {plan.code}
                      </span>
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t(`plans.meals.${plan.mealBasis}`)} ·{" "}
                      {t(`plans.policies.${plan.cancellationPolicy}`)} ·{" "}
                      {signedPercent(plan.adjustmentBps)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      icon={plan.isActive ? CircleCheck : CirclePause}
                      label={
                        plan.isActive ? t("plans.active") : t("plans.inactive")
                      }
                      tone={plan.isActive ? "success" : "neutral"}
                    />
                    {mayManage ? (
                      <PlanDialog
                        locale={locale}
                        plan={plan}
                        propertyId={propertyId}
                      />
                    ) : null}
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-medium">
                      {t("plans.rulesTitle", { name: plan.name })}
                    </h4>
                    {mayManage ? (
                      <RuleDialog
                        currency={currency}
                        locale={locale}
                        plan={plan}
                        propertyId={propertyId}
                        rule={null}
                      />
                    ) : null}
                  </div>
                  {planRules.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {t("plans.noRules")}
                    </p>
                  ) : (
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                            <th className="py-1 pe-3 text-start font-medium">
                              {t("plans.ruleColumns.name")}
                            </th>
                            <th className="py-1 pe-3 text-start font-medium">
                              {t("plans.ruleColumns.season")}
                            </th>
                            <th className="py-1 pe-3 text-start font-medium">
                              {t("plans.ruleColumns.days")}
                            </th>
                            <th className="py-1 pe-3 text-start font-medium">
                              {t("plans.ruleColumns.change")}
                            </th>
                            <th className="py-1 pe-3 text-start font-medium">
                              {t("plans.ruleColumns.priority")}
                            </th>
                            <th className="py-1" />
                          </tr>
                        </thead>
                        <tbody>
                          {planRules.map((rule) => (
                            <tr className="border-t" key={rule.id}>
                              <td className="py-1.5 pe-3">
                                {rule.name}
                                <span className="block text-xs text-muted-foreground">
                                  {rule.unitType
                                    ? t(`unitTypes.${rule.unitType}`)
                                    : t("plans.anyUnit")}
                                  {rule.isActive
                                    ? ""
                                    : ` · ${t("plans.inactive")}`}
                                </span>
                              </td>
                              <td className="py-1.5 pe-3 tabular-nums">
                                {rule.startsOn} → {rule.endsOn}
                              </td>
                              <td className="py-1.5 pe-3">{days(rule)}</td>
                              <td className="py-1.5 pe-3">{change(rule)}</td>
                              <td className="py-1.5 pe-3 tabular-nums">
                                {rule.priority}
                              </td>
                              <td className="py-1.5 text-end">
                                {mayManage ? (
                                  <RuleDialog
                                    currency={currency}
                                    locale={locale}
                                    plan={plan}
                                    propertyId={propertyId}
                                    rule={rule}
                                  />
                                ) : null}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
