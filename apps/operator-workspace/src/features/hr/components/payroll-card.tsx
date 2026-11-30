"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  CancelButton,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ChoiceGroup,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogNotice,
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
  TickRow,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  TriangleAlert,
} from "lucide-react";
import type {
  PayrollPeriodSummary,
  PayslipRecord,
} from "../../../server/viewer";
import {
  adjustPayrollAction,
  approvePayrollAction,
  exportBankTransferAction,
  exportStatutoryAction,
  recordPayoutsAction,
  reversePayrollAction,
  type HrExportOutcome,
} from "../../../server/hr";
import { downloadFile } from "./download-file";
import { useOutcomeText } from "./outcome-text";
import { PayslipDrawer } from "./payslip-drawer";

interface PayrollCardProps {
  /**
   * Null for somebody who does not reach every Property: a payroll run has no
   * Property to narrow to, so there is nothing of it to show them.
   */
  payroll: PayrollPeriodSummary | null;
  canManage: boolean;
  rights: { managePayroll: boolean; approvePayroll: boolean };
  locale: SupportedLocale;
  propertyId: string;
  /** The Property's own calendar date, `YYYY-MM-DD`: the last month worth opening. */
  today: string;
  onShowEmployees: () => void;
  onShowRules: () => void;
  onShowTimeClock: () => void;
}

type Dialogue = "approve" | "reverse" | "adjust" | "payouts" | null;

/** The period `delta` months from `period` (`YYYY-MM`). */
function shiftPeriod(period: string, delta: number): string {
  const [year = 0, month = 1] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1))
    .toISOString()
    .slice(0, 7);
}

export function PayrollCard({
  payroll,
  canManage,
  rights,
  locale,
  propertyId,
  today,
  onShowEmployees,
  onShowRules,
  onShowTimeClock,
}: PayrollCardProps) {
  const t = useTranslations("hr.payroll");
  const p = useTranslations("hrProduction.payroll");
  const all = useTranslations();
  const outcomeText = useOutcomeText();
  const [isPending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue>(null);
  const [understood, setUnderstood] = useState(false);
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const [result, setResult] = useState("paid");
  const [bankReference, setBankReference] = useState("");
  const [failureReason, setFailureReason] = useState("");
  const [attemptKey, setAttemptKey] = useState(() => crypto.randomUUID());
  const [selectedPayslip, setSelectedPayslip] = useState<PayslipRecord | null>(
    null,
  );

  if (!payroll) {
    return (
      <EmptyState
        title={t("needsReach.title")}
        description={t("needsReach.description")}
      />
    );
  }

  const { currency } = payroll;
  const money = (amountMinor: number) =>
    currency ? formatMoney(amountMinor, currency, locale) : "";

  const close = () => {
    setDialogue(null);
    setUnderstood(false);
    setReason("");
    setFailureReason("");
    setBankReference("");
    setAttemptKey(crypto.randomUUID());
  };

  /** Runs a command; closes the dialogue when it lands and says why when it does not. */
  const perform = (work: () => Promise<Parameters<typeof outcomeText>[0]>) => {
    setFailure(null);
    setNotice(null);
    startTransition(async () => {
      const outcome = await work();
      setFailure(outcomeText(outcome));
      if (outcome.status === "done") close();
    });
  };

  const exportFile = (work: () => Promise<HrExportOutcome>) => {
    setFailure(null);
    setNotice(null);
    startTransition(async () => {
      const outcome = await work();
      if (outcome.status !== "exported") {
        setFailure(outcomeText(outcome));
        return;
      }
      downloadFile(outcome.file);
      const included = p("exported.included", {
        count: outcome.file.included,
        filename: outcome.file.filename,
      });
      setNotice(
        outcome.file.skipped.length === 0
          ? included
          : `${included} ${p("exported.skipped", {
              count: outcome.file.skipped.length,
              names: outcome.file.skipped
                .map(
                  (entry) =>
                    `${entry.employeeName} (${p(`exported.reasons.${entry.reason}`)})`,
                )
                .join(", "),
            })}`,
      );
    });
  };

  const periodHref = (period: string, extra = "") =>
    `/${locale}/hr?property=${propertyId}&tab=payroll&period=${period}${extra}`;
  const currencyHref = (code: string) =>
    periodHref(payroll.period, `&currency=${code}`);
  const monthName = (period: string) =>
    formatDate(new Date(`${period}-01T00:00:00Z`), locale, {
      day: undefined,
      month: "long",
      timeZone: "UTC",
    });
  const lastMonth = today.slice(0, 7);
  const next = shiftPeriod(payroll.period, 1);

  const isRegular = payroll.kind === "regular";
  const canApprove =
    payroll.status === "draft" && canManage && payroll.blocker === null;
  const runId = payroll.runId;
  const payable = payroll.payslips.filter(
    (slip) =>
      !slip.isReversal &&
      slip.netPayMinor > 0 &&
      slip.payout?.status !== "paid",
  );
  const standing =
    payroll.status === "approved" &&
    !payroll.reversed &&
    payroll.kind !== "reversal";
  const mayPay = standing && rights.managePayroll;
  const mayReverse = standing && rights.approvePayroll;
  const mayExport =
    payroll.status === "approved" &&
    (rights.managePayroll || rights.approvePayroll);
  const mayAdjust =
    isRegular &&
    payroll.reversed &&
    rights.approvePayroll &&
    canManage &&
    !payroll.corrections.some(
      (entry) => entry.kind === "adjustment" && entry.status === "approved",
    );
  const showsPayout =
    payroll.status === "approved" &&
    (rights.managePayroll || rights.approvePayroll);
  const paidSlips = payroll.payslips.filter(
    (slip) => slip.payout?.status === "paid",
  ).length;

  return (
    <>
      <Card className="border-border">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 pb-3">
          <div>
            <div className="flex items-center gap-1">
              <Button asChild size="icon" variant="ghost" className="size-7">
                <Link
                  aria-label={t("previousPeriod")}
                  href={periodHref(shiftPeriod(payroll.period, -1))}
                  prefetch={false}
                >
                  <ChevronLeft className="size-4 rtl:rotate-180" />
                </Link>
              </Button>
              <CardTitle
                className="text-step-1 font-semibold text-foreground"
                data-period={payroll.period}
              >
                {monthName(payroll.period)}
              </CardTitle>
              {next > lastMonth ? (
                <Button
                  aria-label={t("nextPeriod")}
                  className="size-7"
                  disabled
                  size="icon"
                  variant="ghost"
                >
                  <ChevronRight className="size-4 rtl:rotate-180" />
                </Button>
              ) : (
                <Button asChild size="icon" variant="ghost" className="size-7">
                  <Link
                    aria-label={t("nextPeriod")}
                    href={periodHref(next)}
                    prefetch={false}
                  >
                    <ChevronRight className="size-4 rtl:rotate-180" />
                  </Link>
                </Button>
              )}
            </div>

            {payroll.currencies.length > 1 ? (
              <nav
                aria-label={p("currencyLabel")}
                className="mt-1 flex flex-wrap items-center gap-4 text-step--1"
                data-testid="currency-selector"
              >
                {payroll.currencies.map((entry) => (
                  <Link
                    aria-current={
                      entry.currency === currency ? "true" : undefined
                    }
                    className={
                      entry.currency === currency
                        ? "border-b-2 border-foreground pb-0.5 font-semibold text-foreground"
                        : "border-b-2 border-transparent pb-0.5 text-muted-foreground hover:text-foreground"
                    }
                    href={currencyHref(entry.currency)}
                    key={entry.currency}
                    prefetch={false}
                  >
                    <span className="font-mono">{entry.currency}</span>
                  </Link>
                ))}
              </nav>
            ) : null}

            {currency && payroll.blocker === null ? (
              <p className="mt-0.5 text-step--1 text-muted-foreground">
                {t("summaryGrossNet", {
                  amount: money(payroll.totalGrossMinor),
                  total: money(payroll.totalNetMinor),
                })}
                {payroll.totalEmployerCostMinor > 0
                  ? ` · ${p("employerCost", { amount: money(payroll.totalEmployerCostMinor) })}`
                  : ""}
              </p>
            ) : null}
            {payroll.status === "approved" && payroll.approvedAt ? (
              <p className="mt-0.5 text-step--2 text-muted-foreground">
                {t("approvedOn", {
                  date: formatDate(new Date(payroll.approvedAt), locale, {}),
                })}
              </p>
            ) : null}
            {!isRegular ? (
              <p className="mt-1 text-step--1 font-medium text-foreground">
                {p(`kinds.${payroll.kind}`)}{" "}
                <Link
                  className="font-normal text-primary-text underline underline-offset-4"
                  href={periodHref(
                    payroll.period,
                    currency ? `&currency=${currency}` : "",
                  )}
                  prefetch={false}
                >
                  {p("viewRegular")}
                </Link>
              </p>
            ) : null}
          </div>

          <div>
            {payroll.reversed ? (
              <Badge variant="secondary">{p("reversed")}</Badge>
            ) : payroll.status === "approved" ? (
              <Badge variant="default" className="gap-1.5 px-3 py-1">
                <CheckCircle2 className="size-3.5" />
                <span>{t("approved")}</span>
              </Badge>
            ) : canApprove ? (
              <Button
                onClick={() => setDialogue("approve")}
                disabled={isPending}
                className="gap-2"
              >
                <Check className="size-4" />
                <span>{isPending ? t("approving") : t("approve")}</span>
              </Button>
            ) : (
              <Badge variant="secondary">
                {payroll.blocker
                  ? t(`blockedBadge.${payroll.blocker}`)
                  : t("notApproved")}
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div
            role="note"
            className="mx-4 mb-3 flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3 text-step--1"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium text-foreground">
                {t("placeholderTitle")}
              </p>
              <p className="text-muted-foreground">{t("placeholderBody")}</p>
            </div>
          </div>

          {payroll.unapprovedTimeEntries > 0 ? (
            <p className="mx-4 mb-3 text-step--1 text-muted-foreground">
              {p("unapprovedTime", { count: payroll.unapprovedTimeEntries })}{" "}
              <button
                className="font-medium text-primary-text underline underline-offset-4"
                onClick={onShowTimeClock}
                type="button"
              >
                {p("goToTime")}
              </button>
            </p>
          ) : null}

          {payroll.status === "approved" &&
          (mayPay || mayExport || mayReverse || mayAdjust) ? (
            <div
              className="mx-4 mb-3 flex flex-wrap items-center gap-2"
              data-testid="payroll-actions"
            >
              {mayPay ? (
                <Button
                  disabled={isPending || payable.length === 0}
                  onClick={() => setDialogue("payouts")}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {p("actions.payouts")}
                </Button>
              ) : null}
              {mayPay && runId ? (
                <Button
                  disabled={isPending}
                  onClick={() =>
                    exportFile(() =>
                      exportBankTransferAction(locale, propertyId, runId),
                    )
                  }
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {p("actions.bankFile")}
                </Button>
              ) : null}
              {mayExport && runId ? (
                <>
                  <Button
                    disabled={isPending}
                    onClick={() =>
                      exportFile(() =>
                        exportStatutoryAction(locale, propertyId, runId, "csv"),
                      )
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {p("actions.statutoryCsv")}
                  </Button>
                  <Button
                    disabled={isPending}
                    onClick={() =>
                      exportFile(() =>
                        exportStatutoryAction(
                          locale,
                          propertyId,
                          runId,
                          "json",
                        ),
                      )
                    }
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {p("actions.statutoryJson")}
                  </Button>
                </>
              ) : null}
              {mayReverse ? (
                <Button
                  disabled={isPending}
                  onClick={() => setDialogue("reverse")}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {p("actions.reverse")}
                </Button>
              ) : null}
              {mayAdjust ? (
                <Button
                  disabled={isPending}
                  onClick={() => setDialogue("adjust")}
                  size="sm"
                  type="button"
                >
                  {p("actions.adjust")}
                </Button>
              ) : null}
            </div>
          ) : null}

          {notice ? (
            <p
              className="mx-4 mb-3 text-step--1 text-foreground"
              data-testid="export-notice"
              role="status"
            >
              {notice}
            </p>
          ) : null}

          {failure ? (
            <div
              role="alert"
              className="mx-4 mb-3 rounded-md bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              {failure}
            </div>
          ) : null}

          {payroll.corrections.length > 0 ? (
            <section className="mx-4 mb-3" data-testid="payroll-corrections">
              <h3 className="mb-1 text-step--1 font-semibold text-foreground">
                {p("corrections.heading")}
              </h3>
              <ul className="space-y-1 text-step--1 text-muted-foreground">
                {payroll.corrections.map((entry) => (
                  <li key={entry.id}>
                    {entry.kind === "reversal"
                      ? p("corrections.reversal", {
                          date: entry.approvedAt
                            ? formatDate(new Date(entry.approvedAt), locale, {})
                            : "",
                          reason: entry.reason ?? "",
                        })
                      : p("corrections.adjustment", {
                          date: entry.approvedAt
                            ? formatDate(new Date(entry.approvedAt), locale, {})
                            : "",
                        })}{" "}
                    <Link
                      className="font-medium text-primary-text underline underline-offset-4"
                      href={periodHref(
                        payroll.period,
                        `&currency=${currency ?? ""}&run=${entry.id}`,
                      )}
                      prefetch={false}
                    >
                      {p("viewRun")}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {payroll.blocker ? (
            <div className="space-y-3 p-4">
              <EmptyState
                title={monthName(payroll.period)}
                description={t(`blocked.${payroll.blocker}`)}
              />
              {payroll.blocker === "no_employees" ? (
                <div className="flex justify-center">
                  <Button
                    onClick={onShowEmployees}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {t("goToEmployees")}
                  </Button>
                </div>
              ) : payroll.blocker === "no_deduction_rules" ? (
                <div className="flex justify-center">
                  <Button
                    onClick={onShowRules}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {p("goToRules")}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead className="w-56">{t("payslip")}</TableHead>
                    <TableHead className="text-end">{t("gross")}</TableHead>
                    <TableHead className="text-end">
                      {t("socialSecurity")}
                    </TableHead>
                    <TableHead className="text-end">{t("incomeTax")}</TableHead>
                    <TableHead className="text-end">{t("stampDuty")}</TableHead>
                    <TableHead className="text-end font-semibold">
                      {t("net")}
                    </TableHead>
                    {showsPayout ? (
                      <TableHead>{p("payoutsDialog.statusLabel")}</TableHead>
                    ) : null}
                    <TableHead className="w-24 text-end">
                      <span className="sr-only">{t("actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payroll.payslips.map((slip) => {
                    const initials = slip.employeeName
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase();
                    const partMonth =
                      slip.calendarDays !== null &&
                      slip.employedDays !== null &&
                      slip.employedDays < slip.calendarDays;
                    const unpaid = slip.unpaidLeaveDays ?? 0;

                    return (
                      <TableRow
                        key={slip.id}
                        className="border-border hover:bg-muted/30"
                      >
                        <TableCell className="p-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar className="size-8 border border-border">
                              <AvatarFallback className="bg-primary/10 text-step--2 font-semibold text-primary">
                                {initials}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <div className="text-step--1 font-medium text-foreground">
                                {slip.employeeName}
                              </div>
                              <div className="text-step--2 text-muted-foreground">
                                {slip.position}
                              </div>
                              {partMonth || unpaid > 0 ? (
                                <div
                                  className="text-step--2 text-muted-foreground"
                                  data-testid="proration-note"
                                >
                                  {[
                                    partMonth
                                      ? p("days", {
                                          employed: slip.employedDays ?? 0,
                                          calendar: slip.calendarDays ?? 0,
                                        })
                                      : null,
                                    unpaid > 0
                                      ? p("unpaidDays", { count: unpaid })
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="text-end font-mono text-step--1">
                          {money(slip.grossPayMinor)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-step--1 text-muted-foreground">
                          {money(slip.socialSecurityDeductionMinor)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-step--1 text-muted-foreground">
                          {money(slip.taxDeductionMinor)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-step--1 text-muted-foreground">
                          {money(slip.stampDutyMinor)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-step--1 font-bold text-foreground">
                          {money(slip.netPayMinor)}
                        </TableCell>
                        {showsPayout ? (
                          <TableCell className="text-step--1 text-muted-foreground">
                            {slip.isReversal
                              ? "—"
                              : p(
                                  `payoutStatus.${slip.payout?.status ?? "none"}`,
                                )}
                          </TableCell>
                        ) : null}
                        <TableCell className="p-3 text-end">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedPayslip(slip)}
                            className="h-8 gap-1.5 px-2 text-step--1 text-muted-foreground hover:text-foreground"
                          >
                            <FileText className="size-3.5" />
                            <span>{t("payslip")}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {canApprove ? (
            <p className="border-t border-border p-4 text-step--1 text-muted-foreground">
              {t("organizationWide")}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Dialog
        open={dialogue === "approve"}
        onOpenChange={(isOpen) => {
          if (isPending) return;
          if (!isOpen) close();
        }}
      >
        <DialogContent className={dialogFrameClassName("small")}>
          <DialogMasthead
            art="/illustrations/dialogs/payslip.svg"
            eyebrow={t("confirmTitle", { period: monthName(payroll.period) })}
            heading={monthName(payroll.period)}
          />
          <DialogBody simple>
            <DialogDescription>
              {t("confirmBody", {
                count: payroll.payslips.length,
                currency: currency ?? "",
                amount: money(payroll.totalGrossMinor),
                total: money(payroll.totalNetMinor),
              })}
            </DialogDescription>
            <DialogNotice icon={TriangleAlert}>
              {t("confirmPlaceholders")}
            </DialogNotice>
            <p className="m-0 text-sm text-muted-foreground">
              {t("confirmLocked")}
            </p>
            <TickRow
              checked={understood}
              id="payroll-understood"
              name="understood"
              onCheckedChange={setUnderstood}
              required
            >
              {t("confirmUnderstood")}
            </TickRow>
          </DialogBody>
          <DialogActions hint={understood ? null : t("confirmHintMissing")}>
            <CancelButton disabled={isPending} onClick={close} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton
              disabled={isPending || !understood}
              onClick={() =>
                perform(() =>
                  approvePayrollAction(
                    locale,
                    propertyId,
                    payroll.period,
                    currency ?? undefined,
                  ),
                )
              }
              type="button"
            >
              {isPending ? t("approving") : t("confirm")}
            </ArrowButton>
          </DialogActions>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogue === "reverse"}
        onOpenChange={(isOpen) => {
          if (isPending) return;
          if (!isOpen) close();
        }}
      >
        <DialogContent className={dialogFrameClassName("small")}>
          <form
            className="grid"
            onSubmit={(event) => {
              event.preventDefault();
              if (runId)
                perform(() =>
                  reversePayrollAction(locale, propertyId, runId, reason),
                );
            }}
          >
            <DialogMasthead
              art="/illustrations/dialogs/payslip.svg"
              eyebrow={p("actions.reverse")}
              heading={monthName(payroll.period)}
            />
            <DialogBody simple>
              <DialogDescription className="m-0 text-sm">
                {p("reverseDialog.description")}
              </DialogDescription>
              {paidSlips > 0 ? (
                <DialogNotice icon={TriangleAlert}>
                  {p("reverseDialog.paidWarning")}
                </DialogNotice>
              ) : null}
              <DialogSection
                labelFor="payroll-reverse-reason"
                tag={{ label: all("dialogTagRequired"), required: true }}
                title={p("reverseDialog.reasonLabel")}
              >
                <Textarea
                  className={textareaClassName}
                  id="payroll-reverse-reason"
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                  required
                  value={reason}
                />
                <p className="m-0 mt-1 text-step--2 text-muted-foreground">
                  {p("reverseDialog.reasonHint")}
                </p>
              </DialogSection>
              {failure ? (
                <div aria-live="polite">
                  <FormError>{failure}</FormError>
                </div>
              ) : null}
            </DialogBody>
            <DialogActions>
              <CancelButton disabled={isPending} onClick={close} type="button">
                {t("cancel")}
              </CancelButton>
              <ArrowButton
                disabled={isPending || reason.trim().length < 3}
                tone="danger"
                type="submit"
              >
                {isPending
                  ? p("reverseDialog.working")
                  : p("reverseDialog.confirm")}
              </ArrowButton>
            </DialogActions>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogue === "adjust"}
        onOpenChange={(isOpen) => {
          if (isPending) return;
          if (!isOpen) close();
        }}
      >
        <DialogContent className={dialogFrameClassName("small")}>
          <DialogMasthead
            art="/illustrations/dialogs/payslip.svg"
            eyebrow={p("actions.adjust")}
            heading={monthName(payroll.period)}
          />
          <DialogBody simple>
            <DialogDescription className="m-0 text-sm">
              {p("adjustDialog.body")}
            </DialogDescription>
          </DialogBody>
          <DialogActions>
            <CancelButton disabled={isPending} onClick={close} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton
              disabled={isPending || !currency}
              onClick={() =>
                currency
                  ? perform(() =>
                      adjustPayrollAction(
                        locale,
                        propertyId,
                        payroll.period,
                        currency,
                      ),
                    )
                  : undefined
              }
              type="button"
            >
              {isPending
                ? p("adjustDialog.working")
                : p("adjustDialog.confirm")}
            </ArrowButton>
          </DialogActions>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialogue === "payouts"}
        onOpenChange={(isOpen) => {
          if (isPending) return;
          if (!isOpen) close();
        }}
      >
        <DialogContent className={dialogFrameClassName("small")}>
          <form
            className="grid"
            onSubmit={(event) => {
              event.preventDefault();
              perform(() =>
                recordPayoutsAction(locale, propertyId, {
                  payslipIds: payable.map((slip) => slip.id),
                  status: result === "failed" ? "failed" : "paid",
                  paymentMethod:
                    method === "cash" || method === "check"
                      ? method
                      : "bank_transfer",
                  attemptKey,
                  bankReference: bankReference.trim() || undefined,
                  failureReason: failureReason.trim() || undefined,
                }),
              );
            }}
          >
            <DialogMasthead
              art="/illustrations/dialogs/payslip.svg"
              eyebrow={p("payoutsDialog.title")}
              heading={monthName(payroll.period)}
            />
            <DialogBody simple>
              <DialogDescription className="m-0 text-sm">
                {p("payoutsDialog.body", { count: payable.length })}
              </DialogDescription>
              <DialogSection title={p("payoutsDialog.methodLabel")}>
                <ChoiceGroup
                  name="payout-method"
                  onChange={setMethod}
                  options={(["bank_transfer", "cash", "check"] as const).map(
                    (value) => ({
                      value,
                      label: p(`payoutsDialog.methods.${value}`),
                    }),
                  )}
                  value={method}
                />
              </DialogSection>
              <DialogSection title={p("payoutsDialog.statusLabel")}>
                <ChoiceGroup
                  name="payout-result"
                  onChange={setResult}
                  options={(["paid", "failed"] as const).map((value) => ({
                    value,
                    label: p(`payoutsDialog.statuses.${value}`),
                  }))}
                  value={result}
                />
              </DialogSection>
              {result === "failed" ? (
                <DialogSection
                  labelFor="payout-failure"
                  tag={{ label: all("dialogTagRequired"), required: true }}
                  title={p("payoutsDialog.failureReason")}
                >
                  <Input
                    className={fieldClassName}
                    id="payout-failure"
                    maxLength={300}
                    onChange={(event) => setFailureReason(event.target.value)}
                    required
                    value={failureReason}
                  />
                </DialogSection>
              ) : (
                <DialogSection
                  labelFor="payout-reference"
                  title={p("payoutsDialog.bankReference")}
                >
                  <Input
                    className={fieldClassName}
                    id="payout-reference"
                    maxLength={120}
                    onChange={(event) => setBankReference(event.target.value)}
                    value={bankReference}
                  />
                </DialogSection>
              )}
              {failure ? (
                <div aria-live="polite">
                  <FormError>{failure}</FormError>
                </div>
              ) : null}
            </DialogBody>
            <DialogActions>
              <CancelButton disabled={isPending} onClick={close} type="button">
                {t("cancel")}
              </CancelButton>
              <ArrowButton
                disabled={
                  isPending ||
                  payable.length === 0 ||
                  (result === "failed" && failureReason.trim() === "")
                }
                type="submit"
              >
                {isPending
                  ? p("payoutsDialog.working")
                  : p("payoutsDialog.confirm")}
              </ArrowButton>
            </DialogActions>
          </form>
        </DialogContent>
      </Dialog>

      <PayslipDrawer
        payslip={selectedPayslip}
        period={payroll.period}
        currency={currency}
        locale={locale}
        showPayout={showsPayout}
        onClose={() => setSelectedPayslip(null)}
      />
    </>
  );
}
