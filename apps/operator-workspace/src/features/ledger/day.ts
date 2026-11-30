/** A `YYYY-MM-DD` calendar day as the UTC midnight it names, for formatting without a timezone moving it. */
export function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}
