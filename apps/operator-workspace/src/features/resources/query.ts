import { calendarDay, formatDate, type SupportedLocale } from "@ranza/i18n";

const MINUTE_MS = 60_000;

/** What a slot costs: the module's own rounding, a part-hour counted up to the minute. */
export function slotPriceMinor(
  hourlyRateMinor: number,
  durationMinutes: number,
): number {
  return Math.ceil((hourlyRateMinor * durationMinutes) / 60);
}

/** The bookings of one resource that touch a calendar day on the Property's own clock. */
export function bookingsOnDay<
  Booking extends { resourceId: string; startsAt: Date; endsAt: Date },
>(
  bookings: readonly Booking[],
  resourceId: string,
  day: string,
  timeZone: string,
): Booking[] {
  return bookings.filter(
    (booking) =>
      booking.resourceId === resourceId &&
      (calendarDay(timeZone, new Date(booking.startsAt)) === day ||
        calendarDay(
          timeZone,
          new Date(booking.endsAt.valueOf() - MINUTE_MS),
        ) === day),
  );
}

/** A time of day on the Property's own clock, 24-hour as everywhere else in the product. */
export function timeLabel(
  at: Date,
  locale: SupportedLocale,
  timeZone: string,
): string {
  return formatDate(new Date(at), locale, {
    day: undefined,
    month: undefined,
    year: undefined,
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone,
  });
}

/** A day and time on the Property's own clock. */
export function dayTimeLabel(
  at: Date,
  locale: SupportedLocale,
  timeZone: string,
): string {
  return formatDate(new Date(at), locale, {
    year: undefined,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone,
  });
}

/** `HH:MM` plus a length, as the clock reads at the end, and whether that is a later day. */
export function endOfSlot(
  startTime: string,
  durationMinutes: number,
): { time: string; nextDay: boolean } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startTime);
  if (!match) return null;
  const total =
    Number(match[1]) * 60 + Number(match[2]) + Math.max(0, durationMinutes);
  const minutes = total % 1440;
  const hours = Math.floor(minutes / 60);
  return {
    time: `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`,
    nextDay: total >= 1440,
  };
}
