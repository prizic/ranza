import "server-only";
import {
  PROCUREMENT_LIMITS,
  type ApprovalRule,
  type GoodsReceipt,
  type ProcurementAccess,
  type PurchaseOrderStatus,
  type PurchaseOrderSummary,
  type RequisitionSummary,
  type SupplierInvoice,
  type SupplierReturn,
  type SupplierSummary,
} from "@ranza/adapter-procurement";
import type { ItemSummary, LocationSummary } from "@ranza/adapter-inventory";
import {
  PROCUREMENT_TABS,
  PURCHASE_ORDER_STATUSES,
} from "../features/procurement/constants";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * What the Procurement screen reads, in one funnel.
 *
 * The viewer's id goes to the database with every read and the policies decide
 * what comes back, so nothing here checks a permission: a Property the viewer
 * may not open yields empty lists, and the page has already asked the gate
 * whether to draw the screen at all. `access` is for drawing buttons only;
 * every command asks again.
 *
 * The lists every tab and dialog needs (suppliers, items, locations, access)
 * are always read; the rest only when their tab is open, so switching tabs is
 * one read of what is shown and not seven.
 */

export type ProcurementTab = (typeof PROCUREMENT_TABS)[number];

/** The longest each typed field may be, for the forms' own `maxLength`. */
export const PROCUREMENT_FIELD_LIMITS = {
  code: PROCUREMENT_LIMITS.code.max,
  name: PROCUREMENT_LIMITS.name.max,
  contact: PROCUREMENT_LIMITS.contact.max,
  email: PROCUREMENT_LIMITS.email.max,
  phone: PROCUREMENT_LIMITS.phone.max,
  taxId: PROCUREMENT_LIMITS.taxId.max,
  description: PROCUREMENT_LIMITS.description.max,
  invoiceNumber: PROCUREMENT_LIMITS.invoiceNumber.max,
  deliveryNote: PROCUREMENT_LIMITS.deliveryNote.max,
  reason: PROCUREMENT_LIMITS.reason.max,
  note: PROCUREMENT_LIMITS.note.max,
  paymentTermsDays: PROCUREMENT_LIMITS.paymentTermsDays.max,
};

/** What the address asks of the screen. Anything not understood is dropped. */
export interface ProcurementQuery {
  tab: ProcurementTab;
  status: PurchaseOrderStatus | null;
}

export function readProcurementQuery(search: {
  tab?: string;
  status?: string;
}): ProcurementQuery {
  const tab = PROCUREMENT_TABS.find((candidate) => candidate === search.tab);
  const status = PURCHASE_ORDER_STATUSES.find(
    (candidate) => candidate === search.status,
  );
  return { tab: tab ?? "orders", status: status ?? null };
}

export interface ProcurementScreen {
  access: ProcurementAccess;
  suppliers: SupplierSummary[];
  items: ItemSummary[];
  locations: LocationSummary[];
  orders: PurchaseOrderSummary[];
  requisitions: RequisitionSummary[];
  receipts: GoodsReceipt[];
  returns: SupplierReturn[];
  invoices: SupplierInvoice[];
  rules: ApprovalRule[];
}

const NOTHING: ProcurementScreen = {
  access: {
    mayView: false,
    mayManage: false,
    mayApprove: false,
    mayReceive: false,
  },
  suppliers: [],
  items: [],
  locations: [],
  orders: [],
  requisitions: [],
  receipts: [],
  returns: [],
  invoices: [],
  rules: [],
};

export async function procurementScreen(
  scope: { organizationId: string; propertyId: string },
  query: ProcurementQuery,
): Promise<ProcurementScreen> {
  const viewer = await currentViewer();
  if (!viewer) return NOTHING;
  const { procurement, inventory } = getComposition();
  const actor = viewer.userId;
  const { tab } = query;

  const [access, suppliers, items, locations] = await Promise.all([
    procurement.access(actor, scope.organizationId),
    procurement.suppliers(actor, scope.organizationId, true),
    inventory.listItems(actor, scope.organizationId, true),
    inventory.listLocations(actor, scope, true),
  ]);

  const needsOrders =
    tab === "orders" || tab === "receiving" || tab === "invoices";
  const [orders, requisitions, receipts, returns, invoices, rules] =
    await Promise.all([
      needsOrders
        ? procurement.orders(
            actor,
            scope,
            tab === "orders" && query.status
              ? { status: query.status }
              : undefined,
          )
        : NOTHING.orders,
      tab === "requisitions"
        ? procurement.requisitions(actor, scope)
        : NOTHING.requisitions,
      tab === "receiving"
        ? procurement.receipts(actor, scope)
        : NOTHING.receipts,
      tab === "receiving" ? procurement.returns(actor, scope) : NOTHING.returns,
      tab === "invoices"
        ? procurement.invoices(actor, scope)
        : NOTHING.invoices,
      tab === "suppliers"
        ? procurement.approvalRules(actor, scope.organizationId)
        : NOTHING.rules,
    ]);

  return {
    access,
    suppliers,
    items,
    locations,
    orders,
    requisitions,
    receipts,
    returns,
    invoices,
    rules,
  };
}
