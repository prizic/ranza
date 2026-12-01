import type { Booking, ChargeableStay, Resource } from "@ranza/resources";
export type {
  Booking,
  BookingStatus,
  ChargeableStay,
  Resource,
  ResourceKind,
  ResourceStatus,
} from "@ranza/resources";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Bookable resources, read for their screen (blueprint 5.19, ADR 0085).
 * Resources are not rooms: nothing here touches an Accommodation Unit.
 */

export interface ResourcesScreen {
  resources: Resource[];
  bookings: Booking[];
  stays: ChargeableStay[];
}

const DAY_MS = 86_400_000;
/** A booking list reaches one day back and thirty forward. */
export const BOOKINGS_BACK_DAYS = 1;
export const BOOKINGS_AHEAD_DAYS = 30;

export async function resourcesScreen(
  organizationId: string,
  now: Date = new Date(),
): Promise<ResourcesScreen> {
  const viewer = await currentViewer();
  if (!viewer) return { resources: [], bookings: [], stays: [] };
  const { resources } = getComposition();
  const [rows, bookings, stays] = await Promise.all([
    resources.resources(viewer.userId, organizationId),
    resources.bookings(
      viewer.userId,
      organizationId,
      new Date(now.getTime() - BOOKINGS_BACK_DAYS * DAY_MS),
      new Date(now.getTime() + BOOKINGS_AHEAD_DAYS * DAY_MS),
    ),
    resources.chargeableStays(viewer.userId, organizationId),
  ]);
  return { resources: rows, bookings, stays };
}
