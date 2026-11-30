import { sumMinor, toMinor } from "./money";
import type { AccountType } from "./entry";

/**
 * The statements an accountant reads the ledger by: trial balance, profit and
 * loss, balance sheet. Pure arithmetic on exact integers, one currency at a
 * time; nothing here sums across currencies because a statement that did would
 * add liras to euros.
 *
 * What the database supplies is, for each account, what was debited and
 * credited before the span (the opening) and inside it (the period), as
 * integers. Everything below is derived from those and from the account's
 * type, which decides which side is its natural one.
 */

/** One account's activity, exactly as the database returns it. */
export interface AccountActivity {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  openingDebit: bigint;
  openingCredit: bigint;
  periodDebit: bigint;
  periodCredit: bigint;
}

/** Whether an account's natural balance is a debit: assets and expenses. */
function isDebitNatural(type: AccountType): boolean {
  return type === "asset" || type === "expense";
}

/** An account's balance on its own natural side; negative when it runs the other way. */
function natural(type: AccountType, debit: bigint, credit: bigint): bigint {
  return isDebitNatural(type) ? debit - credit : credit - debit;
}

/** A balance as the two columns of a trial balance: one is always nothing. */
function asColumns(net: bigint): { debit: bigint; credit: bigint } {
  return net >= 0n ? { debit: net, credit: 0n } : { debit: 0n, credit: -net };
}

// ---------------------------------------------------------------------------
// Trial balance
// ---------------------------------------------------------------------------

export interface TrialBalanceLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: AccountType;
  openingDebitMinor: number;
  openingCreditMinor: number;
  periodDebitMinor: number;
  periodCreditMinor: number;
  closingDebitMinor: number;
  closingCreditMinor: number;
}

export interface TrialBalanceTotals {
  openingDebitMinor: number;
  openingCreditMinor: number;
  periodDebitMinor: number;
  periodCreditMinor: number;
  closingDebitMinor: number;
  closingCreditMinor: number;
}

export interface TrialBalance {
  currency: string;
  /** The first day of the span; null when the trial balance runs from the beginning. */
  from: string | null;
  to: string | null;
  lines: readonly TrialBalanceLine[];
  totals: TrialBalanceTotals;
  /** Whether debits equal credits in every pair of columns: they always should. */
  balanced: boolean;
}

export function buildTrialBalance(
  currency: string,
  span: { from: string | null; to: string | null },
  activity: readonly AccountActivity[],
): TrialBalance {
  const rows = activity
    .map((account) => {
      const opening = asColumns(account.openingDebit - account.openingCredit);
      const closing = asColumns(
        account.openingDebit -
          account.openingCredit +
          account.periodDebit -
          account.periodCredit,
      );
      return {
        account,
        opening,
        closing,
      };
    })
    .filter(
      ({ account, opening, closing }) =>
        opening.debit !== 0n ||
        opening.credit !== 0n ||
        account.periodDebit !== 0n ||
        account.periodCredit !== 0n ||
        closing.debit !== 0n ||
        closing.credit !== 0n,
    );

  const lines: TrialBalanceLine[] = rows.map(
    ({ account, opening, closing }) => ({
      accountId: account.accountId,
      accountCode: account.accountCode,
      accountName: account.accountName,
      accountType: account.accountType,
      openingDebitMinor: toMinor(opening.debit),
      openingCreditMinor: toMinor(opening.credit),
      periodDebitMinor: toMinor(account.periodDebit),
      periodCreditMinor: toMinor(account.periodCredit),
      closingDebitMinor: toMinor(closing.debit),
      closingCreditMinor: toMinor(closing.credit),
    }),
  );

  const total = (pick: (row: (typeof rows)[number]) => bigint) =>
    sumMinor(rows.map(pick));
  const openingDebit = total((row) => row.opening.debit);
  const openingCredit = total((row) => row.opening.credit);
  const periodDebit = total((row) => row.account.periodDebit);
  const periodCredit = total((row) => row.account.periodCredit);
  const closingDebit = total((row) => row.closing.debit);
  const closingCredit = total((row) => row.closing.credit);

  return {
    currency,
    from: span.from,
    to: span.to,
    lines,
    totals: {
      openingDebitMinor: toMinor(openingDebit),
      openingCreditMinor: toMinor(openingCredit),
      periodDebitMinor: toMinor(periodDebit),
      periodCreditMinor: toMinor(periodCredit),
      closingDebitMinor: toMinor(closingDebit),
      closingCreditMinor: toMinor(closingCredit),
    },
    balanced:
      openingDebit === openingCredit &&
      periodDebit === periodCredit &&
      closingDebit === closingCredit,
  };
}

// ---------------------------------------------------------------------------
// Profit and loss
// ---------------------------------------------------------------------------

export interface ProfitAndLossLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  amountMinor: number;
  /** The same account over the span before; null when there is nothing to compare to. */
  previousAmountMinor: number | null;
}

export interface ProfitAndLoss {
  currency: string;
  from: string | null;
  to: string | null;
  /** The span compared to: the same number of days ending the day before `from`. */
  previousFrom: string | null;
  previousTo: string | null;
  revenue: readonly ProfitAndLossLine[];
  expenses: readonly ProfitAndLossLine[];
  totalRevenueMinor: number;
  totalExpenseMinor: number;
  netIncomeMinor: number;
  previousTotalRevenueMinor: number | null;
  previousTotalExpenseMinor: number | null;
  previousNetIncomeMinor: number | null;
}

interface Span {
  from: string | null;
  to: string | null;
}

/**
 * The span of equal length that ends the day before `span` begins. Null for a
 * span with no start or no end, which has nothing before it to compare to.
 */
export function previousSpan(span: Span): Span {
  if (!span.from || !span.to) return { from: null, to: null };
  const day = 86_400_000;
  const from = Date.parse(`${span.from}T00:00:00Z`);
  const to = Date.parse(`${span.to}T00:00:00Z`);
  const length = Math.round((to - from) / day) + 1;
  const previousTo = from - day;
  const previousFrom = previousTo - (length - 1) * day;
  const format = (instant: number) =>
    new Date(instant).toISOString().slice(0, 10);
  return { from: format(previousFrom), to: format(previousTo) };
}

/**
 * Revenue less expense over the current span, with the same over the span
 * before it. `current` and `previous` are the per-account activity of each, and
 * only that activity's period columns are read: a profit is what happened
 * inside the span, not a balance carried into it.
 */
export function buildProfitAndLoss(
  currency: string,
  span: Span,
  current: readonly AccountActivity[],
  previous: readonly AccountActivity[] | null,
): ProfitAndLoss {
  const earned = (rows: readonly AccountActivity[], type: AccountType) =>
    new Map(
      rows
        .filter((row) => row.accountType === type)
        .map((row) => [
          row.accountId,
          natural(type, row.periodDebit, row.periodCredit),
        ]),
    );

  const lines = (type: "revenue" | "expense"): ProfitAndLossLine[] => {
    const now = earned(current, type);
    const before = previous ? earned(previous, type) : null;
    return current
      .filter((row) => row.accountType === type)
      .filter(
        (row) =>
          (now.get(row.accountId) ?? 0n) !== 0n ||
          (before?.get(row.accountId) ?? 0n) !== 0n,
      )
      .map((row) => ({
        accountId: row.accountId,
        accountCode: row.accountCode,
        accountName: row.accountName,
        amountMinor: toMinor(now.get(row.accountId) ?? 0n),
        previousAmountMinor: before
          ? toMinor(before.get(row.accountId) ?? 0n)
          : null,
      }));
  };

  const revenue = lines("revenue");
  const expenses = lines("expense");
  const sum = (rows: readonly ProfitAndLossLine[]) =>
    sumMinor(rows.map((row) => BigInt(row.amountMinor)));
  const sumPrevious = (rows: readonly ProfitAndLossLine[]) =>
    sumMinor(rows.map((row) => BigInt(row.previousAmountMinor ?? 0)));

  const totalRevenue = sum(revenue);
  const totalExpense = sum(expenses);
  const compared = previous !== null;
  const prior = previousSpan(span);

  return {
    currency,
    from: span.from,
    to: span.to,
    previousFrom: compared ? prior.from : null,
    previousTo: compared ? prior.to : null,
    revenue,
    expenses,
    totalRevenueMinor: toMinor(totalRevenue),
    totalExpenseMinor: toMinor(totalExpense),
    netIncomeMinor: toMinor(totalRevenue - totalExpense),
    previousTotalRevenueMinor: compared ? toMinor(sumPrevious(revenue)) : null,
    previousTotalExpenseMinor: compared ? toMinor(sumPrevious(expenses)) : null,
    previousNetIncomeMinor: compared
      ? toMinor(sumPrevious(revenue) - sumPrevious(expenses))
      : null,
  };
}

// ---------------------------------------------------------------------------
// Balance sheet
// ---------------------------------------------------------------------------

export interface BalanceSheetLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  balanceMinor: number;
}

export interface BalanceSheet {
  currency: string;
  asOf: string | null;
  assets: readonly BalanceSheetLine[];
  liabilities: readonly BalanceSheetLine[];
  equity: readonly BalanceSheetLine[];
  /**
   * Everything earned and spent up to the date that has not been closed into
   * equity. The ledger has no year-end close, so this is what makes the sheet
   * balance: assets are liabilities plus equity plus what the business has
   * made, always.
   */
  currentEarningsMinor: number;
  totalAssetsMinor: number;
  totalLiabilitiesMinor: number;
  totalEquityMinor: number;
  totalLiabilitiesAndEquityMinor: number;
  /** Whether total assets equal total liabilities and equity, to the minor unit. */
  balanced: boolean;
}

/** `cumulative` is the activity of everything up to the date, in its period columns. */
export function buildBalanceSheet(
  currency: string,
  asOf: string | null,
  cumulative: readonly AccountActivity[],
): BalanceSheet {
  const balances = (type: AccountType) =>
    cumulative
      .filter((row) => row.accountType === type)
      .map((row) => ({
        row,
        balance: natural(type, row.periodDebit, row.periodCredit),
      }))
      .filter(({ balance }) => balance !== 0n);

  const shown = (type: AccountType): BalanceSheetLine[] =>
    balances(type).map(({ row, balance }) => ({
      accountId: row.accountId,
      accountCode: row.accountCode,
      accountName: row.accountName,
      balanceMinor: toMinor(balance),
    }));

  const totalOf = (type: AccountType) =>
    sumMinor(balances(type).map(({ balance }) => balance));

  const assets = totalOf("asset");
  const liabilities = totalOf("liability");
  const equity = totalOf("equity");
  const earnings = totalOf("revenue") - totalOf("expense");
  const totalEquity = equity + earnings;

  return {
    currency,
    asOf,
    assets: shown("asset"),
    liabilities: shown("liability"),
    equity: shown("equity"),
    currentEarningsMinor: toMinor(earnings),
    totalAssetsMinor: toMinor(assets),
    totalLiabilitiesMinor: toMinor(liabilities),
    totalEquityMinor: toMinor(totalEquity),
    totalLiabilitiesAndEquityMinor: toMinor(liabilities + totalEquity),
    balanced: assets === liabilities + totalEquity,
  };
}
