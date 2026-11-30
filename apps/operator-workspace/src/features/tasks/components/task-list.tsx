"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { TaskCard } from "@ranza/adapter-tasks";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import { Button, EmptyState } from "@ranza/ui";
import { staffName } from "../../../lib/staff-name";
import { moveTask, type TasksOutcome } from "../../../server/tasks";
import { formatDay } from "../format";
import { actionsFor, type TaskAction } from "../model";
import { PriorityLabel, StatusLabel } from "./look";
import { OutcomeMessage } from "./outcome-message";
import { ReasonDialog } from "./reason-dialog";
import { useCommand } from "./use-command";

/**
 * The tasks a Property has, one row each, with the press that moves it on.
 *
 * The row is the place to act: a task is started, completed or reopened from
 * where it is listed, and only blocking and cancelling ask a question (why),
 * because the next person reads the answer. Rows open the task's sheet for the
 * conversation and the rest.
 */
export function TaskList({
  tasks,
  hasMore,
  filtered,
  mayManage,
  locale,
  propertyName,
  limits,
  newTask,
  onOpen,
}: {
  tasks: readonly TaskCard[];
  hasMore: boolean;
  filtered: boolean;
  mayManage: boolean;
  locale: SupportedLocale;
  propertyName: string;
  limits: { reason: number };
  newTask: React.ReactNode;
  onOpen: (taskId: string) => void;
}) {
  const t = useTranslations("tasks.list");
  const actionLabels = useTranslations("tasks.actions");
  const departments = useTranslations("tasks.departments");
  const move = useCommand(moveTask, locale);
  const [asking, setAsking] = useState<{
    action: TaskAction;
    task: TaskCard;
  } | null>(null);
  const [lastOutcome, setLastOutcome] = useState<TasksOutcome>({
    status: "idle",
  });

  useEffect(() => {
    if (move.outcome.status !== "idle") setLastOutcome(move.outcome);
  }, [move.outcome]);

  if (tasks.length === 0) {
    return filtered ? (
      <EmptyState
        description={t("noMatchDescription")}
        title={t("noMatchTitle")}
      />
    ) : (
      <EmptyState
        action={newTask}
        description={t("emptyDescription")}
        title={t("emptyTitle", { property: propertyName })}
      />
    );
  }

  return (
    <div className="grid gap-3">
      <p className="m-0 text-step--1 text-muted-foreground">
        {t("count", { count: tasks.length })}
      </p>
      <OutcomeMessage outcome={lastOutcome} />
      <ul
        aria-label={t("list")}
        className="m-0 grid list-none divide-y border-y p-0"
      >
        {tasks.map((task) => (
          <li
            className="grid gap-2 py-3.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6"
            key={task.id}
          >
            <div className="grid min-w-0 gap-1.5">
              <button
                aria-label={t("open", { subject: task.title })}
                className="w-fit max-w-full cursor-pointer text-start text-step-0 font-medium underline-offset-4 hover:underline focus-visible:underline"
                onClick={() => onOpen(task.id)}
                type="button"
              >
                <bdi className="wrap-anywhere">{task.title}</bdi>
              </button>
              <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-step--1 text-muted-foreground">
                <StatusLabel status={task.status} />
                <PriorityLabel priority={task.priority} />
                <span>{departments(task.departmentKey)}</span>
                <span>
                  {task.assigneeUserId
                    ? isolate(staffName(task.assigneeEmail, t("notAssigned")))
                    : t("notAssigned")}
                </span>
                {task.dueOn ? (
                  <span
                    className={
                      task.overdue ? "font-medium text-danger" : undefined
                    }
                  >
                    {task.overdue ? `${t("overdue")} · ` : ""}
                    {t("due", { date: formatDay(task.dueOn, locale) })}
                  </span>
                ) : (
                  <span>{t("noDueDate")}</span>
                )}
                <span>{t("comments", { count: task.commentCount })}</span>
              </p>
              {task.statusReason ? (
                <p className="m-0 text-step--1">
                  <span className="text-muted-foreground">
                    {t("reasonLabel")}:{" "}
                  </span>
                  {task.statusReason}
                </p>
              ) : null}
            </div>
            {mayManage ? (
              <div
                aria-label={t("rowActions", { subject: task.title })}
                className="flex flex-wrap gap-2"
                role="group"
              >
                {actionsFor(task.status).map((action) => (
                  <Button
                    disabled={move.pending}
                    key={action.key}
                    onClick={() =>
                      action.needsReason
                        ? setAsking({ action, task })
                        : move.run({
                            taskId: task.id,
                            from: task.status,
                            to: action.to,
                          })
                    }
                    size="sm"
                    type="button"
                    variant={action.key === "complete" ? "default" : "outline"}
                  >
                    {actionLabels(action.key)}
                  </Button>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {hasMore ? (
        <p className="m-0 text-step--1 text-muted-foreground">
          {t("truncated", { count: tasks.length })}
        </p>
      ) : null}
      {asking ? (
        <ReasonDialog
          action={asking.action}
          from={asking.task.status}
          limit={limits.reason}
          locale={locale}
          onClose={() => setAsking(null)}
          onDone={(outcome) => {
            setLastOutcome(outcome);
            setAsking(null);
          }}
          taskId={asking.task.id}
          title={asking.task.title}
        />
      ) : null}
    </div>
  );
}
