"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type { CommandOutcome } from "../../../server/feature-command";
import { isApiKeyField, isApiKeyRefusal } from "../types";

/** What an API key command refused, in words; the exception behind an `error` went to the log. */
export function ApiKeyOutcomeError({ outcome }: { outcome: CommandOutcome }) {
  const t = useTranslations("integrations.apiKeys.outcome");
  switch (outcome.status) {
    case "refused":
      return (
        <FormError>
          {t(
            `refused.${isApiKeyRefusal(outcome.reason) ? outcome.reason : "other"}`,
          )}
        </FormError>
      );
    case "invalid":
      return (
        <FormError>
          {t("invalid", {
            field: t(
              `fields.${isApiKeyField(outcome.field) ? outcome.field : "other"}`,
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
