import { describe, expect, it } from "vitest";
import {
  buildAgingReport,
  buildBalanceSheet,
  buildProfitAndLoss,
  buildTrialBalance,
  isReversible,
  refusalOf,
  previousSpan,
  sumMinor,
  toMinor,
  type AccountActivity,
} from "../../packages/platform/finance/src";

/**
 * The statements are arithmetic on exact integers. These tests state the
 * identities an accountant relies on (debits equal credits, assets equal
 * liabilities plus equity, a profit is revenue less expense) and check them
 * against hand-computed figures and against generated ledgers, so that a
 * statement that is wrong by one minor unit is a red test and not a
 * reconciliation a customer finds.
 */

const account = (
  code: string,
  type: AccountActivity["accountType"],
  activity: Partial<
    Pick<
      AccountActivity,
      "openingDebit" | "openingCredit" | "periodDebit" | "periodCredit"
    >
  >,
): AccountActivity => ({
  accountId: `id-${code}`,
  accountCode: code,
  accountName: `Account ${code}`,
  accountType: type,
  openingDebit: 0n,
  openingCredit: 0n,
  periodDebit: 0n,
  periodCredit: 0n,
  ...activity,
});

describe("money is exact", () => {
  it("returns a number only when it is exactly the integer", () => {
    expect(toMinor(9007199254740991n)).toBe(9007199254740991);
    expect(toMinor("12345")).toBe(12345);
    expect(toMinor(-7)).toBe(-7);
  });

  it("refuses a total it cannot show exactly, instead of rounding it", () => {
    expect(() => toMinor(9007199254740992n)).toThrow(RangeError);
    expect(() => toMinor(-9007199254740992n)).toThrow(RangeError);
  });

  it("refuses a fraction: a minor unit is whole", () => {
    expect(() => toMinor(10.5)).toThrow();
  });

  it("adds a long run of amounts without drift that floats would show", () => {
    const amounts = Array.from({ length: 100_000 }, () => 10n);
    expect(sumMinor(amounts)).toBe(1_000_000n);
    // 0.1 added a hundred thousand times is not a million tenths in floats.
    expect(
      Array.from({ length: 100_000 }, () => 0.1).reduce((a, b) => a + b, 0),
    ).not.toBe(10_000);
  });
});

describe("trial balance", () => {
  const ledger = [
    account("1000", "asset", { periodDebit: 150_000n, periodCredit: 40_000n }),
    account("1200", "asset", { openingDebit: 20_000n, periodDebit: 5_000n }),
    account("2000", "liability", { periodCredit: 50_000n }),
    account("3000", "equity", {
      openingCredit: 20_000n,
      periodCredit: 80_000n,
    }),
    account("4000", "revenue", { periodCredit: 25_000n }),
    account("5000", "expense", { periodDebit: 40_000n }),
    account("5100", "expense", {}),
  ];

  it("has equal debits and credits in every pair of columns", () => {
    const trial = buildTrialBalance(
      "TRY",
      { from: "2026-11-01", to: "2026-11-30" },
      ledger,
    );
    expect(trial.balanced).toBe(true);
    expect(trial.totals.openingDebitMinor).toBe(
      trial.totals.openingCreditMinor,
    );
    expect(trial.totals.periodDebitMinor).toBe(trial.totals.periodCreditMinor);
    expect(trial.totals.closingDebitMinor).toBe(
      trial.totals.closingCreditMinor,
    );
  });

  it("shows each account's balance on one side only and omits an account with no activity", () => {
    const trial = buildTrialBalance(
      "TRY",
      { from: "2026-11-01", to: "2026-11-30" },
      ledger,
    );
    expect(trial.lines.map((line) => line.accountCode)).toEqual([
      "1000",
      "1200",
      "2000",
      "3000",
      "4000",
      "5000",
    ]);
    const cash = trial.lines[0]!;
    expect(cash.closingDebitMinor).toBe(110_000);
    expect(cash.closingCreditMinor).toBe(0);
    const receivables = trial.lines[1]!;
    expect(receivables.openingDebitMinor).toBe(20_000);
    expect(receivables.closingDebitMinor).toBe(25_000);
    const equity = trial.lines[3]!;
    expect(equity.openingCreditMinor).toBe(20_000);
    expect(equity.closingCreditMinor).toBe(100_000);
  });

  it("reports an unbalanced ledger as unbalanced rather than hiding it", () => {
    const broken = [
      account("1000", "asset", { periodDebit: 100n }),
      account("4000", "revenue", { periodCredit: 99n }),
    ];
    expect(
      buildTrialBalance("TRY", { from: null, to: null }, broken).balanced,
    ).toBe(false);
  });

  it("balances for any generated set of balanced entries, to the minor unit", () => {
    let seed = 20260101;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    for (let run = 0; run < 200; run += 1) {
      const codes = [
        "1000",
        "1010",
        "1200",
        "2000",
        "3000",
        "4000",
        "4100",
        "5000",
      ];
      const types = [
        "asset",
        "asset",
        "asset",
        "liability",
        "equity",
        "revenue",
        "revenue",
        "expense",
      ] as const;
      const totals = codes.map(() => ({ d: 0n, c: 0n, od: 0n, oc: 0n }));
      for (let entry = 0; entry < 30; entry += 1) {
        const debit = next() % codes.length;
        const credit = next() % codes.length;
        const amount = BigInt((next() % 1_000_000) + 1);
        const opening = next() % 3 === 0;
        totals[debit]![opening ? "od" : "d"] += amount;
        totals[credit]![opening ? "oc" : "c"] += amount;
      }
      const activity = codes.map((code, index) =>
        account(code, types[index]!, {
          openingDebit: totals[index]!.od,
          openingCredit: totals[index]!.oc,
          periodDebit: totals[index]!.d,
          periodCredit: totals[index]!.c,
        }),
      );
      const trial = buildTrialBalance(
        "EUR",
        { from: "2026-01-01", to: "2026-12-31" },
        activity,
      );
      expect(trial.balanced).toBe(true);
      const sheet = buildBalanceSheet(
        "EUR",
        "2026-12-31",
        activity.map((row) => ({
          ...row,
          periodDebit: row.openingDebit + row.periodDebit,
          periodCredit: row.openingCredit + row.periodCredit,
          openingDebit: 0n,
          openingCredit: 0n,
        })),
      );
      expect(sheet.balanced).toBe(true);
      expect(sheet.totalAssetsMinor).toBe(sheet.totalLiabilitiesAndEquityMinor);
    }
  });
});

describe("profit and loss", () => {
  const current = [
    account("4000", "revenue", { periodCredit: 900_000n }),
    account("4100", "revenue", { periodCredit: 100_000n }),
    account("4900", "revenue", { periodDebit: 30_000n }),
    account("5000", "expense", { periodDebit: 400_000n }),
    account("5100", "expense", {
      periodDebit: 250_000n,
      periodCredit: 10_000n,
    }),
    account("1000", "asset", { periodDebit: 1_000_000n }),
  ];
  const previous = [
    account("4000", "revenue", { periodCredit: 700_000n }),
    account("5000", "expense", { periodDebit: 500_000n }),
  ];

  it("is revenue less expense, with a discount reducing revenue", () => {
    const pl = buildProfitAndLoss(
      "TRY",
      { from: "2026-11-01", to: "2026-11-30" },
      current,
      previous,
    );
    expect(pl.totalRevenueMinor).toBe(900_000 + 100_000 - 30_000);
    expect(pl.totalExpenseMinor).toBe(400_000 + 240_000);
    expect(pl.netIncomeMinor).toBe(970_000 - 640_000);
    expect(
      pl.revenue.find((line) => line.accountCode === "4900")?.amountMinor,
    ).toBe(-30_000);
  });

  it("compares to the span of equal length before it", () => {
    const pl = buildProfitAndLoss(
      "TRY",
      { from: "2026-11-01", to: "2026-11-30" },
      current,
      previous,
    );
    expect(pl.previousFrom).toBe("2026-10-02");
    expect(pl.previousTo).toBe("2026-10-31");
    expect(pl.previousTotalRevenueMinor).toBe(700_000);
    expect(pl.previousTotalExpenseMinor).toBe(500_000);
    expect(pl.previousNetIncomeMinor).toBe(200_000);
  });

  it("leaves the comparison out when there is no span before", () => {
    const pl = buildProfitAndLoss(
      "TRY",
      { from: null, to: "2026-11-30" },
      current,
      null,
    );
    expect(pl.previousNetIncomeMinor).toBeNull();
    expect(pl.previousFrom).toBeNull();
    expect(pl.revenue[0]!.previousAmountMinor).toBeNull();
  });

  it("finds the equal span before, across a leap day and a year", () => {
    expect(previousSpan({ from: "2024-03-01", to: "2024-03-31" })).toEqual({
      from: "2024-01-30",
      to: "2024-02-29",
    });
    expect(previousSpan({ from: "2026-01-01", to: "2026-12-31" })).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
    expect(previousSpan({ from: "2026-05-05", to: "2026-05-05" })).toEqual({
      from: "2026-05-04",
      to: "2026-05-04",
    });
    expect(previousSpan({ from: null, to: "2026-05-05" })).toEqual({
      from: null,
      to: null,
    });
  });
});

describe("balance sheet", () => {
  it("balances including what was earned and not yet closed to equity", () => {
    const cumulative = [
      account("1010", "asset", {
        periodDebit: 1_300_000n,
        periodCredit: 200_000n,
      }),
      account("1210", "asset", { periodDebit: 100_000n }),
      account("2000", "liability", { periodCredit: 150_000n }),
      account("3000", "equity", { periodCredit: 600_000n }),
      account("4100", "revenue", { periodCredit: 900_000n }),
      account("5000", "expense", { periodDebit: 450_000n }),
    ];
    const sheet = buildBalanceSheet("TRY", "2026-11-30", cumulative);
    expect(sheet.totalAssetsMinor).toBe(1_200_000);
    expect(sheet.totalLiabilitiesMinor).toBe(150_000);
    expect(sheet.currentEarningsMinor).toBe(450_000);
    expect(sheet.totalEquityMinor).toBe(1_050_000);
    expect(sheet.totalLiabilitiesAndEquityMinor).toBe(1_200_000);
    expect(sheet.balanced).toBe(true);
  });

  it("says so when the sheet does not balance", () => {
    const sheet = buildBalanceSheet("TRY", "2026-11-30", [
      account("1000", "asset", { periodDebit: 101n }),
      account("3000", "equity", { periodCredit: 100n }),
    ]);
    expect(sheet.balanced).toBe(false);
  });
});

describe("aging", () => {
  it("totals every bucket and every counterparty exactly", () => {
    const report = buildAgingReport("TRY", "2026-11-30", [
      {
        counterparty: "Acme",
        current: 100n,
        days1to30: 200n,
        days31to60: 0n,
        days61to90: 0n,
        over90: 5n,
      },
      {
        counterparty: "Beta",
        current: 0n,
        days1to30: 0n,
        days31to60: 300n,
        days61to90: 400n,
        over90: 0n,
      },
      {
        counterparty: "Settled",
        current: 0n,
        days1to30: 0n,
        days31to60: 0n,
        days61to90: 0n,
        over90: 0n,
      },
    ]);
    expect(report.rows.map((row) => row.counterparty)).toEqual([
      "Acme",
      "Beta",
    ]);
    expect(report.rows[0]!.totalMinor).toBe(305);
    expect(report.totals).toEqual({
      currentMinor: 100,
      days1to30Minor: 200,
      days31to60Minor: 300,
      days61to90Minor: 400,
      over90Minor: 5,
      totalMinor: 1005,
    });
  });
});

describe("what the ledger may reverse", () => {
  const entry = { reversesEntryId: null, reversedByEntryId: null };

  it("offers a manual or payroll entry once", () => {
    expect(isReversible({ ...entry, sourceType: "manual_adjustment" })).toBe(
      true,
    );
    expect(isReversible({ ...entry, sourceType: "payroll_run" })).toBe(true);
  });

  it("does not offer a document's entry, a reversal, or an entry already reversed", () => {
    expect(isReversible({ ...entry, sourceType: "folio_line" })).toBe(false);
    expect(isReversible({ ...entry, sourceType: "ar_invoice" })).toBe(false);
    expect(
      isReversible({
        sourceType: "manual_adjustment",
        reversesEntryId: "x",
        reversedByEntryId: null,
      }),
    ).toBe(false);
    expect(
      isReversible({
        sourceType: "manual_adjustment",
        reversesEntryId: null,
        reversedByEntryId: "y",
      }),
    ).toBe(false);
  });
});

describe("why the books refused", () => {
  const raised = (code: string) =>
    Object.assign(
      new Error(`Raw query failed. Code: \`${code}\`. Message: \`x\``),
      {
        meta: { code },
      },
    );

  it("reads the code and not the wording", () => {
    expect(refusalOf(raised("RZA01"))).toBe("periodClosed");
    expect(refusalOf(raised("RZA02"))).toBe("invalidInput");
    expect(refusalOf(raised("RZA03"))).toBe("notReversible");
    expect(refusalOf(raised("RZA04"))).toBe("alreadyDone");
    expect(refusalOf(raised("RZA05"))).toBe("wrongState");
    expect(refusalOf(raised("RZA06"))).toBe("overOutstanding");
    expect(refusalOf(raised("RZA07"))).toBe("unbalanced");
    expect(refusalOf(raised("42501"))).toBe("notAllowed");
  });

  it("falls back to the code in the message when the driver gives no meta", () => {
    expect(refusalOf(new Error("ERROR: closed period (RZA01)"))).toBe(
      "periodClosed",
    );
  });

  it("is null for a fault, so a fault is never shown as an answer", () => {
    expect(refusalOf(new Error("connection reset"))).toBeNull();
    expect(refusalOf(raised("57P01"))).toBeNull();
    expect(refusalOf("RZA01")).toBeNull();
  });
});
