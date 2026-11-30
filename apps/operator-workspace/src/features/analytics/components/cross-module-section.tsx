"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { formatNumber, type SupportedLocale } from "@ranza/i18n";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import type {
  CrossModuleReport,
  MixClass,
  Reading,
} from "../../../server/analytics-cross-module";
import { formatMinorMoney } from "../format";

const MIX_CLASSES: readonly MixClass[] = [
  "direct",
  "corporate",
  "travel_agency",
  "other_account",
];

const CATEGORIES = [
  "room",
  "minibar",
  "laundry",
  "parking",
  "extra_bed",
  "key_card",
  "dining",
  "other",
  "uncategorised",
] as const;
type Category = (typeof CATEGORIES)[number];

function categoryOf(value: string): Category {
  return CATEGORIES.find((candidate) => candidate === value) ?? "other";
}

/** A reading's reason, said plainly; a value is not this component's to draw. */
function WhyAbsent({ reason }: { reason: "denied" | "failed" }) {
  const t = useTranslations("analyticsCrossModule");
  return (
    <p className="m-0 text-sm text-muted-foreground" role="status">
      {reason === "denied" ? t("notAvailable") : t("failed")}
    </p>
  );
}

function Block({
  children,
  heading,
  id,
  reading,
}: {
  children: (value: never) => React.ReactNode;
  heading: string;
  id: string;
  reading: Reading<unknown>;
}) {
  return (
    <section aria-labelledby={id} className="grid content-start gap-2">
      <h3 className="m-0 text-step-0 font-semibold" id={id}>
        {heading}
      </h3>
      {reading.ok ? (
        children(reading.value as never)
      ) : (
        <WhyAbsent reason={reading.reason} />
      )}
    </section>
  );
}

/**
 * What the other departments recorded in the same days (ADR 0080): what was
 * charged and on what, rooms out of order, rooms ready, what Guests said, who
 * the arrivals came through, and what the Organization spends on people.
 *
 * Each block is a value or the reason it is not one. A figure the viewer may
 * not read is a sentence saying so, never a zero.
 */
export function CrossModuleSection({
  availableNights,
  currency,
  exportHref,
  locale,
  report,
}: {
  availableNights: number | null;
  currency: string;
  exportHref: string;
  locale: SupportedLocale;
  report: CrossModuleReport;
}) {
  const t = useTranslations("analyticsCrossModule");

  return (
    <section aria-labelledby="cross-module-heading" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            className="m-0 text-step-1 font-semibold"
            id="cross-module-heading"
          >
            {t("heading")}
          </h2>
          <p className="m-0 text-sm text-muted-foreground">{t("subheading")}</p>
        </div>
        <Link
          className="text-sm underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          download
          href={exportHref}
          prefetch={false}
        >
          {t("download")}
        </Link>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Block
          heading={t("revenue.heading")}
          id="cross-revenue"
          reading={report.revenueByCategory}
        >
          {(
            value: (typeof report.revenueByCategory & { ok: true })["value"],
          ) =>
            value.rows.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                {t("revenue.empty")}
              </p>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("revenue.category")}</TableHead>
                      <TableHead className="text-end">
                        {t("revenue.amount")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {value.rows.map((row) => (
                      <TableRow key={row.category}>
                        <TableCell>
                          {t(`revenue.categories.${categoryOf(row.category)}`)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums">
                          {formatMinorMoney(row.netMinor, currency, locale)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell className="font-semibold">
                        {t("revenue.total")}
                      </TableCell>
                      <TableCell className="text-end font-semibold tabular-nums">
                        {formatMinorMoney(value.totalMinor, currency, locale)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <p className="m-0 text-xs text-muted-foreground">
                  {value.reconciles ? t("revenue.note") : t("revenue.mismatch")}
                </p>
              </>
            )
          }
        </Block>

        <Block
          heading={t("outOfOrder.heading")}
          id="cross-out-of-order"
          reading={report.outOfOrder}
        >
          {(value: {
            nights: number;
            holdsStarted: number;
            outNow: number;
          }) => (
            <>
              <p className="m-0 text-step-2 font-semibold tabular-nums">
                {t("outOfOrder.nights", { count: value.nights })}
              </p>
              {availableNights !== null ? (
                <p className="m-0 text-sm text-muted-foreground">
                  {t("outOfOrder.beside", {
                    available: formatNumber(availableNights, locale),
                  })}
                </p>
              ) : null}
              <p className="m-0 text-sm">
                {t("outOfOrder.started", { count: value.holdsStarted })}
              </p>
              <p className="m-0 text-sm">
                {t("outOfOrder.now", { count: value.outNow })}
              </p>
            </>
          )}
        </Block>

        <Block
          heading={t("readiness.heading")}
          id="cross-readiness"
          reading={report.readiness}
        >
          {(value: {
            inService: number;
            ready: number;
            awaitingInspection: number;
            dirty: number;
            occupied: number;
            outOfService: number;
          }) => (
            <>
              <p className="m-0 text-step-2 font-semibold tabular-nums">
                {t("readiness.ofInService", {
                  ready: value.ready,
                  inService: value.inService,
                })}
              </p>
              <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                {(
                  [
                    ["awaitingInspection", value.awaitingInspection],
                    ["dirty", value.dirty],
                    ["occupied", value.occupied],
                    ["outOfService", value.outOfService],
                  ] as const
                ).map(([key, count]) => (
                  <div className="flex justify-between gap-3" key={key}>
                    <dt className="text-muted-foreground">
                      {t(`readiness.${key}`)}
                    </dt>
                    <dd className="m-0 tabular-nums">{count}</dd>
                  </div>
                ))}
              </dl>
              <p className="m-0 text-xs text-muted-foreground">
                {t("readiness.asOfNow")}
              </p>
            </>
          )}
        </Block>

        <Block
          heading={t("feedback.heading")}
          id="cross-feedback"
          reading={report.feedback}
        >
          {(value: {
            count: number;
            answered: number;
            averageTenths: number | null;
          }) =>
            value.count === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                {t("feedback.empty")}
              </p>
            ) : (
              <>
                <p className="m-0 text-step-2 font-semibold tabular-nums">
                  {value.averageTenths === null
                    ? "—"
                    : t("feedback.averageValue", {
                        average: formatNumber(
                          value.averageTenths / 10,
                          locale,
                          {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          },
                        ),
                      })}
                </p>
                <p className="m-0 text-sm text-muted-foreground">
                  {t("feedback.count", { count: value.count })} ·{" "}
                  {t("feedback.rate")}:{" "}
                  {t("feedback.rateValue", {
                    answered: value.answered,
                    count: value.count,
                  })}
                </p>
              </>
            )
          }
        </Block>

        <Block heading={t("mix.heading")} id="cross-mix" reading={report.mix}>
          {(value: {
            total: number;
            byClass: Readonly<Record<MixClass, number>>;
          }) =>
            value.total === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">
                {t("mix.empty")}
              </p>
            ) : (
              <>
                <p className="m-0 text-sm text-muted-foreground">
                  {t("mix.total", { count: value.total })}
                </p>
                <dl className="m-0 grid gap-1 text-sm">
                  {MIX_CLASSES.map((key) => (
                    <div className="flex justify-between gap-3" key={key}>
                      <dt>{t(`mix.classes.${key}`)}</dt>
                      <dd className="m-0 tabular-nums">{value.byClass[key]}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )
          }
        </Block>

        {report.hr ? (
          <Block heading={t("hr.heading")} id="cross-hr" reading={report.hr}>
            {(value: {
              headcount: number;
              payroll: { currency: string; grossMinor: number } | null;
            }) => (
              <dl className="m-0 grid gap-1 text-sm">
                <div className="flex justify-between gap-3">
                  <dt>{t("hr.headcount")}</dt>
                  <dd className="m-0 tabular-nums">{value.headcount}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>{t("hr.payroll")}</dt>
                  <dd className="m-0 tabular-nums">
                    {value.payroll
                      ? formatMinorMoney(
                          value.payroll.grossMinor,
                          value.payroll.currency,
                          locale,
                        )
                      : t("hr.notApproved")}
                  </dd>
                </div>
              </dl>
            )}
          </Block>
        ) : null}
      </div>
    </section>
  );
}
