/**
 * Taking a check-out back (CO-DIFF-06, PRE-07; ADR 0068), against a real
 * database as the runtime role.
 *
 * The pgTAP suite proves the rules the database holds: who may, which days and
 * Units refuse, that the arrow back is drawn for the command and nothing else.
 * This proves the command in front of them — that the audit record and the
 * event are written in the transaction that reversed, with the reason, and that
 * a Guest who was taken back can be checked out again as any other.
 *
 * Every assertion was watched go red: the audit write removed, the event
 * removed, the reopening of the Folio dropped, the reason bounds loosened.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import { createFoliosModule } from "../../packages/ranza/folios/src";
import {
  CheckOutReversalError,
  createReservationsModule,
  type CheckOutConfirmation,
} from "../../packages/ranza/reservations/src";

const ORG = "d9000002-0000-4000-8000-000000000001";
const PROPERTY = "d9000003-0000-4000-8000-000000000001";
const OWNER = "d9000001-0000-4000-8000-000000000001";
const DESK = "d9000001-0000-4000-8000-000000000002";
const REASON = "pressed on the wrong Guest";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const rival = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const reservations = createReservationsModule({ db: prisma });
const rivalReservations = createReservationsModule({ db: rival });
const folios = createFoliosModule({ db: prisma });

/** One Unit per test: the rows these tests leave behind cannot be removed. */
async function aUnit(): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
    id,
    PROPERTY,
    ORG,
    `CR-${id.slice(0, 8)}`,
  );
  return id;
}

/** A booking from today for `nights`, the Guest still to arrive. */
async function reserve(unitId: string, nights = 3): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `with guest as (
       insert into public.guests (organization_id, full_name)
       values ($2::uuid, 'Reversal Guest') returning id
     )
     insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id,
        stay_type, status, starts_on, ends_on)
     select $1::uuid, $2::uuid, $3::uuid, $4::uuid, guest.id, 'guest', 'confirmed',
            app.property_today(property.id),
            app.property_today(property.id) + $5::int
       from public.properties as property, guest
      where property.id = $3::uuid`,
    id,
    ORG,
    PROPERTY,
    unitId,
    nights,
  );
  return id;
}

const reviewed = (folioVersion: number | null): CheckOutConfirmation => ({
  folioVersion,
  pendingNights: 0,
  pendingMinor: 0,
  earlyDeparture: true,
});

/** Checked in, paid up and checked out: the situation a reversal answers. */
async function aDepartedGuest(nights = 3) {
  const unitId = await aUnit();
  const reservationId = await reserve(unitId, nights);
  const { stayId, folioId } = await reservations.checkIn(OWNER, reservationId);
  await folios.postCharge(OWNER, {
    folioId: folioId!,
    description: "Minibar",
    amountMinor: 4500,
  });
  await folios.postPayment(OWNER, {
    folioId: folioId!,
    description: "Cash at the desk",
    paymentMethod: "cash",
    amountMinor: 4500,
  });
  await reservations.checkOut(OWNER, stayId, reviewed(2));
  return { unitId, reservationId, stayId, folioId: folioId! };
}

async function stayRow(stayId: string) {
  const [row] = await owner.$queryRawUnsafe<
    { status: string; endsOn: string; departedAt: Date | null }[]
  >(
    `select status, to_char(ends_on, 'YYYY-MM-DD') as "endsOn",
            departed_at as "departedAt"
       from public.stays where id = $1::uuid`,
    stayId,
  );
  return row!;
}

async function plannedEndsOn(reservationId: string): Promise<string> {
  const [row] = await owner.$queryRawUnsafe<{ endsOn: string }[]>(
    `select to_char(ends_on, 'YYYY-MM-DD') as "endsOn"
       from public.reservations where id = $1::uuid`,
    reservationId,
  );
  return row!.endsOn;
}

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1,'checkout-reversal-owner@example.test'), ($2,'checkout-reversal-desk@example.test')
     on conflict (id) do nothing`,
    OWNER,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1,'Check-out Reversal Organization','active')
     on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency)
     values ($1,$2,'Check-out Reversal Property','Europe/Istanbul','TRY')
     on conflict (id) do nothing`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1,'active')
     on conflict (organization_id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key) values
       ($1,'front_office'), ($1,'billing_folios')
     on conflict (organization_id, module_key) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled) values
       ($1,$2,'front_desk',true), ($1,$2,'finance',true)
     on conflict (property_id, capability_key) do nothing`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope) values
       ($1,$2,'owner','organization_wide'),
       ($1,$3,'front_desk','organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    OWNER,
    DESK,
  );
});

afterAll(async () => {
  for (const statement of [
    `delete from outbox.events where organization_id = '${ORG}'`,
    `delete from public.organization_memberships where organization_id = '${ORG}'`,
    `delete from public.property_capabilities where organization_id = '${ORG}'`,
    `delete from public.entitlements where organization_id = '${ORG}'`,
  ]) {
    await owner.$executeRawUnsafe(statement);
  }
  await Promise.all([
    prisma.$disconnect(),
    rival.$disconnect(),
    owner.$disconnect(),
  ]);
});

describe("reversing a check-out", () => {
  it("puts the Stay back in house on its planned day, and the booking and the Folio with it", async () => {
    const guest = await aDepartedGuest();
    const planned = await plannedEndsOn(guest.reservationId);
    expect((await stayRow(guest.stayId)).status).toBe("departed");

    const reversed = await reservations.reverseCheckOut(
      OWNER,
      guest.stayId,
      REASON,
    );

    expect(reversed).toMatchObject({
      stayId: guest.stayId,
      reservationId: guest.reservationId,
      restoredEndsOn: planned,
      folioReopened: true,
    });
    expect(await stayRow(guest.stayId)).toEqual({
      status: "in_house",
      endsOn: planned,
      departedAt: null,
    });
    const [after] = await owner.$queryRawUnsafe<
      { reservation: string; folio: string; lines: number }[]
    >(
      `select (select status from public.reservations where id = $1::uuid) as "reservation",
              (select status from public.folios where id = $2::uuid) as "folio",
              (select count(*)::int from public.folio_lines where folio_id = $2::uuid) as "lines"`,
      guest.reservationId,
      guest.folioId,
    );
    expect(after).toEqual({
      reservation: "checked_in",
      folio: "open",
      lines: 2,
    });
  });

  it("leaves the instalments the check-out withdrew withdrawn (ADR 0068)", async () => {
    const guest = await aDepartedGuest();
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `set local session_replication_role = replica`,
      );
      await tx.$executeRawUnsafe(
        `with plan as (
           insert into public.payment_plans
             (organization_id, property_id, reservation_id, currency, created_by)
           values ($1::uuid, $2::uuid, $3::uuid, 'TRY', $4::uuid)
           returning id
         )
         insert into public.plan_instalments
           (organization_id, property_id, plan_id, ordinal, amount_minor,
            due_on, revision, withdrawn_at, withdrawn_reason)
         select $1::uuid, $2::uuid, plan.id, 1, 5000,
                app.property_today($2::uuid) + 1, 1, current_timestamp,
                'reservation_ended'
           from plan`,
        ORG,
        PROPERTY,
        guest.reservationId,
        OWNER,
      );
    });

    await reservations.reverseCheckOut(OWNER, guest.stayId, REASON);

    const [instalment] = await owner.$queryRawUnsafe<
      { withdrawn: boolean; reason: string | null }[]
    >(
      `select instalment.withdrawn_at is not null as withdrawn,
              instalment.withdrawn_reason as reason
         from public.plan_instalments as instalment
         join public.payment_plans as plan on plan.id = instalment.plan_id
        where plan.reservation_id = $1::uuid`,
      guest.reservationId,
    );
    expect(instalment).toEqual({
      withdrawn: true,
      reason: "reservation_ended",
    });
  });

  it("records who did it and why, tells the rest of the product, and keeps the history", async () => {
    const guest = await aDepartedGuest();
    await reservations.reverseCheckOut(OWNER, guest.stayId, REASON);

    const record = await latestRecord(
      owner,
      "stay.check_out_reversed",
      guest.stayId,
    );
    expect(record).toBeDefined();
    expect(record?.locationId).toBe(PROPERTY);
    expect(record?.reason).toBe(REASON);
    expect(record?.context).toMatchObject({
      reservationId: guest.reservationId,
      folioId: guest.folioId,
      folioReopened: true,
    });

    const reopened = await latestRecord(owner, "folio.reopened", guest.folioId);
    expect(reopened?.reason).toBe(REASON);

    const events = await owner.$queryRawUnsafe<{ eventType: string }[]>(
      `select event_type as "eventType" from outbox.events
        where payload->>'stayId' = $1 order by occurred_at, id`,
      guest.stayId,
    );
    expect(events.map((event) => event.eventType)).toEqual([
      "stay.checked_in",
      "stay.checked_out",
      "stay.check_out_reversed",
    ]);

    const history = await owner.$queryRawUnsafe<
      { from: string; to: string; reason: string | null }[]
    >(
      `select from_status as "from", to_status as "to", reason
         from public.stay_status_history
        where stay_id = $1::uuid order by created_at, id`,
      guest.stayId,
    );
    expect(history.map((row) => `${row.from}>${row.to}`)).toEqual([
      "in_house>departed",
      "departed>in_house",
    ]);
    expect(history[1]?.reason).toBe(REASON);
  });

  it("leaves the Guest able to be checked out again, as anybody in house", async () => {
    const guest = await aDepartedGuest();
    await reservations.reverseCheckOut(OWNER, guest.stayId, REASON);

    await expect(
      reservations.checkOut(OWNER, guest.stayId, reviewed(2)),
    ).resolves.toMatchObject({ stayId: guest.stayId, folioClosed: true });
    expect((await stayRow(guest.stayId)).status).toBe("departed");
  });

  it("is refused to a desk that may check out and not reverse, and records nothing", async () => {
    const guest = await aDepartedGuest();
    await expect(
      reservations.reverseCheckOut(DESK, guest.stayId, REASON),
    ).rejects.toMatchObject({
      name: "CheckOutReversalError",
      reason: "not_permitted",
    });
    expect((await stayRow(guest.stayId)).status).toBe("departed");
    await expect(
      latestRecord(owner, "stay.check_out_reversed", guest.stayId),
    ).resolves.toBeUndefined();
  });

  it("refuses a reason outside its bounds before it asks the database", async () => {
    const guest = await aDepartedGuest();
    for (const reason of ["", "ab", "x".repeat(2001)]) {
      await expect(
        reservations.reverseCheckOut(OWNER, guest.stayId, reason),
      ).rejects.toMatchObject({ reason: "reason" });
    }
    expect((await stayRow(guest.stayId)).status).toBe("departed");
  });

  it("refuses a Stay that is in house, with its own answer", async () => {
    const unitId = await aUnit();
    const { stayId } = await reservations.checkIn(OWNER, await reserve(unitId));
    await expect(
      reservations.reverseCheckOut(OWNER, stayId, REASON),
    ).rejects.toMatchObject({ reason: "not_departed" });
  });

  it("refuses when somebody else is in the room now", async () => {
    const guest = await aDepartedGuest(3);
    const next = await reserve(guest.unitId, 2);
    await reservations.checkIn(OWNER, next);

    await expect(
      reservations.reverseCheckOut(OWNER, guest.stayId, REASON),
    ).rejects.toMatchObject({ reason: "unit_taken" });
    expect((await stayRow(guest.stayId)).status).toBe("departed");
  });

  it("refuses when finance closed the Folio after the check-out", async () => {
    const unitId = await aUnit();
    const reservationId = await reserve(unitId);
    const { stayId, folioId } = await reservations.checkIn(
      OWNER,
      reservationId,
    );
    // A balance left open with a reason, which finance later closes: the
    // check-out did not close this Folio, so it is not this reversal's to open.
    await folios.postCharge(OWNER, {
      folioId: folioId!,
      description: "Minibar",
      amountMinor: 3000,
    });
    await reservations.checkOut(OWNER, stayId, {
      ...reviewed(1),
      balanceReason: "the Guest will pay by transfer",
    });
    await folios.closeFolio(OWNER, folioId!);

    await expect(
      reservations.reverseCheckOut(OWNER, stayId, REASON),
    ).rejects.toMatchObject({ reason: "folio_closed_since" });
    expect((await stayRow(stayId)).status).toBe("departed");
  });

  it("leaves one reversal when two desks press at once", async () => {
    const guest = await aDepartedGuest();
    const attempts = await Promise.allSettled([
      reservations.reverseCheckOut(OWNER, guest.stayId, REASON),
      rivalReservations.reverseCheckOut(OWNER, guest.stayId, REASON),
    ]);
    const done = attempts.filter((a) => a.status === "fulfilled");
    const refused = attempts.filter((a) => a.status === "rejected");
    expect(done).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      CheckOutReversalError,
    );
    expect((refused[0] as PromiseRejectedResult).reason).toMatchObject({
      reason: "not_departed",
    });
  });
});
