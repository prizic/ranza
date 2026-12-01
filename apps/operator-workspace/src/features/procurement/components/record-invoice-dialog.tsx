"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { PurchaseOrderSummary } from "@ranza/adapter-procurement";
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
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import {
  recordInvoice,
  type ProcurementOutcome,
} from "../../../server/procurement";
import { toMinorUnits } from "../../../lib/amount";
import { usePickerLabels } from "../../../lib/picker-labels";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { OutcomeLine } from "./shared";

/**
 * Recording what a supplier billed (PR-S6). Three figures are typed as they
 * appear on the invoice; the comparison against the order and the goods
 * received is the database's, made in the same step, and the answer is on the
 * row the moment the dialog closes.
 */
export function RecordInvoiceDialog({
  orders,
  presetOrderId,
  locale,
  today,
  limits,
  onClose,
  onDone,
}: {
  orders: readonly PurchaseOrderSummary[];
  presetOrderId: string | null;
  locale: SupportedLocale;
  /** The Property's own today, as YYYY-MM-DD, the date an invoice is most often dated. */
  today: string;
  limits: { invoiceNumber: number };
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("procurement");
  const pickers = usePickerLabels(t("invoices.chooseOrder"));
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    recordInvoice,
    { status: "idle" },
  );
  const [orderId, setOrderId] = useState(presetOrderId ?? "");
  const [number, setNumber] = useState("");
  const [date, setDate] = useState(today);
  const [subtotal, setSubtotal] = useState("");
  const [tax, setTax] = useState("");

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const order = orders.find((candidate) => candidate.id === orderId);
  const currency = order?.currency ?? "TRY";
  const complete =
    order !== undefined &&
    number.trim() !== "" &&
    date !== "" &&
    toMinorUnits(subtotal, currency, locale) !== null &&
    (tax.trim() === "" || toMinorUnits(tax, currency, locale) !== null);

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("invoices.recordTitle")}
            heading={t("invoices.recordHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="orderId" type="hidden" value={orderId} />
          <input name="currency" type="hidden" value={currency} />
          <input name="invoiceNumber" type="hidden" value={number} />
          <input name="invoiceDate" type="hidden" value={date} />
          <input name="subtotal" type="hidden" value={subtotal} />
          <input name="tax" type="hidden" value={tax} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("invoices.recordDescription")}
            </DialogDescription>
            <DialogSection
              labelFor="invoice-order"
              title={t("invoices.orderLabel")}
            >
              <Combobox
                id="invoice-order"
                labels={pickers}
                onValueChange={setOrderId}
                options={orders.map((candidate) => ({
                  value: candidate.id,
                  label: `${candidate.poNumber} · ${candidate.supplierName ?? ""} · ${formatMoney(candidate.totalMinor, candidate.currency, locale)}`,
                  keywords: [candidate.poNumber, candidate.supplierName ?? ""],
                }))}
                value={orderId}
              />
            </DialogSection>
            <DialogSection
              labelFor="invoice-number"
              title={t("invoices.invoiceNumber")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="invoice-number"
                maxLength={limits.invoiceNumber}
                onChange={(event) => setNumber(event.target.value)}
                value={number}
              />
            </DialogSection>
            <DialogSection
              labelFor="invoice-date"
              title={t("invoices.invoiceDate")}
            >
              <Input
                className={fieldClassName}
                id="invoice-date"
                onChange={(event) => setDate(event.target.value)}
                type="date"
                value={date}
              />
            </DialogSection>
            <DialogSection
              hint={order ? currency : undefined}
              labelFor="invoice-subtotal"
              title={t("invoices.subtotal")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="invoice-subtotal"
                inputMode="decimal"
                onChange={(event) => setSubtotal(event.target.value)}
                value={subtotal}
              />
            </DialogSection>
            <DialogSection
              hint={order ? currency : undefined}
              labelFor="invoice-tax"
              title={t("invoices.taxAmount")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="invoice-tax"
                inputMode="decimal"
                onChange={(event) => setTax(event.target.value)}
                value={tax}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={complete ? null : t("invoices.recordMissing")}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !complete} type="submit">
              {t("invoices.recordConfirm")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
