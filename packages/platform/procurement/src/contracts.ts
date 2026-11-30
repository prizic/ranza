/**
 * What the procurement module says about itself.
 *
 * Quantities are whole milli-units of an item's unit of measure: 1.5 kg is 1500
 * and 2 pieces is 2000. Money is whole minor units of the document's currency,
 * and a price is per whole unit of measure (so 3.00 a kilogram is 300). Nothing
 * here is a float, and the database refuses one: every figure is a bigint there.
 *
 * A scope is the place goods are bought for and received at. The module does
 * not know what one is; the host does, and says so in its adapter.
 */

export const SUPPLIER_STATUSES = ["active", "suspended", "archived"] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number];

export const REQUISITION_STATUSES = [
  "draft",
  "submitted",
  "approved",
  "rejected",
  "converted",
] as const;
export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

export const PURCHASE_ORDER_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "partially_received",
  "received",
  "closed",
  "cancelled",
] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const MATCH_STATUSES = [
  "matched",
  "variance_pending_approval",
  "approved_for_payment",
  "disputed",
  "voided",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/** The events this module publishes to the outbox. */
export const PROCUREMENT_EVENTS = {
  requisitionSubmitted: "procurement.requisition_submitted",
  requisitionApproved: "procurement.requisition_approved",
  requisitionRejected: "procurement.requisition_rejected",
  purchaseOrderSubmitted: "procurement.purchase_order_submitted",
  purchaseOrderApproved: "procurement.purchase_order_approved",
  purchaseOrderCancelled: "procurement.purchase_order_cancelled",
  purchaseOrderClosed: "procurement.purchase_order_closed",
  goodsReceived: "procurement.goods_received",
  goodsReturned: "procurement.goods_returned",
  invoiceRecorded: "procurement.invoice_recorded",
  invoiceApproved: "procurement.invoice_approved",
  invoiceDisputed: "procurement.invoice_disputed",
} as const;

/** Bounds, shared by the commands and by whoever draws a form for them. */
export const LIMITS = {
  code: { max: 32 },
  name: { max: 200 },
  contact: { max: 200 },
  email: { max: 254 },
  phone: { max: 64 },
  taxId: { max: 64 },
  description: { max: 300 },
  invoiceNumber: { max: 64 },
  deliveryNote: { max: 120 },
  reason: { min: 3, max: 500 },
  note: { max: 500 },
  idempotencyKey: { max: 200 },
  paymentTermsDays: { max: 365 },
  lines: { min: 1, max: 200 },
  quantityMilli: { max: 10_000_000_000 },
  unitPriceMinor: { max: 1_000_000_000_000 },
  taxBps: { max: 10_000 },
  toleranceBps: { max: 5_000 },
  /** The newest of each document a screen draws. */
  listed: 200,
} as const;

export interface ProcurementScope {
  organizationId: string;
  scopeId: string;
}

export interface SupplierSummary {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  taxId: string | null;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  paymentTermsDays: number;
  defaultCurrency: string;
  status: SupplierStatus;
  createdAt: Date;
}

export interface NewSupplier {
  organizationId: string;
  code: string;
  name: string;
  taxId?: string | undefined;
  contactName?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
  paymentTermsDays?: number | undefined;
  defaultCurrency?: string | undefined;
}

export interface SupplierChanges {
  name?: string | undefined;
  taxId?: string | undefined;
  contactName?: string | undefined;
  email?: string | undefined;
  phone?: string | undefined;
  paymentTermsDays?: number | undefined;
  status?: SupplierStatus | undefined;
}

export interface ApprovalRule {
  currency: string;
  autoApproveBelowMinor: number;
  updatedAt: Date;
}

export interface RequisitionLineInput {
  /** Absent for something not yet in the catalogue; it cannot be ordered until it has one. */
  itemId?: string | undefined;
  description?: string | undefined;
  quantityMilli: number;
  estimatedUnitPriceMinor?: number | undefined;
}

export interface NewRequisition extends ProcurementScope {
  currency: string;
  neededBy?: string | undefined;
  notes?: string | undefined;
  lines: RequisitionLineInput[];
}

export interface RequisitionLine {
  id: string;
  lineNumber: number;
  itemId: string | null;
  sku: string | null;
  description: string;
  quantityMilli: number;
  estimatedUnitPriceMinor: number;
}

export interface RequisitionSummary {
  id: string;
  organizationId: string;
  scopeId: string;
  requisitionNumber: string;
  currency: string;
  status: RequisitionStatus;
  requestedBy: string;
  requestedByEmail: string | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  decisionReason: string | null;
  neededBy: string | null;
  notes: string | null;
  createdAt: Date;
  lines: RequisitionLine[];
}

export interface OrderLineInput {
  itemId: string;
  description?: string | undefined;
  quantityMilli: number;
  unitPriceMinor: number;
  taxBps?: number | undefined;
  /** How far past the ordered quantity a delivery may run, in basis points. */
  toleranceBps?: number | undefined;
}

export interface NewPurchaseOrder extends ProcurementScope {
  supplierId: string;
  currency: string;
  expectedOn?: string | undefined;
  notes?: string | undefined;
  lines: OrderLineInput[];
}

export interface PurchaseOrderLine {
  id: string;
  lineNumber: number;
  itemId: string;
  sku: string | null;
  itemName: string | null;
  uom: string | null;
  description: string;
  orderedQtyMilli: number;
  receivedQtyMilli: number;
  returnedQtyMilli: number;
  unitPriceMinor: number;
  taxBps: number;
  overReceiptToleranceBps: number;
}

export interface PurchaseOrderSummary {
  id: string;
  organizationId: string;
  scopeId: string;
  supplierId: string;
  supplierCode: string | null;
  supplierName: string | null;
  requisitionId: string | null;
  poNumber: string;
  currency: string;
  status: PurchaseOrderStatus;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  expectedOn: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: Date;
  approvedBy: string | null;
  approvedAt: Date | null;
  autoApproved: boolean;
  cancelReason: string | null;
  lines: PurchaseOrderLine[];
}

export interface ReceiptLineInput {
  purchaseOrderLineId: string;
  quantityMilli: number;
}

export interface ReceiptInput {
  purchaseOrderId: string;
  locationId: string;
  deliveryNote?: string | undefined;
  lines: ReceiptLineInput[];
  /** A retry of the same request finds the receipt it already made. */
  idempotencyKey?: string | undefined;
}

export interface ReturnInput {
  purchaseOrderId: string;
  locationId: string;
  reason: string;
  lines: ReceiptLineInput[];
  idempotencyKey?: string | undefined;
}

export interface GoodsReceiptLine {
  purchaseOrderLineId: string;
  itemId: string;
  sku: string | null;
  itemName: string | null;
  quantityMilli: number;
  unitCostMinor: number;
  inventoryMovementId: string;
}

export interface GoodsReceipt {
  id: string;
  scopeId: string;
  purchaseOrderId: string;
  poNumber: string;
  receiptNumber: string;
  locationId: string;
  locationCode: string | null;
  deliveryNoteRef: string | null;
  receivedBy: string;
  receivedByEmail: string | null;
  receivedAt: Date;
  lines: GoodsReceiptLine[];
}

export interface SupplierReturn {
  id: string;
  scopeId: string;
  purchaseOrderId: string;
  poNumber: string;
  returnNumber: string;
  locationId: string;
  locationCode: string | null;
  reason: string;
  returnedBy: string;
  returnedByEmail: string | null;
  returnedAt: Date;
  lines: GoodsReceiptLine[];
}

export interface InvoiceInput {
  purchaseOrderId: string;
  invoiceNumber: string;
  /** The date on the invoice, as YYYY-MM-DD. */
  invoiceDate: string;
  subtotalMinor: number;
  taxMinor: number;
}

export interface SupplierInvoice {
  id: string;
  scopeId: string;
  supplierId: string;
  supplierName: string | null;
  purchaseOrderId: string;
  poNumber: string;
  invoiceNumber: string;
  invoiceDate: string;
  currency: string;
  invoicedSubtotalMinor: number;
  invoicedTaxMinor: number;
  invoicedTotalMinor: number;
  poSubtotalMinor: number;
  poTotalMinor: number;
  receivedValueMinor: number;
  expectedTaxMinor: number;
  varianceMinor: number;
  taxVarianceMinor: number;
  matchStatus: MatchStatus;
  apBillId: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  approvalReason: string | null;
  statusReason: string | null;
  createdAt: Date;
}

/** What the caller may do, for drawing. The commands decide again when they run. */
export interface ProcurementAccess {
  mayView: boolean;
  mayManage: boolean;
  mayApprove: boolean;
  mayReceive: boolean;
}

/** Something typed is outside what the module accepts. `field` names it when it can. */
export class ProcurementInputError extends Error {
  readonly field: string | undefined;
  constructor(message: string, field?: string) {
    super(message);
    this.name = "ProcurementInputError";
    this.field = field;
  }
}

/**
 * Why the database refused a command. One class and a reason, so a screen can
 * word each in the reader's language without matching on messages.
 */
export const REFUSAL_REASONS = [
  /** Permission, reach, entitlement, capability or Subscription: said alike. */
  "not_permitted",
  /** A line would receive more than it ordered. */
  "over_receipt",
  "key_reused",
  /** The document is not in a state that allows this. */
  "wrong_state",
  /** A line is not on the document, is repeated, or there are none. */
  "bad_lines",
  /** A return is bigger than what was received and not yet returned. */
  "over_return",
  /** The supplier, the item or the location is no longer in use. */
  "retired",
  /** A requisition line has no item, so it cannot be ordered. */
  "item_missing",
  /** A variance is approved with a reason. */
  "reason_required",
  /** An item is bought in its own currency. */
  "currency_mismatch",
  /** Inventory's own stock guard: that stock is no longer there to send back. */
  "insufficient_stock",
  /** A code, a supplier's invoice number, or a bill already booked. */
  "duplicate",
] as const;
export type RefusalReason = (typeof REFUSAL_REASONS)[number];

export class ProcurementRefusedError extends Error {
  readonly reason: RefusalReason;
  constructor(reason: RefusalReason, options?: { cause?: unknown }) {
    super(`procurement refused: ${reason}`, options);
    this.name = "ProcurementRefusedError";
    this.reason = reason;
  }
}
