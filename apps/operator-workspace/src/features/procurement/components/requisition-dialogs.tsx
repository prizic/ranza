"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { ItemSummary } from "@ranza/adapter-inventory";
import type {
  RequisitionSummary,
  SupplierSummary,
} from "@ranza/adapter-procurement";
import type { SupportedLocale } from "@ranza/i18n";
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
  raiseRequisition,
  requisitionAction,
  type ProcurementOutcome,
} from "../../../server/procurement";
import { toMinorUnits } from "../../../lib/amount";
import { usePickerLabels } from "../../../lib/picker-labels";
import { toMilli } from "../../../lib/quantity";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { emptyLine, LinesEditor, serialiseLines } from "./lines-editor";
import { OutcomeLine } from "./shared";

/**
 * Raising a request to buy (PR-S2). A line names a catalogue item, or only
 * describes one that is not there yet; the second can be requested and
 * approved but cannot become an order line until it has an item.
 */
export function RequisitionDialog({
  items,
  locale,
  organizationId,
  propertyId,
  defaultCurrency,
  limits,
  onClose,
  onDone,
}: {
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
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    raiseRequisition,
    { status: "idle" },
  );
  const [neededBy, setNeededBy] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState(() => [emptyLine()]);

  const currency =
    items.find((item) => item.id === lines.find((line) => line.itemId)?.itemId)
      ?.currency ?? defaultCurrency;

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const complete = lines.every(
    (line) =>
      (toMilli(line.quantity, locale) ?? 0) > 0 &&
      (line.itemId !== "" || line.description.trim() !== "") &&
      toMinorUnits(line.unitPrice || "0", currency, locale) !== null,
  );

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("large")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("requisitions.formTitle")}
            heading={t("requisitions.formHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="organizationId" type="hidden" value={organizationId} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <input name="currency" type="hidden" value={currency} />
          <input name="neededBy" type="hidden" value={neededBy} />
          <input name="notes" type="hidden" value={notes} />
          <input name="lines" type="hidden" value={serialiseLines(lines)} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("requisitions.formDescription")}
            </DialogDescription>
            <DialogSection
              labelFor="requisition-needed"
              title={t("requisitions.neededBy")}
            >
              <Input
                className={fieldClassName}
                id="requisition-needed"
                onChange={(event) => setNeededBy(event.target.value)}
                type="date"
                value={neededBy}
              />
            </DialogSection>
            <DialogSection title={t("requisitions.lines")}>
              <LinesEditor
                items={items}
                lines={lines}
                mode="requisition"
                namespace="requisitions"
                onChange={setLines}
              />
            </DialogSection>
            <DialogSection
              labelFor="requisition-notes"
              title={t("requisitions.notes")}
            >
              <Textarea
                className={textareaClassName}
                id="requisition-notes"
                maxLength={limits.note}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={t("requisitions.notesPlaceholder")}
                rows={2}
                value={notes}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={complete ? null : t("requisitions.missing")}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !complete} type="submit">
              {t("requisitions.create")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One click from an approved request to a draft order: the supplier is the one
 * thing the request does not know, so it is the one thing asked.
 */
export function ConvertDialog({
  requisition,
  suppliers,
  locale,
  onClose,
  onDone,
}: {
  requisition: RequisitionSummary;
  suppliers: readonly SupplierSummary[];
  locale: SupportedLocale;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("procurement");
  const pickers = usePickerLabels(t("requisitions.chooseSupplier"));
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    requisitionAction,
    { status: "idle" },
  );
  const [supplierId, setSupplierId] = useState("");
  const [expectedOn, setExpectedOn] = useState("");

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("requisitions.convertTitle")}
            heading={t("requisitions.convertHeading", {
              number: requisition.requisitionNumber,
            })}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="kind" type="hidden" value="convert" />
          <input name="requisitionId" type="hidden" value={requisition.id} />
          <input name="supplierId" type="hidden" value={supplierId} />
          <input name="expectedOn" type="hidden" value={expectedOn} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("requisitions.convertDescription")}
            </DialogDescription>
            <DialogSection
              labelFor="convert-supplier"
              title={t("requisitions.convertSupplier")}
            >
              <Combobox
                id="convert-supplier"
                labels={pickers}
                onValueChange={setSupplierId}
                options={suppliers
                  .filter((supplier) => supplier.status === "active")
                  .map((supplier) => ({
                    value: supplier.id,
                    label: `${supplier.name} · ${supplier.code}`,
                    keywords: [supplier.code],
                  }))}
                value={supplierId}
              />
            </DialogSection>
            <DialogSection
              labelFor="convert-expected"
              title={t("requisitions.convertExpected")}
            >
              <Input
                className={fieldClassName}
                id="convert-expected"
                onChange={(event) => setExpectedOn(event.target.value)}
                type="date"
                value={expectedOn}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={null}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || supplierId === ""} type="submit">
              {t("requisitions.convertConfirm")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
