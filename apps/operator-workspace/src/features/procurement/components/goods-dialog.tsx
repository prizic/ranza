"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { LocationSummary } from "@ranza/adapter-inventory";
import type { PurchaseOrderSummary } from "@ranza/adapter-procurement";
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
  DialogFacts,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  Input,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import {
  postGoods,
  type ProcurementOutcome,
} from "../../../server/procurement";
import { usePickerLabels } from "../../../lib/picker-labels";
import {
  formatQuantity,
  toMilli,
  toTypedQuantity,
} from "../../../lib/quantity";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { OutcomeLine, useUnitLabel } from "./shared";

export type GoodsKind = "receive" | "return";

const REASON_MIN = 3;

function limitOf(
  kind: GoodsKind,
  line: PurchaseOrderSummary["lines"][number],
): number {
  return kind === "receive"
    ? Math.max(0, line.orderedQtyMilli - line.receivedQtyMilli)
    : Math.max(0, line.receivedQtyMilli - line.returnedQtyMilli);
}

/**
 * Receiving goods and sending them back share one dialog (PR-S4, PR-S5): the
 * same lines, the same location, the same two steps. Receiving opens prefilled
 * with what the order still expects, so the common case, "everything came", is
 * one review and one confirm. Both are stock movements, which cannot be edited,
 * so a review comes before the confirmation.
 *
 * The idempotency key is made when the dialog opens and travels with every
 * submit of it, so a double press or a retried request records one receipt.
 */
export function GoodsDialog({
  kind,
  order,
  locations,
  locale,
  limits,
  onClose,
  onDone,
}: {
  kind: GoodsKind;
  order: PurchaseOrderSummary;
  locations: readonly LocationSummary[];
  locale: SupportedLocale;
  limits: { deliveryNote: number };
  onClose: () => void;
  onDone: (kind: GoodsKind) => void;
}) {
  const t = useTranslations("procurement");
  const permissionNames = useTranslations("staff.permissions");
  const unitLabel = useUnitLabel();
  const pickers = usePickerLabels(t("receiving.chooseLocation"));
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    postGoods,
    { status: "idle" },
  );
  const key = useRef(crypto.randomUUID());
  const [locationId, setLocationId] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      order.lines.map((line) => [
        line.id,
        kind === "receive" && limitOf(kind, line) > 0
          ? toTypedQuantity(limitOf(kind, line))
          : "",
      ]),
    ),
  );

  useEffect(() => {
    if (outcome.status === "done") {
      onDone(kind);
      onClose();
    }
  }, [outcome, kind, onDone, onClose]);

  const entered = useMemo(
    () =>
      order.lines
        .map((line) => ({
          line,
          milli: toMilli(quantities[line.id] ?? "", locale),
          typed: (quantities[line.id] ?? "").trim(),
        }))
        .filter((row) => row.typed !== ""),
    [order.lines, quantities, locale],
  );
  const place = locations.find((candidate) => candidate.id === locationId);
  const returning = kind === "return";

  const problem =
    !place ||
    entered.length === 0 ||
    entered.some((row) => row.milli === null || row.milli <= 0) ||
    (returning &&
      (reason.trim().length < REASON_MIN ||
        entered.some(
          (row) => row.milli !== null && row.milli > limitOf(kind, row.line),
        )));

  const locationOptions = locations
    .filter((candidate) => candidate.isActive)
    .map((candidate) => ({
      value: candidate.id,
      label: `${candidate.name} · ${candidate.code}`,
    }));

  const payload = JSON.stringify(
    order.lines.map((line) => ({
      lineId: line.id,
      quantity: quantities[line.id] ?? "",
    })),
  );

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("large")}>
        <form
          className="grid"
          onSubmit={(event) => {
            if (!reviewing) {
              event.preventDefault();
              if (!problem) setReviewing(true);
              return;
            }
            submitWithoutReset(act)(event);
          }}
        >
          <DialogMasthead
            eyebrow={
              returning
                ? t("receiving.returnTitle")
                : t("receiving.receiptTitle")
            }
            heading={t(
              returning
                ? "receiving.returnHeading"
                : "receiving.receiptHeading",
              { number: order.poNumber },
            )}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="orderId" type="hidden" value={order.id} />
          <input name="kind" type="hidden" value={kind} />
          <input name="key" type="hidden" value={key.current} />
          <input name="locationId" type="hidden" value={locationId} />
          <input name="deliveryNote" type="hidden" value={note} />
          <input name="reason" type="hidden" value={reason} />
          <input name="lines" type="hidden" value={payload} />
          {reviewing ? (
            <input name="confirmed" type="hidden" value="true" />
          ) : null}

          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {returning
                ? t("receiving.returnDescription")
                : t("receiving.receiptDescription")}
            </DialogDescription>

            {reviewing ? (
              <DialogSection title={t("receiving.confirmTitle")}>
                <DialogFacts
                  rows={[
                    [t("receiving.where"), place?.name ?? ""],
                    ...(returning
                      ? ([[t("receiving.reason"), reason.trim()]] as const)
                      : note.trim() !== ""
                        ? ([
                            [t("receiving.deliveryNote"), note.trim()],
                          ] as const)
                        : []),
                    ...entered.map(
                      (row) =>
                        [
                          row.line.itemName ?? row.line.description,
                          `${formatQuantity(row.milli ?? 0, locale)} ${unitLabel(row.line.uom)}`,
                        ] as const,
                    ),
                  ]}
                />
                <div className="mt-3">
                  <DialogNotice>{t("receiving.cannotBeEdited")}</DialogNotice>
                </div>
              </DialogSection>
            ) : (
              <>
                <DialogSection
                  labelFor="goods-location"
                  title={t("receiving.location")}
                >
                  {locationOptions.length === 0 ? (
                    <DialogNotice>
                      {t("receiving.noLocations", {
                        permission: permissionNames("manageInventory"),
                      })}
                    </DialogNotice>
                  ) : (
                    <Combobox
                      id="goods-location"
                      labels={pickers}
                      onValueChange={setLocationId}
                      options={locationOptions}
                      value={locationId}
                    />
                  )}
                </DialogSection>
                {returning ? (
                  <DialogSection
                    labelFor="goods-reason"
                    title={t("receiving.returnReason")}
                  >
                    <Textarea
                      className={textareaClassName}
                      id="goods-reason"
                      maxLength={500}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder={t("receiving.returnReasonPlaceholder")}
                      rows={2}
                      value={reason}
                    />
                  </DialogSection>
                ) : (
                  <DialogSection
                    labelFor="goods-note"
                    title={t("receiving.deliveryNoteLabel")}
                  >
                    <Input
                      autoComplete="off"
                      className={fieldClassName}
                      id="goods-note"
                      maxLength={limits.deliveryNote}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder={t("receiving.deliveryNotePlaceholder")}
                      value={note}
                    />
                  </DialogSection>
                )}
                <DialogSection title={t("receiving.items")}>
                  <div className="grid gap-3">
                    {order.lines.map((line) => {
                      const limit = limitOf(kind, line);
                      const unit = unitLabel(line.uom);
                      return (
                        <div
                          className="grid items-center gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
                          key={line.id}
                        >
                          <label
                            className="text-sm"
                            htmlFor={`goods-line-${line.id}`}
                          >
                            {line.itemName ?? line.description}
                            <span className="block text-step--1 text-muted-foreground">
                              {t(
                                returning
                                  ? "receiving.returnHint"
                                  : "receiving.quantityHint",
                                {
                                  quantity: formatQuantity(limit, locale),
                                  unit,
                                },
                              )}
                            </span>
                          </label>
                          <Input
                            autoComplete="off"
                            className={fieldClassName}
                            disabled={limit === 0 && returning}
                            id={`goods-line-${line.id}`}
                            inputMode="decimal"
                            onChange={(event) =>
                              setQuantities((current) => ({
                                ...current,
                                [line.id]: event.target.value,
                              }))
                            }
                            value={quantities[line.id] ?? ""}
                          />
                        </div>
                      );
                    })}
                  </div>
                </DialogSection>
              </>
            )}
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>

          <DialogActions
            hint={
              reviewing
                ? null
                : problem
                  ? returning
                    ? t("receiving.returnMissing")
                    : t("receiving.missing")
                  : null
            }
          >
            {reviewing ? (
              <CancelButton onClick={() => setReviewing(false)} type="button">
                {t("back")}
              </CancelButton>
            ) : (
              <CancelButton onClick={onClose} type="button">
                {t("cancel")}
              </CancelButton>
            )}
            <ArrowButton
              disabled={pending || (!reviewing && problem)}
              type="submit"
            >
              {reviewing
                ? returning
                  ? t("receiving.confirmReturn")
                  : t("receiving.confirmReceipt")
                : t("receiving.review")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
