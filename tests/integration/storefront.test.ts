/**
 * The public storefront against a real database, through the module, as
 * `ranza_app` (SF-*, ADR 0082).
 *
 * The pgTAP suite proves what each definer, policy and grant admits one
 * statement at a time. This proves the paths they sit on: that what an Owner
 * publishes is what a stranger's page reads, that a booking is one Reservation
 * however many times it is sent, that two strangers fighting for the last room
 * end with one booking and one refusal, that the anti-bot layer refuses before
 * anything is written, and that a refusal a person can act on is a value.
 *
 * Each test brings its own Organization, because a Reservation is history that
 * is never deleted and a fixed id would find yesterday's.
 *
 * Breaks that were run, and what went red:
 *   the module's anti-bot check removed                          SF-S4-34 (a Reservation existed after a refusal)
 *   the module's price comparison disabled                       SF-S4-33 (the stale total was booked)
 *   the module's `replayed` flag forced to false                 SF-S4-03
 *   the booking definer's advisory lock, overlap check and its
 *   exclusion_violation handler all removed                      SF-S4-05 (the loser got the raw 23P01 instead of "unavailable")
 *   With only the lock and the overlap check removed the race stays green:
 *   the table's exclusion constraint and the handler still end with one
 *   booking and one refusal, which is the layering SF-S4-05 is there to prove.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  StorefrontInputError,
  StorefrontListingError,
  StorefrontRefusedError,
  createStorefrontModule,
  type BookingRequest,
  type Caller,
  type ListingInput,
} from "../../packages/ranza/storefront/src";

const owner = createPrismaClient(process.env.DIRECT_URL!);
const prisma = createPrismaClient(process.env.DATABASE_URL!);
// A second connection of its own, so two strangers are two sessions and the
// race is the database's and not one pool's.
const second = createPrismaClient(process.env.DATABASE_URL!);
const storefront = createStorefrontModule({ db: prisma });
const storefrontTwo = createStorefrontModule({ db: second });

const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

afterAll(async () => {
  await Promise.all([
    owner.$disconnect(),
    prisma.$disconnect(),
    second.$disconnect(),
  ]);
});

interface Fixture {
  organization: string;
  property: string;
  slug: string;
  admin: string;
  frontDesk: string;
  /** Two plain rooms, each priced 1500.00 a night. */
  rooms: { id: string; name: string }[];
  today: string;
}

async function exec(sql: string, ...values: unknown[]): Promise<void> {
  await owner.$executeRawUnsafe(sql, ...values);
}

async function seed(label: string): Promise<Fixture> {
  const f: Fixture = {
    organization: randomUUID(),
    property: randomUUID(),
    slug: `sf-it-${label}-${TAG}`,
    admin: randomUUID(),
    frontDesk: randomUUID(),
    rooms: [
      { id: randomUUID(), name: `IT-${label}-1` },
      { id: randomUUID(), name: `IT-${label}-2` },
    ],
    today: "",
  };
  for (const [id, who] of [
    [f.admin, "owner"],
    [f.frontDesk, "desk"],
  ] as const) {
    await exec(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `sf-${TAG}-${label}-${who}@example.test`,
    );
  }
  await exec(
    `insert into public.organizations (id, name, status) values ($1::uuid, $2, 'active')`,
    f.organization,
    `Storefront Integration ${label} ${TAG}`,
  );
  await exec(
    `insert into public.properties (id, organization_id, name) values ($1::uuid, $2::uuid, $3)`,
    f.property,
    f.organization,
    `Storefront House ${label}`,
  );
  await exec(
    `insert into public.subscriptions (organization_id, status) values ($1::uuid, 'active')`,
    f.organization,
  );
  await exec(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1::uuid, 'platform_core', 'active'), ($1::uuid, 'front_office', 'active')`,
    f.organization,
  );
  await exec(
    `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $2::uuid, 'configuration', true), ($1::uuid, $2::uuid, 'direct_booking', true)`,
    f.property,
    f.organization,
  );
  for (const [id, role] of [
    [f.admin, "owner"],
    [f.frontDesk, "front_desk"],
  ] as const) {
    await exec(
      `insert into public.organization_memberships
         (organization_id, user_id, role, role_scope_id, access_scope)
       values ($1::uuid, $2::uuid, $3, $4::uuid, 'organization_wide')`,
      f.organization,
      id,
      role,
      SHIPPED,
    );
  }
  for (const room of f.rooms) {
    await exec(
      `insert into public.accommodation_units
         (id, property_id, organization_id, name, unit_type, capacity)
       values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
      room.id,
      f.property,
      f.organization,
      room.name,
    );
  }
  await exec(
    `insert into public.property_rates (organization_id, property_id, unit_type, amount_minor)
     values ($1::uuid, $2::uuid, 'room', 150000)`,
    f.organization,
    f.property,
  );
  const [row] = await owner.$queryRawUnsafe<{ today: string }[]>(
    `select to_char(app.property_today($1::uuid), 'YYYY-MM-DD') as today`,
    f.property,
  );
  f.today = row!.today;
  return f;
}

function listing(
  f: Fixture,
  overrides: Partial<ListingInput> = {},
): ListingInput {
  return {
    propertyId: f.property,
    slug: f.slug,
    isPublished: true,
    headline: { tr: null, en: "Rooms by the sea", ar: null },
    description: { tr: null, en: null, ar: null },
    cancellationPolicy: { tr: null, en: null, ar: null },
    city: "Istanbul",
    countryCode: "TR",
    checkInTime: "14:00",
    checkOutTime: "11:00",
    bookingMode: "instant_confirmed",
    reason: "integration test",
    ...overrides,
  };
}

/** A date `days` after the Property's today, as `YYYY-MM-DD`. */
function inDays(today: string, days: number): string {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

let callerCounter = 0;
/** A caller of its own, so no test is another's rate limit. */
function stranger(): Caller {
  callerCounter += 1;
  return {
    ip: `203.0.113.${(callerCounter % 250) + 1}-${TAG}-${callerCounter}`,
    antiBotToken: null,
  };
}

function booking(
  f: Fixture,
  roomId: string,
  overrides: Partial<BookingRequest> = {},
): BookingRequest {
  return {
    slug: f.slug,
    unitId: roomId,
    startsOn: inDays(f.today, 10),
    endsOn: inDays(f.today, 12),
    adults: 2,
    children: 0,
    firstName: "Ada",
    lastName: "Stranger",
    email: `stranger-${randomUUID().slice(0, 8)}@example.test`,
    phone: null,
    notes: null,
    idempotencyKey: `it-${randomUUID()}`,
    ...overrides,
  };
}

async function reservationsFor(f: Fixture, roomId?: string): Promise<number> {
  const [row] = await owner.$queryRawUnsafe<{ n: bigint }[]>(
    `select count(*) as n from public.reservations
      where property_id = $1::uuid and booking_source = 'direct_web'
        and ($2::uuid is null or accommodation_unit_id = $2::uuid)`,
    f.property,
    roomId ?? null,
  );
  return Number(row?.n ?? 0);
}

describe("the storefront, through the module, against a real database", () => {
  it("SF-S1-01: an Owner publishes a page and a stranger reads it back without an identifier", async () => {
    const f = await seed("publish");
    const saved = await storefront.saveListing(f.admin, listing(f));
    expect(saved).toEqual({ slug: f.slug, isPublished: true, changed: true });

    const page = await storefront.resolveProperty(null, f.slug);
    expect(page).not.toBeNull();
    expect(page!.propertyName).toBe("Storefront House publish");
    expect(page!.headline.en).toBe("Rooms by the sea");
    expect(page!.checkInTime).toBe("14:00");
    expect(page!.currency).toBe("TRY");
    expect(Object.keys(page!).sort()).not.toContain("propertyId");
    expect(JSON.stringify(page)).not.toContain(f.property);
    expect(JSON.stringify(page)).not.toContain(f.organization);

    const settings = await storefront.listingSettings(f.admin, f.property);
    expect(settings.directBookingAvailable).toBe(true);
    expect(settings.listing?.slug).toBe(f.slug);
  });

  it("SF-S1-02: saving the same page again reports no change", async () => {
    const f = await seed("same");
    await storefront.saveListing(f.admin, listing(f));
    const again = await storefront.saveListing(f.admin, listing(f));
    expect(again.changed).toBe(false);
  });

  it("SF-S1-03: an address another Property holds is a StorefrontListingError", async () => {
    const first = await seed("taken-a");
    const second = await seed("taken-b");
    await storefront.saveListing(first.admin, listing(first));
    await expect(
      storefront.saveListing(
        second.admin,
        listing(second, { slug: first.slug }),
      ),
    ).rejects.toMatchObject({
      name: StorefrontListingError.name,
      reason: "slug_taken",
    });
  });

  it("SF-S1-04: an address that is not an address is refused before any statement", async () => {
    const f = await seed("badslug");
    await expect(
      storefront.saveListing(f.admin, listing(f, { slug: "Not An Address" })),
    ).rejects.toBeInstanceOf(StorefrontInputError);
  });

  it("SF-S1-14: front desk, without configuration.manage, is refused and the page does not exist", async () => {
    const f = await seed("desk");
    await expect(
      storefront.saveListing(f.frontDesk, listing(f)),
    ).rejects.toBeInstanceOf(StorefrontRefusedError);
    expect(await storefront.resolveProperty(null, f.slug)).toBeNull();
  });

  it("SF-S2-04b: switching direct booking off removes the page at once, without editing it", async () => {
    const f = await seed("off");
    await storefront.saveListing(f.admin, listing(f));
    expect(await storefront.resolveProperty(null, f.slug)).not.toBeNull();

    await exec(
      `update public.property_capabilities set enabled = false
        where property_id = $1::uuid and capability_key = 'direct_booking'`,
      f.property,
    );
    expect(await storefront.resolveProperty(null, f.slug)).toBeNull();
    expect(
      await storefront.searchAvailability({
        slug: f.slug,
        startsOn: inDays(f.today, 10),
        endsOn: inDays(f.today, 12),
        guests: 2,
      }),
    ).toEqual([]);
    const result = await storefront.createBooking(
      booking(f, f.rooms[0]!.id),
      stranger(),
    );
    expect(result.kind).toBe("not_found");
    expect(await reservationsFor(f)).toBe(0);

    await exec(
      `update public.property_capabilities set enabled = true
        where property_id = $1::uuid and capability_key = 'direct_booking'`,
      f.property,
    );
    expect(await storefront.resolveProperty(null, f.slug)).not.toBeNull();
  });

  it("SF-S4-01: a stranger searches, books at the exact total, and the room leaves the list", async () => {
    const f = await seed("book");
    await storefront.saveListing(f.admin, listing(f));
    const search = {
      slug: f.slug,
      startsOn: inDays(f.today, 10),
      endsOn: inDays(f.today, 12),
      guests: 2,
    };
    const offers = await storefront.searchAvailability(search);
    expect(offers.map((offer) => offer.unitName).sort()).toEqual(
      f.rooms.map((room) => room.name).sort(),
    );
    expect(offers[0]).toMatchObject({
      nights: 2,
      nightlyMinor: 150000,
      totalMinor: 300000,
      currency: "TRY",
    });

    const result = await storefront.createBooking(
      booking(f, f.rooms[0]!.id, { expectedTotalMinor: 300000 }),
      stranger(),
    );
    expect(result).toMatchObject({
      kind: "booked",
      replayed: false,
      totalMinor: 300000,
      nights: 2,
    });
    const after = await storefront.searchAvailability(search);
    expect(after.map((offer) => offer.unitId)).toEqual([f.rooms[1]!.id]);
  });

  it("SF-S4-03: a key sent twice is one booking, and the second answer says so", async () => {
    const f = await seed("replay");
    await storefront.saveListing(f.admin, listing(f));
    const request = booking(f, f.rooms[0]!.id);
    const caller = stranger();
    const first = await storefront.createBooking(request, caller);
    const again = await storefront.createBooking(request, caller);
    expect(first.kind).toBe("booked");
    expect(again).toMatchObject({ kind: "booked", replayed: true });
    expect("confirmationCode" in again && again.confirmationCode).toBe(
      "confirmationCode" in first && first.confirmationCode,
    );
    expect(await reservationsFor(f)).toBe(1);
  });

  it("SF-S4-05: two strangers fighting for the last room end with one booking and one refusal", async () => {
    const f = await seed("race");
    await storefront.saveListing(f.admin, listing(f));
    // One room only: the second is blocked out of the sale.
    await exec(
      `update public.accommodation_units set status = 'blocked', status_reason = 'integration'
        where id = $1::uuid`,
      f.rooms[1]!.id,
    );
    const room = f.rooms[0]!.id;
    for (let round = 0; round < 3; round += 1) {
      const startsOn = inDays(f.today, 20 + round * 5);
      const endsOn = inDays(f.today, 22 + round * 5);
      const [one, other] = await Promise.all([
        storefront.createBooking(
          booking(f, room, { startsOn, endsOn, firstName: "First" }),
          stranger(),
        ),
        storefrontTwo.createBooking(
          booking(f, room, { startsOn, endsOn, firstName: "Second" }),
          stranger(),
        ),
      ]);
      expect([one.kind, other.kind].sort()).toEqual(["booked", "unavailable"]);
    }
    expect(await reservationsFor(f, room)).toBe(3);
  });

  it("SF-S4-33: a price that changed since the page was drawn is refused and nothing is booked", async () => {
    const f = await seed("price");
    await storefront.saveListing(f.admin, listing(f));
    const stale = booking(f, f.rooms[0]!.id, { expectedTotalMinor: 250000 });
    const result = await storefront.createBooking(stale, stranger());
    expect(result.kind).toBe("price_changed");
    expect(await reservationsFor(f)).toBe(0);
  });

  it("SF-S4-34: an anti-bot refusal writes nothing and spends no room", async () => {
    const f = await seed("antibot");
    const guarded = createStorefrontModule({
      db: prisma,
      antiBot: { verify: async () => false },
    });
    await storefront.saveListing(f.admin, listing(f));
    const result = await guarded.createBooking(
      booking(f, f.rooms[0]!.id),
      stranger(),
    );
    expect(result.kind).toBe("verification_failed");
    expect(await reservationsFor(f)).toBe(0);
    const [leads] = await owner.$queryRawUnsafe<{ n: bigint }[]>(
      `select count(*) as n from public.storefront_leads where organization_id = $1::uuid`,
      f.organization,
    );
    expect(Number(leads?.n)).toBe(0);
  });

  it("SF-S4-19: a request the form could not have sent is a StorefrontInputError before any statement", async () => {
    const f = await seed("invalid");
    await storefront.saveListing(f.admin, listing(f));
    await expect(
      storefront.createBooking(
        booking(f, f.rooms[0]!.id, { email: "not-an-email" }),
        stranger(),
      ),
    ).rejects.toBeInstanceOf(StorefrontInputError);
    await expect(
      storefront.createBooking(
        booking(f, f.rooms[0]!.id, { adults: 0 }),
        stranger(),
      ),
    ).rejects.toBeInstanceOf(StorefrontInputError);
    expect(await reservationsFor(f)).toBe(0);
  });

  it("SF-S4-22: a seventh booking from one address in the hour is a value, not an error", async () => {
    const f = await seed("burst");
    await storefront.saveListing(f.admin, listing(f));
    const caller = stranger();
    const kinds: string[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const startsOn = inDays(f.today, 30 + attempt * 3);
      const result = await storefront.createBooking(
        booking(f, f.rooms[0]!.id, { startsOn, endsOn: inDays(startsOn, 1) }),
        caller,
      );
      kinds.push(result.kind);
    }
    expect(kinds).toEqual([
      "booked",
      "booked",
      "booked",
      "booked",
      "booked",
      "booked",
      "rate_limited",
    ]);
  });

  it("SF-S5-01: a request-only page records a request and the room stays on offer", async () => {
    const f = await seed("request");
    await storefront.saveListing(
      f.admin,
      listing(f, { bookingMode: "request_only" }),
    );
    const search = {
      slug: f.slug,
      startsOn: inDays(f.today, 10),
      endsOn: inDays(f.today, 12),
      guests: 2,
    };
    const result = await storefront.createBooking(
      booking(f, f.rooms[0]!.id),
      stranger(),
    );
    expect(result.kind).toBe("requested");
    const offers = await storefront.searchAvailability(search);
    expect(offers).toHaveLength(2);
  });

  it("SF-S6-06: a sixth demo request from one address in the hour is refused and the five are kept", async () => {
    const caller = stranger();
    const kinds: string[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const result = await storefront.submitLead(
        {
          kind: "platform_demo",
          slug: null,
          fullName: "Demo Asker",
          email: `demo-${TAG}-${attempt}@example.test`,
          phone: null,
          companyName: `Asker ${TAG}`,
          propertyCount: 3,
          locale: "en",
          message: null,
          sourceHost: null,
        },
        caller,
      );
      kinds.push(result.kind);
    }
    expect(kinds).toEqual([
      "accepted",
      "accepted",
      "accepted",
      "accepted",
      "accepted",
      "rate_limited",
    ]);
    const [row] = await owner.$queryRawUnsafe<{ n: bigint }[]>(
      `select count(*) as n from public.storefront_leads where company_name = $1`,
      `Asker ${TAG}`,
    );
    expect(Number(row?.n)).toBe(5);
  });
});
