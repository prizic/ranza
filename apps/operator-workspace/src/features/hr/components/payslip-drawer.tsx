"use client";

import { useTranslations } from "next-intl";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  DialogActions,
  DialogBody,
  DialogFacts,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  Sheet,
  SheetContent,
  sheetFrameClassName,
} from "@ranza/ui";
import { TriangleAlert } from "lucide-react";
import type { PayslipLine, PayslipRecord } from "../../../server/viewer";
import { percentOf } from "../ppm";

interface PayslipDrawerProps {
  payslip: PayslipRecord | null;
  period: string;
  /** The run's currency; a payslip carries none of its own. */
  currency: string | null;
  locale: SupportedLocale;
  /** Whether the viewer reads what happened to the payment. */
  showPayout: boolean;
  onClose: () => void;
}

export function PayslipDrawer({
  payslip,
  period,
  currency,
  locale,
  showPayout,
  onClose,
}: PayslipDrawerProps) {
  const t = useTranslations("hr.payroll");
  const p = useTranslations("hrProduction.payroll");
  const rules = useTranslations("hrProduction.rules");

  if (!payslip || !currency) return null;

  const money = (amountMinor: number) =>
    formatMoney(amountMinor, currency, locale);

  const monthName = formatDate(new Date(`${period}-01T00:00:00Z`), locale, {
    day: undefined,
    month: "long",
    timeZone: "UTC",
  });

  const employeeLines = payslip.lines.filter((line) => !line.isEmployerCost);
  const employerLines = payslip.lines.filter((line) => line.isEmployerCost);
  const lineLabel = (line: PayslipLine) => rules(`codes.${line.code}`);
  const lineText = (line: PayslipLine) =>
    line.ratePpm === null
      ? `${money(line.baseMinor)}`
      : `${percentOf(line.ratePpm)} × ${money(line.baseMinor)}`;
  const reduction =
    payslip.prorationDeductionMinor + payslip.unpaidLeaveDeductionMinor;

  return (
    <Sheet onOpenChange={(open) => !open && onClose()} open>
      <SheetContent
        aria-describedby={undefined}
        className={sheetFrameClassName}
        side="end"
      >
        <DialogMasthead
          art="/illustrations/dialogs/payslip.svg"
          eyebrow={`${t("payslipTitle")}, ${monthName}`}
          facts={`${payslip.position}, ${payslip.department}`}
          heading={payslip.employeeName}
        />
        <DialogBody>
          {reduction !== 0 && payslip.fullGrossMinor !== null ? (
            <DialogSection title={p("earnedTitle")}>
              <DialogFacts
                rows={[
                  [p("fullMonth"), money(payslip.fullGrossMinor)],
                  ...(payslip.prorationDeductionMinor !== 0
                    ? ([
                        [
                          p("days", {
                            employed: payslip.employedDays ?? 0,
                            calendar: payslip.calendarDays ?? 0,
                          }),
                          `−${money(payslip.prorationDeductionMinor)}`,
                        ],
                      ] as const)
                    : []),
                  ...(payslip.unpaidLeaveDeductionMinor !== 0
                    ? ([
                        [
                          p("unpaidDays", {
                            count: payslip.unpaidLeaveDays ?? 0,
                          }),
                          `−${money(payslip.unpaidLeaveDeductionMinor)}`,
                        ],
                      ] as const)
                    : []),
                ]}
                total={[t("gross"), money(payslip.grossPayMinor)]}
              />
            </DialogSection>
          ) : null}
          <DialogSection title={t("payslipDeductionsTitle")}>
            <DialogFacts
              rows={
                employeeLines.length > 0
                  ? [
                      [t("gross"), money(payslip.grossPayMinor)],
                      ...employeeLines.map(
                        (line) =>
                          [
                            `${lineLabel(line)}, ${lineText(line)}`,
                            `−${money(line.amountMinor)}`,
                          ] as const,
                      ),
                    ]
                  : [
                      [t("gross"), money(payslip.grossPayMinor)],
                      [
                        t("socialSecurity"),
                        `−${money(payslip.socialSecurityDeductionMinor)}`,
                      ],
                      [t("incomeTax"), `−${money(payslip.taxDeductionMinor)}`],
                      [t("stampDuty"), `−${money(payslip.stampDutyMinor)}`],
                    ]
              }
              total={[t("net"), money(payslip.netPayMinor)]}
            />
          </DialogSection>
          {employerLines.length > 0 ? (
            <DialogSection title={rules("employerTag")}>
              <DialogFacts
                rows={employerLines.map(
                  (line) =>
                    [
                      `${lineLabel(line)}, ${lineText(line)}`,
                      money(line.amountMinor),
                    ] as const,
                )}
                total={[p("employerTotal"), money(payslip.employerCostMinor)]}
              />
            </DialogSection>
          ) : null}
          <DialogSection title={t("paidTo")}>
            <p className="m-0 font-mono text-sm font-medium" dir="ltr">
              {payslip.ibanMasked ?? t("noBankAccount")}
            </p>
            {showPayout && !payslip.isReversal ? (
              <p className="m-0 mt-1 text-sm text-muted-foreground">
                {p(`payoutStatus.${payslip.payout?.status ?? "none"}`)}
                {payslip.payout?.bankReference
                  ? ` · ${payslip.payout.bankReference}`
                  : ""}
                {payslip.payout?.failureReason
                  ? ` · ${payslip.payout.failureReason}`
                  : ""}
              </p>
            ) : null}
          </DialogSection>
          <DialogSection>
            <DialogNotice icon={TriangleAlert}>
              {t("placeholderBody")}
            </DialogNotice>
          </DialogSection>
        </DialogBody>
        <DialogActions>
          <ArrowButton onClick={() => window.print()} type="button">
            {t("print")}
          </ArrowButton>
        </DialogActions>
      </SheetContent>
    </Sheet>
  );
}
