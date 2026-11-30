-- Food and beverage: outlets, menus, recipes, meal plans and orders (blueprint
-- 5.6, ADR 0077 Proposed).
--
-- Owned by packages/ranza/food-and-beverage. 020500 to 020900 belong to this
-- lane. This migration is the tables, the invariants that hold for anything
-- that writes them, the read policies, the grants and the permissions. 020600
-- brings the configuration commands and 020700 the order commands.
--
-- What the database refuses, whoever asks (including the table owner):
--
--   1. An order, a line, a meal consumption, an outlet, a menu item and a meal
--      plan are never deleted. A voided order or line keeps its row, its reason
--      and its time; a retired outlet or item is marked inactive.
--   2. A settled order is final. Its money, its lines and its settlement cannot
--      change. The one thing that moves after settlement is the kitchen's
--      progress on a line (a guest may pay at the counter before the food is
--      ready), and that moves forward only.
--   3. A line's kitchen status moves forward only: pending, fired, preparing,
--      ready, served; any of them to voided; voided is final.
--   4. Money is whole minor units and a quantity of stock is whole milli-units
--      (1.5 kg is 1500). There is no float in this schema.
--   5. A discount never exceeds what it discounts, and an order's total is the
--      sum of its lines less the discount plus the tax that is added on top.
--   6. A Guest's meal is included once per day per meal (a unique key), and a
--      Stay holds one meal plan at a time (an exclusion constraint).
--   7. Everything an order names belongs to its own Organization and Property
--      (composite foreign keys), and the currency of an outlet is its
--      Property's.
--
-- Nobody writes these tables directly: ranza_app holds SELECT and nothing else,
-- and the commands in 020600 and 020700 are the only way in (ADR 0012, ADR
-- 0027). The read policies carry the commercial gates because a read has no
-- function around it.
--
-- The stock an outlet draws on is in the platform inventory module, whose
-- tables are in another schema and are not modelled by Prisma. fnb_recipes and
-- fnb_outlets therefore carry an inventory item and an inventory location as
-- plain ids and a trigger checks them; inventory records are retired and never
-- deleted, so an id that was valid cannot dangle.
--
-- SQLSTATE class RZN, Ranza's own for food and beverage:
--   RZN01 a value is missing or out of range
--   RZN02 a reason of three to five hundred characters is required
--   RZN03 that order cannot be changed as it stands (settled or voided)
--   RZN04 that kitchen status cannot follow the line's current one
--   RZN05 the stock an outlet draws on cannot be used (item, location)
--   RZN06 that Folio cannot take this order
--   RZN07 that order cannot be fired or settled as it stands
--   RZN08 the meal is not included, or has been used
--   RZN09 that idempotency key was used for a different request
--   RZN10 that item cannot be ordered at this outlet

create schema fnb;

comment on schema fnb is
  'Owned by packages/ranza/food-and-beverage. Helpers the app.fnb_* commands call; granted to nobody.';

-- ---------------------------------------------------------------------------
-- Outlets: where something is sold
-- ---------------------------------------------------------------------------

create table public.fnb_outlets (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  name text not null,
  outlet_type text not null,
  -- The kitchen, bar or minibar stock location recipes are drawn from. Null
  -- means this outlet does not track stock.
  inventory_location_id uuid,
  currency char(3) not null,
  is_active boolean not null default true,
  -- The last order number handed out, advanced under the row's lock.
  order_seq bigint not null default 0,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,

  constraint fnb_outlets_pkey primary key (id),
  constraint fnb_outlets_code_check check (code ~ '^[A-Z0-9][A-Z0-9_-]{0,15}$'),
  constraint fnb_outlets_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint fnb_outlets_type_check
    check (outlet_type in ('restaurant', 'bar', 'cafe', 'room_service', 'minibar', 'dining_hall')),
  constraint fnb_outlets_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint fnb_outlets_order_seq_check check (order_seq >= 0),
  constraint fnb_outlets_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict
);

create unique index fnb_outlets_id_property_id_organization_id_key
  on public.fnb_outlets (id, property_id, organization_id);
create unique index fnb_outlets_property_code_key
  on public.fnb_outlets (property_id, code);

comment on table public.fnb_outlets is
  'A place a Property sells food or drink: a restaurant, a bar, room service, a minibar, a dining hall. Retired, never deleted.';
comment on column public.fnb_outlets.inventory_location_id is
  'The inventory location recipes are drawn from when a line is fired. Null: this outlet does not track stock.';

-- ---------------------------------------------------------------------------
-- Menu items and their modifiers
-- ---------------------------------------------------------------------------

create table public.fnb_menu_items (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  outlet_id uuid not null,
  sku text not null,
  name text not null,
  category text not null,
  -- Per portion, in the outlet's currency. Inclusive of tax when tax_inclusive.
  unit_price_minor bigint not null,
  -- The rule that taxes a Folio line. A tax rule is what a Folio tax line
  -- hangs off; an item with a rate and no rule can be sold for cash or card
  -- and cannot be charged to a Folio.
  tax_rule_id uuid,
  tax_bps integer not null default 0,
  tax_inclusive boolean not null default true,
  kitchen_station text not null default 'none',
  is_available boolean not null default true,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,

  constraint fnb_menu_items_pkey primary key (id),
  constraint fnb_menu_items_sku_check check (sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  constraint fnb_menu_items_name_check check (char_length(btrim(name)) between 1 and 160),
  constraint fnb_menu_items_category_check
    check (category in ('starter', 'main', 'dessert', 'beverage', 'alcohol', 'breakfast',
                        'snack', 'minibar', 'meal_plan')),
  constraint fnb_menu_items_price_check
    check (unit_price_minor >= 0 and unit_price_minor <= 1000000000000),
  constraint fnb_menu_items_tax_bps_check check (tax_bps between 0 and 10000),
  constraint fnb_menu_items_station_check
    check (kitchen_station in ('hot', 'cold', 'bar', 'pastry', 'none')),
  constraint fnb_menu_items_outlet_fkey
    foreign key (outlet_id, property_id, organization_id)
    references public.fnb_outlets (id, property_id, organization_id) on delete restrict,
  constraint fnb_menu_items_tax_rule_fkey
    foreign key (tax_rule_id, property_id, organization_id)
    references public.property_tax_rules (id, property_id, organization_id) on delete restrict
);

create unique index fnb_menu_items_id_property_id_organization_id_key
  on public.fnb_menu_items (id, property_id, organization_id);
create unique index fnb_menu_items_outlet_sku_key on public.fnb_menu_items (outlet_id, sku);

create table public.fnb_menu_modifiers (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  menu_item_id uuid not null,
  name text not null,
  -- Added to the portion's price; negative takes something off ("no cheese").
  price_delta_minor bigint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,

  constraint fnb_menu_modifiers_pkey primary key (id),
  constraint fnb_menu_modifiers_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint fnb_menu_modifiers_delta_check
    check (price_delta_minor between -1000000000000 and 1000000000000),
  constraint fnb_menu_modifiers_item_fkey
    foreign key (menu_item_id, property_id, organization_id)
    references public.fnb_menu_items (id, property_id, organization_id) on delete restrict
);

create unique index fnb_menu_modifiers_id_property_id_organization_id_key
  on public.fnb_menu_modifiers (id, property_id, organization_id);
create unique index fnb_menu_modifiers_item_name_key
  on public.fnb_menu_modifiers (menu_item_id, lower(btrim(name)));

-- ---------------------------------------------------------------------------
-- Recipes: what a portion draws from stock
-- ---------------------------------------------------------------------------

create table public.fnb_recipes (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  menu_item_id uuid not null,
  -- An inventory.items id. No foreign key across schemas; a trigger checks it.
  inventory_item_id uuid not null,
  -- Milli-units of the inventory item's unit of measure per portion.
  qty_milli bigint not null,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,

  constraint fnb_recipes_pkey primary key (id),
  constraint fnb_recipes_qty_check check (qty_milli > 0 and qty_milli <= 1000000000000),
  constraint fnb_recipes_item_fkey
    foreign key (menu_item_id, property_id, organization_id)
    references public.fnb_menu_items (id, property_id, organization_id) on delete restrict
);

create unique index fnb_recipes_item_ingredient_key
  on public.fnb_recipes (menu_item_id, inventory_item_id);

comment on table public.fnb_recipes is
  'The bill of materials of one portion. Firing a line posts one immutable inventory issue per row (ADR 0077).';

-- ---------------------------------------------------------------------------
-- Meal plans, and the Stay that holds one
-- ---------------------------------------------------------------------------

create table public.fnb_meal_plans (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  name text not null,
  plan_type text not null,
  includes_breakfast boolean not null default false,
  includes_lunch boolean not null default false,
  includes_dinner boolean not null default false,
  -- What the plan is sold for per night, in the Property's currency; the room
  -- rate or a package is where it is charged, not this table.
  daily_rate_minor bigint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,

  constraint fnb_meal_plans_pkey primary key (id),
  constraint fnb_meal_plans_code_check check (code ~ '^[A-Z0-9][A-Z0-9_-]{0,15}$'),
  constraint fnb_meal_plans_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint fnb_meal_plans_type_check
    check (plan_type in ('bb', 'hb', 'fb', 'all_inclusive', 'dorm_board')),
  constraint fnb_meal_plans_includes_a_meal_check
    check (includes_breakfast or includes_lunch or includes_dinner),
  constraint fnb_meal_plans_rate_check
    check (daily_rate_minor >= 0 and daily_rate_minor <= 1000000000000),
  constraint fnb_meal_plans_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict
);

create unique index fnb_meal_plans_id_property_id_organization_id_key
  on public.fnb_meal_plans (id, property_id, organization_id);
create unique index fnb_meal_plans_property_code_key on public.fnb_meal_plans (property_id, code);

create table public.fnb_stay_meal_plans (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  stay_id uuid not null,
  meal_plan_id uuid not null,
  -- The nights the plan covers: the first and the last business date, both in.
  starts_on date not null,
  ends_on date not null,
  assigned_by uuid not null,
  -- Set when a person ends the plan early; the plan then covers nothing more.
  ended_at timestamptz(6),
  ended_by uuid,
  end_reason text,
  created_at timestamptz(6) not null default current_timestamp,

  constraint fnb_stay_meal_plans_pkey primary key (id),
  constraint fnb_stay_meal_plans_span_check check (ends_on >= starts_on),
  constraint fnb_stay_meal_plans_end_says_who_check check (
    (ended_at is null) = (ended_by is null)
    and (ended_at is null) = (end_reason is null)),
  constraint fnb_stay_meal_plans_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id) on delete restrict,
  constraint fnb_stay_meal_plans_plan_fkey
    foreign key (meal_plan_id, property_id, organization_id)
    references public.fnb_meal_plans (id, property_id, organization_id) on delete restrict,
  -- One plan at a time. Two people assigning at once end with one row and one
  -- refusal from Postgres.
  constraint fnb_stay_meal_plans_one_at_a_time
    exclude using gist (stay_id with =, daterange(starts_on, ends_on, '[]') with &&)
    where (ended_at is null)
);

create unique index fnb_stay_meal_plans_id_property_id_organization_id_key
  on public.fnb_stay_meal_plans (id, property_id, organization_id);
create index fnb_stay_meal_plans_stay_idx on public.fnb_stay_meal_plans (stay_id, starts_on);

-- ---------------------------------------------------------------------------
-- Orders and their lines
-- ---------------------------------------------------------------------------

create table public.fnb_orders (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  outlet_id uuid not null,
  order_number text not null,
  service_context text not null,
  table_label text,
  stay_id uuid,
  -- Which meal of the plan a meal_plan order is.
  meal text,
  folio_id uuid,
  status text not null default 'open',
  currency char(3) not null,
  subtotal_minor bigint not null default 0,
  discount_minor bigint not null default 0,
  discount_reason text,
  tax_minor bigint not null default 0,
  total_minor bigint not null default 0,
  settlement_method text,
  folio_line_id uuid,
  void_reason text,
  voided_by uuid,
  voided_at timestamptz(6),
  opened_by uuid not null,
  settled_by uuid,
  settled_at timestamptz(6),
  -- The caller's keys, so a double press or a retried request is one order and
  -- one settlement.
  open_key text,
  settle_key text,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,

  constraint fnb_orders_pkey primary key (id),
  constraint fnb_orders_context_check
    check (service_context in ('table', 'room_service', 'minibar', 'takeaway', 'meal_plan')),
  constraint fnb_orders_status_check
    check (status in ('open', 'sent_to_kitchen', 'preparing', 'ready', 'served', 'settled', 'voided')),
  constraint fnb_orders_meal_check check (meal is null or meal in ('breakfast', 'lunch', 'dinner')),
  constraint fnb_orders_table_label_check
    check (table_label is null or char_length(btrim(table_label)) between 1 and 40),
  constraint fnb_orders_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint fnb_orders_method_check
    check (settlement_method is null
           or settlement_method in ('folio_charge', 'cash', 'card', 'meal_plan_included')),
  constraint fnb_orders_money_check check (
    subtotal_minor >= 0 and discount_minor >= 0 and tax_minor >= 0 and total_minor >= 0
    and discount_minor <= subtotal_minor
    and total_minor >= subtotal_minor - discount_minor
    and total_minor <= subtotal_minor - discount_minor + tax_minor),
  constraint fnb_orders_discount_has_a_reason_check
    check (discount_minor = 0 or char_length(btrim(coalesce(discount_reason, ''))) between 3 and 500),
  constraint fnb_orders_context_names_who_check check (
    case service_context
      when 'room_service' then stay_id is not null
      when 'minibar' then stay_id is not null
      when 'meal_plan' then stay_id is not null and meal is not null
      else true
    end),
  constraint fnb_orders_settled_says_how_check check (
    (status = 'settled')
      = (settlement_method is not null and settled_by is not null and settled_at is not null)),
  constraint fnb_orders_folio_charge_names_its_line_check check (
    (coalesce(settlement_method, '') = 'folio_charge')
      = (folio_id is not null and folio_line_id is not null)),
  constraint fnb_orders_folio_line_fkey
    foreign key (folio_line_id) references public.folio_lines (id) on delete restrict,
  constraint fnb_orders_voided_says_why_check check (
    (status = 'voided')
      = (voided_by is not null and voided_at is not null
         and char_length(btrim(coalesce(void_reason, ''))) between 3 and 500)),
  constraint fnb_orders_outlet_fkey
    foreign key (outlet_id, property_id, organization_id)
    references public.fnb_outlets (id, property_id, organization_id) on delete restrict,
  constraint fnb_orders_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id) on delete restrict,
  constraint fnb_orders_folio_fkey
    foreign key (folio_id, property_id, organization_id)
    references public.folios (id, property_id, organization_id) on delete restrict
);

create unique index fnb_orders_id_property_id_organization_id_key
  on public.fnb_orders (id, property_id, organization_id);
create unique index fnb_orders_outlet_number_key on public.fnb_orders (outlet_id, order_number);
create unique index fnb_orders_open_key
  on public.fnb_orders (organization_id, open_key) where open_key is not null;
create unique index fnb_orders_settle_key
  on public.fnb_orders (organization_id, settle_key) where settle_key is not null;
create index fnb_orders_property_status_idx
  on public.fnb_orders (property_id, status, created_at desc);
create index fnb_orders_stay_idx on public.fnb_orders (stay_id) where stay_id is not null;

comment on column public.fnb_orders.total_minor is
  'What is due: the lines less the discount, plus the tax that is added on top of an exclusive price. An inclusive price already holds its tax.';
comment on column public.fnb_orders.status is
  'open to served follows the kitchen; settled and voided are final. A settled order''s lines still move forward in the kitchen.';

create table public.fnb_order_lines (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  order_id uuid not null,
  menu_item_id uuid not null,
  -- What was sold, as it was when it was sold: a later price or name change
  -- never rewrites a past order.
  item_name text not null,
  quantity integer not null,
  unit_price_minor bigint not null,
  modifiers_json jsonb not null default '[]'::jsonb,
  modifiers_delta_minor bigint not null default 0,
  line_total_minor bigint not null,
  discount_minor bigint not null default 0,
  tax_rule_id uuid,
  tax_rate_bps integer not null default 0,
  tax_inclusive boolean not null default true,
  tax_minor bigint not null default 0,
  kitchen_station text not null,
  kot_status text not null default 'pending',
  notes text,
  fired_at timestamptz(6),
  preparing_at timestamptz(6),
  ready_at timestamptz(6),
  served_at timestamptz(6),
  void_reason text,
  voided_by uuid,
  voided_at timestamptz(6),
  recipe_deducted boolean not null default false,
  created_at timestamptz(6) not null default current_timestamp,

  constraint fnb_order_lines_pkey primary key (id),
  constraint fnb_order_lines_quantity_check check (quantity between 1 and 999),
  constraint fnb_order_lines_price_check
    check (unit_price_minor >= 0 and unit_price_minor <= 1000000000000),
  constraint fnb_order_lines_modifiers_check
    check (jsonb_typeof(modifiers_json) = 'array'
           and modifiers_delta_minor between -1000000000000 and 1000000000000),
  constraint fnb_order_lines_total_check check (
    line_total_minor >= 0
    and line_total_minor = quantity::bigint * (unit_price_minor + modifiers_delta_minor)),
  constraint fnb_order_lines_discount_check
    check (discount_minor >= 0 and discount_minor <= line_total_minor),
  constraint fnb_order_lines_tax_check check (tax_rate_bps between 0 and 10000 and tax_minor >= 0),
  constraint fnb_order_lines_station_check
    check (kitchen_station in ('hot', 'cold', 'bar', 'pastry', 'none')),
  constraint fnb_order_lines_status_check
    check (kot_status in ('pending', 'fired', 'preparing', 'ready', 'served', 'voided')),
  constraint fnb_order_lines_notes_check check (notes is null or char_length(notes) <= 300),
  constraint fnb_order_lines_voided_says_why_check check (
    (kot_status = 'voided')
      = (voided_by is not null and voided_at is not null
         and char_length(btrim(coalesce(void_reason, ''))) between 3 and 500)),
  constraint fnb_order_lines_fired_has_a_time_check
    check ((kot_status in ('pending', 'voided')) or fired_at is not null),
  constraint fnb_order_lines_order_fkey
    foreign key (order_id, property_id, organization_id)
    references public.fnb_orders (id, property_id, organization_id) on delete restrict,
  constraint fnb_order_lines_item_fkey
    foreign key (menu_item_id, property_id, organization_id)
    references public.fnb_menu_items (id, property_id, organization_id) on delete restrict,
  constraint fnb_order_lines_tax_rule_fkey
    foreign key (tax_rule_id, property_id, organization_id)
    references public.property_tax_rules (id, property_id, organization_id) on delete restrict
);

create index fnb_order_lines_order_idx on public.fnb_order_lines (order_id, created_at);
create index fnb_order_lines_board_idx
  on public.fnb_order_lines (property_id, kot_status, kitchen_station)
  where kot_status in ('fired', 'preparing', 'ready');

-- One meal is included once, whoever takes the order and however many plans a
-- Stay has held. This is what stops meal_plan_included being a free-settle
-- button.
create table public.fnb_meal_consumptions (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  stay_id uuid not null,
  stay_meal_plan_id uuid not null,
  business_date date not null,
  meal text not null,
  order_id uuid not null,
  recorded_by uuid not null,
  created_at timestamptz(6) not null default current_timestamp,

  constraint fnb_meal_consumptions_pkey primary key (id),
  constraint fnb_meal_consumptions_meal_check check (meal in ('breakfast', 'lunch', 'dinner')),
  constraint fnb_meal_consumptions_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id) on delete restrict,
  constraint fnb_meal_consumptions_plan_fkey
    foreign key (stay_meal_plan_id, property_id, organization_id)
    references public.fnb_stay_meal_plans (id, property_id, organization_id) on delete restrict,
  constraint fnb_meal_consumptions_order_fkey
    foreign key (order_id, property_id, organization_id)
    references public.fnb_orders (id, property_id, organization_id) on delete restrict
);

create unique index fnb_meal_consumptions_meal_key
  on public.fnb_meal_consumptions (stay_id, business_date, meal);
create unique index fnb_meal_consumptions_order_key on public.fnb_meal_consumptions (order_id);

-- ---------------------------------------------------------------------------
-- The currency is the Property's, never the caller's
-- ---------------------------------------------------------------------------

create function fnb.outlet_takes_its_propertys_currency()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  select property.currency into new.currency
    from public.properties as property
   where property.id = new.property_id
     and property.organization_id = new.organization_id;
  if new.currency is null then
    raise exception 'that Property is not reachable'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger fnb_outlets_currency
  before insert on public.fnb_outlets
  for each row execute function fnb.outlet_takes_its_propertys_currency();

-- ---------------------------------------------------------------------------
-- What a row keeps once it exists
-- ---------------------------------------------------------------------------

-- Names the columns that may not change, per table, in the trigger's arguments.
-- Compared as jsonb so one function serves every table, and a column added
-- later is protected by being listed, never by being forgotten.
create function fnb.keeps_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  column_name text;
begin
  foreach column_name in array tg_argv loop
    if (to_jsonb(new) -> column_name) is distinct from (to_jsonb(old) -> column_name) then
      raise exception '% keeps its %', tg_table_name, column_name
        using errcode = '42501';
    end if;
  end loop;
  return new;
end;
$$;

create function fnb.forbid_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'food and beverage records are retired, voided or answered, never deleted'
    using errcode = '42501';
end;
$$;

create trigger fnb_outlets_keep_identity
  before update on public.fnb_outlets
  for each row execute function fnb.keeps_columns(
    'id', 'organization_id', 'property_id', 'code', 'outlet_type', 'currency', 'created_at');
create trigger fnb_menu_items_keep_identity
  before update on public.fnb_menu_items
  for each row execute function fnb.keeps_columns(
    'id', 'organization_id', 'property_id', 'outlet_id', 'sku', 'created_at');
create trigger fnb_menu_modifiers_keep_identity
  before update on public.fnb_menu_modifiers
  for each row execute function fnb.keeps_columns(
    'id', 'organization_id', 'property_id', 'menu_item_id', 'created_at');
create trigger fnb_recipes_keep_identity
  before update on public.fnb_recipes
  for each row execute function fnb.keeps_columns(
    'id', 'organization_id', 'property_id', 'menu_item_id', 'inventory_item_id', 'created_at');
create trigger fnb_meal_plans_keep_identity
  before update on public.fnb_meal_plans
  for each row execute function fnb.keeps_columns(
    'id', 'organization_id', 'property_id', 'code', 'plan_type', 'created_at');
create trigger fnb_stay_meal_plans_keep_identity
  before update on public.fnb_stay_meal_plans
  for each row execute function fnb.keeps_columns(
    'id', 'organization_id', 'property_id', 'stay_id', 'meal_plan_id', 'starts_on',
    'ends_on', 'assigned_by', 'created_at');

create trigger fnb_outlets_never_deleted
  before delete on public.fnb_outlets for each row execute function fnb.forbid_delete();
create trigger fnb_menu_items_never_deleted
  before delete on public.fnb_menu_items for each row execute function fnb.forbid_delete();
create trigger fnb_menu_modifiers_never_deleted
  before delete on public.fnb_menu_modifiers for each row execute function fnb.forbid_delete();
create trigger fnb_meal_plans_never_deleted
  before delete on public.fnb_meal_plans for each row execute function fnb.forbid_delete();
create trigger fnb_stay_meal_plans_never_deleted
  before delete on public.fnb_stay_meal_plans for each row execute function fnb.forbid_delete();
create trigger fnb_orders_never_deleted
  before delete on public.fnb_orders for each row execute function fnb.forbid_delete();
create trigger fnb_order_lines_never_deleted
  before delete on public.fnb_order_lines for each row execute function fnb.forbid_delete();
create trigger fnb_meal_consumptions_never_deleted
  before delete on public.fnb_meal_consumptions for each row execute function fnb.forbid_delete();

-- A consumption is a fact about a meal that was eaten.
create function fnb.forbid_rewrite()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'a meal that was included stays included'
    using errcode = '42501';
end;
$$;

create trigger fnb_meal_consumptions_never_rewritten
  before update on public.fnb_meal_consumptions
  for each row execute function fnb.forbid_rewrite();

-- Orders: a settled or a voided order is history, and the order's identity,
-- number and who opened it never move.
create function fnb.order_is_final_once_closed()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status in ('settled', 'voided') then
    raise exception 'a settled or voided order cannot be changed'
      using errcode = 'RZN03';
  end if;
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.property_id <> old.property_id
     or new.outlet_id <> old.outlet_id
     or new.order_number <> old.order_number
     or new.service_context <> old.service_context
     or new.stay_id is distinct from old.stay_id
     or new.currency <> old.currency
     or new.opened_by <> old.opened_by
     or new.created_at <> old.created_at then
    raise exception 'an order keeps its outlet, number, context, Stay, currency and who opened it'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger fnb_orders_final_once_closed
  before update on public.fnb_orders
  for each row execute function fnb.order_is_final_once_closed();

-- Lines: the kitchen's status moves forward, and what was sold does not change.
-- Once the order is settled only the kitchen's progress still moves; once it is
-- voided nothing does. The order is read as security definer so a policy that
-- hides it from the caller cannot hide the fact that it is closed.
create function fnb.line_follows_its_order_and_the_kitchen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  order_status text;
  allowed boolean;
begin
  select placed.status into order_status
    from public.fnb_orders as placed
   where placed.id = new.order_id;

  if tg_op = 'INSERT' then
    if order_status is null or order_status in ('settled', 'voided') then
      raise exception 'a line is added only to an order that is still being taken'
        using errcode = 'RZN03';
    end if;
    if new.kot_status <> 'pending' then
      raise exception 'a line begins pending'
        using errcode = 'RZN04';
    end if;
    return new;
  end if;

  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.property_id <> old.property_id
     or new.order_id <> old.order_id
     or new.menu_item_id <> old.menu_item_id
     or new.item_name <> old.item_name
     or new.quantity <> old.quantity
     or new.unit_price_minor <> old.unit_price_minor
     or new.modifiers_json <> old.modifiers_json
     or new.modifiers_delta_minor <> old.modifiers_delta_minor
     or new.line_total_minor <> old.line_total_minor
     or new.kitchen_station <> old.kitchen_station
     or new.notes is distinct from old.notes
     or new.created_at <> old.created_at then
    raise exception 'a line keeps what was sold'
      using errcode = '42501';
  end if;

  if order_status = 'voided' then
    raise exception 'a voided order cannot be changed'
      using errcode = 'RZN03';
  end if;
  if order_status = 'settled'
     and (new.discount_minor <> old.discount_minor
          or new.tax_minor <> old.tax_minor
          or new.tax_rule_id is distinct from old.tax_rule_id
          or new.tax_rate_bps <> old.tax_rate_bps
          or new.tax_inclusive <> old.tax_inclusive
          or new.kot_status = 'voided'
          or new.recipe_deducted <> old.recipe_deducted) then
    raise exception 'a settled order''s money and lines cannot be changed'
      using errcode = 'RZN03';
  end if;

  allowed := case old.kot_status
    when new.kot_status then true
    when 'pending' then new.kot_status in ('fired', 'voided')
                        or (new.kot_status = 'served' and old.kitchen_station = 'none')
    when 'fired' then new.kot_status in ('preparing', 'voided')
    when 'preparing' then new.kot_status in ('ready', 'voided')
    when 'ready' then new.kot_status in ('served', 'voided')
    when 'served' then new.kot_status = 'voided'
    else false
  end;
  if not allowed then
    raise exception 'a line moves forward in the kitchen and a voided line stays voided'
      using errcode = 'RZN04';
  end if;
  return new;
end;
$$;

create trigger fnb_order_lines_follow_the_order
  before insert or update on public.fnb_order_lines
  for each row execute function fnb.line_follows_its_order_and_the_kitchen();

-- ---------------------------------------------------------------------------
-- The stock an outlet draws on belongs to the Organization and the Property
-- ---------------------------------------------------------------------------

-- Security definer: the inventory tables hide rows from a caller without an
-- inventory permission, and a waiter who may fire a line may hold none. The
-- check is of the ids, never of what the caller may read.
create function fnb.stock_link_is_valid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'fnb_outlets' then
    if new.inventory_location_id is not null
       and (tg_op = 'INSERT'
            or new.inventory_location_id is distinct from old.inventory_location_id)
       and not exists (
         select 1 from inventory.locations as place
          where place.id = new.inventory_location_id
            and place.organization_id = new.organization_id
            and place.scope_id = new.property_id
            and place.is_active) then
      raise exception 'that stock location is not an active one of this Property'
        using errcode = 'RZN05';
    end if;
  else
    if not exists (
         select 1 from inventory.items as stocked
          where stocked.id = new.inventory_item_id
            and stocked.organization_id = new.organization_id
            and stocked.is_active) then
      raise exception 'that stock item is not an active one of this Organization'
        using errcode = 'RZN05';
    end if;
  end if;
  return new;
end;
$$;

create trigger fnb_outlets_stock_link
  before insert or update of inventory_location_id on public.fnb_outlets
  for each row execute function fnb.stock_link_is_valid();
create trigger fnb_recipes_stock_link
  before insert on public.fnb_recipes
  for each row execute function fnb.stock_link_is_valid();

revoke execute on function fnb.outlet_takes_its_propertys_currency() from public;
revoke execute on function fnb.keeps_columns() from public;
revoke execute on function fnb.forbid_delete() from public;
revoke execute on function fnb.forbid_rewrite() from public;
revoke execute on function fnb.order_is_final_once_closed() from public;
revoke execute on function fnb.line_follows_its_order_and_the_kitchen() from public;
revoke execute on function fnb.stock_link_is_valid() from public;

-- ---------------------------------------------------------------------------
-- Reading: the commercial gates in the policy, because a read has no function
-- around it (ADR 0012)
-- ---------------------------------------------------------------------------

-- Any of the five permissions opens the screen, so a role that holds only
-- fnb.kitchen does not land on an empty page.
create function app.fnb_can_view(target_organization_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app.has_organization_permission(target_organization_id, 'fnb.view')
      or app.has_organization_permission(target_organization_id, 'fnb.take_orders')
      or app.has_organization_permission(target_organization_id, 'fnb.kitchen')
      or app.has_organization_permission(target_organization_id, 'fnb.manage')
      or app.has_organization_permission(target_organization_id, 'fnb.void_or_discount')
$$;

comment on function app.fnb_can_view(uuid) is
  'The permission clause of every food and beverage read: any of the five fnb permissions.';

revoke execute on function app.fnb_can_view(uuid) from public;
grant execute on function app.fnb_can_view(uuid) to ranza_app;

alter table public.fnb_outlets enable row level security;
alter table public.fnb_outlets force row level security;
alter table public.fnb_menu_items enable row level security;
alter table public.fnb_menu_items force row level security;
alter table public.fnb_menu_modifiers enable row level security;
alter table public.fnb_menu_modifiers force row level security;
alter table public.fnb_recipes enable row level security;
alter table public.fnb_recipes force row level security;
alter table public.fnb_meal_plans enable row level security;
alter table public.fnb_meal_plans force row level security;
alter table public.fnb_stay_meal_plans enable row level security;
alter table public.fnb_stay_meal_plans force row level security;
alter table public.fnb_orders enable row level security;
alter table public.fnb_orders force row level security;
alter table public.fnb_order_lines enable row level security;
alter table public.fnb_order_lines force row level security;
alter table public.fnb_meal_consumptions enable row level security;
alter table public.fnb_meal_consumptions force row level security;

-- There is deliberately no write policy on any of these tables: under FORCE row
-- level security an absent policy denies, and the commands are the way in.
create policy fnb_outlets_read on public.fnb_outlets
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_menu_items_read on public.fnb_menu_items
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_menu_modifiers_read on public.fnb_menu_modifiers
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_recipes_read on public.fnb_recipes
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_meal_plans_read on public.fnb_meal_plans
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_stay_meal_plans_read on public.fnb_stay_meal_plans
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_orders_read on public.fnb_orders
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_order_lines_read on public.fnb_order_lines
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

create policy fnb_meal_consumptions_read on public.fnb_meal_consumptions
  for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(property_id, 'food_and_beverage', 'food_and_beverage')
    and app.fnb_can_view(organization_id));

-- ---------------------------------------------------------------------------
-- Grants: ranza_app reads and nothing else (ADR 0012)
-- ---------------------------------------------------------------------------

revoke all on schema fnb from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.fnb_outlets, public.fnb_menu_items, public.fnb_menu_modifiers,
              public.fnb_recipes, public.fnb_meal_plans, public.fnb_stay_meal_plans,
              public.fnb_orders, public.fnb_order_lines, public.fnb_meal_consumptions
  from public, ranza_app, ranza_worker, ranza_auth;

grant select on public.fnb_outlets, public.fnb_menu_items, public.fnb_menu_modifiers,
                public.fnb_recipes, public.fnb_meal_plans, public.fnb_stay_meal_plans,
                public.fnb_orders, public.fnb_order_lines, public.fnb_meal_consumptions
  to ranza_app;

-- ---------------------------------------------------------------------------
-- The permissions
-- ---------------------------------------------------------------------------

-- First, because staff_roles_permissions_are_known refuses a key the catalogue
-- does not hold. Under the food_and_beverage Entitlement, which is the one the
-- screen and the policies above are gated by.
insert into public.staff_permissions (key, module_key) values
  ('fnb.view', 'food_and_beverage'),
  ('fnb.take_orders', 'food_and_beverage'),
  ('fnb.kitchen', 'food_and_beverage'),
  ('fnb.manage', 'food_and_beverage'),
  ('fnb.void_or_discount', 'food_and_beverage');

-- Owner and Manager hold all five. No other shipped role holds one: a front desk
-- that takes a room-service order is a decision an Organization makes by
-- composing a role. Appended rather than assigned, for the reason 20260916004200
-- gives.
update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['fnb.view', 'fnb.take_orders', 'fnb.kitchen',
                                      'fnb.manage', 'fnb.void_or_discount']) as wanted
                   where wanted <> all (permissions)),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

-- staff_roles is FORCE row level security and this migration brings no policy
-- for the statement above, so a migrating role that stopped bypassing it would
-- match nothing and say nothing. Asserted, as 20260916010600 does.
do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager')
         and permissions @> array['fnb.view', 'fnb.take_orders', 'fnb.kitchen',
                                  'fnb.manage', 'fnb.void_or_discount']) <> 2 then
    raise exception 'the food and beverage permissions did not reach the shipped owner and manager roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key not in ('owner', 'manager')
                and permissions && array['fnb.view', 'fnb.take_orders', 'fnb.kitchen',
                                         'fnb.manage', 'fnb.void_or_discount']) then
    raise exception 'a food and beverage permission reached a shipped role that must not hold one';
  end if;
end;
$$;
