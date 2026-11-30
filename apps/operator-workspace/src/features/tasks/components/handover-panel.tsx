"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { HandoverBoard, ShiftLabel } from "@ranza/adapter-tasks";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  ChoiceGroup,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  textareaClassName,
} from "@ranza/ui";
import { staffName } from "../../../lib/staff-name";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import {
  acknowledgeHandover,
  writeHandover,
  type TasksOutcome,
} from "../../../server/tasks";
import { formatDay, formatMoment } from "../format";
import { DEPARTMENTS, SHIFTS } from "../model";
import { PriorityLabel, StatusLabel } from "./look";
import { OutcomeMessage } from "./outcome-message";
import { useCommand } from "./use-command";

/**
 * The note one shift leaves the next, and the notes already left.
 *
 * The form says what it will carry before it is sent: the department's open
 * high and urgent tasks are attached for the writer, and the list shows them
 * so nobody is surprised by what the next shift reads. Acknowledging is one
 * press, offered to whoever did not write the note, once.
 */
export function HandoverPanel({
  board,
  department,
  onDepartmentChange,
  defaultShift,
  locale,
  timeZone,
  propertyId,
  propertyName,
  limits,
}: {
  board: HandoverBoard;
  department: string;
  onDepartmentChange: (department: string) => void;
  defaultShift: ShiftLabel;
  locale: SupportedLocale;
  timeZone: string;
  propertyId: string;
  propertyName: string;
  limits: { summary: number };
}) {
  const t = useTranslations("tasks.handover");
  const departments = useTranslations("tasks.departments");
  const [outcome, act, pending] = useActionState<TasksOutcome, FormData>(
    writeHandover,
    { status: "idle" },
  );
  const [shift, setShift] = useState<ShiftLabel>(defaultShift);
  const [shiftDate, setShiftDate] = useState(board.today);
  const [summary, setSummary] = useState("");

  useEffect(() => {
    if (outcome.status === "done") setSummary("");
  }, [outcome]);

  const ready = summary.trim().length > 0;

  return (
    <div className="grid gap-8">
      <p className="m-0 max-w-prose text-step--1 text-muted-foreground">
        {t("intro")}
      </p>

      {board.mayHandover ? (
        <form
          className="grid max-w-2xl gap-4"
          onSubmit={submitWithoutReset(act)}
        >
          <h3 className="m-0 text-step-1 font-normal">{t("newHeading")}</h3>
          <input name="locale" type="hidden" value={locale} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <input name="departmentKey" type="hidden" value={department} />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label
                className="text-sm font-medium"
                htmlFor="handover-department"
              >
                {t("department")}
              </label>
              <Select onValueChange={onDepartmentChange} value={department}>
                <SelectTrigger className="w-full" id="handover-department">
                  <SelectValue>
                    {departments(department as (typeof DEPARTMENTS)[number])}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {DEPARTMENTS.map((key) => (
                    <SelectItem key={key} value={key}>
                      {departments(key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <label className="text-sm font-medium" htmlFor="handover-date">
                {t("date")}
              </label>
              <input
                className="h-9 rounded-md border bg-background px-3 text-sm"
                id="handover-date"
                name="shiftDate"
                onChange={(event) => setShiftDate(event.target.value)}
                required
                type="date"
                value={shiftDate}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <span className="text-sm font-medium" id="handover-shift">
              {t("shift")}
            </span>
            <ChoiceGroup
              labelledBy="handover-shift"
              name="shiftLabel"
              onChange={(value) => setShift(value as ShiftLabel)}
              options={SHIFTS.map((value) => ({
                label: t(`shifts.${value}`),
                value,
              }))}
              value={shift}
            />
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm font-medium" htmlFor="handover-summary">
              {t("summary")}
            </label>
            <Textarea
              className={textareaClassName}
              id="handover-summary"
              maxLength={limits.summary}
              name="summary"
              onChange={(event) => setSummary(event.target.value)}
              placeholder={t("summaryPlaceholder")}
              required
              rows={4}
              value={summary}
            />
          </div>

          <section
            aria-labelledby="handover-carries"
            className="grid gap-2 border-s-2 ps-4"
          >
            <h4 className="m-0 text-sm font-semibold" id="handover-carries">
              {t("carriesLead")} {t("carries", { count: board.preview.length })}
            </h4>
            {board.preview.length === 0 ? (
              <p className="m-0 text-step--1 text-muted-foreground">
                {t("carriesNone")}
              </p>
            ) : (
              <ul className="m-0 grid list-none gap-1 p-0">
                {board.preview.map((task) => (
                  <li
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
                    key={task.id}
                  >
                    <bdi className="wrap-anywhere">{task.title}</bdi>
                    <span className="flex gap-4 text-step--1 text-muted-foreground">
                      <StatusLabel status={task.status} />
                      <PriorityLabel priority={task.priority} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="m-0 text-step--1 text-muted-foreground">
              {t("carriesHint")}
            </p>
          </section>

          <OutcomeMessage outcome={outcome} />
          <div className="flex items-center justify-between gap-4">
            <p className="m-0 text-step--1 text-muted-foreground">
              {ready ? null : t("missing")}
            </p>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending ? t("saving") : t("send")}
            </ArrowButton>
          </div>
        </form>
      ) : (
        <p className="m-0 text-step--1 text-muted-foreground">
          {t("readOnly")}
        </p>
      )}

      <section aria-labelledby="handover-recent" className="grid gap-3">
        <h3 className="m-0 text-step-1 font-normal" id="handover-recent">
          {t("listHeading")}
        </h3>
        {board.handovers.length === 0 ? (
          <EmptyState
            description={t("emptyDescription")}
            title={t("emptyTitle", { property: propertyName })}
          />
        ) : (
          <ol className="m-0 grid list-none divide-y border-y p-0">
            {board.handovers.map((handover) => (
              <HandoverRow
                handover={handover}
                key={handover.id}
                locale={locale}
                timeZone={timeZone}
              />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function HandoverRow({
  handover,
  locale,
  timeZone,
}: {
  handover: HandoverBoard["handovers"][number];
  locale: SupportedLocale;
  timeZone: string;
}) {
  const t = useTranslations("tasks.handover");
  const departments = useTranslations("tasks.departments");
  const acknowledge = useCommand(acknowledgeHandover, locale);
  const acknowledged = handover.acknowledgedAt !== null;

  return (
    <li className="grid gap-2 py-4">
      <p className="m-0 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-medium">
          {t(`shifts.${handover.shiftLabel}`)} ·{" "}
          {formatDay(handover.shiftDate, locale)}
        </span>
        <span className="text-step--1 text-muted-foreground">
          {departments(handover.departmentKey)}
        </span>
        <span className="text-step--1 text-muted-foreground">
          {t("writtenBy", {
            name: isolate(staffName(handover.authorEmail, "—")),
          })}
          {" · "}
          {formatMoment(handover.createdAt, locale, timeZone)}
        </span>
      </p>
      <p className="m-0 max-w-prose whitespace-pre-wrap text-sm">
        {handover.summary}
      </p>
      <div className="grid gap-1">
        <p className="m-0 text-step--1 font-medium">
          {t("carried", {
            count: handover.tasks.length + handover.hiddenTaskCount,
          })}
        </p>
        {handover.tasks.length > 0 ? (
          <ul className="m-0 grid list-none gap-1 p-0">
            {handover.tasks.map((task) => (
              <li
                className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
                key={task.id}
              >
                <bdi className="wrap-anywhere">{task.title}</bdi>
                <span className="flex gap-4 text-step--1 text-muted-foreground">
                  <StatusLabel status={task.status} />
                  <PriorityLabel priority={task.priority} />
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {handover.hiddenTaskCount > 0 ? (
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("hiddenTasks", { count: handover.hiddenTaskCount })}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {acknowledged ? (
          <p className="m-0 text-step--1">
            {t("acknowledgedBy", {
              name: isolate(staffName(handover.acknowledgedByEmail, "—")),
              when: formatMoment(
                handover.acknowledgedAt as Date,
                locale,
                timeZone,
              ),
            })}
          </p>
        ) : (
          <>
            <p className="m-0 text-step--1 text-muted-foreground">
              {handover.mayAcknowledge ? t("waiting") : t("waitingForNext")}
            </p>
            {handover.mayAcknowledge ? (
              <Button
                disabled={acknowledge.pending}
                onClick={() => acknowledge.run({ handoverId: handover.id })}
                size="sm"
                type="button"
              >
                {t("acknowledge")}
              </Button>
            ) : null}
          </>
        )}
      </div>
      <OutcomeMessage outcome={acknowledge.outcome} />
    </li>
  );
}
