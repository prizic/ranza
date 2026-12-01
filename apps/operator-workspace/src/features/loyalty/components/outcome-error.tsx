"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type { CommandOutcome } from "../../../server/feature-command";
import { isLoyaltyField, isLoyaltyRefusal } from "../types";

/**
 * What a Loyalty command refused, said in words where a screen reader will
 * reach it. Nothing here is the exception behind an `error`: that went to the
 * log, and the person is told only that nothing changed.
 */
export function OutcomeError({
  outcome,
  notPermitted,
}: {
  outcome: CommandOutcome;
  /** Replaces the general "not allowed" where the command has a more exact reason. */
  notPermitted?: string;
}) {
  const t = useTranslations("loyalty.outcome");
  switch (outcome.status) {
    case "refused":
      if (outcome.reason === "not_permitted" && notPermitted) {
        return <FormError>{notPermitted}</FormError>;
      }
      return (
        <FormError>
          {t(
            `refused.${isLoyaltyRefusal(outcome.reason) ? outcome.reason : "other"}`,
          )}
        </FormError>
      );
    case "invalid":
      return (
        <FormError>
          {t("invalid", {
            field: t(
              `fields.${isLoyaltyField(outcome.field) ? outcome.field : "other"}`,
            ),
          })}
        </FormError>
      );
    case "error":
      return <FormError>{t("failed")}</FormError>;
    default:
      return null;
  }
}
