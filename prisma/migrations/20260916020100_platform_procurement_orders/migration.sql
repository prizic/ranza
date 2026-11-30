-- platform/procurement: the commands for suppliers, the approval rule,
-- requisitions and purchase orders (blueprint 5.8, ADR 0076 Proposed).
--
-- 020000 made the tables refuse what must never happen. This and 020200 are the
-- only way in: security-definer functions in app, executable by ranza_app, each
-- of which
--
--   1. names an acting Staff Member and refuses without one;
--   2. asks the five gates of blueprint 3.5 at the row it is about to touch -
--      the Subscription, the Entitlement and the capability at the scope, the
--      caller's reach to the scope, and the permission - and answers one
--      refusal for all of them, so a caller learns nothing about which held;
--   3. writes the change, and an audit record of it, in the one statement that
--      makes it, so there is no state where the change happened and the record
--      of who made it did not (blueprint 7.4);
--   4. publishes the outbox event a consumer would act on.
--
-- The permissions: procurement.manage raises and submits (requisitions, orders,
-- invoices) and keeps the supplier register; procurement.approve decides what
-- needs a second person (a requisition, an order at or above the Organization's
-- threshold, an invoice with a variance) and sets that threshold;
-- procurement.receive books goods in and sends them back (020200).
--
-- The helpers are invoker functions in schema procurement, granted to nobody:
-- they run as the owner because only the definers call them. Helpers that are
-- not definers keep the sweep in tests/database/insert_grants.test.sql honest -
-- it counts the functions that decide something about a caller.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function procurement.gate(
  target_organization_id uuid,
  target_scope_id uuid,
  target_permission text
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
           select 1
             from public.properties as place
            where place.id = target_scope_id
              and place.organization_id = target_organization_id)
     and app.can_use_capability(target_scope_id, 'procurement', 'procurement')
     and app.has_organization_permission(target_organization_id, target_permission)
$$;

create function procurement.gate_organization(
  target_organization_id uuid,
  target_permission text
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app.can_use_capability_in_organization(target_organization_id, 'procurement', 'procurement')
     and app.has_organization_permission(target_organization_id, target_permission)
$$;

-- Why a person did it: three to five hundred characters once the ends are
-- trimmed. Null is refused here, not left to the table check, which passes it.
create function procurement.clean_reason(candidate text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if candidate is null or char_length(btrim(candidate)) not between 3 and 500 then
    raise exception 'a reason of three to five hundred characters is required'
      using errcode = '23514';
  end if;
  return btrim(candidate);
end;
$$;

create function procurement.record_audit(
  target_organization_id uuid,
  target_scope_id uuid,
  audit_action text,
  audit_subject_type text,
  audit_subject_id uuid,
  audit_reason text,
  audit_context jsonb
)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  insert into audit.records
    (organization_id, location_id, actor_id, action, subject_type, subject_id,
     reason, context)
  values
    (target_organization_id, target_scope_id, app.current_user_id(), audit_action,
     audit_subject_type, audit_subject_id, audit_reason,
     coalesce(audit_context, '{}'::jsonb))
$$;

create function procurement.publish_event(
  target_organization_id uuid,
  event_name text,
  event_payload jsonb
)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  insert into outbox.events (organization_id, event_type, payload)
  values (target_organization_id, event_name, event_payload)
$$;

-- The amount of a quantity at a price: milli-units of a unit, and minor units
-- per whole unit, so the product is divided by a thousand and rounded once, to
-- the whole minor unit. Numeric for the product so nothing overflows on the way.
create function procurement.line_amount(quantity_milli bigint, unit_price_minor bigint)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  amount numeric := round(quantity_milli::numeric * unit_price_minor::numeric / 1000);
begin
  if amount > 1000000000000000 then
    raise exception 'that amount is larger than a document may hold'
      using errcode = '23514';
  end if;
  return amount::bigint;
end;
$$;

create function procurement.line_tax(amount_minor bigint, tax_bps integer)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select round(amount_minor::numeric * tax_bps::numeric / 10000)::bigint
$$;

-- A whole non-negative number out of a JSON document. A float, a string, an
-- exponent or a negative is refused rather than rounded into something that
-- looks right.
create function procurement.whole(
  candidate jsonb,
  field text,
  fallback bigint default null
)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  found_value jsonb := candidate -> field;
begin
  if found_value is null or jsonb_typeof(found_value) = 'null' then
    if fallback is not null then
      return fallback;
    end if;
    raise exception '% is a whole number', field using errcode = '23514';
  end if;
  if jsonb_typeof(found_value) <> 'number' or (found_value #>> '{}') !~ '^[0-9]{1,15}$' then
    raise exception '% is a whole number, not negative', field using errcode = '23514';
  end if;
  return (found_value #>> '{}')::bigint;
end;
$$;

create function procurement.next_number(
  target_organization_id uuid,
  sequence_kind text,
  prefix text
)
returns text
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  issued bigint;
begin
  insert into procurement.number_sequences as counter
    (organization_id, kind, last_value)
  values (target_organization_id, sequence_kind, 1)
  on conflict (organization_id, kind)
    do update set last_value = counter.last_value + 1
  returning counter.last_value into issued;
  return prefix || '-' || lpad(issued::text, 6, '0');
end;
$$;

-- The lines of a document, read out of the JSON a caller sends and checked
-- against the items they name. Every line is in the currency of the document:
-- an item's cost and every movement of it are in the item's own.
create function procurement.parse_lines(
  target_organization_id uuid,
  document_currency text,
  raw_lines jsonb,
  price_key text,
  need_item boolean
)
returns table (
  line_number integer,
  item_id uuid,
  description text,
  quantity_milli bigint,
  unit_price_minor bigint,
  tax_bps integer,
  tolerance_bps integer
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  entry record;
  stocked inventory.items%rowtype;
  named uuid;
  text_description text;
begin
  if raw_lines is null
     or jsonb_typeof(raw_lines) <> 'array'
     or jsonb_array_length(raw_lines) not between 1 and 200 then
    raise exception 'a document has between one and two hundred lines'
      using errcode = 'RZP04';
  end if;

  for entry in
    select element.value as body, element.ordinality as ordinal
      from jsonb_array_elements(raw_lines) with ordinality as element(value, ordinality)
     order by element.ordinality
  loop
    named := nullif(entry.body ->> 'itemId', '')::uuid;
    stocked := null;

    if named is not null then
      select item.* into stocked
        from inventory.items as item
       where item.organization_id = target_organization_id
         and item.id = named;
      if stocked.id is null or not stocked.is_active then
        raise exception 'that item is not in use' using errcode = 'RZP06';
      end if;
      if stocked.currency <> document_currency then
        raise exception 'an item is bought in its own currency' using errcode = 'RZP09';
      end if;
    elsif need_item then
      raise exception 'a line needs an item before it can be ordered' using errcode = 'RZP07';
    end if;

    text_description := coalesce(nullif(btrim(entry.body ->> 'description'), ''), stocked.name);
    if text_description is null then
      raise exception 'a line needs an item or a description' using errcode = '23514';
    end if;

    line_number := entry.ordinal::integer;
    item_id := named;
    description := text_description;
    quantity_milli := procurement.whole(entry.body, 'quantityMilli');
    unit_price_minor := procurement.whole(entry.body, price_key, 0);
    tax_bps := procurement.whole(entry.body, 'taxBps', 0)::integer;
    tolerance_bps := procurement.whole(entry.body, 'toleranceBps', 0)::integer;
    if quantity_milli <= 0 then
      raise exception 'a quantity is above zero' using errcode = '23514';
    end if;
    return next;
  end loop;
end;
$$;

-- An order, its lines and its totals, written together. The caller has already
-- been through the gates; this checks only what the order itself needs.
create function procurement.insert_purchase_order(
  target_organization_id uuid,
  target_scope_id uuid,
  target_supplier_id uuid,
  from_requisition_id uuid,
  document_currency text,
  expected date,
  document_notes text,
  raw_lines jsonb
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  chosen procurement.suppliers%rowtype;
  order_id uuid := gen_random_uuid();
  order_number text;
  net numeric;
  taxes numeric;
begin
  select supplier.* into chosen
    from procurement.suppliers as supplier
   where supplier.organization_id = target_organization_id
     and supplier.id = target_supplier_id;

  if chosen.id is null or chosen.status <> 'active' then
    raise exception 'that supplier is not in use' using errcode = 'RZP06';
  end if;

  select coalesce(sum(procurement.line_amount(parsed.quantity_milli, parsed.unit_price_minor)), 0),
         coalesce(sum(procurement.line_tax(
           procurement.line_amount(parsed.quantity_milli, parsed.unit_price_minor),
           parsed.tax_bps)), 0)
    into net, taxes
    from procurement.parse_lines(
           target_organization_id, document_currency, raw_lines, 'unitPriceMinor', true) as parsed;

  if net + taxes > 1000000000000000 then
    raise exception 'that total is larger than a document may hold' using errcode = '23514';
  end if;

  order_number := procurement.next_number(target_organization_id, 'purchase_order', 'PO');

  insert into procurement.purchase_orders
    (id, organization_id, scope_id, supplier_id, requisition_id, po_number, currency,
     status, subtotal_minor, tax_minor, total_minor, expected_on, notes, created_by)
  values
    (order_id, target_organization_id, target_scope_id, target_supplier_id,
     from_requisition_id, order_number, document_currency, 'draft',
     net::bigint, taxes::bigint, (net + taxes)::bigint, expected,
     nullif(btrim(document_notes), ''), acting);

  insert into procurement.purchase_order_lines
    (organization_id, scope_id, purchase_order_id, line_number, item_id,
     description, ordered_qty_milli, unit_price_minor, tax_bps,
     over_receipt_tolerance_bps)
  select target_organization_id, target_scope_id, order_id, parsed.line_number,
         parsed.item_id, parsed.description, parsed.quantity_milli,
         parsed.unit_price_minor, parsed.tax_bps, parsed.tolerance_bps
    from procurement.parse_lines(
           target_organization_id, document_currency, raw_lines, 'unitPriceMinor', true) as parsed;

  return order_id;
end;
$$;

revoke execute on function procurement.gate(uuid, uuid, text) from public;
revoke execute on function procurement.gate_organization(uuid, text) from public;
revoke execute on function procurement.clean_reason(text) from public;
revoke execute on function procurement.record_audit(uuid, uuid, text, text, uuid, text, jsonb) from public;
revoke execute on function procurement.publish_event(uuid, text, jsonb) from public;
revoke execute on function procurement.line_amount(bigint, bigint) from public;
revoke execute on function procurement.line_tax(bigint, integer) from public;
revoke execute on function procurement.whole(jsonb, text, bigint) from public;
revoke execute on function procurement.next_number(uuid, text, text) from public;
revoke execute on function procurement.parse_lines(uuid, text, jsonb, text, boolean) from public;
revoke execute on function procurement.insert_purchase_order(
  uuid, uuid, uuid, uuid, text, date, text, jsonb) from public;

-- ---------------------------------------------------------------------------
-- Suppliers and the approval rule
-- ---------------------------------------------------------------------------

create function app.procurement_create_supplier(
  target_organization_id uuid,
  supplier_code text,
  supplier_name text,
  supplier_tax_id text,
  supplier_contact_name text,
  supplier_email text,
  supplier_phone text,
  terms_days integer,
  currency_code text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  created uuid;
begin
  if acting is null
     or not procurement.gate_organization(target_organization_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  insert into procurement.suppliers
    (organization_id, code, name, tax_id, contact_name, email, phone,
     payment_terms_days, default_currency, created_by)
  values
    (target_organization_id, upper(btrim(supplier_code)), btrim(supplier_name),
     nullif(btrim(supplier_tax_id), ''), nullif(btrim(supplier_contact_name), ''),
     nullif(btrim(supplier_email), ''), nullif(btrim(supplier_phone), ''),
     coalesce(terms_days, 30), coalesce(currency_code, 'TRY'), acting)
  returning id into created;

  perform procurement.record_audit(
    target_organization_id, null, 'procurement.supplier_created',
    'procurement_supplier', created, null,
    jsonb_build_object('paymentTermsDays', coalesce(terms_days, 30)));
  return created;
end;
$$;

create function app.procurement_update_supplier(
  target_supplier_id uuid,
  new_name text default null,
  new_tax_id text default null,
  new_contact_name text default null,
  new_email text default null,
  new_phone text default null,
  new_terms_days integer default null,
  new_status text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  chosen procurement.suppliers%rowtype;
begin
  select supplier.* into chosen
    from procurement.suppliers as supplier
   where supplier.id = target_supplier_id;

  if acting is null
     or chosen.id is null
     or not procurement.gate_organization(chosen.organization_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  update procurement.suppliers
     set name = coalesce(btrim(new_name), name),
         tax_id = coalesce(nullif(btrim(new_tax_id), ''), tax_id),
         contact_name = coalesce(nullif(btrim(new_contact_name), ''), contact_name),
         email = coalesce(nullif(btrim(new_email), ''), email),
         phone = coalesce(nullif(btrim(new_phone), ''), phone),
         payment_terms_days = coalesce(new_terms_days, payment_terms_days),
         status = coalesce(new_status, status)
   where id = chosen.id;

  perform procurement.record_audit(
    chosen.organization_id, null, 'procurement.supplier_changed',
    'procurement_supplier', chosen.id, null,
    jsonb_build_object('status', coalesce(new_status, chosen.status)));
end;
$$;

create function app.procurement_set_approval_threshold(
  target_organization_id uuid,
  currency_code text,
  threshold_minor bigint
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  before_minor bigint;
begin
  -- The person who may approve is the person who may say what needs approving.
  if acting is null
     or not procurement.gate_organization(target_organization_id, 'procurement.approve') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if threshold_minor is null or threshold_minor < 0 then
    raise exception 'a threshold is a whole number of minor units, not negative'
      using errcode = '23514';
  end if;

  select rule.auto_approve_below_minor into before_minor
    from procurement.approval_rules as rule
   where rule.organization_id = target_organization_id
     and rule.currency = currency_code;

  insert into procurement.approval_rules as rule
    (organization_id, currency, auto_approve_below_minor, updated_by)
  values (target_organization_id, currency_code, threshold_minor, acting)
  on conflict (organization_id, currency)
    do update set auto_approve_below_minor = excluded.auto_approve_below_minor,
                  updated_by = excluded.updated_by,
                  updated_at = now();

  perform procurement.record_audit(
    target_organization_id, null, 'procurement.approval_threshold_set',
    'procurement_approval_rule', target_organization_id, null,
    jsonb_build_object('currency', currency_code,
                       'beforeMinor', before_minor,
                       'afterMinor', threshold_minor));
end;
$$;

-- ---------------------------------------------------------------------------
-- Requisitions
-- ---------------------------------------------------------------------------

create function app.procurement_create_requisition(
  target_organization_id uuid,
  target_scope_id uuid,
  document_currency text,
  needed date,
  document_notes text,
  raw_lines jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  created uuid := gen_random_uuid();
begin
  if acting is null
     or not procurement.gate(target_organization_id, target_scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  insert into procurement.requisitions
    (id, organization_id, scope_id, requisition_number, currency, requested_by,
     needed_by, notes)
  values
    (created, target_organization_id, target_scope_id,
     procurement.next_number(target_organization_id, 'requisition', 'REQ'),
     document_currency, acting, needed, nullif(btrim(document_notes), ''));

  insert into procurement.requisition_lines
    (organization_id, scope_id, requisition_id, line_number, item_id, description,
     qty_milli, estimated_unit_price_minor)
  select target_organization_id, target_scope_id, created, parsed.line_number,
         parsed.item_id, parsed.description, parsed.quantity_milli,
         parsed.unit_price_minor
    from procurement.parse_lines(
           target_organization_id, document_currency, raw_lines,
           'estimatedUnitPriceMinor', false) as parsed;

  perform procurement.record_audit(
    target_organization_id, target_scope_id, 'procurement.requisition_created',
    'procurement_requisition', created, null,
    jsonb_build_object('currency', document_currency));
  return created;
end;
$$;

create function app.procurement_submit_requisition(target_requisition_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  sheet procurement.requisitions%rowtype;
begin
  select request.* into sheet
    from procurement.requisitions as request
   where request.id = target_requisition_id
     for update;

  if acting is null
     or sheet.id is null
     or not procurement.gate(sheet.organization_id, sheet.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if sheet.status <> 'draft' then
    raise exception 'only a draft requisition is submitted' using errcode = 'RZP03';
  end if;

  update procurement.requisitions set status = 'submitted' where id = sheet.id;

  perform procurement.record_audit(
    sheet.organization_id, sheet.scope_id, 'procurement.requisition_submitted',
    'procurement_requisition', sheet.id, null, '{}'::jsonb);
  perform procurement.publish_event(
    sheet.organization_id, 'procurement.requisition_submitted',
    jsonb_build_object('requisitionId', sheet.id, 'organizationId', sheet.organization_id,
                       'scopeId', sheet.scope_id, 'requisitionNumber', sheet.requisition_number));
end;
$$;

create function app.procurement_decide_requisition(
  target_requisition_id uuid,
  approve boolean,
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
  sheet procurement.requisitions%rowtype;
  said text;
begin
  select request.* into sheet
    from procurement.requisitions as request
   where request.id = target_requisition_id
     for update;

  if acting is null
     or sheet.id is null
     or not procurement.gate(sheet.organization_id, sheet.scope_id, 'procurement.approve') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if sheet.status <> 'submitted' then
    raise exception 'only a submitted requisition is decided' using errcode = 'RZP03';
  end if;

  if approve then
    said := case when why is null or btrim(why) = '' then null else procurement.clean_reason(why) end;
  else
    said := procurement.clean_reason(why);
  end if;

  update procurement.requisitions
     set status = case when approve then 'approved' else 'rejected' end,
         decided_by = acting,
         decided_at = now(),
         decision_reason = said
   where id = sheet.id;

  perform procurement.record_audit(
    sheet.organization_id, sheet.scope_id,
    case when approve then 'procurement.requisition_approved'
         else 'procurement.requisition_rejected' end,
    'procurement_requisition', sheet.id, said, '{}'::jsonb);
  perform procurement.publish_event(
    sheet.organization_id,
    case when approve then 'procurement.requisition_approved'
         else 'procurement.requisition_rejected' end,
    jsonb_build_object('requisitionId', sheet.id, 'organizationId', sheet.organization_id,
                       'scopeId', sheet.scope_id, 'requisitionNumber', sheet.requisition_number));
end;
$$;

-- An approved requisition becomes one draft order, priced at the estimate, in
-- one statement, so a request is never answered twice.
create function app.procurement_convert_requisition(
  target_requisition_id uuid,
  target_supplier_id uuid,
  expected date default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  sheet procurement.requisitions%rowtype;
  order_id uuid;
  raw_lines jsonb;
begin
  select request.* into sheet
    from procurement.requisitions as request
   where request.id = target_requisition_id
     for update;

  if acting is null
     or sheet.id is null
     or not procurement.gate(sheet.organization_id, sheet.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if sheet.status <> 'approved' then
    raise exception 'only an approved requisition becomes an order' using errcode = 'RZP03';
  end if;

  select jsonb_agg(jsonb_build_object(
           'itemId', line.item_id,
           'description', line.description,
           'quantityMilli', line.qty_milli,
           'unitPriceMinor', line.estimated_unit_price_minor)
         order by line.line_number)
    into raw_lines
    from procurement.requisition_lines as line
   where line.requisition_id = sheet.id;

  order_id := procurement.insert_purchase_order(
    sheet.organization_id, sheet.scope_id, target_supplier_id, sheet.id,
    sheet.currency, coalesce(expected, sheet.needed_by), sheet.notes, raw_lines);

  update procurement.requisitions set status = 'converted' where id = sheet.id;

  perform procurement.record_audit(
    sheet.organization_id, sheet.scope_id, 'procurement.requisition_converted',
    'procurement_requisition', sheet.id, null,
    jsonb_build_object('purchaseOrderId', order_id));
  perform procurement.record_audit(
    sheet.organization_id, sheet.scope_id, 'procurement.purchase_order_created',
    'procurement_purchase_order', order_id, null,
    jsonb_build_object('requisitionId', sheet.id));
  return order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Purchase orders
-- ---------------------------------------------------------------------------

create function app.procurement_create_purchase_order(
  target_organization_id uuid,
  target_scope_id uuid,
  target_supplier_id uuid,
  document_currency text,
  expected date,
  document_notes text,
  raw_lines jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  created uuid;
begin
  if acting is null
     or not procurement.gate(target_organization_id, target_scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  created := procurement.insert_purchase_order(
    target_organization_id, target_scope_id, target_supplier_id, null,
    document_currency, expected, document_notes, raw_lines);

  perform procurement.record_audit(
    target_organization_id, target_scope_id, 'procurement.purchase_order_created',
    'procurement_purchase_order', created, null,
    jsonb_build_object('supplierId', target_supplier_id, 'currency', document_currency));
  return created;
end;
$$;

-- Submitting is where the threshold bites: below it the order is approved on
-- the spot and says so; at or above it, it waits for procurement.approve.
create function app.procurement_submit_purchase_order(target_purchase_order_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  document procurement.purchase_orders%rowtype;
  threshold bigint;
  next_status text;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id
     for update;

  if acting is null
     or document.id is null
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if document.status <> 'draft' then
    raise exception 'only a draft order is submitted' using errcode = 'RZP03';
  end if;

  select coalesce(
           (select rule.auto_approve_below_minor
              from procurement.approval_rules as rule
             where rule.organization_id = document.organization_id
               and rule.currency = document.currency),
           0)
    into threshold;

  if document.total_minor < threshold then
    next_status := 'approved';
    update procurement.purchase_orders
       set status = 'approved', submitted_at = now(),
           approved_by = acting, approved_at = now(), auto_approved = true
     where id = document.id;
  else
    next_status := 'pending_approval';
    update procurement.purchase_orders
       set status = 'pending_approval', submitted_at = now()
     where id = document.id;
  end if;

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.purchase_order_submitted',
    'procurement_purchase_order', document.id, null,
    jsonb_build_object('status', next_status, 'totalMinor', document.total_minor,
                       'thresholdMinor', threshold));
  perform procurement.publish_event(
    document.organization_id,
    case when next_status = 'approved' then 'procurement.purchase_order_approved'
         else 'procurement.purchase_order_submitted' end,
    jsonb_build_object('purchaseOrderId', document.id, 'organizationId', document.organization_id,
                       'scopeId', document.scope_id, 'poNumber', document.po_number,
                       'currency', document.currency, 'totalMinor', document.total_minor,
                       'autoApproved', next_status = 'approved'));
  return next_status;
end;
$$;

create function app.procurement_approve_purchase_order(target_purchase_order_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  document procurement.purchase_orders%rowtype;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id
     for update;

  if acting is null
     or document.id is null
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.approve') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if document.status <> 'pending_approval' then
    raise exception 'only an order waiting for approval is approved' using errcode = 'RZP03';
  end if;

  update procurement.purchase_orders
     set status = 'approved', approved_by = acting, approved_at = now()
   where id = document.id;

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.purchase_order_approved',
    'procurement_purchase_order', document.id, null,
    jsonb_build_object('totalMinor', document.total_minor));
  perform procurement.publish_event(
    document.organization_id, 'procurement.purchase_order_approved',
    jsonb_build_object('purchaseOrderId', document.id, 'organizationId', document.organization_id,
                       'scopeId', document.scope_id, 'poNumber', document.po_number,
                       'currency', document.currency, 'totalMinor', document.total_minor,
                       'autoApproved', false));
end;
$$;

create function app.procurement_cancel_purchase_order(
  target_purchase_order_id uuid,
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
  document procurement.purchase_orders%rowtype;
  said text;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id
     for update;

  if acting is null
     or document.id is null
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if document.status not in ('draft', 'pending_approval', 'approved') then
    raise exception 'an order that has received goods is closed, not cancelled'
      using errcode = 'RZP03';
  end if;

  said := procurement.clean_reason(why);

  update procurement.purchase_orders
     set status = 'cancelled', cancelled_by = acting, cancelled_at = now(),
         cancel_reason = said
   where id = document.id;

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.purchase_order_cancelled',
    'procurement_purchase_order', document.id, said, '{}'::jsonb);
  perform procurement.publish_event(
    document.organization_id, 'procurement.purchase_order_cancelled',
    jsonb_build_object('purchaseOrderId', document.id, 'organizationId', document.organization_id,
                       'scopeId', document.scope_id, 'poNumber', document.po_number));
end;
$$;

-- An order that has received something is finished, not cancelled. Closing one
-- that is still short says why: nobody is waiting for the rest.
create function app.procurement_close_purchase_order(
  target_purchase_order_id uuid,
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
  document procurement.purchase_orders%rowtype;
  still_short boolean;
  said text;
begin
  select doc.* into document
    from procurement.purchase_orders as doc
   where doc.id = target_purchase_order_id
     for update;

  if acting is null
     or document.id is null
     or not procurement.gate(document.organization_id, document.scope_id, 'procurement.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if document.status not in ('partially_received', 'received') then
    raise exception 'only an order that has received goods is closed' using errcode = 'RZP03';
  end if;

  select exists (select 1
                   from procurement.purchase_order_lines as line
                  where line.purchase_order_id = document.id
                    and line.received_qty_milli < line.ordered_qty_milli)
    into still_short;

  if still_short then
    said := procurement.clean_reason(why);
  elsif why is not null and btrim(why) <> '' then
    said := procurement.clean_reason(why);
  end if;

  update procurement.purchase_orders
     set status = 'closed', closed_at = now()
   where id = document.id;

  perform procurement.record_audit(
    document.organization_id, document.scope_id, 'procurement.purchase_order_closed',
    'procurement_purchase_order', document.id, said,
    jsonb_build_object('closedShort', still_short));
  perform procurement.publish_event(
    document.organization_id, 'procurement.purchase_order_closed',
    jsonb_build_object('purchaseOrderId', document.id, 'organizationId', document.organization_id,
                       'scopeId', document.scope_id, 'poNumber', document.po_number,
                       'closedShort', still_short));
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may run them: ranza_app, and nobody else
-- ---------------------------------------------------------------------------

revoke execute on function app.procurement_create_supplier(
  uuid, text, text, text, text, text, text, integer, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_update_supplier(
  uuid, text, text, text, text, text, integer, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_set_approval_threshold(uuid, text, bigint)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_create_requisition(
  uuid, uuid, text, date, text, jsonb)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_submit_requisition(uuid)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_decide_requisition(uuid, boolean, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_convert_requisition(uuid, uuid, date)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_create_purchase_order(
  uuid, uuid, uuid, text, date, text, jsonb)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_submit_purchase_order(uuid)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_approve_purchase_order(uuid)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_cancel_purchase_order(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.procurement_close_purchase_order(uuid, text)
  from public, ranza_auth, ranza_worker;

grant execute on function app.procurement_create_supplier(
  uuid, text, text, text, text, text, text, integer, text) to ranza_app;
grant execute on function app.procurement_update_supplier(
  uuid, text, text, text, text, text, integer, text) to ranza_app;
grant execute on function app.procurement_set_approval_threshold(uuid, text, bigint) to ranza_app;
grant execute on function app.procurement_create_requisition(
  uuid, uuid, text, date, text, jsonb) to ranza_app;
grant execute on function app.procurement_submit_requisition(uuid) to ranza_app;
grant execute on function app.procurement_decide_requisition(uuid, boolean, text) to ranza_app;
grant execute on function app.procurement_convert_requisition(uuid, uuid, date) to ranza_app;
grant execute on function app.procurement_create_purchase_order(
  uuid, uuid, uuid, text, date, text, jsonb) to ranza_app;
grant execute on function app.procurement_submit_purchase_order(uuid) to ranza_app;
grant execute on function app.procurement_approve_purchase_order(uuid) to ranza_app;
grant execute on function app.procurement_cancel_purchase_order(uuid, text) to ranza_app;
grant execute on function app.procurement_close_purchase_order(uuid, text) to ranza_app;

comment on function app.procurement_submit_purchase_order(uuid) is
  'Submits a draft order: approved on the spot when its total is below the Organization''s threshold for the currency, otherwise waiting for procurement.approve (ADR 0076).';
comment on function app.procurement_convert_requisition(uuid, uuid, date) is
  'Turns an approved requisition into one draft order, once (ADR 0076).';
