import { formatDate, type SupportedLocale } from "@ranza/i18n";

const DAY_MS = 86_400_000;

function utcMidnight(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/**
 * A calendar day (`YYYY-MM-DD`) as the reader's language writes it.
 *
 * A day is not an instant, so it is parsed and formatted in UTC: anything else
 * moves it by a day for a viewer west of the meridian and shows them the wrong
 * date.
 */
export function formatDay(
  day: string,
  locale: SupportedLocale,
  options: Intl.DateTimeFormatOptions = {},
): string {
  return formatDate(utcMidnight(day), locale, { timeZone: "UTC", ...options });
}

/** An instant, date and time, on the clock of the Property the Resident is at. */
export function formatMoment(
  instant: string,
  locale: SupportedLocale,
  timeZone: string,
): string {
  return formatDate(new Date(instant), locale, {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone,
  });
}

export function addDays(day: string, days: number): string {
  return new Date(utcMidnight(day).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Nights from one night to another, both counted: the 3rd to the 3rd is one. */
export function nightsBetween(from: string, to: string): number {
  return (
    Math.round(
      (utcMidnight(to).getTime() - utcMidnight(from).getTime()) / DAY_MS,
    ) + 1
  );
}
