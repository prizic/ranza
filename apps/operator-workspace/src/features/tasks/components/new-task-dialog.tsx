"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type {
  Assignee,
  DepartmentKey,
  TaskPriority,
} from "@ranza/adapter-tasks";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  CancelButton,
  ChoiceGroup,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import { staffName } from "../../../lib/staff-name";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { raiseTask, type TasksOutcome } from "../../../server/tasks";
import { DEPARTMENTS, PRIORITIES } from "../model";
import { OutcomeMessage } from "./outcome-message";

const MIN_TITLE = 3;

/**
 * Raising a task. The department starts as the one the list is looking at, or
 * the last one a task was raised for, because a desk raises several for one
 * department in a row; the date, the priority and the assignee are optional
 * and the one thing required is a title.
 */
export function NewTaskDialog({
  locale,
  propertyId,
  propertyName,
  today,
  assignees,
  viewerId,
  initialDepartment,
  limits,
  onClose,
  onDone,
}: {
  locale: SupportedLocale;
  propertyId: string;
  propertyName: string;
  today: string;
  assignees: readonly Assignee[];
  viewerId: string;
  initialDepartment: DepartmentKey;
  limits: { title: number; description: number };
  onClose: () => void;
  onDone: (outcome: TasksOutcome, department: DepartmentKey) => void;
}) {
  const t = useTranslations("tasks.newDialog");
  const departments = useTranslations("tasks.departments");
  const priorities = useTranslations("tasks.priorities");
  const all = useTranslations();
  const [outcome, act, pending] = useActionState<TasksOutcome, FormData>(
    raiseTask,
    { status: "idle" },
  );
  const [title, setTitle] = useState("");
  const [department, setDepartment] =
    useState<DepartmentKey>(initialDepartment);
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [dueOn, setDueOn] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [details, setDetails] = useState("");

  useEffect(() => {
    if (outcome.status !== "done") return;
    onDone(outcome, department);
    onClose();
  }, [outcome, department, onDone, onClose]);

  const ready = title.trim().length >= MIN_TITLE;
  const me = assignees.find((person) => person.userId === viewerId);
  const others = assignees.filter((person) => person.userId !== viewerId);
  const required = { label: all("dialogTagRequired"), required: true } as const;
  const optional = {
    label: all("dialogTagOptional"),
    required: false,
  } as const;

  return (
    <Dialog onOpenChange={(open) => (open ? null : onClose())} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            art="/illustrations/dialogs/inspection.svg"
            eyebrow={t("eyebrow")}
            heading={t("heading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <input name="departmentKey" type="hidden" value={department} />
          <input name="assigneeId" type="hidden" value={assigneeId} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("description", { property: propertyName })}
            </DialogDescription>

            <DialogSection
              labelFor="task-title"
              tag={required}
              title={t("title")}
            >
              <Input
                autoComplete="off"
                autoFocus
                className={fieldClassName}
                id="task-title"
                maxLength={limits.title}
                minLength={MIN_TITLE}
                name="title"
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t("titlePlaceholder")}
                required
                value={title}
              />
            </DialogSection>

            <DialogSection labelFor="task-department" title={t("department")}>
              <Select
                onValueChange={(value) => setDepartment(value as DepartmentKey)}
                value={department}
              >
                <SelectTrigger className="w-full" id="task-department">
                  <SelectValue>{departments(department)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {DEPARTMENTS.map((key) => (
                    <SelectItem key={key} value={key}>
                      {departments(key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogSection>

            <DialogSection title={t("priority")} titleId="task-priority">
              <ChoiceGroup
                labelledBy="task-priority"
                name="priority"
                onChange={(value) => setPriority(value as TaskPriority)}
                options={PRIORITIES.map((value) => ({
                  label: priorities(value),
                  value,
                }))}
                value={priority}
              />
            </DialogSection>

            <DialogSection
              hint={t("dueHint")}
              labelFor="task-due"
              tag={optional}
              title={t("due")}
            >
              <Input
                className={fieldClassName}
                id="task-due"
                min={today}
                name="dueOn"
                onChange={(event) => setDueOn(event.target.value)}
                type="date"
                value={dueOn}
              />
            </DialogSection>

            <DialogSection
              labelFor="task-assignee"
              tag={optional}
              title={t("assignee")}
            >
              <Select
                onValueChange={(value) =>
                  setAssigneeId(value === "later" ? "" : value)
                }
                value={assigneeId === "" ? "later" : assigneeId}
              >
                <SelectTrigger className="w-full" id="task-assignee">
                  <SelectValue>
                    {assigneeId === ""
                      ? t("assignLater")
                      : assigneeId === viewerId
                        ? t("assignMe")
                        : staffName(
                            assignees.find(
                              (person) => person.userId === assigneeId,
                            )?.email ?? null,
                            "",
                          )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="later">{t("assignLater")}</SelectItem>
                  {me ? (
                    <SelectItem value={me.userId}>{t("assignMe")}</SelectItem>
                  ) : null}
                  {others.map((person) => (
                    <SelectItem key={person.userId} value={person.userId}>
                      {isolate(staffName(person.email, ""))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogSection>

            <DialogSection
              labelFor="task-details"
              tag={optional}
              title={t("details")}
            >
              <Textarea
                className={textareaClassName}
                id="task-details"
                maxLength={limits.description}
                name="description"
                onChange={(event) => setDetails(event.target.value)}
                rows={3}
                value={details}
              />
            </DialogSection>

            <div aria-live="polite" className="py-5 empty:hidden">
              <OutcomeMessage outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={ready ? null : t("missing")}>
            <CancelButton onClick={onClose} type="button">
              {t("close")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending ? t("saving") : t("send")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
