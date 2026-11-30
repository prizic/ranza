/**
 * A fault reaches maintenance from a service request, from a room and from the
 * service plan, against a real database (MT-DEF-12, Blueprint 5.13).
 *
 * The gates, triggers and policies are proved in
 * `tests/database/portal_self_service_and_maintenance.test.sql`. This proves the
 * module that calls them and the pass that runs the plan as the worker: that a
 * desk raises a Resident's request once and is told why when it cannot,
 * that vendors and parts are kept by the people the database says may, that every
 * refusal reaches the caller as an error it can word, and that the plan raises
 * one work order per item and due date however often it runs.
 *
 * The planner asks which Organizations have a service due across all of them, as
 * the worker does, so it also raises whatever another suite left due. Every
 * assertion here is about this suite's own Organization, which is new on every
 * run.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  createMaintenanceModule,
  createPreventiveMaintenance,
  EscalationRefusedError,
  MaintenanceInputError,
  MaintenanceRefusedError,
  PartRefusedError,
} from "../../packages/ranza/maintenance/src";

const app = createPrismaClient(process.env.DATABASE_URL!);
const worker = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

const maintenance = createMaintenanceModule({ db: app });
const planner = createPreventiveMaintenance({ db: worker });

const ORG = randomUUID();
const PROPERTY = randomUUID();
const MANAGER = randomUUID();
const DESK = randomUUID();
const HOUSEKEEPER = randomUUID();
const OUTSIDER = randomUUID();
const UNIT = randomUUID();
const OTHER_UNIT = randomUUID();

async function aServiceRequest(options: {
  withRoom: boolean;
}): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `select set_config('app.user_id', $1, false)`,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.service_requests
       (id, organization_id, property_id, title, category, accommodation_unit_id,
        reported_by_user_id)
     values ($1::uuid, $2::uuid, $3::uuid, 'Radiator will not heat', 'maintenance',
             $4::uuid, $5::uuid)`,
    id,
    ORG,
    PROPERTY,
    options.withRoom ? UNIT : null,
    DESK,
  );
  return id;
}

async function open(owner_: typeof owner, sql: string, ...values: unknown[]) {
  return owner_.$queryRawUnsafe<Record<string, unknown>[]>(sql, ...values);
}

beforeAll(async () => {
  for (const [id, label] of [
    [MANAGER, "manager"],
    [DESK, "desk"],
    [HOUSEKEEPER, "housekeeper"],
    [OUTSIDER, "outsider"],
  ] as const) {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1::uuid, 'maint-esc-' || $2 || '-' || $1 || '@example.test')`,
      id,
      label,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1::uuid, 'Escalation Organization', 'active')`,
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
            ($1::uuid, 'housekeeping')`,
    ORG,
  );
  for (const [id, role] of [
    [MANAGER, "manager"],
    [DESK, "front_desk"],
    [HOUSEKEEPER, "housekeeping"],
  ] as const) {
    await owner.$executeRawUnsafe(
      `insert into public.organization_memberships
         (organization_id, user_id, role, access_scope)
       values ($1::uuid, $2::uuid, $3, 'organization_wide')`,
      ORG,
      id,
      role,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency, status)
     values ($1::uuid, $2::uuid, 'Escalation Property', 'TRY', 'active')`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $2::uuid, 'guest_experience', true),
            ($1::uuid, $2::uuid, 'maintenance', true),
            ($1::uuid, $2::uuid, 'housekeeping', true)`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $3::uuid, $4::uuid, 'E-1', 'room', 1),
            ($2::uuid, $3::uuid, $4::uuid, 'E-2', 'room', 1)`,
    UNIT,
    OTHER_UNIT,
    PROPERTY,
    ORG,
  );
});

afterAll(async () => {
  await Promise.all([
    app.$disconnect(),
    worker.$disconnect(),
    owner.$disconnect(),
  ]);
});

describe("raising a service request to a work order", () => {
  it("MT-S6-50: the desk raises it, once, and the work order says where it came from", async () => {
    const serviceRequestId = await aServiceRequest({ withRoom: true });

    const raised = await maintenance.escalateServiceRequest(
      DESK,
      serviceRequestId,
      { priority: "urgent" },
    );

    const [row] = await open(
      owner,
      `select source_type, source_service_request_id::text as source, priority,
              title, reported_by::text as reporter
         from public.maintenance_requests where id = $1::uuid`,
      raised.requestId,
    );
    expect(row).toMatchObject({
      source_type: "guest_service",
      source: serviceRequestId,
      priority: "urgent",
      title: "Radiator will not heat",
      reporter: DESK,
    });

    await expect(
      maintenance.escalateServiceRequest(DESK, serviceRequestId),
    ).rejects.toMatchObject({ reason: "unavailable" });
  });

  it("MT-S6-51: a request with no room is raised once the desk names one", async () => {
    const serviceRequestId = await aServiceRequest({ withRoom: false });

    await expect(
      maintenance.escalateServiceRequest(DESK, serviceRequestId),
    ).rejects.toBeInstanceOf(EscalationRefusedError);
    await expect(
      maintenance.escalateServiceRequest(DESK, serviceRequestId),
    ).rejects.toMatchObject({ reason: "needs_room" });

    await expect(
      maintenance.escalateServiceRequest(DESK, serviceRequestId, {
        unitId: OTHER_UNIT,
      }),
    ).resolves.toMatchObject({ number: expect.any(Number) });
  });

  it("MT-S6-52: a housekeeper, who does not manage guest requests, and a stranger are refused", async () => {
    const serviceRequestId = await aServiceRequest({ withRoom: true });

    await expect(
      maintenance.escalateServiceRequest(HOUSEKEEPER, serviceRequestId),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
    await expect(
      maintenance.escalateServiceRequest(OUTSIDER, serviceRequestId),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
  });

  it("MT-S6-53: it is recorded in the audit trail with the ids and nothing typed", async () => {
    const serviceRequestId = await aServiceRequest({ withRoom: true });
    const raised = await maintenance.escalateServiceRequest(
      DESK,
      serviceRequestId,
    );

    const [record] = await open(
      owner,
      `select actor_id::text as actor, context::text as context
         from audit.records
        where action = 'maintenance_request.escalated' and subject_id = $1
        order by occurred_at desc limit 1`,
      raised.requestId,
    );
    expect(record!.actor).toBe(DESK);
    expect(record!.context).not.toContain("Radiator");
  });
});

describe("raising a room issue", () => {
  it("MT-S6-54: a housekeeper raises what they found in a room", async () => {
    const raised = await maintenance.reportRoomIssue(HOUSEKEEPER, UNIT, {
      title: "  Window will not close ",
      details: null,
      priority: "can_wait",
    });

    const [row] = await open(
      owner,
      `select source_type, title, accommodation_unit_id::text as unit
         from public.maintenance_requests where id = $1::uuid`,
      raised.requestId,
    );
    expect(row).toMatchObject({
      source_type: "housekeeping",
      title: "Window will not close",
      unit: UNIT,
    });
  });

  it("MT-S6-55: a title that is too short is refused before any statement", async () => {
    await expect(
      maintenance.reportRoomIssue(HOUSEKEEPER, UNIT, {
        title: "ab",
        details: null,
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
  });
});

describe("vendors and parts", () => {
  let requestId: string;

  beforeAll(async () => {
    requestId = (
      await maintenance.reportRoomIssue(MANAGER, OTHER_UNIT, {
        title: "Basin tap leaks",
        details: null,
      })
    ).requestId;
  });

  it("MT-S6-56: a manager keeps vendors, sends work to one, and the board name follows", async () => {
    const { vendorId } = await maintenance.addVendor(MANAGER, PROPERTY, {
      name: " Atlas Plumbing ",
      trade: "Plumbing",
      phone: null,
      email: " Atlas@Example.Test ",
      note: null,
    });

    await maintenance.assignVendor(MANAGER, requestId, vendorId);

    const [row] = await open(
      owner,
      `select vendor, vendor_id::text as id from public.maintenance_requests where id = $1::uuid`,
      requestId,
    );
    expect(row).toEqual({ vendor: "Atlas Plumbing", id: vendorId });

    const listed = await maintenance.listVendors(MANAGER, PROPERTY);
    expect(listed).toEqual([
      expect.objectContaining({
        name: "Atlas Plumbing",
        email: "atlas@example.test",
        retired: false,
      }),
    ]);

    await maintenance.retireVendor(MANAGER, vendorId);
    await expect(
      maintenance.retireVendor(MANAGER, vendorId),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
    expect((await maintenance.listVendors(MANAGER, PROPERTY))[0]!.retired).toBe(
      true,
    );
  });

  it("MT-S6-57: the desk can neither read the vendor list nor add to it", async () => {
    expect(await maintenance.listVendors(DESK, PROPERTY)).toEqual([]);
    await expect(
      maintenance.addVendor(DESK, PROPERTY, {
        name: "Desk Vendor",
        trade: null,
        phone: null,
        email: null,
        note: null,
      }),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
  });

  it("MT-S6-58: a vendor name is kept once, and an address that is not one is refused", async () => {
    await expect(
      maintenance.addVendor(MANAGER, PROPERTY, {
        name: "Atlas Plumbing",
        trade: null,
        phone: null,
        email: null,
        note: null,
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
    await expect(
      maintenance.addVendor(MANAGER, PROPERTY, {
        name: "Bad Address",
        trade: null,
        phone: null,
        email: "not an address",
        note: null,
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
  });

  it("MT-S6-59: a manager records parts, everybody who reaches the Property reads them, a line is never edited", async () => {
    await maintenance.recordPart(MANAGER, requestId, {
      name: " Washer ",
      quantity: 2,
      note: null,
    });

    const seenByDesk = await maintenance.listParts(DESK, requestId);
    expect(seenByDesk).toEqual([
      expect.objectContaining({
        name: "Washer",
        quantity: 2,
        recordedBy: MANAGER,
      }),
    ]);

    await expect(
      maintenance.recordPart(DESK, requestId, {
        name: "Gasket",
        quantity: 1,
        note: null,
      }),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
    await expect(
      maintenance.recordPart(MANAGER, requestId, {
        name: "Gasket",
        quantity: 0,
        note: null,
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
  });

  it("MT-S6-60: no part is recorded on a cancelled work order", async () => {
    const cancelled = (
      await maintenance.reportRoomIssue(MANAGER, UNIT, {
        title: "Spurious report",
        details: null,
      })
    ).requestId;
    await maintenance.cancel(MANAGER, {
      requestId: cancelled,
      from: "new",
      reason: "Raised in error",
    });

    await expect(
      maintenance.recordPart(MANAGER, cancelled, {
        name: "Nothing",
        quantity: 1,
        note: null,
      }),
    ).rejects.toBeInstanceOf(PartRefusedError);
  });
});

describe("the service plan raises its own work orders", () => {
  let equipmentId: string;

  beforeAll(async () => {
    const [today] = await open(
      owner,
      `select to_char(app.property_today($1::uuid) - 200, 'YYYY-MM-DD') as day`,
      PROPERTY,
    );
    equipmentId = (
      await maintenance.addEquipment(MANAGER, PROPERTY, {
        name: "Chiller",
        category: "cooling",
        unitId: UNIT,
        location: null,
        serviceIntervalMonths: 6,
        lastServicedOn: today!.day as string,
      })
    ).equipmentId;
  });

  it("MT-S6-61: raises one work order for what is due, and a second pass raises none", async () => {
    const first = await planner.planDueServices();
    expect(first.failures).toEqual([]);
    expect(first.raised).toBeGreaterThanOrEqual(1);

    const second = await planner.planDueServices();
    expect(second.failures).toEqual([]);

    const rows = await open(
      owner,
      `select source_type, kind, status, reported_by::text as reporter,
              scheduled_due_date::text as due
         from public.maintenance_requests where equipment_id = $1::uuid`,
      equipmentId,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source_type: "preventive",
      kind: "service",
      status: "new",
      reporter: null,
    });
    expect(rows[0]!.due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("MT-S6-62: the board reads a work order with no reporter, and says it came from the plan", async () => {
    const board = await maintenance.board(MANAGER, PROPERTY);
    const card = board.requests.find(
      (c) => c.equipment?.equipmentId === equipmentId,
    );

    expect(card).toBeDefined();
    expect(card!.reporter).toBeNull();
    expect(card!.source).toBe("preventive");
  });

  it("MT-S6-63: a pass that fails reports the failure, and what it reports names no equipment and no person", async () => {
    const [today] = await open(
      owner,
      `select to_char(app.property_today($1::uuid) - 200, 'YYYY-MM-DD') as day`,
      PROPERTY,
    );
    await maintenance.addEquipment(MANAGER, PROPERTY, {
      name: "Sump Pump",
      category: "plumbing",
      unitId: UNIT,
      location: null,
      serviceIntervalMonths: 6,
      lastServicedOn: today!.day as string,
    });
    // A service due, and a worker that cannot plan it: the failure has to be
    // real for the assertions below to be able to fail.
    await owner.$executeRawUnsafe(
      "revoke execute on function app.worker_generate_preventive_maintenance() from ranza_worker",
    );
    let report: Awaited<ReturnType<typeof planner.planDueServices>>;
    try {
      report = await planner.planDueServices();
    } finally {
      await owner.$executeRawUnsafe(
        "grant execute on function app.worker_generate_preventive_maintenance() to ranza_worker",
      );
    }

    const ours = report.failures.filter((f) => f.organizationId === ORG);
    expect(ours).toHaveLength(1);
    const error = ours[0]!.error;
    const said = [
      error instanceof Error ? error.message : "",
      error instanceof Error ? (error.stack ?? "") : "",
    ].join("\n");
    expect(said.length).toBeGreaterThan(0);
    expect(said).not.toContain("Sump Pump");
    expect(said).not.toContain("Chiller");

    // Nothing was raised for it, and the next pass does.
    const retried = await planner.planDueServices();
    expect(retried.failures.filter((f) => f.organizationId === ORG)).toEqual(
      [],
    );
  });
});
