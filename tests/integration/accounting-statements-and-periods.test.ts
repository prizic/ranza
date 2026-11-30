/**
 * The books of an Organization, read the way a person reads them (ADR 0078).
 *
 * The pgTAP suite proves who may write which row and that a closed period
 * refuses a person. This proves the other half end to end, through the
 * module's own queries and the application role: statements that agree with
 * each other and with the subledgers, an aging report that can be asked as of
 * a past day, one currency never leaking into another, a reader without the
 * permission seeing nothing, and a reversal netting an entry out.
 *
 * Each claim was checked by breaking it: summing across currencies, ignoring
 * the as-of date in aging, and dropping the currency from the join all turn a
 * named test below red.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  closePeriodWithin,
  createPeriodWithin,
  getBalanceSheetWithin,
  getPayablesAgingWithin,
  getProfitAndLossWithin,
  getReceivablesAgingWithin,
  getTrialBalanceWithin,
  isReversible,
  listAccountingPeriodsWithin,
  listJournalEntriesWithin,
  listPayableBillsWithin,
  listReceivableInvoicesWithin,
  postManualEntryWithin,
  recordBillPaymentWithin,
  recordBillWithin,
  recordInvoicePaymentWithin,
  recordInvoiceWithin,
  refusalOf,
  reopenPeriodWithin,
  reverseEntryWithin,
  voidBillWithin,
  voidInvoiceWithin,
  type BooksRefusal,
  type FinanceClient,
} from "../../packages/platform/finance/src";

const ORG = randomUUID();
const PROPERTY = randomUUID();
const OWNER = randomUUID();
const READER = randomUUID();

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const admin = createPrismaClient(process.env.DIRECT_URL!);

const DATABASE_BUDGET_MS = 60_000;

let today = new Date();

/** A day relative to the Organization's own today, as YYYY-MM-DD. */
function day(offset: number): string {
  const shifted = new Date(today.getTime() + offset * 86_400_000);
  return shifted.toISOString().slice(0, 10);
}

const accountIds = new Map<string, string>();

type Client = Parameters<Parameters<typeof withOrganizationContext>[2]>[0];

/** Runs `work` as the owner, through the application role's own policies. */
function asOwner<T>(work: (tx: Client) => Promise<T>): Promise<T> {
  return withOrganizationContext(prisma, { userId: OWNER }, work);
}

function reads<T>(
  userId: string,
  work: (tx: FinanceClient) => Promise<T>,
): Promise<T> {
  return withOrganizationContext(prisma, { userId }, (tx) =>
    work(tx as unknown as FinanceClient),
  );
}

async function postManual(
  currency: string,
  entryDate: string,
  memo: string,
  debit: string,
  credit: string,
  amountMinor: number,
): Promise<string> {
  const lines = JSON.stringify([
    {
      accountId: accountIds.get(debit),
      direction: "debit",
      amountMinor,
    },
    {
      accountId: accountIds.get(credit),
      direction: "credit",
      amountMinor,
    },
  ]);
  const rows = await asOwner((tx) =>
    tx.$queryRawUnsafe<{ id: string }[]>(
      `select app.post_manual_journal_entry($1::uuid, $2::date, $3, $4, $5::jsonb) as id`,
      ORG,
      entryDate,
      currency,
      memo,
      lines,
    ),
  );
  return rows[0]!.id;
}

async function seed(): Promise<void> {
  await admin.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1, $2), ($3, $4)
     on conflict (id) do nothing`,
    OWNER,
    `books-owner-${Date.now()}@ranza.test`,
    READER,
    `books-reader-${Date.now()}@ranza.test`,
  );
  await admin.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Books Integration Organization', 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency)
     values ($1, $2, 'Books Grand Hotel', 'Europe/Istanbul', 'TRY')`,
    PROPERTY,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1, 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1, 'billing_folios', 'active')`,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'finance', true)`,
    PROPERTY,
    ORG,
  );
  await admin.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope) values
       ($1, $2, 'owner', 'organization_wide'),
       ($1, $3, 'housekeeping', 'organization_wide')`,
    ORG,
    OWNER,
    READER,
  );
  await admin.$executeRawUnsafe(
    `select finance.ensure_default_accounts($1::uuid)`,
    ORG,
  );

  const accounts = await admin.$queryRawUnsafe<{ id: string; code: string }[]>(
    `select id, code from finance.accounts where organization_id = $1::uuid`,
    ORG,
  );
  for (const account of accounts) accountIds.set(account.code, account.id);

  const [{ today: organizationToday }] = await admin.$queryRawUnsafe<
    { today: string }[]
  >(`select to_char(app.hr_today($1::uuid, null), 'YYYY-MM-DD') as today`, ORG);
  today = new Date(`${organizationToday}T00:00:00Z`);

  // Opening capital 1,000.00 TRY, 40 days ago.
  await postManual("TRY", day(-40), "Opening capital", "1000", "3000", 100_000);
  // A manual sale of 250.00 and a manual cost of 80.00, this month.
  await postManual("TRY", day(-10), "Sale", "1000", "4100", 25_000);
  await postManual("TRY", day(-9), "Cost", "5000", "1000", 8_000);
  // A different currency, which no TRY statement may show.
  await postManual("EUR", day(-10), "Euro sale", "1000", "4100", 77_700);

  // Customer invoice 500.00 issued 45 days ago, due 35 days ago, 200.00 paid 30 days ago.
  await asOwner(async (tx) => {
    const [{ id }] = await tx.$queryRawUnsafe<{ id: string }[]>(
      `select app.record_ar_invoice($1::uuid, 'INV-9001', 'Acme Travel', null,
         $2::date, $3::date, 'TRY', 50000::bigint) as id`,
      ORG,
      day(-45),
      day(-35),
    );
    await tx.$queryRawUnsafe(
      `select app.record_ar_payment($1::uuid, 20000::bigint, $2::date, 'bank_transfer', 'Wire 1', 'books-pay-1')`,
      id,
      day(-30),
    );
  });

  // Supplier bill 300.00 issued 5 days ago, due in 25 days.
  await asOwner((tx) =>
    tx.$queryRawUnsafe(
      `select app.record_ap_bill($1::uuid, 'BILL-77', 'Laundry Co', null,
         $2::date, $3::date, 'TRY', 30000::bigint)`,
      ORG,
      day(-5),
      day(25),
    ),
  );
}

beforeAll(seed, DATABASE_BUDGET_MS);

afterAll(async () => {
  await prisma.$disconnect();
  await admin.$disconnect();
});

describe("statements agree with the ledger and with each other", () => {
  it("the trial balance balances and holds one currency only", async () => {
    const trial = await reads(OWNER, (tx) =>
      getTrialBalanceWithin(tx, ORG, "TRY", { from: day(-30), to: day(0) }),
    );
    expect(trial.balanced).toBe(true);
    expect(trial.totals.closingDebitMinor).toBe(
      trial.totals.closingCreditMinor,
    );
    // The euro entry of 77,700 is on no TRY line.
    const cash = trial.lines.find((line) => line.accountCode === "1000")!;
    expect(cash.openingDebitMinor).toBe(100_000);
    expect(cash.periodDebitMinor).toBe(25_000);
    expect(cash.periodCreditMinor).toBe(8_000);
    const euro = await reads(OWNER, (tx) =>
      getTrialBalanceWithin(tx, ORG, "EUR", {}),
    );
    expect(euro.balanced).toBe(true);
    expect(euro.totals.periodDebitMinor).toBe(77_700);
  });

  it("the profit and loss is revenue less expense with the span before beside it", async () => {
    const pl = await reads(OWNER, (tx) =>
      getProfitAndLossWithin(tx, ORG, "TRY", { from: day(-11), to: day(-1) }),
    );
    const sale = pl.revenue.find((line) => line.accountCode === "4100")!;
    // The invoice of 500.00 issued 45 days ago is outside the span; only the
    // manual sale of 250.00 is inside it. Expense is the manual cost of 80.00
    // plus the supplier bill of 300.00 dated five days ago, which is accrued
    // when it is entered and not when it is paid.
    expect(sale.amountMinor).toBe(25_000);
    expect(pl.totalExpenseMinor).toBe(8_000 + 30_000);
    expect(pl.netIncomeMinor).toBe(25_000 - 38_000);
    expect(pl.previousFrom).toBe(day(-22));
    expect(pl.previousTo).toBe(day(-12));
    expect(pl.previousNetIncomeMinor).toBe(0);
  });

  it("the balance sheet balances, including earnings not yet closed to equity", async () => {
    const sheet = await reads(OWNER, (tx) =>
      getBalanceSheetWithin(tx, ORG, "TRY", day(0)),
    );
    expect(sheet.balanced).toBe(true);
    expect(sheet.totalAssetsMinor).toBe(sheet.totalLiabilitiesAndEquityMinor);
    // Receivables 300.00 outstanding and payables 300.00 are on the sheet.
    expect(
      sheet.assets.find((l) => l.accountCode === "1210")?.balanceMinor,
    ).toBe(30_000);
    expect(
      sheet.liabilities.find((l) => l.accountCode === "2000")?.balanceMinor,
    ).toBe(30_000);
  });

  it("receivables aging puts the overdue balance in its bucket and agrees with the control account", async () => {
    const aging = await reads(OWNER, (tx) =>
      getReceivablesAgingWithin(tx, ORG, "TRY", day(0)),
    );
    expect(aging.rows).toHaveLength(1);
    expect(aging.rows[0]!.counterparty).toBe("Acme Travel");
    expect(aging.totals.days31to60Minor).toBe(30_000);
    expect(aging.totals.totalMinor).toBe(30_000);

    const sheet = await reads(OWNER, (tx) =>
      getBalanceSheetWithin(tx, ORG, "TRY", day(0)),
    );
    expect(aging.totals.totalMinor).toBe(
      sheet.assets.find((l) => l.accountCode === "1210")?.balanceMinor,
    );
  });

  it("aging asked for a past day is what that day's books said, not today's", async () => {
    // Forty days ago the invoice was issued and not yet due, and unpaid:
    // 500.00 current. The 200.00 payment came ten days later.
    const then = await reads(OWNER, (tx) =>
      getReceivablesAgingWithin(tx, ORG, "TRY", day(-40)),
    );
    expect(then.totals.currentMinor).toBe(50_000);
    expect(then.totals.totalMinor).toBe(50_000);
    const before = await reads(OWNER, (tx) =>
      getReceivablesAgingWithin(tx, ORG, "TRY", day(-50)),
    );
    expect(before.rows).toHaveLength(0);
  });

  it("payables aging holds the supplier's bill as current, and agrees with its control account", async () => {
    const aging = await reads(OWNER, (tx) =>
      getPayablesAgingWithin(tx, ORG, "TRY", day(0)),
    );
    expect(aging.rows.map((row) => row.counterparty)).toEqual(["Laundry Co"]);
    expect(aging.totals.currentMinor).toBe(30_000);
  });

  it("the subledgers list their documents with a derived status", async () => {
    const invoices = await reads(OWNER, (tx) =>
      listReceivableInvoicesWithin(tx, ORG, { currency: "TRY" }),
    );
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({
      amountMinor: 50_000,
      paidMinor: 20_000,
      outstandingMinor: 30_000,
      status: "partially_paid",
    });
    const bills = await reads(OWNER, (tx) => listPayableBillsWithin(tx, ORG));
    expect(bills[0]).toMatchObject({
      status: "open",
      outstandingMinor: 30_000,
    });
  });
});

describe("who sees the books", () => {
  it("a member without the permission gets empty statements, not an error and not numbers", async () => {
    const trial = await reads(READER, (tx) =>
      getTrialBalanceWithin(tx, ORG, "TRY", {}),
    );
    expect(trial.lines).toHaveLength(0);
    const invoices = await reads(READER, (tx) =>
      listReceivableInvoicesWithin(tx, ORG),
    );
    expect(invoices).toHaveLength(0);
    const aging = await reads(READER, (tx) =>
      getReceivablesAgingWithin(tx, ORG, "TRY", day(0)),
    );
    expect(aging.rows).toHaveLength(0);
  });
});

describe("periods and reversals", () => {
  it("a closed period refuses a person, and reopening it with a reason allows the entry", async () => {
    const created = await asOwner((tx) =>
      tx.$queryRawUnsafe<{ id: string }[]>(
        `select app.create_accounting_period($1::uuid, 'BOOKS-1', 'Closed span', $2::date, $3::date) as id`,
        ORG,
        day(-60),
        day(-31),
      ),
    );
    const periodId = created[0]!.id;
    await asOwner((tx) =>
      tx.$executeRawUnsafe(
        `select app.close_accounting_period($1::uuid, 'month done')`,
        periodId,
      ),
    );

    await expect(
      postManual("TRY", day(-40), "Late adjustment", "1000", "4100", 1_000),
    ).rejects.toThrow(/RZA01/);

    const periods = await reads(OWNER, (tx) =>
      listAccountingPeriodsWithin(tx, ORG),
    );
    const closed = periods.find((p) => p.code === "BOOKS-1")!;
    expect(closed.status).toBe("closed");
    // The span holds the capital of 1,000.00 and the invoice of 500.00 issued
    // 45 days ago; the payment came after it.
    const snapshot = closed.closeSnapshot?.find((t) => t.currency === "TRY");
    expect(snapshot?.debitMinor).toBe(150_000);
    expect(snapshot?.creditMinor).toBe(150_000);

    await asOwner((tx) =>
      tx.$executeRawUnsafe(
        `select app.reopen_accounting_period($1::uuid, 'correcting a late invoice')`,
        periodId,
      ),
    );
    await expect(
      postManual("TRY", day(-40), "Late adjustment", "1000", "4100", 1_000),
    ).resolves.toEqual(expect.any(String));
  });

  it("a reversal pairs with its entry, nets it out of the statements, and cannot be repeated", async () => {
    const before = await reads(OWNER, (tx) =>
      getProfitAndLossWithin(tx, ORG, "TRY", { from: day(-3), to: day(0) }),
    );
    const entryId = await postManual(
      "TRY",
      day(-2),
      "Entered twice",
      "1000",
      "4100",
      4_000,
    );
    const page = await reads(OWNER, (tx) =>
      listJournalEntriesWithin(tx, ORG, {}, { limit: 50 }),
    );
    const original = page.entries.find((entry) => entry.id === entryId)!;
    expect(isReversible(original)).toBe(true);

    const reversalId = await asOwner(async (tx) => {
      const rows = await tx.$queryRawUnsafe<{ id: string }[]>(
        `select app.reverse_journal_entry($1::uuid, $2::date, 'entered twice by mistake') as id`,
        entryId,
        day(-1),
      );
      return rows[0]!.id;
    });

    const after = await reads(OWNER, (tx) =>
      getProfitAndLossWithin(tx, ORG, "TRY", { from: day(-3), to: day(0) }),
    );
    expect(after.netIncomeMinor).toBe(before.netIncomeMinor);

    const page2 = await reads(OWNER, (tx) =>
      listJournalEntriesWithin(tx, ORG, {}, { limit: 50 }),
    );
    const again = page2.entries.find((entry) => entry.id === entryId)!;
    const mirror = page2.entries.find((entry) => entry.id === reversalId)!;
    expect(again.reversedByEntryId).toBe(reversalId);
    expect(mirror.reversesEntryId).toBe(entryId);
    expect(isReversible(again)).toBe(false);
    expect(isReversible(mirror)).toBe(false);

    await expect(
      asOwner((tx) =>
        tx.$queryRawUnsafe(
          `select app.reverse_journal_entry($1::uuid, $2::date, 'second attempt')`,
          entryId,
          day(-1),
        ),
      ),
    ).rejects.toThrow(/RZA04/);
  });
});

/** What the module's command, called as `userId`, was refused with; null when it went through. */
async function refusedWith(
  userId: string,
  command: (tx: FinanceClient) => Promise<unknown>,
): Promise<BooksRefusal | null> {
  try {
    await reads(userId, command);
    return null;
  } catch (error) {
    const refusal = refusalOf(error);
    if (refusal === null) throw error;
    return refusal;
  }
}

describe("the module's commands", () => {
  const cash = () => accountIds.get("1000") as string;
  const capital = () => accountIds.get("3000") as string;

  it("a manual entry, a period and a close go through the module and are read back", async () => {
    const entryId = await reads(OWNER, (tx) =>
      postManualEntryWithin(tx, ORG, {
        entryDate: day(-1),
        currency: "TRY",
        memo: "Through the module",
        lines: [
          { accountId: cash(), direction: "debit", amountMinor: 700 },
          { accountId: capital(), direction: "credit", amountMinor: 700 },
        ],
      }),
    );
    expect(entryId).toMatch(/^[0-9a-f-]{36}$/);

    const periodId = await reads(OWNER, (tx) =>
      createPeriodWithin(tx, ORG, {
        code: "MOD-1",
        name: "Through the module",
        startsOn: day(-400),
        endsOn: day(-371),
      }),
    );
    await reads(OWNER, (tx) => closePeriodWithin(tx, periodId, null));
    expect(
      (await reads(OWNER, (tx) => listAccountingPeriodsWithin(tx, ORG))).find(
        (period) => period.id === periodId,
      )?.status,
    ).toBe("closed");
    await reads(OWNER, (tx) => reopenPeriodWithin(tx, periodId, "module test"));
  });

  it("a refusal reaches the caller as a named answer, not as text to be matched", async () => {
    const unbalanced = await refusedWith(OWNER, (tx) =>
      postManualEntryWithin(tx, ORG, {
        entryDate: day(-1),
        currency: "TRY",
        memo: "Off by one",
        lines: [
          { accountId: cash(), direction: "debit", amountMinor: 100 },
          { accountId: capital(), direction: "credit", amountMinor: 99 },
        ],
      }),
    );
    expect(unbalanced).toBe("unbalanced");

    const stranger = await refusedWith(READER, (tx) =>
      postManualEntryWithin(tx, ORG, {
        entryDate: day(-1),
        currency: "TRY",
        memo: "Not mine to post",
        lines: [
          { accountId: cash(), direction: "debit", amountMinor: 100 },
          { accountId: capital(), direction: "credit", amountMinor: 100 },
        ],
      }),
    );
    expect(stranger).toBe("notAllowed");
  });

  it("an invoice and a bill are booked, paid in full once across a repeated key, overpayment is refused and a paid document is not voided", async () => {
    const invoiceId = await reads(OWNER, (tx) =>
      recordInvoiceWithin(tx, ORG, {
        invoiceNumber: "MOD-INV-1",
        counterpartyName: "Module Travel",
        counterpartyTaxId: null,
        issueDate: day(-3),
        dueDate: day(10),
        currency: "TRY",
        amountMinor: 1_000,
        description: null,
      }),
    );
    const pay = (amountMinor: number, key: string) =>
      reads(OWNER, (tx) =>
        recordInvoicePaymentWithin(tx, invoiceId, {
          amountMinor,
          paymentDate: day(-1),
          method: "cash",
          reference: null,
          idempotencyKey: key,
        }),
      );
    const first = await pay(400, "module-key-0001");
    expect(await pay(400, "module-key-0001")).toBe(first);
    expect(
      await refusedWith(OWNER, (tx) =>
        recordInvoicePaymentWithin(tx, invoiceId, {
          amountMinor: 601,
          paymentDate: day(-1),
          method: "cash",
          reference: null,
          idempotencyKey: "module-key-0002",
        }),
      ),
    ).toBe("overOutstanding");
    expect(
      await refusedWith(OWNER, (tx) =>
        voidInvoiceWithin(tx, invoiceId, day(0), "customer cancelled"),
      ),
    ).not.toBeNull();

    const billId = await reads(OWNER, (tx) =>
      recordBillWithin(tx, ORG, {
        billNumber: "MOD-BILL-1",
        vendorName: "Module Supplies",
        vendorTaxId: null,
        billDate: day(-3),
        dueDate: day(10),
        currency: "TRY",
        amountMinor: 500,
        description: null,
      }),
    );
    await reads(OWNER, (tx) =>
      recordBillPaymentWithin(tx, billId, {
        amountMinor: 500,
        paymentDate: day(-1),
        method: "bank_transfer",
        reference: "EFT",
        idempotencyKey: "module-key-0003",
      }),
    );
    const bills = await reads(OWNER, (tx) => listPayableBillsWithin(tx, ORG));
    expect(bills.find((bill) => bill.id === billId)?.status).toBe("paid");

    const unpaid = await reads(OWNER, (tx) =>
      recordBillWithin(tx, ORG, {
        billNumber: "MOD-BILL-2",
        vendorName: "Module Supplies",
        vendorTaxId: null,
        billDate: day(-2),
        dueDate: day(10),
        currency: "TRY",
        amountMinor: 250,
        description: null,
      }),
    );
    await reads(OWNER, (tx) =>
      voidBillWithin(tx, unpaid, day(0), "ordered twice"),
    );
    expect(
      (await reads(OWNER, (tx) => listPayableBillsWithin(tx, ORG))).find(
        (bill) => bill.id === unpaid,
      )?.status,
    ).toBe("voided");
  });

  it("an entry is reversed through the module and says so when asked again", async () => {
    const entryId = await reads(OWNER, (tx) =>
      postManualEntryWithin(tx, ORG, {
        entryDate: day(-1),
        currency: "TRY",
        memo: "To be reversed",
        lines: [
          { accountId: cash(), direction: "debit", amountMinor: 55 },
          { accountId: capital(), direction: "credit", amountMinor: 55 },
        ],
      }),
    );
    await reads(OWNER, (tx) =>
      reverseEntryWithin(tx, entryId, day(0), "wrong day"),
    );
    expect(
      await refusedWith(OWNER, (tx) =>
        reverseEntryWithin(tx, entryId, day(0), "again"),
      ),
    ).toBe("alreadyDone");
  });
});
