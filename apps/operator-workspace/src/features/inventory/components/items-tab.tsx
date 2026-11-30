"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import type { ItemSummary, LocationSummary } from "@ranza/adapter-inventory";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import {
  updateItem,
  updateLocation,
  type InventoryOutcome,
} from "../../../server/inventory";
import { formatQuantity } from "../../../lib/quantity";
import { OutcomeLine } from "./shared";

/**
 * Retire or restore in place. A retired item or location keeps every movement
 * it ever had and takes no new ones, so this is the safe way to stop using one:
 * there is deliberately no delete.
 */
function ActiveToggle({
  kind,
  id,
  isActive,
  locale,
  name,
}: {
  kind: "item" | "location";
  id: string;
  isActive: boolean;
  locale: SupportedLocale;
  name: string;
}) {
  const t = useTranslations("inventory.items");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    kind === "item" ? updateItem : updateLocation,
    { status: "idle" },
  );
  return (
    <form action={act} className="inline-flex items-center gap-2">
      <input name="locale" type="hidden" value={locale} />
      <input
        name={kind === "item" ? "itemId" : "locationId"}
        type="hidden"
        value={id}
      />
      <input name="isActive" type="hidden" value={String(!isActive)} />
      <Button
        aria-label={`${isActive ? t("retire") : t("restore")}: ${name}`}
        disabled={pending}
        size="sm"
        type="submit"
        variant="ghost"
      >
        {isActive ? t("retire") : t("restore")}
      </Button>
      {outcome.status !== "idle" && outcome.status !== "done" ? (
        <OutcomeLine outcome={outcome} />
      ) : null}
    </form>
  );
}

export function ItemsTab({
  items,
  locations,
  locale,
  mayManage,
  onAddItem,
  onEditItem,
  onAddLocation,
  onEditLocation,
}: {
  items: readonly ItemSummary[];
  locations: readonly LocationSummary[];
  locale: SupportedLocale;
  mayManage: boolean;
  onAddItem: () => void;
  onEditItem: (item: ItemSummary) => void;
  onAddLocation: () => void;
  onEditLocation: (location: LocationSummary) => void;
}) {
  const t = useTranslations("inventory.items");
  const units = useTranslations("inventory.units");
  const types = useTranslations("inventory.locationTypes");
  const status = (isActive: boolean) =>
    isActive ? (
      <span className="text-muted-foreground">{t("inUse")}</span>
    ) : (
      <span className="font-medium text-warning">{t("retired")}</span>
    );

  return (
    <div className="grid gap-12">
      <section aria-labelledby="inventory-items-heading" className="grid gap-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-step-1 font-normal" id="inventory-items-heading">
            {t("heading")}
          </h2>
          {mayManage ? <Button onClick={onAddItem}>{t("add")}</Button> : null}
        </div>
        {items.length === 0 ? (
          <EmptyState
            action={
              mayManage ? <Button onClick={onAddItem}>{t("add")}</Button> : null
            }
            description={t("noItemsDescription")}
            title={t("noItemsTitle")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("sku")}</TableHead>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("category")}</TableHead>
                <TableHead>{t("unit")}</TableHead>
                <TableHead className="text-end">{t("reorder")}</TableHead>
                <TableHead className="text-end">{t("cost")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                {mayManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow
                  className={
                    item.isActive ? undefined : "text-muted-foreground"
                  }
                  key={item.id}
                >
                  <TableCell className="font-mono text-step--1">
                    {item.sku}
                  </TableCell>
                  <TableCell className="font-medium">{item.name}</TableCell>
                  <TableCell>{item.category}</TableCell>
                  <TableCell>{units(item.uom)}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {item.reorderLevelMilli > 0
                      ? formatQuantity(item.reorderLevelMilli, locale)
                      : "—"}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatMoney(
                      item.defaultUnitCostMinor,
                      item.currency,
                      locale,
                    )}
                  </TableCell>
                  <TableCell>{status(item.isActive)}</TableCell>
                  {mayManage ? (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          aria-label={`${t("edit")}: ${item.name}`}
                          onClick={() => onEditItem(item)}
                          size="sm"
                          variant="ghost"
                        >
                          {t("edit")}
                        </Button>
                        <ActiveToggle
                          id={item.id}
                          isActive={item.isActive}
                          kind="item"
                          locale={locale}
                          name={item.name}
                        />
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section
        aria-labelledby="inventory-locations-heading"
        className="grid gap-4"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2
            className="text-step-1 font-normal"
            id="inventory-locations-heading"
          >
            {t("locationsHeading")}
          </h2>
          {mayManage ? (
            <Button onClick={onAddLocation}>{t("addLocation")}</Button>
          ) : null}
        </div>
        {locations.length === 0 ? (
          <EmptyState
            action={
              mayManage ? (
                <Button onClick={onAddLocation}>{t("addLocation")}</Button>
              ) : null
            }
            description={t("noLocationsDescription")}
            title={t("noLocationsTitle")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("code")}</TableHead>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("type")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                {mayManage ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {locations.map((place) => (
                <TableRow
                  className={
                    place.isActive ? undefined : "text-muted-foreground"
                  }
                  key={place.id}
                >
                  <TableCell className="font-mono text-step--1">
                    {place.code}
                  </TableCell>
                  <TableCell className="font-medium">{place.name}</TableCell>
                  <TableCell>{types(place.locationType)}</TableCell>
                  <TableCell>{status(place.isActive)}</TableCell>
                  {mayManage ? (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          aria-label={`${t("edit")}: ${place.name}`}
                          onClick={() => onEditLocation(place)}
                          size="sm"
                          variant="ghost"
                        >
                          {t("edit")}
                        </Button>
                        <ActiveToggle
                          id={place.id}
                          isActive={place.isActive}
                          kind="location"
                          locale={locale}
                          name={place.name}
                        />
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="text-step--1 text-muted-foreground">{t("retiredHint")}</p>
      </section>
    </div>
  );
}
