import { formatDate, type SupportedLocale } from "@ranza/i18n";

/**
 * A calendar day as the Property wrote it. Read at noon UTC and shown in UTC,
 * so no reader's own time zone can move `2026-09-24` onto the 23rd.
 */
export function formatDay(day: string, locale: SupportedLocale): string {
  return formatDate(new Date(`${day}T12:00:00Z`), locale, { timeZone: "UTC" });
}

/** A moment, in the Property's own time zone. */
export function formatMoment(
  moment: Date | string,
  locale: SupportedLocale,
  timeZone: string,
): string {
  return formatDate(new Date(moment), locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
}

/** The hour (0 to 23) it is at a Property now. */
export function hourAt(timeZone: string, now: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(now);
  return Number(hour);
}
