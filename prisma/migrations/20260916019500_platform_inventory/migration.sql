-- platform/inventory: items, storage locations and an immutable stock ledger
-- (blueprint 5.7, ADR 0075 Proposed).
--
-- Owned by packages/platform/inventory (ADR 0008). A reusable, host-agnostic
-- module: it knows an organization, a scope (the place stock is held at, which
-- the host names), a location inside that scope, an item and a movement. A host
-- adapter in packages/adapters/ranza-inventory says what a scope is.
--
-- ON THE NUMBER. 019500 to 019900 belong to this lane. This migration is the
-- tables, the invariants that hold for anything that writes them, the read
-- policies, the grants and the permissions. 019600 is the commands.
--
-- What the database refuses, whoever asks (including the table owner):
--
--   1. A movement is never changed or deleted. A correction is a reversal, which
--      is a movement of the opposite sign that names the one it answers, once.
--   2. Stock never goes below zero at a location. The check and the lock it is
--      made under live in a trigger on the ledger, so a function that forgets
--      them, or a second writer added later, is still bound. Two issues at the
--      same moment end with one stock-out refusal, not an oversold shelf.
--   3. A movement names an item and a location of its own organization, and the
--      location is in the scope the movement says (composite foreign keys), and
--      is in the item's currency.
--   4. Quantities are whole milli-units (1.5 kg is 1500) and money is whole
--      minor units. There is no float in this schema.
--
-- Nobody writes these tables directly: ranza_app holds SELECT and nothing else,
-- and the commands in 019600 are the only way in (ADR 0012, ADR 0027). The read
-- policies carry the commercial gates, because a read has no function around it.
--
-- SQLSTATE class RZI, Ranza's own for inventory:
--   RZI01 not enough stock at that location
--   RZI02 that idempotency key was used for a different movement
--   RZI03 that movement cannot be reversed (already reversed, or a reversal)
--   RZI04 that stock count cannot be changed or posted as it stands
--   RZI05 a transfer needs two different locations of one scope
--   RZI06 the item or the location is no longer in use

create schema inventory;

comment on schema inventory is
  'Owned by packages/platform/inventory. Items, locations and an append-only movement ledger.';

-- ---------------------------------------------------------------------------
-- Items: what is stocked. Organization-wide; where it is held is the ledger's.
-- ---------------------------------------------------------------------------

create table inventory.items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  sku text not null
    check (sku ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  category text not null check (char_length(btrim(category)) between 1 and 80),
  uom text not null
    check (uom in ('piece', 'kg', 'g', 'l', 'ml', 'pack', 'box', 'bottle', 'meter')),
  reorder_level_milli bigint not null default 0 check (reorder_level_milli >= 0),
  default_unit_cost_minor bigint not null default 0 check (default_unit_cost_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),

  unique (organization_id, sku),
  unique (organization_id, id)
);

comment on column inventory.items.reorder_level_milli is
  'In milli-units of the item''s uom: 1.5 kg is 1500. Zero means no reorder level.';
comment on column inventory.items.default_unit_cost_minor is
  'Minor currency units per whole uom (per kg, per piece): the cost a receipt takes when it names none.';

-- ---------------------------------------------------------------------------
-- Locations: where stock is held, inside one scope.
-- ---------------------------------------------------------------------------

create table inventory.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  -- Opaque to this module: the place the host holds stock at. No foreign key,
  -- exactly as audit.records.location_id has none; the host's gate asks whether
  -- the caller reaches it.
  scope_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  location_type text not null
    check (location_type in
      ('main_store', 'kitchen', 'bar', 'housekeeping', 'maintenance', 'minibar', 'other')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),

  unique (organization_id, scope_id, code),
  unique (organization_id, scope_id, id)
);

create index locations_scope_idx on inventory.locations (organization_id, scope_id, code);

-- ---------------------------------------------------------------------------
-- Movements: the ledger. One signed quantity per row; stock on hand is the sum.
-- ---------------------------------------------------------------------------

create table inventory.movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  item_id uuid not null,
  location_id uuid not null,
  movement_type text not null
    check (movement_type in
      ('receipt', 'issue', 'transfer_out', 'transfer_in', 'count_adjustment',
       'wastage', 'return_out', 'reversal')),
  delta_milli bigint not null check (delta_milli <> 0),
  -- Minor units per whole uom at the moment of the movement.
  unit_cost_minor bigint not null default 0 check (unit_cost_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  reference_type text check (reference_type ~ '^[a-z][a-z0-9_]*$'),
  reference_id uuid,
  -- The other leg of a transfer, or of the reversal of one. Symmetric: each leg
  -- names the other, so neither row is ever updated to say so.
  paired_movement_id uuid,
  idempotency_key text check (char_length(idempotency_key) between 1 and 200),
  recorded_by uuid not null,
  recorded_at timestamptz not null default now(),

  unique (organization_id, id),

  -- The sign a type may have. A count adjustment and a reversal take either.
  constraint movements_sign_follows_type check (
    case movement_type
      when 'receipt' then delta_milli > 0
      when 'transfer_in' then delta_milli > 0
      when 'issue' then delta_milli < 0
      when 'wastage' then delta_milli < 0
      when 'return_out' then delta_milli < 0
      when 'transfer_out' then delta_milli < 0
      else true
    end),
  constraint movements_reversal_names_its_original check (
    (movement_type = 'reversal')
      = (reference_type = 'movement' and reference_id is not null)),
  constraint movements_pair_is_another_row check (paired_movement_id is distinct from id),

  foreign key (organization_id, item_id)
    references inventory.items (organization_id, id) on delete restrict,
  foreign key (organization_id, scope_id, location_id)
    references inventory.locations (organization_id, scope_id, id) on delete restrict,
  -- Both legs are inserted before either can be checked against the other.
  foreign key (organization_id, paired_movement_id)
    references inventory.movements (organization_id, id)
    on delete restrict deferrable initially deferred
);

create index movements_stock_idx on inventory.movements (item_id, location_id);
create index movements_scope_time_idx
  on inventory.movements (organization_id, scope_id, recorded_at desc, id desc);
create index movements_item_time_idx
  on inventory.movements (organization_id, item_id, recorded_at desc, id desc);

-- A key is spent once per Organization: the retry of a goods receipt or of a
-- recipe deduction finds its movement instead of posting a second.
create unique index movements_idempotency_key
  on inventory.movements (organization_id, idempotency_key)
  where idempotency_key is not null;

-- A movement is answered once.
create unique index movements_reversed_once
  on inventory.movements (organization_id, reference_id)
  where movement_type = 'reversal';

-- ---------------------------------------------------------------------------
-- Stock counts: a physical count of one location, posted once.
-- ---------------------------------------------------------------------------

create table inventory.stock_counts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  location_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'posted', 'cancelled')),
  note text check (note is null or char_length(note) <= 500),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  posted_by uuid,
  posted_at timestamptz,
  adjustments integer check (adjustments is null or adjustments >= 0),

  constraint stock_counts_posted_says_who check (
    (status = 'posted') = (posted_by is not null and posted_at is not null and adjustments is not null)),

  unique (organization_id, scope_id, id),
  foreign key (organization_id, scope_id, location_id)
    references inventory.locations (organization_id, scope_id, id) on delete restrict
);

create index stock_counts_location_idx
  on inventory.stock_counts (organization_id, scope_id, location_id, created_at desc);

create table inventory.stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid not null,
  count_id uuid not null,
  item_id uuid not null,
  -- Null is "not counted": the line is skipped when the count is posted.
  counted_milli bigint check (counted_milli is null or counted_milli >= 0),
  -- Set when the count is posted, from the ledger as it stood under the lock.
  system_milli bigint,
  variance_milli bigint,

  constraint stock_count_lines_variance_is_the_difference check (
    variance_milli is null
    or (counted_milli is not null and system_milli is not null
        and variance_milli = counted_milli - system_milli)),

  unique (count_id, item_id),
  foreign key (organization_id, scope_id, count_id)
    references inventory.stock_counts (organization_id, scope_id, id) on delete restrict,
  foreign key (organization_id, item_id)
    references inventory.items (organization_id, id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- The ledger is append-only
-- ---------------------------------------------------------------------------

-- Row-level security binds the runtime role; it does not bind a superuser or a
-- role with BYPASSRLS, which is what runs migrations. A trigger fires for
-- everybody, as audit.records' and finance's do. A determined administrator can
-- still drop it; that is an operational control, not a constraint.
create function inventory.forbid_rewrite()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'inventory history is append-only: a correction is a reversal'
    using errcode = '42501';
end;
$$;

create trigger movements_append_only
  before update or delete on inventory.movements
  for each row execute function inventory.forbid_rewrite();

create trigger movements_no_truncate
  before truncate on inventory.movements
  for each statement execute function inventory.forbid_rewrite();

-- ---------------------------------------------------------------------------
-- Stock never goes below zero, and a reversal reverses what it says it does
-- ---------------------------------------------------------------------------

-- Security definer so the sum sees every movement whoever inserts: a policy
-- that hid rows from the caller would otherwise shrink the figure the guard is
-- made against, and a shelf would read emptier than it is.
--
-- The lock is its own statement, taken before the sum: a statement's snapshot
-- is taken when it starts, so a sum taken first would not see a row the other
-- writer commits while this one waits. The lock is the transaction's and is
-- released at its end, so a second writer waits for the first to commit or roll
-- back and then sums what is true.
create function inventory.stock_key(target_item uuid, target_location uuid)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.hashtextextended(
    'inventory:' || target_item::text || ':' || target_location::text, 0)
$$;

create function inventory.movement_is_guarded()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  item_currency text;
  on_hand bigint;
  original inventory.movements%rowtype;
begin
  select item.currency into item_currency
    from inventory.items as item
   where item.organization_id = new.organization_id
     and item.id = new.item_id;

  if found and new.currency is distinct from item_currency then
    raise exception 'a movement is in the currency of its item'
      using errcode = '23514';
  end if;

  if new.movement_type = 'reversal' then
    select * into original
      from inventory.movements as candidate
     where candidate.organization_id = new.organization_id
       and candidate.id = new.reference_id;

    if not found
       or original.movement_type = 'reversal'
       or original.item_id <> new.item_id
       or original.location_id <> new.location_id
       or original.delta_milli <> - new.delta_milli then
      raise exception 'a reversal is the opposite of one movement that is not itself a reversal'
        using errcode = 'RZI03';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    inventory.stock_key(new.item_id, new.location_id));

  select coalesce(sum(movement.delta_milli), 0) into on_hand
    from inventory.movements as movement
   where movement.item_id = new.item_id
     and movement.location_id = new.location_id;

  if on_hand + new.delta_milli < 0 then
    raise exception 'there is not enough stock at that location'
      using errcode = 'RZI01';
  end if;

  if acting is not null then
    new.recorded_by := acting;
  end if;
  new.recorded_at := now();
  return new;
end;
$$;

comment on function inventory.movement_is_guarded() is
  'Takes the stock lock, refuses a movement that would take a location below zero, and checks a reversal against its original (INV-S1).';

create trigger movements_are_guarded
  before insert on inventory.movements
  for each row execute function inventory.movement_is_guarded();

revoke execute on function inventory.movement_is_guarded() from public;
revoke execute on function inventory.stock_key(uuid, uuid) from public;

-- ---------------------------------------------------------------------------
-- The rest of the tables change only in the ways a workflow allows
-- ---------------------------------------------------------------------------

create function inventory.forbid_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'inventory records are retired or answered, never deleted'
    using errcode = '42501';
end;
$$;

create trigger items_never_deleted
  before delete on inventory.items
  for each row execute function inventory.forbid_delete();
create trigger locations_never_deleted
  before delete on inventory.locations
  for each row execute function inventory.forbid_delete();
create trigger stock_counts_never_deleted
  before delete on inventory.stock_counts
  for each row execute function inventory.forbid_delete();
create trigger stock_count_lines_never_deleted
  before delete on inventory.stock_count_lines
  for each row execute function inventory.forbid_delete();

-- What an item is does not change under its history. A cost or a reorder level
-- does; the unit of measure and the currency do not, because every quantity and
-- every price already written is in them.
create function inventory.item_keeps_its_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.sku <> old.sku
     or new.uom <> old.uom
     or new.currency <> old.currency
     or new.created_at <> old.created_at then
    raise exception 'an item keeps its SKU, unit of measure and currency'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger items_keep_identity
  before update on inventory.items
  for each row execute function inventory.item_keeps_its_identity();

create function inventory.location_keeps_its_identity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.scope_id <> old.scope_id
     or new.code <> old.code
     or new.location_type <> old.location_type
     or new.created_at <> old.created_at then
    raise exception 'a location keeps its scope, code and type'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger locations_keep_identity
  before update on inventory.locations
  for each row execute function inventory.location_keeps_its_identity();

-- A count is a draft until it is posted or abandoned, and then it is history.
create function inventory.stock_count_moves_forward_once()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.status <> 'draft' then
    raise exception 'a stock count that was posted or cancelled is history'
      using errcode = 'RZI04';
  end if;
  if new.id <> old.id
     or new.organization_id <> old.organization_id
     or new.scope_id <> old.scope_id
     or new.location_id <> old.location_id
     or new.created_by <> old.created_by
     or new.created_at <> old.created_at then
    raise exception 'a stock count keeps its location and who started it'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger stock_counts_move_forward_once
  before update on inventory.stock_counts
  for each row execute function inventory.stock_count_moves_forward_once();

create function inventory.count_line_is_of_a_draft()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  count_status text;
begin
  select sheet.status into count_status
    from inventory.stock_counts as sheet
   where sheet.organization_id = new.organization_id
     and sheet.scope_id = new.scope_id
     and sheet.id = new.count_id;

  if count_status is distinct from 'draft' then
    raise exception 'a line is written only while its count is a draft'
      using errcode = 'RZI04';
  end if;

  if tg_op = 'UPDATE'
     and (new.id <> old.id
          or new.organization_id <> old.organization_id
          or new.scope_id <> old.scope_id
          or new.count_id <> old.count_id
          or new.item_id <> old.item_id) then
    raise exception 'a count line keeps its count and its item'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger stock_count_lines_of_a_draft
  before insert or update on inventory.stock_count_lines
  for each row execute function inventory.count_line_is_of_a_draft();

-- ---------------------------------------------------------------------------
-- Reading: four conjuncts in the policy, because a read has no function
-- around it (ADR 0012)
-- ---------------------------------------------------------------------------

-- Any of the three permissions opens the screen, so a role that holds only
-- inventory.manage does not land on an empty page.
create function app.inventory_can_view(target_organization_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app.has_organization_permission(target_organization_id, 'inventory.view')
      or app.has_organization_permission(target_organization_id, 'inventory.manage')
      or app.has_organization_permission(target_organization_id, 'inventory.adjust')
$$;

comment on function app.inventory_can_view(uuid) is
  'The permission clause of every inventory read: view, manage or adjust.';

revoke execute on function app.inventory_can_view(uuid) from public;
grant execute on function app.inventory_can_view(uuid) to ranza_app;

alter table inventory.items enable row level security;
alter table inventory.items force row level security;
alter table inventory.locations enable row level security;
alter table inventory.locations force row level security;
alter table inventory.movements enable row level security;
alter table inventory.movements force row level security;
alter table inventory.stock_counts enable row level security;
alter table inventory.stock_counts force row level security;
alter table inventory.stock_count_lines enable row level security;
alter table inventory.stock_count_lines force row level security;

-- An item has no scope, so the gates are asked at any one scope of the
-- Organization the caller reaches. There is deliberately no write policy on any
-- of these tables: under FORCE row level security an absent policy denies, and
-- the commands in 019600 are the way in.
create policy items_read on inventory.items
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability_in_organization(organization_id, 'inventory', 'inventory')
    and app.inventory_can_view(organization_id)
  );

create policy locations_read on inventory.locations
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'inventory', 'inventory')
    and app.inventory_can_view(organization_id)
  );

create policy movements_read on inventory.movements
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'inventory', 'inventory')
    and app.inventory_can_view(organization_id)
  );

create policy stock_counts_read on inventory.stock_counts
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'inventory', 'inventory')
    and app.inventory_can_view(organization_id)
  );

create policy stock_count_lines_read on inventory.stock_count_lines
  for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability(scope_id, 'inventory', 'inventory')
    and app.inventory_can_view(organization_id)
  );

-- ---------------------------------------------------------------------------
-- Stock on hand, derived. Never stored, so it cannot disagree with the ledger.
-- ---------------------------------------------------------------------------

-- security_invoker: the view answers with the caller's rows, not the owner's.
--
-- Valuation is the weighted average of what came in: every positive movement
-- weighs its quantity by its unit cost, and what is on hand is valued at that
-- average. An item nothing has come in for is valued at its default cost.
-- Integer arithmetic throughout: numeric for the product, rounded to whole minor
-- units once, at the end.
create view inventory.stock_on_hand
  with (security_invoker = true) as
with balance as (
  select movement.organization_id,
         movement.scope_id,
         movement.location_id,
         movement.item_id,
         sum(movement.delta_milli)::bigint as on_hand_milli
    from inventory.movements as movement
   group by movement.organization_id, movement.scope_id,
            movement.location_id, movement.item_id
), inflow as (
  select movement.organization_id,
         movement.item_id,
         sum(movement.delta_milli::numeric * movement.unit_cost_minor) as weighted_cost,
         sum(movement.delta_milli::numeric) as quantity_milli
    from inventory.movements as movement
   where movement.delta_milli > 0
   group by movement.organization_id, movement.item_id
)
select balance.organization_id,
       balance.scope_id,
       balance.location_id,
       location.code as location_code,
       location.name as location_name,
       balance.item_id,
       item.sku,
       item.name as item_name,
       item.category,
       item.uom,
       item.currency,
       item.reorder_level_milli,
       balance.on_hand_milli,
       round(
         balance.on_hand_milli::numeric
         * case when inflow.quantity_milli > 0
                then inflow.weighted_cost / inflow.quantity_milli
                else item.default_unit_cost_minor::numeric end
         / 1000)::bigint as value_minor,
       (item.reorder_level_milli > 0
        and balance.on_hand_milli <= item.reorder_level_milli) as is_low
  from balance
  join inventory.items as item
    on item.organization_id = balance.organization_id and item.id = balance.item_id
  join inventory.locations as location
    on location.organization_id = balance.organization_id
   and location.scope_id = balance.scope_id
   and location.id = balance.location_id
  left join inflow
    on inflow.organization_id = balance.organization_id
   and inflow.item_id = balance.item_id;

comment on view inventory.stock_on_hand is
  'On hand per item and location, valued at the weighted average cost of what came in, in whole minor units.';

-- ---------------------------------------------------------------------------
-- Grants: ranza_app reads and nothing else (ADR 0012)
-- ---------------------------------------------------------------------------

revoke all on schema inventory from public, ranza_worker, ranza_auth;
revoke all on all tables in schema inventory from public, ranza_app, ranza_worker, ranza_auth;

grant usage on schema inventory to ranza_app;
grant select on inventory.items, inventory.locations, inventory.movements,
                inventory.stock_counts, inventory.stock_count_lines,
                inventory.stock_on_hand
  to ranza_app;

-- ---------------------------------------------------------------------------
-- The permissions
-- ---------------------------------------------------------------------------

-- First, because staff_roles_permissions_are_known refuses a key the catalogue
-- does not hold. Under the inventory Entitlement, which is the one the screen
-- and the policies above are gated by.
insert into public.staff_permissions (key, module_key) values
  ('inventory.view', 'inventory'),
  ('inventory.manage', 'inventory'),
  ('inventory.adjust', 'inventory');

-- Owner and Manager hold all three; Housekeeping reads, because the rooms it
-- stocks are its own work. Front desk and Finance hold none: neither counts a
-- shelf. There is no shipped maintenance role to grant the read to (INV-DEF-01).
-- Appended rather than assigned, for the reason 20260916004200 gives. A custom
-- role is given nothing: an Organization composes these into a role on purpose.
update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['inventory.view', 'inventory.manage', 'inventory.adjust']) as wanted
                   where wanted <> all (permissions)),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

update public.staff_roles
   set permissions = array_append(permissions, 'inventory.view'),
       updated_at = now()
 where organization_id is null
   and key = 'housekeeping'
   and not ('inventory.view' = any (permissions));

-- staff_roles is FORCE row level security and this migration brings no policy
-- for the statements above, so a migrating role that stopped bypassing it would
-- match nothing and say nothing. Asserted, as 20260916010600 does.
do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager')
         and permissions @> array['inventory.view', 'inventory.manage', 'inventory.adjust']) <> 2 then
    raise exception 'the inventory permissions did not reach the shipped owner and manager roles';
  end if;
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key = 'housekeeping'
         and 'inventory.view' = any (permissions)
         and not ('inventory.manage' = any (permissions))) <> 1 then
    raise exception 'inventory.view did not reach the shipped housekeeping role alone';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key in ('front_desk', 'finance')
                and permissions && array['inventory.view', 'inventory.manage', 'inventory.adjust']) then
    raise exception 'an inventory permission reached a shipped role that must not hold one';
  end if;
end;
$$;
