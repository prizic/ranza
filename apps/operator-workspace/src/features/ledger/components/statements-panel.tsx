"use client";

import { useLocale, useTranslations } from "next-intl";
import type {
  AgingReport,
  BalanceSheet,
  ProfitAndLoss,
  TrialBalance,
} from "@ranza/platform-finance";
import {
  Button,
  Combobox,
  EmptyState,
  Field,
  Input,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { formatDate, formatMoney } from "@ranza/i18n";
import type { SupportedLocale } from "@ranza/i18n";
import { usePickerLabels } from "../../../lib/picker-labels";
import type { StatementsView } from "../../../server/accounting";
import { accountLabel, useAccountNames } from "../account-names";
import { REPORTS, type LedgerSearch, type Report } from "../query";
import { dayDate } from "../day";

const SPANNED: readonly Report[] = ["trial", "profit"];

/**
 * The statements an accountant reads the ledger by: trial balance, profit and
 * loss, balance sheet and the two aging reports, one currency at a time.
 *
 * The filters are a GET form, so a statement is a URL a colleague can open.
 * Every figure is the server's: nothing here adds, and a statement that does
 * not balance says so in words instead of hiding the difference.
 */
export function StatementsPanel({
  propertyId,
  route,
  search,
  today,
  view,
}: {
  propertyId: string;
  route: string;
  search: LedgerSearch;
  today: string;
  view: StatementsView;
}) {
  const t = useTranslations("ledger");
  const reportLabels = usePickerLabels(t("report"));
  const currencyLabels = usePickerLabels(t("currency"));
  const report = search.report ?? "trial";
  const spanned = SPANNED.includes(report);

  return (
    <div className="mt-4 grid gap-4">
      <form
        action={route}
        aria-label={t("filtersLabel")}
        className="grid gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end"
        method="get"
      >
        <input name="property" type="hidden" value={propertyId} />
        <input name="tab" type="hidden" value="statements" />
        <Field htmlFor="statement-report" label={t("report")}>
          <Combobox
            defaultValue={report}
            id="statement-report"
            labels={reportLabels}
            name="report"
            options={REPORTS.map((value) => ({
              value,
              label: t(`reports.${value}`),
            }))}
          />
        </Field>
        {view.currencies.length > 1 ? (
          <Field htmlFor="statement-currency" label={t("currency")}>
            <Combobox
              defaultValue={view.currency ?? view.currencies[0] ?? ""}
              id="statement-currency"
              labels={currencyLabels}
              name="currency"
              options={view.currencies.map((value) => ({
                value,
                label: value,
              }))}
            />
          </Field>
        ) : null}
        {spanned ? (
          <>
            <Field htmlFor="statement-from" label={t("from")}>
              <Input
                defaultValue={search.from}
                id="statement-from"
                name="from"
                type="date"
              />
            </Field>
            <Field htmlFor="statement-to" label={t("to")}>
              <Input
                defaultValue={search.to}
                id="statement-to"
                name="to"
                type="date"
              />
            </Field>
          </>
        ) : (
          <Field htmlFor="statement-asof" label={t("asOf")}>
            <Input
              defaultValue={search.asOf ?? today}
              id="statement-asof"
              name="asOf"
              type="date"
            />
          </Field>
        )}
        <Button type="submit">{t("showReport")}</Button>
      </form>

      {view.body === null ? (
        <EmptyState
          description={t("statementsEmptyDescription")}
          title={t("statementsEmptyTitle")}
        />
      ) : view.body.report === "trial" ? (
        <TrialTable trial={view.body.trial} />
      ) : view.body.report === "profit" ? (
        <ProfitTable profit={view.body.profit} />
      ) : view.body.report === "balance" ? (
        <BalanceTable sheet={view.body.sheet} />
      ) : (
        <AgingTable aging={view.body.aging} kind={view.body.report} />
      )}
    </div>
  );
}

function useMoney(currency: string) {
  const locale = useLocale() as SupportedLocale;
  return (minor: number) => formatMoney(minor, currency, locale);
}

function Verdict({
  balanced,
  ok,
  not,
}: {
  balanced: boolean;
  ok: string;
  not: string;
}) {
  return (
    <p
      className={
        balanced
          ? "text-sm text-muted-foreground"
          : "text-sm font-medium text-destructive"
      }
      role={balanced ? undefined : "alert"}
    >
      {balanced ? ok : not}
    </p>
  );
}

function Account({ code, name }: { code: string; name: string }) {
  const names = useAccountNames();
  return (
    <>
      <span className="text-muted-foreground tabular-nums">{code}</span>{" "}
      {accountLabel({ code, name }, names)}
    </>
  );
}

function span(from: string | null, to: string | null, locale: SupportedLocale) {
  const show = (day: string | null) =>
    day ? formatDate(dayDate(day), locale, { timeZone: "UTC" }) : "…";
  return `${show(from)} – ${show(to)}`;
}

function TrialTable({ trial }: { trial: TrialBalance }) {
  const t = useTranslations("ledger");
  const locale = useLocale() as SupportedLocale;
  const money = useMoney(trial.currency);
  const totals = trial.totals;
  return (
    <div className="grid gap-3">
      <Verdict
        balanced={trial.balanced}
        not={t("trialUnbalanced")}
        ok={t("trialBalanced")}
      />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableCaption className="sr-only">
            {t("reports.trial")} · {span(trial.from, trial.to, locale)}
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2}>{t("accountColumn")}</TableHead>
              <TableHead className="text-center" colSpan={2}>
                {t("opening")}
              </TableHead>
              <TableHead className="text-center" colSpan={2}>
                {t("period")}
              </TableHead>
              <TableHead className="text-center" colSpan={2}>
                {t("closing")}
              </TableHead>
            </TableRow>
            <TableRow>
              {[0, 1, 2].flatMap((group) => [
                <TableHead className="text-end" key={`d${group}`}>
                  {t("debit")}
                </TableHead>,
                <TableHead className="text-end" key={`c${group}`}>
                  {t("credit")}
                </TableHead>,
              ])}
            </TableRow>
          </TableHeader>
          <TableBody>
            {trial.lines.map((line) => (
              <TableRow key={line.accountId}>
                <TableCell>
                  <Account code={line.accountCode} name={line.accountName} />
                </TableCell>
                {[
                  line.openingDebitMinor,
                  line.openingCreditMinor,
                  line.periodDebitMinor,
                  line.periodCreditMinor,
                  line.closingDebitMinor,
                  line.closingCreditMinor,
                ].map((minor, index) => (
                  <TableCell className="text-end tabular-nums" key={index}>
                    {minor === 0 ? null : money(minor)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>{t("total")}</TableCell>
              {[
                totals.openingDebitMinor,
                totals.openingCreditMinor,
                totals.periodDebitMinor,
                totals.periodCreditMinor,
                totals.closingDebitMinor,
                totals.closingCreditMinor,
              ].map((minor, index) => (
                <TableCell
                  className="text-end font-medium tabular-nums"
                  key={index}
                >
                  {money(minor)}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}

function ProfitTable({ profit }: { profit: ProfitAndLoss }) {
  const t = useTranslations("ledger");
  const locale = useLocale() as SupportedLocale;
  const money = useMoney(profit.currency);
  const compared = profit.previousNetIncomeMinor !== null;
  const row = (
    key: string,
    label: React.ReactNode,
    now: number,
    before: number | null,
    strong = false,
  ) => (
    <TableRow key={key}>
      <TableCell className={strong ? "font-medium" : undefined}>
        {label}
      </TableCell>
      <TableCell
        className={`text-end tabular-nums ${strong ? "font-medium" : ""}`}
      >
        {money(now)}
      </TableCell>
      {compared ? (
        <TableCell
          className={`text-end text-muted-foreground tabular-nums ${strong ? "font-medium" : ""}`}
        >
          {before === null ? null : money(before)}
        </TableCell>
      ) : null}
    </TableRow>
  );
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableCaption className="sr-only">
          {t("reports.profit")} · {span(profit.from, profit.to, locale)}
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("accountColumn")}</TableHead>
            <TableHead className="text-end">
              {span(profit.from, profit.to, locale)}
            </TableHead>
            {compared ? (
              <TableHead className="text-end">
                {span(profit.previousFrom, profit.previousTo, locale)}
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableHead colSpan={compared ? 3 : 2}>{t("revenue")}</TableHead>
          </TableRow>
          {profit.revenue.map((line) =>
            row(
              line.accountId,
              <Account code={line.accountCode} name={line.accountName} />,
              line.amountMinor,
              line.previousAmountMinor,
            ),
          )}
          {row(
            "revenue-total",
            t("totalRevenue"),
            profit.totalRevenueMinor,
            profit.previousTotalRevenueMinor,
            true,
          )}
          <TableRow>
            <TableHead colSpan={compared ? 3 : 2}>{t("expenses")}</TableHead>
          </TableRow>
          {profit.expenses.map((line) =>
            row(
              line.accountId,
              <Account code={line.accountCode} name={line.accountName} />,
              line.amountMinor,
              line.previousAmountMinor,
            ),
          )}
          {row(
            "expense-total",
            t("totalExpenses"),
            profit.totalExpenseMinor,
            profit.previousTotalExpenseMinor,
            true,
          )}
        </TableBody>
        <TableFooter>
          {row(
            "net",
            t("netIncome"),
            profit.netIncomeMinor,
            profit.previousNetIncomeMinor,
            true,
          )}
        </TableFooter>
      </Table>
    </div>
  );
}

function BalanceTable({ sheet }: { sheet: BalanceSheet }) {
  const t = useTranslations("ledger");
  const money = useMoney(sheet.currency);
  const section = (
    title: string,
    lines: BalanceSheet["assets"],
    extra?: { label: string; minor: number },
  ) => (
    <>
      <TableRow>
        <TableHead colSpan={2}>{title}</TableHead>
      </TableRow>
      {lines.map((line) => (
        <TableRow key={line.accountId}>
          <TableCell>
            <Account code={line.accountCode} name={line.accountName} />
          </TableCell>
          <TableCell className="text-end tabular-nums">
            {money(line.balanceMinor)}
          </TableCell>
        </TableRow>
      ))}
      {extra ? (
        <TableRow>
          <TableCell>{extra.label}</TableCell>
          <TableCell className="text-end tabular-nums">
            {money(extra.minor)}
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
  const total = (label: string, minor: number) => (
    <TableRow>
      <TableCell className="font-medium">{label}</TableCell>
      <TableCell className="text-end font-medium tabular-nums">
        {money(minor)}
      </TableCell>
    </TableRow>
  );
  return (
    <div className="grid gap-3">
      <Verdict
        balanced={sheet.balanced}
        not={t("sheetUnbalanced")}
        ok={t("sheetBalanced")}
      />
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableCaption className="sr-only">
            {t("reports.balance")}
          </TableCaption>
          <TableBody>
            {section(t("assets"), sheet.assets)}
            {total(t("totalAssets"), sheet.totalAssetsMinor)}
            {section(t("liabilities"), sheet.liabilities)}
            {total(t("totalLiabilities"), sheet.totalLiabilitiesMinor)}
            {section(t("equity"), sheet.equity, {
              label: t("currentEarnings"),
              minor: sheet.currentEarningsMinor,
            })}
            {total(t("totalEquity"), sheet.totalEquityMinor)}
          </TableBody>
          <TableFooter>
            {total(
              t("totalLiabilitiesAndEquity"),
              sheet.totalLiabilitiesAndEquityMinor,
            )}
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}

function AgingTable({
  aging,
  kind,
}: {
  aging: AgingReport;
  kind: "receivablesAging" | "payablesAging";
}) {
  const t = useTranslations("ledger");
  const locale = useLocale() as SupportedLocale;
  const money = useMoney(aging.currency);
  const buckets = [
    ["current", "currentMinor"],
    ["days1to30", "days1to30Minor"],
    ["days31to60", "days31to60Minor"],
    ["days61to90", "days61to90Minor"],
    ["over90", "over90Minor"],
  ] as const;
  if (aging.rows.length === 0) {
    return (
      <EmptyState
        description={t("agingEmptyDescription", {
          day: formatDate(dayDate(aging.asOf), locale, { timeZone: "UTC" }),
        })}
        title={t("agingEmptyTitle")}
      />
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableCaption className="sr-only">
          {t(`reports.${kind}`)} ·{" "}
          {formatDate(dayDate(aging.asOf), locale, { timeZone: "UTC" })}
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>
              {t(kind === "receivablesAging" ? "customer" : "supplier")}
            </TableHead>
            {buckets.map(([bucket]) => (
              <TableHead className="text-end" key={bucket}>
                {t(`bucket.${bucket}`)}
              </TableHead>
            ))}
            <TableHead className="text-end">{t("total")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {aging.rows.map((row) => (
            <TableRow key={row.counterparty}>
              <TableCell>{row.counterparty}</TableCell>
              {buckets.map(([bucket, field]) => (
                <TableCell className="text-end tabular-nums" key={bucket}>
                  {row[field] === 0 ? null : money(row[field])}
                </TableCell>
              ))}
              <TableCell className="text-end font-medium tabular-nums">
                {money(row.totalMinor)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>{t("total")}</TableCell>
            {buckets.map(([bucket, field]) => (
              <TableCell
                className="text-end font-medium tabular-nums"
                key={bucket}
              >
                {money(aging.totals[field])}
              </TableCell>
            ))}
            <TableCell className="text-end font-medium tabular-nums">
              {money(aging.totals.totalMinor)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
