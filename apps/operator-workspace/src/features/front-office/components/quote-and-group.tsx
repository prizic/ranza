"use client";

import { useTranslations } from "next-intl";
import type { ReservationRow } from "@ranza/reservations";
import { formatDate, type SupportedLocale } from "@ranza/i18n";

/**
 * Which group a booking was taken with, as plain mono text under its
 * reference: a label, not a badge, because it names a thing and decides
 * nothing (ADR 0071).
 */
export function GroupLabel({ group }: { group: ReservationRow["group"] }) {
  const t = useTranslations("guests.booking.group");
  if (!group) return null;
  return (
    <p
      className="m-0 font-mono text-xs tracking-wider text-muted-foreground"
      title={group.name}
    >
      {t("label", { code: group.code })}
    </p>
  );
}

/**
 * Whether a quote is still good, said under its status. A quote does not hold
 * the room, so the day it lapses is the one thing the desk needs to see; a
 * lapsed one says so, because it is waiting to be released and cannot be
 * confirmed.
 */
export function QuoteStanding({
  locale,
  row,
}: {
  locale: SupportedLocale;
  row: ReservationRow;
}) {
  const t = useTranslations("guests.booking.quote");
  if (row.status !== "requested") return null;
  if (row.holdLapsed) {
    return (
      <p className="m-0 text-step--1 text-muted-foreground">{t("lapsed")}</p>
    );
  }
  if (!row.holdExpiresOn) return null;
  return (
    <p className="m-0 text-step--1 text-muted-foreground">
      {t("until", {
        date: formatDate(new Date(`${row.holdExpiresOn}T00:00:00Z`), locale, {
          timeZone: "UTC",
        }),
      })}
    </p>
  );
}
