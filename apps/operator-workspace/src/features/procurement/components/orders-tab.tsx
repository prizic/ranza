"use client";

import { useTranslations } from "next-intl";
import type {
  ProcurementAccess,
  PurchaseOrderStatus,
  PurchaseOrderSummary,
} from "@ranza/adapter-procurement";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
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
} from "@ranza/ui";
import { orderAction } from "../../../server/procurement";
import { PURCHASE_ORDER_STATUSES } from "../constants";
import { InlineAction } from "./shared";

const ALL = "all";

export type OrderDialogRequest =
  | { type: "new-order" }
  | { type: "order-detail"; order: PurchaseOrderSummary }
  | { type: "order-cancel"; order: PurchaseOrderSummary }
  | { type: "order-close"; order: PurchaseOrderSummary }
  | { type: "receive"; order: PurchaseOrderSummary }
  | { type: "return"; order: PurchaseOrderSummary };

/** How many of an order's lines have everything they asked for. */
function completeLines(order: PurchaseOrderSummary): number {
  return order.lines.filter(
    (line) => line.receivedQtyMilli >= line.orderedQtyMilli,
  ).length;
}

/**
 * The orders raised for this Property and where each stands, with the next step
 * on the row it belongs to: submit a draft, approve one that waits, receive
 * what has been approved. An order is not edited once raised, so cancelling and
 * raising another is the way to change one.
 */
export function OrdersTab({
  orders,
  access,
  locale,
  status,
  hasSuppliers,
  hasItems,
  onFilter,
  onOpen,
  onNotice,
}: {
  orders: readonly PurchaseOrderSummary[];
  access: ProcurementAccess;
  locale: SupportedLocale;
  status: PurchaseOrderStatus | null;
  hasSuppliers: boolean;
  hasItems: boolean;
  onFilter: (status: PurchaseOrderStatus | null) => void;
  onOpen: (request: OrderDialogRequest) => void;
  onNotice: (message: string) => void;
}) {
  const t = useTranslations("procurement");
  const words = useTranslations("procurement.status.order");

  const blocker = !hasSuppliers
    ? t("orders.needsSuppliers")
    : !hasItems
      ? t("orders.needsItems")
      : null;
  const newOrder =
    access.mayManage && blocker === null ? (
      <Button onClick={() => onOpen({ type: "new-order" })}>
        {t("orders.newOrder")}
      </Button>
    ) : null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Select
          onValueChange={(value) =>
            onFilter(
              value === ALL
                ? null
                : (PURCHASE_ORDER_STATUSES.find((s) => s === value) ?? null),
            )
          }
          value={status ?? ALL}
        >
          <SelectTrigger aria-label={t("orders.filterLabel")} className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("orders.allStatuses")}</SelectItem>
            {PURCHASE_ORDER_STATUSES.map((candidate) => (
              <SelectItem key={candidate} value={candidate}>
                {words(candidate)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ms-auto">{newOrder}</div>
      </div>
      {access.mayManage && blocker !== null ? (
        <p className="text-step--1 text-muted-foreground">{blocker}</p>
      ) : null}

      {orders.length === 0 ? (
        <EmptyState
          action={status === null ? newOrder : null}
          description={
            status === null
              ? t("orders.emptyDescription")
              : t("orders.emptyFiltered")
          }
          title={t("orders.emptyTitle")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("orders.number")}</TableHead>
              <TableHead>{t("orders.supplier")}</TableHead>
              <TableHead>{t("orders.status")}</TableHead>
              <TableHead className="text-end">{t("orders.total")}</TableHead>
              <TableHead>{t("orders.expected")}</TableHead>
              <TableHead>{t("orders.progress")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("orders.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <OrderRow
                access={access}
                key={order.id}
                locale={locale}
                onNotice={onNotice}
                onOpen={onOpen}
                order={order}
              />
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function OrderRow({
  order,
  access,
  locale,
  onOpen,
  onNotice,
}: {
  order: PurchaseOrderSummary;
  access: ProcurementAccess;
  locale: SupportedLocale;
  onOpen: (request: OrderDialogRequest) => void;
  onNotice: (message: string) => void;
}) {
  const t = useTranslations("procurement");
  const words = useTranslations("procurement.status.order");
  const state = order.status;
  const label = (name: string) => `${name}: ${order.poNumber}`;
  const fields = { orderId: order.id };

  const canSubmit = access.mayManage && state === "draft";
  const canApprove = access.mayApprove && state === "pending_approval";
  const canCancel =
    access.mayManage &&
    (state === "draft" || state === "pending_approval" || state === "approved");
  const canReceive =
    access.mayReceive &&
    (state === "approved" || state === "partially_received");
  const canReturn =
    access.mayReceive &&
    (state === "partially_received" || state === "received") &&
    order.lines.some((line) => line.receivedQtyMilli > line.returnedQtyMilli);
  const canClose = access.mayManage && state === "partially_received";

  return (
    <TableRow
      className={
        state === "cancelled" || state === "closed"
          ? "text-muted-foreground"
          : undefined
      }
    >
      <TableCell className="whitespace-nowrap font-medium tabular-nums">
        <Button
          onClick={() => onOpen({ type: "order-detail", order })}
          size="sm"
          variant="link"
        >
          {order.poNumber}
        </Button>
      </TableCell>
      <TableCell>{order.supplierName ?? order.supplierCode ?? ""}</TableCell>
      <TableCell>
        {words(state)}
        {state === "approved" && order.autoApproved ? (
          <span className="block text-step--1 text-muted-foreground">
            {t("orders.autoApproved")}
          </span>
        ) : null}
      </TableCell>
      <TableCell className="whitespace-nowrap text-end tabular-nums">
        {formatMoney(order.totalMinor, order.currency, locale)}
      </TableCell>
      <TableCell className="whitespace-nowrap tabular-nums">
        {order.expectedOn
          ? formatDate(new Date(`${order.expectedOn}T00:00:00Z`), locale, {
              timeZone: "UTC",
            })
          : "—"}
      </TableCell>
      <TableCell className="whitespace-nowrap tabular-nums">
        {state === "draft" ||
        state === "pending_approval" ||
        state === "cancelled"
          ? "—"
          : t("orders.progressOf", {
              received: completeLines(order),
              lines: order.lines.length,
            })}
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap items-start justify-end gap-2">
          {canSubmit ? (
            <InlineAction
              action={orderAction}
              ariaLabel={label(t("orders.submit"))}
              fields={{ ...fields, kind: "submit" }}
              label={t("orders.submit")}
              locale={locale}
              onDone={(outcome) =>
                onNotice(
                  outcome.orderStatus === "approved"
                    ? t("orders.submittedApproved")
                    : t("orders.submitted"),
                )
              }
              variant="default"
            />
          ) : null}
          {canApprove ? (
            <InlineAction
              action={orderAction}
              ariaLabel={label(t("orders.approve"))}
              fields={{ ...fields, kind: "approve" }}
              label={t("orders.approve")}
              locale={locale}
              onDone={() => onNotice(t("done"))}
              variant="default"
            />
          ) : null}
          {canReceive ? (
            <Button
              aria-label={label(t("orders.receive"))}
              onClick={() => onOpen({ type: "receive", order })}
              size="sm"
              variant="default"
            >
              {t("orders.receive")}
            </Button>
          ) : null}
          {canReturn ? (
            <Button
              aria-label={label(t("orders.returnGoods"))}
              onClick={() => onOpen({ type: "return", order })}
              size="sm"
              variant="outline"
            >
              {t("orders.returnGoods")}
            </Button>
          ) : null}
          {canClose ? (
            <Button
              aria-label={label(t("orders.closeOrder"))}
              onClick={() => onOpen({ type: "order-close", order })}
              size="sm"
              variant="outline"
            >
              {t("orders.closeOrder")}
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              aria-label={label(t("orders.cancelOrder"))}
              onClick={() => onOpen({ type: "order-cancel", order })}
              size="sm"
              variant="ghost"
            >
              {t("orders.cancelOrder")}
            </Button>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}
