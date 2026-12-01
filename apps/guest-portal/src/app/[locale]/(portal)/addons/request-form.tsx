"use client";

import { useState, type FormEvent } from "react";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label } from "@ranza/ui";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { requestAddon } from "../../../../server/addons-actions";
import { FIELD, LABEL, SUBMIT } from "../../form-classes";

/**
 * Asks for one add-on. The total is shown before it is sent, from the price and
 * the quantity, and what is sent is only the offer, the quantity and a note: the
 * Property fixes the price. The key is made when the form opens and renewed once
 * the request is taken, so pressing twice is one request and a second request
 * is a new one.
 */
export function RequestForm({
  currency,
  idPrefix,
  locale,
  maxQuantity,
  minQuantity,
  noteMax,
  offerId,
  stayId,
  totalLabel,
  unitMinor,
}: {
  currency: string;
  idPrefix: string;
  locale: SupportedLocale;
  maxQuantity: number;
  minQuantity: number;
  noteMax: number;
  offerId: string;
  stayId: string;
  totalLabel: string;
  unitMinor: number;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction("addon.requested");
  const [quantity, setQuantity] = useState(minQuantity);
  const [note, setNote] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const valid =
    Number.isInteger(quantity) &&
    quantity >= minQuantity &&
    quantity <= maxQuantity;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!valid) return;
    run(
      () =>
        requestAddon(locale, stayId, {
          offerId,
          quantity,
          note: note.trim() === "" ? null : note,
          requestKey,
        }),
      () => {
        setNote("");
        setQuantity(minQuantity);
        setRequestKey(crypto.randomUUID());
      },
    );
  }

  return (
    <form className="mt-4 grid max-w-md gap-4" onSubmit={submit}>
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor={`${idPrefix}-quantity`}>
          {t("addons.quantity")}
        </Label>
        <Input
          autoComplete="off"
          className={FIELD}
          id={`${idPrefix}-quantity`}
          inputMode="numeric"
          max={maxQuantity}
          min={minQuantity}
          name="quantity"
          onChange={(event) => setQuantity(Number(event.target.value))}
          required
          type="number"
          value={Number.isNaN(quantity) ? "" : quantity}
        />
      </div>
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor={`${idPrefix}-note`}>
          {t("addons.note")}{" "}
          <span className="font-normal text-muted-foreground">
            ({t("requests.optional")})
          </span>
        </Label>
        <Input
          autoComplete="off"
          className={FIELD}
          id={`${idPrefix}-note`}
          maxLength={noteMax}
          name="note"
          onChange={(event) => setNote(event.target.value)}
          value={note}
        />
      </div>
      <p className="text-step-0 tabular-nums">
        <span className="text-muted-foreground">{totalLabel} </span>
        <span className="font-medium">
          {formatMoney(
            valid ? quantity * unitMinor : unitMinor,
            currency,
            locale,
          )}
        </span>
      </p>
      <Button className={SUBMIT} disabled={pending || !valid} type="submit">
        {pending ? t("addons.sending") : t("addons.request")}
      </Button>
      {outcome?.status === "done" ? (
        <p className="text-step--1 font-medium" role="status">
          {t("addons.sent")}
        </p>
      ) : outcome ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </form>
  );
}
