"use client";

import { useState, useTransition } from "react";
import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import {
  inviteImportedResidents,
  type InviteImportedOutcome,
} from "../../../server/import-invites";

/**
 * Gives every Resident an import made the Portal, in one press (IMP-DEF-04).
 *
 * A finished import of people leaves each of them with a booking and nothing to
 * sign in with; this sends the same Portal link the desk makes from a single
 * booking, to all of them. What it says afterwards is the count, never a
 * success it did not check: how many links were made, how many emails queued,
 * and how many Residents have no address and need the link another way. A large
 * import is invited in batches, so the answer also says how many are left.
 */
export function ImportInvite({
  importId,
  locale,
}: {
  importId: string;
  locale: string;
}) {
  const t = useTranslations("billing.invite");
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<InviteImportedOutcome | null>(null);

  function press() {
    start(async () => {
      try {
        setOutcome(await inviteImportedResidents(locale, importId));
      } catch (error: unknown) {
        console.error("import_invites.press_failed", { importId }, error);
        setOutcome({ status: "refused" });
      }
    });
  }

  return (
    <div className="grid gap-2">
      <Button
        data-testid="invite-residents"
        disabled={pending}
        onClick={press}
        type="button"
        variant="outline"
      >
        <Send aria-hidden="true" />
        {pending ? t("running") : t("action")}
      </Button>
      <p className="max-w-prose text-step--1 text-muted-foreground">
        {t("hint")}
      </p>
      {outcome ? (
        <p
          aria-live="polite"
          className="text-step--1"
          data-testid="invite-outcome"
        >
          {outcome.status === "done"
            ? [
                outcome.invited === 0 && outcome.remaining === 0
                  ? t("none")
                  : t("done", {
                      invited: outcome.invited,
                      emailed: outcome.emailed,
                    }),
                outcome.withoutEmail > 0
                  ? t("withoutEmail", { count: outcome.withoutEmail })
                  : "",
                outcome.remaining > 0
                  ? t("remaining", { count: outcome.remaining })
                  : "",
                outcome.refused + outcome.failed > 0 ? t("refused") : "",
              ]
                .filter(Boolean)
                .join(" ")
            : outcome.status === "no_address"
              ? t("noAddress")
              : t("refused")}
        </p>
      ) : null}
    </div>
  );
}
