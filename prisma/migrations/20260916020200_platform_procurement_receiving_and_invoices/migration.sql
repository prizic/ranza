-- platform/procurement: receiving goods, sending them back, and matching the
-- supplier's invoice three ways (blueprint 5.8, ADR 0076 Proposed).
--
-- 020100 wrote the orders. This is where an order touches stock and money.
--
-- GOODS RECEIPT. One transaction does all of this or none of it: validates the
-- order is approved, refuses a line that would receive more than it ordered,
-- writes the goods receipt and its lines, writes one inventory `receipt`
-- movement per line through app.inventory_post_movement() - the module's own
-- command, so the movement is held to its gates, its stock lock, its audit
-- record and its events - links each line to the movement it made, moves the
-- order to partially received or received, and publishes
-- procurement.goods_received. The receiver therefore needs procurement.receive
-- here AND inventory.manage there, at a Property where both capabilities are
-- on; the shipped Owner and Manager hold both (ADR 0076 records the trade).
-- Each movement's idempotency key is 'grn:<receipt>:<receipt line>', so the
-- stock cannot be posted twice for one line; the receipt's own key makes a
-- retry of the whole request return the receipt it already made.
--
-- SUPPLIER RETURN. The same shape in reverse: a `return_out` movement per line,
-- held by inventory's stock guard, so goods that were already used cannot be
-- sent back (RZI01 from inventory, not a second rule here).
--
-- THREE-WAY MATCH. An invoice is recorded against an order and compared with
-- what the order says and what arrived, net of returns and of what earlier
-- invoices on the order already cover. No variance (subtotal and tax) is
-- 'matched'; any variance is 'variance_pending_approval' and is approved only
-- by procurement.approve with a reason. Approval publishes
-- procurement.invoice_approved. Booking to payables is its own command, because
-- the books are Finance's and need finance.manage_accounting as well; the bill
-- carries the invoice as its source, so the same invoice cannot be booked twice.
-- app.record_ap_bill() is defined later (20260916021100) and is resolved when a
-- command runs, not when this file is applied.

-- ---------------------------------------------------------------------------
-- A goods receipt
-- ---------------------------------------------------------------------------

create function app.procurement_post_goods_receipt(
  target_purchase_order_id uuid,
  target_location_id uuid,
  delivery_note text,
  receipt_lines jsonb,
  idempotency text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  document procurement.purchase_orders%rowtype;
  place inventory.locations%rowtype;
  prior procurement.goods_receipts%rowtype;
  agreed procurement.purchase_order_lines%rowtype;
  entry record;
  receipt_id uuid := gen_random_uuid();
  receipt_line_id uuid;
  receipt_number text;
  movement uuid;
  complete boolean;
  next_status text;
  receipt_value bigint := 0;
  payload_lines jsonb := '[]'::jsonb;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id;
  select loc.* into place
    from inventory.locations as loc
   where loc.id = target_location_id;

  if acting is null
     or document.id is null
     or place.id is null
     or place.organization_id <> document.organization_id
     or place.scope_id <> document.scope_id
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.receive') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  -- One receipt at a time per order: two deliveries booked at the same moment
  -- cannot both see the quantity the other is about to take.
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = document.id
     for update;

  if idempotency is not null then
    select receipt.* into prior
      from procurement.goods_receipts as receipt
     where receipt.organization_id = document.organization_id
       and receipt.idempotency_key = idempotency;
    if found then
      if prior.purchase_order_id = document.id and prior.location_id = place.id then
        return prior.id;
      end if;
      raise exception 'that idempotency key was used for a different receipt'
        using errcode = 'RZP02';
    end if;
  end if;

  if document.status not in ('approved', 'partially_received') then
    raise exception 'goods are received against an approved order' using errcode = 'RZP03';
  end if;
  if not place.is_active then
    raise exception 'that location is no longer in use' using errcode = 'RZP06';
  end if;
  if receipt_lines is null
     or jsonb_typeof(receipt_lines) <> 'array'
     or jsonb_array_length(receipt_lines) not between 1 and 200 then
    raise exception 'a receipt has between one and two hundred lines' using errcode = 'RZP04';
  end if;
  if (select count(*) <> count(distinct nullif(element.value ->> 'purchaseOrderLineId', ''))
        from jsonb_array_elements(receipt_lines) as element(value)) then
    raise exception 'an order line is received once in a receipt' using errcode = 'RZP04';
  end if;

  receipt_number := procurement.next_number(document.organization_id, 'goods_receipt', 'GRN');

  insert into procurement.goods_receipts
    (id, organization_id, scope_id, purchase_order_id, location_id, receipt_number,
     delivery_note_ref, idempotency_key, received_by)
  values
    (receipt_id, document.organization_id, document.scope_id, document.id, place.id,
     receipt_number, nullif(btrim(delivery_note), ''), idempotency, acting);

  for entry in
    select (element.value ->> 'purchaseOrderLineId')::uuid as line_id,
           procurement.whole(element.value, 'quantityMilli') as quantity
      from jsonb_array_elements(receipt_lines) as element(value)
     order by 1
  loop
    select line.* into agreed
      from procurement.purchase_order_lines as line
     where line.id = entry.line_id
       and line.purchase_order_id = document.id
       for update;

    if agreed.id is null then
      raise exception 'that line is not on this order' using errcode = 'RZP04';
    end if;
    if entry.quantity <= 0 then
      raise exception 'a quantity is above zero' using errcode = '23514';
    end if;
    if agreed.received_qty_milli + entry.quantity
         > agreed.ordered_qty_milli
           + (agreed.ordered_qty_milli * agreed.over_receipt_tolerance_bps) / 10000 then
      raise exception 'that would receive more than the order allows' using errcode = 'RZP01';
    end if;

    receipt_line_id := gen_random_uuid();

    movement := app.inventory_post_movement(
      document.scope_id, agreed.item_id, place.id, 'receipt', entry.quantity,
      agreed.unit_price_minor,
      'Goods receipt ' || receipt_number || ' against ' || document.po_number,
      'goods_receipt', receipt_id,
      'grn:' || receipt_id::text || ':' || receipt_line_id::text);

    insert into procurement.goods_receipt_lines
      (id, organization_id, scope_id, goods_receipt_id, purchase_order_line_id,
       item_id, received_qty_milli, unit_cost_minor, inventory_movement_id)
    values
      (receipt_line_id, document.organization_id, document.scope_id, receipt_id,
       agreed.id, agreed.item_id, entry.quantity, agreed.unit_price_minor, movement);

    update procurement.purchase_order_lines
       set received_qty_milli = received_qty_milli + entry.quantity
     where id = agreed.id;

    receipt_value := receipt_value
      + procurement.line_amount(entry.quantity, agreed.unit_price_minor);
    payload_lines := payload_lines || jsonb_build_object(
      'purchaseOrderLineId', agreed.id,
      'itemId', agreed.item_id,
      'quantityMilli', entry.quantity,
      'unitCostMinor', agreed.unit_price_minor,
      'movementId', movement);
  end loop;

  select bool_and(line.received_qty_milli >= line.ordered_qty_milli) into complete
    from procurement.purchase_order_lines as line
   where line.purchase_order_id = document.id;
  next_status := case when complete then 'received' else 'partially_received' end;

  update procurement.purchase_orders set status = next_status where id = document.id;

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.goods_received',
    'procurement_goods_receipt', receipt_id, null,
    jsonb_build_object('purchaseOrderId', document.id, 'receiptNumber', receipt_number,
                       'locationId', place.id, 'valueMinor', receipt_value,
                       'orderStatus', next_status));
  perform procurement.publish_event(
    document.organization_id, 'procurement.goods_received',
    jsonb_build_object(
      'receiptId', receipt_id, 'receiptNumber', receipt_number,
      'organizationId', document.organization_id, 'scopeId', document.scope_id,
      'purchaseOrderId', document.id, 'poNumber', document.po_number,
      'supplierId', document.supplier_id, 'locationId', place.id,
      'currency', document.currency, 'valueMinor', receipt_value,
      'orderStatus', next_status, 'lines', payload_lines));
  return receipt_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- A supplier return
-- ---------------------------------------------------------------------------

create function app.procurement_post_supplier_return(
  target_purchase_order_id uuid,
  target_location_id uuid,
  why text,
  return_lines jsonb,
  idempotency text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  document procurement.purchase_orders%rowtype;
  place inventory.locations%rowtype;
  prior procurement.supplier_returns%rowtype;
  agreed procurement.purchase_order_lines%rowtype;
  entry record;
  return_id uuid := gen_random_uuid();
  return_line_id uuid;
  return_number text;
  said text;
  movement uuid;
  return_value bigint := 0;
  payload_lines jsonb := '[]'::jsonb;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id;
  select loc.* into place
    from inventory.locations as loc
   where loc.id = target_location_id;

  if acting is null
     or document.id is null
     or place.id is null
     or place.organization_id <> document.organization_id
     or place.scope_id <> document.scope_id
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.receive') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = document.id
     for update;

  if idempotency is not null then
    select sent.* into prior
      from procurement.supplier_returns as sent
     where sent.organization_id = document.organization_id
       and sent.idempotency_key = idempotency;
    if found then
      if prior.purchase_order_id = document.id and prior.location_id = place.id then
        return prior.id;
      end if;
      raise exception 'that idempotency key was used for a different return'
        using errcode = 'RZP02';
    end if;
  end if;

  if document.status not in ('partially_received', 'received', 'closed') then
    raise exception 'goods are returned against an order that received them'
      using errcode = 'RZP03';
  end if;
  said := procurement.clean_reason(why);
  if return_lines is null
     or jsonb_typeof(return_lines) <> 'array'
     or jsonb_array_length(return_lines) not between 1 and 200 then
    raise exception 'a return has between one and two hundred lines' using errcode = 'RZP04';
  end if;
  if (select count(*) <> count(distinct nullif(element.value ->> 'purchaseOrderLineId', ''))
        from jsonb_array_elements(return_lines) as element(value)) then
    raise exception 'an order line is returned once in a return' using errcode = 'RZP04';
  end if;

  return_number := procurement.next_number(document.organization_id, 'supplier_return', 'RTN');

  insert into procurement.supplier_returns
    (id, organization_id, scope_id, purchase_order_id, location_id, return_number,
     reason, idempotency_key, returned_by)
  values
    (return_id, document.organization_id, document.scope_id, document.id, place.id,
     return_number, said, idempotency, acting);

  for entry in
    select (element.value ->> 'purchaseOrderLineId')::uuid as line_id,
           procurement.whole(element.value, 'quantityMilli') as quantity
      from jsonb_array_elements(return_lines) as element(value)
     order by 1
  loop
    select line.* into agreed
      from procurement.purchase_order_lines as line
     where line.id = entry.line_id
       and line.purchase_order_id = document.id
       for update;

    if agreed.id is null then
      raise exception 'that line is not on this order' using errcode = 'RZP04';
    end if;
    if entry.quantity <= 0 then
      raise exception 'a quantity is above zero' using errcode = '23514';
    end if;
    if agreed.returned_qty_milli + entry.quantity > agreed.received_qty_milli then
      raise exception 'that is more than was received and not yet returned'
        using errcode = 'RZP05';
    end if;

    return_line_id := gen_random_uuid();

    movement := app.inventory_post_movement(
      document.scope_id, agreed.item_id, place.id, 'return_out', - entry.quantity,
      null,
      left('Return ' || return_number || ' against ' || document.po_number || ': ' || said, 500),
      'supplier_return', return_id,
      'rtn:' || return_id::text || ':' || return_line_id::text);

    insert into procurement.supplier_return_lines
      (id, organization_id, scope_id, supplier_return_id, purchase_order_line_id,
       item_id, returned_qty_milli, unit_cost_minor, inventory_movement_id)
    values
      (return_line_id, document.organization_id, document.scope_id, return_id,
       agreed.id, agreed.item_id, entry.quantity, agreed.unit_price_minor, movement);

    update procurement.purchase_order_lines
       set returned_qty_milli = returned_qty_milli + entry.quantity
     where id = agreed.id;

    return_value := return_value
      + procurement.line_amount(entry.quantity, agreed.unit_price_minor);
    payload_lines := payload_lines || jsonb_build_object(
      'purchaseOrderLineId', agreed.id,
      'itemId', agreed.item_id,
      'quantityMilli', entry.quantity,
      'movementId', movement);
  end loop;

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.goods_returned',
    'procurement_supplier_return', return_id, said,
    jsonb_build_object('purchaseOrderId', document.id, 'returnNumber', return_number,
                       'locationId', place.id, 'valueMinor', return_value));
  perform procurement.publish_event(
    document.organization_id, 'procurement.goods_returned',
    jsonb_build_object(
      'returnId', return_id, 'returnNumber', return_number,
      'organizationId', document.organization_id, 'scopeId', document.scope_id,
      'purchaseOrderId', document.id, 'poNumber', document.po_number,
      'supplierId', document.supplier_id, 'locationId', place.id,
      'currency', document.currency, 'valueMinor', return_value, 'lines', payload_lines));
  return return_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- A supplier invoice, matched against the order and what was received
-- ---------------------------------------------------------------------------

create function app.procurement_record_supplier_invoice(
  target_purchase_order_id uuid,
  invoice_ref text,
  invoice_on date,
  subtotal_minor bigint,
  tax_minor bigint
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  document procurement.purchase_orders%rowtype;
  created uuid := gen_random_uuid();
  net_received numeric;
  tax_expected numeric;
  already_net numeric;
  already_tax numeric;
  uncovered_net bigint;
  uncovered_tax bigint;
  difference bigint;
  tax_difference bigint;
  standing text;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id;

  if acting is null
     or document.id is null
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  -- One invoice at a time per order, so two recorded together cannot each be
  -- matched against goods the other already covers.
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = document.id
     for update;

  if document.status not in ('partially_received', 'received', 'closed') then
    raise exception 'an invoice is matched against goods that were received'
      using errcode = 'RZP03';
  end if;
  if subtotal_minor is null or subtotal_minor < 0 or tax_minor is null or tax_minor < 0
     or invoice_on is null then
    raise exception 'an invoice has a date and whole non-negative amounts'
      using errcode = '23514';
  end if;

  select coalesce(sum(procurement.line_amount(
                       line.received_qty_milli - line.returned_qty_milli,
                       line.unit_price_minor)), 0),
         coalesce(sum(procurement.line_tax(
                       procurement.line_amount(
                         line.received_qty_milli - line.returned_qty_milli,
                         line.unit_price_minor),
                       line.tax_bps)), 0)
    into net_received, tax_expected
    from procurement.purchase_order_lines as line
   where line.purchase_order_id = document.id;

  -- A disputed or voided invoice claims nothing: a corrected one is matched
  -- against the same goods.
  select coalesce(sum(invoice.invoiced_subtotal_minor), 0),
         coalesce(sum(invoice.invoiced_tax_minor), 0)
    into already_net, already_tax
    from procurement.supplier_invoices as invoice
   where invoice.purchase_order_id = document.id
     and invoice.match_status not in ('voided', 'disputed');

  uncovered_net := greatest(net_received - already_net, 0)::bigint;
  uncovered_tax := greatest(tax_expected - already_tax, 0)::bigint;
  difference := subtotal_minor - uncovered_net;
  tax_difference := tax_minor - uncovered_tax;
  standing := case when difference = 0 and tax_difference = 0
                   then 'matched' else 'variance_pending_approval' end;

  insert into procurement.supplier_invoices
    (id, organization_id, scope_id, supplier_id, purchase_order_id, invoice_number,
     invoice_date, currency, invoiced_subtotal_minor, invoiced_tax_minor,
     invoiced_total_minor, po_subtotal_minor, po_total_minor, received_value_minor,
     expected_tax_minor, variance_minor, tax_variance_minor, match_status, matched_by)
  values
    (created, document.organization_id, document.scope_id, document.supplier_id,
     document.id, btrim(invoice_ref), invoice_on, document.currency, subtotal_minor,
     tax_minor, subtotal_minor + tax_minor, document.subtotal_minor, document.total_minor,
     uncovered_net, uncovered_tax, difference, tax_difference, standing, acting);

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.invoice_recorded',
    'procurement_supplier_invoice', created, null,
    jsonb_build_object('purchaseOrderId', document.id, 'matchStatus', standing,
                       'varianceMinor', difference, 'taxVarianceMinor', tax_difference));
  perform procurement.publish_event(
    document.organization_id, 'procurement.invoice_recorded',
    jsonb_build_object('invoiceId', created, 'organizationId', document.organization_id,
                       'scopeId', document.scope_id, 'purchaseOrderId', document.id,
                       'supplierId', document.supplier_id, 'matchStatus', standing,
                       'varianceMinor', difference, 'taxVarianceMinor', tax_difference));
  return created;
end;
$$;

-- Approving an exact match needs the permission and no more; approving a
-- variance, or an invoice that was disputed, also needs a reason, so the
-- person who let it through is on the record saying why.
create function app.procurement_approve_supplier_invoice(
  target_invoice_id uuid,
  why text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice procurement.supplier_invoices%rowtype;
  supplier procurement.suppliers%rowtype;
  needs_reason boolean;
  said text;
begin
  select doc.* into invoice
    from procurement.supplier_invoices as doc
   where doc.id = target_invoice_id
     for update;

  if acting is null
     or invoice.id is null
     or not procurement.gate(invoice.organization_id, invoice.scope_id, 'procurement.approve') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if invoice.match_status not in ('matched', 'variance_pending_approval', 'disputed') then
    raise exception 'that invoice cannot be approved as it stands' using errcode = 'RZP03';
  end if;

  needs_reason := invoice.match_status <> 'matched'
                  or invoice.variance_minor <> 0 or invoice.tax_variance_minor <> 0;
  if needs_reason then
    if why is null or char_length(btrim(why)) not between 3 and 500 then
      raise exception 'a variance is approved with a reason' using errcode = 'RZP08';
    end if;
    said := btrim(why);
  elsif why is not null and btrim(why) <> '' then
    said := procurement.clean_reason(why);
  end if;

  select vendor.* into supplier
    from procurement.suppliers as vendor
   where vendor.organization_id = invoice.organization_id
     and vendor.id = invoice.supplier_id;

  update procurement.supplier_invoices
     set match_status = 'approved_for_payment', approved_by = acting,
         approved_at = now(), approval_reason = said
   where id = invoice.id;

  perform procurement.record_audit(
    invoice.organization_id, invoice.scope_id, 'procurement.invoice_approved',
    'procurement_supplier_invoice', invoice.id, said,
    jsonb_build_object('varianceMinor', invoice.variance_minor,
                       'taxVarianceMinor', invoice.tax_variance_minor,
                       'totalMinor', invoice.invoiced_total_minor));
  perform procurement.publish_event(
    invoice.organization_id, 'procurement.invoice_approved',
    jsonb_build_object('invoiceId', invoice.id, 'organizationId', invoice.organization_id,
                       'scopeId', invoice.scope_id, 'purchaseOrderId', invoice.purchase_order_id,
                       'supplierId', invoice.supplier_id, 'invoiceNumber', invoice.invoice_number,
                       'currency', invoice.currency,
                       'subtotalMinor', invoice.invoiced_subtotal_minor,
                       'taxMinor', invoice.invoiced_tax_minor,
                       'totalMinor', invoice.invoiced_total_minor,
                       'varianceMinor', invoice.variance_minor,
                       'dueOn', invoice.invoice_date + supplier.payment_terms_days));
end;
$$;

create function app.procurement_dispute_supplier_invoice(
  target_invoice_id uuid,
  why text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice procurement.supplier_invoices%rowtype;
  said text;
begin
  select doc.* into invoice
    from procurement.supplier_invoices as doc
   where doc.id = target_invoice_id
     for update;

  if acting is null
     or invoice.id is null
     or not procurement.gate(invoice.organization_id, invoice.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if invoice.match_status not in ('matched', 'variance_pending_approval') then
    raise exception 'only an invoice waiting for approval is disputed' using errcode = 'RZP03';
  end if;

  said := procurement.clean_reason(why);

  update procurement.supplier_invoices
     set match_status = 'disputed', status_reason = said
   where id = invoice.id;

  perform procurement.record_audit(
    invoice.organization_id, invoice.scope_id, 'procurement.invoice_disputed',
    'procurement_supplier_invoice', invoice.id, said, '{}'::jsonb);
  perform procurement.publish_event(
    invoice.organization_id, 'procurement.invoice_disputed',
    jsonb_build_object('invoiceId', invoice.id, 'organizationId', invoice.organization_id,
                       'scopeId', invoice.scope_id, 'purchaseOrderId', invoice.purchase_order_id,
                       'supplierId', invoice.supplier_id));
end;
$$;

-- An invoice entered in error is voided, with the reason, and stops claiming
-- the goods it was matched against. One already booked to payables is reversed
-- there first: the bill is Finance's to void.
create function app.procurement_void_supplier_invoice(
  target_invoice_id uuid,
  why text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice procurement.supplier_invoices%rowtype;
  said text;
begin
  select doc.* into invoice
    from procurement.supplier_invoices as doc
   where doc.id = target_invoice_id
     for update;

  if acting is null
     or invoice.id is null
     or not procurement.gate(invoice.organization_id, invoice.scope_id, 'procurement.approve') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if invoice.match_status = 'voided' or invoice.ap_bill_id is not null then
    raise exception 'that invoice cannot be voided as it stands' using errcode = 'RZP03';
  end if;

  said := procurement.clean_reason(why);

  update procurement.supplier_invoices
     set match_status = 'voided', status_reason = said
   where id = invoice.id;

  perform procurement.record_audit(
    invoice.organization_id, invoice.scope_id, 'procurement.invoice_voided',
    'procurement_supplier_invoice', invoice.id, said, '{}'::jsonb);
end;
$$;

-- Hands an approved invoice to the payables subledger as a bill, once. The
-- books are Finance's: record_ap_bill asks for finance.manage_accounting and the
-- finance capability itself, so a Staff Member who may approve invoices but not
-- keep the books is refused there, whatever they hold here.
create function app.procurement_book_invoice_to_ap(target_invoice_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice procurement.supplier_invoices%rowtype;
  supplier procurement.suppliers%rowtype;
  order_number text;
  bill uuid;
begin
  select doc.* into invoice
    from procurement.supplier_invoices as doc
   where doc.id = target_invoice_id
     for update;

  if acting is null
     or invoice.id is null
     or not procurement.gate(invoice.organization_id, invoice.scope_id, 'procurement.approve') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if invoice.match_status <> 'approved_for_payment' then
    raise exception 'only an approved invoice is booked to payables' using errcode = 'RZP03';
  end if;
  if invoice.ap_bill_id is not null then
    return invoice.ap_bill_id;
  end if;

  select vendor.* into supplier
    from procurement.suppliers as vendor
   where vendor.organization_id = invoice.organization_id
     and vendor.id = invoice.supplier_id;
  select doc.po_number into order_number
    from procurement.purchase_orders as doc
   where doc.id = invoice.purchase_order_id;

  bill := app.record_ap_bill(
    invoice.organization_id, invoice.invoice_number, supplier.name, supplier.tax_id,
    invoice.invoice_date, invoice.invoice_date + supplier.payment_terms_days,
    invoice.currency, invoice.invoiced_total_minor, '5000',
    'Supplier invoice ' || invoice.invoice_number || ' against ' || order_number,
    'procurement.supplier_invoice', invoice.id);

  update procurement.supplier_invoices set ap_bill_id = bill where id = invoice.id;

  perform procurement.record_audit(
    invoice.organization_id, invoice.scope_id, 'procurement.invoice_booked_to_ap',
    'procurement_supplier_invoice', invoice.id, null,
    jsonb_build_object('apBillId', bill, 'totalMinor', invoice.invoiced_total_minor));
  return bill;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may run them: ranza_app, and nobody else
-- ---------------------------------------------------------------------------

revoke execute on function app.procurement_post_goods_receipt(uuid, uuid, text, jsonb, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_post_supplier_return(uuid, uuid, text, jsonb, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_record_supplier_invoice(uuid, text, date, bigint, bigint)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_approve_supplier_invoice(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_dispute_supplier_invoice(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_void_supplier_invoice(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_book_invoice_to_ap(uuid)
  from public, ranza_auth, ranza_worker;

grant execute on function app.procurement_post_goods_receipt(uuid, uuid, text, jsonb, text) to ranza_app;
grant execute on function app.procurement_post_supplier_return(uuid, uuid, text, jsonb, text) to ranza_app;
grant execute on function app.procurement_record_supplier_invoice(uuid, text, date, bigint, bigint) to ranza_app;
grant execute on function app.procurement_approve_supplier_invoice(uuid, text) to ranza_app;
grant execute on function app.procurement_dispute_supplier_invoice(uuid, text) to ranza_app;
grant execute on function app.procurement_void_supplier_invoice(uuid, text) to ranza_app;
grant execute on function app.procurement_book_invoice_to_ap(uuid) to ranza_app;

comment on function app.procurement_post_goods_receipt(uuid, uuid, text, jsonb, text) is
  'Books goods in against an approved order: the receipt, one inventory receipt movement per line, the order''s new state, an audit record and an outbox event, in one transaction. Refuses a line that would over-receive (ADR 0076).';
comment on function app.procurement_post_supplier_return(uuid, uuid, text, jsonb, text) is
  'Sends received goods back: the return, one inventory return_out movement per line under the stock guard, an audit record and an outbox event (ADR 0076).';
comment on function app.procurement_record_supplier_invoice(uuid, text, date, bigint, bigint) is
  'Records a supplier invoice and fixes its three-way match against the order and what was received, net of returns and earlier invoices (ADR 0076).';
comment on function app.procurement_book_invoice_to_ap(uuid) is
  'Hands an approved invoice to the payables subledger as a bill, once, naming the invoice as its source (ADR 0076).';
