"use client";

import { useState, useTransition } from "react";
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
  EmptyState,
  FormError,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import { Clock } from "lucide-react";
import {
  approveTimeEntryAction,
  clockInAction,
  clockOutAction,
} from "../../../server/hr";
import type { MyTimeClock, TimeEntryRecord } from "../../../server/viewer";
import { useOutcomeText } from "./outcome-text";

interface TimeClockCardProps {
  mine: MyTimeClock;
  entries: readonly TimeEntryRecord[];
  /** Whether to offer approval: `hr.manage` at this Property. */
  canManage: boolean;
  locale: SupportedLocale;
  propertyId: string;
  timeZone: string;
}

export function TimeClockCard({
  mine,
  entries,
  canManage,
  locale,
  propertyId,
  timeZone,
}: TimeClockCardProps) {
  const t = useTranslations("hrProduction.timeClock");
  const outcomeText = useOutcomeText();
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
      if (outcome.status === "done") onDone?.();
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
    <div className="space-y-4">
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
        </CardContent>
      </Card>

      {canManage ? (
        <Card className="border-border" data-testid="time-approval">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-step-0 font-semibold">
              {t("teamTitle")}
            </CardTitle>
            <p className="m-0 text-step--1 text-muted-foreground">
              {t("teamDescription")}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            {entries.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t("title")} description={t("noTeam")} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border">
                      <TableHead>{t("columns.employee")}</TableHead>
                      <TableHead>{t("columns.day")}</TableHead>
                      <TableHead>{t("columns.times")}</TableHead>
                      <TableHead className="text-end">
                        {t("columns.break")}
                      </TableHead>
                      <TableHead className="text-end">
                        {t("columns.worked")}
                      </TableHead>
                      <TableHead>{t("columns.state")}</TableHead>
                      <TableHead className="w-28">
                        <span className="sr-only">{t("approve")}</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.map((entry) => {
                      const state = stateOf(entry);
                      const own = entry.isOwn;
                      return (
                        <TableRow
                          className="border-border"
                          data-state={state}
                          key={entry.id}
                        >
                          <TableCell className="p-3 text-step--1 font-medium">
                            {entry.employeeName}
                            <div className="text-step--2 font-normal text-muted-foreground">
                              {t(`sources.${entry.source}`)}
                            </div>
                          </TableCell>
                          <TableCell className="text-step--1">
                            {dayOf(entry.clockInAt)}
                          </TableCell>
                          <TableCell className="font-mono text-step--1">
                            {time(entry.clockInAt)}
                            {entry.clockOutAt
                              ? ` – ${time(entry.clockOutAt)}`
                              : ""}
                          </TableCell>
                          <TableCell className="text-end font-mono text-step--1">
                            {entry.breakMinutes}
                          </TableCell>
                          <TableCell className="text-end font-mono text-step--1">
                            {worked(entry.workedMinutes)}
                          </TableCell>
                          <TableCell className="text-step--1 text-muted-foreground">
                            {t(`states.${state}`)}
                          </TableCell>
                          <TableCell className="p-3 text-end">
                            {state === "waiting" ? (
                              own ? (
                                <span className="text-step--2 text-muted-foreground">
                                  {t("ownHours")}
                                </span>
                              ) : (
                                <Button
                                  aria-label={t("approveFor", {
                                    name: entry.employeeName,
                                  })}
                                  disabled={isPending}
                                  onClick={() =>
                                    run(() =>
                                      approveTimeEntryAction(
                                        locale,
                                        propertyId,
                                        entry.id,
                                      ),
                                    )
                                  }
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                >
                                  {t("approve")}
                                </Button>
                              )
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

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
    </div>
  );
}
