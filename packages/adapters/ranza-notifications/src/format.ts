import type { NotificationLocale } from "@ranza/platform-notifications";

/**
 * How a number or a date is written for a reader of each language.
 *
 * Arabic is asked for Western digits and the Gregorian calendar. A booking
 * reference, an amount and a date in one message are read against a bank
 * statement or a front-desk screen that shows them that way, and a message that
 * writes the same date in different numerals from the screen it was sent about
 * is a message people ring up to ask about.
 */
const INTL_LOCALE: Record<NotificationLocale, string> = {
  tr: "tr-TR",
  en: "en-GB",
  ar: "ar-u-ca-gregory-nu-latn",
};

/** A date as `YYYY-MM-DD`, or an ISO timestamp, written as a calendar date. */
export function formatCalendarDate(
  value: string | Date,
  locale: NotificationLocale,
): string {
  const date = value instanceof Date ? value : parseDate(value);
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(date);
}

function parseDate(value: string): Date {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00Z`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`${value} is not a date`);
  }
  return date;
}

/**
 * An amount held in minor units, written in its currency.
 *
 * The divisor comes from the currency's own number of decimals rather than a
 * constant hundred, so a currency with none is not shown a hundred times too
 * small.
 */
export function formatMoney(
  amountMinor: number,
  currency: string,
  locale: NotificationLocale,
): string {
  const formatter = new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: "currency",
    currency,
  });
  const decimals = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amountMinor / 10 ** decimals);
}

/**
 * A quantity held in milli-units, written for a reader of each language:
 * 1500 is "1.5", and a whole number carries no decimals.
 */
export function formatQuantity(
  milli: number,
  locale: NotificationLocale,
): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    maximumFractionDigits: 3,
  }).format(milli / 1000);
}
