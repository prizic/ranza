/**
 * Three front-office reads against a real database: the bookings the cutoff has
 * not reached (CI-S1-21), a booking's own history (AB-DEF-06), and the rooms
 * the change and move previews mark for a Guest they would refuse (RB-DEF-01).
 *
 * The SQL behind each is a read the unit suites cannot reach, so this is where
 * a mistyped column or a wrong join fails. The marking is also held to the
 * database's own answer: a room the preview marks is a room saving refuses.
 *
 * A Property of each run's own; the Organization and the Owner are shared and
 * idempotent.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import { createAccommodationModule } from "../../packages/ranza/accommodation/src";
import {
  GuestNotAdmittedError,
  createReservationsModule,
} from "../../packages/ranza/reservations/src";

const ORG = "b6c00002-0000-4000-8000-000000000001";
const OWNER = "b6c00001-0000-4000-8000-000000000001";
const STRANGER = "b6c00001-0000-4000-8000-000000000009";
const PROPERTY = randomUUID();

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const accommodation = createAccommodationModule({ db: prisma });
const reservations = createReservationsModule({ db: prisma });
const owner = createPrismaClient(process.env.DIRECT_URL!);

let today: string;
let womenOnly: string;
const rooms: string[] = [];

/** A room nobody holds yet: an open-ended Resident takes a room for good. */
function nextRoom(): string {
  const room = rooms.shift();
  if (!room) throw new Error("the suite ran out of rooms");
  return room;
}

function plusDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const resident = (
  unitId: string,
  guestName: string,
  startsOn: string,
  guestGender: "female" | "male" | null = null,
) => ({
  propertyId: PROPERTY,
  accommodationUnitId: unitId,
  guestName,
  guestEmail: null,
  guestPhone: null,
  stayType: "resident" as const,
  startsOn,
  endsOn: null,
  quotedRateMinor: null,
  quotedCurrency: null,
  guestGender,
});

async function addRoom(
  number: string,
  admits: "female" | "male" | null,
): Promise<string> {
  const added = await accommodation.addUnits(OWNER, {
    propertyId: PROPERTY,
    building: null,
    floor: 1,
    unitType: "room",
    firstNumber: number,
    count: 1,
    capacity: 2,
    letByTheBed: false,
    admits,
  });
  return added.unitIds[0]!;
}

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1, 'front-office-reads-owner@example.test'),
       ($2, 'front-office-reads-stranger@example.test')
     on conflict (id) do nothing`,
    OWNER,
    STRANGER,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Front Office Reads Organization', 'active')
     on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status)
     values ($1, 'active')
     on conflict (organization_id) do update set status = 'active'`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1, 'front_office', 'active')
     on conflict (organization_id, module_key) do update set status = 'active'`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1, $2, 'owner', 'organization_wide')
     on conflict (organization_id, user_id) do update
       set status = 'active', revoked_at = null`,
    ORG,
    OWNER,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, operating_model)
     values ($1, $2, $3, 'dormitory')`,
    PROPERTY,
    ORG,
    `Front Office Reads ${PROPERTY.slice(0, 8)}`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'front_desk', true)`,
    PROPERTY,
    ORG,
  );
  const [day] = await owner.$queryRawUnsafe<{ today: string }[]>(
    `select app.property_today($1::uuid)::text as today`,
    PROPERTY,
  );
  today = day!.today;
  womenOnly = await addRoom("101", "female");
  for (const number of ["201", "202", "203", "204", "205", "206", "207"]) {
    rooms.push(await addRoom(number, null));
  }
}, 60_000);

afterAll(async () => {
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("rooms the previews mark for a Guest they would refuse (RB-DEF-01)", () => {
  it("a change preview carries the Guest's gender and each room's, and saving agrees with it", async () => {
    const roomOfTheMan = nextRoom();
    const man = await reservations.createReservation(
      OWNER,
      resident(roomOfTheMan, "Burak Yıldız", plusDays(today, 3), "male"),
    );
    const preview = await reservations.previewChange(
      OWNER,
      man.reservationId,
      plusDays(today, 3),
      null,
    );
    expect(preview.guestGender).toBe("male");
    expect(preview.options.find((o) => o.unitId === womenOnly)?.admits).toBe(
      "female",
    );
    expect(
      preview.options.find((o) => o.unitId === roomOfTheMan)?.admits,
    ).toBeNull();

    // The room the preview marks is the room saving refuses.
    await expect(
      reservations.amendBooking(OWNER, {
        reservationId: man.reservationId,
        startsOn: plusDays(today, 3),
        endsOn: null,
        accommodationUnitId: womenOnly,
        version: preview.version,
        quotedRateMinor: null,
        quotedCurrency: null,
        note: null,
      }),
    ).rejects.toBeInstanceOf(GuestNotAdmittedError);
  });

  it("a Guest with no gender recorded reads as null, and the women's room is refused them too", async () => {
    const created = await reservations.createReservation(
      OWNER,
      resident(nextRoom(), "Nobody Asked", plusDays(today, 10)),
    );
    const preview = await reservations.previewChange(
      OWNER,
      created.reservationId,
      plusDays(today, 10),
      null,
    );
    expect(preview.guestGender).toBeNull();
    await expect(
      reservations.amendBooking(OWNER, {
        reservationId: created.reservationId,
        startsOn: plusDays(today, 10),
        endsOn: null,
        accommodationUnitId: womenOnly,
        version: preview.version,
        quotedRateMinor: null,
        quotedCurrency: null,
        note: null,
      }),
    ).rejects.toBeInstanceOf(GuestNotAdmittedError);
  });

  it("a move preview carries them too, read through the Stay's booking", async () => {
    const roomOfTheMan = nextRoom();
    const created = await reservations.createReservation(
      OWNER,
      resident(roomOfTheMan, "Mert Polat", today, "male"),
    );
    await reservations.checkIn(OWNER, created.reservationId, {
      readinessAcknowledged: true,
    });
    const [stay] = await owner.$queryRawUnsafe<{ id: string }[]>(
      `select id from public.stays where reservation_id = $1::uuid`,
      created.reservationId,
    );
    const preview = await reservations.previewMove(OWNER, stay!.id);
    expect(preview.guestGender).toBe("male");
    expect(preview.options.find((o) => o.unitId === womenOnly)?.admits).toBe(
      "female",
    );
    const others = preview.options.filter((o) => o.unitId !== womenOnly);
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((o) => o.admits === null)).toBe(true);
  });
});

describe("a booking's own history (AB-DEF-06)", () => {
  it("lists a revision with who made it, the room it left and the one it went to, newest first", async () => {
    const roomLeft = nextRoom();
    const created = await reservations.createReservation(
      OWNER,
      resident(roomLeft, "History Guest", plusDays(today, 20), "female"),
    );
    const preview = await reservations.previewChange(
      OWNER,
      created.reservationId,
      plusDays(today, 21),
      null,
    );
    await reservations.amendBooking(OWNER, {
      reservationId: created.reservationId,
      startsOn: plusDays(today, 21),
      endsOn: null,
      accommodationUnitId: womenOnly,
      version: preview.version,
      quotedRateMinor: null,
      quotedCurrency: null,
      note: "The Guest asked",
    });

    const history = await reservations.bookingHistory(
      OWNER,
      created.reservationId,
    );
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      kind: "amended",
      by: OWNER,
      fromStartsOn: plusDays(today, 20),
      toStartsOn: plusDays(today, 21),
      fromUnit: expect.stringMatching(/^20\d$/),
      toUnit: "101",
      note: "The Guest asked",
    });
    expect(new Date(history[0]!.at).toString()).not.toBe("Invalid Date");
  });

  it("includes the status changes of the Stay the booking produced", async () => {
    // Checking in inserts the Stay already in house, so the history starts at
    // the first change of status: the check-out.
    const created = await reservations.createReservation(
      OWNER,
      resident(nextRoom(), "Stay History", today, "male"),
    );
    const { stayId, folioId } = await reservations.checkIn(
      OWNER,
      created.reservationId,
      { readinessAcknowledged: true },
    );
    await reservations.checkOut(OWNER, stayId, {
      folioVersion: folioId ? 0 : null,
      pendingNights: 0,
      pendingMinor: 0,
      earlyDeparture: true,
    });
    const history = await reservations.bookingHistory(
      OWNER,
      created.reservationId,
    );
    const statuses = history.filter((entry) => entry.kind === "stay_status");
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toMatchObject({
      fromStatus: "in_house",
      toStatus: "departed",
      by: OWNER,
    });
  });

  it("is empty for somebody who cannot see the booking, whatever its id", async () => {
    const [booking] = await owner.$queryRawUnsafe<{ id: string }[]>(
      `select id from public.reservations where property_id = $1::uuid limit 1`,
      PROPERTY,
    );
    expect(await reservations.bookingHistory(STRANGER, booking!.id)).toEqual(
      [],
    );
  });
});

describe("bookings the cutoff has not reached (CI-S1-21)", () => {
  it("lists a booking dated for the calendar day while the business date is still yesterday's, and nothing once the cutoff has passed", async (context) => {
    // A zone where it is about five in the morning now, and a cutoff at eleven:
    // the Property's business date is still yesterday's whenever this runs.
    const utcHour = new Date().getUTCHours();
    let offset = (5 - utcHour + 24) % 24;
    if (offset > 14) offset -= 24;
    const zone = offset >= 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
    await owner.$executeRawUnsafe(
      `update public.properties
          set timezone = $2, business_date_cutoff = '11:00:00'
        where id = $1::uuid`,
      PROPERTY,
      zone,
    );
    const [clock] = await owner.$queryRawUnsafe<
      { calendar: string; business: string }[]
    >(
      `select (now() at time zone $2)::date::text as calendar,
              app.property_today($1::uuid)::text  as business`,
      PROPERTY,
      zone,
    );
    // The hour turned over between the two reads above: not worth a flake.
    if (new Date().getUTCHours() !== utcHour) context.skip();
    expect(clock!.business).toBe(plusDays(clock!.calendar, -1));

    const created = await reservations.createReservation(
      OWNER,
      resident(nextRoom(), "Early Guest", clock!.calendar, "male"),
    );
    const later = await reservations.createReservation(
      OWNER,
      resident(
        nextRoom(),
        "Tomorrow Guest",
        plusDays(clock!.calendar, 1),
        "male",
      ),
    );

    const early = await reservations.listEarlyArrivals(OWNER, PROPERTY);
    expect(early.map((row) => row.reservationId)).toContain(
      created.reservationId,
    );
    expect(early.map((row) => row.reservationId)).not.toContain(
      later.reservationId,
    );
    expect(
      early.find((row) => row.reservationId === created.reservationId),
    ).toMatchObject({
      guestName: "Early Guest",
      startsOn: clock!.calendar,
      unitName: expect.any(String),
      mayAmend: true,
    });
    expect(await reservations.listEarlyArrivals(STRANGER, PROPERTY)).toEqual(
      [],
    );

    // The cutoff passes: the business date is the calendar day again, the
    // booking is today's arrival, and the group is empty.
    await owner.$executeRawUnsafe(
      `update public.properties set business_date_cutoff = '03:00:00'
        where id = $1::uuid`,
      PROPERTY,
    );
    expect(await reservations.listEarlyArrivals(OWNER, PROPERTY)).toEqual([]);
  });
});
