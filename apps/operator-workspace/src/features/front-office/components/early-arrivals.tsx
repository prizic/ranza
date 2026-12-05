"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { EarlyArrival } from "@ranza/reservations";
import { Button } from "@ranza/ui";
import { isolate, localizeHref, type SupportedLocale } from "@ranza/i18n";

/**
 * Bookings dated for the calendar day that the cutoff has not yet reached
 * (CI-S1-21).
 *
 * At 02:00 with a 06:00 cutoff the business date is still yesterday's, so a
 * booking that starts "today" is on no arrivals list and check-in refuses it
 * (CI-S1-07). Without this the desk goes looking on Reservations for a Guest who
 * is standing in front of them. They are listed apart, muted, because they are
 * not work yet, with the one act that makes them work now: change the booking
 * to start today. That opens the change dialog on the booking and the desk
 * picks the day; whether it may be saved is the database's.
 */
export function EarlyArrivals({
  arrivals,
  locale,
  propertyId,
  mayOpenReservations,
}: {
  arrivals: readonly EarlyArrival[];
  locale: SupportedLocale;
  propertyId: string;
  /** Whether the viewer can open Reservations, where the change is made. */
  mayOpenReservations: boolean;
}) {
  const t = useTranslations();
  if (arrivals.length === 0) return null;
  return (
    <section
      aria-labelledby="early-arrivals-title"
      className="mt-8 border-t border-border pt-4 text-muted-foreground"
      data-testid="early-arrivals"
    >
      <h2
        className="m-0 text-step-0 font-semibold text-foreground"
        id="early-arrivals-title"
      >
        {t("earlyArrivalsTitle")}
      </h2>
      <p className="mt-1 max-w-prose text-step--1">{t("earlyArrivalsHint")}</p>
      <ul className="m-0 mt-3 list-none divide-y divide-border p-0">
        {arrivals.map((arrival) => (
          <li
            className="flex flex-wrap items-center justify-between gap-3 py-2"
            key={arrival.reservationId}
          >
            <div className="min-w-0 text-step--1">
              <span className="font-medium text-foreground">
                {arrival.guestName}
              </span>
              <span className="ms-2 font-mono">{arrival.reference}</span>
              <span className="ms-2">
                {arrival.roomName
                  ? `${arrival.roomName} · ${arrival.unitName}`
                  : arrival.unitName}
              </span>
            </div>
            {mayOpenReservations && arrival.mayAmend ? (
              <Button asChild size="sm" variant="outline">
                <Link
                  aria-label={t("earlyArrivalsChangeFor", {
                    guest: isolate(arrival.guestName),
                  })}
                  href={`${localizeHref(locale, "reservations")}?property=${propertyId}&change=${arrival.reservationId}`}
                  prefetch={false}
                >
                  {t("earlyArrivalsChange")}
                </Link>
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
