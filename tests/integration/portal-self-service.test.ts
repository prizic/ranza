/**
 * What a Resident does in the Portal, and what the desk does about it, against
 * a real database (RANZ-97, PS-S5).
 *
 * The functions, grants and policies are proved in
 * `tests/database/portal_self_service_and_maintenance.test.sql`. This proves
 * the modules that call them as the roles the applications use: that a
 * Resident reads the Property's facts and notices, answers a notice once, asks
 * for a service, reports a fault and asks for nights away; that the desk
 * publishes, ends and decides; that every refusal reaches the caller as an
 * error a screen can word; and that nothing a person typed reaches the audit
 * trail.
 *
 * Every assertion is about this suite's own Organization, which is new on
 * every run.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAttendanceModule } from "../../packages/ranza/attendance/src";
import { AttendanceRefusedError } from "../../packages/ranza/attendance/src";
import { createPrismaClient } from "../../packages/db/src";
import {
  createGuestServicesModule,
  PortalNoticeInputError,
  ServiceRequestRefusedError,
} from "../../packages/ranza/guest-services/src";
import {
  createStaysModule,
  ResidentInputError,
  ResidentRefusedError,
} from "../../packages/ranza/stays/src";

const app = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

const stays = createStaysModule({ db: app });
const services = createGuestServicesModule({ db: app });
const attendance = createAttendanceModule({ db: app });

const ORG = randomUUID();
const PROPERTY = randomUUID();
const MANAGER = randomUUID();
const DESK = randomUUID();
const RESIDENT = randomUUID();
const NEIGHBOUR = randomUUID();
const UNIT = randomUUID();
const OTHER_UNIT = randomUUID();
const GUEST = randomUUID();
const OTHER_GUEST = randomUUID();
const RESERVATION = randomUUID();
const OTHER_RESERVATION = randomUUID();
const STAY = randomUUID();
const NEIGHBOUR_STAY = randomUUID();

async function day(offset: number): Promise<string> {
  const [row] = await owner.$queryRawUnsafe<{ day: string }[]>(
    `select to_char(app.property_today($1::uuid) + $2::int, 'YYYY-MM-DD') as day`,
    PROPERTY,
    offset,
  );
  return row!.day;
}

async function aResident(
  reservation: string,
  stay: string,
  guest: string,
  unit: string,
  user: string,
): Promise<void> {
  const starts = await day(-30);
  const ends = await day(200);
  await owner.$executeRawUnsafe(
    `insert into public.guests (id, organization_id, full_name)
     values ($1::uuid, $2::uuid, 'Portal ' || $1)`,
    guest,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id,
        stay_type, status, starts_on, ends_on)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'resident',
             'confirmed', $6::date, $7::date)`,
    reservation,
    ORG,
    PROPERTY,
    unit,
    guest,
    starts,
    ends,
  );
  // A booking and its Stay may only disagree inside one transaction.
  await owner.$transaction([
    owner.$executeRawUnsafe(
      `insert into public.stays
         (id, organization_id, property_id, accommodation_unit_id, reservation_id,
          user_id, stay_type, status, starts_on, ends_on)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
               'resident', 'in_house', $7::date, $8::date)`,
      stay,
      ORG,
      PROPERTY,
      unit,
      reservation,
      user,
      starts,
      ends,
    ),
    owner.$executeRawUnsafe(
      `update public.reservations set status = 'checked_in' where id = $1::uuid`,
      reservation,
    ),
  ]);
}

beforeAll(async () => {
  for (const [id, label] of [
    [MANAGER, "manager"],
    [DESK, "desk"],
    [RESIDENT, "resident"],
    [NEIGHBOUR, "neighbour"],
  ] as const) {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1::uuid, 'portal-self-' || $2 || '-' || $1 || '@example.test')`,
      id,
      label,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1::uuid, 'Portal Self-Service Yurt', 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1::uuid, 'active')`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key)
     values ($1::uuid, 'platform_core'), ($1::uuid, 'front_office'),
            ($1::uuid, 'guest_services'), ($1::uuid, 'maintenance'),
            ($1::uuid, 'billing_folios')`,
    ORG,
  );
  for (const [user, role] of [
    [MANAGER, "manager"],
    [DESK, "front_desk"],
  ] as const) {
    await owner.$executeRawUnsafe(
      `insert into public.organization_memberships
         (organization_id, user_id, role, access_scope)
       values ($1::uuid, $2::uuid, $3, 'organization_wide')`,
      ORG,
      user,
      role,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.properties
       (id, organization_id, name, currency, status, operating_model)
     values ($1::uuid, $2::uuid, 'Portal Self-Service Property', 'TRY', 'active', 'dormitory')`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     select $1::uuid, $2::uuid, key, true
       from unnest(array['portal_stay_overview', 'guest_experience',
                         'maintenance', 'attendance', 'finance',
                         'front_desk']) as key`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $3::uuid, $4::uuid, 'P-1', 'room', 1),
            ($2::uuid, $3::uuid, $4::uuid, 'P-2', 'room', 1)`,
    UNIT,
    OTHER_UNIT,
    PROPERTY,
    ORG,
  );
  await aResident(RESERVATION, STAY, GUEST, UNIT, RESIDENT);
  await aResident(
    OTHER_RESERVATION,
    NEIGHBOUR_STAY,
    OTHER_GUEST,
    OTHER_UNIT,
    NEIGHBOUR,
  );
});

afterAll(async () => {
  await Promise.all([app.$disconnect(), owner.$disconnect()]);
});

describe("the Property's facts", () => {
  it("PS-S5-01: a manager sets them and the Resident reads them; the desk cannot set them", async () => {
    // Nothing set yet is nothing to show, not a page of empty fields.
    expect(await stays.readPortalInfo(RESIDENT, STAY)).toBeNull();

    await services.savePortalInfo(MANAGER, PROPERTY, {
      wifiSsid: " YurtNet ",
      wifiPassword: "correct horse",
      frontDeskPhone: "+90 555 000 0000",
      emergencyPhone: null,
      checkInInstructions: null,
      houseRules: "Quiet after 23:00",
    });

    expect(await stays.readPortalInfo(RESIDENT, STAY)).toEqual({
      wifiSsid: "YurtNet",
      wifiPassword: "correct horse",
      frontDeskPhone: "+90 555 000 0000",
      emergencyPhone: null,
      checkInInstructions: null,
      houseRules: "Quiet after 23:00",
    });

    await expect(
      services.savePortalInfo(DESK, PROPERTY, {
        wifiSsid: "Desk",
        wifiPassword: null,
        frontDeskPhone: null,
        emergencyPhone: null,
        checkInInstructions: null,
        houseRules: null,
      }),
    ).rejects.toBeInstanceOf(ServiceRequestRefusedError);
  });

  it("PS-S5-02: the audit record names what changed, and never the password", async () => {
    const [record] = await owner.$queryRawUnsafe<{ context: string }[]>(
      `select context::text as context from audit.records
        where action = 'portal_info.changed' and organization_id = $1::uuid
        order by occurred_at desc limit 1`,
      ORG,
    );
    expect(record!.context).toContain("wifiPassword");
    expect(record!.context).not.toContain("correct horse");
  });

  it("PS-S5-03: a field that is too long is refused before any statement", async () => {
    await expect(
      services.savePortalInfo(MANAGER, PROPERTY, {
        wifiSsid: "x".repeat(65),
        wifiPassword: null,
        frontDeskPhone: null,
        emergencyPhone: null,
        checkInInstructions: null,
        houseRules: null,
      }),
    ).rejects.toBeInstanceOf(PortalNoticeInputError);
  });
});

describe("notices", () => {
  let noticeId: string;

  it("PS-S5-04: the desk publishes; an urgent notice asks for an answer whatever was ticked", async () => {
    const published = await services.publishAnnouncement(DESK, PROPERTY, {
      title: "Water is off tomorrow",
      body: "From 09:00 to 13:00.",
      severity: "urgent",
      requiresAcknowledgment: false,
      expiresAt: null,
    });
    noticeId = published.announcementId;

    const seen = await stays.listAnnouncements(RESIDENT, STAY);
    expect(seen).toEqual([
      expect.objectContaining({
        announcementId: noticeId,
        severity: "urgent",
        requiresAcknowledgment: true,
        acknowledgedAt: null,
      }),
    ]);
  });

  it("PS-S5-05: an answer is kept once; a second tap returns the first moment", async () => {
    const first = await stays.acknowledgeAnnouncement(RESIDENT, STAY, noticeId);
    const second = await stays.acknowledgeAnnouncement(
      RESIDENT,
      STAY,
      noticeId,
    );
    expect(second).toBe(first);

    const [count] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.announcement_acknowledgments
        where announcement_id = $1::uuid`,
      noticeId,
    );
    expect(count!.n).toBe(1);

    const [listed] = await services.listAnnouncements(DESK, PROPERTY);
    expect(listed).toMatchObject({
      announcementId: noticeId,
      acknowledged: 1,
      active: true,
    });
    expect(listed!.audience).toBeGreaterThanOrEqual(2);
  });

  it("PS-S5-06: a neighbour's stay cannot answer for another, and an unknown notice is refused alike", async () => {
    await expect(
      stays.acknowledgeAnnouncement(NEIGHBOUR, STAY, noticeId),
    ).rejects.toMatchObject({ reason: "unavailable" });
    await expect(
      stays.acknowledgeAnnouncement(RESIDENT, STAY, randomUUID()),
    ).rejects.toMatchObject({ reason: "notice" });
  });

  it("PS-S5-07: ending a notice takes it off the Resident's page, once", async () => {
    await services.endAnnouncement(DESK, noticeId);
    expect(await stays.listAnnouncements(RESIDENT, STAY)).toEqual([]);
    await expect(
      services.endAnnouncement(DESK, noticeId),
    ).rejects.toBeInstanceOf(ServiceRequestRefusedError);
  });

  it("PS-S5-08: a notice that ends in the past is refused, and a short title is too", async () => {
    await expect(
      services.publishAnnouncement(DESK, PROPERTY, {
        title: "Late",
        body: "Body",
        severity: "info",
        requiresAcknowledgment: false,
        expiresAt: new Date(Date.now() - 1000),
      }),
    ).rejects.toBeInstanceOf(PortalNoticeInputError);
    await expect(
      services.publishAnnouncement(DESK, PROPERTY, {
        title: "No",
        body: "Body",
        severity: "info",
        requiresAcknowledgment: false,
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(PortalNoticeInputError);
  });
});

describe("asking for a service and reporting a fault", () => {
  it("PS-S5-10: a request lands as the Resident's own, and the neighbour does not see it", async () => {
    const made = await stays.askForService(RESIDENT, STAY, {
      category: "housekeeping",
      title: "  Extra towels ",
      details: null,
    });
    expect(made.number).toBeGreaterThan(0);

    const own = await stays.listServiceRequests(RESIDENT, STAY);
    expect(own).toEqual([
      expect.objectContaining({
        requestId: made.requestId,
        title: "Extra towels",
        status: "new",
      }),
    ]);
    await expect(stays.listServiceRequests(NEIGHBOUR, STAY)).resolves.toEqual(
      [],
    );
  });

  it("PS-S5-11: the eleventh open request is refused as too many", async () => {
    for (let i = 0; i < 9; i += 1) {
      await stays.askForService(RESIDENT, STAY, {
        category: "other",
        title: `Request number ${i}`,
        details: null,
      });
    }
    await expect(
      stays.askForService(RESIDENT, STAY, {
        category: "other",
        title: "One too many",
        details: null,
      }),
    ).rejects.toMatchObject({ reason: "too_many_open" });
  });

  it("PS-S5-12: nothing typed wrongly reaches the database", async () => {
    await expect(
      stays.askForService(RESIDENT, STAY, {
        category: "other",
        title: "ab",
        details: null,
      }),
    ).rejects.toBeInstanceOf(ResidentInputError);
    await expect(
      stays.askForService(RESIDENT, STAY, {
        category: "plumbing" as never,
        title: "Valid title",
        details: null,
      }),
    ).rejects.toBeInstanceOf(ResidentInputError);
  });

  it("PS-S5-13: a fault reaches maintenance from the Portal and shows the Resident how it stands", async () => {
    const made = await stays.reportFault(RESIDENT, STAY, {
      title: "Window will not close",
      details: "Latch is broken",
      location: null,
    });

    const [row] = await owner.$queryRawUnsafe<
      { source_type: string; stay_id: string }[]
    >(
      `select source_type, stay_id::text from public.maintenance_requests where id = $1::uuid`,
      made.requestId,
    );
    expect(row).toMatchObject({ source_type: "portal", stay_id: STAY });

    expect(await stays.listFaults(RESIDENT, STAY)).toEqual([
      expect.objectContaining({
        requestId: made.requestId,
        title: "Window will not close",
        status: "new",
      }),
    ]);
  });

  it("PS-S5-14: a Stay that is not the caller's is refused the same way whatever it is", async () => {
    await expect(
      stays.reportFault(NEIGHBOUR, STAY, {
        title: "Not mine to report",
        details: null,
        location: null,
      }),
    ).rejects.toBeInstanceOf(ResidentRefusedError);
    await expect(
      stays.askForService(RESIDENT, randomUUID(), {
        category: "other",
        title: "A stranger's stay",
        details: null,
      }),
    ).rejects.toMatchObject({ reason: "unavailable" });
  });
});

describe("nights away", () => {
  let approvedId: string;
  let declinedId: string;

  it("PS-S5-20: a Resident asks, the desk reads the reason, and approving writes the leave", async () => {
    const asked = await stays.requestLeave(RESIDENT, STAY, {
      fromNight: await day(5),
      toNight: await day(7),
      reason: "Family wedding",
    });
    approvedId = asked.requestId;

    const waiting = await attendance.listLeaveRequests(DESK, PROPERTY);
    expect(waiting).toEqual([
      expect.objectContaining({
        requestId: approvedId,
        status: "requested",
        reason: "Family wedding",
      }),
    ]);

    const decided = await attendance.decideLeaveRequest(
      DESK,
      approvedId,
      "approved",
      null,
    );
    expect(decided.leaveId).not.toBeNull();

    const [leave] = await owner.$queryRawUnsafe<
      { stay_id: string; reason: string }[]
    >(
      `select leave.stay_id::text, reason.reason
         from public.attendance_leaves as leave
         join public.attendance_leave_reasons as reason on reason.leave_id = leave.id
        where leave.id = $1::uuid`,
      decided.leaveId,
    );
    expect(leave).toEqual({ stay_id: STAY, reason: "Family wedding" });

    const own = await stays.listLeaveRequests(RESIDENT, STAY);
    expect(own[0]).toMatchObject({ requestId: approvedId, status: "approved" });
  });

  it("PS-S5-21: a request is decided once", async () => {
    await expect(
      attendance.decideLeaveRequest(DESK, approvedId, "declined", null),
    ).rejects.toBeInstanceOf(AttendanceRefusedError);
  });

  it("PS-S5-22: nights already granted cannot be asked for again", async () => {
    await expect(
      stays.requestLeave(RESIDENT, STAY, {
        fromNight: await day(6),
        toNight: await day(8),
        reason: "Overlaps",
      }),
    ).rejects.toMatchObject({ reason: "nights" });
  });

  it("PS-S5-23: a decline carries the desk's note back to the Resident, and the audit record never carries a reason", async () => {
    const asked = await stays.requestLeave(RESIDENT, STAY, {
      fromNight: await day(12),
      toNight: await day(12),
      reason: "A concert",
    });
    declinedId = asked.requestId;
    const decided = await attendance.decideLeaveRequest(
      DESK,
      declinedId,
      "declined",
      "Exam week",
    );
    expect(decided.leaveId).toBeNull();

    const own = await stays.listLeaveRequests(RESIDENT, STAY);
    expect(own.find((r) => r.requestId === declinedId)).toMatchObject({
      status: "declined",
      decisionNote: "Exam week",
    });

    const records = await owner.$queryRawUnsafe<{ context: string }[]>(
      `select context::text as context from audit.records
        where organization_id = $1::uuid
          and action in ('resident_leave.granted', 'resident_leave.request_declined')`,
      ORG,
    );
    expect(records).toHaveLength(2);
    for (const record of records) {
      expect(record.context).not.toMatch(/Family wedding|A concert|Exam week/);
    }
  });

  it("PS-S5-24: a Resident withdraws a request that is still waiting, and only that", async () => {
    const asked = await stays.requestLeave(RESIDENT, STAY, {
      fromNight: await day(20),
      toNight: await day(21),
      reason: "Changed my mind",
    });
    await stays.withdrawLeave(RESIDENT, STAY, asked.requestId);
    await expect(
      stays.withdrawLeave(RESIDENT, STAY, asked.requestId),
    ).rejects.toMatchObject({ reason: "not_waiting" });
    await expect(
      stays.withdrawLeave(RESIDENT, STAY, approvedId),
    ).rejects.toMatchObject({ reason: "not_waiting" });
  });

  it("PS-S5-25: a Staff Member without leave.grant sees no requests and decides none", async () => {
    await stays.requestLeave(RESIDENT, STAY, {
      fromNight: await day(30),
      toNight: await day(31),
      reason: "Hospital visit",
    });
    const own = await stays.listLeaveRequests(RESIDENT, STAY);
    const waiting = own.find((r) => r.status === "requested")!;

    await owner.$executeRawUnsafe(
      `update public.organization_memberships set role = 'housekeeping'
        where organization_id = $1::uuid and user_id = $2::uuid`,
      ORG,
      DESK,
    );
    try {
      expect(await attendance.listLeaveRequests(DESK, PROPERTY)).toEqual([]);
      await expect(
        attendance.decideLeaveRequest(
          DESK,
          waiting.requestId,
          "approved",
          null,
        ),
      ).rejects.toBeInstanceOf(AttendanceRefusedError);
    } finally {
      await owner.$executeRawUnsafe(
        `update public.organization_memberships set role = 'front_desk'
          where organization_id = $1::uuid and user_id = $2::uuid`,
        ORG,
        DESK,
      );
    }
  });
});

describe("the statement", () => {
  it("PS-S5-30: a Resident reads their statement and schedule, and a neighbour reads nothing of it", async () => {
    expect(Array.isArray(await stays.readStatement(RESIDENT, STAY))).toBe(true);
    expect(await stays.readInstalments(RESIDENT, STAY)).toEqual([]);
    expect(await stays.readStatement(NEIGHBOUR, STAY)).toEqual([]);
  });

  it("PS-S5-31: the Portal offers a page only where the Property keeps what it needs", async () => {
    const offers = async () =>
      (await stays.listOwnStays(RESIDENT)).find((s) => s.stayId === STAY)!
        .offers;
    expect(await offers()).toEqual({
      services: true,
      faults: true,
      leave: true,
      folio: true,
    });

    await owner.$executeRawUnsafe(
      `update public.property_capabilities set enabled = false
        where property_id = $1::uuid and capability_key = 'attendance'`,
      PROPERTY,
    );
    try {
      expect(await offers()).toMatchObject({ leave: false, services: true });
    } finally {
      await owner.$executeRawUnsafe(
        `update public.property_capabilities set enabled = true
          where property_id = $1::uuid and capability_key = 'attendance'`,
        PROPERTY,
      );
    }
  });
});
