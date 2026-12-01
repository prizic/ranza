import { toAsciiDigits } from "@ranza/ui";

/** A whole number typed into a field, Arabic digits included, or null when it is not one. */
export function wholeNumberOf(typed: string): number | null {
  const trimmed = toAsciiDigits(typed).trim();
  return /^-?\d{1,12}$/.test(trimmed) ? Number(trimmed) : null;
}
