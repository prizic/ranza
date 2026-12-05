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

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * The instant a wall-clock minute happens at on a Property's own clock, or
 * null for a day or a time that is not one.
 *
 * Hours a manager records are the hours on the Property's clock, not on the
 * server's or the browser's. As `endOfDayIn`, the offset is asked at the wall
 * time and again at the instant that gave, so a daylight-saving change between
 * the two does not move the answer.
 */
export function instantAt(
  day: string,
  time: string,
  timeZone: string,
): Date | null {
  const date = DAY.exec(day);
  const clock = CLOCK.exec(time);
  if (!date || !clock) return null;
  const [, year, month, dayOfMonth] = date;
  const wall = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(dayOfMonth),
    Number(clock[1]),
    Number(clock[2]),
  );
  const written = new Date(wall);
  if (
    written.getUTCMonth() !== Number(month) - 1 ||
    written.getUTCDate() !== Number(dayOfMonth)
  ) {
    return null;
  }
  const first = wall - offsetAt(timeZone, wall);
  return new Date(wall - offsetAt(timeZone, first));
}

/**
 * The day and the minute an instant reads as on a Property's own clock, as the
 * `YYYY-MM-DD` and `HH:mm` a date field and a time field are filled with: the
 * inverse of `instantAt`.
 */
export function wallClockOf(
  instant: Date,
  timeZone: string,
): { day: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "00";
  return {
    day: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}
