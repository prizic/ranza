"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatDate, formatTime, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  FormError,
  Input,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import { Clock } from "lucide-react";
import { clockInAction, clockOutAction } from "../../../server/hr";
import type { MyTimeClock, TimeEntryRecord } from "../../../server/viewer";
import { useOutcomeText } from "./outcome-text";

/**
 * The signed-in person's own clock: whether it is running, clocking in and
 * out, and what they recorded lately.
 *
 * One card for the HR screen's Time clock tab and for Today (HP-DEF-04), so a
 * Staff Member with no `hr.view` clocks in where they already start their day.
 * The database decides whether they may (`app.hr_clock_in` finds the employee
 * record linked to their login); this only asks, and says what it answered.
 */
export function MyClock({
  compact = false,
  locale,
  mine,
  propertyId,
  timeZone,
}: {
  /** Today's card: the running state and the one button, without the history. */
  compact?: boolean;
  locale: SupportedLocale;
  mine: MyTimeClock;
  propertyId: string;
  timeZone: string;
}) {
  const t = useTranslations("hrProduction.timeClock");
  const outcomeText = useOutcomeText();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [breakMinutes, setBreakMinutes] = useState("0");
  const [note, setNote] = useState("");

  const time = (value: Date) => formatTime(new Date(value), locale, timeZone);
  const dayOf = (value: Date) =>
    formatDate(new Date(value), locale, { timeZone });
  const worked = (minutes: number | null) =>
    minutes === null
      ? ""
      : t("worked", {
          hours: Math.floor(minutes / 60),
          minutes: minutes % 60,
        });

  const run = (
    work: () => Promise<Parameters<typeof outcomeText>[0]>,
    onDone?: () => void,
  ) => {
    setFailure(null);
    startTransition(async () => {
      const outcome = await work();
      if (outcome.status === "done") {
        onDone?.();
        router.refresh();
      }
      setFailure(outcomeText(outcome));
    });
  };

  const stateOf = (entry: TimeEntryRecord) =>
    entry.clockOutAt === null
      ? "open"
      : entry.approvedAt === null
        ? "waiting"
        : "approved";

  const breakValue = /^\d{1,3}$/.test(breakMinutes)
    ? Number(breakMinutes)
    : null;

  return (
    <>
      <Card className="border-border" data-testid="my-time-clock">
        <CardHeader className="p-4 pb-2">
          <CardTitle className="text-step-0 font-semibold">
            {t("mineTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-4 pt-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 flex items-center gap-2 text-step--1 text-foreground">
              <Clock
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
              {mine.open
                ? t("clockedInSince", { time: time(mine.open.clockInAt) })
                : t("notClocked")}
            </p>
            {mine.open ? (
              <Button
                disabled={isPending}
                onClick={() => {
                  setFailure(null);
                  setLeaving(true);
                }}
                type="button"
              >
                {t("clockOut")}
              </Button>
            ) : (
              <Button
                disabled={isPending}
                onClick={() => run(() => clockInAction(locale, propertyId))}
                type="button"
              >
                {isPending ? t("clockingIn") : t("clockIn")}
              </Button>
            )}
          </div>
          {failure && !leaving ? (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              {failure}
            </div>
          ) : null}

          {compact ? null : (
            <div>
              <h3 className="mb-1 text-step--1 font-semibold text-foreground">
                {t("recent")}
              </h3>
              {mine.recent.length === 0 ? (
                <p className="m-0 text-step--1 text-muted-foreground">
                  {t("noEntries")}
                </p>
              ) : (
                <ul className="space-y-1 text-step--1 text-muted-foreground">
                  {mine.recent.slice(0, 5).map((entry) => (
                    <li key={entry.id}>
                      {dayOf(entry.clockInAt)}, {time(entry.clockInAt)}
                      {entry.clockOutAt
                        ? ` – ${time(entry.clockOutAt)}`
                        : ""} · {worked(entry.workedMinutes)} ·{" "}
                      {t(`states.${stateOf(entry)}`)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={leaving}
        onOpenChange={(isOpen) => {
          if (isPending) return;
          setLeaving(isOpen);
        }}
      >
        <DialogContent className={dialogFrameClassName("small")}>
          <form
            className="grid"
            onSubmit={(event) => {
              event.preventDefault();
              if (breakValue === null) return;
              run(
                () => clockOutAction(locale, propertyId, breakValue, note),
                () => {
                  setLeaving(false);
                  setBreakMinutes("0");
                  setNote("");
                },
              );
            }}
          >
            <DialogMasthead
              art="/illustrations/dialogs/payslip.svg"
              eyebrow={t("clockOutTitle")}
              heading={t("mineTitle")}
            />
            <DialogBody simple>
              <DialogDescription className="m-0 text-sm">
                {t("clockOutBody")}
              </DialogDescription>
              <DialogSection labelFor="clock-break" title={t("breakLabel")}>
                <Input
                  className={fieldClassName}
                  dir="ltr"
                  id="clock-break"
                  inputMode="numeric"
                  onChange={(event) => setBreakMinutes(event.target.value)}
                  value={breakMinutes}
                />
              </DialogSection>
              <DialogSection labelFor="clock-note" title={t("noteLabel")}>
                <Input
                  className={fieldClassName}
                  id="clock-note"
                  maxLength={300}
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
            <DialogActions>
              <CancelButton
                disabled={isPending}
                onClick={() => setLeaving(false)}
                type="button"
              >
                {t("cancel")}
              </CancelButton>
              <ArrowButton
                disabled={isPending || breakValue === null}
                type="submit"
              >
                {isPending ? t("working") : t("confirmOut")}
              </ArrowButton>
            </DialogActions>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
