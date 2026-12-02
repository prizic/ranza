# 0076. Goods are received into stock in the transaction that records them, and an invoice is matched against what arrived, in a platform module

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0009](0009-a-resident-reaches-their-own-stay-not-an-organization.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0013](0013-an-interface-is-shadcn-a-feature-folder-and-a-shared-kit.md),
[ADR 0035](0035-all-inner-pages-have-a-back-button-with-proper-routing.md) and
[ADR 0075](0075-platform-inventory-and-immutable-stock-movements.md). The rows are
[`docs/features/procurement/edge-cases.csv`](../features/procurement/edge-cases.csv)
and the diagrams are beside them. Every row is `proposed`: it becomes `approved`
when the owner accepts this decision on the pull request.

## Context

Blueprint 5.8 lists purchasing and receiving as a Property-facing module, and
ADR 0075 left it as a deferred row: inventory can say what is on the shelf, but
nothing says why it is there, who agreed to buy it, or whether the supplier is
asking for the right money. The three things that go wrong in buying are the
same three that went wrong in stock. A delivery is typed into the store by one
person and into the books by another, and the two disagree. An order is approved
by whoever raised it. An invoice is paid because it arrived.

Two rules in the blueprint bear on the shape. Section 9.8 says a platform module
must be reusable by another host, so it may not say Property, Guest, Resident,
Stay, Reservation, AccommodationUnit or Folio. Section 3.5 says every write
passes the five gates, and ADR 0012 says a write is bounded by a policy, not by a
check the application remembers to make.

## Decision

**Receiving goods and putting them on the shelf are one transaction.** A goods
receipt names an approved order, a location and the quantity of each line that
actually arrived. `app.procurement_post_goods_receipt` writes the receipt, adds
to each line's received counter, moves the order to partly or fully received and
posts one inventory `receipt` movement per line, costed at the order's price,
before it returns. If inventory refuses, nothing is kept: no receipt row, no
counter, no order status. The receipt line holds the id of the movement it made,
so the two can be followed in either direction. A supplier return is the same
shape and posts `return_out`; returning stock that was already used is refused by
inventory's own rule against negative stock, not by a check here.

**A receiver needs both permissions.** Receiving is `procurement.receive` and
posting stock is `inventory.manage`, at the same Property, with both capabilities
on. The function asks inventory's gates through inventory's own command rather
than copying them, so a change to those gates reaches here without a second edit.
A role holding only `procurement.receive` can read the screen and is refused at
the button, with the reason.

**What was received is a counter the table itself bounds.** Each order line
carries `received_milli` and `returned_milli`, and a `CHECK` keeps the first
within the quantity ordered plus the line's tolerance. A command that forgot the
comparison is still bound, which a pgTAP row proves by writing the counter as the
table owner. The counters only move forward (a trigger refuses winding one back),
and the receipt and return rows are append-only for every role.

**Approval is a threshold per currency, and approving is its own permission.** An
Organization sets, per currency, the amount below which an order is approved when
it is submitted. At or above it, or where none is set, the order waits for
somebody holding `procurement.approve`. The default is that nothing is approved
automatically, because a missing rule that silently approved everything would be
the worst way for it to fail. A buyer holding only `procurement.manage` cannot
approve a requisition, an order or an invoice, or move the threshold. Whether the
approver may be the person who raised the document is not enforced (see the
deferred row below).

**An invoice is compared with what arrived, net of returns and earlier invoices.**
Recording a supplier invoice computes, in whole minor units, the value received
less the value returned less what earlier live invoices already claim, and stores
the variance in the subtotal and in the tax. Agreement is `matched`; anything
else is `variance_pending_approval`, and approving it needs a reason that is kept
with the invoice. A disputed invoice is not paid and does not count against the
order, a voided one is kept and does not count, and the figures of a recorded
invoice never change.

**Sending an invoice to payables is a separate act with a separate gate.** The
bill is created through accounting's own command, which asks for
`finance.manage_accounting`, whole-Organization reach and the finance capability.
Procurement adds only its own gate (`procurement.approve`) in front. The result
is that a Manager may approve an invoice and be refused when sending it, and the
screen says which permission is missing rather than "not allowed". Booking twice
answers the same bill.

**Quantities are whole milli-units and money is whole minor units**, as in
ADR 0075. There is no float in the schema and a typed quantity is parsed by
integer arithmetic. A requisition, an order and its invoice are each in one
currency, and an order line's item must be priced in that currency.

**Retries are safe.** Receiving and returning take an idempotency key, locked in
the command: the same key and the same request return the document already made
and write no second movement, audit record or event, and a different request on
a used key is refused.

**Every write is a `security definer` command that passes the five gates.**
`ranza_app` holds SELECT on the procurement tables and nothing else. Each of the
commands under `app.procurement_*` calls `procurement.gate(...)` first and
writes its audit record and outbox event in the same transaction through helpers
nobody else may execute. Four permissions: `view` reads, `manage` raises and
submits, `approve` decides what needs a second person and sets the threshold, and
`receive` books goods in and sends them back. Any one of the four opens the read
side, so a receiver does not land on an empty page; each adds exactly its own
buttons.

**The module is host-agnostic and an adapter speaks Property.**
`packages/platform/procurement` takes an `organizationId`, a `scopeId` and a
`deps` object and says nothing of hospitality; `packages/adapters/ranza-procurement`
translates a Property to a scope and names the capability and permissions. The
workspace screen reaches both only through `src/server/`.

## Not decided here

- **A credit note for a return after an approved invoice** (PR-DEF-01). Returning
  goods reduces what the next invoice may claim, but an invoice already approved
  for the full amount is not brought down; that needs a credit note against the
  payable. **The risk to accept:** goods returned after approval are still paid
  for until somebody corrects the bill in Finance.
- **Separation of duties** (PR-DEF-02). Nothing stops a person who holds both
  `procurement.manage` and `procurement.approve` from raising and approving the
  same requisition, order or invoice. A small Organization with one such person
  could otherwise not buy anything, so the permission split is the control and
  the audit record, which names who raised and who approved, is how it is
  reviewed. **The risk to accept:** one person holding both permissions is a
  single point of approval.
- **Editing an order** (PR-DEF-03). An order is cancelled and raised again. A
  revision with history is a design of its own.
- **General ledger posting of stock** (PR-DEF-04). A receipt posts stock, not a
  journal entry; the bill books to expense account 5000.
- **One requisition becoming several orders** (PR-DEF-05).
- **The Property's currency.** Nothing yet tells the screen which currency a
  Property trades in, so a new document defaults to the first item's, then the
  first supplier's, then TRY.

## Consequences

A delivery cannot be on the shelf without a receipt or on a receipt without the
shelf, and an invoice cannot be approved for more than arrived without someone
writing down why. The cost is that nothing can be edited: a wrong order is
cancelled, a wrong receipt is answered by a return, a wrong invoice is voided and
recorded again. People used to correcting a spreadsheet will ask for the edit,
and the answer is the same each time.

A procurement-only role cannot create an order, because choosing an item reads
inventory's catalogue and that read needs `inventory.view`. This is the gate
working, and a role meant to buy is given both.

The pinned counts in `tests/database/insert_grants.test.sql` rose with the
commands. Another lane that also adds definers will conflict on those numbers,
and the resolution is to add both lanes' functions, not to pick a side.

The capability's row in `public.capability_catalogue` is its own migration,
`20260916022900_register_procurement_in_capability_catalogue`, and not part of
`20260916020000_platform_procurement`: the catalogue is made by
`20260916022600`, which sorts after the procurement migrations, so writing the
row with the rest of the module failed on a database built from scratch while
passing on one that had been built from `main` first. It is the same shape as
`20260916022800_register_crm_in_capability_catalogue`.

A receipt line holds a foreign key to the inventory movement it made, so
Postgres refuses to truncate `inventory.movements` before inventory's own
trigger can answer. `INV-S2-16` in `platform_inventory.test.sql` now names the
two referencing tables in its `truncate`, which asks the question it always
meant to: whether the ledger's own trigger refuses.

One sabotage did not show red on its own, and the record says so. Granting
INSERT on `procurement.suppliers` to `ranza_app` fails `PR-S1-15` (the privilege
list) and leaves `PR-S1-13` (a direct insert is refused) green, because the
table's forced row-level security has no INSERT policy and refuses the row
anyway. The two diverge only when both a grant and a permissive policy exist:
that sabotage turns `PR-S1-13` red, with `PR-S1-05` and `PR-S1-09` beside it.
Either guard alone holds the line; `PR-S1-15` is the one that catches a stray
grant.
