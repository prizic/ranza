"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type {
  ItemSummary,
  ItemUom,
  LocationSummary,
  LocationType,
} from "@ranza/adapter-inventory";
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
  DialogSection,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import {
  createItem,
  createLocation,
  updateItem,
  updateLocation,
  type InventoryOutcome,
} from "../../../server/inventory";
import { toTypedAmount } from "../../../lib/amount";
import { toTypedQuantity } from "../../../lib/quantity";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { ITEM_UOMS, LOCATION_TYPES } from "../constants";
import { OutcomeLine } from "./shared";

interface Limits {
  sku: number;
  name: number;
  category: number;
  code: number;
}

/**
 * Setting up what is stocked. Both forms are one step: unlike a movement, an
 * item or a location can be edited and retired afterwards, and every change is
 * in the audit log.
 */
export function ItemDialog({
  item,
  defaultCurrency,
  limits,
  locale,
  organizationId,
  onClose,
  onDone,
}: {
  /** The item being edited, or null to add one. */
  item: ItemSummary | null;
  defaultCurrency: string;
  limits: Limits;
  locale: SupportedLocale;
  organizationId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("inventory");
  const unitNames = useTranslations("inventory.unitNames");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    item ? updateItem : createItem,
    { status: "idle" },
  );
  const [sku, setSku] = useState("");
  const [name, setName] = useState(item?.name ?? "");
  const [category, setCategory] = useState(item?.category ?? "");
  const [uom, setUom] = useState<ItemUom>(item?.uom ?? "piece");
  const [currency, setCurrency] = useState(item?.currency ?? defaultCurrency);
  const [reorder, setReorder] = useState(
    item && item.reorderLevelMilli > 0
      ? toTypedQuantity(item.reorderLevelMilli)
      : "",
  );
  const [cost, setCost] = useState(
    item && item.defaultUnitCostMinor > 0
      ? toTypedAmount(item.defaultUnitCostMinor, item.currency)
      : "",
  );

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const ready =
    name.trim() !== "" &&
    category.trim() !== "" &&
    (item !== null || (sku.trim() !== "" && /^[A-Za-z]{3}$/.test(currency)));

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={item ? t("items.editItem") : t("items.newItem")}
            heading={item ? item.name : t("items.newItemHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="organizationId" type="hidden" value={organizationId} />
          <input name="itemId" type="hidden" value={item?.id ?? ""} />
          <input name="uom" type="hidden" value={uom} />
          <input name="currency" type="hidden" value={currency.toUpperCase()} />
          <input
            name="reorderLevel"
            type="hidden"
            value={reorder.trim() === "" ? "0" : reorder}
          />
          <input
            name="unitCost"
            type="hidden"
            value={cost.trim() === "" ? "0" : cost}
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("items.newItemHeading")}
            </DialogDescription>
            {item ? null : (
              <DialogSection
                hint={t("items.skuHint")}
                labelFor="item-sku"
                title={t("items.sku")}
              >
                <Input
                  aria-describedby="item-sku-hint"
                  autoComplete="off"
                  className={fieldClassName}
                  id="item-sku"
                  maxLength={limits.sku}
                  name="sku"
                  onChange={(event) => setSku(event.target.value)}
                  value={sku}
                />
              </DialogSection>
            )}
            <DialogSection labelFor="item-name" title={t("items.name")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="item-name"
                maxLength={limits.name}
                name="name"
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </DialogSection>
            <DialogSection labelFor="item-category" title={t("items.category")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="item-category"
                maxLength={limits.category}
                name="category"
                onChange={(event) => setCategory(event.target.value)}
                value={category}
              />
            </DialogSection>
            {item ? null : (
              <>
                <DialogSection
                  hint={t("items.unitHint")}
                  labelFor="item-unit"
                  title={t("items.unit")}
                >
                  <Select
                    onValueChange={(value) => setUom(value as ItemUom)}
                    value={uom}
                  >
                    <SelectTrigger
                      aria-describedby="item-unit-hint"
                      className={fieldClassName}
                      id="item-unit"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ITEM_UOMS.map((value) => (
                        <SelectItem key={value} value={value}>
                          {unitNames(value)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </DialogSection>
                <DialogSection
                  hint={t("items.currencyHint")}
                  labelFor="item-currency"
                  title={t("items.currency")}
                >
                  <Input
                    aria-describedby="item-currency-hint"
                    autoCapitalize="characters"
                    className={fieldClassName}
                    id="item-currency"
                    maxLength={3}
                    onChange={(event) => setCurrency(event.target.value)}
                    value={currency}
                  />
                </DialogSection>
              </>
            )}
            <DialogSection
              hint={t("items.reorderHint")}
              labelFor="item-reorder"
              title={t("items.reorder")}
            >
              <Input
                aria-describedby="item-reorder-hint"
                autoComplete="off"
                className={fieldClassName}
                id="item-reorder"
                inputMode="decimal"
                onChange={(event) => setReorder(event.target.value)}
                value={reorder}
              />
            </DialogSection>
            <DialogSection
              hint={t("items.costHint")}
              labelFor="item-cost"
              title={t("items.cost")}
            >
              <Input
                aria-describedby="item-cost-hint"
                autoComplete="off"
                className={fieldClassName}
                id="item-cost"
                inputMode="decimal"
                onChange={(event) => setCost(event.target.value)}
                value={cost}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending
                ? t("items.pendingSave")
                : item
                  ? t("items.save")
                  : t("items.create")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LocationDialog({
  location,
  limits,
  locale,
  organizationId,
  propertyId,
  onClose,
  onDone,
}: {
  location: LocationSummary | null;
  limits: Limits;
  locale: SupportedLocale;
  organizationId: string;
  propertyId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("inventory");
  const typeNames = useTranslations("inventory.locationTypes");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    location ? updateLocation : createLocation,
    { status: "idle" },
  );
  const [code, setCode] = useState("");
  const [name, setName] = useState(location?.name ?? "");
  const [kind, setKind] = useState<LocationType>(
    location?.locationType ?? "main_store",
  );

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const ready = name.trim() !== "" && (location !== null || code.trim() !== "");

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={
              location ? t("items.editLocation") : t("items.newLocation")
            }
            heading={location ? location.name : t("items.newLocationHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="organizationId" type="hidden" value={organizationId} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <input name="locationId" type="hidden" value={location?.id ?? ""} />
          <input name="locationType" type="hidden" value={kind} />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("items.newLocationHeading")}
            </DialogDescription>
            {location ? null : (
              <DialogSection
                hint={t("items.codeHint")}
                labelFor="location-code"
                title={t("items.code")}
              >
                <Input
                  aria-describedby="location-code-hint"
                  autoCapitalize="characters"
                  autoComplete="off"
                  className={fieldClassName}
                  id="location-code"
                  maxLength={limits.code}
                  name="code"
                  onChange={(event) => setCode(event.target.value)}
                  value={code}
                />
              </DialogSection>
            )}
            <DialogSection labelFor="location-name" title={t("items.name")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="location-name"
                maxLength={limits.name}
                name="name"
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </DialogSection>
            {location ? null : (
              <DialogSection labelFor="location-type" title={t("items.type")}>
                <Select
                  onValueChange={(value) => setKind(value as LocationType)}
                  value={kind}
                >
                  <SelectTrigger className={fieldClassName} id="location-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LOCATION_TYPES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {typeNames(value)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </DialogSection>
            )}
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending
                ? t("items.pendingSave")
                : location
                  ? t("items.save")
                  : t("items.create")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
