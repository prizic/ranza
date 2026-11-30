/**
 * Payroll in production, against a real database, as `ranza_app` (ADR 0079,
 * HP-S1-*).
 *
 * The pgTAP suite `hr_payroll_production` proves what each policy, grant and
 * trigger admits one statement at a time, and the unit suites prove the
 * arithmetic. This proves the paths between them, through the module the
 * screen calls: that a month is calculated from the rules in force on its last
 * day, that a part month and unpaid leave come off in the right order, that
 * tax is cumulative over the year, that a reversal and the adjustment after it
 * are what the database writes, that a payslip is paid once, that the bank
 * file carries the whole IBAN and is audited without it, and that nobody
 * approves their own hours.
 *
 * Each case brings its own Organization, because an approved run, a payout and
 * a time entry are history that is never deleted.
 *
 * Breaks that were run, and what went red:
 *   the prior months' tax base passed as zero                         HP-S1-75 (month nine taxed at 318,750, not 325,000)
 *   unpaid leave days forced to zero in payPeriodDays                 HP-S1-74
 *   the formula guard removed from csvCell                            HP-S1-78
 *   the whole IBAN replaced by a masked one in the bank file          HP-S1-77
 *   reversePayroll's approve_payroll check weakened to hr.manage      none: app.reverse_payroll_run refuses the same reason (pgTAP HP-S1-12); each layer is enough alone
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import {
  createHrModule,
  HrRefusedError,
  statutoryCsv,
} from "../../packages/ranza/hr/src";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const hr = createHrModule({ db: prisma });
const owner = createPrismaClient(process.env.DIRECT_URL!);

const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);
const IBAN = "TR33 0006 1005 1978 6457 8413 26";
const IBAN_COMPACT = "TR330006100519786457841326";

interface Fixture {
  organization: string;
  north: string;
  /** Holds hr.manage_payroll and hr.approve_payroll, across the Organization. */
  admin: string;
  /** hr.view and hr.manage: approves a month, may not reverse or pay it. */
  manager: string;
  /** hr.manage_payroll only: pays, exports, does not reverse. */
  clerk: string;
  /** An employee's login, with no HR permission. */
  worker: string;
}

async function seed(label: string): Promise<Fixture> {
  const f: Fixture = {
    organization: randomUUID(),
    north: randomUUID(),
    admin: randomUUID(),
    manager: randomUUID(),
    clerk: randomUUID(),
    worker: randomUUID(),
  };
  const people: [string, string, string, string][] = [
    [f.admin, "owner", SHIPPED, "organization_wide"],
    [f.manager, "manager", SHIPPED, "organization_wide"],
    [f.clerk, "payroll_clerk", f.organization, "organization_wide"],
    [f.worker, "front_desk", SHIPPED, "assigned_properties"],
  ];
  for (const [id] of people) {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `hp-${TAG}-${label}-${id.slice(0, 8)}@example.test`,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1::uuid, $2, 'active')`,
    f.organization,
    `HR Production ${label} ${TAG}`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone)
     values ($1::uuid, $2::uuid, 'HR North', 'Europe/Istanbul')`,
    f.north,
    f.organization,
  );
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
       (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $2::uuid, 'staff_administration', true)`,
    f.north,
    f.organization,
  );
  await owner.$executeRawUnsafe(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
     values ($1::uuid, 'payroll_clerk', $1::uuid, 'Payroll clerk',
             array['hr.view', 'hr.manage', 'hr.manage_payroll'])`,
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
     values ($1::uuid, $2::uuid, $3::uuid)`,
    f.north,
    f.organization,
    f.worker,
  );
  return f;
}

async function employee(
  f: Fixture,
  overrides: Partial<Parameters<typeof hr.registerEmployee>[1]> = {},
) {
  return hr.registerEmployee(f.manager, {
    organizationId: f.organization,
    propertyId: f.north,
    firstName: "Ada",
    lastName: `Worker-${randomUUID().slice(0, 6)}`,
    department: "Front desk",
    position: "Agent",
    hiredOn: new Date("2025-01-01"),
    grossPayMinor: 3_100_000,
    currency: "TRY",
    ...overrides,
  });
}

/** The seeded Turkish rules of an Organization, in another currency. */
async function rulesInCurrency(organization: string, currency: string) {
  await owner.$executeRawUnsafe(
    `insert into public.hr_deduction_rules
       (organization_id, country_code, currency, effective_from, code, label,
        rule_type, rate_ppm, brackets_json, flat_minor, ceiling_minor, base,
        reduces_taxable_base, is_employer_cost)
     select organization_id, country_code, $2, effective_from, code, label,
            rule_type, rate_ppm, brackets_json, flat_minor, ceiling_minor, base,
            reduces_taxable_base, is_employer_cost
       from public.hr_deduction_rules
      where organization_id = $1::uuid and currency = 'TRY'`,
    organization,
    currency,
  );
}

async function approved(f: Fixture, period: string, currency = "TRY") {
  const run = await hr.approvePayroll(f.manager, {
    organizationId: f.organization,
    period,
    currency,
  });
  expect(run.status).toBe("approved");
  expect(run.runId).not.toBeNull();
  return run;
}

beforeAll(async () => {
  await owner.$queryRaw`select 1`;
});

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("a period in two currencies", () => {
  it("HP-S1-21: is two runs, and a currency without rules is refused until it has them", async () => {
    const f = await seed("currencies");
    await employee(f);
    await employee(f, { currency: "EUR", grossPayMinor: 250_000 });

    await expect(
      hr.approvePayroll(f.manager, {
        organizationId: f.organization,
        period: "2026-03",
        currency: "EUR",
      }),
    ).rejects.toMatchObject({ reason: "payroll_no_deduction_rules" });

    const lira = await approved(f, "2026-03");
    await rulesInCurrency(f.organization, "EUR");
    const euro = await approved(f, "2026-03", "EUR");

    expect(lira.runId).not.toBe(euro.runId);
    expect(lira.currency).toBe("TRY");
    expect(euro.currency).toBe("EUR");
    // Each run holds one person, and its total is that person's, not a sum
    // across currencies.
    expect(lira.totalGrossMinor).toBe(3_100_000);
    expect(euro.totalGrossMinor).toBe(250_000);
    expect(lira.payslips).toHaveLength(1);
    expect(euro.payslips).toHaveLength(1);

    const summary = await hr.payrollSummary(
      f.manager,
      f.organization,
      "2026-03",
      {
        currency: "TRY",
      },
    );
    expect(summary?.currencies.map((c) => [c.currency, c.status])).toEqual([
      ["EUR", "approved"],
      ["TRY", "approved"],
    ]);
  });
});

describe("what a month earns", () => {
  it("HP-S1-74: a part month and unpaid leave come off separately, and the lines add up", async () => {
    const f = await seed("proration");
    const person = await employee(f, {
      hiredOn: new Date("2026-03-16"),
      grossPayMinor: 3_100_000,
    });
    const leave = await hr.submitLeaveRequest(f.manager, {
      organizationId: f.organization,
      employeeId: person.id,
      leaveType: "unpaid",
      startsOn: new Date("2026-03-20"),
      endsOn: new Date("2026-03-21"),
    });
    await hr.decideLeave(f.manager, {
      organizationId: f.organization,
      leaveId: leave.id,
      approved: true,
    });

    const run = await approved(f, "2026-03");
    const [slip] = run.payslips;
    expect(slip).toMatchObject({
      fullGrossMinor: 3_100_000,
      calendarDays: 31,
      employedDays: 16,
      unpaidLeaveDays: 2,
      prorationDeductionMinor: 1_500_000,
      unpaidLeaveDeductionMinor: 200_000,
      grossPayMinor: 1_400_000,
      socialSecurityDeductionMinor: 210_000,
      taxDeductionMinor: 178_500,
      stampDutyMinor: 10_626,
      netPayMinor: 1_000_874,
    });
    expect(
      slip!.fullGrossMinor -
        slip!.prorationDeductionMinor -
        slip!.unpaidLeaveDeductionMinor,
    ).toBe(slip!.grossPayMinor);
    const employerLines = slip!.lines.filter((line) => line.isEmployerCost);
    expect(employerLines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(
      slip!.employerCostMinor,
    );
    expect(run.totalEmployerCostMinor).toBe(slip!.employerCostMinor);
  });

  it("HP-S1-75: income tax is cumulative over the year, so the month that crosses a bracket pays at both rates", async () => {
    const f = await seed("cumulative");
    await employee(f, { grossPayMinor: 2_500_000 });
    const taxes: number[] = [];
    for (let month = 1; month <= 9; month += 1) {
      const run = await approved(f, `2026-${String(month).padStart(2, "0")}`);
      taxes.push(run.payslips[0]!.taxDeductionMinor);
    }
    // 15% of a taxable base of 21,250.00 a month, until the year to date passes
    // 190,000.00 in month nine, where 1,250.00 of it is taxed at 20%.
    expect(taxes.slice(0, 8)).toEqual(Array(8).fill(318_750));
    expect(taxes[8]).toBe(325_000);
    expect(taxes.reduce((a, b) => a + b, 0)).toBe(2_875_000);
  });

  it("HP-S1-80: a rule revised from a date applies to the months from it, and the old rate is kept beside the new", async () => {
    const f = await seed("revision");
    await employee(f, { grossPayMinor: 1_000_000 });

    const rules = await hr.deductionRules(f.admin, f.organization);
    const social = rules.find(
      (rule) =>
        rule.code === "SGK_EMPLOYEE" &&
        rule.currency === "TRY" &&
        rule.effectiveTo === null,
    )!;
    await expect(
      hr.reviseDeductionRule(f.manager, {
        organizationId: f.organization,
        ruleId: social.id,
        effectiveFrom: "2026-07-01",
        ratePpm: 150_000,
      }),
    ).rejects.toBeInstanceOf(HrRefusedError);

    await hr.reviseDeductionRule(f.admin, {
      organizationId: f.organization,
      ruleId: social.id,
      effectiveFrom: "2026-07-01",
      ratePpm: 150_000,
    });

    const june = await approved(f, "2026-06");
    const august = await approved(f, "2026-08");
    const socialIn = (run: typeof june) =>
      run.payslips[0]!.lines.find((line) => line.code === "SGK_EMPLOYEE")!;
    expect(socialIn(june)).toMatchObject({
      ratePpm: 140_000,
      amountMinor: 140_000,
    });
    expect(socialIn(august)).toMatchObject({
      ratePpm: 150_000,
      amountMinor: 150_000,
    });

    const after = await hr.deductionRules(f.admin, f.organization);
    const closed = after.find((rule) => rule.id === social.id)!;
    expect(closed.ratePpm).toBe(140_000);
    expect(closed.effectiveTo).toBe("2026-06-30");
    const record = await latestRecord(
      owner,
      "deduction_rule.revised",
      social.id,
    );
    expect(record?.context).toMatchObject({
      code: "SGK_EMPLOYEE",
      currency: "TRY",
    });
  });
});

describe("reversing a run and paying it again", () => {
  it("HP-S1-76: only hr.approve_payroll reverses, the original is untouched, and an adjustment pays the month again", async () => {
    const f = await seed("reversal");
    await employee(f, { grossPayMinor: 3_100_000 });
    const run = await approved(f, "2026-03");

    for (const user of [f.manager, f.clerk]) {
      await expect(
        hr.reversePayroll(user, {
          organizationId: f.organization,
          runId: run.runId!,
          reason: "Wrong unpaid leave",
        }),
      ).rejects.toMatchObject({ reason: "not_permitted" });
    }
    await expect(
      hr.reversePayroll(f.admin, {
        organizationId: f.organization,
        runId: run.runId!,
        reason: "ab",
      }),
    ).rejects.toMatchObject({ field: "reason" });

    const reversalId = await hr.reversePayroll(f.admin, {
      organizationId: f.organization,
      runId: run.runId!,
      reason: "Wrong unpaid leave",
    });

    const original = await hr.payrollSummary(
      f.admin,
      f.organization,
      "2026-03",
      {
        currency: "TRY",
      },
    );
    expect(original).toMatchObject({
      runId: run.runId,
      kind: "regular",
      totalGrossMinor: 3_100_000,
      reversed: true,
    });
    expect(original?.corrections).toEqual([
      expect.objectContaining({
        id: reversalId,
        kind: "reversal",
        totalGrossMinor: -3_100_000,
        reason: "Wrong unpaid leave",
        sourceRunId: run.runId,
      }),
    ]);

    await expect(
      hr.reversePayroll(f.admin, {
        organizationId: f.organization,
        runId: run.runId!,
        reason: "Again",
      }),
    ).rejects.toBeInstanceOf(HrRefusedError);

    const record = await latestRecord(owner, "payroll.reversed", run.runId!);
    expect(record?.reason).toBe("Wrong unpaid leave");
    expect(record?.context).toMatchObject({
      reversalRunId: reversalId,
      payslipsAlreadyPaid: 0,
    });

    // A person on the original's leave is now decided, and the month is paid
    // again from what is true.
    await expect(
      hr.adjustPayroll(f.manager, {
        organizationId: f.organization,
        period: "2026-03",
        currency: "TRY",
      }),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    const adjusted = await hr.adjustPayroll(f.admin, {
      organizationId: f.organization,
      period: "2026-03",
      currency: "TRY",
    });
    expect(adjusted).toMatchObject({ kind: "adjustment", status: "approved" });
    expect(adjusted.totalGrossMinor).toBe(3_100_000);
    const adjustedRecord = await latestRecord(
      owner,
      "payroll_run.adjusted",
      adjusted.runId!,
    );
    expect(adjustedRecord?.context).toMatchObject({ revisesRunId: run.runId });
  });
});

describe("paying the payslips", () => {
  it("HP-S1-24: a payslip is paid once, whatever the key, and a failure is a record, not a deletion", async () => {
    const f = await seed("payouts");
    await employee(f, { iban: IBAN });
    const run = await approved(f, "2026-03");
    const payslipId = run.payslips[0]!.id;

    await expect(
      hr.recordPayout(f.manager, {
        organizationId: f.organization,
        payslipId,
        status: "paid",
        paymentMethod: "bank_transfer",
        idempotencyKey: `${TAG}-manager-1`,
      }),
    ).rejects.toMatchObject({ reason: "not_permitted" });

    await hr.recordPayout(f.clerk, {
      organizationId: f.organization,
      payslipId,
      status: "pending",
      paymentMethod: "bank_transfer",
      idempotencyKey: `${TAG}-attempt-0`,
    });
    const failed = await hr.recordPayout(f.clerk, {
      organizationId: f.organization,
      payslipId,
      status: "failed",
      paymentMethod: "bank_transfer",
      idempotencyKey: `${TAG}-attempt-1`,
      failureReason: "Account closed",
    });
    const paid = await hr.recordPayout(f.clerk, {
      organizationId: f.organization,
      payslipId,
      status: "paid",
      paymentMethod: "bank_transfer",
      idempotencyKey: `${TAG}-attempt-2`,
      bankReference: "REF-1",
    });
    expect(paid).not.toBe(failed);

    // The same key is the same attempt; another key is refused.
    expect(
      await hr.recordPayout(f.clerk, {
        organizationId: f.organization,
        payslipId,
        status: "paid",
        paymentMethod: "bank_transfer",
        idempotencyKey: `${TAG}-attempt-2`,
        bankReference: "REF-1",
      }),
    ).toBe(paid);
    await expect(
      hr.recordPayout(f.clerk, {
        organizationId: f.organization,
        payslipId,
        status: "paid",
        paymentMethod: "cash",
        idempotencyKey: `${TAG}-attempt-3`,
      }),
    ).rejects.toBeInstanceOf(HrRefusedError);

    const after = await hr.payrollSummary(f.clerk, f.organization, "2026-03", {
      currency: "TRY",
    });
    expect(after?.payslips[0]?.payout).toMatchObject({
      status: "paid",
      bankReference: "REF-1",
    });
    const record = await latestRecord(owner, "payroll_payout.paid", payslipId);
    expect(record?.context).toMatchObject({
      amountMinor: run.payslips[0]!.netPayMinor,
    });
  });

  it("HP-S1-77: the bank file carries the whole IBAN to hr.manage_payroll, leaves out a paid payslip and is audited without the number", async () => {
    const f = await seed("bank");
    const paidPerson = await employee(f, { iban: IBAN });
    await employee(f, { iban: null, firstName: "Cash" });
    const run = await approved(f, "2026-03");

    await expect(
      hr.bankTransferExport(f.manager, f.organization, run.runId!),
    ).rejects.toMatchObject({ reason: "not_permitted" });

    const file = await hr.bankTransferExport(
      f.clerk,
      f.organization,
      run.runId!,
    );
    expect(file.included).toBe(1);
    expect(file.skipped).toEqual([
      expect.objectContaining({
        employeeName: expect.stringContaining("Cash"),
      }),
    ]);
    expect(file.csv).toContain(IBAN_COMPACT);
    const slip = run.payslips.find((s) => s.employeeId === paidPerson.id)!;
    expect(file.totalMinor).toBe(slip.netPayMinor);

    const record = await latestRecord(
      owner,
      "payroll_run.bank_file_exported",
      run.runId!,
    );
    expect(record?.context).toMatchObject({
      included: 1,
      skipped: 1,
      totalMinor: slip.netPayMinor,
    });
    expect(JSON.stringify(record?.context)).not.toContain("TR33");

    await hr.recordPayout(f.clerk, {
      organizationId: f.organization,
      payslipId: slip.id,
      status: "paid",
      paymentMethod: "bank_transfer",
      idempotencyKey: `${TAG}-bank-1`,
    });
    const again = await hr.bankTransferExport(
      f.clerk,
      f.organization,
      run.runId!,
    );
    expect(again.included).toBe(0);
  });
});

describe("the statutory summary", () => {
  it("HP-S1-78: lists each person's withholding, writes a name that is a formula as text, and is audited without the names", async () => {
    const f = await seed("statutory");
    await employee(f, { firstName: "=HYPERLINK(1)", lastName: "Evil" });
    const run = await approved(f, "2026-03");

    await expect(
      hr.statutorySummary(f.worker, f.organization, run.runId!),
    ).rejects.toBeInstanceOf(HrRefusedError);

    for (const user of [f.clerk, f.admin]) {
      const summary = await hr.statutorySummary(
        user,
        f.organization,
        run.runId!,
      );
      expect(summary.totals).toMatchObject({
        grossMinor: 3_100_000,
        socialSecurityEmployeeMinor: 434_000,
        unemploymentEmployeeMinor: 31_000,
        stampTaxMinor: 23_529,
      });
      expect(
        summary.totals.grossMinor -
          summary.totals.socialSecurityEmployeeMinor -
          summary.totals.unemploymentEmployeeMinor -
          summary.totals.incomeTaxMinor -
          summary.totals.stampTaxMinor,
      ).toBe(summary.totals.netMinor);
      const csv = statutoryCsv(summary);
      expect(csv).toContain("'=HYPERLINK(1) Evil");
      expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
    }
    const record = await latestRecord(
      owner,
      "payroll_run.statutory_exported",
      run.runId!,
    );
    expect(record?.context).toMatchObject({
      employeeCount: 1,
      grossMinor: 3_100_000,
    });
    expect(JSON.stringify(record?.context)).not.toContain("HYPERLINK");
  });
});

describe("the time clock", () => {
  it("HP-S1-79: an employee with no HR permission clocks in and out, and nobody approves their own hours", async () => {
    const f = await seed("clock");
    await employee(f, { userId: f.worker, firstName: "Mert" });

    const first = await hr.clockIn(f.worker, f.organization);
    await expect(hr.clockIn(f.worker, f.organization)).rejects.toBeInstanceOf(
      HrRefusedError,
    );
    const mine = await hr.myTimeClock(f.worker, f.organization);
    expect(mine.open?.id).toBe(first);
    expect(mine.open?.approvedAt).toBeNull();

    await hr.clockOut(f.worker, 0, null);
    await expect(hr.clockOut(f.worker, 0, null)).rejects.toBeInstanceOf(
      HrRefusedError,
    );

    await expect(
      hr.approveTimeEntry(f.worker, f.organization, first),
    ).rejects.toMatchObject({ reason: "time_entry_own_hours" });

    const entries = await hr.timeEntries(f.manager, f.organization, f.north, {
      from: new Date(Date.now() - 86_400_000),
      to: new Date(Date.now() + 86_400_000),
    });
    expect(entries.map((e) => e.id)).toEqual([first]);
    expect(entries[0]?.isOwn).toBe(false);

    await hr.approveTimeEntry(f.manager, f.organization, first);
    const approvedEntry = (
      await hr.myTimeClock(f.worker, f.organization)
    ).recent.find((e) => e.id === first);
    expect(approvedEntry?.approvedAt).not.toBeNull();
    const record = await latestRecord(owner, "time_entry.approved", first);
    expect(record?.subjectId).toBe(first);
  });

  it("HP-S1-81: a login with no employee record cannot clock in", async () => {
    const f = await seed("noemployee");
    await expect(hr.clockIn(f.worker, f.organization)).rejects.toMatchObject({
      reason: "clock_no_employee",
    });
  });
});
