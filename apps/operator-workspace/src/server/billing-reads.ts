import "server-only";
import type {
  CashierShift,
  ChargeItem,
  DepositSummary,
  FolioSummary,
  ReceiptIssue,
  TaxRule,
} from "@ranza/folios";

/** Re-exported so a page reaches package values only through `server/`. */
export { CHARGE_CATEGORIES } from "@ranza/folios";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * What the billing screens read beyond the Folio itself (ADR 0072).
 *
 * Every read goes through the viewer's request context, so the policies decide
 * what comes back: a Property the viewer cannot reach, or a role without the
 * permission, reads as an empty answer and never as an error. A caller that
 * needs to know why asks `permittedProperties`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function stayFolios(stayId: string): Promise<FolioSummary[]> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(stayId)) return [];
  return getComposition().folios.foliosOfStay(viewer.userId, stayId);
}

export async function taxRulesAt(propertyId: string): Promise<TaxRule[]> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(propertyId)) return [];
  return getComposition().folios.listTaxRules(viewer.userId, propertyId);
}

export async function chargeItemsAt(propertyId: string): Promise<ChargeItem[]> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(propertyId)) return [];
  return getComposition().folios.listChargeItems(viewer.userId, propertyId);
}

export async function depositOfStay(
  stayId: string,
): Promise<DepositSummary | null> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(stayId)) return null;
  return getComposition().folios.depositSummary(viewer.userId, stayId);
}

/** The viewer's own shifts, or everybody's for a viewer who manages Folios. */
export async function shiftsAt(
  propertyId: string,
  all: boolean,
): Promise<CashierShift[]> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(propertyId)) return [];
  const folios = getComposition().folios;
  return all
    ? folios.listShifts(viewer.userId, propertyId)
    : folios.myShifts(viewer.userId, propertyId);
}

/** The Folio's receipt: the number it holds, issuing one if it has none. */
export async function receiptOf(folioId: string): Promise<ReceiptIssue | null> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(folioId)) return null;
  try {
    return await getComposition().folios.issueReceipt(viewer.userId, folioId);
  } catch (error) {
    // A refusal is a viewer who may not issue one: the page shows none.
    if (error instanceof Error && error.name.startsWith("Folio")) return null;
    throw error;
  }
}

export async function currencyOfProperty(
  propertyId: string,
): Promise<string | null> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(propertyId)) return null;
  return getComposition().folios.propertyCurrency(viewer.userId, propertyId);
}
