"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardCheck } from "lucide-react";
import { Button, FormError, Input, fieldClassName } from "@ranza/ui";
import type {
  OnboardingChecklist,
  OnboardingStatus,
  OnboardingStep,
} from "@ranza/core";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import {
  saveOnboardingStep,
  type OnboardingOutcome,
} from "../../../server/onboarding";
import { SettingsCard } from "./settings-card";

/**
 * The go-live checklist (IMP-DEF-03, blueprint 19.2): what the system can see
 * for itself beside what a person signs off. A step is never marked done by the
 * system: detection is a prompt, and the sign-off is somebody's, with a name
 * and a time on it.
 */
export function OnboardingCard({
  checklist,
  locale,
  statuses,
  userId,
}: {
  checklist: OnboardingChecklist;
  locale: SupportedLocale;
  statuses: readonly OnboardingStatus[];
  /** The viewer, so a step can be taken on as one's own. */
  userId: string;
}) {
  const b = useTranslations("billing");
  const done = checklist.steps.filter(
    (step) => step.status === "completed",
  ).length;
  return (
    <SettingsCard
      hint={b("onboarding.hint")}
      icon={ClipboardCheck}
      id="readiness"
      title={b("onboarding.title")}
    >
      <p
        className="px-6 pt-5 text-step--1 text-muted-foreground"
        data-testid="onboarding-progress"
      >
        {b("onboarding.progress", { done, total: checklist.steps.length })}
      </p>
      <ol className="divide-y">
        {checklist.steps.map((step) => (
          <StepRow
            key={step.stepKey}
            locale={locale}
            mayManage={checklist.mayManage}
            propertyId={checklist.propertyId}
            statuses={statuses}
            step={step}
            userId={userId}
          />
        ))}
      </ol>
    </SettingsCard>
  );
}

function StepRow({
  locale,
  mayManage,
  propertyId,
  statuses,
  step,
  userId,
}: {
  locale: SupportedLocale;
  mayManage: boolean;
  propertyId: string;
  statuses: readonly OnboardingStatus[];
  step: OnboardingStep;
  userId: string;
}) {
  const b = useTranslations("billing");
  const [outcome, act, pending] = useActionState<OnboardingOutcome, FormData>(
    saveOnboardingStep,
    "idle",
  );
  return (
    <li className="grid gap-3 px-6 py-5" data-step={step.stepKey}>
      <div>
        <h3 className="text-step-0 font-medium">
          {b(`onboarding.steps.${step.stepKey}`)}
        </h3>
        <p className="mt-1 text-step--1 text-muted-foreground">
          {b(`onboarding.stepHints.${step.stepKey}`)}
        </p>
        <p className="mt-1 text-step--1">
          {step.detected === null
            ? b("onboarding.detectedNone")
            : step.detected
              ? b("onboarding.detectedYes")
              : b("onboarding.detectedNo")}
          {step.status === "completed" && step.completedAt ? (
            <span className="ms-3 text-muted-foreground">
              {b("onboarding.signedOff", {
                who: step.completedByName ?? "",
                date: formatDate(step.completedAt, locale, {
                  dateStyle: "medium",
                }),
              })}
            </span>
          ) : null}
        </p>
      </div>
      {mayManage ? (
        <form
          action={act}
          className="grid gap-3 sm:grid-cols-[10rem_1fr_1fr_auto] sm:items-end"
        >
          <input name="locale" type="hidden" value={locale} />
          <input name="property" type="hidden" value={propertyId} />
          <input name="step" type="hidden" value={step.stepKey} />
          <label className="grid gap-1 text-step--1">
            {b("onboarding.status")}
            <select
              className={fieldClassName}
              defaultValue={step.status}
              name="status"
            >
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {b(`onboarding.statuses.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-step--1">
            {b("onboarding.blocker")}
            <Input
              className={fieldClassName}
              defaultValue={step.blockerNote ?? ""}
              maxLength={500}
              name="blocker"
            />
          </label>
          <label className="grid gap-1 text-step--1">
            {b("onboarding.evidence")}
            <Input
              className={fieldClassName}
              defaultValue={step.evidenceNote ?? ""}
              maxLength={500}
              name="evidence"
            />
          </label>
          <input
            name="owner"
            type="hidden"
            value={step.ownerUserId ?? userId}
          />
          <Button disabled={pending} type="submit" variant="outline">
            {pending ? b("onboarding.saving") : b("onboarding.save")}
          </Button>
          {outcome !== "idle" && outcome !== "done" ? (
            <div className="sm:col-span-4">
              <FormError>{b(`onboarding.outcome.${outcome}`)}</FormError>
            </div>
          ) : null}
        </form>
      ) : (
        <p className="text-step--1">
          {b(`onboarding.statuses.${step.status}`)}
          {step.blockerNote ? ` · ${step.blockerNote}` : ""}
        </p>
      )}
    </li>
  );
}
