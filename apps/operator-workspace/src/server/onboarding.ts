"use server";

import { revalidatePath } from "next/cache";
import {
  ONBOARDING_STATUSES,
  ONBOARDING_STEPS,
  type OnboardingStatus,
  type OnboardingStepKey,
} from "@ranza/core";
import { isSupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Saving one step of the guided onboarding checklist (IMP-DEF-03, ADR 0072).
 * Who may is `configuration.manage`, asked by the policies, and go-live is
 * approved only when every other step is, which the database enforces.
 */

export type OnboardingOutcome =
  "idle" | "done" | "refused" | "prerequisites" | "blockerRequired";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveOnboardingStep(
  _previous: OnboardingOutcome,
  form: FormData,
): Promise<OnboardingOutcome> {
  const viewer = await currentViewer();
  const locale = String(form.get("locale") ?? "");
  if (!viewer || !isSupportedLocale(locale)) return "refused";
  const propertyId = String(form.get("property") ?? "");
  const stepKey = String(form.get("step") ?? "") as OnboardingStepKey;
  const status = String(form.get("status") ?? "") as OnboardingStatus;
  if (
    !UUID.test(propertyId) ||
    !ONBOARDING_STEPS.includes(stepKey) ||
    !ONBOARDING_STATUSES.includes(status)
  ) {
    return "refused";
  }
  const blocker = String(form.get("blocker") ?? "").trim();
  const evidence = String(form.get("evidence") ?? "").trim();
  if (status === "blocked" && blocker.length < 3) return "blockerRequired";
  const owner = String(form.get("owner") ?? "");
  try {
    await getComposition().core.saveOnboardingStep(viewer.userId, {
      propertyId,
      stepKey,
      status,
      ownerUserId: UUID.test(owner) ? owner : null,
      blockerNote: blocker === "" ? null : blocker,
      evidenceNote: evidence === "" ? null : evidence,
    });
  } catch (error: unknown) {
    const reason = (error as { reason?: string }).reason;
    if (error instanceof Error && error.name === "OnboardingRefusedError") {
      return reason === "prerequisites" ? "prerequisites" : "refused";
    }
    console.error("onboarding.save_failed", { propertyId, stepKey }, error);
    return "refused";
  }
  revalidatePath(`/${locale}/configuration`);
  return "done";
}
