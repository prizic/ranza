"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import type { RatePlanRow, RestrictionRow } from "@ranza/distribution";
import { UNIT_TYPES } from "../../../lib/distribution-vocabulary";
import {
  removeRestriction,
  saveRestriction,
} from "../../../server/distribution-actions";
import { CheckField, FeatureDialog, SelectField, TextField } from "./dialog";

export function RestrictionDialog({
  locale,
  plans,
  propertyId,
  restriction,
}: {
  locale: SupportedLocale;
  plans: readonly RatePlanRow[];
  propertyId: string;
  restriction: RestrictionRow | null;
}) {
  const t = useTranslations("distributionScreen");
  return (
    <FeatureDialog
      action={saveRestriction}
      eyebrow={t("restriction.eyebrow")}
      heading={
        restriction ? t("restriction.editTitle") : t("restriction.newTitle")
      }
      hidden={{ property: propertyId, restriction: restriction?.id ?? "" }}
      locale={locale}
      namespace="distributionScreen"
      submit={
        restriction ? t("restriction.saveChanges") : t("restriction.create")
      }
      submitting={t("saving")}
      trigger={restriction ? t("restrictions.edit") : t("restrictions.new")}
      triggerVariant={restriction ? "ghost" : "default"}
    >
      <SelectField
        defaultValue={restriction?.ratePlanId ?? ""}
        id="restriction-plan"
        name="plan"
        options={[
          { value: "", label: t("restrictions.allPlans") },
          ...plans.map((plan) => ({ value: plan.id, label: plan.name })),
        ]}
        title={t("restriction.plan")}
      />
      <SelectField
        defaultValue={restriction?.unitType ?? ""}
        id="restriction-unit"
        name="unitType"
        options={[
          { value: "", label: t("restrictions.allUnits") },
          ...UNIT_TYPES.map((value) => ({
            value,
            label: t(`unitTypes.${value}`),
          })),
        ]}
        title={t("restriction.unitType")}
      />
      <TextField
        defaultValue={restriction?.startsOn}
        id="restriction-from"
        name="startsOn"
        required
        title={t("restriction.startsOn")}
        type="date"
      />
      <TextField
        defaultValue={restriction?.endsOn}
        id="restriction-to"
        name="endsOn"
        required
        title={t("restriction.endsOn")}
        type="date"
      />
      <CheckField
        defaultChecked={restriction?.stopSell ?? false}
        id="restriction-stop"
        name="stopSell"
        title={t("restriction.stopSell")}
      />
      <TextField
        defaultValue={restriction?.minStayNights ?? undefined}
        hint={t("restriction.stayHint")}
        id="restriction-min"
        inputMode="numeric"
        name="minStay"
        title={t("restriction.minStay")}
      />
      <TextField
        defaultValue={restriction?.maxStayNights ?? undefined}
        id="restriction-max"
        inputMode="numeric"
        name="maxStay"
        title={t("restriction.maxStay")}
      />
      <CheckField
        defaultChecked={restriction?.closedToArrival ?? false}
        id="restriction-cta"
        name="closedToArrival"
        title={t("restriction.closedToArrival")}
      />
      <CheckField
        defaultChecked={restriction?.closedToDeparture ?? false}
        id="restriction-ctd"
        name="closedToDeparture"
        title={t("restriction.closedToDeparture")}
      />
    </FeatureDialog>
  );
}

/**
 * Removing a restriction opens nights to sell again, so it asks once in the
 * button's own words and then acts: a one-click confirm, never a form.
 */
export function RemoveRestrictionButton({
  locale,
  restrictionId,
}: {
  locale: SupportedLocale;
  restrictionId: string;
}) {
  const t = useTranslations("distributionScreen");
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!armed) {
    return (
      <Button
        onClick={() => setArmed(true)}
        size="sm"
        type="button"
        variant="ghost"
      >
        {t("restrictions.remove")}
      </Button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="text-xs text-muted-foreground">
        {t("restriction.confirmRemove")}
      </span>
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const form = new FormData();
            form.set("locale", locale);
            form.set("restriction", restrictionId);
            const result = await removeRestriction("idle", form);
            if (result === "done") setArmed(false);
            else setError(t(`outcome.${result}` as never));
          })
        }
        size="sm"
        type="button"
        variant="outline"
      >
        {pending ? t("saving") : t("restrictions.remove")}
      </Button>
      <Button
        onClick={() => {
          setArmed(false);
          setError(null);
        }}
        size="sm"
        type="button"
        variant="ghost"
      >
        {t("cancel")}
      </Button>
      {error ? (
        <span className="text-xs text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
