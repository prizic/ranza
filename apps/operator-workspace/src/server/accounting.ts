import { withOrganizationContext } from "@ranza/db";
import {
  getBalanceSheetWithin,
  getPayablesAgingWithin,
  getProfitAndLossWithin,
  getReceivablesAgingWithin,
  getTrialBalanceWithin,
  listAccountingPeriodsWithin,
  listCurrenciesWithin,
  listPayableBillsWithin,
  listReceivableInvoicesWithin,
  openChartOfAccountsWithin,
  type AccountingPeriod,
  type AgingReport,
  type BalanceSheet,
  type DocumentStatus,
  type FinanceClient,
  type PayableBill,
  type ProfitAndLoss,
  type ReceivableInvoice,
  type TrialBalance,
} from "@ranza/platform-finance";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * The books beyond the journal, read for their screen (ADR 0078).
 *
 * The same funnel as the journal's reads (ADR 0007): the permission, the
 * Organization's whole reach and the Folio finance capability are asked by the
 * read policies in the same transaction as the read, so a viewer who may not
 * read the books gets empty answers and never rows narrowed by a second check
 * here. Whether to *offer* the write controls is a different question, asked
 * once per page by `mayKeepTheBooks`; the commands ask it again, for real.
 */

/** Whether the ledger may reverse this entry; the rule lives in the module. */
export { isReversible } from "@ranza/platform-finance";

export const REPORTS = [
  "trial",
  "profit",
  "balance",
  "receivablesAging",
  "payablesAging",
] as const;
export type Report = (typeof REPORTS)[number];

export interface StatementsQuery {
  report: Report;
  currency?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  asOf: string;
}

export type StatementBody =
  | { report: "trial"; trial: TrialBalance }
  | { report: "profit"; profit: ProfitAndLoss }
  | { report: "balance"; sheet: BalanceSheet }
  | { report: "receivablesAging" | "payablesAging"; aging: AgingReport }
  | null;

export interface StatementsView {
  currencies: readonly string[];
  /** The currency shown: the one asked for if the ledger holds it, else the first. */
  currency: string | null;
  body: StatementBody;
}

export interface PeriodsView {
  periods: readonly AccountingPeriod[];
}

export interface SubledgerView<Row> {
  rows: readonly Row[];
  currencies: readonly string[];
}

export interface DocumentsQuery {
  currency?: string | undefined;
  status?: DocumentStatus | undefined;
}

const NOTHING: StatementsView = { currencies: [], currency: null, body: null };

function inContext<T>(
  work: (tx: FinanceClient) => Promise<T>,
): Promise<T | null> {
  return currentViewer().then((viewer) =>
    viewer
      ? withOrganizationContext(
          getComposition().db,
          { userId: viewer.userId },
          (client) => work(client as unknown as FinanceClient),
        )
      : null,
  );
}

/**
 * Whether the viewer keeps this Organization's books: whole-Organization reach
 * and `finance.manage_accounting`. Only decides whether the controls are shown.
 */
export async function mayKeepTheBooks(
  organizationId: string,
): Promise<boolean> {
  const answer = await inContext(async (tx) => {
    const rows = await tx.$queryRaw<{ allowed: boolean }[]>`
      select (app.has_organization_wide_reach(${organizationId}::uuid)
          and app.has_organization_permission(
                ${organizationId}::uuid, 'finance.manage_accounting')) as allowed`;
    return rows[0]?.allowed === true;
  });
  return answer === true;
}

/**
 * The currency a Property trades in, to prefill a form on an Organization whose
 * ledger holds none yet. Read under the viewer's own row-level security, so a
 * Property they cannot reach answers nothing; the form is still editable.
 */
export async function propertyCurrency(propertyId: string): Promise<string> {
  const rows = await inContext(
    (tx) =>
      tx.$queryRaw<
        { currency: string }[]
      >`select currency from public.properties where id = ${propertyId}::uuid`,
  );
  return rows?.[0]?.currency ?? "";
}

/**
 * Makes the standard chart when the Organization has none, for someone who
 * keeps the books. The chart otherwise appears with the first posting, and an
 * adjusting entry that is the first act has no account to name. It changes
 * nothing when the chart exists, so opening the screen again is harmless.
 */
export async function openChartOfAccounts(
  organizationId: string,
): Promise<void> {
  await inContext((tx) => openChartOfAccountsWithin(tx, organizationId));
}

/** The statement asked for, in one currency. Empty when the viewer may not read the books. */
export async function statementsView(
  organizationId: string,
  query: StatementsQuery,
): Promise<StatementsView> {
  const view = await inContext(async (tx): Promise<StatementsView> => {
    const currencies = await listCurrenciesWithin(tx, organizationId);
    const currency =
      query.currency && currencies.includes(query.currency)
        ? query.currency
        : (currencies[0] ?? null);
    if (currency === null) return { currencies, currency, body: null };
    const span = { from: query.from, to: query.to };
    switch (query.report) {
      case "trial":
        return {
          currencies,
          currency,
          body: {
            report: "trial",
            trial: await getTrialBalanceWithin(
              tx,
              organizationId,
              currency,
              span,
            ),
          },
        };
      case "profit":
        return {
          currencies,
          currency,
          body: {
            report: "profit",
            profit: await getProfitAndLossWithin(
              tx,
              organizationId,
              currency,
              span,
            ),
          },
        };
      case "balance":
        return {
          currencies,
          currency,
          body: {
            report: "balance",
            sheet: await getBalanceSheetWithin(
              tx,
              organizationId,
              currency,
              query.asOf,
            ),
          },
        };
      case "receivablesAging":
        return {
          currencies,
          currency,
          body: {
            report: "receivablesAging",
            aging: await getReceivablesAgingWithin(
              tx,
              organizationId,
              currency,
              query.asOf,
            ),
          },
        };
      case "payablesAging":
        return {
          currencies,
          currency,
          body: {
            report: "payablesAging",
            aging: await getPayablesAgingWithin(
              tx,
              organizationId,
              currency,
              query.asOf,
            ),
          },
        };
    }
  });
  return view ?? NOTHING;
}

export async function periodsView(
  organizationId: string,
): Promise<PeriodsView> {
  const periods = await inContext((tx) =>
    listAccountingPeriodsWithin(tx, organizationId),
  );
  return { periods: periods ?? [] };
}

export async function receivablesView(
  organizationId: string,
  query: DocumentsQuery,
): Promise<SubledgerView<ReceivableInvoice>> {
  const view = await inContext(async (tx) => ({
    rows: await listReceivableInvoicesWithin(tx, organizationId, query),
    currencies: await listCurrenciesWithin(tx, organizationId),
  }));
  return view ?? { rows: [], currencies: [] };
}

export async function payablesView(
  organizationId: string,
  query: DocumentsQuery,
): Promise<SubledgerView<PayableBill>> {
  const view = await inContext(async (tx) => ({
    rows: await listPayableBillsWithin(tx, organizationId, query),
    currencies: await listCurrenciesWithin(tx, organizationId),
  }));
  return view ?? { rows: [], currencies: [] };
}
