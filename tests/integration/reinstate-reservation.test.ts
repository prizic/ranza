/**
 * Reinstating a cancelled or no-show booking (ADR 0068), against a real
 * database as the runtime role.
 *
 * The pgTAP suite proves the rules the database holds. This proves the command
 * in front of them: that the revision, the audit record and the event are
 * written in the transaction that reinstated, that the Reservations list offers
 * the action to the viewer who may and only on a booking that can be taken
 * back, and that every refusal reaches the caller as a refusal and not as a
 * failure.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import {
  createReservationsModule,
  REINSTATEMENT_REASON,
  ReinstatementError,
} from "../../packages/ranza/reservations/src";

const ORG = randomUUID();
const OWNER = randomUUID();
const DESK = randomUUID();
const HOUSEKEEPER = randomUUID();
const GUEST = randomUUID();
const REASON = "the Guest rang back and still wants the room";

const app = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const reservations = createReservationsModule({ db: app });

async function aProperty(): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency)
     values ($1::uuid, $2::uuid, 'Reinstate Property ' || $1::text, 'TRY')`,
    id,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'front_desk', true)`,
    id,
    ORG,
  );
  return id;
}

async function aUnit(propertyId: string): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1, $2, $3, $4, 'room', 2)`,
    id,
    propertyId,
    ORG,
    `RI-${id.slice(0, 8)}`,
  );
  return id;
}

/** A booking in the given status, with nights relative to the Property's today. */
async function aBooking(
  propertyId: string,
  unitId: string,
  status: "confirmed" | "cancelled" | "no_show",
  startsIn: number,
  endsIn: number,
): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id,
        stay_type, status, starts_on, ends_on)
     values ($1, $2, $3, $4, $5, 'guest', $6,
             app.property_today($3::uuid) + $7::int,
             app.property_today($3::uuid) + $8::int)`,
    id,
    ORG,
    propertyId,
    unitId,
    GUEST,
    status,
    startsIn,
    endsIn,
  );
  return id;
}

const statusOf = async (id: string) =>
  (
    await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.reservations where id = $1::uuid`,
      id,
    )
  )[0]!.status;

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1,$4), ($2,$5), ($3,$6)`,
    OWNER,
    DESK,
    HOUSEKEEPER,
    `rein-owner-${OWNER}@example.test`,
    `rein-desk-${DESK}@example.test`,
    `rein-hk-${HOUSEKEEPER}@example.test`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Reinstate Organization', 'active')`,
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
  await owner.$executeRawUnsafe(
    `insert into public.guests (id, organization_id, full_name)
     values ($1, $2, 'Reinstate Guest')`,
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

describe("reinstating a booking", () => {
  it("puts a cancelled booking back, records who and why, and tells the rest of the product", async () => {
    const property = await aProperty();
    const unit = await aUnit(property);
    const booking = await aBooking(property, unit, "cancelled", 1, 3);

    const reinstated = await reservations.reinstateReservation(
      DESK,
      booking,
      `  ${REASON}  `,
    );
    expect(reinstated).toMatchObject({
      reservationId: booking,
      fromStatus: "cancelled",
    });
    expect(await statusOf(booking)).toBe("confirmed");

    const record = await latestRecord(owner, "reservation.reinstated", booking);
    expect(record?.locationId).toBe(property);
    expect(record?.reason).toBe(REASON);
    expect(record?.context).toMatchObject({
      accommodationUnitId: unit,
      previousStatus: "cancelled",
    });

    const [revision] = await owner.$queryRawUnsafe<
      { kind: string; note: string; changedBy: string }[]
    >(
      `select kind, note, changed_by as "changedBy"
         from public.reservation_changes where id = $1::uuid`,
      reinstated.changeId,
    );
    expect(revision).toEqual({
      kind: "reinstated",
      note: REASON,
      changedBy: DESK,
    });

    const events = await owner.$queryRawUnsafe<{ eventType: string }[]>(
      `select event_type as "eventType" from outbox.events
        where payload->>'reservationId' = $1`,
      booking,
    );
    expect(events.map((event) => event.eventType)).toEqual([
      "reservation.reinstated",
    ]);
  });

  it("leaves the instalments the cancellation withdrew withdrawn (ADR 0068)", async () => {
    const property = await aProperty();
    const unit = await aUnit(property);
    const booking = await aBooking(property, unit, "cancelled", 1, 3);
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
        property,
        booking,
        DESK,
      );
    });

    await reservations.reinstateReservation(DESK, booking, REASON);

    expect(await statusOf(booking)).toBe("confirmed");
    const [instalment] = await owner.$queryRawUnsafe<
      { withdrawn: boolean; reason: string | null }[]
    >(
      `select instalment.withdrawn_at is not null as withdrawn,
              instalment.withdrawn_reason as reason
         from public.plan_instalments as instalment
         join public.payment_plans as plan on plan.id = instalment.plan_id
        where plan.reservation_id = $1::uuid`,
      booking,
    );
    expect(instalment).toEqual({
      withdrawn: true,
      reason: "reservation_ended",
    });
  });

  it("takes a no-show back, on a first night that was yesterday", async () => {
    const property = await aProperty();
    const booking = await aBooking(
      property,
      await aUnit(property),
      "no_show",
      -1,
      2,
    );
    await expect(
      reservations.reinstateReservation(OWNER, booking, REASON),
    ).resolves.toMatchObject({ fromStatus: "no_show" });
    expect(await statusOf(booking)).toBe("confirmed");
  });

  it("is offered by the list to who may, on a booking that can come back, and to nobody else", async () => {
    const property = await aProperty();
    const unit = await aUnit(property);
    const cancelled = await aBooking(property, unit, "cancelled", 1, 3);
    const confirmed = await aBooking(
      property,
      await aUnit(property),
      "confirmed",
      1,
      3,
    );
    const passed = await aBooking(
      property,
      await aUnit(property),
      "cancelled",
      -3,
      0,
    );
    const flags = async (userId: string) =>
      Object.fromEntries(
        (await reservations.listReservations(userId, property)).map((row) => [
          row.reservationId,
          row.mayReinstate,
        ]),
      );

    expect(await flags(DESK)).toMatchObject({
      [cancelled]: true,
      [confirmed]: false,
    });
    expect((await flags(DESK))[passed]).toBe(false);
    // Housekeeping reads the list and holds no front_desk.amend.
    expect(Object.values(await flags(HOUSEKEEPER))).not.toContain(true);
  });

  it("is refused for what the desk can act on, each as its own answer and with nothing written", async () => {
    const property = await aProperty();
    const taken = await aUnit(property);
    const cancelled = await aBooking(property, taken, "cancelled", 1, 3);
    await aBooking(property, taken, "confirmed", 2, 4);
    const passed = await aBooking(
      property,
      await aUnit(property),
      "cancelled",
      -3,
      -1,
    );
    const stillOn = await aBooking(
      property,
      await aUnit(property),
      "confirmed",
      1,
      3,
    );
    const reason = async (booking: string, text = REASON) =>
      reservations.reinstateReservation(DESK, booking, text).then(
        () => "reinstated",
        (error: unknown) =>
          error instanceof ReinstatementError ? error.reason : "defect",
      );

    expect(await reason(cancelled)).toBe("unit_taken");
    expect(await reason(passed)).toBe("nights_passed");
    expect(await reason(stillOn)).toBe("not_withdrawn");
    expect(await reason(cancelled, "ab")).toBe("reason");
    expect(
      await reason(cancelled, "x".repeat(REINSTATEMENT_REASON.max + 1)),
    ).toBe("reason");
    expect(await reason(randomUUID())).toBe("not_permitted");
    await expect(
      reservations.reinstateReservation(HOUSEKEEPER, cancelled, REASON),
    ).rejects.toMatchObject({ reason: "not_permitted" });

    expect(await statusOf(cancelled)).toBe("cancelled");
    expect(await statusOf(passed)).toBe("cancelled");
    expect(
      await owner.$queryRawUnsafe<{ count: number }[]>(
        `select count(*)::int as count from public.reservation_changes
          where property_id = $1::uuid and kind = 'reinstated'`,
        property,
      ),
    ).toEqual([{ count: 0 }]);
  });

  it("makes one reinstatement of two presses made at once", async () => {
    const property = await aProperty();
    const booking = await aBooking(
      property,
      await aUnit(property),
      "cancelled",
      1,
      3,
    );
    const outcomes = await Promise.allSettled([
      reservations.reinstateReservation(DESK, booking, REASON),
      reservations.reinstateReservation(OWNER, booking, REASON),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    const lost = outcomes.find((outcome) => outcome.status === "rejected");
    expect(lost).toMatchObject({
      reason: { reason: "not_withdrawn" },
    });
  });
});
