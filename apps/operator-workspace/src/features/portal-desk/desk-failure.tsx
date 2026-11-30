"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type { DeskOutcome, DeskStatus } from "../../server/desk-outcome";

/**
 * Why a desk command did not go through, in the reader's language. Every status
 * the server can tell apart has a sentence of its own: the caller names the
 * ones that mean something on its screen, and the rest fall back to the three
 * every command can end in. A success or a form not yet sent says nothing.
 */
export function DeskFailure({
  outcome,
  messages = {},
}: {
  outcome: DeskOutcome | null;
  messages?: Partial<Record<DeskStatus, string>>;
}) {
  const t = useTranslations("portalDesk.common");
  if (outcome === null || outcome.status === "done") return null;
  const text =
    messages[outcome.status] ??
    (outcome.status === "refused"
      ? t("refused")
      : outcome.status === "invalid"
        ? t("invalid")
        : t("failed"));
  return <FormError>{text}</FormError>;
}
