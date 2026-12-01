-- Loyalty and upsells: permissions, the capability catalogue and the tables
-- (blueprint 5.12 and 5.18, ADR 0085 Proposed).
--
-- Hand-written. 20260916024500 to 20260916024900 belong to the loyalty,
-- bookable-resources and public-API lane. This file is the rights, the
-- catalogue entries and the tables with the rules each holds on its own;
-- 20260916024600 is the commands that write them.
--
-- Three rules shape every table here, and they are the CRM's (ADR 0080):
--
--   1. The runtime role holds SELECT and nothing else. Every write is a
--      definer in the next migration that asks blueprint 3.5's gates itself,
--      because a policy bounds rows and an upsell that charges a Folio is a
--      decision about more than one table (ADR 0012).
--   2. A point ledger is history. It is append-only for every role including
--      the owner, so a balance is always the sum of its rows and a correction
--      is another row.
--   3. A Resident reaches their own rows through their own functions (ADR
--      0009), never through a widening of the Staff policies below.
--
-- Refusals have codes of their own, Ranza's class RZY:
--   RZY01  a value is outside its bounds
--   RZY02  a redemption would take a balance below zero
--   RZY03  that code is already in use
--   RZY04  that idempotency key was used for a different entry
--   RZY05  that order cannot move that way
--   RZY06  the Stay has no open Folio to charge
--   RZY07  the offer is not one this Stay can be sold
--   RZY08  the row is history and is never changed or removed
--   RZY09  too many orders are still waiting for that Stay

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('loyalty.view', 'loyalty'),
       ('loyalty.manage', 'loyalty'),
       ('resources.view', 'resources'),
       ('resources.manage', 'resources'),
       ('resources.book', 'resources'),
       ('api_keys.manage', 'platform_core')
on conflict (key) do nothing;

-- Owner and Manager: the two shipped roles that run the commercial side. Not
-- the front desk, housekeeping or finance, which are offered only the pages of
-- their own work (role-pages), so a front-desk reader of Loyalty is a proposed
-- amendment and not a quiet widening. Appended rather than assigned, so a role
-- an Organization edited keeps its other permissions.
update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['loyalty.view', 'loyalty.manage',
                                      'resources.view', 'resources.manage',
                                      'resources.book', 'api_keys.manage']) as wanted
                   where not (wanted = any (permissions))),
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
         and array['loyalty.view', 'loyalty.manage', 'resources.view',
                   'resources.manage', 'resources.book', 'api_keys.manage'] <@ permissions) <> 2 then
    raise exception 'the loyalty, resources and API-key permissions did not reach the shipped owner and manager roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key in ('front_desk', 'housekeeping', 'finance')
                and permissions && array['loyalty.view', 'loyalty.manage', 'resources.view',
                                         'resources.manage', 'resources.book', 'api_keys.manage']) then
    raise exception 'a loyalty, resources or API-key permission reached a shipped role that must not hold it';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- The capability catalogue (WL-S2-05)
-- ---------------------------------------------------------------------------

-- Every function that gates on a pair must have the pair here, or Configuration
-- cannot switch it and the catalogue test fails. The public API gates on the
-- existing ('platform_core', 'integrations'), so it adds nothing.
insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('loyalty', 'loyalty', true),
       ('resources', 'resources', true)
on conflict (module_key, capability_key) do nothing;

-- ---------------------------------------------------------------------------
-- Helpers the tables and the commands share
-- ---------------------------------------------------------------------------

-- Gates 1 to 4 of blueprint 3.5 and a loyalty permission, for a row that
-- belongs to an Organization (no Property: reach of all of it) or to a Property
-- (reach of that one). Invoker on purpose: it only asks questions the caller's
-- own helpers answer, and a policy that calls it is the same thing as a policy
-- that spells the four out.
create function app.loyalty_reaches(
  p_organization_id uuid,
  p_property_id uuid,
  p_permission text
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.current_user_id() is not null
     and p_organization_id in (select app.accessible_organization_ids())
     and app.has_organization_permission(p_organization_id, p_permission)
     and case
           when p_property_id is null
             then app.has_organization_wide_reach(p_organization_id)
                  and app.can_use_capability_in_organization(p_organization_id, 'loyalty', 'loyalty')
           else app.can_use_capability(p_property_id, 'loyalty', 'loyalty')
         end;
$$;

comment on function app.loyalty_reaches(uuid, uuid, text) is
  'The commercial gates and a loyalty permission for a row that belongs to an Organization (no Property: reach of all of it) or to a Property (reach of that one). Used by every loyalty read policy and every loyalty command (ADR 0085).';

revoke execute on function app.loyalty_reaches(uuid, uuid, text) from public;
grant execute on function app.loyalty_reaches(uuid, uuid, text) to ranza_app;

-- A row that is history. Fires for every role, the owner included.
create function app.loyalty_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is history: it is never changed or removed', tg_table_name
    using errcode = 'RZY08';
end;
$$;

revoke execute on function app.loyalty_forbid_rewrite() from public;

-- ---------------------------------------------------------------------------
-- The record every command of this lane leaves (loyalty, resources, API keys)
-- ---------------------------------------------------------------------------

-- Invoker, and executable by nobody but the definers that call it (which run
-- as the table owner).
create function app.audit_and_publish(
  p_organization_id uuid,
  p_action text,
  p_subject_type text,
  p_subject_id uuid,
  p_context jsonb,
  p_event_type text,
  p_event_payload jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values
    (p_organization_id, app.current_user_id(), p_action, p_subject_type,
     p_subject_id, coalesce(p_context, '{}'::jsonb));

  if p_event_type is not null then
    insert into outbox.events (organization_id, event_type, payload)
    values (p_organization_id, p_event_type, coalesce(p_event_payload, '{}'::jsonb));
  end if;
end;
$$;

revoke execute on function app.audit_and_publish(uuid, text, text, uuid, jsonb, text, jsonb)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- Tiers
-- ---------------------------------------------------------------------------

create table public.loyalty_tiers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  code text not null,
  name text not null,
  min_points integer not null,
  earn_points_per_100_minor integer not null default 1,
  perk_summary text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint loyalty_tiers_organization_fkey
    foreign key (organization_id) references public.organizations (id)
    on delete restrict on update no action,
  constraint loyalty_tiers_code_unique unique (organization_id, code),
  constraint loyalty_tiers_code_format check (code ~ '^[a-z][a-z0-9_]{1,31}$'),
  constraint loyalty_tiers_name_format
    check (name = btrim(name) and char_length(name) between 1 and 80
           and name !~ '[[:cntrl:]<>]'),
  constraint loyalty_tiers_min_points_check check (min_points >= 0),
  constraint loyalty_tiers_earn_rate_check
    check (earn_points_per_100_minor >= 0),
  constraint loyalty_tiers_perk_format
    check (perk_summary is null
           or (perk_summary = btrim(perk_summary)
               and char_length(perk_summary) between 1 and 300
               and perk_summary !~ '[[:cntrl:]<>]'))
);

-- One tier starts at one balance: two at the same threshold would make "the
-- tier a Guest is in" a coin toss.
create unique index loyalty_tiers_one_per_threshold
  on public.loyalty_tiers (organization_id, min_points);

comment on table public.loyalty_tiers is
  'The levels an Organization''s loyalty programme has: a name, the balance it starts at and how fast points are earned there. Written only by app.save_loyalty_tier() and app.delete_loyalty_tier() (ADR 0085).';

alter table public.loyalty_tiers enable row level security;
alter table public.loyalty_tiers force row level security;

create policy loyalty_tiers_read_reach
  on public.loyalty_tiers for select
  to ranza_app
  using (app.loyalty_reaches(organization_id, null, 'loyalty.view'));

revoke all on public.loyalty_tiers from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.loyalty_tiers to ranza_app;

-- ---------------------------------------------------------------------------
-- The point ledger
-- ---------------------------------------------------------------------------

create table public.loyalty_point_ledger (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  guest_id uuid not null,
  property_id uuid,
  folio_id uuid,
  entry_kind text not null,
  points_delta integer not null,
  reason text not null,
  idempotency_key text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint loyalty_point_ledger_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint loyalty_point_ledger_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint loyalty_point_ledger_folio_fkey
    foreign key (folio_id, property_id, organization_id)
    references public.folios (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint loyalty_point_ledger_created_by_fkey
    foreign key (created_by) references public.users (id)
    on delete restrict on update no action,
  constraint loyalty_point_ledger_idempotency_unique
    unique (organization_id, idempotency_key),
  constraint loyalty_point_ledger_kind_known
    check (entry_kind in ('earn', 'redeem', 'adjust', 'expire')),
  constraint loyalty_point_ledger_delta_check check (points_delta <> 0),
  -- The sign belongs to the kind: points are earned up and redeemed or expired
  -- down; an adjustment is the one that may go either way.
  constraint loyalty_point_ledger_sign_matches_kind
    check ((entry_kind = 'earn' and points_delta > 0)
           or (entry_kind in ('redeem', 'expire') and points_delta < 0)
           or entry_kind = 'adjust'),
  -- A composite foreign key with a null part is not enforced, so a Folio with
  -- no Property would name nothing.
  constraint loyalty_point_ledger_folio_has_a_property
    check (folio_id is null or property_id is not null),
  constraint loyalty_point_ledger_reason_format
    check (reason = btrim(reason) and char_length(reason) between 1 and 200
           and reason !~ '[[:cntrl:]<>]'),
  constraint loyalty_point_ledger_key_format
    check (idempotency_key ~ '^[A-Za-z0-9_:.-]{8,100}$')
);

create index loyalty_point_ledger_guest_idx
  on public.loyalty_point_ledger (organization_id, guest_id, created_at);

comment on table public.loyalty_point_ledger is
  'Every point a Guest earned, redeemed, had adjusted or lost, one signed row each. History for every role including the owner: a balance is the sum of its rows and a correction is another row. Written only by app.loyalty_record_points() (ADR 0085).';

create trigger loyalty_point_ledger_is_history
  before update or delete on public.loyalty_point_ledger
  for each row execute function app.loyalty_forbid_rewrite();

-- Row triggers do not see TRUNCATE, which removes every row without naming one.
create trigger loyalty_point_ledger_is_never_truncated
  before truncate on public.loyalty_point_ledger
  for each statement execute function app.loyalty_forbid_rewrite();

alter table public.loyalty_point_ledger enable row level security;
alter table public.loyalty_point_ledger force row level security;

-- The programme is the Organization's, so a balance is read by somebody who
-- reaches all of it: a manager assigned to one Property would read a balance
-- that leaves out what was earned at the others.
create policy loyalty_point_ledger_read_reach
  on public.loyalty_point_ledger for select
  to ranza_app
  using (app.loyalty_reaches(organization_id, null, 'loyalty.view'));

revoke all on public.loyalty_point_ledger from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.loyalty_point_ledger to ranza_app;

-- ---------------------------------------------------------------------------
-- Upsell offers
-- ---------------------------------------------------------------------------

create table public.upsell_offers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  title_tr text,
  title_en text,
  title_ar text,
  description_tr text,
  description_en text,
  description_ar text,
  price_minor bigint not null,
  currency text not null,
  category text not null,
  is_active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint upsell_offers_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint upsell_offers_created_by_fkey
    foreign key (created_by) references public.users (id)
    on delete restrict on update no action,
  constraint upsell_offers_code_unique unique (organization_id, property_id, code),
  constraint upsell_offers_scope_unique unique (id, organization_id, property_id),
  constraint upsell_offers_code_format check (code ~ '^[a-z][a-z0-9_]{1,31}$'),
  constraint upsell_offers_price_check check (price_minor > 0 and price_minor <= 1000000000000),
  constraint upsell_offers_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint upsell_offers_category_known
    check (category in ('late_checkout', 'early_checkin', 'transfer', 'amenity',
                        'dining', 'upgrade', 'other')),
  -- An offer is named in some language the reader may have.
  constraint upsell_offers_has_a_title
    check (coalesce(title_tr, title_en, title_ar) is not null),
  constraint upsell_offers_title_format
    check ((title_tr is null or (title_tr = btrim(title_tr) and char_length(title_tr) between 1 and 80 and title_tr !~ '[[:cntrl:]<>]'))
           and (title_en is null or (title_en = btrim(title_en) and char_length(title_en) between 1 and 80 and title_en !~ '[[:cntrl:]<>]'))
           and (title_ar is null or (title_ar = btrim(title_ar) and char_length(title_ar) between 1 and 80 and title_ar !~ '[[:cntrl:]<>]'))),
  constraint upsell_offers_description_format
    check ((description_tr is null or (description_tr = btrim(description_tr) and char_length(description_tr) between 1 and 400 and description_tr !~ '[[:cntrl:]<>]'))
           and (description_en is null or (description_en = btrim(description_en) and char_length(description_en) between 1 and 400 and description_en !~ '[[:cntrl:]<>]'))
           and (description_ar is null or (description_ar = btrim(description_ar) and char_length(description_ar) between 1 and 400 and description_ar !~ '[[:cntrl:]<>]')))
);

comment on table public.upsell_offers is
  'An add-on a Property sells to a Guest before arrival or during the stay, at a fixed price. Written only by app.save_upsell_offer(); retired by switching it off, never removed (ADR 0085).';

alter table public.upsell_offers enable row level security;
alter table public.upsell_offers force row level security;

create policy upsell_offers_read_reach
  on public.upsell_offers for select
  to ranza_app
  using (app.loyalty_reaches(organization_id, property_id, 'loyalty.view'));

revoke all on public.upsell_offers from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.upsell_offers to ranza_app;

-- ---------------------------------------------------------------------------
-- Upsell orders
-- ---------------------------------------------------------------------------

create table public.upsell_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  stay_id uuid not null,
  guest_id uuid,
  offer_id uuid not null,
  quantity integer not null,
  unit_price_minor bigint not null,
  total_minor bigint not null,
  currency text not null,
  status text not null default 'requested',
  folio_line_id uuid,
  note text,
  request_key text,
  requested_by uuid not null,
  requested_by_resident boolean not null default false,
  decided_by uuid,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint upsell_orders_offer_fkey
    foreign key (offer_id, organization_id, property_id)
    references public.upsell_offers (id, organization_id, property_id)
    on delete restrict on update no action,
  constraint upsell_orders_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint upsell_orders_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint upsell_orders_folio_line_fkey
    foreign key (folio_line_id) references public.folio_lines (id)
    on delete restrict on update no action,
  constraint upsell_orders_requested_by_fkey
    foreign key (requested_by) references public.users (id)
    on delete restrict on update no action,
  constraint upsell_orders_decided_by_fkey
    foreign key (decided_by) references public.users (id)
    on delete restrict on update no action,
  constraint upsell_orders_quantity_check check (quantity between 1 and 20),
  constraint upsell_orders_unit_price_check check (unit_price_minor > 0),
  -- The charge is the catalogue price times the number, exactly, and nothing a
  -- person typed.
  constraint upsell_orders_total_is_exact check (total_minor = unit_price_minor * quantity),
  constraint upsell_orders_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint upsell_orders_status_known
    check (status in ('requested', 'approved', 'fulfilled', 'declined', 'cancelled')),
  -- A charge exists exactly when the order was accepted: approved or fulfilled
  -- orders carry the Folio line, the others never do.
  constraint upsell_orders_charge_follows_acceptance
    check ((status in ('approved', 'fulfilled')) = (folio_line_id is not null)),
  constraint upsell_orders_decision_is_stamped
    check ((status = 'requested') = (decided_at is null)),
  constraint upsell_orders_note_format
    check (note is null
           or (note = btrim(note) and char_length(note) between 1 and 300
               and note !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]')),
  constraint upsell_orders_request_key_format
    check (request_key is null or request_key ~ '^[A-Za-z0-9_-]{16,64}$')
);

create unique index upsell_orders_request_key_unique
  on public.upsell_orders (organization_id, request_key)
  where request_key is not null;
create unique index upsell_orders_folio_line_unique
  on public.upsell_orders (folio_line_id)
  where folio_line_id is not null;
create index upsell_orders_property_status_idx
  on public.upsell_orders (property_id, status, created_at);
create index upsell_orders_stay_idx on public.upsell_orders (stay_id);

comment on table public.upsell_orders is
  'An add-on a Guest or a Staff Member asked to buy for a Stay. Its price is copied from the offer when it is asked for. Accepting it posts exactly total_minor to the Stay''s open Folio, once. Written only by the upsell commands (ADR 0085).';

alter table public.upsell_orders enable row level security;
alter table public.upsell_orders force row level security;

create policy upsell_orders_read_reach
  on public.upsell_orders for select
  to ranza_app
  using (app.loyalty_reaches(organization_id, property_id, 'loyalty.view'));

revoke all on public.upsell_orders from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.upsell_orders to ranza_app;
