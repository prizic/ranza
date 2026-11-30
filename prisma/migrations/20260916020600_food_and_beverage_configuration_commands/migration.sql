-- Food and beverage: the configuration commands (blueprint 5.6, ADR 0077 Proposed).
--
-- 020500 made the tables refuse what must never happen. This is the way in for
-- what a Property sells: outlets, menu items, modifiers, recipes and meal
-- plans, as security-definer functions in app, executable by ranza_app, each of
-- which
--
--   1. names an acting Staff Member and refuses without one;
--   2. asks the five gates of blueprint 3.5 at the row it is about to touch -
--      the Subscription, the Entitlement and the capability at the Property,
--      the caller's reach to it, and the permission - and answers one refusal
--      for all of them, so a caller learns nothing about which held;
--   3. writes the change and an audit record of it in the one statement that
--      makes it, so there is no state where the change happened and the record
--      of who made it did not (blueprint 7.4);
--   4. publishes the outbox event a consumer would act on.
--
-- fnb.manage is the permission for everything here. The order commands in
-- 020700 use the narrower ones.
--
-- The helpers are invoker functions in schema fnb, granted to nobody: they run
-- as the owner because only the definers call them. Helpers that are not
-- definers keep the sweep in tests/database/insert_grants.test.sql honest - it
-- counts the functions that decide something about a caller.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function fnb.gate(
  target_organization_id uuid,
  target_property_id uuid,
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
            where place.id = target_property_id
              and place.organization_id = target_organization_id)
     and app.can_use_capability(target_property_id, 'food_and_beverage', 'food_and_beverage')
     and app.has_organization_permission(target_organization_id, target_permission)
$$;

-- Why a person did it: three to five hundred characters once the ends are
-- trimmed. Null is refused here, not left to the table check, which passes it.
create function fnb.clean_reason(candidate text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if candidate is null or char_length(btrim(candidate)) not between 3 and 500 then
    raise exception 'a reason of three to five hundred characters is required'
      using errcode = 'RZN02';
  end if;
  return btrim(candidate);
end;
$$;

create function fnb.record_audit(
  target_organization_id uuid,
  target_property_id uuid,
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
    (target_organization_id, target_property_id, app.current_user_id(), audit_action,
     audit_subject_type, audit_subject_id, audit_reason,
     coalesce(audit_context, '{}'::jsonb))
$$;

create function fnb.publish_event(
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

-- A tax rule that a menu item may name: this Property's, active, and for
-- incidentals (a rule for room nights does not tax a meal). Returns the rule
-- so the caller copies its rate and its inclusive flag.
create function fnb.usable_tax_rule(
  target_organization_id uuid,
  target_property_id uuid,
  target_rule_id uuid
)
returns public.property_tax_rules
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  rule public.property_tax_rules%rowtype;
begin
  select * into rule
    from public.property_tax_rules as candidate
   where candidate.id = target_rule_id
     and candidate.property_id = target_property_id
     and candidate.organization_id = target_organization_id;
  if not found
     or not rule.is_active
     or rule.applies_to_category not in ('all', 'incidental') then
    raise exception 'that tax rule cannot tax a sale at this Property'
      using errcode = 'RZN01';
  end if;
  return rule;
end;
$$;

revoke execute on function fnb.gate(uuid, uuid, text) from public;
revoke execute on function fnb.clean_reason(text) from public;
revoke execute on function fnb.record_audit(uuid, uuid, text, text, uuid, text, jsonb) from public;
revoke execute on function fnb.publish_event(uuid, text, jsonb) from public;
revoke execute on function fnb.usable_tax_rule(uuid, uuid, uuid) from public;

-- ---------------------------------------------------------------------------
-- Outlets
-- ---------------------------------------------------------------------------

create function app.fnb_create_outlet(
  target_property_id uuid,
  outlet_code text,
  outlet_name text,
  kind text,
  stock_location_id uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  owning uuid;
  created uuid;
begin
  select place.organization_id into owning
    from public.properties as place
   where place.id = target_property_id;

  if acting is null
     or owning is null
     or not fnb.gate(owning, target_property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if stock_location_id is not null
     and not app.can_use_capability(target_property_id, 'inventory', 'inventory') then
    raise exception 'this Property does not keep stock'
      using errcode = 'RZN05';
  end if;

  insert into public.fnb_outlets
    (organization_id, property_id, code, name, outlet_type, inventory_location_id)
  values
    (owning, target_property_id, upper(btrim(outlet_code)), btrim(outlet_name), kind,
     stock_location_id)
  returning id into created;

  perform fnb.record_audit(
    owning, target_property_id, 'fnb.outlet_created', 'fnb_outlet', created, null,
    jsonb_build_object('outletType', kind, 'tracksStock', stock_location_id is not null));
  perform fnb.publish_event(
    owning, 'fnb.outlet_created',
    jsonb_build_object('outletId', created, 'organizationId', owning,
                       'propertyId', target_property_id, 'outletType', kind));
  return created;
end;
$$;

create function app.fnb_update_outlet(
  target_outlet_id uuid,
  new_name text default null,
  new_location_id uuid default null,
  clear_location boolean default false,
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
  outlet public.fnb_outlets%rowtype;
begin
  select * into outlet from public.fnb_outlets as candidate
   where candidate.id = target_outlet_id;

  if acting is null
     or not found
     or not fnb.gate(outlet.organization_id, outlet.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if new_location_id is not null
     and not app.can_use_capability(outlet.property_id, 'inventory', 'inventory') then
    raise exception 'this Property does not keep stock'
      using errcode = 'RZN05';
  end if;

  update public.fnb_outlets
     set name = coalesce(btrim(new_name), name),
         inventory_location_id = case
           when clear_location then null
           else coalesce(new_location_id, inventory_location_id) end,
         is_active = coalesce(new_is_active, is_active),
         updated_at = now()
   where id = outlet.id;

  perform fnb.record_audit(
    outlet.organization_id, outlet.property_id, 'fnb.outlet_changed', 'fnb_outlet',
    outlet.id, null,
    jsonb_build_object('active', coalesce(new_is_active, outlet.is_active),
                       'tracksStock', case
                         when clear_location then false
                         else coalesce(new_location_id, outlet.inventory_location_id) is not null
                       end));
end;
$$;

-- ---------------------------------------------------------------------------
-- Menu items and modifiers
-- ---------------------------------------------------------------------------

create function app.fnb_create_menu_item(
  target_outlet_id uuid,
  item_sku text,
  item_name text,
  item_category text,
  price_minor bigint,
  item_tax_rule_id uuid default null,
  item_tax_bps integer default 0,
  item_tax_inclusive boolean default true,
  station text default 'none'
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
  rule public.property_tax_rules%rowtype;
  rate integer := coalesce(item_tax_bps, 0);
  inclusive boolean := coalesce(item_tax_inclusive, true);
  created uuid;
begin
  select * into outlet from public.fnb_outlets as candidate
   where candidate.id = target_outlet_id;

  if acting is null
     or not found
     or not fnb.gate(outlet.organization_id, outlet.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if item_tax_rule_id is not null then
    rule := fnb.usable_tax_rule(outlet.organization_id, outlet.property_id, item_tax_rule_id);
    rate := rule.rate_bps;
    inclusive := rule.is_inclusive;
  end if;

  insert into public.fnb_menu_items
    (organization_id, property_id, outlet_id, sku, name, category, unit_price_minor,
     tax_rule_id, tax_bps, tax_inclusive, kitchen_station)
  values
    (outlet.organization_id, outlet.property_id, outlet.id, btrim(item_sku),
     btrim(item_name), item_category, price_minor, item_tax_rule_id, rate, inclusive,
     coalesce(station, 'none'))
  returning id into created;

  perform fnb.record_audit(
    outlet.organization_id, outlet.property_id, 'fnb.menu_item_created', 'fnb_menu_item',
    created, null,
    jsonb_build_object('outletId', outlet.id, 'category', item_category,
                       'priceMinor', price_minor));
  return created;
end;
$$;

create function app.fnb_update_menu_item(
  target_item_id uuid,
  new_name text default null,
  new_category text default null,
  new_price_minor bigint default null,
  new_station text default null,
  new_is_available boolean default null,
  new_tax_rule_id uuid default null,
  clear_tax_rule boolean default false,
  new_tax_bps integer default null,
  new_tax_inclusive boolean default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  item public.fnb_menu_items%rowtype;
  rule public.property_tax_rules%rowtype;
  rule_id uuid;
  rate integer;
  inclusive boolean;
begin
  select * into item from public.fnb_menu_items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or not found
     or not fnb.gate(item.organization_id, item.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  rule_id := case when clear_tax_rule then null else coalesce(new_tax_rule_id, item.tax_rule_id) end;
  rate := coalesce(new_tax_bps, item.tax_bps);
  inclusive := coalesce(new_tax_inclusive, item.tax_inclusive);
  if new_tax_rule_id is not null and not clear_tax_rule then
    rule := fnb.usable_tax_rule(item.organization_id, item.property_id, new_tax_rule_id);
    rate := rule.rate_bps;
    inclusive := rule.is_inclusive;
  end if;

  update public.fnb_menu_items
     set name = coalesce(btrim(new_name), name),
         category = coalesce(new_category, category),
         unit_price_minor = coalesce(new_price_minor, unit_price_minor),
         kitchen_station = coalesce(new_station, kitchen_station),
         is_available = coalesce(new_is_available, is_available),
         tax_rule_id = rule_id,
         tax_bps = rate,
         tax_inclusive = inclusive,
         updated_at = now()
   where id = item.id;

  perform fnb.record_audit(
    item.organization_id, item.property_id, 'fnb.menu_item_changed', 'fnb_menu_item',
    item.id, null,
    jsonb_build_object('priceChanged', new_price_minor is not null,
                       'available', coalesce(new_is_available, item.is_available)));
end;
$$;

create function app.fnb_create_modifier(
  target_item_id uuid,
  modifier_name text,
  delta_minor bigint default 0
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  item public.fnb_menu_items%rowtype;
  created uuid;
begin
  select * into item from public.fnb_menu_items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or not found
     or not fnb.gate(item.organization_id, item.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  insert into public.fnb_menu_modifiers
    (organization_id, property_id, menu_item_id, name, price_delta_minor)
  values
    (item.organization_id, item.property_id, item.id, btrim(modifier_name),
     coalesce(delta_minor, 0))
  returning id into created;

  perform fnb.record_audit(
    item.organization_id, item.property_id, 'fnb.modifier_created', 'fnb_menu_modifier',
    created, null, jsonb_build_object('menuItemId', item.id));
  return created;
end;
$$;

create function app.fnb_update_modifier(
  target_modifier_id uuid,
  new_name text default null,
  new_delta_minor bigint default null,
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
  modifier public.fnb_menu_modifiers%rowtype;
begin
  select * into modifier from public.fnb_menu_modifiers as candidate
   where candidate.id = target_modifier_id;

  if acting is null
     or not found
     or not fnb.gate(modifier.organization_id, modifier.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  update public.fnb_menu_modifiers
     set name = coalesce(btrim(new_name), name),
         price_delta_minor = coalesce(new_delta_minor, price_delta_minor),
         is_active = coalesce(new_is_active, is_active),
         updated_at = now()
   where id = modifier.id;

  perform fnb.record_audit(
    modifier.organization_id, modifier.property_id, 'fnb.modifier_changed',
    'fnb_menu_modifier', modifier.id, null,
    jsonb_build_object('active', coalesce(new_is_active, modifier.is_active)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Recipes
-- ---------------------------------------------------------------------------

-- Sets what one portion draws of one stock item, replacing the quantity when
-- the pair is already there. The Property must keep stock.
create function app.fnb_set_recipe_line(
  target_item_id uuid,
  target_inventory_item_id uuid,
  quantity_milli bigint
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  item public.fnb_menu_items%rowtype;
  saved uuid;
begin
  select * into item from public.fnb_menu_items as candidate
   where candidate.id = target_item_id;

  if acting is null
     or not found
     or not fnb.gate(item.organization_id, item.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if not app.can_use_capability(item.property_id, 'inventory', 'inventory') then
    raise exception 'this Property does not keep stock'
      using errcode = 'RZN05';
  end if;

  insert into public.fnb_recipes
    (organization_id, property_id, menu_item_id, inventory_item_id, qty_milli)
  values
    (item.organization_id, item.property_id, item.id, target_inventory_item_id,
     quantity_milli)
  on conflict (menu_item_id, inventory_item_id)
  do update set qty_milli = excluded.qty_milli, updated_at = now()
  returning id into saved;

  perform fnb.record_audit(
    item.organization_id, item.property_id, 'fnb.recipe_line_set', 'fnb_recipe', saved, null,
    jsonb_build_object('menuItemId', item.id, 'inventoryItemId', target_inventory_item_id,
                       'qtyMilli', quantity_milli));
  return saved;
end;
$$;

-- A recipe is configuration, not history: what a past order drew from stock is
-- in the inventory ledger and on the order's lines, and does not change.
create function app.fnb_remove_recipe_line(target_recipe_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  recipe public.fnb_recipes%rowtype;
begin
  select * into recipe from public.fnb_recipes as candidate
   where candidate.id = target_recipe_id;

  if acting is null
     or not found
     or not fnb.gate(recipe.organization_id, recipe.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  delete from public.fnb_recipes where id = recipe.id;

  perform fnb.record_audit(
    recipe.organization_id, recipe.property_id, 'fnb.recipe_line_removed', 'fnb_recipe',
    recipe.id, null,
    jsonb_build_object('menuItemId', recipe.menu_item_id,
                       'inventoryItemId', recipe.inventory_item_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Meal plans
-- ---------------------------------------------------------------------------

create function app.fnb_create_meal_plan(
  target_property_id uuid,
  plan_code text,
  plan_name text,
  kind text,
  has_breakfast boolean,
  has_lunch boolean,
  has_dinner boolean,
  rate_minor bigint default 0
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  owning uuid;
  created uuid;
begin
  select place.organization_id into owning
    from public.properties as place
   where place.id = target_property_id;

  if acting is null
     or owning is null
     or not fnb.gate(owning, target_property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  insert into public.fnb_meal_plans
    (organization_id, property_id, code, name, plan_type, includes_breakfast,
     includes_lunch, includes_dinner, daily_rate_minor)
  values
    (owning, target_property_id, upper(btrim(plan_code)), btrim(plan_name), kind,
     coalesce(has_breakfast, false), coalesce(has_lunch, false),
     coalesce(has_dinner, false), coalesce(rate_minor, 0))
  returning id into created;

  perform fnb.record_audit(
    owning, target_property_id, 'fnb.meal_plan_created', 'fnb_meal_plan', created, null,
    jsonb_build_object('planType', kind));
  return created;
end;
$$;

create function app.fnb_update_meal_plan(
  target_plan_id uuid,
  new_name text default null,
  new_rate_minor bigint default null,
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
  plan public.fnb_meal_plans%rowtype;
begin
  select * into plan from public.fnb_meal_plans as candidate
   where candidate.id = target_plan_id;

  if acting is null
     or not found
     or not fnb.gate(plan.organization_id, plan.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  update public.fnb_meal_plans
     set name = coalesce(btrim(new_name), name),
         daily_rate_minor = coalesce(new_rate_minor, daily_rate_minor),
         is_active = coalesce(new_is_active, is_active),
         updated_at = now()
   where id = plan.id;

  perform fnb.record_audit(
    plan.organization_id, plan.property_id, 'fnb.meal_plan_changed', 'fnb_meal_plan',
    plan.id, null, jsonb_build_object('active', coalesce(new_is_active, plan.is_active)));
end;
$$;

-- Puts a Stay on a plan for a run of nights inside the Stay. Two plans at once
-- are refused by the table's own exclusion constraint.
create function app.fnb_assign_stay_meal_plan(
  target_stay_id uuid,
  target_plan_id uuid,
  from_date date,
  to_date date
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  stay public.stays%rowtype;
  plan public.fnb_meal_plans%rowtype;
  created uuid;
begin
  select * into stay from public.stays as candidate
   where candidate.id = target_stay_id;
  select * into plan from public.fnb_meal_plans as candidate
   where candidate.id = target_plan_id;

  if acting is null
     or stay.id is null
     or plan.id is null
     or plan.property_id <> stay.property_id
     or plan.organization_id <> stay.organization_id
     or not fnb.gate(stay.organization_id, stay.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  if stay.status not in ('reserved', 'in_house')
     or not plan.is_active
     or from_date is null
     or to_date is null
     or to_date < from_date
     or from_date < stay.starts_on
     or (stay.ends_on is not null and to_date > stay.ends_on) then
    raise exception 'a meal plan covers nights inside a current Stay'
      using errcode = 'RZN01';
  end if;

  insert into public.fnb_stay_meal_plans
    (organization_id, property_id, stay_id, meal_plan_id, starts_on, ends_on, assigned_by)
  values
    (stay.organization_id, stay.property_id, stay.id, plan.id, from_date, to_date, acting)
  returning id into created;

  perform fnb.record_audit(
    stay.organization_id, stay.property_id, 'fnb.stay_meal_plan_assigned',
    'fnb_stay_meal_plan', created, null,
    jsonb_build_object('stayId', stay.id, 'mealPlanId', plan.id,
                       'startsOn', from_date, 'endsOn', to_date));
  return created;
end;
$$;

create function app.fnb_end_stay_meal_plan(target_assignment_id uuid, end_why text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  assignment public.fnb_stay_meal_plans%rowtype;
  cleaned text;
begin
  select * into assignment from public.fnb_stay_meal_plans as candidate
   where candidate.id = target_assignment_id;

  if acting is null
     or not found
     or not fnb.gate(assignment.organization_id, assignment.property_id, 'fnb.manage') then
    raise exception 'that cannot be done here'
      using errcode = '42501';
  end if;

  cleaned := fnb.clean_reason(end_why);
  if assignment.ended_at is not null then
    raise exception 'that meal plan has already ended'
      using errcode = 'RZN03';
  end if;

  update public.fnb_stay_meal_plans
     set ended_at = now(), ended_by = acting, end_reason = cleaned
   where id = assignment.id;

  perform fnb.record_audit(
    assignment.organization_id, assignment.property_id, 'fnb.stay_meal_plan_ended',
    'fnb_stay_meal_plan', assignment.id, cleaned,
    jsonb_build_object('stayId', assignment.stay_id));
end;
$$;

revoke execute on function app.fnb_create_outlet(uuid, text, text, text, uuid) from public;
revoke execute on function app.fnb_update_outlet(uuid, text, uuid, boolean, boolean) from public;
revoke execute on function app.fnb_create_menu_item(
  uuid, text, text, text, bigint, uuid, integer, boolean, text) from public;
revoke execute on function app.fnb_update_menu_item(
  uuid, text, text, bigint, text, boolean, uuid, boolean, integer, boolean) from public;
revoke execute on function app.fnb_create_modifier(uuid, text, bigint) from public;
revoke execute on function app.fnb_update_modifier(uuid, text, bigint, boolean) from public;
revoke execute on function app.fnb_set_recipe_line(uuid, uuid, bigint) from public;
revoke execute on function app.fnb_remove_recipe_line(uuid) from public;
revoke execute on function app.fnb_create_meal_plan(
  uuid, text, text, text, boolean, boolean, boolean, bigint) from public;
revoke execute on function app.fnb_update_meal_plan(uuid, text, bigint, boolean) from public;
revoke execute on function app.fnb_assign_stay_meal_plan(uuid, uuid, date, date) from public;
revoke execute on function app.fnb_end_stay_meal_plan(uuid, text) from public;

grant execute on function app.fnb_create_outlet(uuid, text, text, text, uuid) to ranza_app;
grant execute on function app.fnb_update_outlet(uuid, text, uuid, boolean, boolean) to ranza_app;
grant execute on function app.fnb_create_menu_item(
  uuid, text, text, text, bigint, uuid, integer, boolean, text) to ranza_app;
grant execute on function app.fnb_update_menu_item(
  uuid, text, text, bigint, text, boolean, uuid, boolean, integer, boolean) to ranza_app;
grant execute on function app.fnb_create_modifier(uuid, text, bigint) to ranza_app;
grant execute on function app.fnb_update_modifier(uuid, text, bigint, boolean) to ranza_app;
grant execute on function app.fnb_set_recipe_line(uuid, uuid, bigint) to ranza_app;
grant execute on function app.fnb_remove_recipe_line(uuid) to ranza_app;
grant execute on function app.fnb_create_meal_plan(
  uuid, text, text, text, boolean, boolean, boolean, bigint) to ranza_app;
grant execute on function app.fnb_update_meal_plan(uuid, text, bigint, boolean) to ranza_app;
grant execute on function app.fnb_assign_stay_meal_plan(uuid, uuid, date, date) to ranza_app;
grant execute on function app.fnb_end_stay_meal_plan(uuid, text) to ranza_app;
