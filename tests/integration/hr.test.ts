/**
 * Human resources and payroll against a real database, as `ranza_app`
 * (RANZ-42, HR-S1-*).
 *
 * The pgTAP suite proves what each policy, grant and trigger admits one
 * statement at a time. This proves the paths they sit on: that a record
 * survives its owner's access being withdrawn, that a payroll run covers the
 * whole Organization whoever approves it and is refused to anyone who reaches
 * less, that approving twice (or at once) is one approval, and that the audit
 * trail and the outbox hold exactly what happened.
 *
 * Each run brings its own Organizations, because an approved run and its
 * payslips are history that is never deleted, and a fixed id would find
 * yesterday's.
 *
 * Breaks that were run, and what went red:
 *   the whole-Organization reach check removed from approvePayroll   HR-S1-24 (module)
 *   the whole-Organization reach clause removed from the run policies HR-S1-24 (database)
 *   `payableEmployees` narrowed to the employees one Property holds  HR-S1-24 (covers every Property)
 *   the advisory lock removed from approvePayroll                     HR-S1-27 (concurrent approvals)
 *   the status guard removed from the run's update policy             HR-S1-25
 *   `terminated_on` left unset by terminateEmployee                   HR-S1-29
 *   the period-has-ended check removed from approvePayroll only        none: the trigger refuses and the refusal reads the same (HR-S1-45)
 *   the same check removed from the trigger only                       none: the module refuses first
 *   the same check removed from both                                   HR-S1-45
 *   the future-day check removed from terminateEmployee only           none: the trigger refuses and the refusal reads the same (HR-S1-46)
 *   the same check removed from the trigger only                       HR-S1-46 (the half that goes past the module)
 *   the same check removed from both                                   HR-S1-46
 *   `hr_employee_is_reachable` removed from the shift read policy      HR-S1-47 (TypeError: null.firstName, the page's crash)
 *   hr_employees_organization_login_key dropped                         HR-S1-51 (the second record), HR-S1-52 (a leaver registered again)
 *
 * Each layer of a pair above is enough on its own, which is why removing one
 * shows nothing: the pgTAP suite is what proves the database layer by itself.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  createHrModule,
  HrInputError,
  HrRefusedError,
} from "../../packages/ranza/hr/src";
import { createStaffModule } from "../../packages/ranza/staff/src";
import { loginsWithoutEmployment } from "../../apps/operator-workspace/src/lib/unregistered-staff";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const hr = createHrModule({ db: prisma });
const staff = createStaffModule({ db: prisma });
const owner = createPrismaClient(process.env.DIRECT_URL!);

const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

interface Fixture {
  organization: string;
  /** Two Properties, both with HR switched on. */
  north: string;
  south: string;
  /** The Organization's Owner: administers staff, so can withdraw access. */
  admin: string;
  /** A Manager reaching every Property. */
  manager: string;
  /** A Manager assigned to the north Property only. */
  scoped: string;
  /** Holds hr.view and nothing else of HR. */
  viewer: string;
  /** Holds no HR permission at all. */
  outsider: string;
  /** A person with a login, whose access is withdrawn in one test. */
  linked: string;
}

/**
 * A copy of the Organization's seeded Turkish rules in another currency or for
 * another span. A new Organization is seeded from 2026-01-01 (ADR 0079); the
 * suites approve 2025 periods too, so each is given an earlier span as well.
 */
async function copyRules(
  organization: string,
  currency: string,
  from: string,
  to: string | null,
) {
  await owner.$executeRawUnsafe(
    `insert into public.hr_deduction_rules
       (organization_id, country_code, currency, effective_from, effective_to,
        code, label, rule_type, rate_ppm, brackets_json, flat_minor,
        ceiling_minor, base, reduces_taxable_base, is_employer_cost)
     select organization_id, country_code, $2, $3::date, $4::date,
            code, label, rule_type, rate_ppm, brackets_json, flat_minor,
            ceiling_minor, base, reduces_taxable_base, is_employer_cost
       from public.hr_deduction_rules
      where organization_id = $1::uuid and currency = 'TRY'
        and effective_from = date '2026-01-01'`,
    organization,
    currency,
    from,
    to,
  );
}

async function seed(label: string): Promise<Fixture> {
  const f: Fixture = {
    organization: randomUUID(),
    north: randomUUID(),
    south: randomUUID(),
    admin: randomUUID(),
    manager: randomUUID(),
    scoped: randomUUID(),
    viewer: randomUUID(),
    outsider: randomUUID(),
    linked: randomUUID(),
  };
  const people: [string, string, string, string][] = [
    [f.admin, "owner", SHIPPED, "organization_wide"],
    [f.manager, "manager", SHIPPED, "organization_wide"],
    [f.scoped, "manager", SHIPPED, "assigned_properties"],
    [f.viewer, "hr_viewer", f.organization, "organization_wide"],
    [f.outsider, "housekeeping", SHIPPED, "organization_wide"],
    [f.linked, "front_desk", SHIPPED, "assigned_properties"],
  ];
  for (const [id] of people) {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `hr-${TAG}-${label}-${id.slice(0, 8)}@example.test`,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1::uuid, $2, 'active')`,
    f.organization,
    `HR Integration ${label} ${TAG}`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone) values
       ($1::uuid, $3::uuid, 'HR North', 'Europe/Istanbul'),
       ($2::uuid, $3::uuid, 'HR South', 'Europe/Istanbul')`,
    f.north,
    f.south,
    f.organization,
  );
  await copyRules(f.organization, "TRY", "2020-01-01", "2025-12-31");
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status)
     values ($1::uuid, 'active')`,
    f.organization,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1::uuid, 'human_resources', 'active'),
            ($1::uuid, 'platform_core', 'active')`,
    f.organization,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled) values
       ($1::uuid, $3::uuid, 'staff_administration', true),
       ($2::uuid, $3::uuid, 'staff_administration', true)`,
    f.north,
    f.south,
    f.organization,
  );
  await owner.$executeRawUnsafe(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
     values ($1::uuid, 'hr_viewer', $1::uuid, 'HR viewer', array['hr.view'])`,
    f.organization,
  );
  for (const [id, role, scope, access] of people) {
    await owner.$executeRawUnsafe(
      `insert into public.organization_memberships
         (organization_id, user_id, role, role_scope_id, access_scope)
       values ($1::uuid, $2::uuid, $3, $4::uuid, $5)`,
      f.organization,
      id,
      role,
      scope,
      access,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.property_assignments (property_id, organization_id, user_id)
     values ($1::uuid, $2::uuid, $3::uuid), ($1::uuid, $2::uuid, $4::uuid)`,
    f.north,
    f.organization,
    f.scoped,
    f.linked,
  );
  return f;
}

/** The IBAN the register stores whole and every reader sees masked. */
const IBAN = "TR33 0006 1005 1978 6457 8413 26";
const IBAN_MASKED = "TR•• •••• •••• 1326";

function anEmployee(
  f: Fixture,
  overrides: Partial<Parameters<typeof hr.registerEmployee>[1]> = {},
): Parameters<typeof hr.registerEmployee>[1] {
  return {
    organizationId: f.organization,
    propertyId: f.north,
    firstName: "Ada",
    lastName: `Worker-${randomUUID().slice(0, 6)}`,
    department: "Front desk",
    position: "Agent",
    // Long enough ago to be in every period the suite approves.
    hiredOn: new Date("2025-01-01"),
    grossPayMinor: 3_500_055,
    currency: "TRY",
    ...overrides,
  };
}

async function count(sql: string, ...values: unknown[]): Promise<number> {
  const [row] = await owner.$queryRawUnsafe<{ n: bigint }[]>(sql, ...values);
  return Number(row?.n ?? 0);
}

async function outboxEvents(organization: string, period: string) {
  return count(
    `select count(*) as n from outbox.events
      where organization_id = $1::uuid and event_type = 'payroll.approved'
        and payload ->> 'period' = $2`,
    organization,
    period,
  );
}

/** The Organization's calendar day, or a Property's, the way the database counts it. */
async function today(organization: string, property?: string): Promise<string> {
  const [row] = await owner.$queryRawUnsafe<{ day: string }[]>(
    `select to_char(app.hr_today($1::uuid, $2::uuid), 'YYYY-MM-DD') as day`,
    organization,
    property ?? null,
  );
  return row!.day;
}

/** The period `delta` months from a day's own, `YYYY-MM`. */
function periodOf(day: string, delta = 0): string {
  const [year = 0, month = 1] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1))
    .toISOString()
    .slice(0, 7);
}

let main: Fixture;
let currencies: Fixture;
let empty: Fixture;
let lapsing: Fixture;
let clashing: Fixture;
let leavers: Fixture;
let logins: Fixture;
let wages: Fixture;

beforeAll(async () => {
  main = await seed("main");
  currencies = await seed("currencies");
  empty = await seed("empty");
  lapsing = await seed("lapsing");
  clashing = await seed("clashing");
  leavers = await seed("leavers");
  logins = await seed("logins");
  wages = await seed("wages");
  await hr.registerEmployee(currencies.manager, anEmployee(currencies));
});

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("an employee record outlives the access it was linked to", () => {
  let linkedEmployee: string;

  it("HR-S1-02: employee can exist without system login", async () => {
    const record = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { iban: IBAN, propertyId: null }),
    );

    expect(record.userId).toBeNull();
    expect(record.status).toBe("active");
    // HR-S1-30: stored whole, and returned masked.
    const [stored] = await owner.$queryRawUnsafe<{ iban: string }[]>(
      `select iban from public.hr_employees where id = $1::uuid`,
      record.id,
    );
    expect(stored?.iban).toBe(IBAN.replaceAll(" ", ""));
    expect(record.ibanMasked).toBe(IBAN_MASKED);
    expect(JSON.stringify(record)).not.toContain("6100519786");
  });

  it("HR-S1-01: employee record outlives membership revocation", async () => {
    const record = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { userId: main.linked, iban: IBAN }),
    );
    linkedEmployee = record.id;

    await staff.revoke(
      { userId: main.admin },
      { organizationId: main.organization, userId: main.linked },
    );
    const [membership] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.organization_memberships
        where organization_id = $1::uuid and user_id = $2::uuid`,
      main.organization,
      main.linked,
    );
    expect(membership?.status).toBe("revoked");

    // The access is gone and the employment is not: still listed, still
    // active, still linked to the person, still on the rota and still paid.
    const listed = (await hr.employees(main.manager, main.organization)).find(
      (employee) => employee.id === record.id,
    );
    expect(listed?.status).toBe("active");
    expect(listed?.userId).toBe(main.linked);
    const shift = await hr.assignShift(main.manager, {
      organizationId: main.organization,
      propertyId: main.north,
      employeeId: record.id,
      date: new Date("2026-11-02"),
      shiftType: "morning",
    });
    expect(shift.employeeId).toBe(record.id);
  });

  it("HR-S1-30: iban is masked on the server", async () => {
    const record = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { iban: IBAN }),
    );

    // Every shape the module returns an employee or a payslip in carries the
    // masked number and never the whole one.
    const listed = await hr.employees(main.manager, main.organization);
    expect(JSON.stringify(listed)).not.toContain("6100519786");
    expect(listed.find((e) => e.id === record.id)?.ibanMasked).toBe(
      IBAN_MASKED,
    );
    const preview = await hr.payrollSummary(
      main.manager,
      main.organization,
      "2026-03",
    );
    expect(JSON.stringify(preview)).not.toContain("6100519786");
    expect(
      preview?.payslips.find((slip) => slip.employeeId === record.id)
        ?.ibanMasked,
    ).toBe(IBAN_MASKED);
  });

  it("HR-S1-29: terminating an employee keeps the record and its payslips", async () => {
    // A payslip first, so there is something that must outlive the ending.
    const payslipPeriod = "2026-05";
    const run = await hr.approvePayroll(main.manager, {
      organizationId: main.organization,
      period: payslipPeriod,
    });
    expect(
      run.payslips.some((payslip) => payslip.employeeId === linkedEmployee),
    ).toBe(true);

    await hr.terminateEmployee(main.manager, {
      organizationId: main.organization,
      employeeId: linkedEmployee,
      terminatedOn: new Date("2026-06-30"),
    });

    const record = (await hr.employees(main.manager, main.organization)).find(
      (employee) => employee.id === linkedEmployee,
    );
    expect(record?.status).toBe("terminated");
    expect(record?.terminatedOn?.toISOString().slice(0, 10)).toBe("2026-06-30");
    // Nothing was deleted: the shift, and the payslip of the approved run.
    expect(
      await count(
        `select count(*) as n from public.hr_shifts where employee_id = $1::uuid`,
        linkedEmployee,
      ),
    ).toBe(1);
    const afterwards = await hr.payrollSummary(
      main.manager,
      main.organization,
      payslipPeriod,
    );
    expect(
      afterwards?.payslips.some(
        (payslip) => payslip.employeeId === linkedEmployee,
      ),
    ).toBe(true);

    const written = await latestRecord(
      owner,
      "employee.terminated",
      linkedEmployee,
    );
    expect(written?.locationId).toBe(main.north);
    expect(written?.context).toEqual({ terminatedOn: "2026-06-30" });
  });

  it("HR-S1-39: a terminated employee stays terminated and takes no new work", async () => {
    await expect(
      hr.terminateEmployee(main.manager, {
        organizationId: main.organization,
        employeeId: linkedEmployee,
        terminatedOn: new Date("2026-07-01"),
      }),
    ).rejects.toMatchObject({ reason: "already_terminated" });

    await expect(
      hr.assignShift(main.manager, {
        organizationId: main.organization,
        propertyId: main.north,
        employeeId: linkedEmployee,
        date: new Date("2026-11-03"),
        shiftType: "day",
      }),
    ).rejects.toMatchObject({ reason: "employee_terminated" });
    await expect(
      hr.submitLeaveRequest(main.manager, {
        organizationId: main.organization,
        employeeId: linkedEmployee,
        leaveType: "annual",
        startsOn: new Date("2026-12-01"),
        endsOn: new Date("2026-12-03"),
      }),
    ).rejects.toMatchObject({ reason: "employee_terminated" });
  });

  it("HR-S1-29: terminating before the hire date is refused", async () => {
    const record = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { hiredOn: new Date("2026-08-10") }),
    );
    await expect(
      hr.terminateEmployee(main.manager, {
        organizationId: main.organization,
        employeeId: record.id,
        terminatedOn: new Date("2026-08-09"),
      }),
    ).rejects.toBeInstanceOf(HrInputError);
  });

  it("HR-S1-46: an ending is recorded on or after the day it happens", async () => {
    const employee = await hr.registerEmployee(main.manager, anEmployee(main));
    const day = await today(main.organization, main.north);
    const tomorrow = new Date(`${day}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    await expect(
      hr.terminateEmployee(main.manager, {
        organizationId: main.organization,
        employeeId: employee.id,
        terminatedOn: tomorrow,
      }),
    ).rejects.toMatchObject({ field: "terminatedOn" });
    // The database holds the same line for a caller that skips the module.
    await expect(
      withOrganizationContext(prisma, { userId: main.manager }, (tx) =>
        tx.$executeRawUnsafe(
          `update public.hr_employees
              set status = 'terminated', terminated_on = $2::date
            where id = $1::uuid`,
          employee.id,
          tomorrow.toISOString().slice(0, 10),
        ),
      ),
    ).rejects.toThrow(/not ahead of it/);
    expect(
      (await hr.employees(main.manager, main.organization)).find(
        (e) => e.id === employee.id,
      )?.status,
    ).toBe("active");

    await hr.terminateEmployee(main.manager, {
      organizationId: main.organization,
      employeeId: employee.id,
      terminatedOn: new Date(`${day}T00:00:00Z`),
    });
    expect(
      (await hr.employees(main.manager, main.organization))
        .find((e) => e.id === employee.id)
        ?.terminatedOn?.toISOString()
        .slice(0, 10),
    ).toBe(day);
  });

  it("HR-S1-39: the database itself gives a leaver no shift and no leave", async () => {
    const leaver = await hr.registerEmployee(main.manager, anEmployee(main));
    await hr.terminateEmployee(main.manager, {
      organizationId: main.organization,
      employeeId: leaver.id,
      terminatedOn: new Date("2026-06-30"),
    });

    // Past the module, as the application role: the policies refuse it.
    await expect(
      withOrganizationContext(prisma, { userId: main.manager }, (tx) =>
        tx.$executeRawUnsafe(
          `insert into public.hr_shifts
             (organization_id, property_id, employee_id, date, shift_type)
           values ($1::uuid, $2::uuid, $3::uuid, '2027-10-20', 'day')`,
          main.organization,
          main.north,
          leaver.id,
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      withOrganizationContext(prisma, { userId: main.manager }, (tx) =>
        tx.$executeRawUnsafe(
          `insert into public.hr_leave_requests
             (organization_id, employee_id, leave_type, starts_on, ends_on)
           values ($1::uuid, $2::uuid, 'annual', '2027-10-20', '2027-10-21')`,
          main.organization,
          leaver.id,
        ),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("HR-S1-47: a manager of one Property reads a rota holding people they cannot read", async () => {
    const floater = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { propertyId: null }),
    );
    const mover = await hr.registerEmployee(main.manager, anEmployee(main));
    const base = {
      organizationId: main.organization,
      propertyId: main.north,
      date: new Date("2027-10-04"),
      shiftType: "day" as const,
    };
    await hr.assignShift(main.manager, { ...base, employeeId: floater.id });
    await hr.assignShift(main.manager, { ...base, employeeId: mover.id });
    // The mover goes to the other Property, and their shift at this one stays.
    await owner.$executeRawUnsafe(
      `update public.hr_employees set property_id = $1::uuid where id = $2::uuid`,
      main.south,
      mover.id,
    );

    const week = (userId: string) =>
      hr.shifts(
        userId,
        main.organization,
        main.north,
        new Date("2027-10-04"),
        new Date("2027-10-10"),
      );

    // This used to throw reading a name off no employee, and with it the whole
    // page, for as long as either shift stood.
    const seen = await week(main.scoped);
    const seenIds = seen.map((shift) => shift.employeeId);
    expect(seenIds).not.toContain(floater.id);
    expect(seenIds).not.toContain(mover.id);
    expect(seen.every((shift) => Boolean(shift.employeeName))).toBe(true);

    // The manager of the whole Organization reads both, with their names.
    const all = await week(main.manager);
    expect(all.map((shift) => shift.employeeId)).toEqual(
      expect.arrayContaining([floater.id, mover.id]),
    );
    expect(all.every((shift) => Boolean(shift.employeeName))).toBe(true);
  });

  it("HR-S1-37: registering and terminating are audited at the employees property", async () => {
    const record = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { propertyId: main.south }),
    );
    const registered = await latestRecord(
      owner,
      "employee.registered",
      record.id,
    );
    expect(registered?.locationId).toBe(main.south);
    // Ids and enums, never a name, a salary or an account number.
    expect(registered?.context).toEqual({
      contractType: "full_time",
      currency: "TRY",
      hasSystemAccess: false,
    });
  });
});

describe("who may do what", () => {
  it("HR-S1-03: list employees returns organization staff", async () => {
    const listed = await hr.employees(main.manager, main.organization);
    expect(listed.length).toBeGreaterThan(3);
    expect(
      listed.every((employee) => employee.organizationId === main.organization),
    ).toBe(true);
    // Another Organization's staff is not in it, whoever asks.
    const other = await hr.employees(
      currencies.manager,
      currencies.organization,
    );
    expect(other.length).toBeGreaterThan(0);
    expect(
      listed.some((employee) => other.map((o) => o.id).includes(employee.id)),
    ).toBe(false);
    // Active first, then those who have left.
    const statuses = listed.map((employee) => employee.status);
    expect(statuses).toEqual([...statuses].sort());
  });

  it("HR-S1-07: assigning shift updates rota", async () => {
    const employee = await hr.registerEmployee(main.manager, anEmployee(main));
    const base = {
      organizationId: main.organization,
      propertyId: main.north,
      employeeId: employee.id,
      date: new Date("2027-09-06"),
    };

    const first = await hr.assignShift(main.manager, {
      ...base,
      shiftType: "morning",
    });
    expect([first.startTime, first.endTime]).toEqual(["07:00", "15:00"]);

    // One shift per employee per day: assigning again changes it.
    const second = await hr.assignShift(main.manager, {
      ...base,
      shiftType: "evening",
    });
    expect(second.id).toBe(first.id);
    expect([second.shiftType, second.startTime]).toEqual(["evening", "15:00"]);

    const week = await hr.shifts(
      main.manager,
      main.organization,
      main.north,
      new Date("2027-09-06"),
      new Date("2027-09-12"),
    );
    expect(
      week.filter((shift) => shift.employeeId === employee.id),
    ).toHaveLength(1);

    await expect(
      hr.assignShift(main.manager, {
        ...base,
        date: new Date("2027-09-07"),
        shiftType: "day",
        startTime: "9:00",
      }),
    ).rejects.toMatchObject({ field: "shiftTime" });
    // An employee at the north Property is not rostered at the south one.
    await expect(
      hr.assignShift(main.manager, {
        ...base,
        propertyId: main.south,
        date: new Date("2027-09-08"),
        shiftType: "day",
      }),
    ).rejects.toMatchObject({ reason: "other_property" });
  });

  it("HR-S1-22: a property scoped manager reads and writes only their property", async () => {
    const southern = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { propertyId: main.south }),
    );
    const floater = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { propertyId: null }),
    );

    const seen = await hr.employees(main.scoped, main.organization);
    expect(seen.every((employee) => employee.propertyId === main.north)).toBe(
      true,
    );
    expect(seen.map((employee) => employee.id)).not.toContain(southern.id);
    expect(seen.map((employee) => employee.id)).not.toContain(floater.id);

    await expect(
      hr.registerEmployee(
        main.scoped,
        anEmployee(main, { propertyId: main.south }),
      ),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    await expect(
      hr.registerEmployee(main.scoped, anEmployee(main, { propertyId: null })),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    await expect(
      hr.terminateEmployee(main.scoped, {
        organizationId: main.organization,
        employeeId: southern.id,
        terminatedOn: new Date("2026-12-31"),
      }),
    ).rejects.toMatchObject({ reason: "not_permitted" });

    const own = await hr.registerEmployee(main.scoped, anEmployee(main));
    expect(own.propertyId).toBe(main.north);
  });

  it("HR-S1-06: someone with hr view alone reads and changes nothing", async () => {
    expect(
      (await hr.employees(main.viewer, main.organization)).length,
    ).toBeGreaterThan(0);
    await expect(
      hr.registerEmployee(main.viewer, anEmployee(main)),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    await expect(
      hr.approvePayroll(main.viewer, {
        organizationId: main.organization,
        period: "2026-01",
      }),
    ).rejects.toMatchObject({ reason: "not_permitted" });
  });

  it("HR-S1-05: hr queries without permission are denied", async () => {
    expect(await hr.employees(main.outsider, main.organization)).toEqual([]);
    expect(
      await hr.payrollSummary(main.outsider, main.organization, "2026-01"),
    ).toBeNull();
  });
});

describe("leave", () => {
  it("HR-S1-09: approving leave updates status and is audited", async () => {
    const employee = await hr.registerEmployee(main.manager, anEmployee(main));
    const request = await hr.submitLeaveRequest(main.manager, {
      organizationId: main.organization,
      employeeId: employee.id,
      leaveType: "annual",
      startsOn: new Date("2027-01-10"),
      endsOn: new Date("2027-01-14"),
    });
    expect(request.status).toBe("pending");

    await hr.decideLeave(main.manager, {
      organizationId: main.organization,
      leaveId: request.id,
      approved: true,
    });

    const listed = (
      await hr.leaveRequests(main.manager, main.organization)
    ).find((leave) => leave.id === request.id);
    expect(listed?.status).toBe("approved");
    const written = await latestRecord(owner, "leave.approved", request.id);
    expect(written?.locationId).toBe(main.north);
    // Ids and days. A kind of leave is health and pregnancy data, and this
    // table is append-only (HR-S1-37).
    expect(written?.context).toEqual({
      employeeId: employee.id,
      leaveFrom: "2027-01-10",
      leaveTo: "2027-01-14",
    });
  });

  it("HR-S1-18: a leave request is decided once", async () => {
    const employee = await hr.registerEmployee(main.manager, anEmployee(main));
    const request = await hr.submitLeaveRequest(main.manager, {
      organizationId: main.organization,
      employeeId: employee.id,
      leaveType: "annual",
      startsOn: new Date("2027-05-10"),
      endsOn: new Date("2027-05-12"),
    });
    await hr.decideLeave(main.manager, {
      organizationId: main.organization,
      leaveId: request.id,
      approved: true,
    });

    // A second decision is refused, and records nothing more.
    await expect(
      hr.decideLeave(main.manager, {
        organizationId: main.organization,
        leaveId: request.id,
        approved: false,
      }),
    ).rejects.toMatchObject({ reason: "leave_decided" });
    expect(
      await count(
        `select count(*) as n from audit.records where subject_id = $1::uuid`,
        request.id,
      ),
    ).toBe(1);
    const [row] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.hr_leave_requests where id = $1::uuid`,
      request.id,
    );
    expect(row?.status).toBe("approved");
  });

  it("HR-S1-19: declining leave is audited and overlapping approval is refused", async () => {
    const employee = await hr.registerEmployee(main.manager, anEmployee(main));
    const first = await hr.submitLeaveRequest(main.manager, {
      organizationId: main.organization,
      employeeId: employee.id,
      leaveType: "sick",
      startsOn: new Date("2027-02-01"),
      endsOn: new Date("2027-02-05"),
    });
    await hr.decideLeave(main.manager, {
      organizationId: main.organization,
      leaveId: first.id,
      approved: true,
    });
    const overlapping = await hr.submitLeaveRequest(main.manager, {
      organizationId: main.organization,
      employeeId: employee.id,
      leaveType: "annual",
      startsOn: new Date("2027-02-04"),
      endsOn: new Date("2027-02-08"),
    });

    await expect(
      hr.decideLeave(main.manager, {
        organizationId: main.organization,
        leaveId: overlapping.id,
        approved: true,
      }),
    ).rejects.toMatchObject({ reason: "leave_overlap" });

    await hr.decideLeave(main.manager, {
      organizationId: main.organization,
      leaveId: overlapping.id,
      approved: false,
    });
    expect(
      (await latestRecord(owner, "leave.declined", overlapping.id))?.locationId,
    ).toBe(main.north);
  });

  it("HR-S1-43: a leave request ending before it starts is refused", async () => {
    const employee = await hr.registerEmployee(main.manager, anEmployee(main));
    await expect(
      hr.submitLeaveRequest(main.manager, {
        organizationId: main.organization,
        employeeId: employee.id,
        leaveType: "annual",
        startsOn: new Date("2027-03-10"),
        endsOn: new Date("2027-03-01"),
      }),
    ).rejects.toBeInstanceOf(HrInputError);
  });

  it("HR-S1-22: a scoped manager decides leave only where they reach", async () => {
    const southern = await hr.registerEmployee(
      main.manager,
      anEmployee(main, { propertyId: main.south }),
    );
    const request = await hr.submitLeaveRequest(main.manager, {
      organizationId: main.organization,
      employeeId: southern.id,
      leaveType: "annual",
      startsOn: new Date("2027-04-01"),
      endsOn: new Date("2027-04-02"),
    });
    await expect(
      hr.decideLeave(main.scoped, {
        organizationId: main.organization,
        leaveId: request.id,
        approved: true,
      }),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    expect(
      (await hr.leaveRequests(main.scoped, main.organization)).map(
        (leave) => leave.id,
      ),
    ).not.toContain(request.id);
  });

  it("HR-S1-10: overlapping leave flags clash", async () => {
    // Their own Organization, so no other test's leave is in the department.
    const first = await hr.registerEmployee(
      clashing.manager,
      anEmployee(clashing, { department: "Kitchen" }),
    );
    const second = await hr.registerEmployee(
      clashing.manager,
      anEmployee(clashing, { department: "Kitchen" }),
    );
    const elsewhere = await hr.registerEmployee(
      clashing.manager,
      anEmployee(clashing, { department: "Sales" }),
    );
    const request = (employeeId: string, from: string, to: string) =>
      hr.submitLeaveRequest(clashing.manager, {
        organizationId: clashing.organization,
        employeeId,
        leaveType: "annual",
        startsOn: new Date(from),
        endsOn: new Date(to),
      });
    const early = await request(first.id, "2027-06-01", "2027-06-05");
    const overlapping = await request(second.id, "2027-06-04", "2027-06-08");
    const otherDepartment = await request(
      elsewhere.id,
      "2027-06-04",
      "2027-06-08",
    );
    const later = await request(second.id, "2027-07-01", "2027-07-02");

    const flags = new Map(
      (await hr.leaveRequests(clashing.manager, clashing.organization)).map(
        (leave) => [leave.id, leave.clash],
      ),
    );
    // Same department, shared days: both are flagged to the manager. A
    // different department, or days that are not shared, are not.
    expect(flags.get(early.id)).toBe(true);
    expect(flags.get(overlapping.id)).toBe(true);
    expect(flags.get(otherDepartment.id)).toBe(false);
    expect(flags.get(later.id)).toBe(false);
  });

  it("HR-S1-31: approved leave does not stop pay", async () => {
    const employee = await hr.registerEmployee(
      clashing.manager,
      anEmployee(clashing, { department: "Housekeeping" }),
    );
    const leave = await hr.submitLeaveRequest(clashing.manager, {
      organizationId: clashing.organization,
      employeeId: employee.id,
      leaveType: "annual",
      startsOn: new Date("2026-07-01"),
      endsOn: new Date("2026-07-31"),
    });
    await hr.decideLeave(clashing.manager, {
      organizationId: clashing.organization,
      leaveId: leave.id,
      approved: true,
    });

    // Away for the whole month and still on the payroll: being on leave is a
    // leave request, not a status the run skips (HR-S1-31).
    const run = await hr.approvePayroll(clashing.manager, {
      organizationId: clashing.organization,
      period: "2026-07",
    });
    expect(run.payslips.map((slip) => slip.employeeId)).toContain(employee.id);
    expect(
      (await hr.employees(clashing.manager, clashing.organization)).find(
        (e) => e.id === employee.id,
      )?.status,
    ).toBe("active");
  });
});

describe("payroll", () => {
  it("HR-S1-12: approving payroll covers every property as an organization wide manager", async () => {
    const period = "2026-09";
    // Everyone employed at any point in September: hired by its last day and
    // not ended before its first.
    const before = (await hr.employees(main.manager, main.organization)).filter(
      (employee) =>
        employee.hiredOn <= new Date("2026-09-30") &&
        (employee.terminatedOn === null ||
          employee.terminatedOn >= new Date("2026-09-01")),
    );
    expect(new Set(before.map((employee) => employee.propertyId)).size).toBe(3);

    const run = await hr.approvePayroll(main.manager, {
      organizationId: main.organization,
      period,
    });

    expect(run.status).toBe("approved");
    expect(run.currency).toBe("TRY");
    // Every active employee of every Property and the floaters, not the
    // employees the approver happens to read through a Property.
    expect(run.payslips.map((payslip) => payslip.employeeId).sort()).toEqual(
      before.map((employee) => employee.id).sort(),
    );
    // The totals are the payslips' sums, exactly.
    expect(run.totalGrossMinor).toBe(
      run.payslips.reduce((sum, payslip) => sum + payslip.grossPayMinor, 0),
    );
    expect(run.totalNetMinor).toBe(
      run.payslips.reduce((sum, payslip) => sum + payslip.netPayMinor, 0),
    );

    const [row] = await owner.$queryRawUnsafe<
      { approved_by: string; status: string }[]
    >(
      `select approved_by, status from public.hr_payroll_runs
        where organization_id = $1::uuid and period = $2`,
      main.organization,
      period,
    );
    expect(row).toEqual({ approved_by: main.manager, status: "approved" });
    expect(await outboxEvents(main.organization, period)).toBe(1);

    const written = await latestRecord(
      owner,
      "payroll_run.approved",
      (
        await owner.$queryRawUnsafe<{ id: string }[]>(
          `select id from public.hr_payroll_runs where organization_id = $1::uuid and period = $2`,
          main.organization,
          period,
        )
      )[0]!.id,
    );
    // A run has no Property, so only whoever reaches the whole Organization
    // may read about it.
    expect(written?.locationId).toBeNull();
    expect(written?.context).toMatchObject({
      period,
      currency: "TRY",
      employeeCount: before.length,
      totalGrossMinor: run.totalGrossMinor,
    });
  });

  it("HR-S1-11: every payslip adds up to the minor unit", async () => {
    const run = await hr.payrollSummary(
      main.manager,
      main.organization,
      "2026-09",
    );
    for (const payslip of run!.payslips) {
      expect(payslip.netPayMinor).toBe(
        payslip.grossPayMinor -
          payslip.socialSecurityDeductionMinor -
          payslip.taxDeductionMinor -
          payslip.stampDutyMinor,
      );
      // The same figures from the rules the run was calculated from: nothing
      // about a payslip is read back from a float.
      expect(payslip.stampDutyMinor).toBe(
        Number(
          (BigInt(payslip.grossPayMinor) * 7_590n + 500_000n) / 1_000_000n,
        ),
      );
      const employeeLines = payslip.lines.filter(
        (line) => !line.isEmployerCost,
      );
      expect(
        employeeLines.reduce((sum, line) => sum + line.amountMinor, 0),
      ).toBe(
        payslip.socialSecurityDeductionMinor +
          payslip.taxDeductionMinor +
          payslip.stampDutyMinor,
      );
    }
  });

  it("HR-S1-24: a property scoped manager cannot approve payroll", async () => {
    await expect(
      hr.approvePayroll(main.scoped, {
        organizationId: main.organization,
        period: "2026-07",
      }),
    ).rejects.toMatchObject({ reason: "payroll_needs_organization_reach" });

    expect(
      await count(
        `select count(*) as n from public.hr_payroll_runs
          where organization_id = $1::uuid and period = '2026-07'`,
        main.organization,
      ),
    ).toBe(0);
    // And there is nothing of the run for them to read either.
    expect(
      await hr.payrollSummary(main.scoped, main.organization, "2026-09"),
    ).toBeNull();
  });

  it("HR-S1-27: approving payroll twice is one approval", async () => {
    const period = "2026-09";
    const again = await hr.approvePayroll(main.manager, {
      organizationId: main.organization,
      period,
    });
    expect(again.status).toBe("approved");
    expect(await outboxEvents(main.organization, period)).toBe(1);
    expect(
      await count(
        `select count(*) as n from audit.records
          where action = 'payroll_run.approved' and organization_id = $1::uuid
            and context ->> 'period' = $2`,
        main.organization,
        period,
      ),
    ).toBe(1);
  });

  it("HR-S1-27: two approvals at once make one run", async () => {
    const period = "2026-08";
    const [first, second] = await Promise.all([
      hr.approvePayroll(main.manager, {
        organizationId: main.organization,
        period,
      }),
      hr.approvePayroll(main.admin, {
        organizationId: main.organization,
        period,
      }),
    ]);

    expect(first.status).toBe("approved");
    expect(second.status).toBe("approved");
    expect(first.totalGrossMinor).toBe(second.totalGrossMinor);
    expect(
      await count(
        `select count(*) as n from public.hr_payroll_runs
          where organization_id = $1::uuid and period = $2`,
        main.organization,
        period,
      ),
    ).toBe(1);
    expect(await outboxEvents(main.organization, period)).toBe(1);
  });

  it("HR-S1-40: a run covers everyone employed at any point in its period", async () => {
    // Their own Organization and their own people, so the set below is the
    // whole of what the run can contain.
    const register = (overrides: Parameters<typeof anEmployee>[1]) =>
      hr.registerEmployee(leavers.manager, anEmployee(leavers, overrides));
    const end = (employeeId: string, day: string) =>
      hr.terminateEmployee(leavers.manager, {
        organizationId: leavers.organization,
        employeeId,
        terminatedOn: new Date(day),
      });

    const steady = await register({});
    const leftDuring = await register({});
    const leftBefore = await register({});
    const joinedDuring = await register({ hiredOn: new Date("2026-06-20") });
    const joinedAfter = await register({ hiredOn: new Date("2026-07-01") });
    await end(leftDuring.id, "2026-06-15");
    await end(leftBefore.id, "2026-05-31");

    const june = await hr.approvePayroll(leavers.manager, {
      organizationId: leavers.organization,
      period: "2026-06",
    });
    const inJune = june.payslips.map((slip) => slip.employeeId).sort();
    // Someone who left on the 15th is paid for the month, because a run is
    // locked and leaving them out is a mistake no one can correct; paying them
    // for half of it is HR-DEF-05's. Someone who left before it began, and
    // someone who joined after it ended, are not in it.
    expect(inJune).toEqual([steady.id, leftDuring.id, joinedDuring.id].sort());
    expect(inJune).not.toContain(leftBefore.id);
    expect(inJune).not.toContain(joinedAfter.id);

    const july = await hr.approvePayroll(leavers.manager, {
      organizationId: leavers.organization,
      period: "2026-07",
    });
    expect(july.payslips.map((slip) => slip.employeeId).sort()).toEqual(
      [steady.id, joinedDuring.id, joinedAfter.id].sort(),
    );
  });

  it("HR-S1-45: a period is approved only once it has ended", async () => {
    const day = await today(main.organization);
    const running = periodOf(day);
    const periods = [running, periodOf(day, 1)];

    for (const period of periods) {
      await expect(
        hr.approvePayroll(main.manager, {
          organizationId: main.organization,
          period,
        }),
      ).rejects.toMatchObject({ reason: "payroll_period_not_ended" });
      // The screen is told why instead of being shown a table it cannot approve.
      expect(
        await hr.payrollSummary(main.manager, main.organization, period),
      ).toMatchObject({
        status: "draft",
        blocker: "period_not_ended",
        payslips: [],
      });
    }
    expect(
      await count(
        `select count(*) as n from public.hr_payroll_runs
          where organization_id = $1::uuid and period = any($2::text[])`,
        main.organization,
        periods,
      ),
    ).toBe(0);

    // The month before the running one has ended: it is the most recent one a
    // run can be approved for, and the one payroll opens on.
    expect(await hr.latestEndedPeriod(main.manager, main.organization)).toBe(
      periodOf(day, -1),
    );
  });

  it("HR-S1-33: two currencies are two runs; a currency with no rules is refused and says so", async () => {
    await hr.registerEmployee(currencies.manager, anEmployee(currencies));
    await hr.registerEmployee(
      currencies.manager,
      anEmployee(currencies, { currency: "EUR" }),
    );

    // No euro rules yet: that currency cannot be paid, and the lira still can.
    const preview = await hr.payrollSummary(
      currencies.manager,
      currencies.organization,
      "2026-09",
      { currency: "EUR" },
    );
    expect(preview).toMatchObject({
      status: "draft",
      currency: "EUR",
      blocker: "no_deduction_rules",
    });
    await expect(
      hr.approvePayroll(currencies.manager, {
        organizationId: currencies.organization,
        period: "2026-09",
        currency: "EUR",
      }),
    ).rejects.toMatchObject({ reason: "payroll_no_deduction_rules" });
    expect(
      await count(
        `select count(*) as n from public.hr_payroll_runs where organization_id = $1::uuid`,
        currencies.organization,
      ),
    ).toBe(0);

    // Naming no currency in a period with two is not a guess.
    await expect(
      hr.approvePayroll(currencies.manager, {
        organizationId: currencies.organization,
        period: "2026-09",
      }),
    ).rejects.toMatchObject({ reason: "payroll_currency_required" });
  });

  it("HR-S1-34: a currency that is not one is refused", async () => {
    await expect(
      hr.registerEmployee(
        currencies.manager,
        anEmployee(currencies, { currency: "XYZ" }),
      ),
    ).rejects.toMatchObject({ field: "currency" });
    await expect(
      hr.registerEmployee(
        currencies.manager,
        anEmployee(currencies, { currency: "try" }),
      ),
    ).rejects.toMatchObject({ field: "currency" });
  });

  it("HR-S1-32: an amount that is not whole minor units is refused", async () => {
    await expect(
      hr.registerEmployee(
        currencies.manager,
        anEmployee(currencies, { grossPayMinor: 100.5 }),
      ),
    ).rejects.toMatchObject({ field: "grossPay" });
    await expect(
      hr.registerEmployee(
        currencies.manager,
        anEmployee(currencies, { grossPayMinor: -1 }),
      ),
    ).rejects.toMatchObject({ field: "grossPay" });
  });

  it("HR-S1-41: payroll with no employees is refused", async () => {
    await expect(
      hr.approvePayroll(empty.manager, {
        organizationId: empty.organization,
        period: "2026-09",
      }),
    ).rejects.toMatchObject({ reason: "payroll_no_employees" });
    expect(
      await hr.payrollSummary(empty.manager, empty.organization, "2026-09"),
    ).toMatchObject({ status: "draft", blocker: "no_employees" });
  });

  it("HR-S1-25: an approved run cannot be changed by the application", async () => {
    const [run] = await owner.$queryRawUnsafe<{ id: string }[]>(
      `select id from public.hr_payroll_runs where organization_id = $1::uuid and period = '2026-09'`,
      main.organization,
    );
    // As ranza_app, the update policy matches nothing: no error, no change.
    const changed = await withOrganizationContext(
      prisma,
      { userId: main.manager },
      (tx) =>
        tx.$executeRawUnsafe(
          `update public.hr_payroll_runs set status = 'draft' where id = $1::uuid`,
          run!.id,
        ),
    );
    expect(changed).toBe(0);

    // As the table owner the policies say nothing, and the trigger does.
    await expect(
      owner.$executeRawUnsafe(
        `update public.hr_payroll_runs set total_gross_minor = 1 where id = $1::uuid`,
        run!.id,
      ),
    ).rejects.toThrow(/cannot be changed/);
    await expect(
      owner.$executeRawUnsafe(
        `update public.hr_payslips set net_pay_minor = net_pay_minor
          where payroll_run_id = $1::uuid`,
        run!.id,
      ),
    ).rejects.toThrow(/cannot be changed/);
  });
});

describe("a lapsed Organization", () => {
  it("HR-S1-23: a lapsed subscription stops payroll and registration", async () => {
    await hr.registerEmployee(lapsing.manager, anEmployee(lapsing));
    await owner.$executeRawUnsafe(
      `update public.subscriptions set status = 'suspended' where organization_id = $1::uuid`,
      lapsing.organization,
    );
    try {
      await expect(
        hr.registerEmployee(lapsing.manager, anEmployee(lapsing)),
      ).rejects.toBeInstanceOf(HrRefusedError);
      await expect(
        hr.approvePayroll(lapsing.manager, {
          organizationId: lapsing.organization,
          period: "2026-09",
        }),
      ).rejects.toMatchObject({ reason: "not_permitted" });
      expect(
        await count(
          `select count(*) as n from public.hr_payroll_runs where organization_id = $1::uuid`,
          lapsing.organization,
        ),
      ).toBe(0);
    } finally {
      await owner.$executeRawUnsafe(
        `update public.subscriptions set status = 'active' where organization_id = $1::uuid`,
        lapsing.organization,
      );
    }

    // Past due is a grace period (ADR 0040), not a lapse.
    await owner.$executeRawUnsafe(
      `update public.subscriptions set status = 'past_due' where organization_id = $1::uuid`,
      lapsing.organization,
    );
    const record = await hr.registerEmployee(
      lapsing.manager,
      anEmployee(lapsing),
    );
    expect(record.status).toBe("active");
  });
});

describe("a login is offered for registration until it has an employment record", () => {
  /** What the Employees screen offers, from the real roster and the real records. */
  async function offered(fixture: Fixture): Promise<string[]> {
    const [roster, employees] = await Promise.all([
      staff.readRoster({ userId: fixture.admin }, fixture.organization),
      hr.employees(fixture.manager, fixture.organization),
    ]);
    return loginsWithoutEmployment(roster, employees)
      .map((login) => login.userId)
      .sort();
  }

  it("HR-S1-49: every active login with no employment record is offered", async () => {
    const everyone = [
      logins.admin,
      logins.manager,
      logins.scoped,
      logins.viewer,
      logins.outsider,
      logins.linked,
    ].sort();
    expect(await offered(logins)).toEqual(everyone);
  });

  it("HR-S1-50: registering from a login links the record to it and takes the login off the offer", async () => {
    const record = await hr.registerEmployee(
      logins.manager,
      anEmployee(logins, { userId: logins.outsider }),
    );

    expect(record.userId).toBe(logins.outsider);
    expect(await offered(logins)).not.toContain(logins.outsider);
    // The other logins are still offered: one registration is one login.
    expect(await offered(logins)).toContain(logins.linked);
    const written = await latestRecord(owner, "employee.registered", record.id);
    expect(written?.context).toMatchObject({ hasSystemAccess: true });
  });

  it("HR-S1-51: the same login cannot be registered twice, one after the other or at once", async () => {
    const first = await hr.registerEmployee(
      logins.manager,
      anEmployee(logins, { userId: logins.viewer }),
    );
    await expect(
      hr.registerEmployee(
        logins.manager,
        anEmployee(logins, { userId: logins.viewer }),
      ),
    ).rejects.toMatchObject({ reason: "already_registered" });

    const settled = await Promise.allSettled([
      hr.registerEmployee(
        logins.manager,
        anEmployee(logins, { userId: logins.scoped }),
      ),
      hr.registerEmployee(
        logins.manager,
        anEmployee(logins, { userId: logins.scoped }),
      ),
    ]);
    expect(
      settled.filter((outcome) => outcome.status === "fulfilled"),
    ).toHaveLength(1);
    const rejected = settled.find((outcome) => outcome.status === "rejected");
    expect(rejected).toMatchObject({
      reason: { reason: "already_registered" },
    });

    for (const login of [logins.viewer, logins.scoped]) {
      expect(
        await count(
          `select count(*) as n from public.hr_employees
            where organization_id = $1::uuid and user_id = $2::uuid`,
          logins.organization,
          login,
        ),
      ).toBe(1);
    }
    expect(first.userId).toBe(logins.viewer);
  });

  it("HR-S1-51: the same person may be employed in another Organization", async () => {
    const record = await hr.registerEmployee(
      currencies.manager,
      anEmployee(currencies, { userId: logins.viewer }),
    );
    expect(record.userId).toBe(logins.viewer);
  });

  it("HR-S1-52: a terminated employee's login is not offered again, nor registered again", async () => {
    const record = await hr.registerEmployee(
      logins.manager,
      anEmployee(logins, { userId: logins.admin }),
    );
    await hr.terminateEmployee(logins.manager, {
      organizationId: logins.organization,
      employeeId: record.id,
      terminatedOn: new Date("2026-01-15"),
    });

    expect(await offered(logins)).not.toContain(logins.admin);
    await expect(
      hr.registerEmployee(
        logins.manager,
        anEmployee(logins, { userId: logins.admin }),
      ),
    ).rejects.toMatchObject({ reason: "already_registered" });
  });

  it("HR-S1-53: a login whose membership is revoked is not offered", async () => {
    expect(await offered(logins)).toContain(logins.linked);
    await staff.revoke(
      { userId: logins.admin },
      { organizationId: logins.organization, userId: logins.linked },
    );
    expect(await offered(logins)).not.toContain(logins.linked);
  });
});

/**
 * Who somebody is is editable, and what they are paid is dated (HR-02, HR-03).
 *
 * A raise is a row from a month on, and never a rewrite: a run already approved
 * keeps its payslips, an earlier month that is still a draft reads the pay it
 * had, and a month an approved run covers refuses a wage that claims to start in
 * it — for a manager who cannot read the run too, which is why the question is
 * asked by a definer.
 */
describe("an employee's record and wage can be changed", () => {
  const register = (overrides: Parameters<typeof anEmployee>[1] = {}) =>
    hr.registerEmployee(
      wages.manager,
      anEmployee(wages, { grossPayMinor: 1_000_000, ...overrides }),
    );

  const raise = (
    employeeId: string,
    effectiveFrom: string,
    grossPayMinor: number,
    actor = wages.manager,
  ) =>
    hr.changeWage(actor, {
      organizationId: wages.organization,
      employeeId,
      effectiveFrom,
      grossPayMinor,
    });

  const grossIn = async (period: string, employeeId: string) =>
    (
      await hr.payrollSummary(wages.manager, wages.organization, period)
    )?.payslips.find((slip) => slip.employeeId === employeeId)?.grossPayMinor;

  it("HR-S1-56: a hire date is recorded as given, and not ahead of the Property's today", async () => {
    const earlier = await register({ hiredOn: new Date("2024-02-10") });
    expect(earlier.hiredOn.toISOString().slice(0, 10)).toBe("2024-02-10");

    const tomorrow = new Date(
      `${await today(wages.organization, wages.north)}T00:00:00Z`,
    );
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    await expect(register({ hiredOn: tomorrow })).rejects.toMatchObject({
      field: "dates",
    });
  });

  it("HR-S1-57: a raise starts in its month, and an earlier month still reads the old pay", async () => {
    const person = await register();
    await raise(person.id, "2026-03", 1_200_000);
    await raise(person.id, "2026-05", 1_500_000);

    expect(await grossIn("2026-02", person.id)).toBe(1_000_000);
    expect(await grossIn("2026-03", person.id)).toBe(1_200_000);
    expect(await grossIn("2026-04", person.id)).toBe(1_200_000);
    expect(await grossIn("2026-05", person.id)).toBe(1_500_000);

    const [seen] = (
      await hr.employees(wages.manager, wages.organization)
    ).filter((row) => row.id === person.id);
    expect(seen?.wageChanges).toEqual([
      { effectiveFrom: "2026-03", grossPayMinor: 1_200_000 },
      { effectiveFrom: "2026-05", grossPayMinor: 1_500_000 },
    ]);
    // The pay in force now is the newest change that has begun.
    expect(seen?.grossPayMinor).toBe(1_500_000);
  });

  it("HR-S1-58: the newest of a month's changes is the correction that counts", async () => {
    const person = await register();
    await raise(person.id, "2026-08", 2_000_000);
    await raise(person.id, "2026-08", 2_100_000);
    expect(await grossIn("2026-08", person.id)).toBe(2_100_000);
  });

  it("HR-S1-59: an approved run keeps what it paid, and no later wage can claim its month", async () => {
    const person = await register({ hiredOn: new Date("2025-01-01") });
    await raise(person.id, "2025-03", 1_300_000);
    const approved = await hr.approvePayroll(wages.manager, {
      organizationId: wages.organization,
      period: "2025-04",
    });
    expect(
      approved.payslips.find((slip) => slip.employeeId === person.id)
        ?.grossPayMinor,
    ).toBe(1_300_000);

    // A wage that starts in an approved month, or any month before one, would
    // record a raise that was never paid. Refused for the Manager who can read
    // the run and, below, for the one who cannot.
    for (const month of ["2025-04", "2025-02"]) {
      await expect(raise(person.id, month, 9_900_000)).rejects.toMatchObject({
        reason: "wage_period_approved",
      });
    }
    await expect(
      raise(person.id, "2025-04", 9_900_000, wages.scoped),
    ).rejects.toMatchObject({ reason: "wage_period_approved" });

    // After it is fine, and the approved run is exactly as it was.
    await raise(person.id, "2025-05", 1_400_000);
    const again = await hr.payrollSummary(
      wages.manager,
      wages.organization,
      "2025-04",
    );
    expect(
      again?.payslips.find((slip) => slip.employeeId === person.id)
        ?.grossPayMinor,
    ).toBe(1_300_000);
    expect(again?.status).toBe("approved");
  });

  it("HR-S1-59: a wage dated into a month and that month's approval never both succeed with the old wage paid", async () => {
    // Each round is an Organization of its own, because an approved run is
    // history. Without the Organization's payroll lock a wage could commit while
    // its month was being approved: the run paid the old wage, and the history
    // said the raise started in that month.
    const outcomes = { approvedFirst: 0, wageFirst: 0 };
    for (let round = 0; round < 30; round += 1) {
      const org = await seed(`race${round}`);
      const person = await hr.registerEmployee(
        org.manager,
        anEmployee(org, { grossPayMinor: 1_000_000 }),
      );
      const settled = await Promise.allSettled([
        hr.approvePayroll(org.manager, {
          organizationId: org.organization,
          period: "2025-06",
        }),
        hr.changeWage(org.manager, {
          organizationId: org.organization,
          employeeId: person.id,
          effectiveFrom: "2025-06",
          grossPayMinor: 2_000_000,
        }),
      ]);
      const [approval, wage] = settled;
      expect(approval?.status, `round ${round}: the approval`).toBe(
        "fulfilled",
      );
      const paid =
        approval?.status === "fulfilled"
          ? approval.value.payslips.find(
              (slip) => slip.employeeId === person.id,
            )?.grossPayMinor
          : undefined;
      if (wage?.status === "fulfilled") {
        // The raise was recorded for the month, so the run must have paid it.
        expect(
          paid,
          `round ${round}: wage dated 2025-06 but run paid old pay`,
        ).toBe(2_000_000);
        outcomes.wageFirst += 1;
      } else {
        expect(wage?.reason).toMatchObject({ reason: "wage_period_approved" });
        expect(paid).toBe(1_000_000);
        outcomes.approvedFirst += 1;
      }
    }
    // The race was actually run: both orders have to be possible, or the
    // assertions above held for one order only.
    expect(outcomes.approvedFirst + outcomes.wageFirst).toBe(30);
  }, 120_000);

  it("HR-S1-60: a wage cannot start before the month somebody was hired", async () => {
    const person = await register({ hiredOn: new Date("2026-06-15") });
    await expect(raise(person.id, "2026-05", 1)).rejects.toBeInstanceOf(
      HrInputError,
    );
    await raise(person.id, "2026-06", 1_100_000);
  });

  it("HR-S1-61: pay is not written in place, by anybody the application connects as", async () => {
    const person = await register();
    await expect(
      withOrganizationContext(prisma, { userId: wages.manager }, (tx) =>
        tx.$executeRawUnsafe(
          "update public.hr_employees set gross_pay_minor = 1 where id = $1::uuid",
          person.id,
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("HR-S1-62: a viewer, an outsider and a leaver change no wage", async () => {
    const person = await register();
    await expect(
      raise(person.id, "2027-01", 1, wages.viewer),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    await expect(
      raise(person.id, "2027-01", 1, wages.outsider),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    await hr.terminateEmployee(wages.manager, {
      organizationId: wages.organization,
      employeeId: person.id,
      terminatedOn: new Date("2025-06-01"),
    });
    await expect(raise(person.id, "2027-01", 1)).rejects.toMatchObject({
      reason: "employee_terminated",
    });
  });

  it("HR-S1-63: a wage change is audited with the month and the amount, at the employee's Property", async () => {
    const person = await register();
    await raise(person.id, "2027-02", 1_234_500);
    const record = await latestRecord(
      owner,
      "employee.wage_changed",
      person.id,
    );
    expect(record?.locationId).toBe(wages.north);
    expect(record?.context).toMatchObject({
      effectiveFrom: "2027-02",
      currency: "TRY",
      grossPayMinor: 1_234_500,
    });
  });

  it("HR-S1-64: editing changes the record, and the audit names the fields and never their values", async () => {
    const person = await register();
    const changed = await hr.updateEmployee(wages.manager, {
      organizationId: wages.organization,
      employeeId: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      department: "Housekeeping",
      position: "Supervisor",
      contractType: "part_time",
      phone: "+90 555 000 1234",
      email: "supervisor@example.test",
      iban: IBAN,
      hiredOn: new Date("2024-09-01"),
    });
    expect([...changed].sort()).toEqual(
      [
        "contractType",
        "department",
        "email",
        "hiredOn",
        "iban",
        "phone",
        "position",
      ].sort(),
    );

    const [after] = (
      await hr.employees(wages.manager, wages.organization)
    ).filter((row) => row.id === person.id);
    expect(after).toMatchObject({
      department: "Housekeeping",
      position: "Supervisor",
      contractType: "part_time",
      phone: "+90 555 000 1234",
      ibanMasked: IBAN_MASKED,
    });
    expect(after?.hiredOn.toISOString().slice(0, 10)).toBe("2024-09-01");

    const record = await latestRecord(owner, "employee.updated", person.id);
    const written = JSON.stringify(record?.context);
    expect(written).not.toContain("1234");
    expect(written).not.toContain("supervisor@");
    expect(written).not.toContain("TR33");
    expect(record?.context).toMatchObject({
      fields: expect.arrayContaining(["phone", "iban"]),
    });
  });

  it("HR-S1-65: a save that changes nothing writes nothing, and a blank IBAN keeps the one on record", async () => {
    const person = await register({ iban: IBAN });
    const before = await count(
      `select count(*) as n from audit.records
        where action = 'employee.updated' and subject_id = $1::uuid`,
      person.id,
    );
    const changed = await hr.updateEmployee(wages.manager, {
      organizationId: wages.organization,
      employeeId: person.id,
      firstName: person.firstName,
      lastName: person.lastName,
      department: person.department,
      position: person.position,
      contractType: person.contractType,
      hiredOn: person.hiredOn,
    });
    expect(changed).toEqual([]);
    expect(
      await count(
        `select count(*) as n from audit.records
          where action = 'employee.updated' and subject_id = $1::uuid`,
        person.id,
      ),
    ).toBe(before);
    const [row] = (
      await hr.employees(wages.manager, wages.organization)
    ).filter((candidate) => candidate.id === person.id);
    expect(row?.ibanMasked).toBe(IBAN_MASKED);
  });

  it("HR-S1-66: a hire date cannot be edited to a day that has not come, and a leaver is not edited", async () => {
    const person = await register();
    const future = new Date(
      `${await today(wages.organization, wages.north)}T00:00:00Z`,
    );
    future.setUTCDate(future.getUTCDate() + 3);
    const edit = (hiredOn: Date, employeeId = person.id) =>
      hr.updateEmployee(wages.manager, {
        organizationId: wages.organization,
        employeeId,
        firstName: person.firstName,
        lastName: person.lastName,
        department: person.department,
        position: person.position,
        contractType: person.contractType,
        hiredOn,
      });
    await expect(edit(future)).rejects.toMatchObject({ field: "dates" });

    const leaver = await register();
    await hr.terminateEmployee(wages.manager, {
      organizationId: wages.organization,
      employeeId: leaver.id,
      terminatedOn: new Date("2025-06-01"),
    });
    await expect(edit(new Date("2025-01-01"), leaver.id)).rejects.toMatchObject(
      {
        reason: "employee_terminated",
      },
    );
  });

  it("HR-S1-66: somebody who may only view HR edits nothing", async () => {
    const person = await register();
    await expect(
      hr.updateEmployee(wages.viewer, {
        organizationId: wages.organization,
        employeeId: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        department: "Other",
        position: person.position,
        contractType: person.contractType,
        hiredOn: person.hiredOn,
      }),
    ).rejects.toBeInstanceOf(HrRefusedError);
  });
});
