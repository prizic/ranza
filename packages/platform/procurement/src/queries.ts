import {
  LIMITS,
  MATCH_STATUSES,
  ProcurementInputError,
  PURCHASE_ORDER_STATUSES,
  REQUISITION_STATUSES,
  type ApprovalRule,
  type GoodsReceipt,
  type GoodsReceiptLine,
  type MatchStatus,
  type ProcurementAccess,
  type PurchaseOrderLine,
  type PurchaseOrderStatus,
  type PurchaseOrderSummary,
  type RequisitionLine,
  type RequisitionStatus,
  type RequisitionSummary,
  type SupplierInvoice,
  type SupplierReturn,
  type SupplierStatus,
  type SupplierSummary,
} from "./contracts";
import { optionalUuid, uuid } from "./input";
import type { ProcurementClient } from "./ports";

/**
 * The reads. Each is bounded by a row-level policy that asks the caller's
 * gates, so what comes back is what the acting user may see and an empty answer
 * is what somebody without the permission gets, not an error. Nothing here
 * filters a second time: a check in application code would be the weaker of the
 * two while inviting somebody to trust it instead.
 *
 * bigint columns arrive as BigInt and are turned into numbers here. A figure
 * that does not fit a safe integer is refused rather than rounded, which is
 * what keeps "no float anywhere" true on this side of the wire too. A JSON
 * aggregate carries its numbers as JSON numbers; every one of them is bounded
 * by a constraint well inside the safe range.
 */

function whole(value: bigint | number | null, field: string): number {
  if (value === null) return 0;
  const converted = Number(value);
  if (!Number.isSafeInteger(converted)) {
    throw new ProcurementInputError(
      `${field} does not fit a safe integer`,
      field,
    );
  }
  return converted;
}

interface SupplierRow {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  tax_id: string | null;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  payment_terms_days: number;
  default_currency: string;
  status: SupplierStatus;
  created_at: Date;
}

export async function listSuppliersWithin(
  tx: ProcurementClient,
  query: { organizationId: string; includeInactive?: boolean | undefined },
): Promise<SupplierSummary[]> {
  const rows = await tx.$queryRawUnsafe<SupplierRow[]>(
    `select id, organization_id, code, name, tax_id, contact_name, email, phone,
            payment_terms_days, default_currency, status, created_at
       from procurement.suppliers
      where organization_id = $1::uuid
        and ($2::boolean or status = 'active')
      order by code`,
    uuid(query.organizationId, "organizationId"),
    query.includeInactive ?? false,
  );
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    code: row.code,
    name: row.name,
    taxId: row.tax_id,
    contactName: row.contact_name,
    email: row.email,
    phone: row.phone,
    paymentTermsDays: row.payment_terms_days,
    defaultCurrency: row.default_currency,
    status: row.status,
    createdAt: row.created_at,
  }));
}

export async function listApprovalRulesWithin(
  tx: ProcurementClient,
  organizationId: string,
): Promise<ApprovalRule[]> {
  const rows = await tx.$queryRawUnsafe<
    { currency: string; auto_approve_below_minor: bigint; updated_at: Date }[]
  >(
    `select currency, auto_approve_below_minor, updated_at
       from procurement.approval_rules
      where organization_id = $1::uuid
      order by currency`,
    uuid(organizationId, "organizationId"),
  );
  return rows.map((row) => ({
    currency: row.currency,
    autoApproveBelowMinor: whole(
      row.auto_approve_below_minor,
      "autoApproveBelowMinor",
    ),
    updatedAt: row.updated_at,
  }));
}

interface RequisitionRow {
  id: string;
  organization_id: string;
  scope_id: string;
  requisition_number: string;
  currency: string;
  status: RequisitionStatus;
  requested_by: string;
  requested_by_email: string | null;
  decided_by: string | null;
  decided_at: Date | null;
  decision_reason: string | null;
  needed_by: string | null;
  notes: string | null;
  created_at: Date;
  lines: RequisitionLine[];
}

export async function listRequisitionsWithin(
  tx: ProcurementClient,
  query: {
    organizationId: string;
    scopeId: string;
    status?: RequisitionStatus | undefined;
  },
): Promise<RequisitionSummary[]> {
  if (
    query.status !== undefined &&
    !REQUISITION_STATUSES.includes(query.status)
  ) {
    throw new ProcurementInputError("that status is not known", "status");
  }
  const rows = await tx.$queryRawUnsafe<RequisitionRow[]>(
    `select request.id, request.organization_id, request.scope_id,
            request.requisition_number, request.currency, request.status,
            request.requested_by, requester.email as requested_by_email,
            request.decided_by, request.decided_at, request.decision_reason,
            request.needed_by::text as needed_by, request.notes, request.created_at,
            coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id', line.id, 'lineNumber', line.line_number,
                       'itemId', line.item_id, 'sku', item.sku,
                       'description', line.description,
                       'quantityMilli', line.qty_milli,
                       'estimatedUnitPriceMinor', line.estimated_unit_price_minor)
                     order by line.line_number)
                from procurement.requisition_lines as line
                left join inventory.items as item
                  on item.organization_id = line.organization_id and item.id = line.item_id
               where line.requisition_id = request.id), '[]'::jsonb) as lines
       from procurement.requisitions as request
       left join public.users as requester on requester.id = request.requested_by
      where request.organization_id = $1::uuid
        and request.scope_id = $2::uuid
        and ($3::text is null or request.status = $3)
      order by request.created_at desc, request.id desc
      limit $4::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    query.status ?? null,
    LIMITS.listed,
  );
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    scopeId: row.scope_id,
    requisitionNumber: row.requisition_number,
    currency: row.currency,
    status: row.status,
    requestedBy: row.requested_by,
    requestedByEmail: row.requested_by_email,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    decisionReason: row.decision_reason,
    neededBy: row.needed_by,
    notes: row.notes,
    createdAt: row.created_at,
    lines: row.lines,
  }));
}

interface PurchaseOrderRow {
  id: string;
  organization_id: string;
  scope_id: string;
  supplier_id: string;
  supplier_code: string | null;
  supplier_name: string | null;
  requisition_id: string | null;
  po_number: string;
  currency: string;
  status: PurchaseOrderStatus;
  subtotal_minor: bigint;
  tax_minor: bigint;
  total_minor: bigint;
  expected_on: string | null;
  notes: string | null;
  created_by: string;
  created_at: Date;
  approved_by: string | null;
  approved_at: Date | null;
  auto_approved: boolean;
  cancel_reason: string | null;
  lines: PurchaseOrderLine[];
}

export async function listPurchaseOrdersWithin(
  tx: ProcurementClient,
  query: {
    organizationId: string;
    scopeId: string;
    status?: PurchaseOrderStatus | undefined;
    purchaseOrderId?: string | undefined;
  },
): Promise<PurchaseOrderSummary[]> {
  if (
    query.status !== undefined &&
    !PURCHASE_ORDER_STATUSES.includes(query.status)
  ) {
    throw new ProcurementInputError("that status is not known", "status");
  }
  const rows = await tx.$queryRawUnsafe<PurchaseOrderRow[]>(
    `select doc.id, doc.organization_id, doc.scope_id, doc.supplier_id,
            vendor.code as supplier_code, vendor.name as supplier_name,
            doc.requisition_id, doc.po_number, doc.currency, doc.status,
            doc.subtotal_minor, doc.tax_minor, doc.total_minor,
            doc.expected_on::text as expected_on, doc.notes, doc.created_by,
            doc.created_at, doc.approved_by, doc.approved_at, doc.auto_approved,
            doc.cancel_reason,
            coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id', line.id, 'lineNumber', line.line_number,
                       'itemId', line.item_id, 'sku', item.sku,
                       'itemName', item.name, 'uom', item.uom,
                       'description', line.description,
                       'orderedQtyMilli', line.ordered_qty_milli,
                       'receivedQtyMilli', line.received_qty_milli,
                       'returnedQtyMilli', line.returned_qty_milli,
                       'unitPriceMinor', line.unit_price_minor,
                       'taxBps', line.tax_bps,
                       'overReceiptToleranceBps', line.over_receipt_tolerance_bps)
                     order by line.line_number)
                from procurement.purchase_order_lines as line
                left join inventory.items as item
                  on item.organization_id = line.organization_id and item.id = line.item_id
               where line.purchase_order_id = doc.id), '[]'::jsonb) as lines
       from procurement.purchase_orders as doc
       left join procurement.suppliers as vendor
         on vendor.organization_id = doc.organization_id and vendor.id = doc.supplier_id
      where doc.organization_id = $1::uuid
        and doc.scope_id = $2::uuid
        and ($3::text is null or doc.status = $3)
        and ($4::uuid is null or doc.id = $4::uuid)
      order by doc.created_at desc, doc.id desc
      limit $5::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    query.status ?? null,
    optionalUuid(query.purchaseOrderId, "purchaseOrderId"),
    LIMITS.listed,
  );
  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    scopeId: row.scope_id,
    supplierId: row.supplier_id,
    supplierCode: row.supplier_code,
    supplierName: row.supplier_name,
    requisitionId: row.requisition_id,
    poNumber: row.po_number,
    currency: row.currency,
    status: row.status,
    subtotalMinor: whole(row.subtotal_minor, "subtotalMinor"),
    taxMinor: whole(row.tax_minor, "taxMinor"),
    totalMinor: whole(row.total_minor, "totalMinor"),
    expectedOn: row.expected_on,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    autoApproved: row.auto_approved,
    cancelReason: row.cancel_reason,
    lines: row.lines,
  }));
}

interface ReceiptRow {
  id: string;
  scope_id: string;
  purchase_order_id: string;
  po_number: string;
  document_number: string;
  location_id: string;
  location_code: string | null;
  note: string | null;
  actor_id: string;
  actor_email: string | null;
  happened_at: Date;
  lines: GoodsReceiptLine[];
}

export async function listGoodsReceiptsWithin(
  tx: ProcurementClient,
  query: {
    organizationId: string;
    scopeId: string;
    purchaseOrderId?: string | undefined;
  },
): Promise<GoodsReceipt[]> {
  const rows = await tx.$queryRawUnsafe<ReceiptRow[]>(
    `select receipt.id, receipt.scope_id, receipt.purchase_order_id,
            doc.po_number, receipt.receipt_number as document_number,
            receipt.location_id, place.code as location_code,
            receipt.delivery_note_ref as note, receipt.received_by as actor_id,
            actor.email as actor_email, receipt.received_at as happened_at,
            coalesce((
              select jsonb_agg(jsonb_build_object(
                       'purchaseOrderLineId', line.purchase_order_line_id,
                       'itemId', line.item_id, 'sku', item.sku,
                       'itemName', item.name,
                       'quantityMilli', line.received_qty_milli,
                       'unitCostMinor', line.unit_cost_minor,
                       'inventoryMovementId', line.inventory_movement_id)
                     order by item.sku)
                from procurement.goods_receipt_lines as line
                left join inventory.items as item
                  on item.organization_id = line.organization_id and item.id = line.item_id
               where line.goods_receipt_id = receipt.id), '[]'::jsonb) as lines
       from procurement.goods_receipts as receipt
       join procurement.purchase_orders as doc
         on doc.organization_id = receipt.organization_id and doc.id = receipt.purchase_order_id
       left join inventory.locations as place
         on place.organization_id = receipt.organization_id
        and place.scope_id = receipt.scope_id and place.id = receipt.location_id
       left join public.users as actor on actor.id = receipt.received_by
      where receipt.organization_id = $1::uuid
        and receipt.scope_id = $2::uuid
        and ($3::uuid is null or receipt.purchase_order_id = $3::uuid)
      order by receipt.received_at desc, receipt.id desc
      limit $4::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    optionalUuid(query.purchaseOrderId, "purchaseOrderId"),
    LIMITS.listed,
  );
  return rows.map((row) => ({
    id: row.id,
    scopeId: row.scope_id,
    purchaseOrderId: row.purchase_order_id,
    poNumber: row.po_number,
    receiptNumber: row.document_number,
    locationId: row.location_id,
    locationCode: row.location_code,
    deliveryNoteRef: row.note,
    receivedBy: row.actor_id,
    receivedByEmail: row.actor_email,
    receivedAt: row.happened_at,
    lines: row.lines,
  }));
}

interface ReturnRow extends Omit<ReceiptRow, "note"> {
  reason: string;
}

export async function listSupplierReturnsWithin(
  tx: ProcurementClient,
  query: {
    organizationId: string;
    scopeId: string;
    purchaseOrderId?: string | undefined;
  },
): Promise<SupplierReturn[]> {
  const rows = await tx.$queryRawUnsafe<ReturnRow[]>(
    `select sent.id, sent.scope_id, sent.purchase_order_id, doc.po_number,
            sent.return_number as document_number, sent.location_id,
            place.code as location_code, sent.reason,
            sent.returned_by as actor_id, actor.email as actor_email,
            sent.returned_at as happened_at,
            coalesce((
              select jsonb_agg(jsonb_build_object(
                       'purchaseOrderLineId', line.purchase_order_line_id,
                       'itemId', line.item_id, 'sku', item.sku,
                       'itemName', item.name,
                       'quantityMilli', line.returned_qty_milli,
                       'unitCostMinor', line.unit_cost_minor,
                       'inventoryMovementId', line.inventory_movement_id)
                     order by item.sku)
                from procurement.supplier_return_lines as line
                left join inventory.items as item
                  on item.organization_id = line.organization_id and item.id = line.item_id
               where line.supplier_return_id = sent.id), '[]'::jsonb) as lines
       from procurement.supplier_returns as sent
       join procurement.purchase_orders as doc
         on doc.organization_id = sent.organization_id and doc.id = sent.purchase_order_id
       left join inventory.locations as place
         on place.organization_id = sent.organization_id
        and place.scope_id = sent.scope_id and place.id = sent.location_id
       left join public.users as actor on actor.id = sent.returned_by
      where sent.organization_id = $1::uuid
        and sent.scope_id = $2::uuid
        and ($3::uuid is null or sent.purchase_order_id = $3::uuid)
      order by sent.returned_at desc, sent.id desc
      limit $4::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    optionalUuid(query.purchaseOrderId, "purchaseOrderId"),
    LIMITS.listed,
  );
  return rows.map((row) => ({
    id: row.id,
    scopeId: row.scope_id,
    purchaseOrderId: row.purchase_order_id,
    poNumber: row.po_number,
    returnNumber: row.document_number,
    locationId: row.location_id,
    locationCode: row.location_code,
    reason: row.reason,
    returnedBy: row.actor_id,
    returnedByEmail: row.actor_email,
    returnedAt: row.happened_at,
    lines: row.lines,
  }));
}

interface InvoiceRow {
  id: string;
  scope_id: string;
  supplier_id: string;
  supplier_name: string | null;
  purchase_order_id: string;
  po_number: string;
  invoice_number: string;
  invoice_date: string;
  currency: string;
  invoiced_subtotal_minor: bigint;
  invoiced_tax_minor: bigint;
  invoiced_total_minor: bigint;
  po_subtotal_minor: bigint;
  po_total_minor: bigint;
  received_value_minor: bigint;
  expected_tax_minor: bigint;
  variance_minor: bigint;
  tax_variance_minor: bigint;
  match_status: MatchStatus;
  ap_bill_id: string | null;
  approved_by: string | null;
  approved_at: Date | null;
  approval_reason: string | null;
  status_reason: string | null;
  created_at: Date;
}

export async function listSupplierInvoicesWithin(
  tx: ProcurementClient,
  query: {
    organizationId: string;
    scopeId: string;
    matchStatus?: MatchStatus | undefined;
    purchaseOrderId?: string | undefined;
  },
): Promise<SupplierInvoice[]> {
  if (
    query.matchStatus !== undefined &&
    !MATCH_STATUSES.includes(query.matchStatus)
  ) {
    throw new ProcurementInputError(
      "that match status is not known",
      "matchStatus",
    );
  }
  const rows = await tx.$queryRawUnsafe<InvoiceRow[]>(
    `select invoice.id, invoice.scope_id, invoice.supplier_id,
            vendor.name as supplier_name, invoice.purchase_order_id,
            doc.po_number, invoice.invoice_number,
            invoice.invoice_date::text as invoice_date, invoice.currency,
            invoice.invoiced_subtotal_minor, invoice.invoiced_tax_minor,
            invoice.invoiced_total_minor, invoice.po_subtotal_minor,
            invoice.po_total_minor, invoice.received_value_minor,
            invoice.expected_tax_minor, invoice.variance_minor,
            invoice.tax_variance_minor, invoice.match_status, invoice.ap_bill_id,
            invoice.approved_by, invoice.approved_at, invoice.approval_reason,
            invoice.status_reason, invoice.created_at
       from procurement.supplier_invoices as invoice
       join procurement.purchase_orders as doc
         on doc.organization_id = invoice.organization_id
        and doc.id = invoice.purchase_order_id
       left join procurement.suppliers as vendor
         on vendor.organization_id = invoice.organization_id
        and vendor.id = invoice.supplier_id
      where invoice.organization_id = $1::uuid
        and invoice.scope_id = $2::uuid
        and ($3::text is null or invoice.match_status = $3)
        and ($4::uuid is null or invoice.purchase_order_id = $4::uuid)
      order by invoice.created_at desc, invoice.id desc
      limit $5::int`,
    uuid(query.organizationId, "organizationId"),
    uuid(query.scopeId, "scopeId"),
    query.matchStatus ?? null,
    optionalUuid(query.purchaseOrderId, "purchaseOrderId"),
    LIMITS.listed,
  );
  return rows.map((row) => ({
    id: row.id,
    scopeId: row.scope_id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    purchaseOrderId: row.purchase_order_id,
    poNumber: row.po_number,
    invoiceNumber: row.invoice_number,
    invoiceDate: row.invoice_date,
    currency: row.currency,
    invoicedSubtotalMinor: whole(
      row.invoiced_subtotal_minor,
      "invoicedSubtotalMinor",
    ),
    invoicedTaxMinor: whole(row.invoiced_tax_minor, "invoicedTaxMinor"),
    invoicedTotalMinor: whole(row.invoiced_total_minor, "invoicedTotalMinor"),
    poSubtotalMinor: whole(row.po_subtotal_minor, "poSubtotalMinor"),
    poTotalMinor: whole(row.po_total_minor, "poTotalMinor"),
    receivedValueMinor: whole(row.received_value_minor, "receivedValueMinor"),
    expectedTaxMinor: whole(row.expected_tax_minor, "expectedTaxMinor"),
    varianceMinor: whole(row.variance_minor, "varianceMinor"),
    taxVarianceMinor: whole(row.tax_variance_minor, "taxVarianceMinor"),
    matchStatus: row.match_status,
    apBillId: row.ap_bill_id,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    approvalReason: row.approval_reason,
    statusReason: row.status_reason,
    createdAt: row.created_at,
  }));
}

/**
 * What the acting user may do in an Organization, for drawing. It asks the same
 * function the commands and the policies ask, so a screen the database allows
 * and a button the screen draws cannot disagree. The commands decide again when
 * they run.
 */
export async function getAccessWithin(
  tx: ProcurementClient,
  organizationId: string,
): Promise<ProcurementAccess> {
  const [row] = await tx.$queryRawUnsafe<
    {
      may_view: boolean;
      may_manage: boolean;
      may_approve: boolean;
      may_receive: boolean;
    }[]
  >(
    `select app.procurement_can_view($1::uuid) as may_view,
            app.has_organization_permission($1::uuid, 'procurement.manage') as may_manage,
            app.has_organization_permission($1::uuid, 'procurement.approve') as may_approve,
            app.has_organization_permission($1::uuid, 'procurement.receive') as may_receive`,
    uuid(organizationId, "organizationId"),
  );
  return {
    mayView: row?.may_view ?? false,
    mayManage: row?.may_manage ?? false,
    mayApprove: row?.may_approve ?? false,
    mayReceive: row?.may_receive ?? false,
  };
}
