# @ranza/platform-procurement

What is bought, from whom, what arrived and what was billed. A reusable module:
it knows a supplier, an item, a location, a scope and a quantity, and cannot say
what a Property, a kitchen or a room is.

## The path an order takes

```text
requisition ──approve──▶ purchase order ──approve──▶ goods receipt ──▶ stock
 (draft, submitted)       (draft, pending,           (append-only)      (inventory
                           approved, received)                           ledger)
                                   │                       │
                                   └──── supplier invoice ◀┘   matched three ways:
                                         order vs received vs invoiced
```

Every step is a command a gated Staff Member runs; none is a table write. A
Staff Member holds `procurement.manage` to raise and submit, `procurement.approve`
to decide what needs a second person and to set the threshold, and
`procurement.receive` to book goods in and send them back; `procurement.view`
only reads.

## Receiving is stock

A goods receipt does not _tell_ inventory something happened. One database
function validates the order is approved, refuses a line that would receive more
than it ordered (plus a tolerance the order itself named), writes the receipt,
writes one real inventory `receipt` movement per line through inventory's own
command, links each receipt line to the movement it made, moves the order to
partially received or received, and publishes `procurement.goods_received` -
in one transaction. If any line is refused, nothing was written.

A supplier return is the same in reverse (`return_out` movements) and goes
through inventory's stock guard, so goods that were already used cannot be sent
back.

Because the movement is inventory's, the receiver needs `inventory.manage` and
the inventory capability too ([ADR 0076](../../../docs/adr/0076-platform-procurement-goods-receiving-and-three-way-match.md)).

## Contract

```ts
const procurement = createProcurementModule({ db }); // db connects as ranza_app

const { id: orderId } = await procurement.createPurchaseOrder(actorId, {
  organizationId,
  scopeId,
  supplierId,
  currency: "TRY",
  lines: [
    { itemId, quantityMilli: 100_000, unitPriceMinor: 300, taxBps: 1000 },
  ],
});
await procurement.submitPurchaseOrder(actorId, orderId); // approved, or pending
await procurement.postGoodsReceipt(actorId, {
  purchaseOrderId: orderId,
  locationId,
  deliveryNote: "DN-4711",
  lines: [{ purchaseOrderLineId, quantityMilli: 60_000 }],
  idempotencyKey: "grn:dn-4711", // a retry finds the receipt it already made
});
await procurement.recordSupplierInvoice(actorId, {
  purchaseOrderId: orderId,
  invoiceNumber: "INV-1001",
  invoiceDate: "2026-12-01",
  subtotalMinor: 18_000,
  taxMinor: 1_800,
});
```

Each command also exists as `…Within(tx, input)` for a host that must make it
share a transaction with something else. There is no `Within` read that skips a
gate, because no read has one in code: every gate is the database's.

Quantities are whole **milli-units** (1.5 kg is `1500`). Money is whole **minor
units** of the document's currency, per whole unit of measure. No float exists
in the schema or the API; a figure that is not a safe integer is refused.

## What the database guarantees

| Guarantee                                           | By                                                                                                  |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Nothing but the commands writes                     | `ranza_app` holds `SELECT` and nothing else; commands are `security definer`                        |
| The five gates of blueprint 3.5                     | `procurement.gate()`: Subscription, Entitlement, capability, reach, permission, one refusal for all |
| A receipt and a return are never changed or deleted | triggers on the receiving ledger fire for every role, the table owner included                      |
| A line never receives more than it ordered          | a table constraint, and the command's own check ahead of it (`RZP01`)                               |
| Receiving and the stock it makes are one act        | one transaction; the movement and the receipt line point at each other                              |
| A retry is not a second receipt                     | unique `(organization, idempotency_key)`, and the movement keys name the receipt and the line       |
| An order at or above the threshold waits            | `submit` reads the Organization's per-currency rule; only `procurement.approve` approves            |
| What was agreed is frozen                           | triggers: an order's totals and lines, an invoice's figures, a requisition's lines                  |
| Every command is audited and published              | `audit.records` and `outbox.events` in the command's own transaction                                |

## Three-way match

An invoice is recorded against an order and compared with what the order says
and what arrived, **net of returns and of what earlier invoices on the order
already cover**. Subtotal and tax are each compared. No variance is `matched`;
any variance is `variance_pending_approval` and is approved only by
`procurement.approve` with a reason. Approving publishes
`procurement.invoice_approved`. `bookInvoiceToPayables` hands an approved
invoice to the payables subledger as a bill, once; the books are Finance's, so
that command also needs `finance.manage_accounting`.

## Refusals

A command raises one of: `not_permitted` (any failed gate, said alike),
`over_receipt`, `key_reused`, `wrong_state`, `bad_lines`, `over_return`,
`retired`, `item_missing`, `reason_required`, `currency_mismatch`,
`insufficient_stock` (inventory's own guard, on a return), `duplicate`. They are
read from the SQLSTATE, never from a message, as `ProcurementRefusedError.reason`.
Input that is wrong before it reaches the database is `ProcurementInputError`,
naming the field.

## Events

`procurement.requisition_submitted`, `…_approved`, `…_rejected`;
`procurement.purchase_order_submitted`, `…_approved`, `…_cancelled`,
`…_closed`; `procurement.goods_received`; `procurement.goods_returned`;
`procurement.invoice_recorded`, `…_approved`, `…_disputed`.

## Vocabulary

This module may not say Property, Guest, Resident, Stay, Reservation,
AccommodationUnit or Folio (blueprint 9.8); `pnpm test:boundaries` scans for it.
`@ranza/adapter-procurement` is where a Property becomes a scope.
