/**
 * A booking made on the storefront is written to its guest, through the
 * outbox, as the worker (SF-DEF-02, NT-DEF-01, NT-DEF-06, ADR 0087).
 *
 * The pgTAP suite proves what the definers answer one statement at a time. This
 * proves the path they sit on: that the event the booking publishes, delivered
 * by the real dispatcher under the worker's role and context, becomes exactly
 * one queued email in the language the guest booked in, that delivering it
 * again queues nothing, that a request-only page promises nothing it has not
 * agreed to, and that a suppressed address is not handed to a transport.
 *
 * Each test brings its own Organization: a Reservation is history that is never
 * deleted.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import { createOutboxDispatcher } from "../../packages/platform/outbox/src";
import {
  createStorefrontModule,
  type BookingRequest,
  type Caller,
  type ListingInput,
} from "../../packages/ranza/storefront/src";
import { subscriptions } from "../../apps/worker/src/outbox/subscriptions";

const owner = createPrismaClient(process.env.DIRECT_URL!);
const prisma = createPrismaClient(process.env.DATABASE_URL!);
const workerDb = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const storefront = createStorefrontModule({ db: prisma });
const dispatcher = createOutboxDispatcher({ db: workerDb });

const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

afterAll(async () => {
  await Promise.all([
    owner.$disconnect(),
    prisma.$disconnect(),
    workerDb.$disconnect(),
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

interface Queued {
  channel: string;
  recipient: string;
  locale: string;
  template_key: string;
  subject: string;
  body_text: string;
  status: string;
}

async function queuedFor(f: Fixture): Promise<Queued[]> {
  return owner.$queryRawUnsafe<Queued[]>(
    `select channel, recipient, locale, template_key, subject, body_text, status
       from notifications.messages
      where organization_id = $1::uuid and idempotency_key like 'direct_booking:%'`,
    f.organization,
  );
}

/**
 * Delivers until this Organization's events are settled. Other suites leave
 * events of their own in the shared outbox, so a fixed number of passes can end
 * before the dispatcher reaches these.
 */
async function deliver(f: Fixture): Promise<void> {
  for (let pass = 0; pass < 200; pass += 1) {
    const [row] = await owner.$queryRawUnsafe<{ n: bigint }[]>(
      `select count(*) as n from outbox.events
        where organization_id = $1::uuid
          and published_at is null and dead_at is null`,
      f.organization,
    );
    if (Number(row?.n ?? 0) === 0) return;
    await dispatcher.dispatch(subscriptions);
  }
  throw new Error(
    "this Organization's events were not delivered in 200 passes",
  );
}

describe("a storefront booking is written to, through the outbox", () => {
  it("SF-DEF-02: an instant booking queues one confirmation in the guest's language, once", async () => {
    const f = await seed("notify-instant");
    await storefront.saveListing(f.admin, listing(f));
    const request = booking(f, f.rooms[0]!.id, {
      email: `ada-${TAG}@example.test`,
      locale: "ar",
    });
    const result = await storefront.createBooking(request, stranger());
    expect(result.kind).toBe("booked");
    if (result.kind !== "booked") throw new Error("not booked");

    await deliver(f);
    const [message, ...others] = await queuedFor(f);
    expect(others).toEqual([]);
    expect(message).toMatchObject({
      channel: "email",
      recipient: `ada-${TAG}@example.test`,
      locale: "ar",
      status: "queued",
    });
    expect(message!.body_text).toContain(result.confirmationCode);

    // Delivered again, as a redelivery would be: nothing more is queued.
    await owner.$executeRawUnsafe(
      `update outbox.events set published_at = null
        where organization_id = $1::uuid and event_type = 'reservation.direct_booked'`,
      f.organization,
    );
    await owner.$executeRawUnsafe(
      `delete from outbox.deliveries where organization_id = $1::uuid
          and consumer = 'notifications.writeToGuestOnDirectBooking'`,
      f.organization,
    );
    await deliver(f);
    expect(await queuedFor(f)).toHaveLength(1);
  });

  it("SF-DEF-02: a request-only booking says the room is not held yet", async () => {
    const f = await seed("notify-request");
    await storefront.saveListing(
      f.admin,
      listing(f, { bookingMode: "request_only" }),
    );
    const result = await storefront.createBooking(
      booking(f, f.rooms[0]!.id, { locale: "en" }),
      stranger(),
    );
    expect(result.kind).toBe("requested");

    await deliver(f);
    const [message] = await queuedFor(f);
    expect(message).toBeDefined();
    expect(message!.template_key).toBe("booking_request_received");
    expect(message!.body_text.toLowerCase()).toContain("not");
  });

  it("NT-DEF-13: an address that bounced is not handed to a transport", async () => {
    const f = await seed("notify-suppressed");
    await storefront.saveListing(f.admin, listing(f));
    const email = `bounced-${TAG}@example.test`;
    await storefront.createBooking(
      booking(f, f.rooms[0]!.id, { email }),
      stranger(),
    );
    await deliver(f);
    await owner.$executeRawUnsafe(
      `update notifications.messages set provider_message_id = $2, status = 'sent', sent_at = now()
        where organization_id = $1::uuid and idempotency_key like 'direct_booking:%'`,
      f.organization,
      `re_${TAG}`,
    );
    const [recorded] = await workerDb.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, 'it.bounce')",
        f.organization,
      );
      return tx.$queryRawUnsafe<{ recorded: boolean }[]>(
        `select notifications.record_suppression($1, 'hard_bounce', $2) as recorded`,
        `re_${TAG}`,
        `evt_${TAG}`,
      );
    });
    expect(recorded!.recorded).toBe(true);

    // A second booking to the same address, now suppressed, is claimed as such.
    await storefront.createBooking(
      booking(f, f.rooms[1]!.id, { email }),
      stranger(),
    );
    await deliver(f);
    const due = await owner.$queryRawUnsafe<{ id: string }[]>(
      `select id from notifications.messages
        where organization_id = $1::uuid and status = 'queued'`,
      f.organization,
    );
    expect(due).toHaveLength(1);
    const claimed = await workerDb.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, 'it.claim')",
        f.organization,
      );
      return tx.$queryRawUnsafe<unknown[]>(
        `select * from notifications.claim_message($1::uuid)`,
        due[0]!.id,
      );
    });
    expect(claimed).toEqual([]);
    const messages = await queuedFor(f);
    expect(messages.map((m) => m.status).sort()).toEqual([
      "sent",
      "suppressed",
    ]);
  });
});
