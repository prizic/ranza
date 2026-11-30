"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CircleCheck, SprayCan } from "lucide-react";
import type { DepartedStay } from "@ranza/reservations";
import {
  formatDate,
  formatNumber,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import {
  StatusBadge,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { frontOfficeKeys, type Scope } from "../query-keys";
import type { FrontDeskReach } from "../reach";
import { unitLabel } from "../unit-label";
import { UndoCheckOutDialog } from "./undo-check-out-dialog";

async function fetchDepartedToday(
  propertyId: string,
): Promise<readonly DepartedStay[]> {
  const response = await fetch(
    `/api/front-office/departed-today?property=${encodeURIComponent(propertyId)}`,
    { cache: "no-store" },
  );
  if (!response.ok) {
    throw Object.assign(new Error("departed today could not be read"), {
      status: response.status,
    });
  }
  const body = (await response.json()) as { departed: readonly DepartedStay[] };
  return body.departed;
}

/**
 * Who has already gone today, under the Guests still to go.
 *
 * Today's "checked out" figure counts these, so the figure opens a screen that
 * shows them (TD-S5-02). Read-only: a Stay that has ended has nothing left to
 * do from here. It polls with the list above it, since a check-out in the
 * dialog above moves a row from one to the other.
 */
export function LiveLeftToday({
  locale,
  reach,
  scope,
  timeZone,
}: {
  locale: SupportedLocale;
  /** Which pages the name and the room's state may lead to (audit 2026-11-07, A-09). */
  reach: FrontDeskReach;
  scope: Scope;
  /** The Property's own clock: a desk reads 14:05 whatever its laptop says. */
  timeZone: string;
}) {
  const t = useTranslations();
  const { data } = useQuery({
    queryKey: frontOfficeKeys.departedToday(scope),
    queryFn: () => fetchDepartedToday(scope.propertyId),
    refetchInterval: 30_000,
  });
  const rows = data ?? [];
  // A column only for a viewer who can use it: everybody else reads the same
  // table they always did.
  const mayReverse = rows.some((row) => row.mayReverse);

  return (
    <section aria-labelledby="left-today" className="mt-8">
      <h2 className="flex items-center gap-2 text-step-0 font-semibold">
        <span id="left-today">{t("leftToday")}</span>
        <span
          className="rounded-full bg-muted px-2 text-xs font-semibold text-muted-foreground tabular-nums"
          data-testid="left-today-count"
        >
          {formatNumber(rows.length, locale)}
        </span>
      </h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-step--1 text-muted-foreground">
          {t("nobodyLeftYet")}
        </p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-3xl border bg-card shadow-low">
          <Table>
            <TableCaption className="sr-only">{t("leftToday")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t("guest")}</TableHead>
                <TableHead>{t("reservation")}</TableHead>
                <TableHead>{t("roomAndBed")}</TableHead>
                <TableHead>{t("leftAt")}</TableHead>
                <TableHead>{t("roomRowHeading")}</TableHead>
                {mayReverse ? (
                  <TableHead>
                    <span className="sr-only">{t("undoCheckOut")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.stayId}>
                  <TableCell className="font-medium">
                    {reach.reservations && row.reservationId ? (
                      <Link
                        className="underline-offset-2 hover:underline"
                        href={`${localizeHref(locale, "reservations")}?property=${scope.propertyId}&open=${row.reservationId}`}
                        prefetch={false}
                      >
                        <bdi>{row.guestName || t("noGuestRecorded")}</bdi>
                      </Link>
                    ) : (
                      <bdi>{row.guestName || t("noGuestRecorded")}</bdi>
                    )}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {row.reference ?? (
                      <span className="font-sans text-muted-foreground">
                        {t("walkIn")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    <bdi>{unitLabel(row.roomName, row.unitName)}</bdi>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatDate(new Date(row.departedAt), locale, {
                      year: undefined,
                      hour: "2-digit",
                      minute: "2-digit",
                      hourCycle: "h23",
                      timeZone,
                    })}
                  </TableCell>
                  <TableCell>
                    {/* Where a check-out leaves the room, and what housekeeping
                        says of it now (ADR 0029). */}
                    {row.unitIsReady ? (
                      <StatusBadge
                        icon={CircleCheck}
                        label={t("ready")}
                        tone="success"
                      />
                    ) : reach.housekeeping ? (
                      <Link
                        href={`${localizeHref(locale, "housekeeping")}?property=${scope.propertyId}`}
                        prefetch={false}
                      >
                        <StatusBadge
                          icon={SprayCan}
                          label={t("roomNeedsCleaning")}
                          tone="warning"
                        />
                      </Link>
                    ) : (
                      <StatusBadge
                        icon={SprayCan}
                        label={t("roomNeedsCleaning")}
                        tone="warning"
                      />
                    )}
                  </TableCell>
                  {mayReverse ? (
                    <TableCell className="text-end">
                      {row.mayReverse ? (
                        <UndoCheckOutDialog
                          guestName={row.guestName || t("noGuestRecorded")}
                          locale={locale}
                          stayId={row.stayId}
                          unitName={unitLabel(row.roomName, row.unitName)}
                        />
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
