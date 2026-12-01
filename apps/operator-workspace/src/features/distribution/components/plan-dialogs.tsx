"use client";

import { useTranslations } from "next-intl";
import { DialogSection } from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import type { RatePlanRow, RateRuleRow } from "@ranza/distribution";
import {
  CANCELLATION_POLICIES,
  MEAL_BASES,
  RULE_KINDS,
  UNIT_TYPES,
} from "../../../lib/distribution-vocabulary";
import {
  saveRatePlan,
  saveRateRule,
} from "../../../server/distribution-actions";
import { percentFieldValue } from "../query";
import { CheckField, FeatureDialog, SelectField, TextField } from "./dialog";

export function PlanDialog({
  locale,
  plan,
  propertyId,
}: {
  locale: SupportedLocale;
  plan: RatePlanRow | null;
  propertyId: string;
}) {
  const t = useTranslations("distributionScreen");
  return (
    <FeatureDialog
      action={saveRatePlan}
      eyebrow={t("plan.eyebrow")}
      heading={plan ? t("plan.editTitle") : t("plan.newTitle")}
      hidden={{ property: propertyId, plan: plan?.id ?? "" }}
      locale={locale}
      namespace="distributionScreen"
      submit={plan ? t("plan.saveChanges") : t("plan.create")}
      submitting={t("saving")}
      trigger={plan ? t("plans.edit") : t("plans.new")}
      triggerVariant={plan ? "ghost" : "default"}
    >
      <TextField
        defaultValue={plan?.code}
        hint={t("plan.codeHint")}
        id="plan-code"
        maxLength={32}
        name="code"
        required
        title={t("plan.code")}
      />
      <TextField
        defaultValue={plan?.name}
        id="plan-name"
        maxLength={120}
        name="name"
        required
        title={t("plan.name")}
      />
      <SelectField
        defaultValue={plan?.mealBasis ?? "room_only"}
        id="plan-meal"
        name="mealBasis"
        options={MEAL_BASES.map((value) => ({
          value,
          label: t(`plans.meals.${value}`),
        }))}
        title={t("plan.meal")}
      />
      <SelectField
        defaultValue={plan?.cancellationPolicy ?? "flexible"}
        id="plan-policy"
        name="cancellationPolicy"
        options={CANCELLATION_POLICIES.map((value) => ({
          value,
          label: t(`plans.policies.${value}`),
        }))}
        title={t("plan.policy")}
      />
      <TextField
        defaultValue={percentFieldValue(plan?.adjustmentBps ?? 0)}
        hint={t("plan.adjustmentHint")}
        id="plan-adjustment"
        inputMode="decimal"
        name="adjustmentPercent"
        title={t("plan.adjustment")}
      />
      <CheckField
        defaultChecked={plan?.isActive ?? true}
        id="plan-active"
        name="isActive"
        title={t("plan.isActive")}
      />
    </FeatureDialog>
  );
}

const WEEK = [
  [1, "mon"],
  [2, "tue"],
  [3, "wed"],
  [4, "thu"],
  [5, "fri"],
  [6, "sat"],
  [7, "sun"],
] as const;

/** Minor units as the text a person would type back: 25000 TRY → "250.00". */
function amountFieldValue(minor: string, currency: string): string {
  const digits =
    new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const negative = minor.startsWith("-");
  const padded = minor.replace("-", "").padStart(digits + 1, "0");
  const whole = padded.slice(0, padded.length - digits);
  const fraction = padded.slice(padded.length - digits);
  return `${negative ? "-" : ""}${whole}${digits > 0 ? `.${fraction}` : ""}`;
}

export function RuleDialog({
  currency,
  locale,
  plan,
  propertyId,
  rule,
}: {
  currency: string;
  locale: SupportedLocale;
  plan: RatePlanRow;
  propertyId: string;
  rule: RateRuleRow | null;
}) {
  const t = useTranslations("distributionScreen");
  const valueText = rule
    ? rule.ruleKind === "percent_bps"
      ? percentFieldValue(Number(rule.valueAmount))
      : amountFieldValue(rule.valueAmount, currency)
    : "";
  return (
    <FeatureDialog
      action={saveRateRule}
      eyebrow={t("rule.eyebrow")}
      heading={
        rule ? t("rule.editTitle") : t("rule.newTitle", { name: plan.name })
      }
      hidden={{ property: propertyId, plan: plan.id, rule: rule?.id ?? "" }}
      locale={locale}
      namespace="distributionScreen"
      size="large"
      submit={rule ? t("rule.saveChanges") : t("rule.create")}
      submitting={t("saving")}
      trigger={rule ? t("plans.edit") : t("plans.addRule")}
      triggerVariant="ghost"
    >
      <TextField
        defaultValue={rule?.name}
        id="rule-name"
        maxLength={120}
        name="name"
        required
        title={t("rule.name")}
      />
      <SelectField
        defaultValue={rule?.unitType ?? ""}
        id="rule-unit"
        name="unitType"
        options={[
          { value: "", label: t("any") },
          ...UNIT_TYPES.map((value) => ({
            value,
            label: t(`unitTypes.${value}`),
          })),
        ]}
        title={t("rule.unitType")}
      />
      <TextField
        defaultValue={rule?.startsOn}
        id="rule-from"
        name="startsOn"
        required
        title={t("rule.startsOn")}
        type="date"
      />
      <TextField
        defaultValue={rule?.endsOn}
        id="rule-to"
        name="endsOn"
        required
        title={t("rule.endsOn")}
        type="date"
      />
      <DialogSection hint={t("rule.daysHint")} title={t("rule.days")}>
        <div className="flex flex-wrap gap-x-4">
          {WEEK.map(([day, name]) => (
            <CheckField
              defaultChecked={rule?.daysOfWeek?.includes(day) ?? false}
              id={`rule-day-${day}`}
              key={day}
              name="day"
              title={t(`days.${name}`)}
              value={String(day)}
            />
          ))}
        </div>
      </DialogSection>
      <SelectField
        defaultValue={rule?.ruleKind ?? "percent_bps"}
        id="rule-kind"
        name="ruleKind"
        options={RULE_KINDS.map((value) => ({
          value,
          label: t(`rule.kinds.${value}`),
        }))}
        title={t("rule.kind")}
      />
      <TextField
        defaultValue={valueText}
        hint={t("rule.valueHint", { currency })}
        id="rule-value"
        inputMode="decimal"
        name="value"
        required
        title={t("rule.value")}
      />
      <TextField
        defaultValue={rule?.priority ?? 100}
        hint={t("rule.priorityHint")}
        id="rule-priority"
        inputMode="numeric"
        name="priority"
        title={t("rule.priority")}
      />
      <CheckField
        defaultChecked={rule?.isActive ?? true}
        id="rule-active"
        name="isActive"
        title={t("rule.isActive")}
      />
    </FeatureDialog>
  );
}
