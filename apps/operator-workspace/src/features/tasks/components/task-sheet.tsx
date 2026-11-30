"use client";

import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import type { Assignee, TaskDetail } from "@ranza/adapter-tasks";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  CancelButton,
  DialogActions,
  DialogBody,
  DialogFacts,
  DialogMasthead,
  DialogSection,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  Textarea,
  sheetFrameClassName,
  textareaClassName,
} from "@ranza/ui";
import { staffName } from "../../../lib/staff-name";
import {
  addComment,
  assignTask,
  loadTask,
  moveTask,
  type TasksOutcome,
} from "../../../server/tasks";
import { formatDay, formatMoment } from "../format";
import { actionsFor, type TaskAction } from "../model";
import { PriorityLabel, StatusLabel } from "./look";
import { OutcomeMessage } from "./outcome-message";
import { ReasonForm } from "./reason-form";
import { useCommand } from "./use-command";

type Loaded =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "ready"; detail: TaskDetail };

/**
 * One task and the conversation on it, opened from the list.
 *
 * It reads the task itself when it opens and again after each change it makes,
 * so what it shows is what the database says and not what the list last held.
 * Controls follow the permission the board read: a Staff Member who may only
 * read sees the facts and the conversation and nothing that changes either.
 * Hiding them is courtesy; the policies refuse a forged command regardless.
 */
export function TaskSheet({
  taskId,
  locale,
  timeZone,
  mayManage,
  assignees,
  limits,
  onClose,
}: {
  taskId: string;
  locale: SupportedLocale;
  timeZone: string;
  mayManage: boolean;
  assignees: readonly Assignee[];
  limits: { reason: number; comment: number };
  onClose: () => void;
}) {
  const t = useTranslations("tasks.sheet");
  const list = useTranslations("tasks.list");
  const actionLabels = useTranslations("tasks.actions");
  const departments = useTranslations("tasks.departments");
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [version, setVersion] = useState(0);
  // From the answer to a command until the task is read again: the controls
  // wait, because a press made on the old state would name the old state as
  // where the task is, and be refused as somebody else's move.
  const [refreshing, setRefreshing] = useState(false);
  const [asking, setAsking] = useState<TaskAction | null>(null);
  const move = useCommand(moveTask, locale);
  const assign = useCommand(assignTask, locale);
  const [commentOutcome, comment, commenting] = useActionState<
    TasksOutcome,
    FormData
  >(addComment, { status: "idle" });
  const [body, setBody] = useState("");

  useEffect(() => {
    let current = true;
    void loadTask(taskId).then((detail) => {
      if (!current) return;
      setLoaded(detail ? { state: "ready", detail } : { state: "missing" });
      setRefreshing(false);
    });
    return () => {
      current = false;
    };
  }, [taskId, version]);

  const moveStatus = move.outcome;
  const assignStatus = assign.outcome;
  const reread = useCallback(() => {
    setRefreshing(true);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (moveStatus.status !== "idle") reread();
  }, [moveStatus, reread]);
  useEffect(() => {
    if (assignStatus.status !== "idle") reread();
  }, [assignStatus, reread]);
  useEffect(() => {
    if (commentOutcome.status === "idle") return;
    if (commentOutcome.status === "done") setBody("");
    reread();
  }, [commentOutcome, reread]);

  const reasoned = useCallback(() => {
    setAsking(null);
    reread();
  }, [reread]);

  const detail = loaded.state === "ready" ? loaded.detail : null;
  const task = detail?.task ?? null;
  const pending = move.pending || assign.pending || refreshing;
  const last = [move.outcome, assign.outcome].find(
    (outcome) => outcome.status !== "idle",
  );

  const name = (email: string | null) =>
    isolate(staffName(email, list("notAssigned")));

  return (
    <Sheet onOpenChange={(open) => (open ? null : onClose())} open>
      <SheetContent
        aria-describedby={undefined}
        className={sheetFrameClassName}
        side="end"
      >
        <DialogMasthead
          art="/illustrations/dialogs/inspection.svg"
          eyebrow={task ? departments(task.departmentKey) : t("eyebrow")}
          heading={
            task
              ? task.title
              : loaded.state === "missing"
                ? t("notFound")
                : t("loading")
          }
        />

        <DialogBody>
          {task ? (
            <>
              <DialogSection>
                <DialogFacts
                  rows={[
                    [t("status"), <StatusLabel key="s" status={task.status} />],
                    [
                      t("priority"),
                      <PriorityLabel key="p" priority={task.priority} />,
                    ],
                    [t("department"), departments(task.departmentKey)],
                    [
                      t("due"),
                      task.dueOn ? (
                        <span key="d">
                          {formatDay(task.dueOn, locale)}
                          {task.overdue ? ` · ${list("overdue")}` : ""}
                        </span>
                      ) : (
                        list("noDueDate")
                      ),
                    ],
                    [
                      t("raised"),
                      `${formatMoment(task.createdAt, locale, timeZone)} · ${t("raisedBy", { name: name(task.createdByEmail) })}`,
                    ],
                    ...(task.completedAt
                      ? ([
                          [
                            t("completed"),
                            `${formatMoment(task.completedAt, locale, timeZone)} · ${t("raisedBy", { name: name(task.completedByEmail) })}`,
                          ],
                        ] as const)
                      : []),
                    ...(task.statusReason
                      ? ([[t("reason"), task.statusReason]] as const)
                      : []),
                  ]}
                />
              </DialogSection>

              <DialogSection
                {...(mayManage ? { labelFor: "sheet-assignee" } : {})}
                title={t("assignee")}
              >
                {mayManage ? (
                  <Select
                    disabled={pending}
                    onValueChange={(value) =>
                      assign.run({
                        taskId,
                        assigneeId: value === "none" ? "" : value,
                      })
                    }
                    value={task.assigneeUserId ?? "none"}
                  >
                    <SelectTrigger className="w-full" id="sheet-assignee">
                      <SelectValue>
                        {task.assigneeUserId
                          ? name(task.assigneeEmail)
                          : list("notAssigned")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {list("notAssigned")}
                      </SelectItem>
                      {task.assigneeUserId &&
                      !assignees.some(
                        (person) => person.userId === task.assigneeUserId,
                      ) ? (
                        <SelectItem value={task.assigneeUserId}>
                          {name(task.assigneeEmail)}
                        </SelectItem>
                      ) : null}
                      {assignees.map((person) => (
                        <SelectItem key={person.userId} value={person.userId}>
                          {name(person.email)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <p className="m-0 text-sm">
                    {task.assigneeUserId
                      ? name(task.assigneeEmail)
                      : list("notAssigned")}
                  </p>
                )}
              </DialogSection>

              {mayManage ? (
                <DialogSection title={t("actions")} titleId="sheet-actions">
                  {asking ? (
                    <ReasonForm
                      action={asking}
                      from={task.status}
                      limit={limits.reason}
                      locale={locale}
                      onBack={() => setAsking(null)}
                      onDone={reasoned}
                      taskId={taskId}
                    />
                  ) : (
                    <div
                      aria-labelledby="sheet-actions"
                      className="flex flex-wrap gap-2"
                      role="group"
                    >
                      {actionsFor(task.status).map((action) => (
                        <Button
                          disabled={pending}
                          key={action.key}
                          onClick={() =>
                            action.needsReason
                              ? setAsking(action)
                              : move.run({
                                  taskId,
                                  from: task.status,
                                  to: action.to,
                                })
                          }
                          size="sm"
                          type="button"
                          variant={
                            action.key === "complete" ? "default" : "outline"
                          }
                        >
                          {actionLabels(action.key)}
                        </Button>
                      ))}
                    </div>
                  )}
                  <OutcomeMessage outcome={last ?? { status: "idle" }} />
                </DialogSection>
              ) : (
                <DialogSection>
                  <p className="m-0 text-step--1 text-muted-foreground">
                    {t("readOnly")}
                  </p>
                </DialogSection>
              )}

              <DialogSection title={t("description")}>
                <p className="m-0 text-sm whitespace-pre-wrap">
                  {task.description ?? t("noDescription")}
                </p>
              </DialogSection>

              <DialogSection
                title={t("conversation")}
                titleId="sheet-conversation"
              >
                {detail && detail.comments.length > 0 ? (
                  <ol
                    aria-labelledby="sheet-conversation"
                    className="m-0 grid list-none gap-4 p-0"
                  >
                    {detail.comments.map((entry) => (
                      <li className="grid gap-1" key={entry.id}>
                        <p className="m-0 text-step--1 text-muted-foreground">
                          <bdi>{name(entry.authorEmail)}</bdi>
                          {" · "}
                          {formatMoment(entry.createdAt, locale, timeZone)}
                        </p>
                        <p className="m-0 text-sm whitespace-pre-wrap">
                          {entry.body}
                        </p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="m-0 text-sm text-muted-foreground">
                    {t("noComments")}
                  </p>
                )}
                {mayManage ? (
                  <form
                    className="grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (body.trim() === "") return;
                      const form = new FormData(event.currentTarget);
                      startTransition(() => comment(form));
                    }}
                  >
                    <input name="locale" type="hidden" value={locale} />
                    <input name="taskId" type="hidden" value={taskId} />
                    <label
                      className="text-sm font-medium"
                      htmlFor="sheet-comment"
                    >
                      {t("commentLabel")}
                    </label>
                    <Textarea
                      className={textareaClassName}
                      id="sheet-comment"
                      maxLength={limits.comment}
                      name="body"
                      onChange={(event) => setBody(event.target.value)}
                      placeholder={t("commentPlaceholder")}
                      rows={3}
                      value={body}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <OutcomeMessage outcome={commentOutcome} />
                      <Button
                        disabled={commenting || body.trim() === ""}
                        size="sm"
                        type="submit"
                      >
                        {commenting ? t("sending") : t("addComment")}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </DialogSection>
            </>
          ) : loaded.state === "missing" ? (
            <DialogSection>
              <Button
                onClick={reread}
                size="sm"
                type="button"
                variant="outline"
              >
                {t("reload")}
              </Button>
            </DialogSection>
          ) : null}
        </DialogBody>

        <DialogActions hint={mayManage ? t("commentsAreKept") : null}>
          <CancelButton onClick={onClose} type="button">
            {t("close")}
          </CancelButton>
        </DialogActions>
      </SheetContent>
    </Sheet>
  );
}
