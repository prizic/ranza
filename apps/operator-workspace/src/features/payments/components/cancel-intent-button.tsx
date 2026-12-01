"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import { cancelOnlinePayment } from "../../../server/payments-actions";

/** Withdraws an unpaid payment link; a paid one cannot be cancelled, only refunded at the provider. */
export function CancelIntentButton({
  intentId,
  locale,
}: {
  intentId: string;
  locale: SupportedLocale;
}) {
  const t = useTranslations("payments");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const form = new FormData();
            form.set("locale", locale);
            form.set("intent", intentId);
            const result = await cancelOnlinePayment("idle", form);
            setError(
              result === "done" ? null : t(`outcome.${result}` as never),
            );
          })
        }
        size="sm"
        type="button"
        variant="ghost"
      >
        {t("intents.cancel")}
      </Button>
      {error ? (
        <span className="text-xs text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
