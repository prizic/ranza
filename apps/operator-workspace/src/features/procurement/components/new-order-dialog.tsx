"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { ItemSummary } from "@ranza/adapter-inventory";
import type { SupplierSummary } from "@ranza/adapter-procurement";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  CancelButton,
  Combobox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  Input,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import {
  createOrder,
  type ProcurementOutcome,
} from "../../../server/procurement";
import { toMinorUnits } from "../../../lib/amount";
import { usePickerLabels } from "../../../lib/picker-labels";
import { toMilli } from "../../../lib/quantity";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { emptyLine, LinesEditor, serialiseLines } from "./lines-editor";
import { OutcomeLine } from "./shared";

/**
 * What a line costs before tax: quantity in milli-units times a price per whole
 * unit, divided by a thousand and rounded half up, in integers all the way
 * (BigInt, because a milli-quantity times a minor-unit price passes 2^53).
 */
function lineSubtotal(quantityMilli: number, unitPriceMinor: number): bigint {
  return (BigInt(quantityMilli) * BigInt(unitPriceMinor) + 500n) / 1000n;
}

/**
 * A purchase order is drafted in one dialog (PR-S3): who from, what, how much.
 * It is not edited once raised, which the description says up front, so this
 * is the place to get it right.
 */
export function NewOrderDialog({
  suppliers,
  items,
  locale,
  organizationId,
  propertyId,
  defaultCurrency,
  limits,
  onClose,
  onDone,
}: {
  suppliers: readonly SupplierSummary[];
  items: readonly ItemSummary[];
  locale: SupportedLocale;
  organizationId: string;
  propertyId: string;
  defaultCurrency: string;
  limits: { note: number };
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("procurement");
  const supplierPickers = usePickerLabels(t("newOrder.chooseSupplier"));
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    createOrder,
    { status: "idle" },
  );
  const active = suppliers.filter((supplier) => supplier.status === "active");
  const [supplierId, setSupplierId] = useState("");
  const [expectedOn, setExpectedOn] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState(() => [emptyLine()]);

  // Items are bought in their own currency, and an order has one: the first
  // chosen item sets it, so a line in another currency is refused by the database.
  const currency =
    items.find((item) => item.id === lines.find((line) => line.itemId)?.itemId)
      ?.currency ??
    active.find((supplier) => supplier.id === supplierId)?.defaultCurrency ??
    defaultCurrency;

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const subtotal = useMemo(() => {
    let sum = 0n;
    for (const line of lines) {
      const quantity = toMilli(line.quantity, locale);
      const price = toMinorUnits(line.unitPrice, currency, locale);
      if (quantity !== null && price !== null) {
        sum += lineSubtotal(quantity, price);
      }
    }
    return Number(sum);
  }, [lines, currency, locale]);

  const complete =
    supplierId !== "" &&
    lines.every(
      (line) =>
        line.itemId !== "" &&
        (toMilli(line.quantity, locale) ?? 0) > 0 &&
        toMinorUnits(line.unitPrice, currency, locale) !== null,
    );

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("large")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("newOrder.title")}
            heading={t("newOrder.heading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="organizationId" type="hidden" value={organizationId} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <input name="supplierId" type="hidden" value={supplierId} />
          <input name="currency" type="hidden" value={currency} />
          <input name="expectedOn" type="hidden" value={expectedOn} />
          <input name="notes" type="hidden" value={notes} />
          <input name="lines" type="hidden" value={serialiseLines(lines)} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("newOrder.description")}
            </DialogDescription>
            <DialogSection
              labelFor="order-supplier"
              title={t("newOrder.supplier")}
            >
              <Combobox
                id="order-supplier"
                labels={supplierPickers}
                onValueChange={setSupplierId}
                options={active.map((supplier) => ({
                  value: supplier.id,
                  label: `${supplier.name} · ${supplier.code}`,
                  keywords: [supplier.code],
                }))}
                value={supplierId}
              />
            </DialogSection>
            <DialogSection
              labelFor="order-expected"
              title={t("newOrder.expected")}
            >
              <Input
                className={fieldClassName}
                id="order-expected"
                onChange={(event) => setExpectedOn(event.target.value)}
                type="date"
                value={expectedOn}
              />
            </DialogSection>
            <DialogSection
              hint={t("newOrder.totalHint")}
              title={t("newOrder.linesTitle")}
            >
              <LinesEditor
                items={items}
                lines={lines}
                mode="order"
                namespace="newOrder"
                onChange={setLines}
              />
              <p className="mt-3 text-sm font-medium tabular-nums">
                {t("newOrder.total", {
                  total: formatMoney(subtotal, currency, locale),
                })}
              </p>
            </DialogSection>
            <DialogSection labelFor="order-notes" title={t("newOrder.notes")}>
              <Textarea
                className={textareaClassName}
                id="order-notes"
                maxLength={limits.note}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={t("newOrder.notesPlaceholder")}
                rows={2}
                value={notes}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={complete ? null : t("newOrder.missing")}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !complete} type="submit">
              {t("newOrder.create")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
