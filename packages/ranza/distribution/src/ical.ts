/**
 * What a calendar feed (RFC 5545) says about bookings, and nothing else: the
 * UID that identifies one, its two dates and the free text beside them. A feed
 * names no unit type and no Guest the Property can rely on, so the connection
 * supplies the unit type and the summary becomes a display name.
 */
export interface ExternalBooking {
  externalBookingId: string;
  /** `YYYY-MM-DD`; a feed's end date is the departure, already exclusive. */
  startsOn: string;
  endsOn: string;
  guestName: string;
  guestEmail: string | null;
  guestPhone: string | null;
}

function unfold(text: string): string[] {
  return text
    .replace(/\r\n[ \t]/g, "")
    .replace(/\n[ \t]/g, "")
    .split(/\r?\n/);
}

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, " ")
    .replace(/\\([,;\\])/g, "$1")
    .trim();
}

function toDate(value: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

export function parseIcalBookings(text: string): ExternalBooking[] {
  const bookings: ExternalBooking[] = [];
  let current: Record<string, string> | null = null;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        const start = toDate(current.DTSTART ?? "");
        const end = toDate(current.DTEND ?? "");
        const uid = current.UID?.trim();
        const status = (current.STATUS ?? "").toUpperCase();
        if (uid && start && end && end > start && status !== "CANCELLED") {
          const summary = unescapeText(current.SUMMARY ?? "");
          bookings.push({
            externalBookingId: uid.slice(0, 200),
            startsOn: start,
            endsOn: end,
            guestName:
              summary === "" ||
              /^(not available|blocked|reserved|closed)/i.test(summary)
                ? "Channel guest"
                : summary.slice(0, 120),
            guestEmail: null,
            guestPhone: null,
          });
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const name = (line.slice(0, colon).split(";")[0] ?? "").toUpperCase();
    current[name] = line.slice(colon + 1);
  }
  return bookings;
}
