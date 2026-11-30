"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type { GuestOutcome } from "../../../server/guests";

/** Where every Guest 360 form starts, and what it returns to after a reset. */
export const IDLE_OUTCOME: GuestOutcome = { status: "idle" };

/**
 * What a Guest 360 form says afterwards. A refusal is said in the words of what
 * the desk can do about it; a fault is said as a fault, because the action has
 * already recorded it and "try again" is the honest instruction.
 */
export function GuestOutcomeLine({ outcome }: { outcome: GuestOutcome }) {
  const t = useTranslations("guests.outcomes");
  switch (outcome.status) {
    case "idle":
      return null;
    case "done":
      return (
        <p className="m-0 text-step--1 text-muted-foreground" role="status">
          {t("saved")}
        </p>
      );
    case "signedOut":
      return <FormError>{t("signedOut")}</FormError>;
    case "failed":
      return <FormError>{t("failed")}</FormError>;
    case "refused":
      return <FormError>{t(`refusal.${outcome.refusal}`)}</FormError>;
  }
}
