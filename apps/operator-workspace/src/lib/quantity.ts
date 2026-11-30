import { formatNumber, type SupportedLocale } from "@ranza/i18n";
import { parseDecimal } from "./amount";

/**
 * Stock quantities are whole milli-units of the item's unit: 12.5 kg is 12500.
 * Typed and shown with at most three decimals, by integer arithmetic only, so a
 * quantity never passes through a float on its way to the ledger.
 */
const PLACES = 3;

/** `12.5`, `12,5` or `١٢٫٥` as 12500, or null when it is not a quantity. */
export function toMilli(value: string, locale?: string): number | null {
  const parsed = parseDecimal(value, PLACES, locale);
  return parsed.ok ? parsed.minor : null;
}

/** 12500 as `12.5` in the screen's language, with no trailing zeros. */
export function formatQuantity(milli: number, locale: SupportedLocale): string {
  return formatNumber(milli / 10 ** PLACES, locale, {
    maximumFractionDigits: PLACES,
  });
}

/** 12500 as the plain `12.5` an input holds, ready to be typed back in. */
export function toTypedQuantity(milli: number): string {
  const sign = milli < 0 ? "-" : "";
  const padded = String(Math.abs(milli)).padStart(PLACES + 1, "0");
  const fraction = padded.slice(-PLACES).replace(/0+$/, "");
  const whole = padded.slice(0, -PLACES);
  return `${sign}${fraction === "" ? whole : `${whole}.${fraction}`}`;
}
