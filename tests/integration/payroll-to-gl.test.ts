/**
 * An approved payroll run reaches the ledger without anybody re-entering it
 * (ADR 0078, blueprint 5.10).
 *
 * The pgTAP suite calls `app.post_payroll_run_to_ledger` directly. This proves
 * the path a real approval takes: a person approves the run as `ranza_app`,
 * the HR trigger writes `payroll.approved` to the outbox, the dispatcher
 * running as `ranza_worker` hands it to `finance.postPayrollRunToLedger`, and a
 * member who holds `finance.view_ledger` reads the entry back. The worker holds
 * nothing on the ledger tables; the definer is the only door.
 *
 * Each claim was checked by breaking it: removing the handler from the
 * subscriptions leaves the run unposted, and a delivery of the same event twice
 * posts once.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  getJournalEntryBySourceWithin,
  type FinanceClient,
} from "../../packages/platform/finance/src";
import { createOutboxDispatcher } from "../../packages/platform/outbox/src";
import { subscriptions } from "../../apps/worker/src/outbox/subscriptions";

const ORG = randomUUID();
const PROPERTY = randomUUID();
const OWNER = randomUUID();
const EMPLOYEE = randomUUID();
const RUN = randomUUID();
const EMPTY_RUN = randomUUID();

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const workerDb = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const admin = createPrismaClient(process.env.DIRECT_URL!);
const dispatcher = createOutboxDispatcher({ db: workerDb });

const DATABASE_BUDGET_MS = 60_000;

async function drain(): Promise<void> {
  for (let pass = 0; pass < 50; pass += 1) {
    const report = await dispatcher.dispatch(subscriptions);
    if (report.claimed === 0) return;
  }
  throw new Error("the outbox still had work after 50 passes");
}

function entryFor(runId: string) {
  return withOrganizationContext(prisma, { userId: OWNER }, (tx) =>
    getJournalEntryBySourceWithin(
      tx as unknown as FinanceClient,
      ORG,
      "payroll_run",
      runId,
    ),
  );
}

/** Approves a draft run as its owner, and fails if the policy let nothing through. */
async function approve(runId: string): Promise<void> {
  const changed = await withOrganizationContext(
    prisma,
    { userId: OWNER },
    (tx) =>
      tx.$executeRawUnsafe(
        `update public.hr_payroll_runs
          set status = 'approved', approved_at = now(), approved_by = $2::uuid
        where id = $1::uuid`,
        runId,
        OWNER,
      ),
  );
  expect(changed).toBe(1);
}

async function seed(): Promise<void> {
  await admin.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1, $2)`,
    OWNER,
    `payroll-owner-${Date.now()}@ranza.test`,
  );
  await admin.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Payroll Integration Organization', 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency)
     values ($1, $2, 'Payroll Grand Hotel', 'Europe/Istanbul', 'TRY')`,
    PROPERTY,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1, 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status) values
       ($1, 'billing_folios', 'active'), ($1, 'human_resources', 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled) values
       ($1, $2, 'finance', true), ($1, $2, 'staff_administration', true)`,
    PROPERTY,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1, $2, 'owner', 'organization_wide')`,
    ORG,
    OWNER,
  );
  await admin.$executeRawUnsafe(
    `select finance.ensure_default_accounts($1::uuid)`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.hr_employees
       (id, organization_id, property_id, first_name, last_name, department, position,
        gross_pay_minor, currency)
     values ($1, $2, $3, 'Ada', 'Payroll', 'Kitchen', 'Cook', 1000000, 'TRY')`,
    EMPLOYEE,
    ORG,
    PROPERTY,
  );
  await admin.$executeRawUnsafe(
    `insert into public.hr_payroll_runs
       (id, organization_id, period, currency, total_gross_minor, total_net_minor)
     values ($1, $2, to_char(now() - interval '70 days', 'YYYY-MM'), 'TRY', 1000000, 742410),
            ($3, $2, to_char(now() - interval '100 days', 'YYYY-MM'), 'TRY', 0, 0)`,
    RUN,
    ORG,
    EMPTY_RUN,
  );
  await admin.$executeRawUnsafe(
    `insert into public.hr_payslips
       (organization_id, payroll_run_id, employee_id, gross_pay_minor,
        social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor, net_pay_minor)
     values ($1, $2, $3, 1000000, 150000, 100000, 7590, 742410),
            ($1, $4, $3, 0, 0, 0, 0, 0)`,
    ORG,
    RUN,
    EMPLOYEE,
    EMPTY_RUN,
  );
}

beforeAll(seed, DATABASE_BUDGET_MS);

afterAll(async () => {
  await prisma.$disconnect();
  await workerDb.$disconnect();
  await admin.$disconnect();
});

describe("approved payroll reaches the ledger", () => {
  it("nothing is posted until the run is approved", async () => {
    await drain();
    expect(await entryFor(RUN)).toBeNull();
  });

  it(
    "approving posts expense against net pay owed and withholdings owed, once, across redelivery",
    async () => {
      await approve(RUN);
      await drain();

      const entry = await entryFor(RUN);
      expect(entry).not.toBeNull();
      expect(entry?.sourceType).toBe("payroll_run");
      expect(entry?.currency).toBe("TRY");

      const byAccount = Object.fromEntries(
        (entry?.lines ?? []).map((line) => [
          `${line.accountCode}:${line.direction}`,
          line.amountMinor,
        ]),
      );
      expect(byAccount).toEqual({
        "5100:debit": 1_000_000,
        "2100:credit": 742_410,
        "2110:credit": 257_590,
      });

      // The same approval delivered a second time posts nothing new.
      await admin.$executeRawUnsafe(
        `insert into outbox.events (organization_id, event_type, payload)
         values ($1::uuid, 'payroll.approved', jsonb_build_object('payrollRunId', $2::text))`,
        ORG,
        RUN,
      );
      await drain();
      expect((await entryFor(RUN))?.id).toBe(entry?.id);
      const [{ count }] = await admin.$queryRawUnsafe<{ count: number }[]>(
        `select count(*)::int as count from finance.journal_entries
          where organization_id = $1::uuid and source_type = 'payroll_run' and source_id = $2::uuid`,
        ORG,
        RUN,
      );
      expect(count).toBe(1);
    },
    DATABASE_BUDGET_MS,
  );

  it(
    "a run that pays nothing posts nothing and does not stall the queue",
    async () => {
      await approve(EMPTY_RUN);
      await drain();
      expect(await entryFor(EMPTY_RUN)).toBeNull();
      const [{ pending }] = await admin.$queryRawUnsafe<{ pending: number }[]>(
        `select count(*)::int as pending from outbox.events
          where organization_id = $1::uuid and published_at is null and dead_at is null`,
        ORG,
      );
      expect(pending).toBe(0);
    },
    DATABASE_BUDGET_MS,
  );

  it(
    "an event naming no run is dead-lettered after retries rather than posted or dropped silently",
    async () => {
      const [{ id }] = await admin.$queryRawUnsafe<{ id: string }[]>(
        `insert into outbox.events (organization_id, event_type, payload)
         values ($1::uuid, 'payroll.approved', '{"payrollRunId":"not-a-uuid"}'::jsonb)
         returning id`,
        ORG,
      );
      // Each failed delivery backs the event off; pull it forward to retry.
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await admin.$executeRawUnsafe(
          `update outbox.events set available_at = now() where id = $1::uuid and dead_at is null`,
          id,
        );
        await dispatcher.dispatch(subscriptions);
      }
      const [row] = await admin.$queryRawUnsafe<
        { dead: boolean; published: boolean; attempts: number }[]
      >(
        `select dead_at is not null as dead, published_at is not null as published, attempts
           from outbox.events where id = $1::uuid`,
        id,
      );
      expect(row?.published).toBe(false);
      expect(row?.dead).toBe(true);
    },
    DATABASE_BUDGET_MS,
  );
});
