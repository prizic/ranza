"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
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
import type { Booking } from "../../../server/resources";
import { closeBookingAction } from "../../../server/resources-actions";
import { dayTimeLabel, timeLabel } from "../query";
import { OutcomeError } from "./outcome-error";

interface BookingsSectionProps {
  /** How many days ahead the list reaches, said so a missing booking is not a mystery. */
  aheadDays: number;
  bookings: readonly Booking[];
  locale: SupportedLocale;
  mayBook: boolean;
  propertyId: string;
  timeZone: string;
}

export function BookingsSection({
  aheadDays,
  bookings,
  locale,
  mayBook,
  propertyId,
  timeZone,
}: BookingsSectionProps) {
  const t = useTranslations("resources.bookings");
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const [completion, setCompletion] = useState<CommandOutcome>({
    status: "idle",
  });
  const [pending, startWorking] = useTransition();
  const ordered = [...bookings].sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
  );
  const now = Date.now();

  function complete(booking: Booking) {
    setCompletion({ status: "idle" });
    startWorking(async () => {
      const result = await attempt(
        () => closeBookingAction(locale, propertyId, booking.id, "completed"),
        "resources.complete_booking_unreachable",
      );
      if (result.status !== "done") setCompletion(result);
    });
  }

  return (
    <section
      aria-labelledby="resources-bookings"
      className="scroll-mt-4 space-y-3"
      id="bookings"
    >
      <div>
        <h2 className="text-step-1 font-semibold" id="resources-bookings">
          {t("heading")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("count", { count: ordered.length })} ·{" "}
          {t("window", { days: aheadDays })}
        </p>
      </div>

      <div aria-live="polite">
        <OutcomeError outcome={completion} />
      </div>

      {ordered.length === 0 ? (
        <EmptyState
          description={mayBook ? t("emptyDescription") : t("emptyReadOnly")}
          title={t("emptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.when")}</TableHead>
                <TableHead>{t("columns.resource")}</TableHead>
                <TableHead>{t("columns.name")}</TableHead>
                <TableHead className="text-end">{t("columns.total")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                {mayBook ? (
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ordered.map((booking) => {
                const open = booking.status === "confirmed";
                const begun = new Date(booking.startsAt).getTime() <= now;
                return (
                  <TableRow
                    className={open ? undefined : "text-muted-foreground"}
                    key={booking.id}
                  >
                    <TableCell className="whitespace-nowrap">
                      <bdi>
                        {dayTimeLabel(booking.startsAt, locale, timeZone)}
                        {" – "}
                        {timeLabel(booking.endsAt, locale, timeZone)}
                      </bdi>
                    </TableCell>
                    <TableCell className="font-medium">
                      {booking.resourceName}
                    </TableCell>
                    <TableCell>
                      {booking.bookedForName}
                      {booking.note ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {booking.note}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatMoney(
                        booking.totalMinor,
                        booking.currency,
                        locale,
                      )}
                      <span className="block text-step--1 text-muted-foreground">
                        {booking.stayId && booking.totalMinor > 0
                          ? t("onFolio")
                          : t("notOnFolio")}
                      </span>
                    </TableCell>
                    <TableCell>{t(`status.${booking.status}`)}</TableCell>
                    {mayBook ? (
                      <TableCell className="text-end whitespace-nowrap">
                        {open && begun ? (
                          <Button
                            aria-label={t("completeNamed", {
                              resource: booking.resourceName,
                              name: booking.bookedForName,
                            })}
                            disabled={pending}
                            onClick={() => complete(booking)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {t("complete")}
                          </Button>
                        ) : null}
                        {open ? (
                          <Button
                            aria-label={t("cancelNamed", {
                              resource: booking.resourceName,
                              name: booking.bookedForName,
                            })}
                            onClick={() => {
                              setCompletion({ status: "idle" });
                              setCancelling(booking);
                            }}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {t("cancel")}
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {cancelling ? (
        <CancelBookingDialog
          booking={cancelling}
          locale={locale}
          onClose={() => setCancelling(null)}
          propertyId={propertyId}
          timeZone={timeZone}
        />
      ) : null}
    </section>
  );
}

function CancelBookingDialog({
  booking,
  locale,
  onClose,
  propertyId,
  timeZone,
}: {
  booking: Booking;
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  timeZone: string;
}) {
  const t = useTranslations("resources.bookings");
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  function confirm() {
    startWorking(async () => {
      const result = await attempt(
        () => closeBookingAction(locale, propertyId, booking.id, "cancelled"),
        "resources.cancel_booking_unreachable",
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
          eyebrow={t("cancelTitle")}
          facts={dayTimeLabel(booking.startsAt, locale, timeZone)}
          heading={booking.resourceName}
        />
        <DialogBody simple>
          <DialogDescription className="m-0 text-sm">
            {booking.stayId && booking.totalMinor > 0
              ? t("cancelDescriptionCharged", {
                  name: booking.bookedForName,
                  total: formatMoney(
                    booking.totalMinor,
                    booking.currency,
                    locale,
                  ),
                })
              : t("cancelDescription", { name: booking.bookedForName })}
          </DialogDescription>
          <div aria-live="polite">
            <OutcomeError outcome={outcome} />
          </div>
        </DialogBody>
        <DialogActions>
          <CancelButton disabled={pending} onClick={onClose} type="button">
            {t("keep")}
          </CancelButton>
          <ArrowButton
            disabled={pending}
            onClick={confirm}
            tone="danger"
            type="button"
          >
            {pending ? t("cancelling") : t("cancelConfirm")}
          </ArrowButton>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
