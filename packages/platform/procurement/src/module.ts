import { withOrganizationContext } from "@ranza/db";
import {
  approvePurchaseOrderWithin,
  approveSupplierInvoiceWithin,
  bookInvoiceToPayablesWithin,
  cancelPurchaseOrderWithin,
  closePurchaseOrderWithin,
  convertRequisitionWithin,
  createPurchaseOrderWithin,
  createRequisitionWithin,
  createSupplierWithin,
  decideRequisitionWithin,
  disputeSupplierInvoiceWithin,
  postGoodsReceiptWithin,
  postSupplierReturnWithin,
  recordSupplierInvoiceWithin,
  setApprovalThresholdWithin,
  submitPurchaseOrderWithin,
  submitRequisitionWithin,
  updateSupplierWithin,
  voidSupplierInvoiceWithin,
} from "./commands";
import type {
  ApprovalRule,
  GoodsReceipt,
  InvoiceInput,
  MatchStatus,
  NewPurchaseOrder,
  NewRequisition,
  NewSupplier,
  ProcurementAccess,
  PurchaseOrderStatus,
  PurchaseOrderSummary,
  ReceiptInput,
  RequisitionStatus,
  RequisitionSummary,
  ReturnInput,
  SupplierChanges,
  SupplierInvoice,
  SupplierReturn,
  SupplierSummary,
} from "./contracts";
import type { ProcurementClient, ProcurementDeps } from "./ports";
import {
  getAccessWithin,
  listApprovalRulesWithin,
  listGoodsReceiptsWithin,
  listPurchaseOrdersWithin,
  listRequisitionsWithin,
  listSupplierInvoicesWithin,
  listSupplierReturnsWithin,
  listSuppliersWithin,
} from "./queries";

interface ScopeQuery {
  organizationId: string;
  scopeId: string;
}

/**
 * Every command and read, each in a request context of its own for the acting
 * user. A host that needs several in one transaction uses the `Within` forms.
 *
 * Idempotency: pass `idempotencyKey` on a receipt or a return and a retry finds
 * the one already posted instead of posting a second. The key belongs to one
 * receipt (or one return) per Organization.
 */
export interface ProcurementModule {
  createSupplier(actorId: string, input: NewSupplier): Promise<{ id: string }>;
  updateSupplier(
    actorId: string,
    supplierId: string,
    changes: SupplierChanges,
  ): Promise<void>;
  listSuppliers(
    actorId: string,
    query: { organizationId: string; includeInactive?: boolean | undefined },
  ): Promise<SupplierSummary[]>;
  setApprovalThreshold(
    actorId: string,
    organizationId: string,
    currency: string,
    autoApproveBelowMinor: number,
  ): Promise<void>;
  listApprovalRules(
    actorId: string,
    organizationId: string,
  ): Promise<ApprovalRule[]>;

  createRequisition(
    actorId: string,
    input: NewRequisition,
  ): Promise<{ id: string }>;
  submitRequisition(actorId: string, requisitionId: string): Promise<void>;
  decideRequisition(
    actorId: string,
    requisitionId: string,
    decision:
      | { approve: true; reason?: string | undefined }
      | { approve: false; reason: string },
  ): Promise<void>;
  convertRequisition(
    actorId: string,
    requisitionId: string,
    supplierId: string,
    expectedOn?: string,
  ): Promise<{ id: string }>;
  listRequisitions(
    actorId: string,
    query: ScopeQuery & { status?: RequisitionStatus | undefined },
  ): Promise<RequisitionSummary[]>;

  createPurchaseOrder(
    actorId: string,
    input: NewPurchaseOrder,
  ): Promise<{ id: string }>;
  submitPurchaseOrder(
    actorId: string,
    purchaseOrderId: string,
  ): Promise<{ status: "approved" | "pending_approval" }>;
  approvePurchaseOrder(actorId: string, purchaseOrderId: string): Promise<void>;
  cancelPurchaseOrder(
    actorId: string,
    purchaseOrderId: string,
    reason: string,
  ): Promise<void>;
  closePurchaseOrder(
    actorId: string,
    purchaseOrderId: string,
    reason?: string,
  ): Promise<void>;
  listPurchaseOrders(
    actorId: string,
    query: ScopeQuery & {
      status?: PurchaseOrderStatus | undefined;
      purchaseOrderId?: string | undefined;
    },
  ): Promise<PurchaseOrderSummary[]>;

  postGoodsReceipt(
    actorId: string,
    input: ReceiptInput,
  ): Promise<{ id: string }>;
  postSupplierReturn(
    actorId: string,
    input: ReturnInput,
  ): Promise<{ id: string }>;
  listGoodsReceipts(
    actorId: string,
    query: ScopeQuery & { purchaseOrderId?: string | undefined },
  ): Promise<GoodsReceipt[]>;
  listSupplierReturns(
    actorId: string,
    query: ScopeQuery & { purchaseOrderId?: string | undefined },
  ): Promise<SupplierReturn[]>;

  recordSupplierInvoice(
    actorId: string,
    input: InvoiceInput,
  ): Promise<{ id: string }>;
  approveSupplierInvoice(
    actorId: string,
    invoiceId: string,
    reason?: string,
  ): Promise<void>;
  disputeSupplierInvoice(
    actorId: string,
    invoiceId: string,
    reason: string,
  ): Promise<void>;
  voidSupplierInvoice(
    actorId: string,
    invoiceId: string,
    reason: string,
  ): Promise<void>;
  bookInvoiceToPayables(
    actorId: string,
    invoiceId: string,
  ): Promise<{ billId: string }>;
  listSupplierInvoices(
    actorId: string,
    query: ScopeQuery & {
      matchStatus?: MatchStatus | undefined;
      purchaseOrderId?: string | undefined;
    },
  ): Promise<SupplierInvoice[]>;

  getAccess(
    actorId: string,
    organizationId: string,
  ): Promise<ProcurementAccess>;
}

export function createProcurementModule(
  deps: ProcurementDeps,
): ProcurementModule {
  const as = <T>(actorId: string, run: (tx: ProcurementClient) => Promise<T>) =>
    withOrganizationContext(
      deps.db as unknown as Parameters<typeof withOrganizationContext>[0],
      { userId: actorId },
      (client) => run(client as unknown as ProcurementClient),
    ) as Promise<T>;

  return {
    createSupplier: (a, input) =>
      as(a, (tx) => createSupplierWithin(tx, input)),
    updateSupplier: (a, id, changes) =>
      as(a, (tx) => updateSupplierWithin(tx, id, changes)),
    listSuppliers: (a, query) => as(a, (tx) => listSuppliersWithin(tx, query)),
    setApprovalThreshold: (a, organizationId, currency, below) =>
      as(a, (tx) =>
        setApprovalThresholdWithin(tx, organizationId, currency, below),
      ),
    listApprovalRules: (a, organizationId) =>
      as(a, (tx) => listApprovalRulesWithin(tx, organizationId)),

    createRequisition: (a, input) =>
      as(a, (tx) => createRequisitionWithin(tx, input)),
    submitRequisition: (a, id) =>
      as(a, (tx) => submitRequisitionWithin(tx, id)),
    decideRequisition: (a, id, decision) =>
      as(a, (tx) => decideRequisitionWithin(tx, id, decision)),
    convertRequisition: (a, id, supplierId, expectedOn) =>
      as(a, (tx) => convertRequisitionWithin(tx, id, supplierId, expectedOn)),
    listRequisitions: (a, query) =>
      as(a, (tx) => listRequisitionsWithin(tx, query)),

    createPurchaseOrder: (a, input) =>
      as(a, (tx) => createPurchaseOrderWithin(tx, input)),
    submitPurchaseOrder: (a, id) =>
      as(a, (tx) => submitPurchaseOrderWithin(tx, id)),
    approvePurchaseOrder: (a, id) =>
      as(a, (tx) => approvePurchaseOrderWithin(tx, id)),
    cancelPurchaseOrder: (a, id, reason) =>
      as(a, (tx) => cancelPurchaseOrderWithin(tx, id, reason)),
    closePurchaseOrder: (a, id, reason) =>
      as(a, (tx) => closePurchaseOrderWithin(tx, id, reason)),
    listPurchaseOrders: (a, query) =>
      as(a, (tx) => listPurchaseOrdersWithin(tx, query)),

    postGoodsReceipt: (a, input) =>
      as(a, (tx) => postGoodsReceiptWithin(tx, input)),
    postSupplierReturn: (a, input) =>
      as(a, (tx) => postSupplierReturnWithin(tx, input)),
    listGoodsReceipts: (a, query) =>
      as(a, (tx) => listGoodsReceiptsWithin(tx, query)),
    listSupplierReturns: (a, query) =>
      as(a, (tx) => listSupplierReturnsWithin(tx, query)),

    recordSupplierInvoice: (a, input) =>
      as(a, (tx) => recordSupplierInvoiceWithin(tx, input)),
    approveSupplierInvoice: (a, id, reason) =>
      as(a, (tx) => approveSupplierInvoiceWithin(tx, id, reason)),
    disputeSupplierInvoice: (a, id, reason) =>
      as(a, (tx) => disputeSupplierInvoiceWithin(tx, id, reason)),
    voidSupplierInvoice: (a, id, reason) =>
      as(a, (tx) => voidSupplierInvoiceWithin(tx, id, reason)),
    bookInvoiceToPayables: (a, id) =>
      as(a, (tx) => bookInvoiceToPayablesWithin(tx, id)),
    listSupplierInvoices: (a, query) =>
      as(a, (tx) => listSupplierInvoicesWithin(tx, query)),

    getAccess: (a, organizationId) =>
      as(a, (tx) => getAccessWithin(tx, organizationId)),
  };
}
