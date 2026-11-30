"use client";

import { useLocale, useTranslations } from "next-intl";
import type { AccountingPeriod } from "@ranza/platform-finance";
import {
  EmptyState,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { formatDate, formatMoney } from "@ranza/i18n";
import type { SupportedLocale } from "@ranza/i18n";
import {
  closePeriod,
  createPeriod,
  reopenPeriod,
} from "../../../server/accounting-actions";
import { dayDate } from "../day";
import { BooksDialog, BooksField, BooksNote } from "./books-dialog";

/**
 * The periods the Organization closes. A closed period refuses a person's
 * entry dated inside it and moves the worker's to the first open day, so the
 * list says, for each, whether it is open, and what was in it when it closed.
 *
 * A period can only be closed once it has ended, which is why Close is offered
 * only then; the database says it again for a stale page.
 */
export function PeriodsPanel({
  maySave,
  organizationId,
  periods,
  today,
}: {
  /** Whether the viewer keeps the books: decides whether the controls show. */
  maySave: boolean;
  organizationId: string;
  periods: readonly AccountingPeriod[];
  today: string;
}) {
  const t = useTranslations("ledger");
  const locale = useLocale() as SupportedLocale;
  const day = (value: string) =>
    formatDate(dayDate(value), locale, { timeZone: "UTC" });

  return (
    <div className="mt-4 grid gap-4">
      {maySave ? (
        <div className="flex justify-end">
          <BooksDialog
            action={createPeriod}
            art="/illustrations/dialogs/close-day.svg"
            eyebrow={t("periodEyebrow")}
            heading={t("periodNewTitle")}
            hidden={{ organization: organizationId }}
            locale={locale}
            submit={t("periodCreate")}
            submitting={t("saving")}
            trigger={t("periodNew")}
            triggerVariant="default"
          >
            <BooksField
              hint={t("periodCodeHint")}
              id="period-code"
              maxLength={32}
              name="code"
              title={t("periodCode")}
            />
            <BooksField
              id="period-name"
              maxLength={120}
              name="name"
              title={t("periodName")}
            />
            <BooksField
              id="period-starts"
              name="startsOn"
              title={t("periodStarts")}
              type="date"
            />
            <BooksField
              id="period-ends"
              name="endsOn"
              title={t("periodEnds")}
              type="date"
            />
          </BooksDialog>
        </div>
      ) : null}

      {periods.length === 0 ? (
        <EmptyState
          description={t("periodsEmptyDescription")}
          title={t("periodsEmptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableCaption className="sr-only">{t("periodsTab")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t("periodCode")}</TableHead>
                <TableHead>{t("periodName")}</TableHead>
                <TableHead>{t("periodSpan")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead>{t("periodSnapshot")}</TableHead>
                {maySave ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {periods.map((period) => {
                const ended = period.endsOn < today;
                return (
                  <TableRow key={period.id}>
                    <TableCell className="tabular-nums">
                      {period.code}
                    </TableCell>
                    <TableCell>{period.name}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {day(period.startsOn)} – {day(period.endsOn)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={
                          period.status === "closed"
                            ? "font-medium"
                            : "text-muted-foreground"
                        }
                      >
                        {t(`periodStatus.${period.status}`)}
                      </span>
                      {period.status === "closed" && period.closedAt ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {day(period.closedAt.toISOString().slice(0, 10))}
                          {period.closeNote ? ` · ${period.closeNote}` : ""}
                        </span>
                      ) : null}
                      {period.status === "open" && period.reopenReason ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {t("reopenedBecause", {
                            reason: period.reopenReason,
                          })}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-step--1">
                      {period.closeSnapshot && period.status === "closed"
                        ? period.closeSnapshot.map((total) => (
                            <span className="block" key={total.currency}>
                              {t("snapshotLine", {
                                count: total.entryCount,
                                amount: formatMoney(
                                  total.debitMinor,
                                  total.currency,
                                  locale,
                                ),
                              })}
                            </span>
                          ))
                        : null}
                    </TableCell>
                    {maySave ? (
                      <TableCell className="text-end">
                        {period.status === "open" ? (
                          <BooksDialog
                            action={closePeriod}
                            art="/illustrations/dialogs/close-day.svg"
                            eyebrow={t("closeEyebrow")}
                            heading={t("closeTitle", { name: period.name })}
                            hidden={{ period: period.id }}
                            locale={locale}
                            submit={t("closeSubmit")}
                            submitting={t("saving")}
                            trigger={t("close")}
                          >
                            <p className="m-0 text-sm text-muted-foreground">
                              {ended ? t("closeEffect") : t("closeNotEnded")}
                            </p>
                            <BooksNote
                              id={`close-note-${period.id}`}
                              name="note"
                              required={false}
                              title={t("closeNote")}
                            />
                          </BooksDialog>
                        ) : (
                          <BooksDialog
                            action={reopenPeriod}
                            art="/illustrations/dialogs/undo-check-in.svg"
                            eyebrow={t("reopenEyebrow")}
                            heading={t("reopenTitle", { name: period.name })}
                            hidden={{ period: period.id }}
                            locale={locale}
                            submit={t("reopenSubmit")}
                            submitting={t("saving")}
                            tone="danger"
                            trigger={t("reopen")}
                          >
                            <p className="m-0 text-sm text-muted-foreground">
                              {t("reopenEffect")}
                            </p>
                            <BooksNote
                              hint={t("reasonHint")}
                              id={`reopen-reason-${period.id}`}
                              name="reason"
                              title={t("reason")}
                            />
                          </BooksDialog>
                        )}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
