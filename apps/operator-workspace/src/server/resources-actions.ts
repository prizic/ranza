"use server";

import { revalidatePath } from "next/cache";
import { withOrganizationContext } from "@ranza/db";
import {
  RESOURCE_KINDS,
  type ResourceKind,
  type ResourceStatus,
} from "@ranza/resources";
import { getComposition } from "./composition";
import {
  REFUSED,
  commandActor,
  isUuid,
  outcomeOf,
  type CommandOutcome,
} from "./feature-command";

/**
 * Bookable resources' writes (ADR 0085). A slot is typed as a date, a start time
 * and a length, in the Property's own clock; this file turns it into the two
 * instants the database compares, because a browser's time zone is not the
 * Property's.
 */

const INVALID = (field: string): CommandOutcome => ({
  status: "invalid",
  field,
});

function revalidateResources(locale: string): void {
  revalidatePath(`/${locale}/resources`);
}

function wholeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value)
    ? value
    : null;
}

export async function saveResourceAction(
  locale: string,
  propertyId: string,
  input: {
    code: string;
    name: string;
    resourceKind: ResourceKind;
    capacity: number;
    hourlyRateMinor: number;
    currency: string;
    status: ResourceStatus;
  },
): Promise<CommandOutcome> {
  const actor = await commandActor(locale, "resources.manage", propertyId);
  if (!actor) return REFUSED;
  const capacity = wholeNumber(input.capacity);
  const hourlyRateMinor = wholeNumber(input.hourlyRateMinor);
  if (capacity === null) return INVALID("capacity");
  if (hourlyRateMinor === null) return INVALID("hourlyRateMinor");
  if (!RESOURCE_KINDS.includes(input.resourceKind))
    return INVALID("resourceKind");
  if (input.status !== "active" && input.status !== "maintenance") {
    return INVALID("status");
  }
  try {
    await getComposition().resources.saveResource(actor.userId, {
      propertyId,
      code: input.code,
      name: input.name,
      resourceKind: input.resourceKind,
      capacity,
      hourlyRateMinor,
      currency: input.currency,
      status: input.status,
    });
    revalidateResources(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("resources.save_resource", { propertyId }, error);
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MINUTE_MS = 60_000;

/** The instant a local date and time are at the Property whose resource this is. */
async function instantAt(
  userId: string,
  resourceId: string,
  date: string,
  time: string,
): Promise<Date | null> {
  const rows = await withOrganizationContext(
    getComposition().db,
    { userId },
    (tx) =>
      tx.$queryRaw<{ at: Date }[]>`
        select (${`${date} ${time}:00`}::timestamp at time zone property.timezone) as at
          from public.bookable_resources as resource
          join public.properties as property on property.id = resource.property_id
         where resource.id = ${resourceId}::uuid`,
  );
  return rows[0]?.at ?? null;
}

export async function bookResourceAction(
  locale: string,
  propertyId: string,
  input: {
    resourceId: string;
    bookedForName: string;
    date: string;
    startTime: string;
    durationMinutes: number;
    stayId: string | null;
    note: string | null;
  },
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "resources.book",
    propertyId,
    input.resourceId,
  );
  if (!actor) return REFUSED;
  const minutes = wholeNumber(input.durationMinutes);
  if (!DATE.test(input.date)) return INVALID("date");
  if (!TIME.test(input.startTime)) return INVALID("startTime");
  if (minutes === null) return INVALID("durationMinutes");
  if (input.stayId !== null && !isUuid(input.stayId)) return INVALID("stayId");
  try {
    const startsAt = await instantAt(
      actor.userId,
      input.resourceId,
      input.date,
      input.startTime,
    );
    if (!startsAt) return REFUSED;
    await getComposition().resources.book(actor.userId, {
      resourceId: input.resourceId,
      bookedForName: input.bookedForName,
      startsAt,
      endsAt: new Date(startsAt.getTime() + minutes * MINUTE_MS),
      stayId: input.stayId,
      note: input.note,
    });
    revalidateResources(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("resources.book", { propertyId }, error);
  }
}

export async function closeBookingAction(
  locale: string,
  propertyId: string,
  bookingId: string,
  to: "cancelled" | "completed",
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "resources.book",
    propertyId,
    bookingId,
  );
  if (!actor) return REFUSED;
  if (to !== "cancelled" && to !== "completed") return INVALID("status");
  try {
    await getComposition().resources.setBookingStatus(
      actor.userId,
      bookingId,
      to,
    );
    revalidateResources(locale);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("resources.close_booking", { propertyId, to }, error);
  }
}
