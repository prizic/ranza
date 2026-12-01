"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type { CommandOutcome } from "../../../server/feature-command";
import { isResourceField, isResourceRefusal } from "../types";

/**
 * What a Resources command refused, said in words where a screen reader will
 * reach it. The exception behind an `error` went to the log; the person is
 * told only that nothing changed.
 */
export function OutcomeError({ outcome }: { outcome: CommandOutcome }) {
  const t = useTranslations("resources.outcome");
  switch (outcome.status) {
    case "refused":
      return (
        <FormError>
          {t(
            `refused.${isResourceRefusal(outcome.reason) ? outcome.reason : "other"}`,
          )}
        </FormError>
      );
    case "invalid":
      return (
        <FormError>
          {t("invalid", {
            field: t(
              `fields.${isResourceField(outcome.field) ? outcome.field : "other"}`,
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
