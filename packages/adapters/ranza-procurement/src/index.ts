import {
  createProcurementModule,
  type ApprovalRule,
  type GoodsReceipt,
  type InvoiceInput,
  type MatchStatus,
  type NewSupplier,
  type OrderLineInput,
  type ProcurementAccess,
  type ProcurementDeps,
  type ProcurementModule,
  type PurchaseOrderStatus,
  type PurchaseOrderSummary,
  type ReceiptInput,
  type RequisitionLineInput,
  type RequisitionStatus,
  type RequisitionSummary,
  type ReturnInput,
  type SupplierChanges,
  type SupplierInvoice,
  type SupplierReturn,
  type SupplierSummary,
} from "@ranza/platform-procurement";

export {
  LIMITS as PROCUREMENT_LIMITS,
  MATCH_STATUSES,
  PROCUREMENT_EVENTS,
  ProcurementInputError,
  ProcurementRefusedError,
  PURCHASE_ORDER_STATUSES,
  REQUISITION_STATUSES,
  SUPPLIER_STATUSES,
} from "@ranza/platform-procurement";
export type {
  ApprovalRule,
  GoodsReceipt,
  GoodsReceiptLine,
  InvoiceInput,
  MatchStatus,
  NewSupplier,
  OrderLineInput,
  ProcurementAccess,
  PurchaseOrderLine,
  PurchaseOrderStatus,
  PurchaseOrderSummary,
  ReceiptInput,
  ReceiptLineInput,
  RefusalReason,
  RequisitionLine,
  RequisitionLineInput,
  RequisitionStatus,
  RequisitionSummary,
  ReturnInput,
  SupplierChanges,
  SupplierInvoice,
  SupplierReturn,
  SupplierStatus,
  SupplierSummary,
} from "@ranza/platform-procurement";

/**
 * The names the database gates procurement on. The Entitlement and the Property
 * capability share one word, and the four permissions are seeded by migration
 * 20260916020000: `view` reads, `manage` raises and submits, `approve` decides
 * what needs a second person and sets the threshold, `receive` books goods in
 * and sends them back.
 *
 * Receiving goods also posts stock, so it asks inventory's gates too: the
 * receiver needs `inventory.manage` and the inventory capability at the same
 * Property (ADR 0076).
 */
export const PROCUREMENT_MODULE_KEY = "procurement";
export const PROCUREMENT_CAPABILITY_KEY = "procurement";
export const PROCUREMENT_PERMISSIONS = {
  view: "procurement.view",
  manage: "procurement.manage",
  approve: "procurement.approve",
  receive: "procurement.receive",
} as const;
export const PROCUREMENT_PERMISSION_LIST = [
  PROCUREMENT_PERMISSIONS.view,
  PROCUREMENT_PERMISSIONS.manage,
  PROCUREMENT_PERMISSIONS.approve,
  PROCUREMENT_PERMISSIONS.receive,
] as const;

/** Where a Property's goods are bought for and received at. */
export interface PropertyScope {
  organizationId: string;
  propertyId: string;
}

export interface PropertyRequisition {
  currency: string;
  neededBy?: string | undefined;
  notes?: string | undefined;
  lines: RequisitionLineInput[];
}

export interface PropertyPurchaseOrder {
  supplierId: string;
  currency: string;
  expectedOn?: string | undefined;
  notes?: string | undefined;
  lines: OrderLineInput[];
}

/**
 * Procurement as the Operator Workspace speaks it: a Property, where the
 * platform module speaks of an opaque scope. The Property is the scope; the
 * module is never told what one is, and nothing here adds a check of its own,
 * because the gates are in the database.
 */
export interface PropertyProcurement {
  createSupplier(actorId: string, input: NewSupplier): Promise<{ id: string }>;
  updateSupplier(
    actorId: string,
    supplierId: string,
    changes: SupplierChanges,
  ): Promise<void>;
  suppliers(
    actorId: string,
    organizationId: string,
    includeInactive?: boolean,
  ): Promise<SupplierSummary[]>;
  setApprovalThreshold(
    actorId: string,
    organizationId: string,
    currency: string,
    autoApproveBelowMinor: number,
  ): Promise<void>;
  approvalRules(
    actorId: string,
    organizationId: string,
  ): Promise<ApprovalRule[]>;

  raiseRequisition(
    actorId: string,
    scope: PropertyScope,
    requisition: PropertyRequisition,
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
  requisitions(
    actorId: string,
    scope: PropertyScope,
    status?: RequisitionStatus,
  ): Promise<RequisitionSummary[]>;

  createOrder(
    actorId: string,
    scope: PropertyScope,
    order: PropertyPurchaseOrder,
  ): Promise<{ id: string }>;
  submitOrder(
    actorId: string,
    purchaseOrderId: string,
  ): Promise<{ status: "approved" | "pending_approval" }>;
  approveOrder(actorId: string, purchaseOrderId: string): Promise<void>;
  cancelOrder(
    actorId: string,
    purchaseOrderId: string,
    reason: string,
  ): Promise<void>;
  closeOrder(
    actorId: string,
    purchaseOrderId: string,
    reason?: string,
  ): Promise<void>;
  orders(
    actorId: string,
    scope: PropertyScope,
    filter?: { status?: PurchaseOrderStatus; purchaseOrderId?: string },
  ): Promise<PurchaseOrderSummary[]>;

  receiveGoods(actorId: string, receipt: ReceiptInput): Promise<{ id: string }>;
  returnGoods(
    actorId: string,
    supplierReturn: ReturnInput,
  ): Promise<{ id: string }>;
  receipts(
    actorId: string,
    scope: PropertyScope,
    purchaseOrderId?: string,
  ): Promise<GoodsReceipt[]>;
  returns(
    actorId: string,
    scope: PropertyScope,
    purchaseOrderId?: string,
  ): Promise<SupplierReturn[]>;

  recordInvoice(
    actorId: string,
    invoice: InvoiceInput,
  ): Promise<{ id: string }>;
  approveInvoice(
    actorId: string,
    invoiceId: string,
    reason?: string,
  ): Promise<void>;
  disputeInvoice(
    actorId: string,
    invoiceId: string,
    reason: string,
  ): Promise<void>;
  voidInvoice(
    actorId: string,
    invoiceId: string,
    reason: string,
  ): Promise<void>;
  bookInvoiceToPayables(
    actorId: string,
    invoiceId: string,
  ): Promise<{ billId: string }>;
  invoices(
    actorId: string,
    scope: PropertyScope,
    filter?: { matchStatus?: MatchStatus; purchaseOrderId?: string },
  ): Promise<SupplierInvoice[]>;

  access(actorId: string, organizationId: string): Promise<ProcurementAccess>;
}

export type { ProcurementDeps };

function scopeOf(scope: PropertyScope) {
  return { organizationId: scope.organizationId, scopeId: scope.propertyId };
}

export function createPropertyProcurement(
  deps: ProcurementDeps,
): PropertyProcurement {
  const procurement: ProcurementModule = createProcurementModule(deps);

  return {
    createSupplier: (actor, input) => procurement.createSupplier(actor, input),
    updateSupplier: (actor, id, changes) =>
      procurement.updateSupplier(actor, id, changes),
    suppliers: (actor, organizationId, includeInactive) =>
      procurement.listSuppliers(actor, { organizationId, includeInactive }),
    setApprovalThreshold: (actor, organizationId, currency, below) =>
      procurement.setApprovalThreshold(actor, organizationId, currency, below),
    approvalRules: (actor, organizationId) =>
      procurement.listApprovalRules(actor, organizationId),

    raiseRequisition: (actor, scope, requisition) =>
      procurement.createRequisition(actor, {
        ...scopeOf(scope),
        ...requisition,
      }),
    submitRequisition: (actor, id) => procurement.submitRequisition(actor, id),
    decideRequisition: (actor, id, decision) =>
      procurement.decideRequisition(actor, id, decision),
    convertRequisition: (actor, id, supplierId, expectedOn) =>
      procurement.convertRequisition(actor, id, supplierId, expectedOn),
    requisitions: (actor, scope, status) =>
      procurement.listRequisitions(actor, { ...scopeOf(scope), status }),

    createOrder: (actor, scope, order) =>
      procurement.createPurchaseOrder(actor, { ...scopeOf(scope), ...order }),
    submitOrder: (actor, id) => procurement.submitPurchaseOrder(actor, id),
    approveOrder: (actor, id) => procurement.approvePurchaseOrder(actor, id),
    cancelOrder: (actor, id, reason) =>
      procurement.cancelPurchaseOrder(actor, id, reason),
    closeOrder: (actor, id, reason) =>
      procurement.closePurchaseOrder(actor, id, reason),
    orders: (actor, scope, filter) =>
      procurement.listPurchaseOrders(actor, { ...scopeOf(scope), ...filter }),

    receiveGoods: (actor, receipt) =>
      procurement.postGoodsReceipt(actor, receipt),
    returnGoods: (actor, supplierReturn) =>
      procurement.postSupplierReturn(actor, supplierReturn),
    receipts: (actor, scope, purchaseOrderId) =>
      procurement.listGoodsReceipts(actor, {
        ...scopeOf(scope),
        purchaseOrderId,
      }),
    returns: (actor, scope, purchaseOrderId) =>
      procurement.listSupplierReturns(actor, {
        ...scopeOf(scope),
        purchaseOrderId,
      }),

    recordInvoice: (actor, invoice) =>
      procurement.recordSupplierInvoice(actor, invoice),
    approveInvoice: (actor, id, reason) =>
      procurement.approveSupplierInvoice(actor, id, reason),
    disputeInvoice: (actor, id, reason) =>
      procurement.disputeSupplierInvoice(actor, id, reason),
    voidInvoice: (actor, id, reason) =>
      procurement.voidSupplierInvoice(actor, id, reason),
    bookInvoiceToPayables: (actor, id) =>
      procurement.bookInvoiceToPayables(actor, id),
    invoices: (actor, scope, filter) =>
      procurement.listSupplierInvoices(actor, { ...scopeOf(scope), ...filter }),

    access: (actor, organizationId) =>
      procurement.getAccess(actor, organizationId),
  };
}
