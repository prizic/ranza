"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type {
  ItemSummary,
  LocationSummary,
  MovementPage,
  MovementSummary,
  MovementType,
} from "@ranza/adapter-inventory";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Combobox,
  EmptyState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { MOVEMENT_TYPES } from "../constants";
import { usePickerLabels } from "../../../lib/picker-labels";
import { formatQuantity } from "../../../lib/quantity";
import { staffName } from "../../../lib/staff-name";

const ALL = "all";

/**
 * The ledger, newest first, filterable by item, location and type, a page at a
 * time. Nothing here edits a row: the one action is Reverse, offered to whoever
 * holds inventory.adjust on a row that can still be reversed.
 */
export function MovementsTab({
  page,
  items,
  locations,
  itemId,
  locationId,
  movementType,
  hasCursor,
  locale,
  timeZone,
  mayAdjust,
  nextHref,
  newestHref,
  onFilter,
  onReverse,
}: {
  page: MovementPage;
  items: readonly ItemSummary[];
  locations: readonly LocationSummary[];
  itemId: string | null;
  locationId: string | null;
  movementType: MovementType | null;
  hasCursor: boolean;
  locale: SupportedLocale;
  timeZone: string;
  mayAdjust: boolean;
  nextHref: string | null;
  newestHref: string;
  onFilter: (name: "item" | "location" | "type", value: string | null) => void;
  onReverse: (movement: MovementSummary) => void;
}) {
  const t = useTranslations("inventory");
  const types = useTranslations("inventory.movementTypes");
  const units = useTranslations("inventory.units");
  const itemPickers = usePickerLabels(t("movements.allItems"));
  const filtered =
    itemId !== null || locationId !== null || movementType !== null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="w-64">
          <Combobox
            aria-label={t("movements.item")}
            labels={itemPickers}
            onValueChange={(value) =>
              onFilter("item", value === "" ? null : value)
            }
            options={items.map((item) => ({
              value: item.id,
              label: `${item.name} · ${item.sku}`,
              keywords: [item.sku],
            }))}
            value={itemId ?? ""}
          />
        </div>
        <Select
          onValueChange={(value) =>
            onFilter("location", value === ALL ? null : value)
          }
          value={locationId ?? ALL}
        >
          <SelectTrigger aria-label={t("movements.location")} className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("movements.allLocations")}</SelectItem>
            {locations.map((place) => (
              <SelectItem key={place.id} value={place.id}>
                {place.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          onValueChange={(value) =>
            onFilter("type", value === ALL ? null : value)
          }
          value={movementType ?? ALL}
        >
          <SelectTrigger aria-label={t("movements.type")} className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("movements.allTypes")}</SelectItem>
            {MOVEMENT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {types(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtered ? (
          <Button
            onClick={() => {
              onFilter("item", null);
              onFilter("location", null);
              onFilter("type", null);
            }}
            variant="ghost"
          >
            {t("stock.clearFilters")}
          </Button>
        ) : null}
      </div>

      {page.rows.length === 0 ? (
        <EmptyState
          description={
            filtered
              ? t("movements.noMatchesDescription")
              : t("movements.emptyDescription")
          }
          title={
            filtered ? t("movements.noMatchesTitle") : t("movements.emptyTitle")
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("movements.when")}</TableHead>
              <TableHead>{t("movements.type")}</TableHead>
              <TableHead>{t("movements.item")}</TableHead>
              <TableHead>{t("movements.location")}</TableHead>
              <TableHead className="text-end">
                {t("movements.change")}
              </TableHead>
              <TableHead className="text-end">{t("movements.cost")}</TableHead>
              <TableHead>{t("movements.reason")}</TableHead>
              <TableHead>{t("movements.by")}</TableHead>
              {mayAdjust ? <TableHead /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.rows.map((row) => {
              const reversible =
                row.movementType !== "reversal" &&
                row.reversedByMovementId === null;
              return (
                <TableRow
                  className={
                    row.reversedByMovementId !== null
                      ? "text-muted-foreground"
                      : undefined
                  }
                  key={row.id}
                >
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {formatDate(row.recordedAt, locale, {
                      timeZone,
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </TableCell>
                  <TableCell>
                    {types(row.movementType)}
                    {row.reversedByMovementId !== null ? (
                      <div className="text-step--1">
                        {t("movements.reversed")}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{row.itemName}</div>
                    <div className="text-step--1 text-muted-foreground">
                      {row.sku}
                    </div>
                  </TableCell>
                  <TableCell>{row.locationCode}</TableCell>
                  <TableCell
                    className={
                      row.deltaMilli < 0
                        ? "text-end tabular-nums"
                        : "text-end tabular-nums font-medium"
                    }
                  >
                    {row.deltaMilli > 0 ? "+" : ""}
                    {formatQuantity(row.deltaMilli, locale)}{" "}
                    <span className="text-muted-foreground">
                      {units(row.uom)}
                    </span>
                  </TableCell>
                  <TableCell className="text-end tabular-nums text-muted-foreground">
                    {formatMoney(row.unitCostMinor, row.currency, locale)}
                  </TableCell>
                  <TableCell className="max-w-64">{row.reason}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {staffName(row.recordedByEmail, "—")}
                  </TableCell>
                  {mayAdjust ? (
                    <TableCell>
                      {reversible ? (
                        <Button
                          aria-label={`${t("movements.reverse")}: ${row.itemName}`}
                          onClick={() => onReverse(row)}
                          size="sm"
                          variant="ghost"
                        >
                          {t("movements.reverse")}
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <nav className="flex items-center justify-between">
        {hasCursor ? (
          <Button asChild variant="ghost">
            <Link href={newestHref}>{t("movements.newer")}</Link>
          </Button>
        ) : (
          <span />
        )}
        {nextHref ? (
          <Button asChild variant="ghost">
            <Link href={nextHref}>{t("movements.older")}</Link>
          </Button>
        ) : null}
      </nav>
    </div>
  );
}
