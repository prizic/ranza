"use client";

import { useTranslations } from "next-intl";
import type { PurchaseOrderSummary } from "@ranza/adapter-procurement";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFacts,
  DialogMasthead,
  DialogSection,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  dialogFrameClassName,
} from "@ranza/ui";
import { formatQuantity } from "../../../lib/quantity";
import { useUnitLabel } from "./shared";

/**
 * One order, read in full: its lines against what has arrived and gone back.
 * Nothing here changes anything; the row's own buttons do that.
 */
export function OrderDetailDialog({
  order,
  locale,
  onClose,
}: {
  order: PurchaseOrderSummary;
  locale: SupportedLocale;
  onClose: () => void;
}) {
  const t = useTranslations("procurement");
  const words = useTranslations("procurement.status.order");
  const unitLabel = useUnitLabel();

  const facts: [string, string][] = [
    [t("orders.detailFacts.supplier"), order.supplierName ?? ""],
    [t("orders.detailFacts.status"), words(order.status)],
    [
      t("orders.detailFacts.total"),
      formatMoney(order.totalMinor, order.currency, locale),
    ],
  ];
  if (order.expectedOn) {
    facts.push([
      t("orders.detailFacts.expected"),
      formatDate(new Date(`${order.expectedOn}T00:00:00Z`), locale, {
        timeZone: "UTC",
      }),
    ]);
  }
  if (order.notes) facts.push([t("orders.detailFacts.notes"), order.notes]);
  if (order.cancelReason) {
    facts.push([t("orders.detailFacts.cancelReason"), order.cancelReason]);
  }

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("large")}>
        <div className="grid">
          <DialogMasthead
            eyebrow={t("orders.detailTitle")}
            heading={t("orders.detailHeading", { number: order.poNumber })}
            large
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("orders.detailHeading", { number: order.poNumber })}
            </DialogDescription>
            <DialogSection title={t("orders.detailTitle")}>
              <DialogFacts rows={facts} />
            </DialogSection>
            <DialogSection title={t("orders.lines.item")}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("orders.lines.item")}</TableHead>
                    <TableHead className="text-end">
                      {t("orders.lines.ordered")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("orders.lines.received")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("orders.lines.returned")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("orders.lines.price")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {order.lines.map((line) => {
                    const unit = unitLabel(line.uom);
                    return (
                      <TableRow key={line.id}>
                        <TableCell>
                          {line.itemName ?? line.description}
                          {line.sku ? (
                            <span className="block text-step--1 text-muted-foreground">
                              {line.sku}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end tabular-nums">
                          {formatQuantity(line.orderedQtyMilli, locale)} {unit}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end tabular-nums">
                          {formatQuantity(line.receivedQtyMilli, locale)} {unit}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end tabular-nums">
                          {formatQuantity(line.returnedQtyMilli, locale)} {unit}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-end tabular-nums">
                          {formatMoney(
                            line.unitPriceMinor,
                            order.currency,
                            locale,
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </DialogSection>
          </DialogBody>
          <DialogActions hint={null}>
            <CancelButton onClick={onClose} type="button">
              {t("close")}
            </CancelButton>
          </DialogActions>
        </div>
      </DialogContent>
    </Dialog>
  );
}
