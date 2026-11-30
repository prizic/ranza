-- platform/procurement: suppliers, requisitions, purchase orders, goods
-- receipts, supplier returns and supplier invoices matched three ways
-- (blueprint 5.8, ADR 0076 Proposed).
--
-- Owned by packages/platform/procurement (ADR 0008). A reusable, host-agnostic
-- module: it knows an organization, a scope (the place goods are bought for and
-- received at, which the host names), a supplier, an item and a location. A host
-- adapter in packages/adapters/ranza-procurement says what a scope is.
--
-- ON THE NUMBER. 020000 to 020400 belong to this lane. This migration is the
-- tables, the invariants that hold for anything that writes them, the read
-- policies, the grants and the permissions. 020100 and 020200 are the commands.
--
-- What the database refuses, whoever asks (including the table owner):
--
--   1. A goods receipt and a supplier return are never changed or deleted. They
--      are the receiving ledger. A mistake is answered by a return, which is a
--      second row, not an edit.
--   2. A purchase order line never receives more than it ordered, plus the
--      tolerance the order itself named. The check is a table constraint, so a
--      function that forgets it, or a second writer added later, is still bound.
--   3. Nothing is deleted. A requisition, an order and an invoice end in a
--      status, with the reason a person gave.
--   4. An order, a requisition and an invoice move forward along their own
--      states only, and what was agreed (the lines, the totals, the figures on
--      an invoice) is frozen once it is written.
--   5. Quantities are whole milli-units (1.5 kg is 1500) and money is whole
--      minor units. There is no float in this schema.
--
-- Nobody writes these tables directly: ranza_app holds SELECT and nothing else,
-- and the commands in 020100 and 020200 are the only way in (ADR 0012, ADR
-- 0027). The read policies carry the commercial gates, because a read has no
-- function around it.
--
-- SQLSTATE class RZP, Ranza's own for procurement:
--   RZP01 a line cannot receive more than it ordered
--   RZP02 that idempotency key was used for a different receipt or return
--   RZP03 that document is not in a state that allows this
--   RZP04 a line is not on this document, is repeated, or the document has none
--   RZP05 a return is bigger than what was received and not yet returned
--   RZP06 the supplier or the item is not in use
--   RZP07 a requisition line has no item, so it cannot become an order line
--   RZP08 a variance or a dispute needs a reason and the permission to approve
--   RZP09 an item is not in the currency of the document

create schema procurement;

comment on schema procurement is
  'Owned by packages/platform/procurement. Suppliers, requisitions, purchase orders, an append-only receiving ledger and three-way matched supplier invoices.';

-- ---------------------------------------------------------------------------
-- Numbers: one gapless sequence per Organization and kind of document
-- ---------------------------------------------------------------------------

create table procurement.number_sequences (
  organization_id uuid not null,
  kind text not null
    check (kind in ('requisition', 'purchase_order', 'goods_receipt', 'supplier_return')),
  last_value bigint not null default 0 check (last_value >= 0),
  primary key (organization_id, kind)
);

-- ---------------------------------------------------------------------------
-- Suppliers and the approval rule: organization-wide
-- ---------------------------------------------------------------------------

create table procurement.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9._-]{0,31}$'),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  tax_id text check (tax_id is null or char_length(btrim(tax_id)) between 1 and 64),
  contact_name text
    check (contact_name is null or char_length(btrim(contact_name)) between 1 and 200),
  email text
    check (email is null or (char_length(btrim(email)) between 3 and 254 and email like '%_@_%')),
  phone text check (phone is null or char_length(btrim(phone)) between 1 and 64),
  payment_terms_days integer not null default 30
    check (payment_terms_days between 0 and 365),
  default_currency text not null default 'TRY' check (default_currency ~ '^[A-Z]{3}$'),
  status text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  created_by uuid not null,
  created_at timestamptz not null default now(),

  unique (organization_id, code),
  unique (organization_id, id)
);

create table procurement.approval_rules (
  organization_id uuid not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- An order whose total is below this is approved when it is submitted. Zero
  -- means no order is: every one waits for somebody who holds procurement.approve.
  auto_approve_below_minor bigint not null default 0
    check (auto_approve_below_minor >= 0 and auto_approve_below_minor <= 1000000000000000),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),

  primary key (organization_id, currency)
);

comment on column procurement.approval_rules.auto_approve_below_minor is
  'In whole minor units of the currency. An order below it is approved on submission; at or above it waits for procurement.approve. Zero approves nothing by itself.';

-- ---------------------------------------------------------------------------
-- Requisitions: an internal request to buy
-- ---------------------------------------------------------------------------

create table procurement.requisitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  requisition_number text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'rejected', 'converted')),
  requested_by uuid not null,
  decided_by uuid,
  decided_at timestamptz,
  decision_reason text
    check (decision_reason is null or char_length(btrim(decision_reason)) between 3 and 500),
  needed_by date,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),

  constraint requisitions_decision_says_who check (
    (status in ('approved', 'rejected', 'converted'))
      = (decided_by is not null and decided_at is not null)),
  constraint requisitions_rejection_says_why check (
    status <> 'rejected' or decision_reason is not null),

  unique (organization_id, requisition_number),
  unique (organization_id, scope_id, id)
);

create index requisitions_scope_idx
  on procurement.requisitions (organization_id, scope_id, created_at desc);

create table procurement.requisition_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  requisition_id uuid not null,
  line_number integer not null check (line_number > 0),
  -- Null for something not yet in the catalogue; such a line cannot be ordered
  -- until somebody gives it an item (RZP07).
  item_id uuid,
  description text not null check (char_length(btrim(description)) between 1 and 300),
  qty_milli bigint not null check (qty_milli > 0 and qty_milli <= 10000000000),
  estimated_unit_price_minor bigint not null default 0
    check (estimated_unit_price_minor between 0 and 1000000000000),

  unique (requisition_id, line_number),
  foreign key (organization_id, scope_id, requisition_id)
    references procurement.requisitions (organization_id, scope_id, id) on delete restrict,
  -- A null item skips this check: the default match type treats it as unspecified.
  foreign key (organization_id, item_id)
    references inventory.items (organization_id, id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- Purchase orders
-- ---------------------------------------------------------------------------

create table procurement.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  supplier_id uuid not null,
  requisition_id uuid,
  po_number text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft'
    check (status in ('draft', 'pending_approval', 'approved', 'partially_received',
                      'received', 'closed', 'cancelled')),
  subtotal_minor bigint not null check (subtotal_minor >= 0 and subtotal_minor <= 1000000000000000),
  tax_minor bigint not null check (tax_minor >= 0 and tax_minor <= 1000000000000000),
  total_minor bigint not null check (total_minor = subtotal_minor + tax_minor),
  expected_on date,
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  -- True when the Organization's threshold approved it on submission, so an
  -- approval nobody gave is never mistaken for one somebody did.
  auto_approved boolean not null default false,
  cancelled_by uuid,
  cancelled_at timestamptz,
  cancel_reason text
    check (cancel_reason is null or char_length(btrim(cancel_reason)) between 3 and 500),
  closed_at timestamptz,

  constraint purchase_orders_approval_says_who check (
    (approved_at is null) = (approved_by is null)),
  constraint purchase_orders_past_approval_was_approved check (
    status not in ('approved', 'partially_received', 'received', 'closed')
    or approved_at is not null),
  constraint purchase_orders_cancellation_says_why check (
    (status = 'cancelled')
      = (cancelled_by is not null and cancelled_at is not null and cancel_reason is not null)),

  unique (organization_id, po_number),
  unique (organization_id, id),
  unique (organization_id, scope_id, id),
  foreign key (organization_id, supplier_id)
    references procurement.suppliers (organization_id, id) on delete restrict,
  foreign key (organization_id, scope_id, requisition_id)
    references procurement.requisitions (organization_id, scope_id, id) on delete restrict
);

create index purchase_orders_scope_idx
  on procurement.purchase_orders (organization_id, scope_id, created_at desc);

-- A requisition becomes one order, once. A cancelled order does not free it: the
-- request was answered, and a new need is a new requisition.
create unique index purchase_orders_requisition_once
  on procurement.purchase_orders (organization_id, requisition_id)
  where requisition_id is not null;

create table procurement.purchase_order_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  purchase_order_id uuid not null,
  line_number integer not null check (line_number > 0),
  item_id uuid not null,
  description text not null check (char_length(btrim(description)) between 1 and 300),
  ordered_qty_milli bigint not null
    check (ordered_qty_milli > 0 and ordered_qty_milli <= 10000000000),
  received_qty_milli bigint not null default 0 check (received_qty_milli >= 0),
  returned_qty_milli bigint not null default 0 check (returned_qty_milli >= 0),
  -- Minor units per whole unit of the item's unit of measure.
  unit_price_minor bigint not null check (unit_price_minor between 0 and 1000000000000),
  tax_bps integer not null default 0 check (tax_bps between 0 and 10000),
  -- How far over the order a delivery may run, in basis points of the ordered
  -- quantity: a delivery of 1,030 kg against 1,000 ordered needs 300.
  over_receipt_tolerance_bps integer not null default 0
    check (over_receipt_tolerance_bps between 0 and 5000),

  constraint purchase_order_lines_returns_come_from_receipts check (
    returned_qty_milli <= received_qty_milli),
  -- The over-receive protection, held by the table and not only by the command.
  constraint purchase_order_lines_never_over_received check (
    received_qty_milli
      <= ordered_qty_milli + (ordered_qty_milli * over_receipt_tolerance_bps) / 10000),

  unique (purchase_order_id, line_number),
  unique (organization_id, id),
  foreign key (organization_id, scope_id, purchase_order_id)
    references procurement.purchase_orders (organization_id, scope_id, id) on delete restrict,
  foreign key (organization_id, item_id)
    references inventory.items (organization_id, id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- The receiving ledger: goods receipts and supplier returns, append-only
-- ---------------------------------------------------------------------------

create table procurement.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  purchase_order_id uuid not null,
  location_id uuid not null,
  receipt_number text not null,
  delivery_note_ref text
    check (delivery_note_ref is null or char_length(btrim(delivery_note_ref)) between 1 and 120),
  idempotency_key text check (char_length(idempotency_key) between 1 and 200),
  received_by uuid not null,
  received_at timestamptz not null default now(),

  unique (organization_id, receipt_number),
  unique (organization_id, scope_id, id),
  foreign key (organization_id, scope_id, purchase_order_id)
    references procurement.purchase_orders (organization_id, scope_id, id) on delete restrict,
  foreign key (organization_id, scope_id, location_id)
    references inventory.locations (organization_id, scope_id, id) on delete restrict
);

create unique index goods_receipts_idempotency_key
  on procurement.goods_receipts (organization_id, idempotency_key)
  where idempotency_key is not null;

create index goods_receipts_order_idx
  on procurement.goods_receipts (organization_id, purchase_order_id, received_at desc);

create table procurement.goods_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  goods_receipt_id uuid not null,
  purchase_order_line_id uuid not null,
  item_id uuid not null,
  received_qty_milli bigint not null check (received_qty_milli > 0),
  unit_cost_minor bigint not null check (unit_cost_minor >= 0),
  -- The stock this line put on the shelf. A receipt that did not move stock is
  -- not a receipt, so there is no line without one.
  inventory_movement_id uuid not null,

  unique (goods_receipt_id, purchase_order_line_id),
  unique (organization_id, inventory_movement_id),
  foreign key (organization_id, scope_id, goods_receipt_id)
    references procurement.goods_receipts (organization_id, scope_id, id) on delete restrict,
  foreign key (organization_id, purchase_order_line_id)
    references procurement.purchase_order_lines (organization_id, id) on delete restrict,
  foreign key (organization_id, item_id)
    references inventory.items (organization_id, id) on delete restrict,
  foreign key (organization_id, inventory_movement_id)
    references inventory.movements (organization_id, id) on delete restrict
);

create table procurement.supplier_returns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  purchase_order_id uuid not null,
  location_id uuid not null,
  return_number text not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  idempotency_key text check (char_length(idempotency_key) between 1 and 200),
  returned_by uuid not null,
  returned_at timestamptz not null default now(),

  unique (organization_id, return_number),
  unique (organization_id, scope_id, id),
  foreign key (organization_id, scope_id, purchase_order_id)
    references procurement.purchase_orders (organization_id, scope_id, id) on delete restrict,
  foreign key (organization_id, scope_id, location_id)
    references inventory.locations (organization_id, scope_id, id) on delete restrict
);

create unique index supplier_returns_idempotency_key
  on procurement.supplier_returns (organization_id, idempotency_key)
  where idempotency_key is not null;

create table procurement.supplier_return_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  supplier_return_id uuid not null,
  purchase_order_line_id uuid not null,
  item_id uuid not null,
  returned_qty_milli bigint not null check (returned_qty_milli > 0),
  unit_cost_minor bigint not null check (unit_cost_minor >= 0),
  inventory_movement_id uuid not null,

  unique (supplier_return_id, purchase_order_line_id),
  unique (organization_id, inventory_movement_id),
  foreign key (organization_id, scope_id, supplier_return_id)
    references procurement.supplier_returns (organization_id, scope_id, id) on delete restrict,
  foreign key (organization_id, purchase_order_line_id)
    references procurement.purchase_order_lines (organization_id, id) on delete restrict,
  foreign key (organization_id, item_id)
    references inventory.items (organization_id, id) on delete restrict,
  foreign key (organization_id, inventory_movement_id)
    references inventory.movements (organization_id, id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- Supplier invoices, matched against the order and what was received
-- ---------------------------------------------------------------------------

create table procurement.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  supplier_id uuid not null,
  purchase_order_id uuid not null,
  invoice_number text not null check (char_length(btrim(invoice_number)) between 1 and 64),
  invoice_date date not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  invoiced_subtotal_minor bigint not null
    check (invoiced_subtotal_minor >= 0 and invoiced_subtotal_minor <= 1000000000000000),
  invoiced_tax_minor bigint not null
    check (invoiced_tax_minor >= 0 and invoiced_tax_minor <= 1000000000000000),
  invoiced_total_minor bigint not null
    check (invoiced_total_minor = invoiced_subtotal_minor + invoiced_tax_minor),
  -- What the order says, what arrived (net of returns and of what earlier
  -- invoices already cover), and the difference, all fixed on the day the
  -- invoice is recorded.
  po_subtotal_minor bigint not null check (po_subtotal_minor >= 0),
  po_total_minor bigint not null check (po_total_minor >= 0),
  received_value_minor bigint not null check (received_value_minor >= 0),
  expected_tax_minor bigint not null check (expected_tax_minor >= 0),
  variance_minor bigint not null,
  tax_variance_minor bigint not null,
  match_status text not null
    check (match_status in ('matched', 'variance_pending_approval', 'approved_for_payment',
                            'disputed', 'voided')),
  ap_bill_id uuid,
  matched_by uuid not null,
  approved_by uuid,
  approved_at timestamptz,
  approval_reason text
    check (approval_reason is null or char_length(btrim(approval_reason)) between 3 and 500),
  status_reason text
    check (status_reason is null or char_length(btrim(status_reason)) between 3 and 500),
  created_at timestamptz not null default now(),

  constraint supplier_invoices_variance_is_the_difference check (
    variance_minor = invoiced_subtotal_minor - received_value_minor
    and tax_variance_minor = invoiced_tax_minor - expected_tax_minor),
  constraint supplier_invoices_approval_says_who check (
    (match_status = 'approved_for_payment') = (approved_by is not null and approved_at is not null)
    or match_status in ('disputed', 'voided')),
  constraint supplier_invoices_ap_bill_only_when_approved check (
    ap_bill_id is null or approved_by is not null),
  constraint supplier_invoices_dispute_and_void_say_why check (
    match_status not in ('disputed', 'voided') or status_reason is not null),

  unique (organization_id, supplier_id, invoice_number),
  unique (organization_id, scope_id, id),
  foreign key (organization_id, supplier_id)
    references procurement.suppliers (organization_id, id) on delete restrict,
  foreign key (organization_id, scope_id, purchase_order_id)
    references procurement.purchase_orders (organization_id, scope_id, id) on delete restrict
);

create index supplier_invoices_order_idx
  on procurement.supplier_invoices (organization_id, purchase_order_id, created_at desc);

-- ---------------------------------------------------------------------------
-- The receiving ledger is append-only
-- ---------------------------------------------------------------------------

-- Row-level security binds the runtime role; it does not bind a superuser or a
-- role with BYPASSRLS, which is what runs migrations. A trigger fires for
-- everybody, as inventory's and audit.records' do.
create function procurement.forbid_rewrite()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'the receiving ledger is append-only: a mistake is answered by a return'
    using errcode = '42501';
end;
$$;

create trigger goods_receipts_append_only
  before update or delete on procurement.goods_receipts
  for each row execute function procurement.forbid_rewrite();
create trigger goods_receipts_no_truncate
  before truncate on procurement.goods_receipts
  for each statement execute function procurement.forbid_rewrite();
create trigger goods_receipt_lines_append_only
  before update or delete on procurement.goods_receipt_lines
  for each row execute function procurement.forbid_rewrite();
create trigger goods_receipt_lines_no_truncate
  before truncate on procurement.goods_receipt_lines
  for each statement execute function procurement.forbid_rewrite();
create trigger supplier_returns_append_only
  before update or delete on procurement.supplier_returns
  for each row execute function procurement.forbid_rewrite();
create trigger supplier_returns_no_truncate
  before truncate on procurement.supplier_returns
  for each statement execute function procurement.forbid_rewrite();
create trigger supplier_return_lines_append_only
  before update or delete on procurement.supplier_return_lines
  for each row execute function procurement.forbid_rewrite();
create trigger supplier_return_lines_no_truncate
  before truncate on procurement.supplier_return_lines
  for each statement execute function procurement.forbid_rewrite();

-- ---------------------------------------------------------------------------
-- The rest of the tables change only in the ways a workflow allows
-- ---------------------------------------------------------------------------

create function procurement.forbid_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'procurement records are closed, cancelled or answered, never deleted'
    using errcode = '42501';
end;
$$;

create trigger suppliers_never_deleted
  before delete on procurement.suppliers
  for each row execute function procurement.forbid_delete();
create trigger approval_rules_never_deleted
  before delete on procurement.approval_rules
  for each row execute function procurement.forbid_delete();
create trigger requisitions_never_deleted
  before delete on procurement.requisitions
  for each row execute function procurement.forbid_delete();
create trigger requisition_lines_never_deleted
  before delete on procurement.requisition_lines
  for each row execute function procurement.forbid_delete();
create trigger purchase_orders_never_deleted
  before delete on procurement.purchase_orders
  for each row execute function procurement.forbid_delete();
create trigger purchase_order_lines_never_deleted
  before delete on procurement.purchase_order_lines
  for each row execute function procurement.forbid_delete();
create trigger supplier_invoices_never_deleted
  before delete on procurement.supplier_invoices
  for each row execute function procurement.forbid_delete();

-- What a supplier is does not change under its history.
create function procurement.supplier_keeps_its_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.code <> old.code
     or new.created_by <> old.created_by
     or new.created_at <> old.created_at then
    raise exception 'a supplier keeps its code'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger suppliers_keep_identity
  before update on procurement.suppliers
  for each row execute function procurement.supplier_keeps_its_identity();

-- A requisition is a draft until it is submitted, decided on and, if approved,
-- turned into an order; and once decided it is history.
create function procurement.requisition_moves_forward()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.scope_id <> old.scope_id
     or new.requisition_number <> old.requisition_number
     or new.currency <> old.currency
     or new.requested_by <> old.requested_by
     or new.created_at <> old.created_at then
    raise exception 'a requisition keeps its number, scope, currency and who asked'
      using errcode = '42501';
  end if;

  if not (
       (old.status = new.status)
    or (old.status = 'draft' and new.status = 'submitted')
    or (old.status = 'submitted' and new.status in ('approved', 'rejected'))
    or (old.status = 'approved' and new.status = 'converted')
  ) then
    raise exception 'a requisition does not move from % to %', old.status, new.status
      using errcode = 'RZP03';
  end if;

  if old.status <> 'draft'
     and (new.needed_by is distinct from old.needed_by
          or new.notes is distinct from old.notes) then
    raise exception 'a requisition is edited only while it is a draft'
      using errcode = 'RZP03';
  end if;
  return new;
end;
$$;

create trigger requisitions_move_forward
  before update on procurement.requisitions
  for each row execute function procurement.requisition_moves_forward();

create function procurement.requisition_line_is_of_a_draft()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  header_status text;
begin
  if tg_op = 'UPDATE' then
    raise exception 'a requisition line is written once'
      using errcode = '42501';
  end if;

  select sheet.status into header_status
    from procurement.requisitions as sheet
   where sheet.organization_id = new.organization_id
     and sheet.scope_id = new.scope_id
     and sheet.id = new.requisition_id;

  if header_status is distinct from 'draft' then
    raise exception 'a line is written only while its requisition is a draft'
      using errcode = 'RZP03';
  end if;
  return new;
end;
$$;

create trigger requisition_lines_of_a_draft
  before insert or update on procurement.requisition_lines
  for each row execute function procurement.requisition_line_is_of_a_draft();

-- An order moves forward along its own states. What was agreed with the supplier
-- (who, in what currency, for how much) is frozen when it is written.
create function procurement.purchase_order_moves_forward()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.scope_id <> old.scope_id
     or new.supplier_id <> old.supplier_id
     or new.requisition_id is distinct from old.requisition_id
     or new.po_number <> old.po_number
     or new.currency <> old.currency
     or new.subtotal_minor <> old.subtotal_minor
     or new.tax_minor <> old.tax_minor
     or new.total_minor <> old.total_minor
     or new.created_by <> old.created_by
     or new.created_at <> old.created_at then
    raise exception 'an order keeps its supplier, number, currency and totals'
      using errcode = '42501';
  end if;

  if not (
       (old.status = new.status and new.status in ('partially_received'))
    or (old.status = 'draft' and new.status in ('pending_approval', 'approved', 'cancelled'))
    or (old.status = 'pending_approval' and new.status in ('approved', 'cancelled'))
    or (old.status = 'approved'
        and new.status in ('partially_received', 'received', 'cancelled'))
    or (old.status = 'partially_received' and new.status in ('received', 'closed'))
    or (old.status = 'received' and new.status = 'closed')
  ) then
    raise exception 'an order does not move from % to %', old.status, new.status
      using errcode = 'RZP03';
  end if;

  if new.status = 'cancelled'
     and exists (select 1
                   from procurement.purchase_order_lines as line
                  where line.purchase_order_id = old.id
                    and line.received_qty_milli > 0) then
    raise exception 'an order that has received goods is closed, not cancelled'
      using errcode = 'RZP03';
  end if;
  return new;
end;
$$;

create trigger purchase_orders_move_forward
  before update on procurement.purchase_orders
  for each row execute function procurement.purchase_order_moves_forward();

-- A line is written while its order is a draft, and after that only its two
-- counters move, only upward, and only while the order is in a state that
-- receives or returns.
create function procurement.purchase_order_line_is_agreed()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  header_status text;
begin
  select doc.status into header_status
    from procurement.purchase_orders as doc
   where doc.organization_id = new.organization_id
     and doc.scope_id = new.scope_id
     and doc.id = new.purchase_order_id;

  if tg_op = 'INSERT' then
    if header_status is distinct from 'draft' then
      raise exception 'a line is written only while its order is a draft'
        using errcode = 'RZP03';
    end if;
    return new;
  end if;

  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.scope_id <> old.scope_id
     or new.purchase_order_id <> old.purchase_order_id
     or new.line_number <> old.line_number
     or new.item_id <> old.item_id
     or new.description <> old.description
     or new.ordered_qty_milli <> old.ordered_qty_milli
     or new.unit_price_minor <> old.unit_price_minor
     or new.tax_bps <> old.tax_bps
     or new.over_receipt_tolerance_bps <> old.over_receipt_tolerance_bps then
    raise exception 'an agreed order line is not edited'
      using errcode = '42501';
  end if;

  if new.received_qty_milli < old.received_qty_milli
     or new.returned_qty_milli < old.returned_qty_milli then
    raise exception 'what was received or returned only grows'
      using errcode = '42501';
  end if;

  if new.received_qty_milli > old.received_qty_milli
     and header_status not in ('approved', 'partially_received') then
    raise exception 'goods are received against an approved order'
      using errcode = 'RZP03';
  end if;

  if new.returned_qty_milli > old.returned_qty_milli
     and header_status not in ('partially_received', 'received', 'closed') then
    raise exception 'goods are returned against an order that received them'
      using errcode = 'RZP03';
  end if;
  return new;
end;
$$;

create trigger purchase_order_lines_are_agreed
  before insert or update on procurement.purchase_order_lines
  for each row execute function procurement.purchase_order_line_is_agreed();

-- An invoice's figures are fixed when it is recorded; only its standing moves.
create function procurement.supplier_invoice_moves_forward()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.scope_id <> old.scope_id
     or new.supplier_id <> old.supplier_id
     or new.purchase_order_id <> old.purchase_order_id
     or new.invoice_number <> old.invoice_number
     or new.invoice_date <> old.invoice_date
     or new.currency <> old.currency
     or new.invoiced_subtotal_minor <> old.invoiced_subtotal_minor
     or new.invoiced_tax_minor <> old.invoiced_tax_minor
     or new.invoiced_total_minor <> old.invoiced_total_minor
     or new.po_subtotal_minor <> old.po_subtotal_minor
     or new.po_total_minor <> old.po_total_minor
     or new.received_value_minor <> old.received_value_minor
     or new.expected_tax_minor <> old.expected_tax_minor
     or new.variance_minor <> old.variance_minor
     or new.tax_variance_minor <> old.tax_variance_minor
     or new.matched_by <> old.matched_by
     or new.created_at <> old.created_at then
    raise exception 'the figures on a recorded invoice are not edited'
      using errcode = '42501';
  end if;

  if old.ap_bill_id is not null and new.ap_bill_id is distinct from old.ap_bill_id then
    raise exception 'an invoice booked to payables stays booked to that bill'
      using errcode = '42501';
  end if;
  if new.ap_bill_id is not null and old.ap_bill_id is null
     and new.match_status <> 'approved_for_payment' then
    raise exception 'only an approved invoice is booked to payables'
      using errcode = 'RZP03';
  end if;

  if not (
       (old.match_status = new.match_status)
    or (old.match_status in ('matched', 'variance_pending_approval')
        and new.match_status in ('approved_for_payment', 'disputed', 'voided'))
    or (old.match_status = 'disputed' and new.match_status in ('approved_for_payment', 'voided'))
    or (old.match_status = 'approved_for_payment' and new.match_status = 'voided'
        and old.ap_bill_id is null)
  ) then
    raise exception 'an invoice does not move from % to %', old.match_status, new.match_status
      using errcode = 'RZP03';
  end if;
  return new;
end;
$$;

create trigger supplier_invoices_move_forward
  before update on procurement.supplier_invoices
  for each row execute function procurement.supplier_invoice_moves_forward();

-- ---------------------------------------------------------------------------
-- Reading: the gates in the policy, because a read has no function around it
-- (ADR 0012)
-- ---------------------------------------------------------------------------

-- Any of the four permissions opens the screen, so a role that holds only
-- procurement.receive does not land on an empty page.
create function app.procurement_can_view(target_organization_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app.has_organization_permission(target_organization_id, 'procurement.view')
      or app.has_organization_permission(target_organization_id, 'procurement.manage')
      or app.has_organization_permission(target_organization_id, 'procurement.approve')
      or app.has_organization_permission(target_organization_id, 'procurement.receive')
$$;

comment on function app.procurement_can_view(uuid) is
  'The permission clause of every procurement read: view, manage, approve or receive.';

revoke execute on function app.procurement_can_view(uuid) from public;
grant execute on function app.procurement_can_view(uuid) to ranza_app;

alter table procurement.number_sequences enable row level security;
alter table procurement.number_sequences force row level security;
alter table procurement.suppliers enable row level security;
alter table procurement.suppliers force row level security;
alter table procurement.approval_rules enable row level security;
alter table procurement.approval_rules force row level security;
alter table procurement.requisitions enable row level security;
alter table procurement.requisitions force row level security;
alter table procurement.requisition_lines enable row level security;
alter table procurement.requisition_lines force row level security;
alter table procurement.purchase_orders enable row level security;
alter table procurement.purchase_orders force row level security;
alter table procurement.purchase_order_lines enable row level security;
alter table procurement.purchase_order_lines force row level security;
alter table procurement.goods_receipts enable row level security;
alter table procurement.goods_receipts force row level security;
alter table procurement.goods_receipt_lines enable row level security;
alter table procurement.goods_receipt_lines force row level security;
alter table procurement.supplier_returns enable row level security;
alter table procurement.supplier_returns force row level security;
alter table procurement.supplier_return_lines enable row level security;
alter table procurement.supplier_return_lines force row level security;
alter table procurement.supplier_invoices enable row level security;
alter table procurement.supplier_invoices force row level security;

-- There is deliberately no write policy on any of these tables, and none at all
-- on number_sequences: under FORCE row level security an absent policy denies,
-- and the commands in 020100 and 020200 are the way in.
create policy suppliers_read on procurement.suppliers
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability_in_organization(organization_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy approval_rules_read on procurement.approval_rules
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability_in_organization(organization_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy requisitions_read on procurement.requisitions
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy requisition_lines_read on procurement.requisition_lines
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy purchase_orders_read on procurement.purchase_orders
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy purchase_order_lines_read on procurement.purchase_order_lines
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy goods_receipts_read on procurement.goods_receipts
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy goods_receipt_lines_read on procurement.goods_receipt_lines
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy supplier_returns_read on procurement.supplier_returns
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy supplier_return_lines_read on procurement.supplier_return_lines
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

create policy supplier_invoices_read on procurement.supplier_invoices
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'procurement', 'procurement')
    and app.procurement_can_view(organization_id)
  );

-- ---------------------------------------------------------------------------
-- Grants: ranza_app reads and nothing else (ADR 0012)
-- ---------------------------------------------------------------------------

revoke all on schema procurement from public, ranza_worker, ranza_auth;
revoke all on all tables in schema procurement from public, ranza_app, ranza_worker, ranza_auth;

grant usage on schema procurement to ranza_app;
grant select on procurement.suppliers, procurement.approval_rules,
                procurement.requisitions, procurement.requisition_lines,
                procurement.purchase_orders, procurement.purchase_order_lines,
                procurement.goods_receipts, procurement.goods_receipt_lines,
                procurement.supplier_returns, procurement.supplier_return_lines,
                procurement.supplier_invoices
  to ranza_app;

-- ---------------------------------------------------------------------------
-- The capability and the permissions
-- ---------------------------------------------------------------------------

-- The pair a Property may switch on once the Organization holds the
-- Entitlement, as inventory's is.
insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('procurement', 'procurement', true);

-- First, because staff_roles_permissions_are_known refuses a key the catalogue
-- does not hold. Under the procurement Entitlement, which is the one the screen
-- and the policies above are gated by.
insert into public.staff_permissions (key, module_key) values
  ('procurement.view', 'procurement'),
  ('procurement.manage', 'procurement'),
  ('procurement.approve', 'procurement'),
  ('procurement.receive', 'procurement');

-- Owner and Manager hold all four. Nobody else does: front desk, housekeeping
-- and finance do not buy or receive goods, and Finance reaches a supplier's bill
-- through accounting, not through this module. Appended rather than assigned,
-- for the reason 20260916004200 gives. A custom role is given nothing: an
-- Organization composes these into a role on purpose.
update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['procurement.view', 'procurement.manage',
                                      'procurement.approve', 'procurement.receive']) as wanted
                   where wanted <> all (permissions)),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

-- staff_roles is FORCE row level security and this migration brings no policy
-- for the statement above, so a migrating role that stopped bypassing it would
-- match nothing and say nothing. Asserted, as 20260916019500 does.
do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager')
         and permissions @> array['procurement.view', 'procurement.manage',
                                  'procurement.approve', 'procurement.receive']) <> 2 then
    raise exception 'the procurement permissions did not reach the shipped owner and manager roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key not in ('owner', 'manager')
                and permissions && array['procurement.view', 'procurement.manage',
                                         'procurement.approve', 'procurement.receive']) then
    raise exception 'a procurement permission reached a shipped role that must not hold one';
  end if;
end;
$$;
