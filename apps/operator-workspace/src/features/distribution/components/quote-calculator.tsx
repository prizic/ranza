"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import type { RatePlanRow, StayQuote } from "@ranza/distribution";
import { fieldClassName } from "@ranza/ui";
import {
  quoteStay,
  type DistributionOutcome,
} from "../../../server/distribution-actions";

/**
 * "What would this stay cost?", asked of the database's own quote function, so
 * what the screen shows is what a booking would be charged and refused for
 * (ADR 0084). It recomputes when any input changes: no button to press.
 */
export function QuoteCalculator({
  locale,
  plans,
  propertyId,
  today,
  unitTypes,
}: {
  locale: SupportedLocale;
  plans: readonly RatePlanRow[];
  propertyId: string;
  /** The Property's own today: the first date the calculator offers. */
  today: string;
  unitTypes: readonly string[];
}) {
  const t = useTranslations("distributionScreen");
  const [planId, setPlanId] = useState<string>("");
  const [unitType, setUnitType] = useState<string>(unitTypes[0] ?? "");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [quote, setQuote] = useState<StayQuote | null>(null);
  const [failure, setFailure] = useState<DistributionOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const ready =
    unitType !== "" && checkIn !== "" && checkOut !== "" && checkOut > checkIn;

  useEffect(() => {
    if (!ready) {
      setQuote(null);
      setFailure(null);
      return;
    }
    let current = true;
    startTransition(async () => {
      const answer = await quoteStay({
        propertyId,
        planId: planId === "" ? null : planId,
        unitType,
        checkIn,
        checkOut,
      });
      if (!current) return;
      if (answer.ok) {
        setQuote(answer.quote);
        setFailure(null);
      } else {
        setQuote(null);
        setFailure(answer.outcome);
      }
    });
    return () => {
      current = false;
    };
  }, [ready, propertyId, planId, unitType, checkIn, checkOut]);

  const money = (minor: string | null, currency: string) =>
    minor === null
      ? t("forecast.none")
      : formatMoney(Number(minor), currency, locale);

  return (
    <section
      aria-labelledby="quote-title"
      className="rounded-xl border bg-card p-5"
    >
      <h2 className="text-lg font-semibold" id="quote-title">
        {t("calculator.title")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("calculator.hint")}
      </p>

      {unitTypes.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {t("calculator.noUnitTypes")}
        </p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-sm">
            {t("calculator.plan")}
            <select
              className={fieldClassName}
              onChange={(event) => setPlanId(event.target.value)}
              value={planId}
            >
              <option value="">{t("calculator.noPlan")}</option>
              {plans
                .filter((plan) => plan.isActive)
                .map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t("calculator.unitType")}
            <select
              className={fieldClassName}
              onChange={(event) => setUnitType(event.target.value)}
              value={unitType}
            >
              {unitTypes.map((value) => (
                <option key={value} value={value}>
                  {t(`unitTypes.${value as "room"}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t("calculator.checkIn")}
            <input
              className={fieldClassName}
              min={today}
              onChange={(event) => setCheckIn(event.target.value)}
              type="date"
              value={checkIn}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {t("calculator.checkOut")}
            <input
              className={fieldClassName}
              min={checkIn || today}
              onChange={(event) => setCheckOut(event.target.value)}
              type="date"
              value={checkOut}
            />
          </label>
        </div>
      )}

      <div aria-live="polite" className="mt-4">
        {!ready && unitTypes.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("calculator.pickDates")}
          </p>
        ) : null}
        {pending ? (
          <p className="text-sm text-muted-foreground">
            {t("calculator.calculating")}
          </p>
        ) : null}
        {failure ? (
          <p className="text-sm text-destructive">
            {t(`outcome.${failure}` as never)}
          </p>
        ) : null}
        {quote && !pending ? (
          <div className="grid gap-3">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-1 pe-3 text-start font-medium">
                      {t("calculator.date")}
                    </th>
                    <th className="py-1 pe-3 text-start font-medium">
                      {t("calculator.list")}
                    </th>
                    <th className="py-1 pe-3 text-start font-medium">
                      {t("calculator.afterPlan")}
                    </th>
                    <th className="py-1 pe-3 text-start font-medium">
                      {t("calculator.rule")}
                    </th>
                    <th className="py-1 text-end font-medium">
                      {t("calculator.price")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {quote.nights.map((night) => (
                    <tr className="border-t" key={night.date}>
                      <td className="py-1.5 pe-3 tabular-nums">{night.date}</td>
                      <td className="py-1.5 pe-3 tabular-nums">
                        {money(night.baseMinor, quote.currency)}
                      </td>
                      <td className="py-1.5 pe-3 tabular-nums">
                        {money(night.planMinor, quote.currency)}
                      </td>
                      <td className="py-1.5 pe-3">
                        {night.ruleName ?? t("forecast.none")}
                      </td>
                      <td className="py-1.5 text-end tabular-nums">
                        {money(night.amountMinor, quote.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-end text-lg font-semibold tabular-nums">
              {t("calculator.total")}:{" "}
              {quote.totalMinor === null
                ? t("calculator.noPrice")
                : money(quote.totalMinor, quote.currency)}
            </p>
            {quote.bookable ? (
              <p className="text-sm text-muted-foreground">
                {t("calculator.bookable")}
              </p>
            ) : (
              <div className="text-sm text-destructive">
                <p className="font-medium">{t("calculator.notBookable")}</p>
                <ul className="list-disc ps-5">
                  {quote.violations.map((violation) => (
                    <li key={`${violation.code}-${violation.date ?? ""}`}>
                      {t(`calculator.violations.${violation.code}`, {
                        date: violation.date ?? "",
                        required: violation.required ?? 0,
                        allowed: violation.allowed ?? 0,
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
