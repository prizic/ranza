/**
 * Rates are whole parts per million in the database and percentages on the
 * screen. Both directions are string and integer work, never a float: 0.14 and
 * 14.1 have no exact binary form, and a payroll rate must round-trip.
 */

/** `140000` as `14%`; at most four decimals, none when whole. */
export function percentOf(ratePpm: number): string {
  const whole = Math.trunc(ratePpm / 10_000);
  const fraction = String(ratePpm % 10_000)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""}%`;
}

/** The same without the sign, as it is typed into a field. */
export function typedPercent(ratePpm: number): string {
  return percentOf(ratePpm).slice(0, -1);
}

/**
 * `14`, `20.75` or `20,75` as parts per million, or null for anything else:
 * above 100%, more than four decimals, a sign, an exponent.
 */
export function ppmOfTyped(value: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,4}))?$/.exec(value.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(4, "0"));
  const ppm = whole * 10_000 + fraction;
  return ppm <= 1_000_000 ? ppm : null;
}
