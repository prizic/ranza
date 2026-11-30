const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * How far a zone's clock is ahead of UTC at one instant, in milliseconds.
 * Read back from the clock itself rather than from a table, so a zone's own
 * rules (daylight saving included) are the platform's, not ours.
 */
function offsetAt(timeZone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  const onTheWall = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return onTheWall - Math.floor(instant / 1000) * 1000;
}

/**
 * The instant a calendar day ends (its last whole second) on the clock of a
 * Property's time zone, or null for a string that is not a day.
 *
 * A notice that "runs until the 14th" ends when the 14th ends where the
 * Residents are, not where this server's clock happens to be set. The offset
 * is asked twice: once at the wall time, and again at the instant that gave,
 * because a daylight-saving change between the two moves it.
 */
export function endOfDayIn(day: string, timeZone: string): Date | null {
  const match = DAY.exec(day);
  if (!match) return null;
  const [, year, month, date] = match;
  const wall = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(date),
    23,
    59,
    59,
  );
  const written = new Date(wall);
  if (
    written.getUTCMonth() !== Number(month) - 1 ||
    written.getUTCDate() !== Number(date)
  ) {
    return null;
  }
  const first = wall - offsetAt(timeZone, wall);
  return new Date(wall - offsetAt(timeZone, first));
}
