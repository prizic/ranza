"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  CancelButton,
  textareaClassName,
  Textarea,
} from "@ranza/ui";
import { moveTask, type TasksOutcome } from "../../../server/tasks";
import type { TaskAction } from "../model";
import { OutcomeMessage } from "./outcome-message";
import { useCommand } from "./use-command";

const MIN_REASON = 3;

/**
 * The one question blocking or cancelling asks: why. The next person reads the
 * answer on the task, so it is required before the press can be made.
 *
 * It is a form and not a dialog so a sheet can hold it inline (a dialog opened
 * over a sheet traps focus under the wrong layer), and the list wraps it in one.
 */
export function ReasonForm({
  action,
  taskId,
  from,
  locale,
  limit,
  onDone,
  onBack,
}: {
  action: TaskAction;
  taskId: string;
  from: string;
  locale: SupportedLocale;
  limit: number;
  onDone: (outcome: TasksOutcome) => void;
  onBack: () => void;
}) {
  const t = useTranslations("tasks.reason");
  const { outcome, run, pending } = useCommand(moveTask, locale);
  const [reason, setReason] = useState("");
  const blocking = action.key === "block";
  const ready = reason.trim().length >= MIN_REASON;

  useEffect(() => {
    if (outcome.status === "done") onDone(outcome);
  }, [outcome, onDone]);

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        run({ taskId, from, to: action.to, reason: reason.trim() });
      }}
    >
      <label className="text-sm font-semibold" htmlFor={`reason-${taskId}`}>
        {blocking ? t("blockHeading") : t("cancelHeading")}
      </label>
      <Textarea
        autoFocus
        className={textareaClassName}
        id={`reason-${taskId}`}
        maxLength={limit}
        onChange={(event) => setReason(event.target.value)}
        placeholder={blocking ? t("blockPlaceholder") : t("cancelPlaceholder")}
        required
        rows={3}
        value={reason}
      />
      <p className="text-step--1 text-muted-foreground">
        {ready ? t("hint") : t("missing")}
      </p>
      <OutcomeMessage outcome={outcome} />
      <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2">
        <CancelButton onClick={onBack} type="button">
          {t("back")}
        </CancelButton>
        <ArrowButton
          disabled={pending || !ready}
          tone={blocking ? "default" : "danger"}
          type="submit"
        >
          {blocking ? t("confirmBlock") : t("confirmCancel")}
        </ArrowButton>
      </div>
    </form>
  );
}
