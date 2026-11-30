"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, FormError } from "@ranza/ui";
import { minorDigits } from "../../../lib/amount";
import type { FinanceOutcome } from "../../../server/finance";

/**
 * Says why a posting did not go through and what to do next. A refusal the
 * viewer cannot correct is one reason the module does not tell apart, so the
 * next step is to look at the Folio as it is now.
 *
 * Apart from the Folio's forms because the check-out's payment says the same
 * things in the same words, and the forms import the actions, which a screen
 * that only shows an answer has no business loading.
 */
export function Outcome({
  currency,
  outcome,
  refused,
}: {
  currency: string;
  outcome: FinanceOutcome;
  /** What was not recorded, in the screen's words. */
  refused: string;
}) {
  const t = useTranslations("finance");
  const router = useRouter();
  if (outcome === "idle" || outcome === "done") return null;

  return (
    <div aria-live="polite" className="grid gap-2">
      <FormError>
        {outcome === "refused"
          ? t("refusedNext", { what: refused })
          : t(`outcome.${outcome}`, {
              digits: minorDigits(currency) ?? 2,
              currency,
            })}
      </FormError>
      {outcome === "refused" ? (
        <Button
          className="w-fit"
          onClick={() => router.refresh()}
          size="sm"
          type="button"
          variant="outline"
        >
          {t("reload")}
        </Button>
      ) : null}
    </div>
  );
}
