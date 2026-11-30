"use client";

import { useTranslations } from "next-intl";
import type {
  ItemSummary,
  LocationSummary,
  StockBalances,
} from "@ranza/adapter-inventory";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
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
  Checkbox,
  Label,
} from "@ranza/ui";
import { formatQuantity } from "../../../lib/quantity";
import type { MovementKind } from "./movement-dialog";

const ALL = "all";

/**
 * What is held, where, and what it is worth, with the four ways to change it on
 * the row they apply to. A location at or under its item's reorder level is
 * marked in words and a rule down the row's leading edge, not a coloured chip:
 * the word is what a screen reader and a printout carry.
 */
export function StockTab({
  balances,
  items,
  locations,
  locationId,
  lowOnly,
  locale,
  mayManage,
  onFilter,
  onMove,
  onGoToItems,
}: {
  balances: StockBalances;
  items: readonly ItemSummary[];
  locations: readonly LocationSummary[];
  locationId: string | null;
  lowOnly: boolean;
  locale: SupportedLocale;
  mayManage: boolean;
  onFilter: (changes: {
    location?: string | null;
    low?: string | null;
  }) => void;
  onMove: (kind: MovementKind, itemId?: string, locationId?: string) => void;
  onGoToItems: () => void;
}) {
  const t = useTranslations("inventory");
  const unitWords = useTranslations("inventory.units");
  const filtered = locationId !== null || lowOnly;
  const activeLocations = locations.filter((place) => place.isActive);

  if (items.length === 0 || activeLocations.length === 0) {
    return (
      <EmptyState
        action={
          mayManage ? (
            <Button onClick={onGoToItems}>{t("stock.noItemsAction")}</Button>
          ) : null
        }
        description={t("stock.noItemsDescription")}
        title={t("stock.noItemsTitle")}
      />
    );
  }

  const receive = mayManage ? (
    <Button
      onClick={() => onMove("receipt", undefined, locationId ?? undefined)}
    >
      {t("stock.receiveStock")}
    </Button>
  ) : null;

  return (
    <div className="grid gap-6">
      <dl className="flex flex-wrap gap-x-12 gap-y-4">
        <div>
          <dt className="text-step--1 text-muted-foreground">
            {t("stock.value")}
          </dt>
          <dd className="m-0 grid gap-0.5 text-step-2 font-light tabular-nums">
            {balances.valuation.length === 0
              ? t("stock.noValue")
              : balances.valuation.map((total) => (
                  <span key={total.currency}>
                    {formatMoney(total.valueMinor, total.currency, locale)}
                  </span>
                ))}
          </dd>
        </div>
        <div>
          <dt className="text-step--1 text-muted-foreground">
            {t("stock.low")}
          </dt>
          <dd
            className={
              balances.lowCount > 0
                ? "m-0 text-step-1 font-medium text-warning"
                : "m-0 text-step-1 text-muted-foreground"
            }
          >
            {t("stock.lowSummary", { count: balances.lowCount })}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Select
          onValueChange={(value) =>
            onFilter({ location: value === ALL ? null : value })
          }
          value={locationId ?? ALL}
        >
          <SelectTrigger aria-label={t("stock.location")} className="w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("stock.allLocations")}</SelectItem>
            {activeLocations.map((place) => (
              <SelectItem key={place.id} value={place.id}>
                {place.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <Checkbox
            checked={lowOnly}
            id="stock-low-only"
            onCheckedChange={(checked) =>
              onFilter({ low: checked === true ? "1" : null })
            }
          />
          <Label htmlFor="stock-low-only">{t("stock.lowOnly")}</Label>
        </div>
        {filtered ? (
          <Button
            onClick={() => {
              onFilter({ location: null, low: null });
            }}
            variant="ghost"
          >
            {t("stock.clearFilters")}
          </Button>
        ) : null}
        <div className="ms-auto">{receive}</div>
      </div>

      {balances.rows.length === 0 ? (
        <EmptyState
          action={filtered ? null : receive}
          description={
            filtered
              ? t("stock.noMatchesDescription")
              : t("stock.noStockDescription")
          }
          title={filtered ? t("stock.noMatchesTitle") : t("stock.noStockTitle")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("stock.item")}</TableHead>
              <TableHead>{t("stock.location")}</TableHead>
              <TableHead className="text-end">{t("stock.onHand")}</TableHead>
              <TableHead className="text-end">{t("stock.reorderAt")}</TableHead>
              <TableHead className="text-end">{t("stock.worth")}</TableHead>
              {mayManage ? (
                <TableHead>
                  <span className="sr-only">{t("stock.receive")}</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {balances.rows.map((row) => (
              <TableRow
                className={
                  row.isLow ? "border-s-2 border-s-warning" : undefined
                }
                key={`${row.itemId}:${row.locationId}`}
              >
                <TableCell>
                  <div className="font-medium">{row.itemName}</div>
                  <div className="text-step--1 text-muted-foreground">
                    {row.sku}
                  </div>
                </TableCell>
                <TableCell>{row.locationName}</TableCell>
                <TableCell className="text-end tabular-nums">
                  {formatQuantity(row.onHandMilli, locale)}{" "}
                  <span className="text-muted-foreground">
                    {unitWords(row.uom)}
                  </span>
                  {row.isLow ? (
                    <div
                      className="text-step--1 font-medium text-warning"
                      title={t("stock.lowTitle", {
                        level: formatQuantity(row.reorderLevelMilli, locale),
                      })}
                    >
                      {t("stock.low")}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className="text-end tabular-nums text-muted-foreground">
                  {row.reorderLevelMilli > 0
                    ? formatQuantity(row.reorderLevelMilli, locale)
                    : "—"}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {formatMoney(row.valueMinor, row.currency, locale)}
                </TableCell>
                {mayManage ? (
                  <TableCell>
                    <div
                      aria-label={t("stock.actionsFor", {
                        item: row.itemName,
                        location: row.locationName,
                      })}
                      className="flex justify-end gap-1"
                      role="group"
                    >
                      {(
                        ["receipt", "issue", "transfer", "wastage"] as const
                      ).map((kind) => (
                        <Button
                          key={kind}
                          onClick={() =>
                            onMove(kind, row.itemId, row.locationId)
                          }
                          size="sm"
                          variant="ghost"
                        >
                          {t(`stock.${kind === "receipt" ? "receive" : kind}`)}
                        </Button>
                      ))}
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
