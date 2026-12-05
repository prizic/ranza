"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatDate, formatTime, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { Pencil, Plus } from "lucide-react";
import { approveTimeEntryAction } from "../../../server/hr";
import type { MyTimeClock, TimeEntryRecord } from "../../../server/viewer";
import { MyClock } from "./my-clock";
import {
  TimeEntryDialog,
  type EmployeeChoice,
  type TimeEntryTarget,
} from "./time-entry-dialog";
import { useOutcomeText } from "./outcome-text";

interface TimeClockCardProps {
  mine: MyTimeClock;
  entries: readonly TimeEntryRecord[];
  /** Whether to offer approval: `hr.manage` at this Property. */
  canManage: boolean;
  /** Who a manager may record hours for: the active employees of this Property. */
  employees: readonly EmployeeChoice[];
  locale: SupportedLocale;
  propertyId: string;
  /** The Property's own date, which new hours start on. */
  today: string;
  timeZone: string;
}

export function TimeClockCard({
  mine,
  entries,
  canManage,
  employees,
  locale,
  propertyId,
  today,
  timeZone,
}: TimeClockCardProps) {
  const t = useTranslations("hrProduction.timeClock");
  const outcomeText = useOutcomeText();
  const [isPending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  // Keyed by what it is for, so a dialog opened for another entry starts from
  // that entry and never from what was typed for the last one.
  const [dialog, setDialog] = useState<{
    key: string;
    target: TimeEntryTarget;
  } | null>(null);
  const router = useRouter();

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

  return (
    <div className="space-y-4">
      <MyClock
        locale={locale}
        mine={mine}
        propertyId={propertyId}
        timeZone={timeZone}
      />

      {canManage ? (
        <Card className="border-border" data-testid="time-approval">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 p-4 pb-2">
            <div className="space-y-1">
              <CardTitle className="text-step-0 font-semibold">
                {t("teamTitle")}
              </CardTitle>
              <p className="m-0 text-step--1 text-muted-foreground">
                {t("teamDescription")}
              </p>
            </div>
            <Button
              onClick={() =>
                setDialog({
                  key: "record",
                  target: { kind: "record", employees, today },
                })
              }
              size="sm"
              type="button"
              variant="outline"
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("addHours")}
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {failure ? (
              <div
                role="alert"
                className="m-4 mb-0 rounded-md bg-destructive/10 p-3 text-sm font-medium text-destructive"
              >
                {failure}
              </div>
            ) : null}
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
                      <TableHead className="w-48">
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
                          <TableCell className="space-x-2 p-3 text-end rtl:space-x-reverse">
                            {state !== "approved" ? (
                              <Button
                                aria-label={t("correctFor", {
                                  name: entry.employeeName,
                                })}
                                onClick={() =>
                                  setDialog({
                                    key: entry.id,
                                    target: { kind: "correct", entry },
                                  })
                                }
                                size="sm"
                                type="button"
                                variant="ghost"
                              >
                                <Pencil aria-hidden="true" className="size-4" />
                                {t("correct")}
                              </Button>
                            ) : null}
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

      {dialog ? (
        <TimeEntryDialog
          key={dialog.key}
          locale={locale}
          onOpenChange={(open) => !open && setDialog(null)}
          open
          propertyId={propertyId}
          target={dialog.target}
          timeZone={timeZone}
        />
      ) : null}
    </div>
  );
}
