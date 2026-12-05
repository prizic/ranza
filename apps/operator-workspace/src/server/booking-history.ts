import "server-only";
import { FRONT_DESK_CAPABILITY } from "@ranza/reservations";
import type { BookingHistoryEntry } from "@ranza/reservations";
import { getComposition } from "./composition";
import { currentViewer, entitledProperties } from "./viewer";

/**
 * What has been done to a booking, with who did it, for the booking's own
 * sheet (AB-DEF-06).
 *
 * The audit log carries the same changes with their reasons for those who may
 * open it; this puts them where the desk is already looking. Who is named from
 * the Organization's roster, which any member reads, and a login that is no
 * longer on it (or a change the worker made) has no name rather than a guessed
 * one. A roster that cannot be read leaves the names out and keeps the history,
 * and is reported.
 */
export interface BookingHistoryRow extends BookingHistoryEntry {
  /** The person's sign-in address, or null for the worker or an unknown login. */
  byLabel: string | null;
}

export async function bookingHistory(
  propertyId: string,
  reservationId: string,
): Promise<readonly BookingHistoryRow[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  const property = (await entitledProperties(FRONT_DESK_CAPABILITY)).find(
    (candidate) => candidate.propertyId === propertyId,
  );
  if (!property) return [];

  const composition = getComposition();
  const entries = await composition.reservations.bookingHistory(
    viewer.userId,
    reservationId,
  );
  if (entries.length === 0) return [];

  const names = new Map<string, string>();
  try {
    const roster = await composition.staff.readRoster(
      { userId: viewer.userId },
      property.organizationId,
    );
    for (const member of roster) names.set(member.userId, member.email);
  } catch (error: unknown) {
    console.error(
      "booking_history.roster_failed",
      { organizationId: property.organizationId, userId: viewer.userId },
      error,
    );
  }
  return entries.map((entry) => ({
    ...entry,
    byLabel: entry.by === null ? null : (names.get(entry.by) ?? null),
  }));
}
