-- Food and beverage: the order commands (blueprint 5.6, ADR 0077 Proposed).
--
-- Opening an order, adding a line, firing it to the kitchen, moving a ticket,
-- voiding, discounting and settling. Each is a security-definer function in
-- app, executable by ranza_app, that names an acting Staff Member, asks the
-- five gates of blueprint 3.5 at the Property the order is at, writes, records
-- who did it and publishes the outbox event a consumer would act on (see
-- 020600 for the reasoning).
--
-- Permissions, narrowest first:
--   fnb.take_orders      open an order, add a line, fire it, settle it
--   fnb.kitchen          move a ticket to preparing and ready
--   fnb.void_or_discount void a line or an order, apply a discount
-- A ticket may be marked served by either fnb.kitchen or fnb.take_orders: the
-- pass and the floor both deliver.
--
-- Lock order. Every command on an order takes the order row first, FOR UPDATE,
-- so two people on one order are taken in turn. Firing then takes one stock lock
-- per ingredient in the ledger's trigger, in item order, so two orders firing
-- at once cannot wait on each other. Settling to a Folio takes the Stay's lock
-- (the one a Folio's own charge command takes), so a settlement cannot race a
-- check-out.
--
-- Money is integer minor units. A line's tax is its tax rule's rate half-up,
-- computed once when the line is priced or discounted and stored; the Folio
-- receives those stored numbers, never a second calculation.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The tax inside or on top of one line's charged amount. A free line has none.
create function fnb.line_tax(
  charged_minor bigint,
  rate_bps integer,
  inclusive boolean
)
returns bigint
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  split_tax bigint;
begin
  if charged_minor <= 0 or rate_bps = 0 then
    return 0;
  end if;
  select split.tax_minor into split_tax
    from app.tax_split(charged_minor, rate_bps, inclusive) as split;
  return split_tax;
end;
$$;

-- An order's figures, from its live lines. Called by every command that changes
-- a line, and never on a voided order, whose figures are kept as they were when
-- it was voided.
create function fnb.reprice_order(
  target_order_id uuid,
  discount_why text default null
)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.fnb_orders as placed
     set subtotal_minor = totals.subtotal,
         discount_minor = totals.discount,
         tax_minor = totals.tax,
         total_minor = totals.subtotal - totals.discount + totals.added,
         discount_reason = case
           when totals.discount > 0 then coalesce(discount_why, placed.discount_reason)
         end,
         updated_at = now()
    from (
      select coalesce(sum(line.line_total_minor), 0)::bigint as subtotal,
             coalesce(sum(line.discount_minor), 0)::bigint as discount,
             coalesce(sum(line.tax_minor), 0)::bigint as tax,
             coalesce(sum(case when line.tax_inclusive then 0 else line.tax_minor end), 0)::bigint as added
        from public.fnb_order_lines as line
       where line.order_id = target_order_id
         and line.kot_status <> 'voided') as totals
   where placed.id = target_order_id
$$;

-- The status of an order that is still being served, from what its lines say:
-- the furthest-behind line decides. A settled or voided order is not touched.
create function fnb.sync_order_status(target_order_id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.fnb_orders as placed
     set status = case
           when seen.fired > 0 then 'sent_to_kitchen'
           when seen.preparing > 0 then 'preparing'
           when seen.ready > 0 then 'ready'
           when seen.served > 0 and seen.pending = 0 then 'served'
           else 'open' end,
         updated_at = now()
    from (
      select count(*) filter (where line.kot_status = 'pending') as pending,
             count(*) filter (where line.kot_status = 'fired') as fired,
             count(*) filter (where line.kot_status = 'preparing') as preparing,
             count(*) filter (where line.kot_status = 'ready') as ready,
             count(*) filter (where line.kot_status = 'served') as served
        from public.fnb_order_lines as line
       where line.order_id = target_order_id) as seen
   where placed.id = target_order_id
     and placed.status in ('open', 'sent_to_kitchen', 'preparing', 'ready', 'served')
$$;

revoke execute on function fnb.line_tax(bigint, integer, boolean) from public;
revoke execute on function fnb.reprice_order(uuid, text) from public;
revoke execute on function fnb.sync_order_status(uuid) from public;

-- ---------------------------------------------------------------------------
-- Opening an order and adding to it
-- ---------------------------------------------------------------------------

create function app.fnb_open_order(
  target_outlet_id uuid,
  context text,
  label text default null,
  target_stay_id uuid default null,
  order_meal text default null,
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
  outlet public.fnb_outlets%rowtype;
  guest_stay public.stays%rowtype;
  prior public.fnb_orders%rowtype;
  sequence_number bigint;
  created uuid := gen_random_uuid();
begin
  select * into outlet from public.fnb_outlets as candidate
   where candidate.id = target_outlet_id;

  if acting is null
     or not found
     or not fnb.gate(outlet.organization_id, outlet.property_id, 'fnb.take_orders') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if not outlet.is_active then
    raise exception 'that outlet is closed'
      using errcode = 'RZN10';
  end if;

  if idempotency is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'fnb:open:' || outlet.organization_id::text || ':' || idempotency, 0));
    select * into prior from public.fnb_orders as candidate
     where candidate.organization_id = outlet.organization_id
       and candidate.open_key = idempotency;
    if found then
      if prior.outlet_id = outlet.id
         and prior.service_context = context
         and prior.stay_id is not distinct from target_stay_id then
        return prior.id;
      end if;
      raise exception 'that idempotency key was used for a different order'
        using errcode = 'RZN09';
    end if;
  end if;

  if target_stay_id is not null then
    select * into guest_stay from public.stays as candidate
     where candidate.id = target_stay_id
       and candidate.organization_id = outlet.organization_id
       and candidate.property_id = outlet.property_id;
    if not found or guest_stay.status <> 'in_house' then
      raise exception 'an order is charged to a Guest who is in house'
        using errcode = 'RZN01';
    end if;
  end if;

  if context = 'meal_plan' and order_meal is null then
    raise exception 'a meal plan order names its meal'
      using errcode = 'RZN01';
  end if;

  update public.fnb_outlets
     set order_seq = order_seq + 1
   where id = outlet.id
  returning order_seq into sequence_number;

  insert into public.fnb_orders
    (id, organization_id, property_id, outlet_id, order_number, service_context,
     table_label, stay_id, meal, currency, opened_by, open_key)
  values
    (created, outlet.organization_id, outlet.property_id, outlet.id,
     outlet.code || '-' || lpad(sequence_number::text, 5, '0'), context,
     nullif(btrim(label), ''), target_stay_id,
     case when context = 'meal_plan' then order_meal end, outlet.currency, acting,
     idempotency);

  perform fnb.record_audit(
    outlet.organization_id, outlet.property_id, 'fnb.order_opened', 'fnb_order', created,
    null, jsonb_build_object('outletId', outlet.id, 'context', context));
  perform fnb.publish_event(
    outlet.organization_id, 'fnb.order_opened',
    jsonb_build_object('orderId', created, 'organizationId', outlet.organization_id,
                       'propertyId', outlet.property_id, 'outletId', outlet.id,
                       'context', context));
  return created;
end;
$$;

-- Adds a portion to an order that is still being served, priced as the menu
-- prices it now and kept so: the item's name, price, modifiers and the tax rule
-- are copied onto the line.
create function app.fnb_add_line(
  target_order_id uuid,
  target_menu_item_id uuid,
  portions integer,
  modifier_ids uuid[] default '{}',
  line_notes text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  placed public.fnb_orders%rowtype;
  outlet public.fnb_outlets%rowtype;
  item public.fnb_menu_items%rowtype;
  rule public.property_tax_rules%rowtype;
  chosen jsonb;
  delta bigint;
  found_count integer;
  rate integer;
  inclusive boolean;
  total bigint;
  created uuid := gen_random_uuid();
begin
  select * into placed from public.fnb_orders as candidate
   where candidate.id = target_order_id
     for update;

  if acting is null
     or not found
     or not fnb.gate(placed.organization_id, placed.property_id, 'fnb.take_orders') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if placed.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;

  select * into outlet from public.fnb_outlets as candidate
   where candidate.id = placed.outlet_id;
  select * into item from public.fnb_menu_items as candidate
   where candidate.id = target_menu_item_id
     and candidate.outlet_id = placed.outlet_id;

  if not found
     or not item.is_available
     or not outlet.is_active
     or (placed.service_context = 'meal_plan') <> (item.category = 'meal_plan') then
    raise exception 'that item cannot be ordered here'
      using errcode = 'RZN10';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
                    'id', modifier.id,
                    'name', modifier.name,
                    'deltaMinor', modifier.price_delta_minor)
                  order by modifier.name), '[]'::jsonb),
         coalesce(sum(modifier.price_delta_minor), 0)::bigint,
         count(*)
    into chosen, delta, found_count
    from public.fnb_menu_modifiers as modifier
   where modifier.menu_item_id = item.id
     and modifier.is_active
     and modifier.id = any (modifier_ids);

  if found_count <> (select count(distinct picked) from unnest(modifier_ids) as picked) then
    raise exception 'a modifier is not one of this item''s'
      using errcode = 'RZN10';
  end if;

  rate := item.tax_bps;
  inclusive := item.tax_inclusive;
  if item.tax_rule_id is not null then
    rule := fnb.usable_tax_rule(item.organization_id, item.property_id, item.tax_rule_id);
    rate := rule.rate_bps;
    inclusive := rule.is_inclusive;
  end if;

  if portions is null or portions not between 1 and 999
     or item.unit_price_minor + delta < 0 then
    raise exception 'a line is one to nine hundred and ninety-nine portions at a price that is not negative'
      using errcode = 'RZN01';
  end if;
  total := portions::bigint * (item.unit_price_minor + delta);

  insert into public.fnb_order_lines
    (id, organization_id, property_id, order_id, menu_item_id, item_name, quantity,
     unit_price_minor, modifiers_json, modifiers_delta_minor, line_total_minor,
     tax_rule_id, tax_rate_bps, tax_inclusive, tax_minor, kitchen_station, notes)
  values
    (created, placed.organization_id, placed.property_id, placed.id, item.id, item.name,
     portions, item.unit_price_minor, chosen, delta, total, item.tax_rule_id, rate,
     inclusive, fnb.line_tax(total, rate, inclusive), item.kitchen_station,
     nullif(btrim(line_notes), ''));

  perform fnb.reprice_order(placed.id);
  perform fnb.sync_order_status(placed.id);

  perform fnb.record_audit(
    placed.organization_id, placed.property_id, 'fnb.line_added', 'fnb_order_line', created,
    null, jsonb_build_object('orderId', placed.id, 'menuItemId', item.id,
                             'quantity', portions));
  return created;
end;
$$;

-- ---------------------------------------------------------------------------
-- Firing: the kitchen sees it, and the stock it uses is taken, or neither
-- ---------------------------------------------------------------------------

-- Moves every pending line to the kitchen (a line with no station, a minibar
-- bottle or a bottle of water, is served on the spot) and takes each line's
-- recipe from the outlet's stock location as immutable issues in the inventory
-- ledger, under a key per line and ingredient so a retry takes nothing twice.
--
-- A line whose item has no recipe takes nothing. An outlet with no stock
-- location takes nothing. A Property that no longer keeps stock takes nothing,
-- and says so in the audit record. Everything else that is wrong about the
-- stock refuses the whole firing, and the ledger's own refusal (not enough
-- stock, RZI01) reaches the caller as it is: nothing is fired and nothing is
-- taken (ADR 0077).
create function app.fnb_fire_order(target_order_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  placed public.fnb_orders%rowtype;
  outlet public.fnb_outlets%rowtype;
  stocked inventory.items%rowtype;
  place inventory.locations%rowtype;
  draw record;
  movement_key text;
  movement_id uuid;
  why text;
  fired integer;
  issued integer := 0;
  tracks_stock boolean;
begin
  select * into placed from public.fnb_orders as candidate
   where candidate.id = target_order_id
     for update;

  if acting is null
     or not found
     or not fnb.gate(placed.organization_id, placed.property_id, 'fnb.take_orders') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if placed.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;

  select * into outlet from public.fnb_outlets as candidate
   where candidate.id = placed.outlet_id;

  if not exists (select 1 from public.fnb_order_lines as line
                  where line.order_id = placed.id and line.kot_status = 'pending') then
    raise exception 'there is nothing on that order to fire'
      using errcode = 'RZN07';
  end if;

  tracks_stock := outlet.inventory_location_id is not null
    and app.can_use_capability(placed.property_id, 'inventory', 'inventory');

  if tracks_stock then
    select * into place from inventory.locations as candidate
     where candidate.id = outlet.inventory_location_id;
    if not found or not place.is_active then
      raise exception 'the outlet''s stock location is no longer in use'
        using errcode = 'RZN05';
    end if;

    for draw in
      select line.id as line_id,
             line.item_name,
             line.quantity,
             recipe.inventory_item_id,
             recipe.qty_milli
        from public.fnb_order_lines as line
        join public.fnb_recipes as recipe on recipe.menu_item_id = line.menu_item_id
       where line.order_id = placed.id
         and line.kot_status = 'pending'
       order by recipe.inventory_item_id, line.id
    loop
      movement_key := 'fnb_order_line:' || draw.line_id::text || ':' || draw.inventory_item_id::text;
      continue when exists (
        select 1 from inventory.movements as spent
         where spent.organization_id = placed.organization_id
           and spent.idempotency_key = movement_key);

      select * into stocked from inventory.items as candidate
       where candidate.id = draw.inventory_item_id
         and candidate.organization_id = placed.organization_id;
      if not found or not stocked.is_active then
        raise exception 'a stock item of that recipe is no longer in use'
          using errcode = 'RZN05';
      end if;

      why := left('Order ' || placed.order_number || ': ' || draw.quantity::text || ' x '
                  || draw.item_name, 500);
      movement_id := gen_random_uuid();

      perform inventory.write_movement(
        placed.organization_id, placed.property_id, stocked.id, place.id, 'issue',
        - (draw.quantity::bigint * draw.qty_milli),
        inventory.average_unit_cost(placed.organization_id, stocked.id), stocked.currency,
        why, 'fnb_order_line', draw.line_id, null, movement_key, movement_id);

      perform inventory.record_audit(
        placed.organization_id, placed.property_id, 'inventory.movement_posted',
        'inventory_movement', movement_id, why,
        jsonb_build_object('itemId', stocked.id, 'locationId', place.id,
                           'movementType', 'issue',
                           'deltaMilli', - (draw.quantity::bigint * draw.qty_milli)));

      update public.fnb_order_lines
         set recipe_deducted = true
       where id = draw.line_id;
      issued := issued + 1;
    end loop;
  end if;

  update public.fnb_order_lines
     set kot_status = case when kitchen_station = 'none' then 'served' else 'fired' end,
         fired_at = now(),
         served_at = case when kitchen_station = 'none' then now() end
   where order_id = placed.id
     and kot_status = 'pending';
  get diagnostics fired = row_count;

  perform fnb.sync_order_status(placed.id);

  perform fnb.record_audit(
    placed.organization_id, placed.property_id, 'fnb.order_fired', 'fnb_order', placed.id,
    null, jsonb_build_object('lines', fired, 'stockIssues', issued,
                             'stockTracked', tracks_stock));
  perform fnb.publish_event(
    placed.organization_id, 'fnb.order_fired',
    jsonb_build_object('orderId', placed.id, 'organizationId', placed.organization_id,
                       'propertyId', placed.property_id, 'outletId', placed.outlet_id,
                       'lines', fired, 'stockIssues', issued));
  return fired;
end;
$$;

-- ---------------------------------------------------------------------------
-- The kitchen
-- ---------------------------------------------------------------------------

create function app.fnb_advance_kot_line(target_line_id uuid, new_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  line public.fnb_order_lines%rowtype;
  placed public.fnb_orders%rowtype;
  allowed boolean;
  expected text;
begin
  select * into line from public.fnb_order_lines as candidate
   where candidate.id = target_line_id;
  if found then
    select * into placed from public.fnb_orders as candidate
     where candidate.id = line.order_id
       for update;
    select * into line from public.fnb_order_lines as candidate
     where candidate.id = target_line_id;
  end if;

  allowed := coalesce(
    found and (
      fnb.gate(line.organization_id, line.property_id, 'fnb.kitchen')
      or (new_status = 'served'
          and fnb.gate(line.organization_id, line.property_id, 'fnb.take_orders'))),
    false);

  if acting is null or not allowed then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  expected := case new_status
    when 'preparing' then 'fired'
    when 'ready' then 'preparing'
    when 'served' then 'ready'
  end;
  if expected is null or line.kot_status <> expected then
    raise exception 'a ticket moves from fired to preparing to ready to served'
      using errcode = 'RZN04';
  end if;

  update public.fnb_order_lines
     set kot_status = new_status,
         preparing_at = case when new_status = 'preparing' then now() else preparing_at end,
         ready_at = case when new_status = 'ready' then now() else ready_at end,
         served_at = case when new_status = 'served' then now() else served_at end
   where id = line.id;

  perform fnb.sync_order_status(line.order_id);

  perform fnb.publish_event(
    line.organization_id, 'fnb.kot_line_advanced',
    jsonb_build_object('lineId', line.id, 'orderId', line.order_id,
                       'organizationId', line.organization_id,
                       'propertyId', line.property_id, 'status', new_status,
                       'station', line.kitchen_station));
end;
$$;

-- ---------------------------------------------------------------------------
-- Voids and discounts: never a delete, always a reason
-- ---------------------------------------------------------------------------

-- A line leaves the bill and stays on the record, with who, when and why. What
-- it drew from stock when it was fired is not given back: the food may be made.
-- Stock that should return is a wastage or a receipt in inventory, by someone
-- who may adjust it (ADR 0077).
create function app.fnb_void_line(target_line_id uuid, void_why text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  line public.fnb_order_lines%rowtype;
  placed public.fnb_orders%rowtype;
  cleaned text;
begin
  select * into line from public.fnb_order_lines as candidate
   where candidate.id = target_line_id;
  if found then
    select * into placed from public.fnb_orders as candidate
     where candidate.id = line.order_id
       for update;
    select * into line from public.fnb_order_lines as candidate
     where candidate.id = target_line_id;
  end if;

  if acting is null
     or not found
     or not fnb.gate(line.organization_id, line.property_id, 'fnb.void_or_discount') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  cleaned := fnb.clean_reason(void_why);
  if placed.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;
  if line.kot_status = 'voided' then
    raise exception 'that line is already voided'
      using errcode = 'RZN04';
  end if;

  update public.fnb_order_lines
     set kot_status = 'voided',
         void_reason = cleaned,
         voided_by = acting,
         voided_at = now()
   where id = line.id;

  perform fnb.reprice_order(placed.id);
  perform fnb.sync_order_status(placed.id);

  perform fnb.record_audit(
    line.organization_id, line.property_id, 'fnb.line_voided', 'fnb_order_line', line.id,
    cleaned, jsonb_build_object('orderId', placed.id, 'wasStatus', line.kot_status,
                                'lineTotalMinor', line.line_total_minor,
                                'stockWasIssued', line.recipe_deducted));
  perform fnb.publish_event(
    line.organization_id, 'fnb.line_voided',
    jsonb_build_object('lineId', line.id, 'orderId', placed.id,
                       'organizationId', line.organization_id,
                       'propertyId', line.property_id));
end;
$$;

create function app.fnb_void_order(target_order_id uuid, void_why text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  placed public.fnb_orders%rowtype;
  cleaned text;
  voided_lines integer;
begin
  select * into placed from public.fnb_orders as candidate
   where candidate.id = target_order_id
     for update;

  if acting is null
     or not found
     or not fnb.gate(placed.organization_id, placed.property_id, 'fnb.void_or_discount') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  cleaned := fnb.clean_reason(void_why);
  if placed.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;

  update public.fnb_order_lines
     set kot_status = 'voided',
         void_reason = cleaned,
         voided_by = acting,
         voided_at = now()
   where order_id = placed.id
     and kot_status <> 'voided';
  get diagnostics voided_lines = row_count;

  -- The figures stay as they were: a voided order says how much it was.
  update public.fnb_orders
     set status = 'voided',
         void_reason = cleaned,
         voided_by = acting,
         voided_at = now(),
         updated_at = now()
   where id = placed.id;

  perform fnb.record_audit(
    placed.organization_id, placed.property_id, 'fnb.order_voided', 'fnb_order', placed.id,
    cleaned, jsonb_build_object('wasStatus', placed.status, 'lines', voided_lines,
                                'totalMinor', placed.total_minor));
  perform fnb.publish_event(
    placed.organization_id, 'fnb.order_voided',
    jsonb_build_object('orderId', placed.id, 'organizationId', placed.organization_id,
                       'propertyId', placed.property_id));
end;
$$;

-- A discount is an amount taken off the whole order, shared out across its live
-- lines in proportion to what each costs and rounded so the shares add up to the
-- amount exactly (largest remainder). Each line's tax is then recomputed on what
-- it is charged. Applying again replaces the amount; applying zero takes the
-- discount off. Every application is an audit record with its reason, so the
-- earlier ones are not lost when the figure is replaced.
create function app.fnb_apply_discount(
  target_order_id uuid,
  discount_amount_minor bigint,
  discount_why text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  placed public.fnb_orders%rowtype;
  cleaned text;
  live_total bigint;
begin
  select * into placed from public.fnb_orders as candidate
   where candidate.id = target_order_id
     for update;

  if acting is null
     or not found
     or not fnb.gate(placed.organization_id, placed.property_id, 'fnb.void_or_discount') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  cleaned := fnb.clean_reason(discount_why);
  if placed.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;

  select coalesce(sum(line.line_total_minor), 0)::bigint into live_total
    from public.fnb_order_lines as line
   where line.order_id = placed.id
     and line.kot_status <> 'voided';

  if discount_amount_minor is null
     or discount_amount_minor < 0
     or discount_amount_minor > live_total then
    raise exception 'a discount is no more than what the order comes to'
      using errcode = 'RZN01';
  end if;

  update public.fnb_order_lines as line
     set discount_minor = shared.amount,
         tax_minor = fnb.line_tax(line.line_total_minor - shared.amount, line.tax_rate_bps,
                                  line.tax_inclusive)
    from (
      select ranked.id,
             ranked.floor_share
               + case when ranked.place <= discount_amount_minor - ranked.floor_total
                      then 1 else 0 end as amount
        from (
          select rated.id,
                 rated.floor_share,
                 sum(rated.floor_share) over () as floor_total,
                 row_number() over (order by rated.fraction desc, rated.id) as place
            from (
              select live.id,
                     floor(discount_amount_minor::numeric * live.line_total_minor
                           / live_total)::bigint as floor_share,
                     (discount_amount_minor::numeric * live.line_total_minor / live_total)
                       - floor(discount_amount_minor::numeric * live.line_total_minor
                               / live_total) as fraction
                from public.fnb_order_lines as live
               where live.order_id = placed.id
                 and live.kot_status <> 'voided'
                 and live_total > 0) as rated) as ranked) as shared
   where line.id = shared.id;

  perform fnb.reprice_order(placed.id, cleaned);

  perform fnb.record_audit(
    placed.organization_id, placed.property_id, 'fnb.discount_applied', 'fnb_order',
    placed.id, cleaned,
    jsonb_build_object('discountMinor', discount_amount_minor,
                       'wasDiscountMinor', placed.discount_minor));
  perform fnb.publish_event(
    placed.organization_id, 'fnb.discount_applied',
    jsonb_build_object('orderId', placed.id, 'organizationId', placed.organization_id,
                       'propertyId', placed.property_id,
                       'discountMinor', discount_amount_minor));
end;
$$;

-- ---------------------------------------------------------------------------
-- Settling
-- ---------------------------------------------------------------------------

-- Settles an order once, one of four ways:
--
--   folio_charge        posts the order to an open Folio of the Guest it is for
--                       as one charge and one tax line per tax rule, in the
--                       Folio's own tables, so the ledger posts it as it posts
--                       any charge. The numbers are the ones stored on the
--                       order, and the function refuses unless they add up to
--                       the order's total exactly.
--   cash, card          settles the order and records how. Nothing is posted to
--                       a Folio and nothing to the general ledger (ADR 0077).
--   meal_plan_included  uses up the Guest's meal for that day under the plan
--                       they hold, once, and charges nothing.
--
-- A retry with the same key finds the order settled and answers it again.
create function app.fnb_settle_order(
  target_order_id uuid,
  method text,
  target_folio_id uuid default null,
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
  placed public.fnb_orders%rowtype;
  outlet public.fnb_outlets%rowtype;
  guest_stay public.stays%rowtype;
  target public.folios%rowtype;
  assignment public.fnb_stay_meal_plans%rowtype;
  today date;
  live_count integer;
  pending_count integer;
  net_minor bigint;
  category text;
  charge_id uuid;
  tax_id uuid;
  tax_group record;
  posted_tax bigint := 0;
begin
  select * into placed from public.fnb_orders as candidate
   where candidate.id = target_order_id
     for update;

  if acting is null
     or not found
     or not fnb.gate(placed.organization_id, placed.property_id, 'fnb.take_orders') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if placed.status = 'settled'
     and idempotency is not null
     and placed.settle_key = idempotency
     and placed.settlement_method = method then
    return placed.id;
  end if;
  if placed.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;

  if method not in ('folio_charge', 'cash', 'card', 'meal_plan_included') then
    raise exception 'that is not a way to settle an order'
      using errcode = 'RZN07';
  end if;

  select count(*) filter (where line.kot_status <> 'voided'),
         count(*) filter (where line.kot_status = 'pending')
    into live_count, pending_count
    from public.fnb_order_lines as line
   where line.order_id = placed.id;
  if live_count = 0 or pending_count > 0 then
    raise exception 'an order is settled once it has lines and every one is fired'
      using errcode = 'RZN07';
  end if;

  select * into outlet from public.fnb_outlets as candidate
   where candidate.id = placed.outlet_id;

  if method <> 'folio_charge' and target_folio_id is not null then
    raise exception 'only a charge to a Folio names a Folio'
      using errcode = 'RZN07';
  end if;

  if method = 'folio_charge' then
    if placed.stay_id is null
       or target_folio_id is null
       or not app.can_use_capability(placed.property_id, 'billing_folios', 'finance') then
      raise exception 'a charge to a Folio needs a Guest, a Folio and a Property that keeps Folios'
        using errcode = 'RZN06';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(placed.stay_id::text));

    select * into guest_stay from public.stays as candidate
     where candidate.id = placed.stay_id;
    select * into target from public.folios as candidate
     where candidate.id = target_folio_id
       and candidate.organization_id = placed.organization_id
       and candidate.property_id = placed.property_id
       and candidate.stay_id = placed.stay_id;
    if not found
       or target.status <> 'open'
       or guest_stay.status <> 'in_house'
       or target.currency <> placed.currency then
      raise exception 'that Folio cannot take this order'
        using errcode = 'RZN06';
    end if;

    if exists (select 1 from public.fnb_order_lines as line
                where line.order_id = placed.id
                  and line.kot_status <> 'voided'
                  and line.tax_rate_bps > 0
                  and line.tax_rule_id is null) then
      raise exception 'a taxed item is charged to a Folio under a tax rule'
        using errcode = 'RZN06';
    end if;

    select coalesce(sum(line.line_total_minor - line.discount_minor
                        - case when line.tax_inclusive then line.tax_minor else 0 end), 0)::bigint
      into net_minor
      from public.fnb_order_lines as line
     where line.order_id = placed.id
       and line.kot_status <> 'voided';
    if net_minor <= 0 then
      raise exception 'there is nothing to charge'
        using errcode = 'RZN07';
    end if;

    category := case when placed.service_context = 'minibar' then 'minibar' else 'dining' end;

    insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor,
       charge_category, idempotency_key)
    values
      (placed.organization_id, placed.property_id, target.id, 'charge',
       left('Order ' || placed.order_number || ' - ' || outlet.name, 200), net_minor,
       category, 'fnb:order:' || placed.id::text)
    returning id into charge_id;

    for tax_group in
      select line.tax_rule_id as rule_id,
             sum(line.tax_minor)::bigint as tax,
             (select rule.name from public.property_tax_rules as rule
               where rule.id = line.tax_rule_id) as rule_name
        from public.fnb_order_lines as line
       where line.order_id = placed.id
         and line.kot_status <> 'voided'
         and line.tax_rule_id is not null
       group by line.tax_rule_id
      having sum(line.tax_minor) > 0
       order by line.tax_rule_id
    loop
      insert into public.folio_lines
        (organization_id, property_id, folio_id, line_type, description, amount_minor,
         parent_line_id, tax_rule_id, charge_category)
      values
        (placed.organization_id, placed.property_id, target.id, 'tax',
         left(tax_group.rule_name || ' on Order ' || placed.order_number, 200),
         tax_group.tax, charge_id, tax_group.rule_id, category)
      returning id into tax_id;
      posted_tax := posted_tax + tax_group.tax;
    end loop;

    if net_minor + posted_tax <> placed.total_minor then
      raise exception 'the Folio would not receive what the order comes to'
        using errcode = 'RZN06';
    end if;
  end if;

  if method = 'meal_plan_included' then
    if placed.service_context <> 'meal_plan'
       or placed.stay_id is null
       or exists (select 1
                    from public.fnb_order_lines as line
                    join public.fnb_menu_items as item on item.id = line.menu_item_id
                   where line.order_id = placed.id
                     and line.kot_status <> 'voided'
                     and item.category <> 'meal_plan') then
      raise exception 'only the meals of a plan are included in it'
        using errcode = 'RZN07';
    end if;

    today := app.property_today(placed.property_id);
    select stay_plan.* into assignment
      from public.fnb_stay_meal_plans as stay_plan
      join public.fnb_meal_plans as plan on plan.id = stay_plan.meal_plan_id
     where stay_plan.stay_id = placed.stay_id
       and stay_plan.ended_at is null
       and today between stay_plan.starts_on and stay_plan.ends_on
       and case placed.meal
             when 'breakfast' then plan.includes_breakfast
             when 'lunch' then plan.includes_lunch
             else plan.includes_dinner end;
    if not found then
      raise exception 'that meal is not part of the Guest''s plan today'
        using errcode = 'RZN08';
    end if;

    begin
      insert into public.fnb_meal_consumptions
        (organization_id, property_id, stay_id, stay_meal_plan_id, business_date, meal,
         order_id, recorded_by)
      values
        (placed.organization_id, placed.property_id, placed.stay_id, assignment.id, today,
         placed.meal, placed.id, acting);
    exception when unique_violation then
      raise exception 'that meal has already been used today'
        using errcode = 'RZN08';
    end;
  end if;

  update public.fnb_orders
     set status = 'settled',
         settlement_method = method,
         folio_id = case when method = 'folio_charge' then target.id end,
         folio_line_id = charge_id,
         settled_by = acting,
         settled_at = now(),
         settle_key = idempotency,
         updated_at = now()
   where id = placed.id;

  perform fnb.record_audit(
    placed.organization_id, placed.property_id, 'fnb.order_settled', 'fnb_order', placed.id,
    null, jsonb_build_object('method', method, 'totalMinor', placed.total_minor,
                             'discountMinor', placed.discount_minor,
                             'currency', placed.currency));
  perform fnb.publish_event(
    placed.organization_id, 'fnb.order_settled',
    jsonb_build_object('orderId', placed.id, 'organizationId', placed.organization_id,
                       'propertyId', placed.property_id, 'outletId', placed.outlet_id,
                       'method', method, 'totalMinor', placed.total_minor,
                       'currency', placed.currency, 'folioLineId', charge_id));
  return placed.id;
end;
$$;

revoke execute on function app.fnb_open_order(uuid, text, text, uuid, text, text) from public;
revoke execute on function app.fnb_add_line(uuid, uuid, integer, uuid[], text) from public;
revoke execute on function app.fnb_fire_order(uuid) from public;
revoke execute on function app.fnb_advance_kot_line(uuid, text) from public;
revoke execute on function app.fnb_void_line(uuid, text) from public;
revoke execute on function app.fnb_void_order(uuid, text) from public;
revoke execute on function app.fnb_apply_discount(uuid, bigint, text) from public;
revoke execute on function app.fnb_settle_order(uuid, text, uuid, text) from public;

grant execute on function app.fnb_open_order(uuid, text, text, uuid, text, text) to ranza_app;
grant execute on function app.fnb_add_line(uuid, uuid, integer, uuid[], text) to ranza_app;
grant execute on function app.fnb_fire_order(uuid) to ranza_app;
grant execute on function app.fnb_advance_kot_line(uuid, text) to ranza_app;
grant execute on function app.fnb_void_line(uuid, text) to ranza_app;
grant execute on function app.fnb_void_order(uuid, text) to ranza_app;
grant execute on function app.fnb_apply_discount(uuid, bigint, text) to ranza_app;
grant execute on function app.fnb_settle_order(uuid, text, uuid, text) to ranza_app;
