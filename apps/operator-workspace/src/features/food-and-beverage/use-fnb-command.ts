"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { FnbOutcome } from "../../server/food-and-beverage";

/**
 * Runs one command of the screen and says what came of it.
 *
 * A refusal or a bad input is an answer and is shown in the reader's language;
 * anything else is shown as a plain "try again", and the server action has
 * already recorded it, so the screen never has to.
 */
export function useFnbCommand() {
  const t = useTranslations("foodAndBeverage");
  const [isPending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);

  function textOf(outcome: Exclude<FnbOutcome, { status: "done" }>): string {
    if (outcome.status === "invalid") {
      return t("invalid", { field: t(`fields.${outcome.field}`) });
    }
    if (outcome.status === "refused") return t(`reasons.${outcome.reason}`);
    return t("outcome.error");
  }

  function run(
    work: () => Promise<FnbOutcome>,
    onDone?: (id: string | undefined) => void,
  ): void {
    setFailure(null);
    startTransition(async () => {
      const outcome = await work();
      if (outcome.status === "done") {
        onDone?.(outcome.id);
        return;
      }
      setFailure(textOf(outcome));
    });
  }

  return { isPending, failure, run, clear: () => setFailure(null) };
}

/** Changes what the address says and lets the server read what the new address shows. */
export function useAddress() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  return function go(
    changes: Record<string, string | null>,
    mode: "push" | "replace" = "push",
  ): void {
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router[mode](`${pathname}?${next.toString()}`);
  };
}
