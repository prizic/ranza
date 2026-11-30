"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type { TasksOutcome } from "../../../server/tasks";

/**
 * What a task command did, in words, where a screen reader reaches it. The
 * outcome carries no English; this is where it gets its sentence. A refusal
 * keeps whatever form it came from as it was.
 */
export function OutcomeMessage({ outcome }: { outcome: TasksOutcome }) {
  const t = useTranslations("tasks.outcomes");
  const statuses = useTranslations("tasks.statuses");

  let success: string | null = null;
  let failure: string | null = null;
  switch (outcome.status) {
    case "done":
      success =
        outcome.kind === "created"
          ? t("created")
          : outcome.kind === "handover"
            ? t("handoverWritten")
            : outcome.kind === "acknowledged"
              ? t("acknowledged")
              : t("saved");
      break;
    case "moved":
      failure = t("moved", {
        state: outcome.current ? statuses(outcome.current) : "",
      });
      break;
    case "refused":
    case "invalid":
    case "transition":
    case "outOfReach":
    case "alreadyAcknowledged":
    case "ownNote":
      failure = t(outcome.status);
      break;
    case "idle":
      break;
  }

  if (success) {
    return (
      <p className="m-0 text-step--1 text-success" role="status">
        {success}
      </p>
    );
  }
  return failure ? <FormError>{failure}</FormError> : null;
}
