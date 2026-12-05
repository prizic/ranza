"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  FormError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import { wallClockOf } from "../../../lib/zoned-instant";
import {
  correctTimeEntryAction,
  recordTimeEntryAction,
  type TimeEntryForm,
} from "../../../server/hr";
import type { TimeEntryRecord } from "../../../server/viewer";
import { useOutcomeText } from "./outcome-text";

export interface EmployeeChoice {
  id: string;
  name: string;
}

/**
 * What the dialog is for: hours for somebody who forgot to clock (HP-DEF-02),
 * or a correction to an entry that is not approved yet (HP-S1-35).
 */
export type TimeEntryTarget =
  | { kind: "record"; employees: readonly EmployeeChoice[]; today: string }
  | { kind: "correct"; entry: TimeEntryRecord };

/**
 * A manager enters or corrects hours.
 *
 * Opens prefilled from where it was opened: a correction from the row it was
 * pressed on, new hours on the working day at the Property with a usual shift,
 * and the end defaulting to the same day as the start, which is the common
 * case. What is typed is read on the Property's clock, and the database decides
 * whether the manager may; a refusal says what to change and keeps what was
 * typed. Hours entered here wait for approval like any other, by somebody else.
 */
export function TimeEntryDialog({
  locale,
  onOpenChange,
  open,
  propertyId,
  target,
  timeZone,
}: {
  locale: SupportedLocale;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  propertyId: string;
  target: TimeEntryTarget;
  timeZone: string;
}) {
  const t = useTranslations("hrProduction.timeClock");
  const outcomeText = useOutcomeText();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);

  const corrected = target.kind === "correct" ? target.entry : null;
  const began = corrected ? wallClockOf(corrected.clockInAt, timeZone) : null;
  const ended = corrected?.clockOutAt
    ? wallClockOf(corrected.clockOutAt, timeZone)
    : null;
  const todayDay = target.kind === "record" ? target.today : "";

  // One employee at the Property is the only choice there is, so it is made.
  const [employeeId, setEmployeeId] = useState(
    (target.kind === "record" && target.employees.length === 1
      ? target.employees[0]?.id
      : undefined) ?? "",
  );
  const [startDay, setStartDay] = useState(began?.day ?? todayDay);
  const [startTime, setStartTime] = useState(began?.time ?? "09:00");
  const [endDay, setEndDay] = useState(ended?.day ?? began?.day ?? todayDay);
  const [endTime, setEndTime] = useState(ended?.time ?? "17:00");
  const [breakMinutes, setBreakMinutes] = useState(
    String(corrected?.breakMinutes ?? 0),
  );
  const [note, setNote] = useState(corrected?.note ?? "");

  const breakValue = /^\d{1,3}$/.test(breakMinutes)
    ? Number(breakMinutes)
    : null;
  const ready =
    breakValue !== null &&
    startDay !== "" &&
    startTime !== "" &&
    endDay !== "" &&
    endTime !== "" &&
    (corrected !== null || employeeId !== "");

  function submit() {
    if (!ready || breakValue === null || isPending) return;
    const form: TimeEntryForm = {
      startDay,
      startTime,
      endDay,
      endTime,
      breakMinutes: breakValue,
      note,
    };
    setFailure(null);
    startTransition(async () => {
      const outcome = corrected
        ? await correctTimeEntryAction(locale, propertyId, corrected.id, form)
        : await recordTimeEntryAction(locale, propertyId, employeeId, form);
      if (outcome.status === "done") {
        onOpenChange(false);
        router.refresh();
        return;
      }
      setFailure(outcomeText(outcome));
    });
  }

  const employees = target.kind === "record" ? target.employees : [];

  return (
    <Dialog
      onOpenChange={(next) => !isPending && onOpenChange(next)}
      open={open}
    >
      <DialogContent className={dialogFrameClassName("small")}>
        <form
          className="grid"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogMasthead
            art="/illustrations/dialogs/payslip.svg"
            eyebrow={t("title")}
            heading={corrected ? corrected.employeeName : t("addTitle")}
          />
          <DialogBody simple>
            <DialogDescription className="m-0 text-sm">
              {corrected ? t("correctBody") : t("addBody")}
            </DialogDescription>

            {corrected === null ? (
              <DialogSection
                labelFor="entry-employee"
                title={t("columns.employee")}
              >
                {employees.length === 0 ? (
                  <p className="m-0 text-step--1 text-muted-foreground">
                    {t("noEmployees")}
                  </p>
                ) : (
                  <Select onValueChange={setEmployeeId} value={employeeId}>
                    <SelectTrigger
                      className={fieldClassName}
                      id="entry-employee"
                    >
                      <SelectValue placeholder={t("chooseEmployee")} />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.map((employee) => (
                        <SelectItem key={employee.id} value={employee.id}>
                          {employee.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </DialogSection>
            ) : null}

            <DialogSection labelFor="entry-start-day" title={t("startLabel")}>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  className={fieldClassName}
                  dir="ltr"
                  disabled={corrected !== null}
                  id="entry-start-day"
                  onChange={(event) => setStartDay(event.target.value)}
                  required
                  type="date"
                  value={startDay}
                />
                <Input
                  aria-label={t("startTime")}
                  className={fieldClassName}
                  dir="ltr"
                  disabled={corrected !== null}
                  onChange={(event) => setStartTime(event.target.value)}
                  required
                  type="time"
                  value={startTime}
                />
              </div>
            </DialogSection>

            <DialogSection labelFor="entry-end-day" title={t("endLabel")}>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  className={fieldClassName}
                  dir="ltr"
                  id="entry-end-day"
                  onChange={(event) => setEndDay(event.target.value)}
                  required
                  type="date"
                  value={endDay}
                />
                <Input
                  aria-label={t("endTime")}
                  className={fieldClassName}
                  dir="ltr"
                  onChange={(event) => setEndTime(event.target.value)}
                  required
                  type="time"
                  value={endTime}
                />
              </div>
            </DialogSection>

            <DialogSection labelFor="entry-break" title={t("breakLabel")}>
              <Input
                className={fieldClassName}
                dir="ltr"
                id="entry-break"
                inputMode="numeric"
                onChange={(event) => setBreakMinutes(event.target.value)}
                value={breakMinutes}
              />
            </DialogSection>

            <DialogSection labelFor="entry-note" title={t("noteLabel")}>
              <Input
                className={fieldClassName}
                id="entry-note"
                maxLength={500}
                onChange={(event) => setNote(event.target.value)}
                value={note}
              />
            </DialogSection>

            {failure ? (
              <div aria-live="polite">
                <FormError>{failure}</FormError>
              </div>
            ) : null}
          </DialogBody>
          <DialogActions hint={ready ? null : t("entryHint")}>
            <CancelButton
              disabled={isPending}
              onClick={() => onOpenChange(false)}
              type="button"
            >
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={isPending || !ready} type="submit">
              {isPending ? t("working") : t("saveEntry")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
