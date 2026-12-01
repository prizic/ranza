-- Distribution and revenue management: rate plans, seasonal rules,
-- restrictions and channel connections (blueprint 5.16, ADR 0084).
--
-- Hand-written. 20260916024200 is the tables, the rights and the rules the
-- tables hold on their own; 20260916024300 is the commands, the quote and the
-- forecast.
--
-- A night at a Property costs what its price list says for the kind of Unit
-- it is spent in (ADR 0038). This module does not replace that list. It sits
-- beside it: a rate plan is a named way of selling the same room (bed and
-- breakfast, non-refundable) as a percentage of the list, a rule moves the
-- price on certain dates and weekdays, and a restriction says when a room may
-- not be sold at all. A quote is the list, then the plan, then the winning
-- rule, in integer minor units and basis points, with no floating point.
--
-- Rules the tables share with the payments tables:
--
--   1. The runtime role holds SELECT and nothing else. Every write is a
--      definer in the next migration that asks the five gates of blueprint 3.5
--      itself (ADR 0012).
--   2. A plan, a rule and a connection are retired, never removed: a booking
--      that was quoted on them keeps naming them. A restriction is a window
--      somebody opens and closes; closing it is a deletion by a definer that
--      leaves an audit record.
--   3. What was imported and what was synced is history: append-only. A
--      booking that could not be imported is a row that says why, not a
--      silence.
--   4. Reach follows the Property, and a read needs distribution.view.
--
-- Refusals have codes of their own:
--   RZD01  a value is outside its bounds
--   RZD02  that plan, rule or connection is not one this Property has
--   RZD03  the channel is paused
--   RZD08  the row is history and is never changed or removed

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('distribution.view', 'distribution'),
       ('distribution.manage', 'distribution'),
       ('distribution.channels', 'distribution')
on conflict (key) do nothing;

update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['distribution.view', 'distribution.manage', 'distribution.channels']) as wanted
                   where not (wanted = any (permissions))),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager')
         and array['distribution.view', 'distribution.manage', 'distribution.channels'] <@ permissions) <> 2 then
    raise exception 'the distribution permissions did not reach the shipped owner and manager roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key in ('front_desk', 'housekeeping', 'finance')
                and permissions && array['distribution.view', 'distribution.manage', 'distribution.channels']) then
    raise exception 'a distribution permission reached a shipped role that must not hold it';
  end if;
end
$$;

insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('distribution', 'distribution', true)
on conflict (module_key, capability_key) do nothing;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function app.distribution_reaches(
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
     and app.can_use_capability(p_property_id, 'distribution', 'distribution');
$$;

comment on function app.distribution_reaches(uuid, uuid, text) is
  'The commercial gates and a distribution permission for a row at one Property. Used by every distribution read policy and command (ADR 0084).';

revoke execute on function app.distribution_reaches(uuid, uuid, text) from public;
grant execute on function app.distribution_reaches(uuid, uuid, text) to ranza_app;

create function app.distribution_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is history: it is never changed or removed', tg_table_name
    using errcode = 'RZD08';
end;
$$;

revoke execute on function app.distribution_forbid_rewrite() from public;

create function app.distribution_forbid_removal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is kept for ever: it is retired, never removed', tg_table_name
    using errcode = 'RZD08';
end;
$$;

revoke execute on function app.distribution_forbid_removal() from public;

-- ---------------------------------------------------------------------------
-- Rate plans
-- ---------------------------------------------------------------------------

create table public.rate_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  name text not null,
  meal_basis text not null default 'room_only',
  cancellation_policy text not null default 'flexible',
  -- Basis points of the Property's list price: -1000 is ten per cent off,
  -- +1500 fifteen per cent on. An integer, so a plan never rounds on the way.
  adjustment_bps integer not null default 0,
  -- The Property's currency, stamped when the plan is written.
  currency char(3) not null,
  is_active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rate_plans_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint rate_plans_code_check
    check (code = btrim(code) and code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$'),
  constraint rate_plans_name_check
    check (name = btrim(name) and char_length(name) between 1 and 80),
  constraint rate_plans_meal_basis_check
    check (meal_basis in ('room_only', 'bed_and_breakfast', 'half_board', 'full_board', 'all_inclusive')),
  constraint rate_plans_cancellation_policy_check
    check (cancellation_policy in ('flexible', 'moderate', 'non_refundable')),
  constraint rate_plans_adjustment_check
    check (adjustment_bps between -10000 and 100000),
  constraint rate_plans_currency_check
    check (currency ~ '^[A-Z]{3}$')
);

comment on table public.rate_plans is
  'A named way of selling a Property''s rooms, as a percentage of its price list (blueprint 5.16). Written only through app.save_rate_plan; retired, never removed (ADR 0084).';

create unique index rate_plans_property_code_key
  on public.rate_plans (organization_id, property_id, code);
create unique index rate_plans_id_property_organization_key
  on public.rate_plans (id, property_id, organization_id);
create index rate_plans_property_active_idx
  on public.rate_plans (property_id, is_active);

create trigger rate_plans_are_kept
  before delete on public.rate_plans
  for each row execute function app.distribution_forbid_removal();
create trigger rate_plans_are_kept_whole
  before truncate on public.rate_plans
  for each statement execute function app.distribution_forbid_removal();

-- ---------------------------------------------------------------------------
-- Rate rules: a season, an event, a weekday
-- ---------------------------------------------------------------------------

create table public.rate_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  rate_plan_id uuid not null,
  -- Null is every kind of Unit.
  unit_type text,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  -- ISO weekdays, 1 Monday to 7 Sunday. Null is every day.
  days_of_week smallint[],
  rule_kind text not null,
  -- override_minor: the night's price, in minor units. delta_minor: added to
  -- the plan's price, negative to take off. percent_bps: basis points on it.
  value_amount bigint not null,
  -- Higher wins when two rules cover one night.
  priority integer not null default 100,
  is_active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rate_rules_plan_fkey
    foreign key (rate_plan_id, property_id, organization_id)
    references public.rate_plans (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint rate_rules_unit_type_check
    check (unit_type is null or unit_type in ('room', 'bed', 'apartment', 'suite')),
  constraint rate_rules_name_check
    check (name = btrim(name) and char_length(name) between 1 and 80),
  constraint rate_rules_period_check
    check (starts_on <= ends_on and ends_on - starts_on <= 3660),
  constraint rate_rules_days_check
    check (days_of_week is null
           or (cardinality(days_of_week) between 1 and 7
               and days_of_week <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[])),
  constraint rate_rules_kind_check
    check (rule_kind in ('override_minor', 'delta_minor', 'percent_bps')),
  constraint rate_rules_value_check
    check ((rule_kind = 'override_minor' and value_amount between 0 and 100000000000)
        or (rule_kind = 'delta_minor' and value_amount between -100000000000 and 100000000000)
        or (rule_kind = 'percent_bps' and value_amount between -10000 and 100000)),
  constraint rate_rules_priority_check
    check (priority between 0 and 10000)
);

comment on table public.rate_rules is
  'A season, an event or a weekday that moves a rate plan''s price: the highest-priority rule that covers a night decides it (blueprint 5.16). Retired, never removed (ADR 0084).';

create index rate_rules_plan_idx
  on public.rate_rules (rate_plan_id, is_active, starts_on);
create index rate_rules_property_idx
  on public.rate_rules (property_id, starts_on, ends_on);

create trigger rate_rules_are_kept
  before delete on public.rate_rules
  for each row execute function app.distribution_forbid_removal();
create trigger rate_rules_are_kept_whole
  before truncate on public.rate_rules
  for each statement execute function app.distribution_forbid_removal();

-- ---------------------------------------------------------------------------
-- Restrictions: when a room may not be sold
-- ---------------------------------------------------------------------------

create table public.rate_restrictions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  -- Null is every plan.
  rate_plan_id uuid,
  -- Null is every kind of Unit.
  unit_type text,
  starts_on date not null,
  ends_on date not null,
  stop_sell boolean not null default false,
  -- Judged on the night of arrival, as the channels do.
  min_stay_nights integer,
  max_stay_nights integer,
  closed_to_arrival boolean not null default false,
  closed_to_departure boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint rate_restrictions_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  -- Null rate_plan_id skips this key, which is what "every plan" means.
  constraint rate_restrictions_plan_fkey
    foreign key (rate_plan_id, property_id, organization_id)
    references public.rate_plans (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint rate_restrictions_unit_type_check
    check (unit_type is null or unit_type in ('room', 'bed', 'apartment', 'suite')),
  constraint rate_restrictions_period_check
    check (starts_on <= ends_on and ends_on - starts_on <= 3660),
  constraint rate_restrictions_min_stay_check
    check (min_stay_nights is null or min_stay_nights between 1 and 366),
  constraint rate_restrictions_max_stay_check
    check (max_stay_nights is null or max_stay_nights between 1 and 366),
  constraint rate_restrictions_stay_order_check
    check (min_stay_nights is null or max_stay_nights is null
           or min_stay_nights <= max_stay_nights),
  -- A restriction that restricts nothing is a row nobody can explain.
  constraint rate_restrictions_restricts_something
    check (stop_sell or closed_to_arrival or closed_to_departure
           or min_stay_nights is not null or max_stay_nights is not null)
);

comment on table public.rate_restrictions is
  'A window in which a Property''s rooms may not be sold, or only under conditions: stop-sell, minimum and maximum stay, closed to arrival, closed to departure (blueprint 5.16). Written and closed through definers that leave an audit record (ADR 0084).';

create index rate_restrictions_property_idx
  on public.rate_restrictions (property_id, starts_on, ends_on);

-- ---------------------------------------------------------------------------
-- Channel connections
-- ---------------------------------------------------------------------------

create table public.channel_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  channel_code text not null,
  -- The channel's own id for this Property.
  external_property_id text not null,
  -- The calendar address an iCal channel is read from. Never a credential: it
  -- is a link the channel hands out, and it is https.
  feed_url text,
  default_rate_plan_id uuid,
  sync_mode text not null default 'pull_only',
  status text not null default 'disconnected',
  last_synced_at timestamptz,
  last_error text,
  updated_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint channel_connections_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint channel_connections_plan_fkey
    foreign key (default_rate_plan_id, property_id, organization_id)
    references public.rate_plans (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint channel_connections_channel_check
    check (channel_code in ('booking_com', 'expedia', 'airbnb', 'hotels_com', 'ical_feed')),
  constraint channel_connections_external_id_check
    check (external_property_id = btrim(external_property_id)
           and char_length(external_property_id) between 1 and 120),
  constraint channel_connections_feed_url_check
    check (feed_url is null
           or (feed_url ~ '^https://[^[:space:]]+$' and char_length(feed_url) <= 2000)),
  constraint channel_connections_ical_has_a_feed
    check (channel_code <> 'ical_feed' or feed_url is not null),
  constraint channel_connections_sync_mode_check
    check (sync_mode in ('pull_only', 'two_way', 'paused')),
  constraint channel_connections_status_check
    check (status in ('connected', 'degraded', 'disconnected')),
  constraint channel_connections_error_check
    check (last_error is null or char_length(last_error) between 1 and 300)
);

comment on table public.channel_connections is
  'An online travel agency or calendar feed a Property sells through (blueprint 5.16). Written through app.save_channel_connection; its status and last sync only by app.record_channel_sync; retired by pausing, never removed (ADR 0084).';

create unique index channel_connections_property_channel_key
  on public.channel_connections (organization_id, property_id, channel_code);
create unique index channel_connections_id_property_organization_key
  on public.channel_connections (id, property_id, organization_id);

create trigger channel_connections_are_kept
  before delete on public.channel_connections
  for each row execute function app.distribution_forbid_removal();
create trigger channel_connections_are_kept_whole
  before truncate on public.channel_connections
  for each statement execute function app.distribution_forbid_removal();

-- ---------------------------------------------------------------------------
-- What a sync did: an append-only ledger of passes, failures included
-- ---------------------------------------------------------------------------

create table public.channel_sync_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  connection_id uuid not null,
  direction text not null,
  outcome text not null,
  records_count integer not null default 0,
  imported_count integer not null default 0,
  conflict_count integer not null default 0,
  error_code text,
  error_message text,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  constraint channel_sync_logs_connection_fkey
    foreign key (connection_id, property_id, organization_id)
    references public.channel_connections (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint channel_sync_logs_direction_check
    check (direction in ('pull', 'push')),
  constraint channel_sync_logs_outcome_check
    check (outcome in ('succeeded', 'partial', 'failed')),
  constraint channel_sync_logs_counts_check
    check (records_count >= 0 and imported_count >= 0 and conflict_count >= 0
           and imported_count + conflict_count <= records_count),
  constraint channel_sync_logs_error_code_check
    check (error_code is null or char_length(error_code) between 1 and 80),
  constraint channel_sync_logs_error_message_check
    check (error_message is null or char_length(error_message) between 1 and 300),
  -- A failure says what failed. A partial pass did not fail: some of its
  -- bookings could not be taken, and each of those says why on its own row.
  constraint channel_sync_logs_failure_has_a_code
    check (outcome <> 'failed' or error_code is not null)
);

comment on table public.channel_sync_logs is
  'One row per sync pass, failed ones included, so a channel that stopped working is a row and not a silence. Append-only (ADR 0084).';

create index channel_sync_logs_connection_idx
  on public.channel_sync_logs (connection_id, created_at desc);

create trigger channel_sync_logs_are_history
  before update or delete on public.channel_sync_logs
  for each row execute function app.distribution_forbid_rewrite();
create trigger channel_sync_logs_are_history_whole
  before truncate on public.channel_sync_logs
  for each statement execute function app.distribution_forbid_rewrite();

-- ---------------------------------------------------------------------------
-- Inbound bookings: each channel booking is one row, and a refusal is a row
-- ---------------------------------------------------------------------------

create table public.channel_booking_imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  connection_id uuid not null,
  channel_code text not null,
  external_booking_id text not null,
  status text not null,
  conflict_reason text,
  unit_type text not null,
  starts_on date not null,
  ends_on date not null,
  -- What the plan the channel sells under makes of it, so a person can see the
  -- price the channel was told. The Reservation itself is priced by the list
  -- (ADR 0038), which this does not change.
  quoted_total_minor bigint,
  currency char(3),
  reservation_id uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint channel_booking_imports_connection_fkey
    foreign key (connection_id, property_id, organization_id)
    references public.channel_connections (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint channel_booking_imports_reservation_fkey
    foreign key (reservation_id, property_id, organization_id)
    references public.reservations (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint channel_booking_imports_channel_check
    check (channel_code in ('booking_com', 'expedia', 'airbnb', 'hotels_com', 'ical_feed')),
  constraint channel_booking_imports_external_id_check
    check (external_booking_id = btrim(external_booking_id)
           and char_length(external_booking_id) between 1 and 120),
  constraint channel_booking_imports_status_check
    check (status in ('imported', 'conflict')),
  constraint channel_booking_imports_reason_check
    check (conflict_reason is null or conflict_reason in
           ('stop_sell', 'min_stay', 'max_stay', 'closed_to_arrival', 'closed_to_departure',
            'no_base_rate', 'plan_inactive', 'negative_rate', 'no_unit_available',
            'dates_in_the_past')),
  constraint channel_booking_imports_unit_type_check
    check (unit_type in ('room', 'bed', 'apartment', 'suite')),
  constraint channel_booking_imports_period_check
    check (starts_on < ends_on),
  constraint channel_booking_imports_total_check
    check (quoted_total_minor is null or quoted_total_minor >= 0),
  constraint channel_booking_imports_currency_check
    check (currency is null or currency ~ '^[A-Z]{3}$'),
  -- A booking is a Reservation or it is a stated reason, never both and never
  -- neither.
  constraint channel_booking_imports_is_one_or_the_other
    check ((status = 'imported' and reservation_id is not null and conflict_reason is null)
        or (status = 'conflict' and reservation_id is null and conflict_reason is not null))
);

comment on table public.channel_booking_imports is
  'Each booking a channel sent, once per channel and its own booking id: the Reservation it became, or the reason it did not. A replay finds the row; a conflict may later become an import, and nothing else changes (ADR 0084).';

create unique index channel_booking_imports_channel_booking_key
  on public.channel_booking_imports (organization_id, channel_code, external_booking_id);
create unique index channel_booking_imports_reservation_key
  on public.channel_booking_imports (reservation_id)
  where reservation_id is not null;
create index channel_booking_imports_connection_idx
  on public.channel_booking_imports (connection_id, created_at desc);
create index channel_booking_imports_open_conflicts_idx
  on public.channel_booking_imports (property_id, created_at desc)
  where status = 'conflict';

-- A conflict may be retried into an import. Nothing else about an import
-- changes, and none is removed.
create function app.channel_booking_import_is_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a channel_booking_imports row is history: it is never removed'
      using errcode = 'RZD08';
  end if;

  if old.status = 'imported'
     or new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.property_id is distinct from old.property_id
     or new.connection_id is distinct from old.connection_id
     or new.channel_code is distinct from old.channel_code
     or new.external_booking_id is distinct from old.external_booking_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'a channel_booking_imports row is history: only a conflict is ever reconsidered'
      using errcode = 'RZD08';
  end if;

  return new;
end;
$$;

revoke execute on function app.channel_booking_import_is_history() from public;

create trigger channel_booking_imports_are_history
  before update or delete on public.channel_booking_imports
  for each row execute function app.channel_booking_import_is_history();
create trigger channel_booking_imports_are_history_whole
  before truncate on public.channel_booking_imports
  for each statement execute function app.distribution_forbid_rewrite();

-- ---------------------------------------------------------------------------
-- Row-level security: gate 5, and the rights
-- ---------------------------------------------------------------------------

alter table public.rate_plans enable row level security;
alter table public.rate_plans force row level security;
alter table public.rate_rules enable row level security;
alter table public.rate_rules force row level security;
alter table public.rate_restrictions enable row level security;
alter table public.rate_restrictions force row level security;
alter table public.channel_connections enable row level security;
alter table public.channel_connections force row level security;
alter table public.channel_sync_logs enable row level security;
alter table public.channel_sync_logs force row level security;
alter table public.channel_booking_imports enable row level security;
alter table public.channel_booking_imports force row level security;

create policy rate_plans_read
  on public.rate_plans for select
  using (app.distribution_reaches(organization_id, property_id, 'distribution.view'));
create policy rate_rules_read
  on public.rate_rules for select
  using (app.distribution_reaches(organization_id, property_id, 'distribution.view'));
create policy rate_restrictions_read
  on public.rate_restrictions for select
  using (app.distribution_reaches(organization_id, property_id, 'distribution.view'));
create policy channel_connections_read
  on public.channel_connections for select
  using (app.distribution_reaches(organization_id, property_id, 'distribution.view'));
create policy channel_sync_logs_read
  on public.channel_sync_logs for select
  using (app.distribution_reaches(organization_id, property_id, 'distribution.view'));
create policy channel_booking_imports_read
  on public.channel_booking_imports for select
  using (app.distribution_reaches(organization_id, property_id, 'distribution.view'));

revoke all on public.rate_plans from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.rate_rules from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.rate_restrictions from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.channel_connections from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.channel_sync_logs from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.channel_booking_imports from public, ranza_app, ranza_worker, ranza_auth;

grant select on public.rate_plans to ranza_app;
grant select on public.rate_rules to ranza_app;
grant select on public.rate_restrictions to ranza_app;
grant select on public.channel_connections to ranza_app;
grant select on public.channel_sync_logs to ranza_app;
grant select on public.channel_booking_imports to ranza_app;
