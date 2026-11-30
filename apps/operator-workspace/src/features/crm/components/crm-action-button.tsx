"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import type { CrmOutcome } from "../../../server/crm-actions";

/**
 * One press that runs one command, for what needs no form: take a Guest off an
 * account, or put one on. The answer appears beside the button; a refusal the
 * database can explain is shown in its own words.
 */
export function CrmActionButton({
  action,
  hidden,
  label,
  locale,
  pendingLabel,
  variant = "outline",
}: {
  action: (previous: CrmOutcome, form: FormData) => Promise<CrmOutcome>;
  hidden: Record<string, string>;
  label: string;
  locale: SupportedLocale;
  pendingLabel: string;
  variant?: "outline" | "ghost" | "default";
}) {
  const t = useTranslations("crm");
  const [outcome, setOutcome] = useState<CrmOutcome>("idle");
  const [pending, startTransition] = useTransition();

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        disabled={pending}
        onClick={() => {
          const form = new FormData();
          form.set("locale", locale);
          for (const [name, value] of Object.entries(hidden)) {
            form.set(name, value);
          }
          startTransition(async () => {
            setOutcome(await action("idle", form));
          });
        }}
        size="sm"
        type="button"
        variant={variant}
      >
        {pending ? pendingLabel : label}
      </Button>
      <span
        aria-live="polite"
        className="text-xs text-destructive empty:hidden"
      >
        {outcome !== "idle" && outcome !== "done"
          ? t(`outcome.${outcome}`)
          : null}
      </span>
    </span>
  );
}
