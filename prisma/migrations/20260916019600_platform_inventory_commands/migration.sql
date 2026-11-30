-- platform/inventory: the commands (blueprint 5.7, ADR 0075 Proposed).
--
-- 019500 made the tables refuse what must never happen. This is the only way
-- in: eleven security-definer functions in app, executable by ranza_app, each
-- of which
--
--   1. names an acting Staff Member and refuses without one;
--   2. asks the five gates of blueprint 3.5 at the row it is about to touch -
--      the Subscription, the Entitlement and the capability at the scope, the
--      caller's reach to the scope, and the permission - and answers one
--      refusal for all of them, so a caller learns nothing about which held;
--   3. writes the change, and an audit record of it, in the one statement
--      that makes it, so there is no state where the change happened and the
--      record of who made it did not (blueprint 7.4);
--   4. publishes the outbox event a consumer would act on.
--
-- The permission is inventory.manage for everyday stock work (receipts, issues,
-- transfers, wastage, items, locations, starting a count) and inventory.adjust
-- for what changes the books after the fact (posting a count, a reversal).
--
-- The helpers are invoker functions in schema inventory, granted to nobody:
-- they run as the owner because only the definers call them. Helpers that are
-- not definers keep the sweep in tests/database/insert_grants.test.sql honest -
-- it counts the functions that decide something about a caller.
--
-- Idempotency. A key is spent by one movement, per Organization. A retry of the
-- same request finds that movement and returns it, without a second row, a
-- second audit record or a second event; the same key for a different request
-- is RZI02. A transfer carries its key on the outgoing leg only.
--
-- Lock order. A movement takes one stock lock (item, location) in the ledger's
-- trigger. A command that touches two locations of one item takes both first,
-- lowest location id first, so two transfers in opposite directions cannot wait
-- on each other. A count takes its locks in item order.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function inventory.gate(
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
     and app.can_use_capability(target_scope_id, 'inventory', 'inventory')
     and app.has_organization_permission(target_organization_id, target_permission)
$$;

create function inventory.gate_organization(
  target_organization_id uuid,
  target_permission text
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app.can_use_capability_in_organization(target_organization_id, 'inventory', 'inventory')
     and app.has_organization_permission(target_organization_id, target_permission)
$$;

-- Why a person did it: three to five hundred characters once the ends are
-- trimmed. Null is refused here, not left to the table check, which passes it.
create function inventory.clean_reason(candidate text)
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

-- What the stock that came in cost on average, per whole unit, in minor units.
-- An item nothing has come in for costs what its default says.
create function inventory.average_unit_cost(
  target_organization_id uuid,
  target_item_id uuid
)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select round(sum(movement.delta_milli::numeric * movement.unit_cost_minor)
                  / sum(movement.delta_milli::numeric))::bigint
       from inventory.movements as movement
      where movement.organization_id = target_organization_id
        and movement.item_id = target_item_id
        and movement.delta_milli > 0),
    (select item.default_unit_cost_minor
       from inventory.items as item
      where item.organization_id = target_organization_id
        and item.id = target_item_id),
    0)
$$;

create function inventory.record_audit(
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

create function inventory.publish_event(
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

-- One movement, and what follows from it. The trigger on the ledger has
-- already taken the stock lock and refused a negative balance by the time the
-- insert returns, so the sum read straight after is the balance this writer
-- holds the lock on: nobody else can commit a movement for the pair until this
-- transaction ends.
create function inventory.write_movement(
  target_organization_id uuid,
  target_scope_id uuid,
  target_item_id uuid,
  target_location_id uuid,
  kind text,
  delta bigint,
  unit_cost bigint,
  money text,
  why text,
  from_type text,
  from_id uuid,
  paired_id uuid,
  idempotency text,
  movement_id uuid
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  after_milli bigint;
  reorder_milli bigint;
begin
  insert into inventory.movements
    (id, organization_id, scope_id, item_id, location_id, movement_type,
     delta_milli, unit_cost_minor, currency, reason, reference_type,
     reference_id, paired_movement_id, idempotency_key, recorded_by)
  values
    (movement_id, target_organization_id, target_scope_id, target_item_id,
     target_location_id, kind, delta, unit_cost, money, why, from_type,
     from_id, paired_id, idempotency, app.current_user_id());

  select coalesce(sum(movement.delta_milli), 0) into after_milli
    from inventory.movements as movement
   where movement.item_id = target_item_id
     and movement.location_id = target_location_id;

  select item.reorder_level_milli into reorder_milli
    from inventory.items as item
   where item.organization_id = target_organization_id
     and item.id = target_item_id;

  perform inventory.publish_event(
    target_organization_id,
    'inventory.movement_posted',
    jsonb_build_object(
      'movementId', movement_id,
      'organizationId', target_organization_id,
      'scopeId', target_scope_id,
      'itemId', target_item_id,
      'locationId', target_location_id,
      'movementType', kind,
      'deltaMilli', delta,
      'onHandMilli', after_milli,
      'unitCostMinor', unit_cost,
      'currency', money,
      'referenceType', from_type,
      'referenceId', from_id));

  if reorder_milli > 0
     and after_milli <= reorder_milli
     and after_milli - delta > reorder_milli then
    perform inventory.publish_event(
      target_organization_id,
      'inventory.low_stock_reached',
      jsonb_build_object(
        'organizationId', target_organization_id,
        'scopeId', target_scope_id,
        'itemId', target_item_id,
        'locationId', target_location_id,
        'onHandMilli', after_milli,
        'reorderLevelMilli', reorder_milli,
        'movementId', movement_id));
  end if;

  return movement_id;
end;
$$;

revoke execute on function inventory.gate(uuid, uuid, text) from public;
revoke execute on function inventory.gate_organization(uuid, text) from public;
revoke execute on function inventory.clean_reason(text) from public;
revoke execute on function inventory.average_unit_cost(uuid, uuid) from public;
revoke execute on function inventory.record_audit(uuid, uuid, text, text, uuid, text, jsonb) from public;
revoke execute on function inventory.publish_event(uuid, text, jsonb) from public;
revoke execute on function inventory.write_movement(
  uuid, uuid, uuid, uuid, text, bigint, bigint, text, text, text, uuid, uuid, text, uuid) from public;

-- ---------------------------------------------------------------------------
-- Items and locations
-- ---------------------------------------------------------------------------

create function app.inventory_create_location(
  target_organization_id uuid,
  target_scope_id uuid,
  location_code text,
  location_name text,
  kind text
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
     or not inventory.gate(target_organization_id, target_scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  insert into inventory.locations
    (organization_id, scope_id, code, name, location_type)
  values
    (target_organization_id, target_scope_id, upper(btrim(location_code)),
     btrim(location_name), kind)
  returning id into created;

  perform inventory.record_audit(
    target_organization_id, target_scope_id, 'inventory.location_created',
    'inventory_location', created, null,
    jsonb_build_object('locationType', kind));
  return created;
end;
$$;

create function app.inventory_update_location(
  target_location_id uuid,
  new_name text default null,
  new_is_active boolean default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  place inventory.locations%rowtype;
begin
  select * into place from inventory.locations as candidate
   where candidate.id = target_location_id;

  if acting is null
     or not found
     or not inventory.gate(place.organization_id, place.scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  update inventory.locations
     set name = coalesce(btrim(new_name), name),
         is_active = coalesce(new_is_active, is_active)
   where id = place.id;

  perform inventory.record_audit(
    place.organization_id, place.scope_id, 'inventory.location_changed',
    'inventory_location', place.id, null,
    jsonb_build_object('active', coalesce(new_is_active, place.is_active)));
end;
$$;

create function app.inventory_create_item(
  target_organization_id uuid,
  item_sku text,
  item_name text,
  item_category text,
  item_uom text,
  item_reorder_level_milli bigint,
  item_default_unit_cost_minor bigint,
  item_currency text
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
     or not inventory.gate_organization(target_organization_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  insert into inventory.items
    (organization_id, sku, name, category, uom, reorder_level_milli,
     default_unit_cost_minor, currency)
  values
    (target_organization_id, btrim(item_sku), btrim(item_name), btrim(item_category),
     item_uom, coalesce(item_reorder_level_milli, 0),
     coalesce(item_default_unit_cost_minor, 0), item_currency)
  returning id into created;

  perform inventory.record_audit(
    target_organization_id, null, 'inventory.item_created',
    'inventory_item', created, null,
    jsonb_build_object('uom', item_uom, 'currency', item_currency));
  return created;
end;
$$;

create function app.inventory_update_item(
  target_item_id uuid,
  new_name text default null,
  new_category text default null,
  new_reorder_level_milli bigint default null,
  new_default_unit_cost_minor bigint default null,
  new_is_active boolean default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  stocked inventory.items%rowtype;
begin
  select * into stocked from inventory.items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or not found
     or not inventory.gate_organization(stocked.organization_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  update inventory.items
     set name = coalesce(btrim(new_name), name),
         category = coalesce(btrim(new_category), category),
         reorder_level_milli = coalesce(new_reorder_level_milli, reorder_level_milli),
         default_unit_cost_minor = coalesce(new_default_unit_cost_minor, default_unit_cost_minor),
         is_active = coalesce(new_is_active, is_active)
   where id = stocked.id;

  perform inventory.record_audit(
    stocked.organization_id, null, 'inventory.item_changed',
    'inventory_item', stocked.id, null,
    jsonb_build_object('active', coalesce(new_is_active, stocked.is_active)));
end;
$$;

-- ---------------------------------------------------------------------------
-- A receipt, an issue, a wastage, a return to the supplier
-- ---------------------------------------------------------------------------

create function app.inventory_post_movement(
  target_scope_id uuid,
  target_item_id uuid,
  target_location_id uuid,
  kind text,
  delta bigint,
  unit_cost_minor bigint default null,
  why text default null,
  from_type text default null,
  from_id uuid default null,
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
  place inventory.locations%rowtype;
  stocked inventory.items%rowtype;
  prior inventory.movements%rowtype;
  cost bigint;
  created uuid;
begin
  select * into place from inventory.locations as candidate
   where candidate.id = target_location_id
     and candidate.scope_id = target_scope_id;
  select * into stocked from inventory.items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or place.id is null
     or stocked.id is null
     or stocked.organization_id <> place.organization_id
     or not inventory.gate(place.organization_id, place.scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if kind not in ('receipt', 'issue', 'wastage', 'return_out') then
    raise exception 'a transfer, a count adjustment and a reversal have commands of their own'
      using errcode = '23514';
  end if;
  if delta is null or delta = 0
     or (kind = 'receipt' and delta < 0)
     or (kind <> 'receipt' and delta > 0) then
    raise exception 'a receipt adds stock and the others take it away'
      using errcode = '23514';
  end if;
  if not place.is_active or not stocked.is_active then
    raise exception 'that item or location is no longer in use'
      using errcode = 'RZI06';
  end if;

  why := inventory.clean_reason(why);

  if idempotency is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'inventory:key:' || place.organization_id::text || ':' || idempotency, 0));
    select * into prior from inventory.movements as candidate
     where candidate.organization_id = place.organization_id
       and candidate.idempotency_key = idempotency;
    if found then
      if prior.item_id = stocked.id
         and prior.location_id = place.id
         and prior.movement_type = kind
         and prior.delta_milli = delta then
        return prior.id;
      end if;
      raise exception 'that idempotency key was used for a different movement'
        using errcode = 'RZI02';
    end if;
  end if;

  if kind = 'receipt' then
    cost := coalesce(unit_cost_minor, stocked.default_unit_cost_minor);
    if cost < 0 then
      raise exception 'a unit cost is not negative'
        using errcode = '23514';
    end if;
  else
    cost := inventory.average_unit_cost(stocked.organization_id, stocked.id);
  end if;

  created := inventory.write_movement(
    place.organization_id, place.scope_id, stocked.id, place.id, kind, delta,
    cost, stocked.currency, why, from_type, from_id, null, idempotency,
    gen_random_uuid());

  perform inventory.record_audit(
    place.organization_id, place.scope_id, 'inventory.movement_posted',
    'inventory_movement', created, why,
    jsonb_build_object('itemId', stocked.id, 'locationId', place.id,
                       'movementType', kind, 'deltaMilli', delta));
  return created;
end;
$$;

-- ---------------------------------------------------------------------------
-- A transfer: both legs, or neither
-- ---------------------------------------------------------------------------

create function app.inventory_transfer(
  target_item_id uuid,
  from_location_id uuid,
  to_location_id uuid,
  quantity_milli bigint,
  why text,
  idempotency text default null
)
returns table (out_movement_id uuid, in_movement_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  source inventory.locations%rowtype;
  destination inventory.locations%rowtype;
  stocked inventory.items%rowtype;
  prior inventory.movements%rowtype;
  cost bigint;
begin
  select * into source from inventory.locations as candidate
   where candidate.id = from_location_id;
  select * into destination from inventory.locations as candidate
   where candidate.id = to_location_id;
  select * into stocked from inventory.items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or source.id is null
     or destination.id is null
     or stocked.id is null
     or stocked.organization_id <> source.organization_id
     or not inventory.gate(source.organization_id, source.scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if source.id = destination.id
     or destination.organization_id <> source.organization_id
     or destination.scope_id <> source.scope_id then
    raise exception 'a transfer is between two different locations of one scope'
      using errcode = 'RZI05';
  end if;
  if quantity_milli is null or quantity_milli <= 0 then
    raise exception 'a transfer moves a positive quantity'
      using errcode = '23514';
  end if;
  if not source.is_active or not destination.is_active or not stocked.is_active then
    raise exception 'that item or location is no longer in use'
      using errcode = 'RZI06';
  end if;

  why := inventory.clean_reason(why);

  if idempotency is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'inventory:key:' || source.organization_id::text || ':' || idempotency, 0));
    select * into prior from inventory.movements as candidate
     where candidate.organization_id = source.organization_id
       and candidate.idempotency_key = idempotency;
    if found then
      if prior.item_id = stocked.id
         and prior.location_id = source.id
         and prior.movement_type = 'transfer_out'
         and prior.delta_milli = - quantity_milli then
        out_movement_id := prior.id;
        in_movement_id := prior.paired_movement_id;
        return next;
        return;
      end if;
      raise exception 'that idempotency key was used for a different movement'
        using errcode = 'RZI02';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    inventory.stock_key(stocked.id, least(source.id, destination.id)));
  perform pg_catalog.pg_advisory_xact_lock(
    inventory.stock_key(stocked.id, greatest(source.id, destination.id)));

  cost := inventory.average_unit_cost(stocked.organization_id, stocked.id);
  out_movement_id := gen_random_uuid();
  in_movement_id := gen_random_uuid();

  perform inventory.write_movement(
    source.organization_id, source.scope_id, stocked.id, source.id,
    'transfer_out', - quantity_milli, cost, stocked.currency, why,
    null, null, in_movement_id, idempotency, out_movement_id);
  perform inventory.write_movement(
    destination.organization_id, destination.scope_id, stocked.id, destination.id,
    'transfer_in', quantity_milli, cost, stocked.currency, why,
    null, null, out_movement_id, null, in_movement_id);

  perform inventory.record_audit(
    source.organization_id, source.scope_id, 'inventory.stock_transferred',
    'inventory_movement', out_movement_id, why,
    jsonb_build_object('itemId', stocked.id, 'locationId', source.id,
                       'toLocationId', destination.id, 'quantityMilli', quantity_milli,
                       'pairedMovementId', in_movement_id));
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- A reversal: the opposite movement, once, for both legs of a transfer
-- ---------------------------------------------------------------------------

create function app.inventory_reverse_movement(
  target_movement_id uuid,
  why text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  original inventory.movements%rowtype;
  partner inventory.movements%rowtype;
  reversal_id uuid := gen_random_uuid();
  partner_reversal_id uuid := gen_random_uuid();
begin
  select * into original from inventory.movements as candidate
   where candidate.id = target_movement_id;

  if acting is null
     or not found
     or not inventory.gate(original.organization_id, original.scope_id, 'inventory.adjust') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  why := inventory.clean_reason(why);

  -- Two people pressing Reverse on one movement, or on the two legs of one
  -- transfer, must be told "already reversed" and not whatever the stock guard
  -- happens to say second. The check below reads committed rows, so it has to
  -- run after whoever is ahead has committed: one lock per movement, or per
  -- pair, taken before looking.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'inventory:reverse:' || least(original.id, coalesce(original.paired_movement_id, original.id))::text,
      0));

  if original.movement_type = 'reversal'
     or exists (
          select 1 from inventory.movements as answer
           where answer.organization_id = original.organization_id
             and answer.movement_type = 'reversal'
             and answer.reference_id = original.id) then
    raise exception 'that movement is a reversal or has already been reversed'
      using errcode = 'RZI03';
  end if;

  if original.paired_movement_id is not null then
    select * into partner from inventory.movements as candidate
     where candidate.organization_id = original.organization_id
       and candidate.id = original.paired_movement_id;
    perform pg_catalog.pg_advisory_xact_lock(
      inventory.stock_key(original.item_id, least(original.location_id, partner.location_id)));
    perform pg_catalog.pg_advisory_xact_lock(
      inventory.stock_key(original.item_id, greatest(original.location_id, partner.location_id)));
  end if;

  perform inventory.write_movement(
    original.organization_id, original.scope_id, original.item_id,
    original.location_id, 'reversal', - original.delta_milli,
    original.unit_cost_minor, original.currency, why, 'movement', original.id,
    case when partner.id is null then null else partner_reversal_id end,
    null, reversal_id);

  if partner.id is not null then
    perform inventory.write_movement(
      partner.organization_id, partner.scope_id, partner.item_id,
      partner.location_id, 'reversal', - partner.delta_milli,
      partner.unit_cost_minor, partner.currency, why, 'movement', partner.id,
      reversal_id, null, partner_reversal_id);
  end if;

  perform inventory.record_audit(
    original.organization_id, original.scope_id, 'inventory.movement_reversed',
    'inventory_movement', original.id, why,
    jsonb_build_object('itemId', original.item_id, 'locationId', original.location_id,
                       'movementType', original.movement_type,
                       'deltaMilli', original.delta_milli,
                       'reversalId', reversal_id));
  return reversal_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- A stock count: started, counted line by line, then posted once
-- ---------------------------------------------------------------------------

create function app.inventory_start_stock_count(
  target_location_id uuid,
  count_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  place inventory.locations%rowtype;
  created uuid;
begin
  select * into place from inventory.locations as candidate
   where candidate.id = target_location_id;

  if acting is null
     or not found
     or not inventory.gate(place.organization_id, place.scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if not place.is_active then
    raise exception 'that item or location is no longer in use'
      using errcode = 'RZI06';
  end if;

  insert into inventory.stock_counts
    (organization_id, scope_id, location_id, note, created_by)
  values
    (place.organization_id, place.scope_id, place.id,
     nullif(btrim(count_note), ''), acting)
  returning id into created;

  perform inventory.record_audit(
    place.organization_id, place.scope_id, 'inventory.stock_count_started',
    'inventory_stock_count', created, null,
    jsonb_build_object('locationId', place.id));
  return created;
end;
$$;

-- Counted is the quantity found on the shelf, in milli-units. Null takes the
-- item off the count again: it is skipped when the count is posted.
create function app.inventory_record_count_line(
  target_count_id uuid,
  target_item_id uuid,
  counted bigint
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  sheet inventory.stock_counts%rowtype;
  stocked inventory.items%rowtype;
begin
  select * into sheet from inventory.stock_counts as candidate
   where candidate.id = target_count_id
   for update;
  select * into stocked from inventory.items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or sheet.id is null
     or stocked.id is null
     or stocked.organization_id <> sheet.organization_id
     or not inventory.gate(sheet.organization_id, sheet.scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if sheet.status <> 'draft' then
    raise exception 'a stock count that was posted or cancelled is history'
      using errcode = 'RZI04';
  end if;
  if not stocked.is_active then
    raise exception 'that item or location is no longer in use'
      using errcode = 'RZI06';
  end if;
  if counted is not null and counted < 0 then
    raise exception 'a counted quantity is not negative'
      using errcode = '23514';
  end if;

  insert into inventory.stock_count_lines
    (organization_id, scope_id, count_id, item_id, counted_milli)
  values
    (sheet.organization_id, sheet.scope_id, sheet.id, stocked.id, counted)
  on conflict (count_id, item_id)
  do update set counted_milli = excluded.counted_milli;
end;
$$;

-- Variance is the count less what the ledger says under the lock, at the moment
-- of posting, so a movement made while the shelf was being counted is not
-- adjusted away. Answers how many adjustments it wrote.
create function app.inventory_post_stock_count(target_count_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  sheet inventory.stock_counts%rowtype;
  line record;
  system_now bigint;
  difference bigint;
  adjusted integer := 0;
  counted_lines integer := 0;
begin
  select * into sheet from inventory.stock_counts as candidate
   where candidate.id = target_count_id
   for update;

  if acting is null
     or not found
     or not inventory.gate(sheet.organization_id, sheet.scope_id, 'inventory.adjust') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if sheet.status <> 'draft' then
    raise exception 'a stock count that was posted or cancelled is history'
      using errcode = 'RZI04';
  end if;

  for line in
    select entry.id as line_id, entry.item_id, entry.counted_milli, item.currency
      from inventory.stock_count_lines as entry
      join inventory.items as item
        on item.organization_id = entry.organization_id and item.id = entry.item_id
     where entry.count_id = sheet.id
       and entry.counted_milli is not null
     order by entry.item_id
  loop
    counted_lines := counted_lines + 1;

    perform pg_catalog.pg_advisory_xact_lock(
      inventory.stock_key(line.item_id, sheet.location_id));
    select coalesce(sum(movement.delta_milli), 0) into system_now
      from inventory.movements as movement
     where movement.item_id = line.item_id
       and movement.location_id = sheet.location_id;
    difference := line.counted_milli - system_now;

    update inventory.stock_count_lines
       set system_milli = system_now,
           variance_milli = difference
     where id = line.line_id;

    if difference <> 0 then
      perform inventory.write_movement(
        sheet.organization_id, sheet.scope_id, line.item_id, sheet.location_id,
        'count_adjustment', difference,
        inventory.average_unit_cost(sheet.organization_id, line.item_id),
        line.currency, 'Physical stock count', 'stock_count', sheet.id,
        null, null, gen_random_uuid());
      adjusted := adjusted + 1;
    end if;
  end loop;

  if counted_lines = 0 then
    raise exception 'a stock count with nothing counted is not posted'
      using errcode = 'RZI04';
  end if;

  update inventory.stock_counts
     set status = 'posted', posted_by = acting, posted_at = now(), adjustments = adjusted
   where id = sheet.id;

  perform inventory.record_audit(
    sheet.organization_id, sheet.scope_id, 'inventory.stock_count_posted',
    'inventory_stock_count', sheet.id, null,
    jsonb_build_object('locationId', sheet.location_id, 'adjustments', adjusted,
                       'counted', counted_lines));
  return adjusted;
end;
$$;

create function app.inventory_cancel_stock_count(target_count_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  sheet inventory.stock_counts%rowtype;
begin
  select * into sheet from inventory.stock_counts as candidate
   where candidate.id = target_count_id
   for update;

  if acting is null
     or not found
     or not inventory.gate(sheet.organization_id, sheet.scope_id, 'inventory.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;
  if sheet.status <> 'draft' then
    raise exception 'a stock count that was posted or cancelled is history'
      using errcode = 'RZI04';
  end if;

  update inventory.stock_counts
     set status = 'cancelled'
   where id = sheet.id;

  perform inventory.record_audit(
    sheet.organization_id, sheet.scope_id, 'inventory.stock_count_cancelled',
    'inventory_stock_count', sheet.id, null,
    jsonb_build_object('locationId', sheet.location_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may run them: ranza_app, and nobody else
-- ---------------------------------------------------------------------------

revoke execute on function app.inventory_create_location(uuid, uuid, text, text, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_update_location(uuid, text, boolean)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_create_item(uuid, text, text, text, text, bigint, bigint, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_update_item(uuid, text, text, bigint, bigint, boolean)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_post_movement(uuid, uuid, uuid, text, bigint, bigint, text, text, uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_transfer(uuid, uuid, uuid, bigint, text, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_reverse_movement(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_start_stock_count(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_record_count_line(uuid, uuid, bigint)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_post_stock_count(uuid)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.inventory_cancel_stock_count(uuid)
  from public, ranza_auth, ranza_worker;

grant execute on function app.inventory_create_location(uuid, uuid, text, text, text) to ranza_app;
grant execute on function app.inventory_update_location(uuid, text, boolean) to ranza_app;
grant execute on function app.inventory_create_item(uuid, text, text, text, text, bigint, bigint, text) to ranza_app;
grant execute on function app.inventory_update_item(uuid, text, text, bigint, bigint, boolean) to ranza_app;
grant execute on function app.inventory_post_movement(uuid, uuid, uuid, text, bigint, bigint, text, text, uuid, text) to ranza_app;
grant execute on function app.inventory_transfer(uuid, uuid, uuid, bigint, text, text) to ranza_app;
grant execute on function app.inventory_reverse_movement(uuid, text) to ranza_app;
grant execute on function app.inventory_start_stock_count(uuid, text) to ranza_app;
grant execute on function app.inventory_record_count_line(uuid, uuid, bigint) to ranza_app;
grant execute on function app.inventory_post_stock_count(uuid) to ranza_app;
grant execute on function app.inventory_cancel_stock_count(uuid) to ranza_app;

comment on function app.inventory_post_movement(uuid, uuid, uuid, text, bigint, bigint, text, text, uuid, text) is
  'A receipt, issue, wastage or return to the supplier, under the five gates, with a mandatory reason, an audit record and an outbox event (ADR 0075).';
comment on function app.inventory_transfer(uuid, uuid, uuid, bigint, text, text) is
  'Both legs of a transfer in one transaction, linked to each other (ADR 0075).';
comment on function app.inventory_reverse_movement(uuid, text) is
  'The opposite of one movement, once; both legs of a transfer together (ADR 0075).';
comment on function app.inventory_post_stock_count(uuid) is
  'Posts a draft count: variance against the ledger under the lock, one count adjustment per non-zero variance (ADR 0075).';
