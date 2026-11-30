"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  dialogFrameClassName,
} from "@ranza/ui";
import type { TasksOutcome } from "../../../server/tasks";
import type { TaskAction } from "../model";
import { ReasonForm } from "./reason-form";

/** Blocking or cancelling a task from the list: the reason, asked once. */
export function ReasonDialog({
  action,
  taskId,
  title,
  from,
  locale,
  limit,
  onDone,
  onClose,
}: {
  action: TaskAction;
  taskId: string;
  title: string;
  from: string;
  locale: SupportedLocale;
  limit: number;
  onDone: (outcome: TasksOutcome) => void;
  onClose: () => void;
}) {
  const t = useTranslations("tasks.reason");
  return (
    <Dialog onOpenChange={(open) => (open ? null : onClose())} open>
      <DialogContent className={dialogFrameClassName("small")}>
        <DialogMasthead
          art="/illustrations/dialogs/inspection.svg"
          eyebrow={
            action.key === "block" ? t("blockEyebrow") : t("cancelEyebrow")
          }
          heading={title}
          large
        />
        <DialogDescription className="sr-only">{title}</DialogDescription>
        <DialogBody simple>
          <ReasonForm
            action={action}
            from={from}
            limit={limit}
            locale={locale}
            onBack={onClose}
            onDone={onDone}
            taskId={taskId}
          />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
