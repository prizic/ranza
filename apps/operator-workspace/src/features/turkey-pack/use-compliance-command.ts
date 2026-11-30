"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { ComplianceOutcome } from "../../server/turkey-pack";

export type Settled<T> = ComplianceOutcome | { status: "done"; data: T };

/**
 * Runs one command of the compliance screen and says what came of it.
 *
 * A refusal or a bad input is an answer and is shown in the reader's language;
 * anything else is shown as a plain "try again", and the server action has
 * already recorded it, so the screen never has to.
 */
export function useComplianceCommand() {
  const t = useTranslations("compliance");
  const [isPending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);

  function textOf(outcome: ComplianceOutcome): string {
    if (outcome.status === "invalid") {
      return t("invalid", { field: t(`fields.${outcome.field}`) });
    }
    if (outcome.status === "refused") return t(`reasons.${outcome.reason}`);
    return t("outcome.error");
  }

  function run<T>(
    work: () => Promise<Settled<T>>,
    onDone?: (data: T | undefined) => void,
  ): void {
    setFailure(null);
    startTransition(async () => {
      const outcome = await work();
      if (outcome.status === "done") {
        onDone?.("data" in outcome ? outcome.data : undefined);
        return;
      }
      setFailure(textOf(outcome));
    });
  }

  return { isPending, failure, run, clear: () => setFailure(null) };
}

/** Hands the browser a file it has just been given as text. */
export function downloadText(
  fileName: string,
  text: string,
  type = "application/xml",
): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
