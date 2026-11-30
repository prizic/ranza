"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { ItemSummary, LocationSummary } from "@ranza/adapter-inventory";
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
import { postMovement, type InventoryOutcome } from "../../../server/inventory";
import { usePickerLabels } from "../../../lib/picker-labels";
import { formatQuantity, toMilli } from "../../../lib/quantity";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { OutcomeLine } from "./shared";

export type MovementKind = "receipt" | "issue" | "transfer" | "wastage";

export interface MovementDraft {
  kind: MovementKind;
  itemId?: string | undefined;
  locationId?: string | undefined;
}

const REASON_MIN = 3;

/**
 * One dialog for the four ways stock changes by hand (INV-S1..S3). It opens
 * prefilled from the row that was pressed, asks only what is missing, and shows
 * what is about to be recorded before it is: stock is a ledger, so there is no
 * edit afterwards, only a reversal.
 *
 * The idempotency key is made when the dialog opens and travels with every
 * submit of it, so a double press or a retried request records one movement.
 * The parent mounts the dialog afresh for each open, which makes a new key.
 */
export function MovementDialog({
  draft,
  items,
  locations,
  onHand,
  locale,
  organizationId,
  propertyId,
  onClose,
  onDone,
}: {
  draft: MovementDraft;
  items: readonly ItemSummary[];
  locations: readonly LocationSummary[];
  /** What the ledger holds of an item at a location, as the screen was drawn. */
  onHand: (itemId: string, locationId: string) => number;
  locale: SupportedLocale;
  organizationId: string;
  propertyId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("inventory");
  const unitWords = useTranslations("inventory.units");
  const pickers = usePickerLabels(t("movement.chooseItem"));
  const locationPickers = usePickerLabels(t("movement.chooseLocation"));
  const { kind } = draft;
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    postMovement,
    { status: "idle" },
  );
  const key = useRef(crypto.randomUUID());
  const [itemId, setItemId] = useState(draft.itemId ?? "");
  const [locationId, setLocationId] = useState(draft.locationId ?? "");
  const [toLocationId, setToLocationId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState(false);

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const item = items.find((candidate) => candidate.id === itemId);
  const place = locations.find((candidate) => candidate.id === locationId);
  const destination = locations.find(
    (candidate) => candidate.id === toLocationId,
  );
  const milli = toMilli(quantity, locale);
  const unit = item ? unitWords(item.uom) : "";
  const held = item && place ? onHand(item.id, place.id) : null;
  const leaves = kind !== "receipt";

  const problem = useMemo(() => {
    if (!item || !place || milli === null || milli <= 0) return "missing";
    if (reason.trim().length < REASON_MIN) return "missing";
    if (kind === "transfer" && (!destination || destination.id === place.id)) {
      return destination ? "twoLocations" : "missing";
    }
    if (leaves && held !== null && milli > held) return "notEnough";
    return null;
  }, [item, place, milli, reason, kind, destination, leaves, held]);

  const hint =
    problem === "notEnough" && item
      ? t("movement.notEnough", {
          quantity: formatQuantity(held ?? 0, locale),
          unit,
        })
      : problem === "twoLocations"
        ? t("movement.needsTwoLocations")
        : problem === "missing"
          ? t("movement.missing")
          : null;

  const itemOptions = items
    .filter((candidate) => candidate.isActive)
    .map((candidate) => ({
      value: candidate.id,
      label: `${candidate.name} · ${candidate.sku}`,
      keywords: [candidate.sku, candidate.category],
    }));
  const locationOptions = locations
    .filter((candidate) => candidate.isActive)
    .map((candidate) => ({
      value: candidate.id,
      label: `${candidate.name} · ${candidate.code}`,
    }));

  const summary = t(`movement.summary.${kind}`, {
    quantity: formatQuantity(milli ?? 0, locale),
    unit,
    item: item?.name ?? "",
    location: place?.name ?? "",
    from: place?.name ?? "",
    to: destination?.name ?? "",
  });

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form
          className="grid"
          onSubmit={(event) => {
            if (!reviewing) {
              event.preventDefault();
              if (problem === null) setReviewing(true);
              return;
            }
            submitWithoutReset(act)(event);
          }}
        >
          <DialogMasthead
            eyebrow={t(`movement.titles.${kind}`)}
            heading={t(`movement.headings.${kind}`)}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="organizationId" type="hidden" value={organizationId} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <input name="kind" type="hidden" value={kind} />
          <input name="key" type="hidden" value={key.current} />
          <input name="itemId" type="hidden" value={itemId} />
          <input name="locationId" type="hidden" value={locationId} />
          <input name="toLocationId" type="hidden" value={toLocationId} />
          <input name="quantity" type="hidden" value={quantity} />
          <input name="unitCost" type="hidden" value={unitCost} />
          <input name="reason" type="hidden" value={reason} />
          {reviewing ? (
            <input name="confirmed" type="hidden" value="true" />
          ) : null}

          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t(`movement.descriptions.${kind}`)}
            </DialogDescription>

            {reviewing ? (
              <DialogSection title={t("movement.confirmTitle")}>
                <DialogFacts
                  rows={[
                    [t("movement.item"), item?.name ?? ""],
                    [
                      kind === "transfer"
                        ? t("movement.from")
                        : t("movement.location"),
                      place?.name ?? "",
                    ],
                    ...(kind === "transfer"
                      ? ([[t("movement.to"), destination?.name ?? ""]] as const)
                      : []),
                    [
                      t("movement.quantity"),
                      `${formatQuantity(milli ?? 0, locale)} ${unit}`,
                    ],
                    [t("movement.reason"), reason.trim()],
                  ]}
                />
                <p className="mt-3 text-sm font-medium">{summary}</p>
                <div className="mt-3">
                  <DialogNotice>{t("movement.cannotBeEdited")}</DialogNotice>
                </div>
              </DialogSection>
            ) : (
              <>
                <DialogSection
                  labelFor="movement-item"
                  title={t("movement.item")}
                >
                  <Combobox
                    id="movement-item"
                    labels={pickers}
                    onValueChange={setItemId}
                    options={itemOptions}
                    value={itemId}
                  />
                </DialogSection>
                <DialogSection
                  labelFor="movement-location"
                  title={
                    kind === "transfer"
                      ? t("movement.from")
                      : t("movement.location")
                  }
                >
                  <Combobox
                    id="movement-location"
                    labels={locationPickers}
                    onValueChange={setLocationId}
                    options={locationOptions}
                    value={locationId}
                  />
                </DialogSection>
                {kind === "transfer" ? (
                  <DialogSection
                    labelFor="movement-to"
                    title={t("movement.to")}
                  >
                    <Combobox
                      id="movement-to"
                      labels={locationPickers}
                      onValueChange={setToLocationId}
                      options={locationOptions.filter(
                        (option) => option.value !== locationId,
                      )}
                      value={toLocationId}
                    />
                  </DialogSection>
                ) : null}
                <DialogSection
                  hint={
                    leaves && held !== null
                      ? t("movement.available", {
                          quantity: formatQuantity(held, locale),
                        })
                      : item
                        ? t("movement.quantityUnit", { unit })
                        : undefined
                  }
                  labelFor="movement-quantity"
                  title={t("movement.quantity")}
                >
                  <Input
                    aria-describedby="movement-quantity-hint"
                    autoComplete="off"
                    className={fieldClassName}
                    id="movement-quantity"
                    inputMode="decimal"
                    onChange={(event) => setQuantity(event.target.value)}
                    value={quantity}
                  />
                </DialogSection>
                {kind === "receipt" ? (
                  <DialogSection
                    hint={
                      item
                        ? t("movement.unitCostHint", {
                            cost: formatMoney(
                              item.defaultUnitCostMinor,
                              item.currency,
                              locale,
                            ),
                          })
                        : undefined
                    }
                    labelFor="movement-cost"
                    title={t("movement.unitCost", { unit })}
                  >
                    <Input
                      autoComplete="off"
                      className={fieldClassName}
                      id="movement-cost"
                      inputMode="decimal"
                      onChange={(event) => setUnitCost(event.target.value)}
                      value={unitCost}
                    />
                  </DialogSection>
                ) : null}
                <DialogSection
                  hint={t("movement.reasonHint")}
                  labelFor="movement-reason"
                  title={t("movement.reason")}
                >
                  <Textarea
                    aria-describedby="movement-reason-hint"
                    className={textareaClassName}
                    id="movement-reason"
                    maxLength={500}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={t(`movement.reasonPlaceholders.${kind}`)}
                    rows={2}
                    value={reason}
                  />
                </DialogSection>
              </>
            )}
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>

          <DialogActions hint={reviewing ? null : hint}>
            {reviewing ? (
              <CancelButton onClick={() => setReviewing(false)} type="button">
                {t("movement.back")}
              </CancelButton>
            ) : (
              <CancelButton onClick={onClose} type="button">
                {t("cancel")}
              </CancelButton>
            )}
            <ArrowButton
              disabled={pending || (!reviewing && problem !== null)}
              type="submit"
            >
              {reviewing ? t(`movement.confirm.${kind}`) : t("movement.review")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
