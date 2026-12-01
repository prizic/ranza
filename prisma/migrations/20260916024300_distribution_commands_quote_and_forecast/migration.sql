-- Distribution: the commands, the quote and the forecast that read and write
-- what 20260916024200 made (blueprint 5.16, ADR 0084).
--
-- Every command is a definer that asks, before it reads anything else, the
-- questions blueprint 3.5 asks: the caller is somebody, they belong to the
-- Organization, they reach the Property, distribution is bought and on there,
-- and they hold the permission. app.distribution_reaches() is all five. Not
-- found, out of reach and not permitted are one answer (42501).
--
-- Every command writes its audit record in the same transaction, and what a
-- record carries is ids, enumerations and counts: never a plan's name, a guest,
-- a feed address or a price.

-- ---------------------------------------------------------------------------
-- The record every command leaves
-- ---------------------------------------------------------------------------

create function app.distribution_record(
  p_organization_id uuid,
  p_action text,
  p_subject_type text,
  p_subject_id uuid,
  p_property_id uuid,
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
    (organization_id, actor_id, action, subject_type, subject_id, location_id, context)
  values
    (p_organization_id, app.current_user_id(), p_action, p_subject_type, p_subject_id,
     p_property_id, coalesce(p_context, '{}'::jsonb));

  if p_event_type is not null then
    insert into outbox.events (organization_id, event_type, payload)
    values (p_organization_id, p_event_type, coalesce(p_event_payload, '{}'::jsonb));
  end if;
end;
$$;

revoke execute on function app.distribution_record(uuid, text, text, uuid, uuid, jsonb, text, jsonb)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- Rate plans
-- ---------------------------------------------------------------------------

-- A plan's code is its identity at the Property and never changes; everything
-- else is the whole record, replaced.
create function app.save_rate_plan(
  p_property_id uuid,
  p_plan_id uuid,
  p_code text,
  p_name text,
  p_meal_basis text,
  p_cancellation_policy text,
  p_adjustment_bps integer,
  p_is_active boolean
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  property record;
  plan_id uuid := p_plan_id;
begin
  select p.organization_id, p.currency into property
    from public.properties as p
   where p.id = p_property_id;

  if acting is null
     or not found
     or not app.distribution_reaches(property.organization_id, p_property_id, 'distribution.manage') then
    raise exception 'that rate plan cannot be saved'
      using errcode = '42501';
  end if;

  begin
    if plan_id is null then
      insert into public.rate_plans
        (organization_id, property_id, code, name, meal_basis, cancellation_policy,
         adjustment_bps, currency, is_active, created_by)
      values
        (property.organization_id, p_property_id, pg_catalog.btrim(coalesce(p_code, '')),
         pg_catalog.btrim(coalesce(p_name, '')), coalesce(p_meal_basis, 'room_only'),
         coalesce(p_cancellation_policy, 'flexible'), coalesce(p_adjustment_bps, 0),
         property.currency, coalesce(p_is_active, true), acting)
      returning id into plan_id;
    else
      update public.rate_plans
         set name = pg_catalog.btrim(coalesce(p_name, '')),
             meal_basis = coalesce(p_meal_basis, meal_basis),
             cancellation_policy = coalesce(p_cancellation_policy, cancellation_policy),
             adjustment_bps = coalesce(p_adjustment_bps, adjustment_bps),
             is_active = coalesce(p_is_active, is_active),
             updated_at = pg_catalog.now()
       where id = plan_id
         and property_id = p_property_id
         and organization_id = property.organization_id;
      if not found then
        raise exception 'that rate plan cannot be saved'
          using errcode = '42501';
      end if;
    end if;
  exception
    when unique_violation then
      raise exception 'that rate plan code is already in use at this Property'
        using errcode = 'RZD01';
    when check_violation then
      raise exception 'a value of that rate plan is outside its bounds'
        using errcode = 'RZD01';
  end;

  perform app.distribution_record(
    property.organization_id,
    case when p_plan_id is null then 'distribution.rate_plan_created' else 'distribution.rate_plan_updated' end,
    'rate_plan', plan_id, p_property_id,
    pg_catalog.jsonb_build_object(
      'mealBasis', coalesce(p_meal_basis, 'room_only'),
      'cancellationPolicy', coalesce(p_cancellation_policy, 'flexible'),
      'adjustmentBps', coalesce(p_adjustment_bps, 0),
      'isActive', coalesce(p_is_active, true)),
    null, null);

  return plan_id;
end;
$$;

comment on function app.save_rate_plan(uuid, uuid, text, text, text, text, integer, boolean) is
  'Creates a rate plan (no id) or replaces one (its id), for a caller holding distribution.manage at the Property. The code never changes; the currency is the Property''s (ADR 0084).';

revoke execute on function app.save_rate_plan(uuid, uuid, text, text, text, text, integer, boolean) from public;
grant execute on function app.save_rate_plan(uuid, uuid, text, text, text, text, integer, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- Rate rules
-- ---------------------------------------------------------------------------

create function app.save_rate_rule(
  p_rate_plan_id uuid,
  p_rule_id uuid,
  p_unit_type text,
  p_name text,
  p_starts_on date,
  p_ends_on date,
  p_days_of_week smallint[],
  p_rule_kind text,
  p_value_amount bigint,
  p_priority integer,
  p_is_active boolean
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  plan record;
  rule_id uuid := p_rule_id;
begin
  select pl.organization_id, pl.property_id into plan
    from public.rate_plans as pl
   where pl.id = p_rate_plan_id;

  if acting is null
     or not found
     or not app.distribution_reaches(plan.organization_id, plan.property_id, 'distribution.manage') then
    raise exception 'that rate rule cannot be saved'
      using errcode = '42501';
  end if;

  begin
    if rule_id is null then
      insert into public.rate_rules
        (organization_id, property_id, rate_plan_id, unit_type, name, starts_on, ends_on,
         days_of_week, rule_kind, value_amount, priority, is_active, created_by)
      values
        (plan.organization_id, plan.property_id, p_rate_plan_id, p_unit_type,
         pg_catalog.btrim(coalesce(p_name, '')), p_starts_on, p_ends_on, p_days_of_week,
         p_rule_kind, p_value_amount, coalesce(p_priority, 100),
         coalesce(p_is_active, true), acting)
      returning id into rule_id;
    else
      update public.rate_rules
         set unit_type = p_unit_type,
             name = pg_catalog.btrim(coalesce(p_name, '')),
             starts_on = p_starts_on,
             ends_on = p_ends_on,
             days_of_week = p_days_of_week,
             rule_kind = p_rule_kind,
             value_amount = p_value_amount,
             priority = coalesce(p_priority, priority),
             is_active = coalesce(p_is_active, is_active),
             updated_at = pg_catalog.now()
       where id = rule_id
         and rate_plan_id = p_rate_plan_id;
      if not found then
        raise exception 'that rate rule cannot be saved'
          using errcode = '42501';
      end if;
    end if;
  exception
    when check_violation or not_null_violation then
      raise exception 'a value of that rate rule is outside its bounds'
        using errcode = 'RZD01';
  end;

  perform app.distribution_record(
    plan.organization_id,
    case when p_rule_id is null then 'distribution.rate_rule_created' else 'distribution.rate_rule_updated' end,
    'rate_rule', rule_id, plan.property_id,
    pg_catalog.jsonb_build_object(
      'ratePlanId', p_rate_plan_id, 'ruleKind', p_rule_kind,
      'priority', coalesce(p_priority, 100), 'isActive', coalesce(p_is_active, true)),
    null, null);

  return rule_id;
end;
$$;

comment on function app.save_rate_rule(uuid, uuid, text, text, date, date, smallint[], text, bigint, integer, boolean) is
  'Creates a seasonal, event or weekday rule on a rate plan (no id) or replaces one (its id), for a caller holding distribution.manage at the plan''s Property (ADR 0084).';

revoke execute on function app.save_rate_rule(uuid, uuid, text, text, date, date, smallint[], text, bigint, integer, boolean) from public;
grant execute on function app.save_rate_rule(uuid, uuid, text, text, date, date, smallint[], text, bigint, integer, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- Restrictions
-- ---------------------------------------------------------------------------

create function app.save_rate_restriction(
  p_property_id uuid,
  p_restriction_id uuid,
  p_rate_plan_id uuid,
  p_unit_type text,
  p_starts_on date,
  p_ends_on date,
  p_stop_sell boolean,
  p_min_stay_nights integer,
  p_max_stay_nights integer,
  p_closed_to_arrival boolean,
  p_closed_to_departure boolean
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  property_organization uuid;
  restriction_id uuid := p_restriction_id;
begin
  select p.organization_id into property_organization
    from public.properties as p
   where p.id = p_property_id;

  if acting is null
     or property_organization is null
     or not app.distribution_reaches(property_organization, p_property_id, 'distribution.manage') then
    raise exception 'that restriction cannot be saved'
      using errcode = '42501';
  end if;

  begin
    if restriction_id is null then
      insert into public.rate_restrictions
        (organization_id, property_id, rate_plan_id, unit_type, starts_on, ends_on,
         stop_sell, min_stay_nights, max_stay_nights, closed_to_arrival,
         closed_to_departure, created_by)
      values
        (property_organization, p_property_id, p_rate_plan_id, p_unit_type, p_starts_on,
         p_ends_on, coalesce(p_stop_sell, false), p_min_stay_nights, p_max_stay_nights,
         coalesce(p_closed_to_arrival, false), coalesce(p_closed_to_departure, false), acting)
      returning id into restriction_id;
    else
      update public.rate_restrictions
         set rate_plan_id = p_rate_plan_id,
             unit_type = p_unit_type,
             starts_on = p_starts_on,
             ends_on = p_ends_on,
             stop_sell = coalesce(p_stop_sell, false),
             min_stay_nights = p_min_stay_nights,
             max_stay_nights = p_max_stay_nights,
             closed_to_arrival = coalesce(p_closed_to_arrival, false),
             closed_to_departure = coalesce(p_closed_to_departure, false),
             updated_at = pg_catalog.now()
       where id = restriction_id
         and property_id = p_property_id
         and organization_id = property_organization;
      if not found then
        raise exception 'that restriction cannot be saved'
          using errcode = '42501';
      end if;
    end if;
  exception
    when check_violation or not_null_violation or foreign_key_violation then
      raise exception 'a value of that restriction is outside its bounds'
        using errcode = 'RZD01';
  end;

  perform app.distribution_record(
    property_organization,
    case when p_restriction_id is null then 'distribution.restriction_created' else 'distribution.restriction_updated' end,
    'rate_restriction', restriction_id, p_property_id,
    pg_catalog.jsonb_build_object(
      'stopSell', coalesce(p_stop_sell, false),
      'minStayNights', p_min_stay_nights,
      'maxStayNights', p_max_stay_nights,
      'closedToArrival', coalesce(p_closed_to_arrival, false),
      'closedToDeparture', coalesce(p_closed_to_departure, false)),
    null, null);

  return restriction_id;
end;
$$;

comment on function app.save_rate_restriction(uuid, uuid, uuid, text, date, date, boolean, integer, integer, boolean, boolean) is
  'Opens a restriction window (no id) or replaces one (its id), for a caller holding distribution.manage at the Property (ADR 0084).';

revoke execute on function app.save_rate_restriction(uuid, uuid, uuid, text, date, date, boolean, integer, integer, boolean, boolean) from public;
grant execute on function app.save_rate_restriction(uuid, uuid, uuid, text, date, date, boolean, integer, integer, boolean, boolean) to ranza_app;

create function app.remove_rate_restriction(p_restriction_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target record;
begin
  select r.organization_id, r.property_id into target
    from public.rate_restrictions as r
   where r.id = p_restriction_id;

  if acting is null
     or not found
     or not app.distribution_reaches(target.organization_id, target.property_id, 'distribution.manage') then
    raise exception 'that restriction cannot be removed'
      using errcode = '42501';
  end if;

  delete from public.rate_restrictions where id = p_restriction_id;

  perform app.distribution_record(
    target.organization_id, 'distribution.restriction_removed', 'rate_restriction',
    p_restriction_id, target.property_id, '{}'::jsonb, null, null);
end;
$$;

comment on function app.remove_rate_restriction(uuid) is
  'Closes a restriction window, for a caller holding distribution.manage at its Property. The audit record is what remains of it (ADR 0084).';

revoke execute on function app.remove_rate_restriction(uuid) from public;
grant execute on function app.remove_rate_restriction(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- The quote: the price list, the plan, the winning rule, then the restrictions
-- ---------------------------------------------------------------------------

-- Order of operations, and the one rounding rule, are part of the contract and
-- are written down in ADR 0084 and mirrored exactly by calculateStayQuote in
-- @ranza/distribution (a test runs the same cases through both):
--
--   1. the night's list price for the kind of Unit, in minor units;
--   2. the plan's adjustment: (list * (10000 + bps) + 5000) / 10000, integer
--      division, which rounds a half up; bps is at least -10000, so the
--      product is never negative and there is no negative half to round;
--   3. the one rule that covers the night, if any, chosen by highest priority,
--      then the one that names a kind of Unit over the one that names none,
--      then the lowest id: override replaces the figure, delta adds to it,
--      percent applies basis points to it by the same rounding as 2.
--
-- A kind of Unit with no price is "no price" and never zero: the night has no
-- amount and the quote says no_base_rate. A rule can take a price below zero;
-- the night keeps its figure and the quote says negative_rate.
--
-- Invoker: it reads only what the caller's policies let the caller read.
create function app.quote_stay_rate(
  p_property_id uuid,
  p_rate_plan_id uuid,
  p_unit_type text,
  p_check_in date,
  p_check_out date
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  property record;
  plan record;
  base_minor bigint;
  plan_bps integer := 0;
  stay_nights integer;
  night date;
  plan_price bigint;
  rule record;
  night_price bigint;
  nights jsonb := '[]'::jsonb;
  violations jsonb := '[]'::jsonb;
  total bigint := 0;
  priced boolean := true;
  negative boolean := false;
  required_min integer;
  allowed_max integer;
begin
  select p.organization_id, p.currency into property
    from public.properties as p
   where p.id = p_property_id;

  if not found
     or not app.distribution_reaches(property.organization_id, p_property_id, 'distribution.view') then
    raise exception 'that quote cannot be made'
      using errcode = '42501';
  end if;

  if p_unit_type is null or p_unit_type not in ('room', 'bed', 'apartment', 'suite')
     or p_check_in is null or p_check_out is null
     or p_check_out <= p_check_in or p_check_out - p_check_in > 366 then
    raise exception 'that stay is outside its bounds'
      using errcode = 'RZD01';
  end if;
  stay_nights := p_check_out - p_check_in;

  if p_rate_plan_id is not null then
    select pl.is_active, pl.adjustment_bps into plan
      from public.rate_plans as pl
     where pl.id = p_rate_plan_id
       and pl.property_id = p_property_id;
    if not found then
      raise exception 'that rate plan is not one of this Property'
        using errcode = 'RZD02';
    end if;
    plan_bps := plan.adjustment_bps;
    if not plan.is_active then
      violations := violations || pg_catalog.jsonb_build_object('code', 'plan_inactive');
    end if;
  end if;

  select rate.amount_minor into base_minor
    from public.property_rates as rate
   where rate.property_id = p_property_id
     and rate.unit_type = p_unit_type
     and rate.room_capacity is null
     and rate.amount_minor is not null;

  if base_minor is null then
    violations := violations || pg_catalog.jsonb_build_object('code', 'no_base_rate');
  end if;

  for night in
    select series.day::date
      from pg_catalog.generate_series(p_check_in, p_check_out - 1, interval '1 day') as series(day)
  loop
    if base_minor is null then
      nights := nights || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'date', night, 'baseMinor', null, 'planMinor', null,
        'ruleId', null, 'ruleName', null, 'amountMinor', null));
      priced := false;
      continue;
    end if;

    plan_price := (base_minor * (10000 + plan_bps) + 5000) / 10000;

    select r.id, r.name, r.rule_kind, r.value_amount into rule
      from public.rate_rules as r
     where r.rate_plan_id = p_rate_plan_id
       and r.property_id = p_property_id
       and r.is_active
       and night between r.starts_on and r.ends_on
       and (r.days_of_week is null
            or extract(isodow from night)::smallint = any (r.days_of_week))
       and (r.unit_type is null or r.unit_type = p_unit_type)
     order by r.priority desc, (r.unit_type is not null) desc, r.id
     limit 1;

    if found then
      night_price := case rule.rule_kind
        when 'override_minor' then rule.value_amount
        when 'delta_minor' then plan_price + rule.value_amount
        else (plan_price * (10000 + rule.value_amount) + 5000) / 10000
      end;
    else
      night_price := plan_price;
    end if;

    if night_price < 0 then negative := true; end if;
    total := total + night_price;
    nights := nights || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'date', night, 'baseMinor', base_minor, 'planMinor', plan_price,
      'ruleId', rule.id,
      'ruleName', rule.name, 'amountMinor', night_price));
  end loop;

  -- Stop-sell is judged on every night of the stay.
  for night in
    select series.day::date
      from pg_catalog.generate_series(p_check_in, p_check_out - 1, interval '1 day') as series(day)
     where exists (
       select 1 from public.rate_restrictions as r
        where r.property_id = p_property_id
          and r.stop_sell
          and series.day::date between r.starts_on and r.ends_on
          and (r.rate_plan_id is null or r.rate_plan_id = p_rate_plan_id)
          and (r.unit_type is null or r.unit_type = p_unit_type))
     order by series.day
  loop
    violations := violations || pg_catalog.jsonb_build_object('code', 'stop_sell', 'date', night);
  end loop;

  -- Stay length and closed to arrival are judged on the day of arrival,
  -- closed to departure on the day of departure.
  select max(r.min_stay_nights), min(r.max_stay_nights) into required_min, allowed_max
    from public.rate_restrictions as r
   where r.property_id = p_property_id
     and p_check_in between r.starts_on and r.ends_on
     and (r.rate_plan_id is null or r.rate_plan_id = p_rate_plan_id)
     and (r.unit_type is null or r.unit_type = p_unit_type);

  if required_min is not null and stay_nights < required_min then
    violations := violations || pg_catalog.jsonb_build_object('code', 'min_stay', 'required', required_min);
  end if;
  if allowed_max is not null and stay_nights > allowed_max then
    violations := violations || pg_catalog.jsonb_build_object('code', 'max_stay', 'allowed', allowed_max);
  end if;

  if exists (
    select 1 from public.rate_restrictions as r
     where r.property_id = p_property_id
       and r.closed_to_arrival
       and p_check_in between r.starts_on and r.ends_on
       and (r.rate_plan_id is null or r.rate_plan_id = p_rate_plan_id)
       and (r.unit_type is null or r.unit_type = p_unit_type)) then
    violations := violations || pg_catalog.jsonb_build_object('code', 'closed_to_arrival', 'date', p_check_in);
  end if;

  if exists (
    select 1 from public.rate_restrictions as r
     where r.property_id = p_property_id
       and r.closed_to_departure
       and p_check_out between r.starts_on and r.ends_on
       and (r.rate_plan_id is null or r.rate_plan_id = p_rate_plan_id)
       and (r.unit_type is null or r.unit_type = p_unit_type)) then
    violations := violations || pg_catalog.jsonb_build_object('code', 'closed_to_departure', 'date', p_check_out);
  end if;

  if negative then
    violations := violations || pg_catalog.jsonb_build_object('code', 'negative_rate');
  end if;

  return pg_catalog.jsonb_build_object(
    'currency', property.currency,
    'nights', nights,
    'totalMinor', case when priced then total else null end,
    'violations', violations,
    'bookable', pg_catalog.jsonb_array_length(violations) = 0);
end;
$$;

comment on function app.quote_stay_rate(uuid, uuid, text, date, date) is
  'The price of a stay in integer minor units, night by night (list, then plan, then the winning rule), and every restriction it breaks. Mirrored by calculateStayQuote in @ranza/distribution (ADR 0084).';

revoke execute on function app.quote_stay_rate(uuid, uuid, text, date, date) from public;
grant execute on function app.quote_stay_rate(uuid, uuid, text, date, date) to ranza_app;

-- ---------------------------------------------------------------------------
-- The forecast: what is on the books for the next 30, 60 and 90 nights
-- ---------------------------------------------------------------------------

-- On the books is what is booked, not what will be: confirmed and checked-in
-- Reservations on the Property's lettable units (a room let by the bed is its
-- beds), against every night those units could sell. A unit out of service is
-- not inventory. A night without a price counts as occupancy and not as
-- revenue, and is reported, so an average is never a blend of known and
-- unknown. Averages round half up.
create function app.property_revenue_forecast(p_property_id uuid, p_from date)
returns table (
  out_horizon_days integer,
  out_available_nights bigint,
  out_booked_nights bigint,
  out_priced_nights bigint,
  out_revenue_minor bigint,
  out_occupancy_bps integer,
  out_adr_minor bigint,
  out_revpar_minor bigint,
  out_currency text
)
language plpgsql
stable
set search_path = ''
as $$
declare
  property record;
  units bigint;
begin
  select p.organization_id, p.currency into property
    from public.properties as p
   where p.id = p_property_id;

  if not found
     or p_from is null
     or not app.distribution_reaches(property.organization_id, p_property_id, 'distribution.view') then
    raise exception 'that forecast cannot be made'
      using errcode = '42501';
  end if;

  select pg_catalog.count(*) into units
    from public.accommodation_units as unit
   where unit.property_id = p_property_id
     and unit.status <> 'out_of_service'
     and not exists (
       select 1 from public.accommodation_units as child where child.parent_id = unit.id);

  return query
    with horizons as (
      select h.days from (values (30), (60), (90)) as h(days)
    ),
    held as (
      select night.day::date as day,
             reservation.nightly_rate_minor as rate,
             (reservation.rate_currency is null
              or reservation.rate_currency = property.currency) as rate_is_ours
        from public.reservations as reservation
        join public.accommodation_units as unit
          on unit.id = reservation.accommodation_unit_id
         and unit.status <> 'out_of_service'
         and not exists (
           select 1 from public.accommodation_units as child where child.parent_id = unit.id)
        cross join lateral pg_catalog.generate_series(
          greatest(reservation.starts_on, p_from),
          least(coalesce(reservation.ends_on, p_from + 90), p_from + 90) - 1,
          interval '1 day') as night(day)
       where reservation.property_id = p_property_id
         and reservation.status in ('confirmed', 'checked_in')
         and reservation.starts_on < p_from + 90
         and coalesce(reservation.ends_on, p_from + 90) > p_from
    ),
    figures as (
      select horizons.days,
             (units * horizons.days)::bigint as available,
             (select pg_catalog.count(*) from held
               where held.day < p_from + horizons.days)::bigint as booked,
             (select pg_catalog.count(*) from held
               where held.day < p_from + horizons.days
                 and held.rate is not null and held.rate_is_ours)::bigint as priced,
             coalesce((select pg_catalog.sum(held.rate) from held
               where held.day < p_from + horizons.days
                 and held.rate is not null and held.rate_is_ours), 0)::bigint as revenue
        from horizons
    )
    select figures.days,
           figures.available,
           figures.booked,
           figures.priced,
           figures.revenue,
           case when figures.available > 0
                then ((figures.booked * 20000 + figures.available) / (figures.available * 2))::integer
                else 0 end,
           case when figures.priced > 0
                then (figures.revenue * 2 + figures.priced) / (figures.priced * 2)
                else null end,
           case when figures.available > 0
                then (figures.revenue * 2 + figures.available) / (figures.available * 2)
                else null end,
           property.currency::text
      from figures
     order by figures.days;
end;
$$;

comment on function app.property_revenue_forecast(uuid, date) is
  'On-the-books occupancy, ADR, RevPAR and revenue for the next 30, 60 and 90 nights from a date, in integer minor units (ADR 0084). Booked, not predicted.';

revoke execute on function app.property_revenue_forecast(uuid, date) from public;
grant execute on function app.property_revenue_forecast(uuid, date) to ranza_app;

-- ---------------------------------------------------------------------------
-- Channel connections
-- ---------------------------------------------------------------------------

create function app.save_channel_connection(
  p_property_id uuid,
  p_connection_id uuid,
  p_channel_code text,
  p_external_property_id text,
  p_feed_url text,
  p_default_rate_plan_id uuid,
  p_sync_mode text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  property_organization uuid;
  connection_id uuid := p_connection_id;
begin
  select p.organization_id into property_organization
    from public.properties as p
   where p.id = p_property_id;

  if acting is null
     or property_organization is null
     or not app.distribution_reaches(property_organization, p_property_id, 'distribution.channels') then
    raise exception 'that channel cannot be saved'
      using errcode = '42501';
  end if;

  begin
    if connection_id is null then
      insert into public.channel_connections
        (organization_id, property_id, channel_code, external_property_id, feed_url,
         default_rate_plan_id, sync_mode, updated_by)
      values
        (property_organization, p_property_id, p_channel_code,
         pg_catalog.btrim(coalesce(p_external_property_id, '')),
         nullif(pg_catalog.btrim(coalesce(p_feed_url, '')), ''),
         p_default_rate_plan_id, coalesce(p_sync_mode, 'pull_only'), acting)
      returning id into connection_id;
    else
      update public.channel_connections
         set external_property_id = pg_catalog.btrim(coalesce(p_external_property_id, '')),
             feed_url = nullif(pg_catalog.btrim(coalesce(p_feed_url, '')), ''),
             default_rate_plan_id = p_default_rate_plan_id,
             sync_mode = coalesce(p_sync_mode, sync_mode),
             updated_by = acting,
             updated_at = pg_catalog.now()
       where id = connection_id
         and property_id = p_property_id
         and organization_id = property_organization;
      if not found then
        raise exception 'that channel cannot be saved'
          using errcode = '42501';
      end if;
    end if;
  exception
    when unique_violation then
      raise exception 'that Property already has that channel'
        using errcode = 'RZD01';
    when check_violation or foreign_key_violation then
      raise exception 'a value of that channel is outside its bounds'
        using errcode = 'RZD01';
  end;

  perform app.distribution_record(
    property_organization,
    case when p_connection_id is null then 'distribution.channel_connected' else 'distribution.channel_updated' end,
    'channel_connection', connection_id, p_property_id,
    pg_catalog.jsonb_build_object(
      'channelCode', p_channel_code, 'syncMode', coalesce(p_sync_mode, 'pull_only')),
    null, null);

  return connection_id;
end;
$$;

comment on function app.save_channel_connection(uuid, uuid, text, text, text, uuid, text) is
  'Connects a channel to a Property (no id) or changes the connection (its id), for a caller holding distribution.channels. Pausing is how a connection is retired; its status and last sync are not set here (ADR 0084).';

revoke execute on function app.save_channel_connection(uuid, uuid, text, text, text, uuid, text) from public;
grant execute on function app.save_channel_connection(uuid, uuid, text, text, text, uuid, text) to ranza_app;

-- A pass was made, or failed. Written whether it succeeded or not.
create function app.record_channel_sync(
  p_connection_id uuid,
  p_direction text,
  p_outcome text,
  p_records_count integer,
  p_imported_count integer,
  p_conflict_count integer,
  p_error_code text,
  p_error_message text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target record;
  log_id uuid;
begin
  select c.organization_id, c.property_id into target
    from public.channel_connections as c
   where c.id = p_connection_id;

  if acting is null
     or not found
     or not app.distribution_reaches(target.organization_id, target.property_id, 'distribution.channels') then
    raise exception 'that sync cannot be recorded'
      using errcode = '42501';
  end if;

  begin
    insert into public.channel_sync_logs
      (organization_id, property_id, connection_id, direction, outcome, records_count,
       imported_count, conflict_count, error_code, error_message, created_by)
    values
      (target.organization_id, target.property_id, p_connection_id, p_direction, p_outcome,
       coalesce(p_records_count, 0), coalesce(p_imported_count, 0), coalesce(p_conflict_count, 0),
       pg_catalog.left(nullif(pg_catalog.btrim(coalesce(p_error_code, '')), ''), 80),
       pg_catalog.left(nullif(pg_catalog.btrim(coalesce(p_error_message, '')), ''), 300),
       acting)
    returning id into log_id;
  exception
    when check_violation then
      raise exception 'a value of that sync is outside its bounds'
        using errcode = 'RZD01';
  end;

  update public.channel_connections
     set status = case p_outcome when 'succeeded' then 'connected' else 'degraded' end,
         last_synced_at = case when p_outcome = 'failed' then last_synced_at else pg_catalog.now() end,
         last_error = case when p_outcome = 'succeeded' then null
                           else pg_catalog.left(nullif(pg_catalog.btrim(coalesce(p_error_message, p_error_code, '')), ''), 300) end,
         updated_at = pg_catalog.now()
   where id = p_connection_id;

  perform app.distribution_record(
    target.organization_id, 'distribution.channel_synced', 'channel_connection',
    p_connection_id, target.property_id,
    pg_catalog.jsonb_build_object(
      'direction', p_direction, 'outcome', p_outcome,
      'records', coalesce(p_records_count, 0), 'imported', coalesce(p_imported_count, 0),
      'conflicts', coalesce(p_conflict_count, 0), 'errorCode', p_error_code),
    case when p_outcome = 'succeeded' then null else 'distribution.channel_sync_failed' end,
    pg_catalog.jsonb_build_object('connectionId', p_connection_id, 'outcome', p_outcome));

  return log_id;
end;
$$;

comment on function app.record_channel_sync(uuid, text, text, integer, integer, integer, text, text) is
  'Records one sync pass of a channel, failed ones included, and moves the connection''s status with it, for a caller holding distribution.channels (ADR 0084).';

revoke execute on function app.record_channel_sync(uuid, text, text, integer, integer, integer, text, text) from public;
grant execute on function app.record_channel_sync(uuid, text, text, integer, integer, integer, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- An inbound booking
-- ---------------------------------------------------------------------------

-- A channel booking becomes a Reservation, or a row that says why not. Taking
-- a booking is front-desk work, so it asks for that capability and permission
-- as well as the channel's, and every rule the Reservation table enforces by
-- trigger and constraint (a double booking, somebody in the room, a room that
-- does not admit the Guest) still fires, because the insert below is an
-- ordinary insert.
--
-- The booking is judged by the same quote the screen shows: a stop-sell, a
-- minimum stay, a closed arrival or an unpriced kind of Unit is a conflict
-- with that reason. So is a Unit that cannot be found. The conflict row stays,
-- so a booking is never dropped silently, and a replay of the same booking
-- finds its row: an import is returned as it was, a conflict is considered
-- again, because the restriction that refused it may have been lifted since.
-- The Guest, who is written in the same attempt as the Reservation, is rolled
-- back with it when no Unit can be found.
create function app.import_channel_booking(
  p_connection_id uuid,
  p_external_booking_id text,
  p_unit_type text,
  p_starts_on date,
  p_ends_on date,
  p_guest_name text,
  p_guest_email text,
  p_guest_phone text,
  p_adults integer,
  p_children integer
)
returns table (
  out_import_id uuid,
  out_status text,
  out_reservation_id uuid,
  out_conflict_reason text,
  out_created boolean
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  connection record;
  existing record;
  quote jsonb;
  reason text;
  guest_email text := pg_catalog.lower(nullif(pg_catalog.btrim(coalesce(p_guest_email, '')), ''));
  guest_id uuid;
  candidate record;
  new_reservation_id uuid;
  import_id uuid;
  today date;
begin
  select c.* into connection
    from public.channel_connections as c
   where c.id = p_connection_id;

  if acting is null
     or not found
     or not app.distribution_reaches(connection.organization_id, connection.property_id, 'distribution.channels')
     or not app.can_use_capability(connection.property_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(connection.organization_id, 'front_desk.book') then
    raise exception 'that booking cannot be imported'
      using errcode = '42501';
  end if;

  if connection.sync_mode = 'paused' then
    raise exception 'that channel is paused'
      using errcode = 'RZD03';
  end if;

  if p_external_booking_id is null
     or pg_catalog.char_length(pg_catalog.btrim(p_external_booking_id)) not between 1 and 120
     or p_unit_type is null or p_unit_type not in ('room', 'bed', 'apartment', 'suite')
     or p_starts_on is null or p_ends_on is null or p_ends_on <= p_starts_on
     or p_ends_on - p_starts_on > 366
     or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_guest_name, ''))) not between 1 and 200
     or coalesce(p_adults, 1) not between 1 and 50
     or coalesce(p_children, 0) not between 0 and 50 then
    raise exception 'that booking is outside its bounds'
      using errcode = 'RZD01';
  end if;

  -- One booking at a time, so a replay racing its original waits for it.
  perform pg_catalog.pg_advisory_xact_lock(
    3, pg_catalog.hashtext(connection.organization_id::text || connection.channel_code || p_external_booking_id));

  select i.* into existing
    from public.channel_booking_imports as i
   where i.organization_id = connection.organization_id
     and i.channel_code = connection.channel_code
     and i.external_booking_id = pg_catalog.btrim(p_external_booking_id);

  if found and existing.status = 'imported' then
    return query select existing.id, existing.status, existing.reservation_id,
                        existing.conflict_reason, false;
    return;
  end if;

  today := app.property_today(connection.property_id);
  quote := app.quote_stay_rate(
    connection.property_id, connection.default_rate_plan_id, p_unit_type, p_starts_on, p_ends_on);

  if p_starts_on < today then
    reason := 'dates_in_the_past';
  elsif not (quote ->> 'bookable')::boolean then
    reason := quote -> 'violations' -> 0 ->> 'code';
  end if;

  if reason is null then
    begin
      if guest_email is not null then
        insert into public.guests (organization_id, full_name, email, phone)
        values (connection.organization_id, pg_catalog.btrim(p_guest_name), guest_email,
                nullif(pg_catalog.btrim(coalesce(p_guest_phone, '')), ''))
        on conflict (organization_id, email) where email is not null do nothing
        returning id into guest_id;
        if guest_id is null then
          select g.id into guest_id from public.guests as g
           where g.organization_id = connection.organization_id and g.email = guest_email;
        end if;
      else
        insert into public.guests (organization_id, full_name, phone)
        values (connection.organization_id, pg_catalog.btrim(p_guest_name),
                nullif(pg_catalog.btrim(coalesce(p_guest_phone, '')), ''))
        returning id into guest_id;
      end if;

      for candidate in
        select unit.id
          from public.accommodation_units as unit
         where unit.property_id = connection.property_id
           and unit.organization_id = connection.organization_id
           and unit.unit_type = p_unit_type
           and unit.status in ('available', 'occupied')
           and not exists (
             select 1 from public.accommodation_units as child where child.parent_id = unit.id)
         order by unit.name, unit.id
         limit 200
      loop
        begin
          insert into public.reservations
            (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
             status, starts_on, ends_on, adults, children, notes, booking_source)
          values
            (connection.organization_id, connection.property_id, candidate.id, guest_id,
             'guest', 'confirmed', p_starts_on, p_ends_on, coalesce(p_adults, 1),
             coalesce(p_children, 0),
             pg_catalog.left('Imported from ' || connection.channel_code || ' booking '
                             || pg_catalog.btrim(p_external_booking_id), 2000),
             'ota')
          returning id into new_reservation_id;
          exit;
        exception
          -- The Unit is promised, occupied, not sellable or does not admit
          -- the Guest: try the next. Nothing else is caught.
          when exclusion_violation or sqlstate '55000' or sqlstate '55006' or sqlstate 'RZ005' then
            new_reservation_id := null;
        end;
      end loop;

      if new_reservation_id is null then
        raise exception 'no unit' using errcode = 'RZD09';
      end if;
    exception
      when sqlstate 'RZD09' then
        -- Rolls the Guest back with it.
        reason := 'no_unit_available';
        new_reservation_id := null;
    end;
  end if;

  if existing.id is null then
    insert into public.channel_booking_imports
      (organization_id, property_id, connection_id, channel_code, external_booking_id,
       status, conflict_reason, unit_type, starts_on, ends_on, quoted_total_minor,
       currency, reservation_id, created_by)
    values
      (connection.organization_id, connection.property_id, p_connection_id,
       connection.channel_code, pg_catalog.btrim(p_external_booking_id),
       case when reason is null then 'imported' else 'conflict' end, reason,
       p_unit_type, p_starts_on, p_ends_on, (quote ->> 'totalMinor')::bigint,
       quote ->> 'currency', new_reservation_id, acting)
    returning id into import_id;
  else
    update public.channel_booking_imports
       set status = case when reason is null then 'imported' else 'conflict' end,
           conflict_reason = reason,
           unit_type = p_unit_type,
           starts_on = p_starts_on,
           ends_on = p_ends_on,
           quoted_total_minor = (quote ->> 'totalMinor')::bigint,
           currency = quote ->> 'currency',
           reservation_id = new_reservation_id,
           updated_at = pg_catalog.now()
     where id = existing.id
    returning id into import_id;
  end if;

  perform app.distribution_record(
    connection.organization_id,
    case when reason is null then 'distribution.booking_imported' else 'distribution.booking_conflicted' end,
    'channel_booking_import', import_id, connection.property_id,
    pg_catalog.jsonb_build_object(
      'channelCode', connection.channel_code, 'reason', reason,
      'nights', p_ends_on - p_starts_on),
    case when reason is null then 'distribution.booking_imported' else 'distribution.booking_conflicted' end,
    pg_catalog.jsonb_build_object(
      'importId', import_id, 'reservationId', new_reservation_id, 'reason', reason));

  return query
    select import_id,
           case when reason is null then 'imported' else 'conflict' end,
           new_reservation_id, reason, existing.id is null;
end;
$$;

comment on function app.import_channel_booking(uuid, text, text, date, date, text, text, text, integer, integer) is
  'Turns a channel''s booking into a Reservation, once per channel booking id, or records the reason it could not be. Needs distribution.channels and the front desk''s booking right; every Reservation rule still fires (ADR 0084).';

revoke execute on function app.import_channel_booking(uuid, text, text, date, date, text, text, text, integer, integer) from public;
grant execute on function app.import_channel_booking(uuid, text, text, date, date, text, text, text, integer, integer) to ranza_app;
