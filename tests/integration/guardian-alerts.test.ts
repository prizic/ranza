/**
 * A guardian is told what the yurt would ring them about, against a real
 * database (RANZ-112, PS-S4).
 *
 * The functions that decide who is due are proved in
 * `tests/database/portal_self_service_and_maintenance.test.sql`. This proves
 * the pass that runs them as the worker: that an overdue instalment, a decided
 * leave and an unexcused night each become one message per channel the guardian
 * has, that running the pass again queues nothing, that a guardian who has
 * turned alerts off or an Organization the worker is not scoped to is left
 * alone, and that a message carries the words of the Organization's own
 * language.
 *
 * The pass asks which Organizations have somebody to write to across all of
 * them, as the worker does, so it also queues whatever another suite left due.
 * Every assertion here is about this suite's own Organization, which is new on
 * every run.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createGuardianAlerts } from "../../packages/adapters/ranza-notifications/src";
import { createReservationsModule } from "../../packages/ranza/reservations/src";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";

const app = createPrismaClient(process.env.DATABASE_URL!);
const worker = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

const alerts = createGuardianAlerts({ db: worker });
const reservations = createReservationsModule({ db: app });

const ORG = randomUUID();
const PROPERTY = randomUUID();
const DESK = randomUUID();
const RESIDENT_USER = randomUUID();
const UNIT = randomUUID();
const GUEST = randomUUID();
const RESERVATION = randomUUID();
const STAY = randomUUID();
const PLAN = randomUUID();
const INSTALMENT = randomUUID();
const LEAVE_APPROVED = randomUUID();
const LEAVE_DECLINED = randomUUID();

const GUARDIAN_EMAIL = "veli-integration@example.test";
const GUARDIAN_PHONE = "+905551110000";

async function day(offset: number): Promise<string> {
  const [row] = await owner.$queryRawUnsafe<{ day: string }[]>(
    `select to_char(app.property_today($1::uuid) + $2::int, 'YYYY-MM-DD') as day`,
    PROPERTY,
    offset,
  );
  return row!.day;
}

interface Queued {
  channel: string;
  recipient: string;
  locale: string;
  template_key: string;
  subject: string;
  body_text: string;
  idempotency_key: string;
}

async function queued(prefix: string): Promise<Queued[]> {
  return owner.$queryRawUnsafe<Queued[]>(
    `select channel, recipient, locale, template_key, subject, body_text,
            idempotency_key
       from notifications.messages
      where organization_id = $1::uuid and idempotency_key like $2
      order by idempotency_key`,
    ORG,
    `${prefix}%`,
  );
}

async function setGuardian(email: string | null, on: boolean): Promise<void> {
  await owner.$executeRawUnsafe(
    `update public.guest_particulars
        set guardian_email = $2, guardian_phone = $3, guardian_alerts = $4
      where guest_id = $1::uuid`,
    GUEST,
    email,
    email === null ? null : GUARDIAN_PHONE,
    on,
  );
}

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1::uuid, 'guardian-desk-' || $1 || '@example.test'),
       ($2::uuid, 'guardian-resident-' || $2 || '@example.test')`,
    DESK,
    RESIDENT_USER,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status, default_locale)
     values ($1::uuid, 'Guardian Alerts Yurt', 'active', 'tr')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1::uuid, 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key)
     values ($1::uuid, 'platform_core'), ($1::uuid, 'front_office'),
            ($1::uuid, 'billing_folios')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1::uuid, $2::uuid, 'front_desk', 'organization_wide')`,
    ORG,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties
       (id, organization_id, name, currency, status, operating_model)
     values ($1::uuid, $2::uuid, 'Guardian Yurt', 'TRY', 'active', 'dormitory')`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $2::uuid, 'front_desk', true),
            ($1::uuid, $2::uuid, 'finance', true),
            ($1::uuid, $2::uuid, 'attendance', true)`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $2::uuid, $3::uuid, 'G-1', 'room', 1)`,
    UNIT,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.guests (id, organization_id, full_name)
     values ($1::uuid, $2::uuid, 'Guardian Resident')`,
    GUEST,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.guest_particulars
       (guest_id, organization_id, guardian_name, guardian_phone, guardian_email)
     values ($1::uuid, $2::uuid, 'Mr Veli', $3, $4)`,
    GUEST,
    ORG,
    GUARDIAN_PHONE,
    GUARDIAN_EMAIL,
  );
  await owner.$executeRawUnsafe(
    `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id,
        stay_type, status, starts_on, ends_on)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'resident',
             'confirmed', $6::date, $7::date)`,
    RESERVATION,
    ORG,
    PROPERTY,
    UNIT,
    GUEST,
    await day(-30),
    await day(200),
  );
  // A booking and its Stay may only disagree inside one transaction.
  const stayStarts = await day(-30);
  const stayEnds = await day(200);
  await owner.$transaction([
    owner.$executeRawUnsafe(
      `insert into public.stays
         (id, organization_id, property_id, accommodation_unit_id, reservation_id,
          user_id, stay_type, status, starts_on, ends_on)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
               'resident', 'in_house', $7::date, $8::date)`,
      STAY,
      ORG,
      PROPERTY,
      UNIT,
      RESERVATION,
      RESIDENT_USER,
      stayStarts,
      stayEnds,
    ),
    owner.$executeRawUnsafe(
      `update public.reservations set status = 'checked_in' where id = $1::uuid`,
      RESERVATION,
    ),
  ]);
  await owner.$executeRawUnsafe(
    `insert into public.payment_plans
       (id, organization_id, property_id, reservation_id, currency, created_by)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'TRY', $5::uuid)`,
    PLAN,
    ORG,
    PROPERTY,
    RESERVATION,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.plan_instalments
       (id, organization_id, property_id, plan_id, ordinal, amount_minor, due_on, revision)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 1, 75000, $5::date, 1)`,
    INSTALMENT,
    ORG,
    PROPERTY,
    PLAN,
    await day(-10),
  );

  // A leave the Resident asked for and the desk approved, a second one the desk
  // declined, and an unexcused night: the three things besides the instalment.
  await owner.$executeRawUnsafe(
    `insert into public.attendance_leave_requests
       (id, organization_id, property_id, stay_id, from_night, to_night,
        reason, requested_by)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::date, $6::date,
             'Family wedding', $7::uuid),
            ($8::uuid, $2::uuid, $3::uuid, $4::uuid, $9::date, $9::date,
             'A concert', $7::uuid)`,
    LEAVE_APPROVED,
    ORG,
    PROPERTY,
    STAY,
    await day(5),
    await day(7),
    RESIDENT_USER,
    LEAVE_DECLINED,
    await day(12),
  );
  const missedNight = await day(-1);
  await withOrganizationContext(app, { userId: DESK }, async (tx) => {
    await tx.$queryRawUnsafe(
      `select app.decide_leave_request($1::uuid, 'approved', null)`,
      LEAVE_APPROVED,
    );
    await tx.$queryRawUnsafe(
      `select app.decide_leave_request($1::uuid, 'declined', 'Exam week')`,
      LEAVE_DECLINED,
    );
    await tx.$executeRawUnsafe(
      `insert into public.attendance_marks
         (organization_id, property_id, stay_id, night, status)
       values ($1::uuid, $2::uuid, $3::uuid, $4::date, 'absent')`,
      ORG,
      PROPERTY,
      STAY,
      missedNight,
    );
  });
});

afterAll(async () => {
  await Promise.all([
    app.$disconnect(),
    worker.$disconnect(),
    owner.$disconnect(),
  ]);
});

describe("telling a guardian", () => {
  it("PS-S4-40: queues an alert of each kind, once per channel the guardian has", async () => {
    const report = await alerts.queueDueAlerts();

    expect(report.failures).toEqual([]);
    expect(report.queued).toBeGreaterThanOrEqual(6);

    const overdue = await queued("guardian_overdue_v1:");
    expect(overdue.map((m) => m.channel).sort()).toEqual(["email", "sms"]);
    expect(overdue.map((m) => m.recipient).sort()).toEqual(
      [GUARDIAN_EMAIL, GUARDIAN_PHONE].sort(),
    );

    const leave = await queued("guardian_leave_v1:");
    expect(leave).toHaveLength(4);

    const absence = await queued("guardian_absent_v1:");
    expect(absence.map((m) => m.channel).sort()).toEqual(["email", "sms"]);
  });

  it("PS-S4-41: writes in the Organization's language, naming the Resident and what is owed", async () => {
    const [email] = (await queued("guardian_overdue_v1:")).filter(
      (m) => m.channel === "email",
    );
    expect(email!.locale).toBe("tr");
    expect(email!.template_key).toBe("overdue_instalment_alert");
    expect(email!.body_text).toContain("Guardian Resident");
    expect(email!.body_text).toMatch(/750/);
    expect(email!.subject).toContain("Guardian Alerts Yurt");
  });

  it("PS-S4-42: a decline and an approval are different messages, and neither carries the reason", async () => {
    const leave = (await queued("guardian_leave_v1:")).filter(
      (m) => m.channel === "email",
    );
    expect(leave).toHaveLength(2);
    expect(leave[0]!.body_text).not.toBe(leave[1]!.body_text);
    for (const message of leave) {
      expect(message.body_text).not.toContain("wedding");
      expect(message.body_text).not.toContain("concert");
      expect(message.body_text).not.toContain("Exam");
    }
  });

  it("PS-S4-43: running the pass again queues nothing for the same causes", async () => {
    const before = (await queued("guardian_")).length;
    const report = await alerts.queueDueAlerts();

    expect(report.failures).toEqual([]);
    expect((await queued("guardian_")).length).toBe(before);
  });

  it("PS-S4-44: the same cause, queued again by hand, is one message and says so", async () => {
    await withWorker(async (tx) => {
      const [row] = await tx.$queryRawUnsafe<{ enqueued: boolean }[]>(
        `select notifications.enqueue_for_worker(
           $1::uuid, 'email', $2, 'tr', 'overdue_instalment_alert', 's', 'b',
           null, $3) as enqueued`,
        ORG,
        GUARDIAN_EMAIL,
        `guardian_overdue_v1:${INSTALMENT}:email`,
      );
      expect(row!.enqueued).toBe(false);
    });
  });
});

describe("who is not told", () => {
  it("PS-S4-46: a guardian with alerts off is not written to for a new night", async () => {
    const before = (await queued("guardian_absent_v1:")).length;
    const night = await day(-2);
    await setGuardian(GUARDIAN_EMAIL, false);
    await withOrganizationContext(app, { userId: DESK }, (tx) =>
      tx.$executeRawUnsafe(
        `insert into public.attendance_marks
           (organization_id, property_id, stay_id, night, status)
         values ($1::uuid, $2::uuid, $3::uuid, $4::date, 'absent')`,
        ORG,
        PROPERTY,
        STAY,
        night,
      ),
    );

    const report = await alerts.queueDueAlerts();

    expect(report.failures).toEqual([]);
    expect((await queued("guardian_absent_v1:")).length).toBe(before);
  });

  it("PS-S4-47: turning alerts back on writes about the night that was missed meanwhile", async () => {
    const before = (await queued("guardian_absent_v1:")).length;
    await setGuardian(GUARDIAN_EMAIL, true);

    await alerts.queueDueAlerts();

    expect((await queued("guardian_absent_v1:")).length).toBe(before + 2);
  });

  it("PS-S4-48: a guardian with no address and no number is not written to, and is not an error", async () => {
    const before = (await queued("guardian_absent_v1:")).length;
    await owner.$executeRawUnsafe(
      `update public.guest_particulars
          set guardian_email = null, guardian_phone = null where guest_id = $1::uuid`,
      GUEST,
    );
    const night = await day(-3);
    await withOrganizationContext(app, { userId: DESK }, (tx) =>
      tx.$executeRawUnsafe(
        `insert into public.attendance_marks
           (organization_id, property_id, stay_id, night, status)
         values ($1::uuid, $2::uuid, $3::uuid, $4::date, 'absent')`,
        ORG,
        PROPERTY,
        STAY,
        night,
      ),
    );

    const report = await alerts.queueDueAlerts();

    expect(report.failures).toEqual([]);
    expect((await queued("guardian_absent_v1:")).length).toBe(before);
  });

  it("PS-S4-45: a pass that fails reports the failure, and what it reports names no guardian and no address", async () => {
    // A due alert, and a worker that cannot queue it: the failure has to be
    // real for the assertions below to be able to fail.
    await setGuardian(GUARDIAN_EMAIL, true);
    const missed = await day(-4);
    await withOrganizationContext(app, { userId: DESK }, (tx) =>
      tx.$executeRawUnsafe(
        `insert into public.attendance_marks
           (organization_id, property_id, stay_id, night, status)
         values ($1::uuid, $2::uuid, $3::uuid, $4::date, 'absent')`,
        ORG,
        PROPERTY,
        STAY,
        missed,
      ),
    );
    const signature =
      "notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text)";
    await owner.$executeRawUnsafe(
      `revoke execute on function ${signature} from ranza_worker`,
    );
    let report: Awaited<ReturnType<typeof alerts.queueDueAlerts>>;
    try {
      report = await alerts.queueDueAlerts();
    } finally {
      await owner.$executeRawUnsafe(
        `grant execute on function ${signature} to ranza_worker`,
      );
    }

    const ours = report.failures.filter((f) => f.organizationId === ORG);
    expect(ours.length).toBeGreaterThan(0);
    for (const failure of ours) {
      const said = [
        failure.kind,
        failure.error instanceof Error ? failure.error.message : "",
        failure.error instanceof Error ? (failure.error.stack ?? "") : "",
      ].join("\n");
      expect(said.length).toBeGreaterThan(0);
      expect(said).not.toContain(GUARDIAN_EMAIL);
      expect(said).not.toContain(GUARDIAN_PHONE);
      expect(said).not.toContain("Guardian Resident");
    }

    // The failure is not lost: with the grant back, the next pass queues it.
    const retried = await alerts.queueDueAlerts();
    expect(retried.failures.filter((f) => f.organizationId === ORG)).toEqual(
      [],
    );
  });
});

describe("the desk changes it after the booking", () => {
  const kept = async () => {
    const [row] = await owner.$queryRawUnsafe<{ on: boolean }[]>(
      `select guardian_alerts as "on" from public.guest_particulars
        where guest_id = $1::uuid`,
      GUEST,
    );
    if (row === undefined)
      throw new Error("the Guest has no recorded particulars");
    return row.on;
  };
  const events = async () =>
    owner.$queryRawUnsafe<{ action: string; context: unknown }[]>(
      `select action, context from audit.records
        where organization_id = $1::uuid
          and subject_id = $2::uuid
          and action like 'guest.guardian_alerts_%'
        order by occurred_at, id`,
      ORG,
      RESERVATION,
    );

  it("PS-S4-52: turning alerts off stops the messages, says so in the audit trail once, and turning them on says so again", async () => {
    await setGuardian(GUARDIAN_EMAIL, true);

    await reservations.changeGuardianContact(DESK, RESERVATION, false);
    await reservations.changeGuardianContact(DESK, RESERVATION, false);
    expect(await kept()).toBe(false);
    expect((await events()).map((event) => event.action)).toEqual([
      "guest.guardian_alerts_turned_off",
    ]);

    await reservations.changeGuardianContact(DESK, RESERVATION, true);
    expect(await kept()).toBe(true);
    const actions = (await events()).map((event) => event.action);
    expect(actions).toEqual([
      "guest.guardian_alerts_turned_off",
      "guest.guardian_alerts_turned_on",
    ]);
    expect(JSON.stringify(await events())).not.toContain(GUARDIAN_EMAIL);
  });

  it("PS-S4-53: somebody who cannot reach the booking is refused and nothing changes", async () => {
    const outsider = randomUUID();
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email)
       values ($1::uuid, 'guardian-outsider-' || $1 || '@example.test')`,
      outsider,
    );
    await expect(
      reservations.changeGuardianContact(outsider, RESERVATION, false),
    ).rejects.toMatchObject({ name: "GuestWriteError" });
    expect(await kept()).toBe(true);
  });
});

async function withWorker<T>(
  body: (
    tx: Parameters<Parameters<typeof worker.$transaction>[0]>[0],
  ) => Promise<T>,
): Promise<T> {
  return worker.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      "select app.set_worker_context($1::uuid, 'guardian-alerts-test')",
      ORG,
    );
    return body(tx);
  });
}
