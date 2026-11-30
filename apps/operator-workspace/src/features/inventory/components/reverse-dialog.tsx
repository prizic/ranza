"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { MovementSummary } from "@ranza/adapter-inventory";
import { type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  Textarea,
  dialogFrameClassName,
  textareaClassName,
} from "@ranza/ui";
import {
  reverseMovement,
  type InventoryOutcome,
} from "../../../server/inventory";
import { formatQuantity } from "../../../lib/quantity";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { OutcomeLine } from "./shared";

/**
 * Reversing a movement (INV-S5): a reason is mandatory, and the dialog says
 * what will be undone and that a transfer goes both ways. The movement stays in
 * the ledger; the answer to it is a second movement.
 */
export function ReverseDialog({
  movement,
  locale,
  onClose,
  onDone,
}: {
  movement: MovementSummary;
  locale: SupportedLocale;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("inventory");
  const unitWords = useTranslations("inventory.units");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    reverseMovement,
    { status: "idle" },
  );
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const ready = reason.trim().length >= 3;

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("movements.reverseTitle")}
            heading={t("movements.reverseHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="movementId" type="hidden" value={movement.id} />
          <input name="confirmed" type="hidden" value="true" />
          <input name="reason" type="hidden" value={reason} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("movements.reverseDescription")}
            </DialogDescription>
            <DialogSection title={t("movements.reverse")}>
              <DialogNotice>
                {t("movements.reverseNotice", {
                  quantity: formatQuantity(
                    Math.abs(movement.deltaMilli),
                    locale,
                  ),
                  unit: unitWords(movement.uom),
                  item: movement.itemName,
                  location: movement.locationCode,
                })}{" "}
                {movement.pairedMovementId
                  ? t("movements.reverseTransferNotice")
                  : null}
              </DialogNotice>
            </DialogSection>
            <DialogSection
              labelFor="reverse-reason"
              title={t("movements.reverseReason")}
            >
              <Textarea
                className={textareaClassName}
                id="reverse-reason"
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder={t("movements.reverseReasonPlaceholder")}
                rows={2}
                value={reason}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions
            hint={ready ? null : t("movements.reverseNeedsReason")}
          >
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton
              disabled={pending || !ready}
              tone="danger"
              type="submit"
            >
              {t("movements.reverseConfirm")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
