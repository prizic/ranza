import { sumMinor, toMinor } from "./money";

/**
 * How overdue what is owed is, as of a day, in one currency.
 *
 * A bucket is days past the due date on the day the report is as of: not yet
 * due or due today, one to thirty, thirty-one to sixty, sixty-one to ninety,
 * and over ninety. Every figure is a sum of exact integers; nothing here is a
 * stored balance, because the database derives what is outstanding from the
 * documents and what was paid against them.
 */

export const AGING_BUCKETS = [
  "current",
  "days1to30",
  "days31to60",
  "days61to90",
  "over90",
] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** What the database returns for one counterparty, in bigint. */
export interface AgingActivity {
  counterparty: string;
  current: bigint;
  days1to30: bigint;
  days31to60: bigint;
  days61to90: bigint;
  over90: bigint;
}

export interface AgingRow {
  counterparty: string;
  currentMinor: number;
  days1to30Minor: number;
  days31to60Minor: number;
  days61to90Minor: number;
  over90Minor: number;
  totalMinor: number;
}

export interface AgingReport {
  currency: string;
  asOf: string;
  rows: readonly AgingRow[];
  totals: Omit<AgingRow, "counterparty">;
}

function total(row: AgingActivity): bigint {
  return (
    row.current + row.days1to30 + row.days31to60 + row.days61to90 + row.over90
  );
}

export function buildAgingReport(
  currency: string,
  asOf: string,
  activity: readonly AgingActivity[],
): AgingReport {
  const rows = activity
    .filter((row) => total(row) !== 0n)
    .map((row) => ({
      counterparty: row.counterparty,
      currentMinor: toMinor(row.current),
      days1to30Minor: toMinor(row.days1to30),
      days31to60Minor: toMinor(row.days31to60),
      days61to90Minor: toMinor(row.days61to90),
      over90Minor: toMinor(row.over90),
      totalMinor: toMinor(total(row)),
    }));

  const column = (pick: (row: AgingActivity) => bigint) =>
    toMinor(sumMinor(activity.map(pick)));

  return {
    currency,
    asOf,
    rows,
    totals: {
      currentMinor: column((row) => row.current),
      days1to30Minor: column((row) => row.days1to30),
      days31to60Minor: column((row) => row.days31to60),
      days61to90Minor: column((row) => row.days61to90),
      over90Minor: column((row) => row.over90),
      totalMinor: column(total),
    },
  };
}
