import type {
  InvoiceInput,
  NewPurchaseOrder,
  NewRequisition,
  NewSupplier,
  ReceiptInput,
  ReturnInput,
  SupplierChanges,
  PurchaseOrderStatus,
} from "./contracts";
import { LIMITS } from "./contracts";
import {
  basisPoints,
  currency,
  idempotencyKey,
  isoDate,
  lineCount,
  minor,
  optionalDate,
  optionalNote,
  optionalReason,
  optionalText,
  paymentTerms,
  quantityMilli,
  reason,
  supplierCode,
  supplierStatus,
  text,
  uuid,
} from "./input";
import type { ProcurementClient } from "./ports";
import { refusalOf } from "./refusals";

/**
 * The commands, each inside a transaction the caller owns.
 *
 * A host that must make a procurement act part of something else opens one
 * request context, calls these in it and commits them together. The `Within`
 * form is the only form here: the module opens a transaction of its own only
 * for a screen, in `module.ts`.
 *
 * Every function is one database function and nothing else. The gates, the
 * stock movements a receipt makes, the audit record and the outbox event are
 * the database's, so there is no way to call these that skips one.
 */

async function one<T>(
  tx: ProcurementClient,
  sql: string,
  ...values: unknown[]
) {
  try {
    const rows = await tx.$queryRawUnsafe<T[]>(sql, ...values);
    const [row] = rows;
    if (row === undefined) throw new Error("a command returned no row");
    return row;
  } catch (error: unknown) {
    throw refusalOf(error);
  }
}

/** A command that answers nothing: Prisma cannot read a `void` column back. */
async function run(tx: ProcurementClient, sql: string, ...values: unknown[]) {
  try {
    await tx.$executeRawUnsafe(sql, ...values);
  } catch (error: unknown) {
    throw refusalOf(error);
  }
}

export async function createSupplierWithin(
  tx: ProcurementClient,
  input: NewSupplier,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_create_supplier(
       $1::uuid, $2, $3, $4, $5, $6, $7, $8::int, $9) as id`,
    uuid(input.organizationId, "organizationId"),
    supplierCode(input.code),
    text(input.name, "name", LIMITS.name.max),
    optionalText(input.taxId, "taxId", LIMITS.taxId.max),
    optionalText(input.contactName, "contactName", LIMITS.contact.max),
    optionalText(input.email, "email", LIMITS.email.max),
    optionalText(input.phone, "phone", LIMITS.phone.max),
    paymentTerms(input.paymentTermsDays ?? 30),
    currency(input.defaultCurrency ?? "TRY"),
  );
  return { id: row.id };
}

export async function updateSupplierWithin(
  tx: ProcurementClient,
  supplierId: string,
  changes: SupplierChanges,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_update_supplier(
       $1::uuid, $2, $3, $4, $5, $6, $7::int, $8)`,
    uuid(supplierId, "supplierId"),
    changes.name === undefined
      ? null
      : text(changes.name, "name", LIMITS.name.max),
    optionalText(changes.taxId, "taxId", LIMITS.taxId.max),
    optionalText(changes.contactName, "contactName", LIMITS.contact.max),
    optionalText(changes.email, "email", LIMITS.email.max),
    optionalText(changes.phone, "phone", LIMITS.phone.max),
    changes.paymentTermsDays === undefined
      ? null
      : paymentTerms(changes.paymentTermsDays),
    changes.status === undefined ? null : supplierStatus(changes.status),
  );
}

export async function setApprovalThresholdWithin(
  tx: ProcurementClient,
  organizationId: string,
  currencyCode: string,
  autoApproveBelowMinor: number,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_set_approval_threshold($1::uuid, $2, $3::bigint)`,
    uuid(organizationId, "organizationId"),
    currency(currencyCode),
    minor(
      autoApproveBelowMinor,
      "autoApproveBelowMinor",
      1_000_000_000_000_000,
    ),
  );
}

export async function createRequisitionWithin(
  tx: ProcurementClient,
  input: NewRequisition,
): Promise<{ id: string }> {
  const lines = lineCount(input.lines).map((line, index) => ({
    itemId:
      line.itemId === undefined
        ? undefined
        : uuid(line.itemId, `lines[${index}].itemId`),
    description: optionalText(
      line.description,
      `lines[${index}].description`,
      LIMITS.description.max,
    ),
    quantityMilli: quantityMilli(
      line.quantityMilli,
      `lines[${index}].quantityMilli`,
    ),
    estimatedUnitPriceMinor: minor(
      line.estimatedUnitPriceMinor ?? 0,
      `lines[${index}].estimatedUnitPriceMinor`,
      LIMITS.unitPriceMinor.max,
    ),
  }));
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_create_requisition(
       $1::uuid, $2::uuid, $3, $4::date, $5, $6::jsonb) as id`,
    uuid(input.organizationId, "organizationId"),
    uuid(input.scopeId, "scopeId"),
    currency(input.currency),
    optionalDate(input.neededBy, "neededBy"),
    optionalNote(input.notes),
    JSON.stringify(lines),
  );
  return { id: row.id };
}

export async function submitRequisitionWithin(
  tx: ProcurementClient,
  requisitionId: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_submit_requisition($1::uuid)`,
    uuid(requisitionId, "requisitionId"),
  );
}

export async function decideRequisitionWithin(
  tx: ProcurementClient,
  requisitionId: string,
  decision:
    | { approve: true; reason?: string | undefined }
    | {
        approve: false;
        reason: string;
      },
): Promise<void> {
  await run(
    tx,
    `select app.procurement_decide_requisition($1::uuid, $2::boolean, $3)`,
    uuid(requisitionId, "requisitionId"),
    decision.approve,
    decision.approve
      ? optionalReason(decision.reason)
      : reason(decision.reason),
  );
}

export async function convertRequisitionWithin(
  tx: ProcurementClient,
  requisitionId: string,
  supplierId: string,
  expectedOn?: string,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_convert_requisition($1::uuid, $2::uuid, $3::date) as id`,
    uuid(requisitionId, "requisitionId"),
    uuid(supplierId, "supplierId"),
    optionalDate(expectedOn, "expectedOn"),
  );
  return { id: row.id };
}

export async function createPurchaseOrderWithin(
  tx: ProcurementClient,
  input: NewPurchaseOrder,
): Promise<{ id: string }> {
  const lines = lineCount(input.lines).map((line, index) => ({
    itemId: uuid(line.itemId, `lines[${index}].itemId`),
    description: optionalText(
      line.description,
      `lines[${index}].description`,
      LIMITS.description.max,
    ),
    quantityMilli: quantityMilli(
      line.quantityMilli,
      `lines[${index}].quantityMilli`,
    ),
    unitPriceMinor: minor(
      line.unitPriceMinor,
      `lines[${index}].unitPriceMinor`,
      LIMITS.unitPriceMinor.max,
    ),
    taxBps: basisPoints(
      line.taxBps ?? 0,
      `lines[${index}].taxBps`,
      LIMITS.taxBps.max,
    ),
    toleranceBps: basisPoints(
      line.toleranceBps ?? 0,
      `lines[${index}].toleranceBps`,
      LIMITS.toleranceBps.max,
    ),
  }));
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_create_purchase_order(
       $1::uuid, $2::uuid, $3::uuid, $4, $5::date, $6, $7::jsonb) as id`,
    uuid(input.organizationId, "organizationId"),
    uuid(input.scopeId, "scopeId"),
    uuid(input.supplierId, "supplierId"),
    currency(input.currency),
    optionalDate(input.expectedOn, "expectedOn"),
    optionalNote(input.notes),
    JSON.stringify(lines),
  );
  return { id: row.id };
}

/** Says where the order went: approved on the spot, or waiting for an approver. */
export async function submitPurchaseOrderWithin(
  tx: ProcurementClient,
  purchaseOrderId: string,
): Promise<{
  status: Extract<PurchaseOrderStatus, "approved" | "pending_approval">;
}> {
  const row = await one<{ status: "approved" | "pending_approval" }>(
    tx,
    `select app.procurement_submit_purchase_order($1::uuid) as status`,
    uuid(purchaseOrderId, "purchaseOrderId"),
  );
  return { status: row.status };
}

export async function approvePurchaseOrderWithin(
  tx: ProcurementClient,
  purchaseOrderId: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_approve_purchase_order($1::uuid)`,
    uuid(purchaseOrderId, "purchaseOrderId"),
  );
}

export async function cancelPurchaseOrderWithin(
  tx: ProcurementClient,
  purchaseOrderId: string,
  why: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_cancel_purchase_order($1::uuid, $2)`,
    uuid(purchaseOrderId, "purchaseOrderId"),
    reason(why),
  );
}

export async function closePurchaseOrderWithin(
  tx: ProcurementClient,
  purchaseOrderId: string,
  why?: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_close_purchase_order($1::uuid, $2)`,
    uuid(purchaseOrderId, "purchaseOrderId"),
    optionalReason(why),
  );
}

function documentLines(
  lines: ReceiptInput["lines"],
): { purchaseOrderLineId: string; quantityMilli: number }[] {
  return lineCount(lines).map((line, index) => ({
    purchaseOrderLineId: uuid(
      line.purchaseOrderLineId,
      `lines[${index}].purchaseOrderLineId`,
    ),
    quantityMilli: quantityMilli(
      line.quantityMilli,
      `lines[${index}].quantityMilli`,
    ),
  }));
}

/**
 * Books goods in against an approved order: the receipt, the stock it puts on
 * the shelf and the order's new state are one transaction, so a refusal at any
 * line leaves nothing behind.
 */
export async function postGoodsReceiptWithin(
  tx: ProcurementClient,
  input: ReceiptInput,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_post_goods_receipt(
       $1::uuid, $2::uuid, $3, $4::jsonb, $5) as id`,
    uuid(input.purchaseOrderId, "purchaseOrderId"),
    uuid(input.locationId, "locationId"),
    optionalText(input.deliveryNote, "deliveryNote", LIMITS.deliveryNote.max),
    JSON.stringify(documentLines(input.lines)),
    idempotencyKey(input.idempotencyKey),
  );
  return { id: row.id };
}

export async function postSupplierReturnWithin(
  tx: ProcurementClient,
  input: ReturnInput,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_post_supplier_return(
       $1::uuid, $2::uuid, $3, $4::jsonb, $5) as id`,
    uuid(input.purchaseOrderId, "purchaseOrderId"),
    uuid(input.locationId, "locationId"),
    reason(input.reason),
    JSON.stringify(documentLines(input.lines)),
    idempotencyKey(input.idempotencyKey),
  );
  return { id: row.id };
}

export async function recordSupplierInvoiceWithin(
  tx: ProcurementClient,
  input: InvoiceInput,
): Promise<{ id: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_record_supplier_invoice(
       $1::uuid, $2, $3::date, $4::bigint, $5::bigint) as id`,
    uuid(input.purchaseOrderId, "purchaseOrderId"),
    text(input.invoiceNumber, "invoiceNumber", LIMITS.invoiceNumber.max),
    isoDate(input.invoiceDate, "invoiceDate"),
    minor(input.subtotalMinor, "subtotalMinor", 1_000_000_000_000_000),
    minor(input.taxMinor, "taxMinor", 1_000_000_000_000_000),
  );
  return { id: row.id };
}

/** An invoice with a variance is approved with a reason; an exact match needs none. */
export async function approveSupplierInvoiceWithin(
  tx: ProcurementClient,
  invoiceId: string,
  why?: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_approve_supplier_invoice($1::uuid, $2)`,
    uuid(invoiceId, "invoiceId"),
    optionalReason(why),
  );
}

export async function disputeSupplierInvoiceWithin(
  tx: ProcurementClient,
  invoiceId: string,
  why: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_dispute_supplier_invoice($1::uuid, $2)`,
    uuid(invoiceId, "invoiceId"),
    reason(why),
  );
}

export async function voidSupplierInvoiceWithin(
  tx: ProcurementClient,
  invoiceId: string,
  why: string,
): Promise<void> {
  await run(
    tx,
    `select app.procurement_void_supplier_invoice($1::uuid, $2)`,
    uuid(invoiceId, "invoiceId"),
    reason(why),
  );
}

/** Hands an approved invoice to the payables subledger as a bill, once. */
export async function bookInvoiceToPayablesWithin(
  tx: ProcurementClient,
  invoiceId: string,
): Promise<{ billId: string }> {
  const row = await one<{ id: string }>(
    tx,
    `select app.procurement_book_invoice_to_ap($1::uuid) as id`,
    uuid(invoiceId, "invoiceId"),
  );
  return { billId: row.id };
}
