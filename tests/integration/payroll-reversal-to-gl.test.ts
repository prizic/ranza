/**
 * A reversed payroll run is taken back out of the ledger (ADR 0079, ADR 0078,
 * HP-S1-85).
 *
 * The path a real reversal takes: the Owner reverses an approved run as
 * `ranza_app`, the HR trigger writes `payroll.reversed`, the dispatcher running
 * as `ranza_worker` hands it to `finance.postPayrollReversalToLedger`, and the
 * original entry has its exact mirror, named by the reversal run.
 *
 * Each claim was checked by breaking it: removing the subscription leaves the
 * reversed wages in the books, and a delivery of the same event twice posts one
 * mirror.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import { createOutboxDispatcher } from "../../packages/platform/outbox/src";
import { subscriptions } from "../../apps/worker/src/outbox/subscriptions";

const ORG = randomUUID();
const PROPERTY = randomUUID();
const OWNER = randomUUID();
const EMPLOYEE = randomUUID();
const RUN = randomUUID();
const EMPTY_RUN = randomUUID();
const HAND_RUN = randomUUID();

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const workerDb = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const admin = createPrismaClient(process.env.DIRECT_URL!);
const dispatcher = createOutboxDispatcher({ db: workerDb });

const DATABASE_BUDGET_MS = 60_000;

type Line = { code: string; direction: string; amount: number };

async function drain(): Promise<void> {
  for (let pass = 0; pass < 50; pass += 1) {
    const report = await dispatcher.dispatch(subscriptions);
    if (report.claimed === 0) return;
  }
  throw new Error("the outbox still had work after 50 passes");
}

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

function reverse(runId: string): Promise<string> {
  return withOrganizationContext(prisma, { userId: OWNER }, async (tx) => {
    const [row] = await tx.$queryRawUnsafe<{ id: string }[]>(
      `select app.reverse_payroll_run($1::uuid, 'wrong month') as id`,
      runId,
    );
    return row!.id;
  });
}

async function entriesFor(sourceId: string) {
  return admin.$queryRawUnsafe<
    { id: string; reverses_entry_id: string | null; entry_date: string }[]
  >(
    `select id, reverses_entry_id, entry_date::text
       from finance.journal_entries
      where organization_id = $1::uuid and source_type = 'payroll_run' and source_id = $2::uuid`,
    ORG,
    sourceId,
  );
}

async function linesOf(entryId: string): Promise<Line[]> {
  const rows = await admin.$queryRawUnsafe<
    { code: string; direction: string; amount: bigint }[]
  >(
    `select account.code, line.direction, line.amount_minor as amount
       from finance.journal_lines as line
       join finance.accounts as account on account.id = line.account_id
      where line.journal_entry_id = $1::uuid
      order by line.line_number`,
    entryId,
  );
  return rows.map((r) => ({
    code: r.code,
    direction: r.direction,
    amount: Number(r.amount),
  }));
}

async function seed(): Promise<void> {
  await admin.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1, $2)`,
    OWNER,
    `payroll-reversal-owner-${Date.now()}@ranza.test`,
  );
  await admin.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Payroll Reversal Organization', 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency)
     values ($1, $2, 'Payroll Reversal Hotel', 'Europe/Istanbul', 'TRY')`,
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
     values ($1, $2, $3, 'Ada', 'Reversal', 'Kitchen', 'Cook', 1000000, 'TRY')`,
    EMPLOYEE,
    ORG,
    PROPERTY,
  );
  await admin.$executeRawUnsafe(
    `insert into public.hr_payroll_runs
       (id, organization_id, period, currency, total_gross_minor, total_net_minor)
     values ($1, $2, to_char(now() - interval '70 days', 'YYYY-MM'), 'TRY', 1000000, 742410),
            ($3, $2, to_char(now() - interval '100 days', 'YYYY-MM'), 'TRY', 0, 0),
            ($4, $2, to_char(now() - interval '130 days', 'YYYY-MM'), 'TRY', 500000, 400000)`,
    RUN,
    ORG,
    EMPTY_RUN,
    HAND_RUN,
  );
  await admin.$executeRawUnsafe(
    `insert into public.hr_payslips
       (organization_id, payroll_run_id, employee_id, gross_pay_minor,
        social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor, net_pay_minor)
     values ($1, $2, $3, 1000000, 150000, 100000, 7590, 742410),
            ($1, $4, $3, 0, 0, 0, 0, 0),
            ($1, $5, $3, 500000, 100000, 0, 0, 400000)`,
    ORG,
    RUN,
    EMPLOYEE,
    EMPTY_RUN,
    HAND_RUN,
  );
}

beforeAll(seed, DATABASE_BUDGET_MS);

afterAll(async () => {
  await prisma.$disconnect();
  await workerDb.$disconnect();
  await admin.$disconnect();
});

describe("a reversed payroll run leaves the ledger", () => {
  let reversalId: string;
  let originalEntry: string;

  it(
    "posts the exact mirror of the run's entry, named by the reversal, once across redelivery",
    async () => {
      await approve(RUN);
      await drain();
      const [original] = await entriesFor(RUN);
      expect(original).toBeDefined();
      originalEntry = original!.id;

      reversalId = await reverse(RUN);
      await drain();

      const [mirror] = await entriesFor(reversalId);
      expect(mirror).toBeDefined();
      expect(mirror!.reverses_entry_id).toBe(originalEntry);
      expect(mirror!.entry_date).toBe(original!.entry_date);

      const swapped = (lines: Line[]) =>
        lines.map((l) => ({
          ...l,
          direction: l.direction === "debit" ? "credit" : "debit",
        }));
      expect(await linesOf(mirror!.id)).toEqual(
        swapped(await linesOf(originalEntry)),
      );

      await admin.$executeRawUnsafe(
        `insert into outbox.events (organization_id, event_type, payload)
         values ($1::uuid, 'payroll.reversed', jsonb_build_object('payrollRunId', $2::text))`,
        ORG,
        reversalId,
      );
      await drain();
      expect(await entriesFor(reversalId)).toHaveLength(1);
    },
    DATABASE_BUDGET_MS,
  );

  it(
    "leaves the account balances where they were before the run",
    async () => {
      const rows = await admin.$queryRawUnsafe<{ code: string; net: bigint }[]>(
        `select account.code,
                sum(case line.direction when 'debit' then line.amount_minor else -line.amount_minor end) as net
           from finance.journal_lines as line
           join finance.accounts as account on account.id = line.account_id
           join finance.journal_entries as entry on entry.id = line.journal_entry_id
          where entry.organization_id = $1::uuid and entry.source_type = 'payroll_run'
            and entry.source_id in ($2::uuid, $3::uuid)
          group by account.code`,
        ORG,
        RUN,
        reversalId,
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(Number(row.net)).toBe(0);
    },
    DATABASE_BUDGET_MS,
  );

  it(
    "a run that paid nothing has nothing to take back, and does not stall the queue",
    async () => {
      await approve(EMPTY_RUN);
      await drain();
      const empty = await reverse(EMPTY_RUN);
      await drain();
      expect(await entriesFor(empty)).toHaveLength(0);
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
    "an entry somebody already reversed by hand is not reversed twice",
    async () => {
      await approve(HAND_RUN);
      await drain();
      const [original] = await entriesFor(HAND_RUN);
      await withOrganizationContext(prisma, { userId: OWNER }, (tx) =>
        tx.$queryRawUnsafe(
          `select app.reverse_journal_entry($1::uuid, current_date, 'booked in the wrong month')`,
          original!.id,
        ),
      );
      const reversal = await reverse(HAND_RUN);
      await drain();

      const mirrors = await admin.$queryRawUnsafe<{ count: number }[]>(
        `select count(*)::int as count from finance.journal_entries
          where organization_id = $1::uuid and reverses_entry_id = $2::uuid`,
        ORG,
        original!.id,
      );
      expect(mirrors[0]!.count).toBe(1);
      expect(await entriesFor(reversal)).toHaveLength(0);
      const [{ unfinished }] = await admin.$queryRawUnsafe<
        { unfinished: number }[]
      >(
        `select count(*)::int as unfinished from outbox.events
          where organization_id = $1::uuid and published_at is null`,
        ORG,
      );
      expect(unfinished).toBe(0);
    },
    DATABASE_BUDGET_MS,
  );
});
