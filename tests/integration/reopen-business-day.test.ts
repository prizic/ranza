/**
 * Reopening a closed business day (CD-DEF-02, RANZ-90; ADR 0068), against a
 * real database as the runtime role.
 *
 * The pgTAP suite proves the rules the database holds. This proves the command
 * in front of them: that the audit record and the event are written in the
 * transaction that reopened, that the screen's read follows the close in
 * effect, and — the point of the whole design — that closing a reopened day
 * again does not charge its room nights a second time.
 *
 * Watched go red: the close-in-effect predicate taken out of the stamp
 * (re-closing a reopened day is then refused as already closed).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import {
  createBusinessDayModule,
  ReopenDayError,
} from "../../packages/ranza/business-day/src";
import { createReservationsModule } from "../../packages/ranza/reservations/src";

const ORG = randomUUID();
const OWNER = randomUUID();
const DESK = randomUUID();
const GUEST = randomUUID();
const REASON = "closed before a Guest was charged";

const app = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const days = createBusinessDayModule({ db: app });
const reservations = createReservationsModule({ db: app });

async function aProperty(): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency)
     values ($1::uuid, $2::uuid, 'Reopen Property ' || $1::text, 'TRY')`,
    id,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'front_desk', true), ($1, $2, 'finance', true)`,
    id,
    ORG,
  );
  return id;
}

async function day(propertyId: string, offset: number): Promise<string> {
  const [row] = await owner.$queryRawUnsafe<{ day: string }[]>(
    `select to_char(app.property_today($1::uuid) + $2::int, 'YYYY-MM-DD') as day`,
    propertyId,
    offset,
  );
  return row!.day;
}

/** A priced Guest in house since yesterday, so that closing yesterday charges a night. */
async function aGuestInHouseSinceYesterday(propertyId: string) {
  const unitId = randomUUID();
  const reservationId = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1, $2, $3, $4, 'room', 2)`,
    unitId,
    propertyId,
    ORG,
    `RO-${unitId.slice(0, 8)}`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id,
        stay_type, status, starts_on, ends_on)
     values ($1, $2, $3, $4, $5, 'guest', 'confirmed',
             app.property_today($3::uuid) - 1, app.property_today($3::uuid) + 2)`,
    reservationId,
    ORG,
    propertyId,
    unitId,
    GUEST,
  );
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`set local session_replication_role = replica`);
    await tx.$executeRawUnsafe(
      `update public.reservations
          set nightly_rate_minor = 10000, rate_currency = 'TRY'
        where id = $1::uuid`,
      reservationId,
    );
  });
  const checkedIn = await reservations.checkIn(OWNER, reservationId);
  // A check-in begins the Stay today; the Guest is moved back a day so that
  // yesterday had a night in it to charge.
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`set local session_replication_role = replica`);
    await tx.$executeRawUnsafe(
      `update public.stays
          set starts_on = app.property_today(property_id) - 1
        where id = $1::uuid`,
      checkedIn.stayId,
    );
  });
  return checkedIn;
}

const roomNightLines = async (folioId: string) =>
  (
    await owner.$queryRawUnsafe<{ count: number }[]>(
      `select count(*)::int as count from public.folio_lines
        where folio_id = $1::uuid and source = 'room_night'`,
      folioId,
    )
  )[0]!.count;

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1,$3), ($2,$4)`,
    OWNER,
    DESK,
    `reopen-owner-${OWNER}@example.test`,
    `reopen-desk-${DESK}@example.test`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Reopen the Day Organization', 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1, 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key)
     values ($1, 'front_office'), ($1, 'billing_folios')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1, $2, 'owner', 'organization_wide'),
            ($1, $3, 'front_desk', 'organization_wide')`,
    ORG,
    OWNER,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.guests (id, organization_id, full_name)
     values ($1, $2, 'Reopen Guest')`,
    GUEST,
    ORG,
  );
});

afterAll(async () => {
  await owner.$executeRawUnsafe(
    `delete from outbox.events where organization_id = '${ORG}'`,
  );
  await Promise.all([app.$disconnect(), owner.$disconnect()]);
});

describe("reopening a closed day", () => {
  it("reopens it with a reason, records who and why, and tells the rest of the product", async () => {
    const property = await aProperty();
    const yesterday = await day(property, -1);
    const closed = await days.closeDay(OWNER, property, yesterday, null);

    const reopened = await days.reopenDay(OWNER, property, yesterday, REASON);
    expect(reopened).toMatchObject({
      closeId: closed.closeId,
      businessDate: yesterday,
    });

    const record = await latestRecord(
      owner,
      "business_day.reopened",
      closed.closeId,
    );
    expect(record?.locationId).toBe(property);
    expect(record?.reason).toBe(REASON);
    expect(record?.context).toMatchObject({ businessDate: yesterday });

    const events = await owner.$queryRawUnsafe<{ eventType: string }[]>(
      `select event_type as "eventType" from outbox.events
        where payload->>'closeId' = $1 order by occurred_at, id`,
      closed.closeId,
    );
    expect(events.map((event) => event.eventType)).toEqual([
      "business_day.closed",
      "business_day.reopened",
    ]);
  });

  it("is shown as waiting again, with the close it undid gone from the list of closes in effect", async () => {
    const property = await aProperty();
    const yesterday = await day(property, -1);
    await days.closeDay(OWNER, property, yesterday, null);
    expect((await days.getCloseTheDay(OWNER, property))?.recent).toHaveLength(
      1,
    );

    await days.reopenDay(OWNER, property, yesterday, REASON);

    const view = await days.getCloseTheDay(OWNER, property);
    expect(view?.recent).toHaveLength(0);
    expect(view?.dayToClose).toBe(yesterday);
    expect(view?.mayReopen).toBe(true);
    expect(await days.daysWaiting(OWNER, property)).toMatchObject({
      count: 1,
      oldest: yesterday,
    });
  });

  it("closes again, and does not charge the room night a second time", async () => {
    const property = await aProperty();
    const { folioId } = await aGuestInHouseSinceYesterday(property);
    const yesterday = await day(property, -1);

    await days.closeDay(OWNER, property, yesterday, "Guest still in house");
    expect(await roomNightLines(folioId!)).toBe(1);

    await days.reopenDay(OWNER, property, yesterday, REASON);
    // Reopening takes nothing back: the night stays charged.
    expect(await roomNightLines(folioId!)).toBe(1);

    await days.closeDay(OWNER, property, yesterday, "Guest still in house");
    expect(await roomNightLines(folioId!)).toBe(1);

    const [counts] = await owner.$queryRawUnsafe<
      { total: number; effective: number }[]
    >(
      `select count(*)::int as total,
              count(*) filter (where reopened_at is null)::int as effective
         from public.business_day_closes where property_id = $1::uuid`,
      property,
    );
    expect(counts).toEqual({ total: 2, effective: 1 });
  });

  it("is refused to a desk that may close and not reopen, and writes nothing", async () => {
    const property = await aProperty();
    const yesterday = await day(property, -1);
    const closed = await days.closeDay(DESK, property, yesterday, null);

    await expect(
      days.reopenDay(DESK, property, yesterday, REASON),
    ).rejects.toMatchObject({
      name: "ReopenDayError",
      reason: "not_permitted",
    });
    expect((await days.getCloseTheDay(DESK, property))?.mayReopen).toBe(false);
    await expect(
      latestRecord(owner, "business_day.reopened", closed.closeId),
    ).resolves.toBeUndefined();
  });

  it("measures the reason, and refuses a day that is not closed or not the latest", async () => {
    const property = await aProperty();
    const dayBefore = await day(property, -2);
    const yesterday = await day(property, -1);
    // Two closes in a row: the first at a Property is yesterday, so the history
    // is made by closing yesterday after the day before it was closed.
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `set local session_replication_role = replica`,
      );
      await tx.$executeRawUnsafe(
        `insert into public.business_day_closes
           (organization_id, property_id, business_date, closed_by_job)
         values ($1::uuid, $2::uuid, $3::date, 'test.fixture')`,
        ORG,
        property,
        dayBefore,
      );
    });
    await days.closeDay(OWNER, property, yesterday, null);

    for (const reason of ["", "ab", "x".repeat(2001)]) {
      await expect(
        days.reopenDay(OWNER, property, yesterday, reason),
      ).rejects.toMatchObject({ reason: "reason" });
    }
    await expect(
      days.reopenDay(OWNER, property, await day(property, 0), REASON),
    ).rejects.toMatchObject({ reason: "not_closed" });
    await expect(
      days.reopenDay(OWNER, property, dayBefore, REASON),
    ).rejects.toMatchObject({ reason: "not_latest" });
    await expect(
      days.reopenDay(OWNER, property, "not a day", REASON),
    ).rejects.toThrow();

    await days.reopenDay(OWNER, property, yesterday, REASON);
    await expect(
      days.reopenDay(OWNER, property, yesterday, REASON),
    ).rejects.toBeInstanceOf(ReopenDayError);
  });
});
