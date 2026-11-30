# @ranza/platform-procurement

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- The `procurement` schema: `suppliers`, `approval_rules`, `requisitions` and
  `requisition_lines`, `purchase_orders` and `purchase_order_lines`, the
  append-only receiving ledger (`goods_receipts`, `goods_receipt_lines`,
  `supplier_returns`, `supplier_return_lines`) and `supplier_invoices`, all
  under forced row-level security and written only by `security definer`
  commands ([ADR 0076](../../../docs/adr/0076-platform-procurement-goods-receiving-and-three-way-match.md)).
- The permissions `procurement.view`, `procurement.manage`,
  `procurement.approve` and `procurement.receive`, and the `procurement`
  Entitlement and capability.
- Commands: suppliers, the per-currency approval threshold, requisitions
  (raise, submit, decide, convert to an order), purchase orders (create, submit,
  approve, cancel, close), goods receipt, supplier return, and supplier invoices
  (record, approve, dispute, void, book to payables).
- A goods receipt posts one inventory `receipt` movement per line in the same
  transaction; a supplier return posts `return_out` movements under inventory's
  stock guard.
- A three-way match of an invoice against the order and what was received, net
  of returns and of earlier invoices, with a mandatory reason to approve a
  variance.
- Reads: suppliers, approval rules, requisitions, orders with their lines,
  receipts, returns and invoices.
- Events `procurement.goods_received`, `procurement.goods_returned`,
  `procurement.invoice_approved` and the rest of the lifecycle.
