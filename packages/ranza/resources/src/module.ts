import { withOrganizationContext, type PrismaClient } from "@ranza/db";
import type {
  Booking,
  BookingInput,
  BookingMade,
  BookingStatus,
  ChargeableStay,
  Resource,
  ResourceInput,
  ResourceKind,
  ResourceStatus,
} from "./contracts";
import {
  RESOURCE_REFUSALS,
  ResourceInputError,
  ResourceRefusedError,
} from "./errors";
import type { ResourcesDeps } from "./ports";

/**
 * Every place Prisma may put the SQLSTATE of a statement that failed in the
 * database: it differs between a model call and a raw statement.
 */
function sqlStatesOf(error: unknown): readonly string[] {
  if (typeof error !== "object" || error === null) return [];
  const { code, meta } = error as {
    code?: unknown;
    meta?: {
      driverAdapterError?: {
        cause?: { code?: unknown; originalCode?: unknown };
      };
    };
  };
  const cause = meta?.driverAdapterError?.cause;
  return [code, cause?.code, cause?.originalCode].filter(
    (value): value is string => typeof value === "string",
  );
}

function refusal(error: unknown): Error {
  const states = sqlStatesOf(error);
  const known = RESOURCE_REFUSALS.find(([sqlState]) =>
    states.includes(sqlState),
  );
  if (known) return new ResourceRefusedError(known[1], { cause: error });
  return error instanceof Error ? error : new Error(String(error));
}

function text(field: string, value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max)
    throw new ResourceInputError(field);
  return trimmed;
}

function whole(field: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ResourceInputError(field);
  }
  return value;
}

function instant(field: string, value: Date): Date {
  if (Number.isNaN(value.getTime())) throw new ResourceInputError(field);
  return value;
}

/** The row a statement is known to return; its absence is a fault, not a refusal. */
function present<T>(row: T | undefined): T {
  if (row === undefined) throw new Error("the statement returned no row");
  return row;
}

const asNumber = (value: bigint | number): number => Number(value);

/**
 * Bookable things that are not rooms (ADR 0085): a meeting room, a parking bay,
 * a cabana, booked by the slot. They are not Accommodation Units and share no
 * key with one, so nothing that counts rooms can count them.
 *
 * Every command runs inside the acting user's request context (ADR 0007) and
 * is a function that asks blueprint 3.5's five gates and writes its own audit
 * record. Two bookings of one resource that overlap are refused by the database
 * itself, whoever writes, so the answer to a race is one booking and one
 * `slot_taken`, never two.
 */
export function createResourcesModule({ db }: ResourcesDeps) {
  async function inContext<T>(
    userId: string,
    run: (client: PrismaClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withOrganizationContext(db, { userId }, (tx) =>
        run(tx as unknown as PrismaClient),
      );
    } catch (error) {
      throw refusal(error);
    }
  }

  return {
    resources: (userId: string, organizationId: string): Promise<Resource[]> =>
      inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          (Omit<Resource, "hourlyRateMinor" | "resourceKind" | "status"> & {
            hourlyRateMinor: bigint;
            resourceKind: string;
            status: string;
          })[]
        >`
          select resource.id, resource.property_id as "propertyId",
                 property.name as "propertyName", resource.code, resource.name,
                 resource.resource_kind as "resourceKind", resource.capacity,
                 resource.hourly_rate_minor as "hourlyRateMinor",
                 resource.currency, resource.status
            from public.bookable_resources as resource
            join public.properties as property
              on property.id = resource.property_id
             and property.organization_id = resource.organization_id
           where resource.organization_id = ${organizationId}::uuid
           order by property.name, resource.name`;
        return rows.map((row) => ({
          ...row,
          hourlyRateMinor: asNumber(row.hourlyRateMinor),
          resourceKind: row.resourceKind as ResourceKind,
          status: row.status as ResourceStatus,
        }));
      }),

    saveResource: async (
      userId: string,
      input: ResourceInput,
    ): Promise<string> => {
      const code = text("code", input.code, 40);
      const name = text("name", input.name, 80);
      const capacity = whole("capacity", input.capacity, 1, 10_000);
      const rate = whole(
        "hourlyRateMinor",
        input.hourlyRateMinor,
        0,
        1_000_000_000,
      );
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.save_bookable_resource(
                   ${input.propertyId}::uuid, ${code}, ${name}, ${input.resourceKind},
                   ${capacity}::int, ${rate}::bigint, ${input.currency}, ${input.status}) as id`;
        return present(row).id;
      });
    },

    /** Bookings that end after `from` and start before `to`, soonest first. */
    bookings: async (
      userId: string,
      organizationId: string,
      from: Date,
      to: Date,
    ): Promise<Booking[]> => {
      instant("from", from);
      instant("to", to);
      return inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          (Omit<Booking, "totalMinor" | "status"> & {
            totalMinor: bigint;
            status: string;
          })[]
        >`
          select booking.id, booking.resource_id as "resourceId",
                 resource.name as "resourceName", booking.property_id as "propertyId",
                 booking.booked_for_name as "bookedForName",
                 booking.starts_at as "startsAt", booking.ends_at as "endsAt",
                 booking.status, booking.total_minor as "totalMinor",
                 booking.currency, booking.stay_id as "stayId", booking.note
            from public.resource_bookings as booking
            join public.bookable_resources as resource
              on resource.id = booking.resource_id
             and resource.organization_id = booking.organization_id
           where booking.organization_id = ${organizationId}::uuid
             and booking.ends_at > ${from}
             and booking.starts_at < ${to}
           order by booking.starts_at, booking.id`;
        return rows.map((row) => ({
          ...row,
          totalMinor: asNumber(row.totalMinor),
          status: row.status as BookingStatus,
        }));
      });
    },

    /** Stays in house at the Organization's Properties, for charging a booking to one. */
    chargeableStays: (
      userId: string,
      organizationId: string,
    ): Promise<ChargeableStay[]> =>
      inContext(
        userId,
        (tx) =>
          tx.$queryRaw<ChargeableStay[]>`
          select stay.id as "stayId", stay.property_id as "propertyId",
                 guest.full_name as "guestName", unit.name as "unitName"
            from public.stays as stay
            join public.accommodation_units as unit
              on unit.id = stay.accommodation_unit_id
             and unit.organization_id = stay.organization_id
            left join public.reservations as reservation
              on reservation.id = stay.reservation_id
             and reservation.organization_id = stay.organization_id
            left join public.guests as guest
              on guest.id = reservation.guest_id
             and guest.organization_id = stay.organization_id
           where stay.organization_id = ${organizationId}::uuid
             and stay.status = 'in_house'
           order by unit.name
           limit 200`,
      ),

    book: async (userId: string, input: BookingInput): Promise<BookingMade> => {
      const bookedForName = text("bookedForName", input.bookedForName, 80);
      const startsAt = instant("startsAt", input.startsAt);
      const endsAt = instant("endsAt", input.endsAt);
      const note = input.note?.trim() ? text("note", input.note, 200) : null;
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<
          {
            bookingId: string;
            totalMinor: bigint;
            currency: string;
            folioLineId: string | null;
          }[]
        >`
          select booking_id as "bookingId", total_minor as "totalMinor", currency,
                 folio_line_id as "folioLineId"
            from app.book_resource(
                   ${input.resourceId}::uuid, ${bookedForName}, ${startsAt}, ${endsAt},
                   ${input.stayId}::uuid, null::uuid, ${note})`;
        return {
          ...present(row),
          totalMinor: asNumber(present(row).totalMinor),
        };
      });
    },

    setBookingStatus: (
      userId: string,
      bookingId: string,
      status: "cancelled" | "completed",
    ): Promise<void> =>
      inContext(userId, async (tx) => {
        await tx.$executeRaw`
          select app.set_resource_booking_status(${bookingId}::uuid, ${status})`;
      }),
  };
}

export type ResourcesModule = ReturnType<typeof createResourcesModule>;
