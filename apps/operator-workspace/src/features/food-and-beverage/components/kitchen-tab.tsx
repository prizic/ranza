"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatTime, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FormError,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ranza/ui";
import type { KitchenTicket, KotAdvance } from "@ranza/food-and-beverage";
import { KITCHEN_STATIONS } from "../vocabulary";
import { advanceTicketAction } from "../../../server/food-and-beverage";
import type { FnbViewData } from "../../../server/food-and-beverage-data";
import { useFnbCommand } from "../use-fnb-command";

const COLUMNS = ["fired", "preparing", "ready"] as const;
const NEXT: Record<KitchenTicket["status"], KotAdvance> = {
  fired: "preparing",
  preparing: "ready",
  ready: "served",
};

/** How often the board asks the server again: a ticket another person moved shows up without a reload. */
const REFRESH_MS = 15_000;

/**
 * The kitchen board: every line that has been sent and not yet served, in the
 * order it was sent, in the column of where it stands. One press moves a ticket
 * one step forward; there is no way back, which is the database's rule too.
 */
export function KitchenTab({
  data,
  locale,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
}) {
  const t = useTranslations("foodAndBeverage");
  const k = useTranslations("foodAndBeverage.kitchen");
  const router = useRouter();
  const command = useFnbCommand();
  const [station, setStation] = useState<string>("all");

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [router]);

  const tickets = data.tickets.filter(
    (ticket) => station === "all" || ticket.station === station,
  );
  const mayAdvance = (ticket: KitchenTicket): boolean =>
    ticket.status === "ready"
      ? data.can.kitchen || data.can.takeOrders
      : data.can.kitchen;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-step--1 text-muted-foreground">{k("autoRefresh")}</p>
        <Select onValueChange={setStation} value={station}>
          <SelectTrigger aria-label={k("station")} className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{k("allStations")}</SelectItem>
            {KITCHEN_STATIONS.filter((one) => one !== "none").map((one) => (
              <SelectItem key={one} value={one}>
                {t(`stations.${one}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {command.failure ? <FormError>{command.failure}</FormError> : null}
      {tickets.length === 0 ? (
        <EmptyState description={k("emptyLead")} title={k("empty")} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {COLUMNS.map((column) => {
            const inColumn = tickets.filter(
              (ticket) => ticket.status === column,
            );
            return (
              <Card data-testid={`fnb-column-${column}`} key={column}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <span>{k(`columns.${column}`)}</span>
                    <span className="text-muted-foreground">
                      {inColumn.length}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3">
                  {inColumn.map((ticket) => (
                    <div
                      className="grid gap-2 rounded-md border border-border p-3"
                      data-testid="fnb-ticket"
                      key={ticket.lineId}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-medium">
                          {ticket.quantity} × {ticket.itemName}
                        </span>
                        <span className="text-step--1 text-muted-foreground">
                          {formatTime(
                            new Date(ticket.firedAt),
                            locale,
                            data.timeZone,
                          )}
                        </span>
                      </div>
                      {ticket.modifierNames.length > 0 ? (
                        <p className="text-step--1">
                          {ticket.modifierNames.join(", ")}
                        </p>
                      ) : null}
                      {ticket.notes ? (
                        <p className="text-step--1 font-medium">
                          {ticket.notes}
                        </p>
                      ) : null}
                      <p className="text-step--1 text-muted-foreground">
                        {ticket.orderNumber} · {ticket.outletName}
                        {ticket.roomName
                          ? ` · ${ticket.roomName}`
                          : ticket.tableLabel
                            ? ` · ${ticket.tableLabel}`
                            : ""}
                        {ticket.station !== "none"
                          ? ` · ${t(`stations.${ticket.station}`)}`
                          : ""}
                      </p>
                      {mayAdvance(ticket) ? (
                        <Button
                          data-testid={`fnb-advance-${NEXT[ticket.status]}`}
                          disabled={command.isPending}
                          onClick={() =>
                            command.run(() =>
                              advanceTicketAction(locale, data.propertyId, {
                                lineId: ticket.lineId,
                                to: NEXT[ticket.status],
                              }),
                            )
                          }
                          size="sm"
                          type="button"
                        >
                          {k(`advance.${NEXT[ticket.status]}`)}
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
