const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A `YYYY-MM-DD` the calendar agrees exists, else null (no 31 February). */
export function validDay(value: string | undefined): string | null {
  if (!value || !ISO_DATE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
    ? value
    : null;
}

/** The day `days` after `value`, as `YYYY-MM-DD`. */
export function addDays(value: string, days: number): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Today in UTC: never later than the Property's own today, so a default can never be in its past. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
