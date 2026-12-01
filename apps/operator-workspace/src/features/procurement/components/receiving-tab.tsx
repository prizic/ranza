"use client";

import { useTranslations } from "next-intl";
import type {
  GoodsReceipt,
  ProcurementAccess,
  PurchaseOrderSummary,
  SupplierReturn,
} from "@ranza/adapter-procurement";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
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
import { formatQuantity } from "../../../lib/quantity";
import { RECEIVABLE_STATUSES } from "../constants";
import type { OrderDialogRequest } from "./orders-tab";
import { useUnitLabel } from "./shared";

interface HistoryRow {
  id: string;
  kind: "receipt" | "return";
  document: string;
  poNumber: string;
  location: string;
  at: Date;
  by: string;
  note: string | null;
  lines: GoodsReceipt["lines"];
}

function historyOf(
  receipts: readonly GoodsReceipt[],
  returns: readonly SupplierReturn[],
): HistoryRow[] {
  return [
    ...receipts.map((row): HistoryRow => ({
      id: row.id,
      kind: "receipt",
      document: row.receiptNumber,
      poNumber: row.poNumber,
      location: row.locationCode ?? "",
      at: row.receivedAt,
      by: row.receivedByEmail ?? "",
      note: row.deliveryNoteRef,
      lines: row.lines,
    })),
    ...returns.map((row): HistoryRow => ({
      id: row.id,
      kind: "return",
      document: row.returnNumber,
      poNumber: row.poNumber,
      location: row.locationCode ?? "",
      at: row.returnedAt,
      by: row.returnedByEmail ?? "",
      note: row.reason,
      lines: row.lines,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
}

/**
 * What is waiting for goods, and what has come in or gone back. Receiving is
 * the one step that moves stock, so it is offered where the order is: a row
 * here is an order with something still to come, and its button opens the
 * receipt already filled with what the order expects.
 */
export function ReceivingTab({
  orders,
  receipts,
  returns,
  access,
  locale,
  timeZone,
  onOpen,
}: {
  orders: readonly PurchaseOrderSummary[];
  receipts: readonly GoodsReceipt[];
  returns: readonly SupplierReturn[];
  access: ProcurementAccess;
  locale: SupportedLocale;
  timeZone: string;
  onOpen: (request: OrderDialogRequest) => void;
}) {
  const t = useTranslations("procurement");
  const unitLabel = useUnitLabel();
  const waiting = orders.filter((order) =>
    RECEIVABLE_STATUSES.includes(order.status),
  );
  const history = historyOf(receipts, returns);

  return (
    <div className="grid gap-10">
      <section aria-labelledby="receiving-waiting" className="grid gap-4">
        <h2 className="m-0 text-step-1 font-medium" id="receiving-waiting">
          {t("receiving.waitingTitle")}
        </h2>
        {waiting.length === 0 ? (
          <EmptyState
            description={t("receiving.emptyDescription")}
            title={t("receiving.emptyTitle")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("receiving.order")}</TableHead>
                <TableHead>{t("receiving.supplier")}</TableHead>
                <TableHead>{t("receiving.outstanding")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("orders.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {waiting.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="whitespace-nowrap font-medium tabular-nums">
                    {order.poNumber}
                  </TableCell>
                  <TableCell>{order.supplierName ?? ""}</TableCell>
                  <TableCell>
                    <ul className="m-0 grid list-none gap-0.5 p-0 text-sm">
                      {order.lines
                        .filter(
                          (line) =>
                            line.receivedQtyMilli < line.orderedQtyMilli,
                        )
                        .map((line) => (
                          <li className="tabular-nums" key={line.id}>
                            {line.itemName ?? line.description}:{" "}
                            {formatQuantity(
                              line.orderedQtyMilli - line.receivedQtyMilli,
                              locale,
                            )}{" "}
                            {unitLabel(line.uom)}
                          </li>
                        ))}
                    </ul>
                  </TableCell>
                  <TableCell className="text-end">
                    {access.mayReceive ? (
                      <Button
                        aria-label={`${t("receiving.receive")}: ${order.poNumber}`}
                        onClick={() => onOpen({ type: "receive", order })}
                        size="sm"
                      >
                        {t("receiving.receive")}
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section aria-labelledby="receiving-history" className="grid gap-4">
        <h2 className="m-0 text-step-1 font-medium" id="receiving-history">
          {t("receiving.historyTitle")}
        </h2>
        {history.length === 0 ? (
          <p className="text-muted-foreground">{t("receiving.historyEmpty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("receiving.document")}</TableHead>
                <TableHead>{t("receiving.kind")}</TableHead>
                <TableHead>{t("receiving.order")}</TableHead>
                <TableHead>{t("receiving.when")}</TableHead>
                <TableHead>{t("receiving.where")}</TableHead>
                <TableHead>{t("receiving.items")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((row) => (
                <TableRow key={`${row.kind}-${row.id}`}>
                  <TableCell className="whitespace-nowrap font-medium tabular-nums">
                    {row.document}
                  </TableCell>
                  <TableCell>{t(`receiving.kinds.${row.kind}`)}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {row.poNumber}
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {formatDate(row.at, locale, {
                      timeZone,
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {row.by ? (
                      <span className="block text-step--1 text-muted-foreground">
                        {row.by}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{row.location}</TableCell>
                  <TableCell>
                    <ul className="m-0 grid list-none gap-0.5 p-0 text-sm">
                      {row.lines.map((line) => (
                        <li
                          className="tabular-nums"
                          key={line.inventoryMovementId}
                        >
                          {line.itemName ?? line.sku}:{" "}
                          {formatQuantity(line.quantityMilli, locale)}
                        </li>
                      ))}
                    </ul>
                    {row.note ? (
                      <span className="block text-step--1 text-muted-foreground">
                        {row.note}
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
