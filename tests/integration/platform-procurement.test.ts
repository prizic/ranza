/**
 * Procurement end to end through the module's own API, against the live stock
 * ledger, and the two things a single session cannot show (ADR 0076).
 *
 * The pgTAP suite proves who may write what and what each command writes. It
 * runs in one session, so it cannot show what only a second connection can: two
 * receipts racing for the last of an order end with one posting and one
 * refusal, a retry racing itself is one receipt, and two invoices recorded
 * together are not both matched against the same goods.
 *
 * The first block is the whole journey a buyer walks: a requisition becomes an
 * order, the order is approved, the goods arrive and are on the shelf, some go
 * back, and the supplier's invoice is matched and handed to payables.
 *
 * Stock and receipts are never deleted, so every run makes its own supplier,
 * items and locations (stamped) and asserts on those alone.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  createInventoryModule,
  type InventoryModule,
} from "../../packages/platform/inventory/src";
import {
  createProcurementModule,
  ProcurementInputError,
  ProcurementRefusedError,
  type ProcurementModule,
} from "../../packages/platform/procurement/src";

const ORG = "e9100002-0000-4000-8000-000000000001";
const PROPERTY = "e9100004-0000-4000-8000-000000000001";
const OWNER = "e9100001-0000-4000-8000-000000000001";
const FRONT_DESK = "e9100001-0000-4000-8000-000000000002";
const STAMP = Date.now().toString(36).toUpperCase();
const TODAY = new Date().toISOString().slice(0, 10);

const owner = createPrismaClient(process.env.DIRECT_URL!);
const app = createPrismaClient(process.env.DATABASE_URL!);
const inventory: InventoryModule = createInventoryModule({ db: app });
const procurement: ProcurementModule = createProcurementModule({ db: app });

async function ownerNumber(sql: string, ...values: unknown[]): Promise<number> {
  const [row] = await owner.$queryRawUnsafe<{ n: bigint }[]>(sql, ...values);
  return Number(row?.n ?? 0);
}

async function onHand(itemId: string, locationId: string): Promise<number> {
  return ownerNumber(
    `select coalesce(sum(delta_milli), 0)::bigint as n
       from inventory.movements where item_id = $1::uuid and location_id = $2::uuid`,
    itemId,
    locationId,
  );
}

async function refusalOf(attempt: Promise<unknown>) {
  try {
    await attempt;
  } catch (error: unknown) {
    return error;
  }
  return null;
}

async function newItem(tag: string) {
  return (
    await inventory.createItem(OWNER, {
      organizationId: ORG,
      sku: `${tag}-${STAMP}`,
      name: `${tag} ${STAMP}`,
      category: "Test",
      uom: "kg",
      defaultUnitCostMinor: 300,
      currency: "TRY",
    })
  ).id;
}

async function newLocation(tag: string) {
  return (
    await inventory.createLocation(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      code: `${tag}-${STAMP}`,
      name: `${tag} ${STAMP}`,
      locationType: "other",
    })
  ).id;
}

async function newSupplier(tag: string) {
  return (
    await procurement.createSupplier(OWNER, {
      organizationId: ORG,
      code: `${tag}-${STAMP}`,
      name: `${tag} supplier ${STAMP}`,
      paymentTermsDays: 14,
    })
  ).id;
}

/** An approved order for `quantityMilli` of one new item at 3.00 a kilogram. */
async function approvedOrder(tag: string, quantityMilli: number) {
  const item = await newItem(tag);
  const supplierId = await newSupplier(tag);
  const { id } = await procurement.createPurchaseOrder(OWNER, {
    organizationId: ORG,
    scopeId: PROPERTY,
    supplierId,
    currency: "TRY",
    lines: [{ itemId: item, quantityMilli, unitPriceMinor: 300, taxBps: 1000 }],
  });
  await procurement.submitPurchaseOrder(OWNER, id);
  await procurement.approvePurchaseOrder(OWNER, id);
  const [order] = await procurement.listPurchaseOrders(OWNER, {
    organizationId: ORG,
    scopeId: PROPERTY,
    purchaseOrderId: id,
  });
  expect(order?.status).toBe("approved");
  const line = order!.lines[0]!;
  return { id, item, supplierId, lineId: line.id };
}

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1,'procurement-owner@example.test'), ($2,'procurement-frontdesk@example.test')
     on conflict (id) do nothing`,
    OWNER,
    FRONT_DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1,'Procurement Integration Organization','active')
     on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status)
     select $1::uuid, 'active'
      where not exists (select 1 from public.subscriptions where organization_id = $1::uuid)`,
    ORG,
  );
  for (const moduleKey of ["procurement", "inventory", "billing_folios"]) {
    await owner.$executeRawUnsafe(
      `insert into public.entitlements (organization_id, module_key)
       select $1::uuid, $2
        where not exists (select 1 from public.entitlements
                           where organization_id = $1::uuid and module_key = $2)`,
      ORG,
      moduleKey,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency)
     values ($1,$2,'Procurement Integration Property','TRY')
     on conflict (id) do nothing`,
    PROPERTY,
    ORG,
  );
  for (const capability of ["procurement", "inventory", "finance"]) {
    await owner.$executeRawUnsafe(
      `insert into public.property_capabilities
         (property_id, organization_id, capability_key, enabled)
       select $1::uuid, $2::uuid, $3, true
        where not exists (select 1 from public.property_capabilities
                           where property_id = $1::uuid and capability_key = $3)`,
      PROPERTY,
      ORG,
      capability,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope)
     values ($1,$2,'owner','00000000-0000-0000-0000-000000000000','organization_wide'),
            ($1,$3,'front_desk','00000000-0000-0000-0000-000000000000','organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    OWNER,
    FRONT_DESK,
  );
  await owner.$executeRawUnsafe(
    `select finance.ensure_default_accounts($1::uuid)`,
    ORG,
  );
  // Every order waits for an approver, so the journey below meets the approval
  // step; the racing tests approve through the same path.
  await procurement.setApprovalThreshold(OWNER, ORG, "TRY", 0);
});

afterAll(async () => {
  await Promise.all([owner.$disconnect(), app.$disconnect()]);
});

describe("the journey from a requisition to a matched invoice", () => {
  it("walks a request to payables, and the stock follows", async () => {
    const item = await newItem("JOURNEY");
    const store = await newLocation("JOURNEY");
    const supplierId = await newSupplier("JOURNEY");

    const { id: requisitionId } = await procurement.createRequisition(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      currency: "TRY",
      neededBy: TODAY,
      notes: "Weekly dry goods",
      lines: [
        { itemId: item, quantityMilli: 100_000, estimatedUnitPriceMinor: 300 },
      ],
    });
    await procurement.submitRequisition(OWNER, requisitionId);
    await procurement.decideRequisition(OWNER, requisitionId, {
      approve: true,
      reason: "Approved for the weekend",
    });
    const { id: orderId } = await procurement.convertRequisition(
      OWNER,
      requisitionId,
      supplierId,
    );

    const [requisition] = await procurement.listRequisitions(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
    });
    expect(requisition?.id).toBe(requisitionId);
    expect(requisition?.status).toBe("converted");
    expect(requisition?.lines).toHaveLength(1);

    const submitted = await procurement.submitPurchaseOrder(OWNER, orderId);
    expect(submitted.status).toBe("pending_approval");
    await procurement.approvePurchaseOrder(OWNER, orderId);

    const [order] = await procurement.listPurchaseOrders(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      purchaseOrderId: orderId,
    });
    expect(order).toMatchObject({
      status: "approved",
      subtotalMinor: 30_000,
      taxMinor: 0,
      totalMinor: 30_000,
      autoApproved: false,
      supplierId,
    });
    const lineId = order!.lines[0]!.id;
    expect(order!.lines[0]).toMatchObject({
      itemId: item,
      orderedQtyMilli: 100_000,
      receivedQtyMilli: 0,
    });

    await procurement.postGoodsReceipt(OWNER, {
      purchaseOrderId: orderId,
      locationId: store,
      deliveryNote: "DN-1",
      lines: [{ purchaseOrderLineId: lineId, quantityMilli: 60_000 }],
    });
    expect(await onHand(item, store)).toBe(60_000);

    await procurement.postGoodsReceipt(OWNER, {
      purchaseOrderId: orderId,
      locationId: store,
      lines: [{ purchaseOrderLineId: lineId, quantityMilli: 40_000 }],
    });
    expect(await onHand(item, store)).toBe(100_000);

    const receipts = await procurement.listGoodsReceipts(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      purchaseOrderId: orderId,
    });
    expect(receipts).toHaveLength(2);
    expect(receipts.flatMap((receipt) => receipt.lines)).toHaveLength(2);
    expect(receipts[0]?.locationId).toBe(store);

    const supplierReturn = await procurement.postSupplierReturn(OWNER, {
      purchaseOrderId: orderId,
      locationId: store,
      reason: "Damaged sacks",
      lines: [{ purchaseOrderLineId: lineId, quantityMilli: 10_000 }],
    });
    expect(await onHand(item, store)).toBe(90_000);
    const returns = await procurement.listSupplierReturns(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      purchaseOrderId: orderId,
    });
    expect(returns.map((row) => row.id)).toEqual([supplierReturn.id]);

    // 90 kg at 3.00 is 270.00: the invoice for exactly that is matched.
    const { id: invoiceId } = await procurement.recordSupplierInvoice(OWNER, {
      purchaseOrderId: orderId,
      invoiceNumber: `INV-${STAMP}`,
      invoiceDate: TODAY,
      subtotalMinor: 27_000,
      taxMinor: 0,
    });
    const [matched] = await procurement.listSupplierInvoices(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      purchaseOrderId: orderId,
    });
    expect(matched).toMatchObject({
      id: invoiceId,
      matchStatus: "matched",
      poSubtotalMinor: 30_000,
      receivedValueMinor: 27_000,
      invoicedSubtotalMinor: 27_000,
      varianceMinor: 0,
    });

    await procurement.approveSupplierInvoice(OWNER, invoiceId);
    const { billId } = await procurement.bookInvoiceToPayables(
      OWNER,
      invoiceId,
    );
    expect(
      await ownerNumber(
        `select amount_minor::bigint as n from finance.ap_bills where id = $1::uuid`,
        billId,
      ),
    ).toBe(27_000);
    const [booked] = await procurement.listSupplierInvoices(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      matchStatus: "approved_for_payment",
      purchaseOrderId: orderId,
    });
    expect(booked?.apBillId).toBe(billId);
  });

  it("reads who may do what, for drawing", async () => {
    expect(await procurement.getAccess(OWNER, ORG)).toEqual({
      mayView: true,
      mayManage: true,
      mayApprove: true,
      mayReceive: true,
    });
    expect(await procurement.getAccess(FRONT_DESK, ORG)).toEqual({
      mayView: false,
      mayManage: false,
      mayApprove: false,
      mayReceive: false,
    });
  });

  it("answers a Staff Member without the permission with one refusal, and reads nothing", async () => {
    const refusal = await refusalOf(newSupplierAs(FRONT_DESK));
    expect(refusal).toBeInstanceOf(ProcurementRefusedError);
    expect((refusal as ProcurementRefusedError).reason).toBe("not_permitted");
    expect(
      await procurement.listSuppliers(FRONT_DESK, { organizationId: ORG }),
    ).toEqual([]);
    expect(
      await procurement.listPurchaseOrders(FRONT_DESK, {
        organizationId: ORG,
        scopeId: PROPERTY,
      }),
    ).toEqual([]);
  });

  it("refuses a fractional quantity before it reaches the database", async () => {
    const refusal = await refusalOf(
      procurement.createRequisition(OWNER, {
        organizationId: ORG,
        scopeId: PROPERTY,
        currency: "TRY",
        lines: [{ description: "Soap", quantityMilli: 1.5 }],
      }),
    );
    expect(refusal).toBeInstanceOf(ProcurementInputError);
    expect((refusal as ProcurementInputError).field).toBe(
      "lines[0].quantityMilli",
    );
  });

  it("refuses to send back stock that was already used", async () => {
    const order = await approvedOrder("USED", 10_000);
    const store = await newLocation("USED");
    await procurement.postGoodsReceipt(OWNER, {
      purchaseOrderId: order.id,
      locationId: store,
      lines: [{ purchaseOrderLineId: order.lineId, quantityMilli: 10_000 }],
    });
    await inventory.postIssue(OWNER, {
      scopeId: PROPERTY,
      itemId: order.item,
      locationId: store,
      quantityMilli: 9_000,
      reason: "Used in the kitchen",
    });

    const refusal = await refusalOf(
      procurement.postSupplierReturn(OWNER, {
        purchaseOrderId: order.id,
        locationId: store,
        reason: "Wrong grade",
        lines: [{ purchaseOrderLineId: order.lineId, quantityMilli: 5_000 }],
      }),
    );
    expect(refusal).toBeInstanceOf(ProcurementRefusedError);
    expect((refusal as ProcurementRefusedError).reason).toBe(
      "insufficient_stock",
    );
    expect(await onHand(order.item, store)).toBe(1_000);
  });
});

function newSupplierAs(actor: string) {
  return procurement.createSupplier(actor, {
    organizationId: ORG,
    code: `DENIED-${STAMP}`,
    name: "Denied",
  });
}

describe("two writers, one order", () => {
  it("lets one of two receipts racing for the last of an order post and refuses the other", async () => {
    const order = await approvedOrder("RACE", 100_000);
    const store = await newLocation("RACE");

    const results = await Promise.allSettled(
      [1, 2].map(() =>
        procurement.postGoodsReceipt(OWNER, {
          purchaseOrderId: order.id,
          locationId: store,
          lines: [{ purchaseOrderLineId: order.lineId, quantityMilli: 60_000 }],
        }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = results.filter((r) => r.status === "rejected");
    expect(refused).toHaveLength(1);
    const reason = (refused[0] as PromiseRejectedResult).reason;
    expect(reason).toBeInstanceOf(ProcurementRefusedError);
    expect((reason as ProcurementRefusedError).reason).toBe("over_receipt");
    expect(await onHand(order.item, store)).toBe(60_000);
  });

  it("posts a retry with the same key once, and both callers get the same receipt", async () => {
    const order = await approvedOrder("KEY", 100_000);
    const store = await newLocation("KEY");
    const key = `grn-${STAMP}-${order.id}`;
    const post = () =>
      procurement.postGoodsReceipt(OWNER, {
        purchaseOrderId: order.id,
        locationId: store,
        idempotencyKey: key,
        lines: [{ purchaseOrderLineId: order.lineId, quantityMilli: 30_000 }],
      });

    const [first, second] = await Promise.all([post(), post()]);

    expect(first.id).toBe(second.id);
    expect(
      await ownerNumber(
        `select count(*)::bigint as n from procurement.goods_receipts
          where organization_id = $1::uuid and idempotency_key = $2`,
        ORG,
        key,
      ),
    ).toBe(1);
    expect(await onHand(order.item, store)).toBe(30_000);
  });

  it("does not match two invoices recorded together against the same goods", async () => {
    const order = await approvedOrder("INVOICES", 100_000);
    const store = await newLocation("INVOICES");
    await procurement.postGoodsReceipt(OWNER, {
      purchaseOrderId: order.id,
      locationId: store,
      lines: [{ purchaseOrderLineId: order.lineId, quantityMilli: 100_000 }],
    });

    await Promise.all(
      ["A", "B"].map((suffix) =>
        procurement.recordSupplierInvoice(OWNER, {
          purchaseOrderId: order.id,
          invoiceNumber: `RACE-${suffix}-${STAMP}`,
          invoiceDate: TODAY,
          subtotalMinor: 30_000,
          taxMinor: 3_000,
        }),
      ),
    );

    const invoices = await procurement.listSupplierInvoices(OWNER, {
      organizationId: ORG,
      scopeId: PROPERTY,
      purchaseOrderId: order.id,
    });
    expect(invoices).toHaveLength(2);
    expect(invoices.map((invoice) => invoice.matchStatus).sort()).toEqual([
      "matched",
      "variance_pending_approval",
    ]);
    expect(
      invoices.reduce((sum, invoice) => sum + invoice.receivedValueMinor, 0),
    ).toBe(30_000);
  });
});
