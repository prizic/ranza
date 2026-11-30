/**
 * Booking party, notes and source, quotes, groups, and the existing-email
 * prompt (ADR 0071), against a real database as the runtime role.
 *
 * The pgTAP suite proves what the database refuses. This proves the module in
 * front of it: that a group of rooms is one transaction (a room that cannot be
 * had leaves no group and no earlier room behind), that a quote holds nothing
 * until it is confirmed and is refused when its Unit was taken meanwhile, and
 * that an email that already names a Guest is put to the desk instead of being
 * silently resolved against the name and telephone they typed.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import {
  BookingDetailError,
  BookingGroupRoomError,
  createReservationsModule,
  ExistingGuestMatchError,
  QuoteError,
  UnitUnavailableError,
  type NewReservation,
} from "../../packages/ranza/reservations/src";

const ORG = randomUUID();
const PROPERTY = randomUUID();
const OWNER = randomUUID();
const DESK = randomUUID();
const HOUSEKEEPER = randomUUID();
const SUFFIX = randomUUID().slice(0, 8);

const app = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const reservations = createReservationsModule({ db: app });

async function aUnit(): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1, $2, $3, $4, 'room', 2)`,
    id,
    PROPERTY,
    ORG,
    `GB-${id.slice(0, 8)}`,
  );
  return id;
}

const isoDay = async (offset: number): Promise<string> => {
  const [row] = await owner.$queryRawUnsafe<{ day: string }[]>(
    `select to_char(app.property_today($1::uuid) + $2::int, 'YYYY-MM-DD') as day`,
    PROPERTY,
    offset,
  );
  return row!.day;
};

async function booking(
  overrides: Partial<NewReservation> = {},
): Promise<NewReservation> {
  return {
    propertyId: PROPERTY,
    accommodationUnitId: await aUnit(),
    guestName: `Booking Guest ${SUFFIX}`,
    guestEmail: null,
    guestPhone: null,
    stayType: "guest",
    startsOn: await isoDay(3),
    endsOn: await isoDay(5),
    quotedRateMinor: null,
    quotedCurrency: null,
    ...overrides,
  };
}

const statusOf = async (id: string) =>
  (
    await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.reservations where id = $1::uuid`,
      id,
    )
  )[0]?.status;

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1,$4), ($2,$5), ($3,$6)`,
    OWNER,
    DESK,
    HOUSEKEEPER,
    `gb-owner-${SUFFIX}@example.test`,
    `gb-desk-${SUFFIX}@example.test`,
    `gb-hk-${SUFFIX}@example.test`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Group Booking Organization', 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1, 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key)
     values ($1, 'front_office')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency)
     values ($1, $2, 'Group Booking Property', 'TRY')`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'front_desk', true)`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1, $2, 'owner', 'organization_wide'),
            ($1, $3, 'front_desk', 'organization_wide'),
            ($1, $4, 'housekeeping', 'organization_wide')`,
    ORG,
    OWNER,
    DESK,
    HOUSEKEEPER,
  );
});

afterAll(async () => {
  await owner.$executeRawUnsafe(
    `delete from outbox.events where organization_id = '${ORG}'`,
  );
  await Promise.all([app.$disconnect(), owner.$disconnect()]);
});

describe("a booking's party, source and note", () => {
  it("is stored and listed", async () => {
    const created = await reservations.createReservation(
      DESK,
      await booking({
        adults: 2,
        children: 3,
        notes: "  late arrival, wants a cot  ",
        bookingSource: "phone",
      }),
    );
    const row = (await reservations.listReservations(DESK, PROPERTY)).find(
      (candidate) => candidate.reservationId === created.reservationId,
    );
    expect(row).toMatchObject({
      adults: 2,
      children: 3,
      notes: "late arrival, wants a cot",
      bookingSource: "phone",
      status: "confirmed",
      holdExpiresOn: null,
      group: null,
    });
  });

  it("refuses a party or a note the table would refuse, naming the field", async () => {
    const fail = async (overrides: Partial<NewReservation>) => {
      try {
        await reservations.createReservation(DESK, await booking(overrides));
      } catch (error: unknown) {
        if (error instanceof BookingDetailError) return error.field;
        throw error;
      }
      return "none";
    };
    expect(await fail({ adults: 0 })).toBe("adults");
    expect(await fail({ children: 51 })).toBe("children");
    expect(await fail({ notes: "x".repeat(2001) })).toBe("notes");
    expect(await fail({ holdExpiresOn: await isoDay(4) })).toBe(
      "holdExpiresOn",
    );
    expect(await fail({ holdExpiresOn: await isoDay(-1) })).toBe(
      "holdExpiresOn",
    );
  });
});

describe("the email that already names a Guest", () => {
  it("is put to the desk when the name or telephone differs, and writes nothing", async () => {
    const email = `returning-${SUFFIX}@example.test`;
    const first = await reservations.createReservation(
      DESK,
      await booking({
        guestName: `Returning Person ${SUFFIX}`,
        guestEmail: email,
        guestPhone: "+90 532 111 22 33",
      }),
    );

    const [before] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.reservations where organization_id = $1::uuid`,
      ORG,
    );
    const attempt = reservations.createReservation(
      DESK,
      await booking({
        guestName: `Somebody Else ${SUFFIX}`,
        guestEmail: email.toUpperCase(),
        guestPhone: "0555 999 88 77",
      }),
    );
    await expect(attempt).rejects.toBeInstanceOf(ExistingGuestMatchError);
    const error = (await attempt.catch(
      (e: unknown) => e,
    )) as ExistingGuestMatchError;
    expect(error.existingGuestMatch).toMatchObject({
      guestId: first.guestId,
      fullName: `Returning Person ${SUFFIX}`,
      email,
      phone: "+90 532 111 22 33",
      differs: ["name", "phone"],
    });
    const [after] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.reservations where organization_id = $1::uuid`,
      ORG,
    );
    expect(after?.n).toBe(before?.n);

    // Choosing the Guest on file books it, and the profile is not rewritten.
    const chosen = await reservations.createReservation(
      DESK,
      await booking({
        guestName: `Somebody Else ${SUFFIX}`,
        guestEmail: email,
        existingGuestId: error.existingGuestMatch.guestId,
      }),
    );
    expect(chosen.guestId).toBe(first.guestId);
    expect(chosen.guestCreated).toBe(false);
  });

  it("is not a prompt when the same person is typed again, in other letters", async () => {
    const email = `same-${SUFFIX}@example.test`;
    const first = await reservations.createReservation(
      DESK,
      await booking({
        guestName: `Ayşe Özdemir ${SUFFIX}`,
        guestEmail: email,
        guestPhone: "+90 532 444 55 66",
      }),
    );
    const again = await reservations.createReservation(
      DESK,
      await booking({
        guestName: `AYSE OZDEMIR ${SUFFIX}`,
        guestEmail: email,
        guestPhone: "0532 444 55 66",
      }),
    );
    expect(again.guestId).toBe(first.guestId);
  });
});

describe("a quote", () => {
  it("holds no nights, is confirmed once, and is refused when its Unit was taken meanwhile", async () => {
    const unit = await aUnit();
    const quote = await reservations.createReservation(
      DESK,
      await booking({
        accommodationUnitId: unit,
        holdExpiresOn: await isoDay(2),
      }),
    );
    expect(await statusOf(quote.reservationId)).toBe("requested");

    const row = (await reservations.listReservations(DESK, PROPERTY)).find(
      (candidate) => candidate.reservationId === quote.reservationId,
    );
    expect(row).toMatchObject({
      status: "requested",
      holdExpiresOn: await isoDay(2),
      holdLapsed: false,
      mayConfirmQuote: true,
    });

    // The Unit is still free for somebody else over the same nights.
    const rival = await reservations.createReservation(
      DESK,
      await booking({ accommodationUnitId: unit }),
    );
    await expect(
      reservations.confirmQuote(DESK, quote.reservationId),
    ).rejects.toMatchObject({ name: "QuoteError", reason: "unit_taken" });
    expect(await statusOf(quote.reservationId)).toBe("requested");

    await owner.$executeRawUnsafe(
      `update public.reservations set status = 'cancelled' where id = $1::uuid`,
      rival.reservationId,
    );
    await reservations.confirmQuote(DESK, quote.reservationId);
    expect(await statusOf(quote.reservationId)).toBe("confirmed");
    expect(
      (
        await latestRecord(
          owner,
          "reservation.quote_confirmed",
          quote.reservationId,
        )
      )?.subjectId,
    ).toBe(quote.reservationId);

    await expect(
      reservations.confirmQuote(DESK, quote.reservationId),
    ).rejects.toMatchObject({ reason: "not_a_quote" });
  });

  it("lapses, is refused at confirmation, and is released by the desk that may cancel", async () => {
    const quote = await reservations.createReservation(
      DESK,
      await booking({ holdExpiresOn: await isoDay(2) }),
    );
    await owner.$executeRawUnsafe(
      `update public.reservations
          set hold_expires_at = now() - interval '1 hour'
        where id = $1::uuid`,
      quote.reservationId,
    );
    await expect(
      reservations.confirmQuote(DESK, quote.reservationId),
    ).rejects.toMatchObject({ reason: "lapsed" });

    const lapsed = (await reservations.listReservations(DESK, PROPERTY)).find(
      (candidate) => candidate.reservationId === quote.reservationId,
    );
    expect(lapsed?.holdLapsed).toBe(true);

    await expect(
      reservations.releaseExpiredHolds(HOUSEKEEPER, PROPERTY),
    ).rejects.toBeInstanceOf(QuoteError);
    expect(
      await reservations.releaseExpiredHolds(DESK, PROPERTY),
    ).toBeGreaterThanOrEqual(1);
    expect(await statusOf(quote.reservationId)).toBe("cancelled");
    expect(
      (
        await latestRecord(
          owner,
          "reservation.quote_lapsed",
          quote.reservationId,
        )
      )?.subjectId,
    ).toBe(quote.reservationId);
  });
});

describe("a group booking", () => {
  it("takes every room under one code for one contact, in one transaction", async () => {
    const rooms = [await aUnit(), await aUnit(), await aUnit()];
    const created = await reservations.createBookingGroup(DESK, {
      propertyId: PROPERTY,
      groupName: `Wedding party ${SUFFIX}`,
      companyName: "Acme Events",
      notes: "arriving by coach",
      contact: {
        guestName: `Group Contact ${SUFFIX}`,
        guestEmail: `contact-${SUFFIX}@example.test`,
        guestPhone: null,
      },
      startsOn: await isoDay(10),
      endsOn: await isoDay(12),
      bookingSource: "agency",
      rooms: [
        {
          accommodationUnitId: rooms[0]!,
          quotedRateMinor: null,
          quotedCurrency: null,
          adults: 2,
        },
        {
          accommodationUnitId: rooms[1]!,
          quotedRateMinor: null,
          quotedCurrency: null,
          children: 1,
        },
        {
          accommodationUnitId: rooms[2]!,
          quotedRateMinor: null,
          quotedCurrency: null,
          guest: {
            guestName: `Second Guest ${SUFFIX}`,
            guestEmail: null,
            guestPhone: null,
          },
        },
      ],
    });
    expect(created.reservations).toHaveLength(3);
    expect(created.code).toMatch(/^G[0-9A-F]{6}$/i);

    const listed = (await reservations.listReservations(DESK, PROPERTY)).filter(
      (row) => row.group?.groupId === created.groupId,
    );
    expect(listed).toHaveLength(3);
    expect(
      listed.every((row) => row.group?.name === `Wedding party ${SUFFIX}`),
    ).toBe(true);
    expect(listed.every((row) => row.bookingSource === "agency")).toBe(true);
    expect(new Set(listed.map((row) => row.guestId)).size).toBe(2);

    const record = await latestRecord(
      owner,
      "booking_group.created",
      created.groupId,
    );
    expect(record?.locationId).toBe(PROPERTY);
    expect(record?.context).toMatchObject({ rooms: 3 });
  });

  it("leaves nothing behind when one room cannot be had, and says which", async () => {
    const free = await aUnit();
    const taken = await aUnit();
    await reservations.createReservation(
      DESK,
      await booking({
        accommodationUnitId: taken,
        startsOn: await isoDay(20),
        endsOn: await isoDay(22),
      }),
    );
    const [before] = await owner.$queryRawUnsafe<
      { groups: number; bookings: number }[]
    >(
      `select (select count(*)::int from public.booking_groups where property_id = $1::uuid) as groups,
              (select count(*)::int from public.reservations where property_id = $1::uuid) as bookings`,
      PROPERTY,
    );

    const attempt = reservations.createBookingGroup(DESK, {
      propertyId: PROPERTY,
      groupName: `Doomed group ${SUFFIX}`,
      contact: {
        guestName: `Doomed Contact ${SUFFIX}`,
        guestEmail: null,
        guestPhone: null,
      },
      startsOn: await isoDay(20),
      endsOn: await isoDay(22),
      rooms: [
        {
          accommodationUnitId: free,
          quotedRateMinor: null,
          quotedCurrency: null,
        },
        {
          accommodationUnitId: taken,
          quotedRateMinor: null,
          quotedCurrency: null,
        },
      ],
    });
    await expect(attempt).rejects.toBeInstanceOf(BookingGroupRoomError);
    const error = (await attempt.catch(
      (e: unknown) => e,
    )) as BookingGroupRoomError;
    expect(error.room).toBe(1);
    expect(error.refusal).toBeInstanceOf(UnitUnavailableError);

    const [after] = await owner.$queryRawUnsafe<
      { groups: number; bookings: number }[]
    >(
      `select (select count(*)::int from public.booking_groups where property_id = $1::uuid) as groups,
              (select count(*)::int from public.reservations where property_id = $1::uuid) as bookings`,
      PROPERTY,
    );
    expect(after).toEqual(before);
    const [guest] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.guests where full_name = $1`,
      `Doomed Contact ${SUFFIX}`,
    );
    expect(guest?.n).toBe(0);
  });

  it("is refused for a role that may not book, and for a group of no rooms", async () => {
    const group = {
      propertyId: PROPERTY,
      groupName: `Refused group ${SUFFIX}`,
      contact: {
        guestName: `Refused Contact ${SUFFIX}`,
        guestEmail: null,
        guestPhone: null,
      },
      startsOn: await isoDay(30),
      endsOn: await isoDay(31),
      rooms: [
        {
          accommodationUnitId: await aUnit(),
          quotedRateMinor: null,
          quotedCurrency: null,
        },
      ],
    };
    await expect(
      reservations.createBookingGroup(HOUSEKEEPER, group),
    ).rejects.toMatchObject({ name: "ReservationRefusedError" });
    await expect(
      reservations.createBookingGroup(DESK, { ...group, rooms: [] }),
    ).rejects.toMatchObject({ name: "BookingDetailError", field: "rooms" });
  });

  it("puts an existing email to the desk before any room is taken", async () => {
    const email = `groupmatch-${SUFFIX}@example.test`;
    await reservations.createReservation(
      DESK,
      await booking({
        guestName: `Known Contact ${SUFFIX}`,
        guestEmail: email,
        startsOn: await isoDay(40),
        endsOn: await isoDay(41),
      }),
    );
    await expect(
      reservations.createBookingGroup(DESK, {
        propertyId: PROPERTY,
        groupName: `Match group ${SUFFIX}`,
        contact: {
          guestName: `Different Name ${SUFFIX}`,
          guestEmail: email,
          guestPhone: null,
        },
        startsOn: await isoDay(40),
        endsOn: await isoDay(41),
        rooms: [
          {
            accommodationUnitId: await aUnit(),
            quotedRateMinor: null,
            quotedCurrency: null,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ExistingGuestMatchError);
  });
});
