/**
 * Comma-separated files an accountant or a bank opens (ADR 0079).
 *
 * Two things a spreadsheet does with a cell are guarded here. A text cell that
 * begins with `=`, `+`, `-`, `@`, a tab or a carriage return is a formula to
 * Excel and Sheets, and an employee's name is typed by somebody else, so such
 * a cell is written with a leading apostrophe. A number is never text: it is
 * written by `decimal()` from integer minor units, with no float in between.
 */

const FORMULA_START = /^[=+\-@\t\r]/;

export function textCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function csvLine(cells: readonly string[]): string {
  return cells.join(",");
}

/** How many minor units make one major unit of a currency: 2 for euro, 0 for yen. */
export function minorExponent(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", {
        style: "currency",
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** `-1234` at exponent 2 is `-12.34`; exact, because it is string work on a whole number. */
export function decimal(minor: number, exponent: number): string {
  const negative = minor < 0;
  const digits = Math.abs(minor)
    .toString()
    .padStart(exponent + 1, "0");
  const whole = digits.slice(0, digits.length - exponent);
  const fraction = exponent === 0 ? "" : `.${digits.slice(-exponent)}`;
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

/** The IBAN check of ISO 13616: the number moved and read mod 97 is 1. */
export function ibanChecksumHolds(iban: string): boolean {
  const moved = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let remainder = 0;
  for (const character of moved) {
    const value =
      character >= "A" ? character.charCodeAt(0) - 55 : Number(character);
    remainder = Number(`${remainder}${value}`) % 97;
  }
  return remainder === 1;
}
