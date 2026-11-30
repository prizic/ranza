"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type {
  DepositEventType,
  DepositSummary,
  PaymentMethod,
} from "@ranza/folios";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ChoiceGroup,
  DialogSection,
} from "@ranza/ui";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import { PAYMENT_METHODS } from "../../../lib/payment-methods";
import { recordDepositEvent } from "../../../server/finance";
import { BillingDialog, TextSection } from "./billing-dialog";

const EVENTS: readonly DepositEventType[] = [
  "captured",
  "applied_to_folio",
  "deducted",
  "refunded",
];

/**
 * The security deposit a Stay holds: what is held now and every event that made
 * it so (RANZ-98, ADR 0072). Held is the sum of the events and stored nowhere,
 * and an event is never edited, so a mistake is corrected by the opposite one.
 */
export function DepositPanel({
  currency,
  locale,
  mayRecord,
  stayId,
  summary,
  timeZone,
}: {
  currency: string;
  locale: SupportedLocale;
  mayRecord: boolean;
  stayId: string;
  summary: DepositSummary | null;
  timeZone: string;
}) {
  const b = useTranslations("billing");
  const t = useTranslations();
  const [type, setType] = useState<DepositEventType>("captured");
  const movesCash = type === "captured" || type === "refunded";
  const money = (minor: number) => formatMoney(minor, currency, locale);

  return (
    <section
      aria-labelledby="deposit-heading"
      className="mt-8"
      data-testid="deposit-panel"
    >
      <h3 className="text-step-0 font-medium" id="deposit-heading">
        {b("deposit.title")}
      </h3>
      <p className="mt-1 text-step--1 text-muted-foreground">
        {b("deposit.note")}
      </p>
      <p
        className="mt-3 text-step-1 font-semibold tabular-nums"
        data-testid="deposit-held"
      >
        {b("deposit.held", { amount: money(summary?.heldMinor ?? 0) })}
      </p>
      {summary && summary.events.length > 0 ? (
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>{b("deposit.event")}</TableHead>
              <TableHead className="hidden sm:table-cell">
                {t("posted")}
              </TableHead>
              <TableHead className="text-end">{t("amount")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.events.map((event) => (
              <TableRow key={event.id}>
                <TableCell>
                  {b(`deposit.types.${event.eventType}`)}
                  {event.paymentMethod ? (
                    <span className="ms-2 text-step--1 text-muted-foreground">
                      {t(`paymentMethods.${event.paymentMethod}`)}
                    </span>
                  ) : null}
                  {event.reason ? (
                    <span className="block text-step--1 text-muted-foreground">
                      <bdi>{event.reason}</bdi>
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-step--1 text-muted-foreground sm:table-cell">
                  {formatDate(event.recordedAt, locale, {
                    hour: "2-digit",
                    hourCycle: "h23",
                    minute: "2-digit",
                    timeZone,
                  })}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {money(event.amountMinor)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="mt-3 text-step--1 text-muted-foreground">
          {b("deposit.none")}
        </p>
      )}
      {mayRecord ? (
        <div className="mt-4">
          <BillingDialog
            action={recordDepositEvent}
            currency={currency}
            eyebrow={b("deposit.record")}
            heading={b("deposit.title")}
            hidden={{ stay: stayId }}
            locale={locale}
            refused={b("deposit.refused")}
            submit={b("deposit.submit")}
            submitting={b("deposit.submitting")}
            trigger={b("deposit.record")}
          >
            <DialogSection title={b("deposit.event")} titleId="deposit-event">
              <ChoiceGroup
                labelledBy="deposit-event"
                name="eventType"
                onChange={(value) => setType(value as DepositEventType)}
                options={EVENTS.map((value) => ({
                  label: b(`deposit.types.${value}`),
                  value,
                }))}
                required
                value={type}
              />
            </DialogSection>
            <TextSection
              id="deposit-amount"
              inputMode="decimal"
              name="amount"
              required
              title={t("amount")}
            />
            {movesCash ? (
              <DialogSection
                title={b("deposit.method")}
                titleId="deposit-method"
              >
                <ChoiceGroup
                  labelledBy="deposit-method"
                  name="paymentMethod"
                  options={PAYMENT_METHODS.map((value: PaymentMethod) => ({
                    label: t(`paymentMethods.${value}`),
                    value,
                  }))}
                  required
                  value="cash"
                />
              </DialogSection>
            ) : null}
            <TextSection
              hint={
                type === "deducted" ? b("deposit.deductionHint") : undefined
              }
              id="deposit-reason"
              maxLength={180}
              name="reason"
              required={type === "deducted"}
              title={b("deposit.reason")}
            />
          </BillingDialog>
        </div>
      ) : null}
    </section>
  );
}
