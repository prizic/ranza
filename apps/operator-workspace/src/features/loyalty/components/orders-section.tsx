"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  dialogFrameClassName,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import type { CommandOutcome } from "../../../server/feature-command";
import { decideOrderAction } from "../../../server/loyalty-actions";
import type { Offer, Order } from "../../../server/loyalty";
import { offerTitle } from "../offer-title";
import { decisionsFor, type OrderDecision } from "../types";
import { OutcomeError } from "./outcome-error";

interface OrdersSectionProps {
  locale: SupportedLocale;
  mayManage: boolean;
  offers: readonly Offer[];
  /** The read stopped at its limit, so these are the newest and not all. */
  ordersCapped: boolean;
  orders: readonly Order[];
  propertyId: string;
}

interface Deciding {
  order: Order;
  decision: OrderDecision;
}

export function OrdersSection({
  locale,
  mayManage,
  offers,
  orders,
  ordersCapped,
  propertyId,
}: OrdersSectionProps) {
  const t = useTranslations("loyalty.orders");
  const [deciding, setDeciding] = useState<Deciding | null>(null);

  const waiting = orders.filter((order) => order.status === "requested").length;
  const titleOf = (order: Order) => {
    const offer = offers.find((candidate) => candidate.id === order.offerId);
    return offer
      ? offerTitle(offer, locale)
      : (order.offerTitleEn ?? order.offerCode);
  };

  return (
    <section
      aria-labelledby="loyalty-orders"
      className="scroll-mt-4 space-y-3"
      id="orders"
    >
      <div>
        <h2 className="text-step-1 font-semibold" id="loyalty-orders">
          {t("heading")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("count", { count: orders.length })}
          {waiting > 0 ? ` · ${t("waiting", { count: waiting })}` : ""}
        </p>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          description={mayManage ? t("emptyDescription") : t("emptyReadOnly")}
          title={t("emptyTitle")}
        />
      ) : (
        <>
          {ordersCapped ? (
            <p className="text-step--1 text-muted-foreground">{t("latest")}</p>
          ) : null}
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.guest")}</TableHead>
                  <TableHead>{t("columns.addOn")}</TableHead>
                  <TableHead className="text-end">
                    {t("columns.quantity")}
                  </TableHead>
                  <TableHead className="text-end">
                    {t("columns.total")}
                  </TableHead>
                  <TableHead>{t("columns.status")}</TableHead>
                  <TableHead>{t("columns.asked")}</TableHead>
                  {mayManage ? (
                    <TableHead>
                      <span className="sr-only">{t("columns.actions")}</span>
                    </TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">
                      {order.guestName ?? t("guestUnknown")}
                    </TableCell>
                    <TableCell>{titleOf(order)}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      {order.quantity}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      <span className="block">
                        {formatMoney(order.totalMinor, order.currency, locale)}
                      </span>
                      <span className="block text-step--1 font-normal text-muted-foreground">
                        {t(`chargeNote.${order.status}`)}
                      </span>
                    </TableCell>
                    <TableCell>{t(`status.${order.status}`)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(new Date(order.createdAt), locale, {
                        hour: "2-digit",
                        minute: "2-digit",
                        hourCycle: "h23",
                      })}
                      <span className="block text-step--1 text-muted-foreground">
                        {order.requestedByResident
                          ? t("askedByGuest")
                          : t("askedByStaff")}
                      </span>
                    </TableCell>
                    {mayManage ? (
                      <TableCell className="text-end whitespace-nowrap">
                        {decisionsFor(order.status).map((decision) => (
                          <Button
                            aria-label={t("decideNamed", {
                              action: t(`actions.${decision}`),
                              guest: order.guestName ?? t("guestUnknown"),
                              addOn: titleOf(order),
                            })}
                            key={decision}
                            onClick={() => setDeciding({ order, decision })}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {t(`actions.${decision}`)}
                          </Button>
                        ))}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {deciding ? (
        <DecideDialog
          addOn={titleOf(deciding.order)}
          decision={deciding.decision}
          locale={locale}
          onClose={() => setDeciding(null)}
          order={deciding.order}
          propertyId={propertyId}
        />
      ) : null}
    </section>
  );
}

function DecideDialog({
  addOn,
  decision,
  locale,
  onClose,
  order,
  propertyId,
}: {
  addOn: string;
  decision: OrderDecision;
  locale: SupportedLocale;
  onClose: () => void;
  order: Order;
  propertyId: string;
}) {
  const t = useTranslations("loyalty.orders");
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();
  const declining = decision === "declined";
  const total = formatMoney(order.totalMinor, order.currency, locale);
  const guest = order.guestName ?? t("guestUnknown");

  function confirm() {
    startWorking(async () => {
      const result = await attempt(
        () => decideOrderAction(locale, propertyId, order.id, decision),
        "loyalty.decide_order_unreachable",
      );
      if (result.status === "done") {
        onClose();
        return;
      }
      setOutcome(result);
    });
  }

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("small")}>
        <DialogMasthead
          eyebrow={t(`confirm.${decision}.title`)}
          heading={addOn}
          facts={guest}
        />
        <DialogBody simple>
          <DialogDescription className="m-0 text-sm">
            {t(`confirm.${decision}.description`, {
              total,
              guest,
              addOn,
              quantity: order.quantity,
            })}
          </DialogDescription>
          <div aria-live="polite">
            <OutcomeError outcome={outcome} />
          </div>
        </DialogBody>
        <DialogActions>
          <CancelButton disabled={pending} onClick={onClose} type="button">
            {t("cancel")}
          </CancelButton>
          <ArrowButton
            disabled={pending}
            onClick={confirm}
            tone={declining ? "danger" : "default"}
            type="button"
          >
            {pending ? t("working") : t(`confirm.${decision}.submit`)}
          </ArrowButton>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
