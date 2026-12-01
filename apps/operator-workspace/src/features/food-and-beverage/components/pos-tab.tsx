"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  FormError,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type StatusTone,
} from "@ranza/ui";
import {
  Ban,
  CheckCircle2,
  ChefHat,
  CircleDot,
  Clock,
  Flame,
  Plus,
  Receipt,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import type {
  KotStatus,
  MenuItemRow,
  OrderLineRow,
  OrderRow,
  OrderStatus,
} from "@ranza/food-and-beverage";
import {
  addLineAction,
  fireOrderAction,
} from "../../../server/food-and-beverage";
import type { FnbViewData } from "../../../server/food-and-beverage-data";
import { useAddress, useFnbCommand } from "../use-fnb-command";
import {
  AddLineDialog,
  DiscountDialog,
  OpenOrderDialog,
  SettleDialog,
  VoidDialog,
} from "./pos-dialogs";

const ORDER_TONE: Record<OrderStatus, StatusTone> = {
  open: "neutral",
  sent_to_kitchen: "info",
  preparing: "info",
  ready: "warning",
  served: "success",
  settled: "success",
  voided: "danger",
};
const ORDER_ICON = {
  open: CircleDot,
  sent_to_kitchen: Flame,
  preparing: ChefHat,
  ready: Clock,
  served: CheckCircle2,
  settled: Receipt,
  voided: Ban,
} as const;
const KOT_ICON = {
  pending: CircleDot,
  fired: Flame,
  preparing: ChefHat,
  ready: Clock,
  served: CheckCircle2,
  voided: Ban,
} as const;
const KOT_TONE: Record<KotStatus, StatusTone> = {
  pending: "neutral",
  fired: "info",
  preparing: "info",
  ready: "warning",
  served: "success",
  voided: "danger",
};

type Dialog =
  | { type: "open" }
  | { type: "add"; item: MenuItemRow }
  | { type: "discount" }
  | { type: "void-order" }
  | { type: "void-line"; line: OrderLineRow }
  | { type: "settle" };

const isFinal = (status: OrderStatus): boolean =>
  status === "settled" || status === "voided";

export function PosTab({
  data,
  locale,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
}) {
  const t = useTranslations("foodAndBeverage.pos");
  const go = useAddress();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const live = data.orders.filter((order) => !isFinal(order.status));
  const recent = data.orders.filter((order) => isFinal(order.status));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>{t("ordersTitle")}</CardTitle>
          {data.can.takeOrders ? (
            <Button
              data-testid="fnb-new-order"
              disabled={data.outlets.every((outlet) => !outlet.isActive)}
              onClick={() => setDialog({ type: "open" })}
              type="button"
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("newOrder")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {data.orders.length === 0 ? (
            <p className="text-muted-foreground">
              {data.outlets.length === 0 ? t("noOutlets") : t("noOrders")}
            </p>
          ) : (
            <>
              <OrderList
                activeId={data.order?.id ?? null}
                locale={locale}
                onChoose={(id) => go({ order: id })}
                orders={live}
              />
              {recent.length > 0 ? (
                <details>
                  <summary className="cursor-pointer text-step--1 text-muted-foreground">
                    {t("recent", { count: recent.length })}
                  </summary>
                  <div className="mt-2">
                    <OrderList
                      activeId={data.order?.id ?? null}
                      locale={locale}
                      onChoose={(id) => go({ order: id })}
                      orders={recent}
                    />
                  </div>
                </details>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {data.order ? (
        <OrderPanel
          data={data}
          locale={locale}
          onDialog={setDialog}
          order={data.order}
        />
      ) : (
        <EmptyState description={t("pickLead")} title={t("pickTitle")} />
      )}

      {dialog?.type === "open" ? (
        <OpenOrderDialog
          data={data}
          locale={locale}
          onClose={() => setDialog(null)}
          onOpened={(id) => {
            setDialog(null);
            go({ order: id });
          }}
        />
      ) : null}
      {dialog?.type === "add" && data.order ? (
        <AddLineDialog
          currency={data.currency}
          item={dialog.item}
          locale={locale}
          onClose={() => setDialog(null)}
          orderId={data.order.id}
          propertyId={data.propertyId}
        />
      ) : null}
      {dialog?.type === "discount" && data.order ? (
        <DiscountDialog
          currency={data.currency}
          locale={locale}
          onClose={() => setDialog(null)}
          order={data.order}
          propertyId={data.propertyId}
        />
      ) : null}
      {dialog?.type === "void-order" && data.order ? (
        <VoidDialog
          kind="order"
          locale={locale}
          onClose={() => setDialog(null)}
          propertyId={data.propertyId}
          targetId={data.order.id}
        />
      ) : null}
      {dialog?.type === "void-line" ? (
        <VoidDialog
          kind="line"
          locale={locale}
          onClose={() => setDialog(null)}
          propertyId={data.propertyId}
          targetId={dialog.line.id}
        />
      ) : null}
      {dialog?.type === "settle" && data.order ? (
        <SettleDialog
          data={data}
          locale={locale}
          onClose={() => setDialog(null)}
          order={data.order}
        />
      ) : null}
    </div>
  );
}

function OrderList({
  activeId,
  locale,
  onChoose,
  orders,
}: {
  activeId: string | null;
  locale: SupportedLocale;
  onChoose: (id: string) => void;
  orders: readonly OrderRow[];
}) {
  const t = useTranslations("foodAndBeverage");
  return (
    <ul className="grid gap-2">
      {orders.map((order) => {
        const Icon = ORDER_ICON[order.status];
        return (
          <li key={order.id}>
            <button
              aria-current={order.id === activeId ? "true" : undefined}
              className="grid w-full gap-1 rounded-md border border-border p-3 text-start hover:bg-muted/60 aria-[current=true]:border-primary aria-[current=true]:bg-muted/60"
              data-testid="fnb-order-row"
              onClick={() => onChoose(order.id)}
              type="button"
            >
              <span className="flex items-center justify-between gap-3">
                <span className="font-medium">{order.number}</span>
                <StatusBadge
                  icon={Icon}
                  label={t(`orderStatus.${order.status}`)}
                  tone={ORDER_TONE[order.status]}
                />
              </span>
              <span className="flex items-center justify-between gap-3 text-step--1 text-muted-foreground">
                <span>
                  {order.outletName}
                  {order.roomName
                    ? ` · ${order.roomName}`
                    : order.tableLabel
                      ? ` · ${order.tableLabel}`
                      : ""}
                </span>
                <span>
                  {formatMoney(order.totalMinor, order.currency, locale)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function OrderPanel({
  data,
  locale,
  onDialog,
  order,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
  onDialog: (dialog: Dialog) => void;
  order: NonNullable<FnbViewData["order"]>;
}) {
  const t = useTranslations("foodAndBeverage");
  const p = useTranslations("foodAndBeverage.pos");
  const command = useFnbCommand();
  const final = isFinal(order.status);
  const live = order.lines.filter((line) => line.status !== "voided");
  const pending = live.filter((line) => line.status === "pending");
  const money = (minor: number) => formatMoney(minor, order.currency, locale);

  const items = data.menu.filter(
    (item) =>
      item.outletId === order.outletId &&
      item.isAvailable &&
      (order.context === "meal_plan"
        ? item.category === "meal_plan"
        : item.category !== "meal_plan"),
  );

  function pick(item: MenuItemRow): void {
    if (item.modifiers.some((modifier) => modifier.isActive)) {
      onDialog({ type: "add", item });
      return;
    }
    command.run(() =>
      addLineAction(locale, data.propertyId, {
        orderId: order.id,
        menuItemId: item.id,
        portions: 1,
        modifierIds: [],
        notes: "",
      }),
    );
  }

  const Icon = ORDER_ICON[order.status];

  return (
    <Card data-testid="fnb-order-panel">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-3">
          <span data-testid="fnb-order-number">{order.number}</span>
          <StatusBadge
            icon={Icon}
            label={t(`orderStatus.${order.status}`)}
            tone={ORDER_TONE[order.status]}
          />
        </CardTitle>
        <CardDescription>
          {order.outletName} · {t(`contexts.${order.context}`)}
          {order.roomName ? ` · ${order.roomName}` : ""}
          {order.tableLabel ? ` · ${order.tableLabel}` : ""}
          {order.meal ? ` · ${t(`meals.${order.meal}`)}` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {order.status === "voided" && order.voidReason ? (
          <p className="text-step--1 text-muted-foreground">
            {p("voidedBecause", { reason: order.voidReason })}
          </p>
        ) : null}

        {order.lines.length === 0 ? (
          <p className="text-muted-foreground">{p("noLines")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{p("columns.item")}</TableHead>
                <TableHead className="text-end">{p("columns.qty")}</TableHead>
                <TableHead className="text-end">{p("columns.total")}</TableHead>
                <TableHead>{p("columns.status")}</TableHead>
                <TableHead className="text-end">
                  <span className="sr-only">{p("columns.action")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.lines.map((line) => {
                const LineIcon = KOT_ICON[line.status];
                return (
                  <TableRow
                    data-testid="fnb-line-row"
                    key={line.id}
                    className={
                      line.status === "voided" ? "opacity-60" : undefined
                    }
                  >
                    <TableCell>
                      <span
                        className={
                          line.status === "voided"
                            ? "font-medium line-through"
                            : "font-medium"
                        }
                      >
                        {line.itemName}
                      </span>
                      {line.modifierNames.length > 0 ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {line.modifierNames.join(", ")}
                        </span>
                      ) : null}
                      {line.notes ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {line.notes}
                        </span>
                      ) : null}
                      {line.voidReason ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {line.voidReason}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end">{line.quantity}</TableCell>
                    <TableCell className="text-end">
                      {money(line.lineTotalMinor - line.discountMinor)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        icon={LineIcon}
                        label={t(`kot.${line.status}`)}
                        tone={KOT_TONE[line.status]}
                      />
                    </TableCell>
                    <TableCell className="text-end">
                      {!final &&
                      line.status !== "voided" &&
                      data.can.voidOrDiscount ? (
                        <Button
                          aria-label={p("voidLineFor", { item: line.itemName })}
                          onClick={() => onDialog({ type: "void-line", line })}
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        <dl className="ms-auto grid max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1">
          <dt className="text-muted-foreground">{p("subtotal")}</dt>
          <dd className="text-end">{money(order.subtotalMinor)}</dd>
          {order.discountMinor > 0 ? (
            <>
              <dt className="text-muted-foreground">{p("discount")}</dt>
              <dd className="text-end" data-testid="fnb-order-discount">
                −{money(order.discountMinor)}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">{p("tax")}</dt>
          <dd className="text-end">{money(order.taxMinor)}</dd>
          <dt className="text-step-1">{p("total")}</dt>
          <dd className="text-end text-step-1" data-testid="fnb-order-total">
            {money(order.totalMinor)}
          </dd>
        </dl>
        {order.discountReason && order.discountMinor > 0 ? (
          <p className="text-step--1 text-muted-foreground">
            {p("discountBecause", { reason: order.discountReason })}
          </p>
        ) : null}

        {command.failure ? <FormError>{command.failure}</FormError> : null}

        {final ? (
          <p className="text-step--1 text-muted-foreground">
            {order.status === "settled"
              ? p("settledWith", {
                  method: t(`methods.${order.settlementMethod ?? "cash"}`),
                })
              : p("finalLead")}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.can.takeOrders ? (
              <Button
                data-testid="fnb-fire"
                disabled={pending.length === 0 || command.isPending}
                onClick={() =>
                  command.run(() =>
                    fireOrderAction(locale, data.propertyId, order.id),
                  )
                }
                type="button"
              >
                <Flame aria-hidden="true" className="size-4" />
                {p("fire", { count: pending.length })}
              </Button>
            ) : null}
            {data.can.takeOrders ? (
              <Button
                data-testid="fnb-settle"
                disabled={live.length === 0 || pending.length > 0}
                onClick={() => onDialog({ type: "settle" })}
                type="button"
                variant="outline"
              >
                <Receipt aria-hidden="true" className="size-4" />
                {p("settle")}
              </Button>
            ) : null}
            {data.can.voidOrDiscount ? (
              <Button
                data-testid="fnb-discount"
                disabled={live.length === 0}
                onClick={() => onDialog({ type: "discount" })}
                type="button"
                variant="outline"
              >
                {p("discountAction")}
              </Button>
            ) : null}
            {data.can.voidOrDiscount ? (
              <Button
                data-testid="fnb-void-order"
                onClick={() => onDialog({ type: "void-order" })}
                type="button"
                variant="ghost"
              >
                {p("voidOrder")}
              </Button>
            ) : null}
          </div>
        )}
        {!final &&
        data.can.takeOrders &&
        live.length > 0 &&
        pending.length > 0 ? (
          <p className="text-step--1 text-muted-foreground">
            {p("settleNeedsFire")}
          </p>
        ) : null}

        {!final && data.can.takeOrders ? (
          <section aria-labelledby="fnb-menu-heading" className="space-y-3">
            <h3 className="text-step-0 font-medium" id="fnb-menu-heading">
              <UtensilsCrossed
                aria-hidden="true"
                className="me-2 inline size-4"
              />
              {p("menuTitle")}
            </h3>
            {items.length === 0 ? (
              <p className="text-muted-foreground">{p("noMenu")}</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2">
                {items.map((item) => (
                  <Button
                    className="h-auto flex-col items-start gap-0.5 whitespace-normal py-2 text-start"
                    data-testid="fnb-menu-item"
                    disabled={command.isPending}
                    key={item.id}
                    onClick={() => pick(item)}
                    type="button"
                    variant="outline"
                  >
                    <span className="font-medium">{item.name}</span>
                    <span className="text-step--1 text-muted-foreground">
                      {formatMoney(item.unitPriceMinor, order.currency, locale)}
                    </span>
                  </Button>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}
