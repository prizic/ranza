import { formatDate, type SupportedLocale } from "@ranza/i18n";

/**
 * A moment as an operator reads it: the date, the time to the minute, and the
 * zone, which is always UTC. An operator works across Organizations whose
 * Properties sit in different zones, and an audit record that said "14:02" with
 * no zone would mean something different to each person reading it.
 */
export function formatWhen(value: Date, locale: SupportedLocale): string {
  return formatDate(value, locale, {
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

export function formatDay(value: Date, locale: SupportedLocale): string {
  return formatDate(value, locale, { timeZone: "UTC" });
}
