"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import type { PaymentMethod } from "@ranza/folios";
import {
  Button,
  ChoiceGroup,
  DialogSection,
  Input,
  fieldClassName,
} from "@ranza/ui";
import { parseAmount, typedBalance } from "../../../lib/amount";
import { PAYMENT_METHODS } from "../../../lib/payment-methods";
import type { FinanceOutcome } from "../../../server/finance";
import { takeCheckOutPayment } from "../../../server/front-office";
import { Outcome } from "../../finance/components/finance-outcome";

/**
 * Taking the money that is owed from inside the check-out (CO-S1-41).
 *
 * The desk that is about to leave a balance on a Folio is the desk that can
 * take it, so the payment is made here, from the review, and the balance the
 * review shows falls by what was taken: no trip to Finance and back, and no
 * reason to give for a bill that is now settled.
 *
 * It posts through the Finance action and so through every rule that
 * governs a payment there — `finance.post_payment`, the Folio's gates, a closed
 * Folio refused by the database — and adds none of its own beyond the two a
 * check-out needs: the method has no default, as in Finance, because a clerk
 * who skips a field should be asked and not recorded as having taken a card;
 * and the amount may not exceed what is owed, because a deposit is not a
 * check-out's business and belongs on the Folio.
 *
 * It is not a form. It sits inside the check-out's, where a second `<form>`
 * is not allowed and where Enter in the amount would otherwise check the Guest
 * out, so its fields carry no names and Enter takes the payment.
 */
export function CheckOutPayment({
  currency,
  dueMinor,
  folioId,
  locale,
  onTaken,
  unit,
  who,
}: {
  currency: string;
  /** What is owed now, which is what the amount starts as. */
  dueMinor: number;
  folioId: string;
  locale: SupportedLocale;
  /** Called with what was posted, once it is on the Folio. */
  onTaken: (amountMinor: number) => void;
  /** The room, as the desk reads it, for the sentence that says what is recorded. */
  unit: string;
  /** The Guest, or what stands for them when no name was recorded. */
  who: string;
}) {
  const t = useTranslations();
  const f = useTranslations("finance");
  const [amount, setAmount] = useState(() =>
    typedBalance(dueMinor, currency, locale),
  );
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [outcome, setOutcome] = useState<FinanceOutcome>("idle");
  const [pending, start] = useTransition();

  // What is owed moved — a payment, or a change somebody else made — so the
  // amount follows it. The method stays: the next payment is usually by the
  // same means.
  useEffect(() => {
    setAmount(typedBalance(dueMinor, currency, locale));
  }, [dueMinor, currency, locale]);

  const parsed = parseAmount(amount, currency, locale);
  const typed = parsed.ok && parsed.minor > 0 ? parsed.minor : null;
  const tooMuch = typed !== null && typed > dueMinor;
  const ready = typed !== null && !tooMuch && method !== "";

  const take = () => {
    if (!ready || pending) return;
    const form = new FormData();
    form.set("folio", folioId);
    form.set("locale", locale);
    form.set("paymentMethod", method);
    form.set("description", t("checkOutPaymentDescription"));
    form.set("amount", amount);
    start(async () => {
      const result = await takeCheckOutPayment("idle", form);
      setOutcome(result);
      if (result === "done") onTaken(typed);
    });
  };

  const edited = () => setOutcome("idle");

  return (
    <DialogSection
      hint={
        ready
          ? f("paymentSummary", {
              amount: formatMoney(typed, currency, locale),
              method: t(`paymentMethods.${method}`),
              unit,
              who,
            })
          : method === "" && typed !== null && !tooMuch
            ? t("checkOutPaymentChooseMethod")
            : t("checkOutPaymentHint")
      }
      title={t("checkOutTakePayment")}
      titleId="check-out-payment"
    >
      <ChoiceGroup
        labelledBy="check-out-payment"
        name="checkOutPaymentMethod"
        onChange={(value) => {
          setMethod(value as PaymentMethod);
          edited();
        }}
        options={PAYMENT_METHODS.map((value) => ({
          label: t(`paymentMethods.${value}`),
          value,
        }))}
        value={method}
      />
      <div className="flex items-center gap-3">
        <Input
          aria-label={`${t("amount")} (${currency})`}
          autoComplete="off"
          className={`${fieldClassName} text-end tabular-nums`}
          inputMode="decimal"
          onChange={(event) => {
            setAmount(event.target.value);
            edited();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            take();
          }}
          value={amount}
        />
        <Button
          disabled={!ready || pending}
          onClick={take}
          type="button"
          variant="outline"
        >
          {t("checkOutTakePaymentNow")}
        </Button>
      </div>
      {tooMuch ? (
        <p className="m-0 text-step--1 text-destructive" role="alert">
          {t("checkOutPaymentTooMuch")}
        </p>
      ) : null}
      <Outcome
        currency={currency}
        outcome={outcome}
        refused={f("whatPayment")}
      />
    </DialogSection>
  );
}
