-- Loyalty and upsells: the commands that write what 20260916024500 made
-- (blueprint 5.12 and 5.18, ADR 0085 Proposed).
--
-- Every Staff command is a definer that asks, before it reads anything else,
-- the questions blueprint 3.5 asks: the caller is somebody, they belong to the
-- Organization, they reach what the row belongs to (the whole Organization for
-- a tier or a point entry; one Property for an offer or an order), the
-- Loyalty module is bought and on there, and they hold the permission.
-- app.loyalty_reaches() is all five. Not found, out of reach and not permitted
-- are one answer (42501), so a refusal says nothing about what exists.
--
-- Every command writes its audit record in the same transaction, and a record
-- it could not write is a change that did not happen. What a record carries:
-- ids, enum values, counts and whole numbers. Never a note, a reason or a
-- title somebody wrote, because the audit table is append-only and could never
-- forget them.
--
-- A Resident's three functions are the Portal's own path (ADR 0009): each
-- proves the Stay is the acting user's inside its own body and asks the
-- Resident form of the capability gate.

-- The tier a balance falls in: the one with the highest threshold the balance
-- has reached. Invoker, so a caller outside the programme's reach is shown
-- nothing; the definers below run it as the owner. Null columns when the
-- Organization has defined no tier the balance reaches.
create function app.loyalty_tier_for(p_organization_id uuid, p_balance integer)
returns table (tier_id uuid, tier_code text, tier_name text, earn_points_per_100_minor integer)
language sql
stable
set search_path = ''
as $$
  select tier.id, tier.code, tier.name, tier.earn_points_per_100_minor
    from public.loyalty_tiers as tier
   where tier.organization_id = p_organization_id
     and tier.min_points <= p_balance
   order by tier.min_points desc
   limit 1
$$;

revoke execute on function app.loyalty_tier_for(uuid, integer) from public;
grant execute on function app.loyalty_tier_for(uuid, integer) to ranza_app;

-- ---------------------------------------------------------------------------
-- Tiers
-- ---------------------------------------------------------------------------

create function app.save_loyalty_tier(
  p_organization_id uuid,
  p_code text,
  p_name text,
  p_min_points integer,
  p_earn_points_per_100_minor integer,
  p_perk_summary text,
  p_sort_order integer
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  saved_id uuid;
begin
  if acting is null
     or not app.loyalty_reaches(p_organization_id, null, 'loyalty.manage') then
    raise exception 'that tier cannot be saved'
      using errcode = '42501';
  end if;

  begin
    insert into public.loyalty_tiers
      (organization_id, code, name, min_points, earn_points_per_100_minor,
       perk_summary, sort_order)
    values
      (p_organization_id, pg_catalog.lower(pg_catalog.btrim(coalesce(p_code, ''))),
       pg_catalog.btrim(coalesce(p_name, '')), p_min_points,
       coalesce(p_earn_points_per_100_minor, 1),
       nullif(pg_catalog.btrim(coalesce(p_perk_summary, '')), ''),
       coalesce(p_sort_order, 0))
    on conflict (organization_id, code) do update
      set name = excluded.name,
          min_points = excluded.min_points,
          earn_points_per_100_minor = excluded.earn_points_per_100_minor,
          perk_summary = excluded.perk_summary,
          sort_order = excluded.sort_order,
          updated_at = pg_catalog.now()
    returning id into saved_id;
  exception
    when unique_violation then
      raise exception 'another tier already starts at that balance'
        using errcode = 'RZY03';
    when check_violation or not_null_violation then
      raise exception 'a value of that tier is outside its bounds'
        using errcode = 'RZY01';
  end;

  perform app.audit_and_publish(
    p_organization_id, 'loyalty.tier_saved', 'loyalty_tier', saved_id,
    pg_catalog.jsonb_build_object('minPoints', p_min_points), null, null);

  return saved_id;
end;
$$;

comment on function app.save_loyalty_tier(uuid, text, text, integer, integer, text, integer) is
  'Creates or replaces a loyalty tier by its code for a caller holding loyalty.manage with reach of the whole Organization. The audit record names the threshold and no word the caller wrote (ADR 0085).';

revoke execute on function app.save_loyalty_tier(uuid, text, text, integer, integer, text, integer) from public;
grant execute on function app.save_loyalty_tier(uuid, text, text, integer, integer, text, integer) to ranza_app;

-- A tier is configuration, not history: no ledger row names one, because a
-- balance's tier is worked out from the balance. Removing one moves the Guests
-- in it to the tier below.
create function app.delete_loyalty_tier(p_tier_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.loyalty_tiers%rowtype;
begin
  select tier.* into target
    from public.loyalty_tiers as tier
   where tier.id = p_tier_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.loyalty_reaches(target.organization_id, null, 'loyalty.manage') then
    raise exception 'that tier cannot be removed'
      using errcode = '42501';
  end if;

  delete from public.loyalty_tiers as tier where tier.id = target.id;

  perform app.audit_and_publish(
    target.organization_id, 'loyalty.tier_removed', 'loyalty_tier', target.id,
    pg_catalog.jsonb_build_object('minPoints', target.min_points), null, null);
end;
$$;

comment on function app.delete_loyalty_tier(uuid) is
  'Removes a loyalty tier for a caller holding loyalty.manage with reach of the whole Organization. Balances are untouched: a Guest''s tier is worked out from the balance (ADR 0085).';

revoke execute on function app.delete_loyalty_tier(uuid) from public;
grant execute on function app.delete_loyalty_tier(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Points
-- ---------------------------------------------------------------------------

-- The one way a point is earned, redeemed, adjusted or expired. The Guest's
-- advisory lock is what makes "a balance never goes below zero" true under
-- concurrency: two redemptions for the same Guest are asked one after the
-- other, the second sees what the first took, and is refused when nothing is
-- left. Without it each would read the same balance and both would succeed.
--
-- The idempotency key makes a retry the same entry: a repeat of the same key
-- with the same facts answers with the entry it made (replayed), and with
-- other facts is refused (RZY04) rather than silently becoming a second entry.
create function app.loyalty_record_points(
  p_guest_id uuid,
  p_property_id uuid,
  p_folio_id uuid,
  p_entry_kind text,
  p_points_delta integer,
  p_reason text,
  p_idempotency_key text
)
returns table (
  entry_id uuid,
  replayed boolean,
  balance integer,
  tier_id uuid,
  tier_code text,
  tier_name text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  acting uuid := app.current_user_id();
  subject record;
  prior record;
  made_id uuid;
  new_balance integer;
  reached record;
begin
  select guest.organization_id, guest.anonymized_at, guest.merged_into_guest_id
    into subject
    from public.guests as guest
   where guest.id = p_guest_id;

  if not found
     or acting is null
     or not app.loyalty_reaches(subject.organization_id, null, 'loyalty.manage') then
    raise exception 'points cannot be recorded for that Guest'
      using errcode = '42501';
  end if;

  if subject.anonymized_at is not null or subject.merged_into_guest_id is not null then
    raise exception 'that Guest no longer holds a balance'
      using errcode = 'RZY01';
  end if;

  if p_points_delta is null
     or p_points_delta = 0
     or not ((p_entry_kind = 'earn' and p_points_delta > 0)
          or (p_entry_kind = 'redeem' and p_points_delta < 0)
          or p_entry_kind = 'adjust') then
    raise exception 'the points of that entry do not match its kind'
      using errcode = 'RZY01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(6, pg_catalog.hashtext(p_guest_id::text));

  select entry.id, entry.guest_id, entry.entry_kind, entry.points_delta
    into prior
    from public.loyalty_point_ledger as entry
   where entry.organization_id = subject.organization_id
     and entry.idempotency_key = p_idempotency_key;

  if found then
    if prior.guest_id <> p_guest_id
       or prior.entry_kind is distinct from p_entry_kind
       or prior.points_delta is distinct from p_points_delta then
      raise exception 'that key was used for a different entry'
        using errcode = 'RZY04';
    end if;
    made_id := prior.id;
  else
    select coalesce(pg_catalog.sum(entry.points_delta), 0)::integer
      into new_balance
      from public.loyalty_point_ledger as entry
     where entry.organization_id = subject.organization_id
       and entry.guest_id = p_guest_id;

    if p_points_delta is not null and new_balance + p_points_delta < 0 then
      raise exception 'that would take the balance below zero'
        using errcode = 'RZY02';
    end if;

    begin
      insert into public.loyalty_point_ledger
        (organization_id, guest_id, property_id, folio_id, entry_kind,
         points_delta, reason, idempotency_key, created_by)
      values
        (subject.organization_id, p_guest_id, p_property_id, p_folio_id,
         p_entry_kind, p_points_delta, pg_catalog.btrim(coalesce(p_reason, '')),
         p_idempotency_key, acting)
      returning id into made_id;
    exception
      when unique_violation then
        raise exception 'that key was used for a different entry'
          using errcode = 'RZY04';
      when check_violation or not_null_violation or foreign_key_violation then
        raise exception 'a value of that entry is outside its bounds'
          using errcode = 'RZY01';
    end;

    perform app.audit_and_publish(
      subject.organization_id, 'loyalty.points_recorded', 'loyalty_point_entry', made_id,
      pg_catalog.jsonb_build_object('entryKind', p_entry_kind, 'pointsDelta', p_points_delta),
      'loyalty.points_recorded',
      pg_catalog.jsonb_build_object(
        'entryId', made_id, 'guestId', p_guest_id, 'entryKind', p_entry_kind,
        'pointsDelta', p_points_delta));
  end if;

  select coalesce(pg_catalog.sum(entry.points_delta), 0)::integer
    into new_balance
    from public.loyalty_point_ledger as entry
   where entry.organization_id = subject.organization_id
     and entry.guest_id = p_guest_id;

  select found_tier.* into reached
    from app.loyalty_tier_for(subject.organization_id, new_balance) as found_tier;

  return query
  select made_id, prior.id is not null, new_balance,
         reached.tier_id, reached.tier_code, reached.tier_name;
end;
$$;

comment on function app.loyalty_record_points(uuid, uuid, uuid, text, integer, text, text) is
  'Appends one signed entry to a Guest''s point ledger and says the balance and tier that result. Serialised per Guest, so a balance never goes below zero; idempotent by key (ADR 0085).';

revoke execute on function app.loyalty_record_points(uuid, uuid, uuid, text, integer, text, text) from public;
grant execute on function app.loyalty_record_points(uuid, uuid, uuid, text, integer, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------

create function app.save_upsell_offer(
  p_property_id uuid,
  p_code text,
  p_title_tr text,
  p_title_en text,
  p_title_ar text,
  p_description_tr text,
  p_description_en text,
  p_description_ar text,
  p_price_minor bigint,
  p_currency text,
  p_category text,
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
  target record;
  saved_id uuid;
begin
  select property.organization_id, property.currency::text as currency
    into target
    from public.properties as property
   where property.id = p_property_id;

  if not found
     or acting is null
     or not app.loyalty_reaches(target.organization_id, p_property_id, 'loyalty.manage') then
    raise exception 'that offer cannot be saved'
      using errcode = '42501';
  end if;

  -- A Folio is in the currency of its Property, so an offer in another one
  -- could never be charged to it.
  if pg_catalog.upper(pg_catalog.btrim(coalesce(p_currency, ''))) <> pg_catalog.btrim(target.currency) then
    raise exception 'an offer is priced in the currency of its Property'
      using errcode = 'RZY01';
  end if;

  begin
    insert into public.upsell_offers
      (organization_id, property_id, code, title_tr, title_en, title_ar,
       description_tr, description_en, description_ar, price_minor, currency,
       category, is_active, created_by)
    values
      (target.organization_id, p_property_id,
       pg_catalog.lower(pg_catalog.btrim(coalesce(p_code, ''))),
       nullif(pg_catalog.btrim(coalesce(p_title_tr, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_title_en, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_title_ar, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_description_tr, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_description_en, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_description_ar, '')), ''),
       p_price_minor, pg_catalog.upper(pg_catalog.btrim(p_currency)),
       p_category, coalesce(p_is_active, true), acting)
    on conflict (organization_id, property_id, code) do update
      set title_tr = excluded.title_tr,
          title_en = excluded.title_en,
          title_ar = excluded.title_ar,
          description_tr = excluded.description_tr,
          description_en = excluded.description_en,
          description_ar = excluded.description_ar,
          price_minor = excluded.price_minor,
          currency = excluded.currency,
          category = excluded.category,
          is_active = excluded.is_active,
          updated_at = pg_catalog.now()
    returning id into saved_id;
  exception
    when check_violation or not_null_violation then
      raise exception 'a value of that offer is outside its bounds'
        using errcode = 'RZY01';
  end;

  perform app.audit_and_publish(
    target.organization_id, 'loyalty.offer_saved', 'upsell_offer', saved_id,
    pg_catalog.jsonb_build_object(
      'propertyId', p_property_id, 'category', p_category,
      'priceMinor', p_price_minor, 'isActive', coalesce(p_is_active, true)),
    null, null);

  return saved_id;
end;
$$;

comment on function app.save_upsell_offer(uuid, text, text, text, text, text, text, text, bigint, text, text, boolean) is
  'Creates or replaces a Property''s add-on by its code for a caller holding loyalty.manage at that Property. An offer is retired by switching it off. Orders already asked for keep the price they were asked at (ADR 0085).';

revoke execute on function app.save_upsell_offer(uuid, text, text, text, text, text, text, text, bigint, text, text, boolean) from public;
grant execute on function app.save_upsell_offer(uuid, text, text, text, text, text, text, text, bigint, text, text, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- Orders: asked for by Staff
-- ---------------------------------------------------------------------------

create function app.create_upsell_order(
  p_stay_id uuid,
  p_offer_id uuid,
  p_quantity integer,
  p_note text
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
  chosen record;
  open_count integer;
  made_id uuid;
begin
  select stay.organization_id, stay.property_id, stay.status,
         reservation.guest_id
    into target
    from public.stays as stay
    left join public.reservations as reservation
      on reservation.id = stay.reservation_id
   where stay.id = p_stay_id;

  if not found
     or acting is null
     or not app.loyalty_reaches(target.organization_id, target.property_id, 'loyalty.manage') then
    raise exception 'that order cannot be taken'
      using errcode = '42501';
  end if;

  select offer.id, offer.price_minor, offer.currency, offer.is_active
    into chosen
    from public.upsell_offers as offer
   where offer.id = p_offer_id
     and offer.property_id = target.property_id
     and offer.organization_id = target.organization_id;

  if not found
     or not chosen.is_active
     or target.status not in ('reserved', 'in_house') then
    raise exception 'that offer cannot be sold to that Stay'
      using errcode = 'RZY07';
  end if;

  select pg_catalog.count(*)::integer into open_count
    from public.upsell_orders as pending
   where pending.stay_id = p_stay_id and pending.status = 'requested';
  if open_count >= 20 then
    raise exception 'too many orders are still waiting for that Stay'
      using errcode = 'RZY09';
  end if;

  begin
    insert into public.upsell_orders
      (organization_id, property_id, stay_id, guest_id, offer_id, quantity,
       unit_price_minor, total_minor, currency, note, requested_by)
    values
      (target.organization_id, target.property_id, p_stay_id, target.guest_id,
       p_offer_id, p_quantity, chosen.price_minor,
       chosen.price_minor * coalesce(p_quantity, 0), chosen.currency,
       nullif(pg_catalog.btrim(coalesce(p_note, '')), ''), acting)
    returning id into made_id;
  exception
    when check_violation or not_null_violation then
      raise exception 'a value of that order is outside its bounds'
        using errcode = 'RZY01';
  end;

  perform app.audit_and_publish(
    target.organization_id, 'upsell.order_requested', 'upsell_order', made_id,
    pg_catalog.jsonb_build_object('quantity', p_quantity, 'viaPortal', false),
    'upsell.order_requested',
    pg_catalog.jsonb_build_object(
      'orderId', made_id, 'stayId', p_stay_id, 'offerId', p_offer_id,
      'propertyId', target.property_id, 'quantity', p_quantity));

  return made_id;
end;
$$;

comment on function app.create_upsell_order(uuid, uuid, integer, text) is
  'Takes an add-on order for a current Stay on a Guest''s behalf, at the offer''s price today, for a caller holding loyalty.manage at its Property. It charges nothing: accepting the order does (ADR 0085).';

revoke execute on function app.create_upsell_order(uuid, uuid, integer, text) from public;
grant execute on function app.create_upsell_order(uuid, uuid, integer, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Orders: decided by Staff
-- ---------------------------------------------------------------------------

-- requested to approved, fulfilled, declined or cancelled; approved to
-- fulfilled. Accepting an order (approved, or fulfilled straight from
-- requested) posts exactly total_minor to the Stay's open primary Folio, once:
-- the line's idempotency key is the order, so a retried decision finds the
-- line it already made. The amount is the order's own, fixed when it was asked
-- for, and is nothing the person deciding typed.
--
-- A decision that repeats the order's current status answers with the order as
-- it is and changes nothing.
create function app.decide_upsell_order(p_order_id uuid, p_decision text)
returns table (order_id uuid, order_status text, folio_line_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  acting uuid := app.current_user_id();
  target public.upsell_orders%rowtype;
  folio record;
  offer record;
  line_id uuid;
  wording text;
  locked_stay uuid;
begin
  -- The Stay's lock first, the one a check-out takes before it reads the
  -- balance it is about to close, so a charge cannot slip into a Folio that is
  -- being settled. The order is read once without a lock to learn the Stay.
  select placed.stay_id into locked_stay
    from public.upsell_orders as placed
   where placed.id = p_order_id;
  if found then
    perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(locked_stay::text));
  end if;

  select placed.* into target
    from public.upsell_orders as placed
   where placed.id = p_order_id
     for update;

  if not found
     or acting is null
     or not app.loyalty_reaches(target.organization_id, target.property_id, 'loyalty.manage') then
    raise exception 'that order cannot be decided'
      using errcode = '42501';
  end if;

  if p_decision is null
     or p_decision not in ('approved', 'fulfilled', 'declined', 'cancelled') then
    raise exception 'that is not a decision'
      using errcode = 'RZY01';
  end if;

  if target.status = p_decision then
    return query select target.id, target.status, target.folio_line_id;
    return;
  end if;

  if not ((target.status = 'requested')
          or (target.status = 'approved' and p_decision = 'fulfilled')) then
    raise exception 'that order cannot move from % to %', target.status, p_decision
      using errcode = 'RZY05';
  end if;

  line_id := target.folio_line_id;

  if p_decision in ('approved', 'fulfilled') and line_id is null then
    select open_folio.id, open_folio.currency::text as currency,
           stay.status as stay_status
      into folio
      from public.stays as stay
      join public.folios as open_folio
        on open_folio.stay_id = stay.id
       and open_folio.property_id = stay.property_id
       and open_folio.organization_id = stay.organization_id
       and open_folio.is_primary
       and open_folio.status = 'open'
     where stay.id = target.stay_id
       for share of open_folio;

    if not found or folio.stay_status <> 'in_house' then
      raise exception 'that Stay has no open Folio to charge'
        using errcode = 'RZY06';
    end if;

    if pg_catalog.btrim(folio.currency) <> target.currency then
      raise exception 'that order is not in the currency of the Folio'
        using errcode = 'RZY07';
    end if;

    select placed_offer.title_en, placed_offer.title_tr, placed_offer.title_ar,
           placed_offer.category
      into offer
      from public.upsell_offers as placed_offer
     where placed_offer.id = target.offer_id;

    wording := pg_catalog.left(
      'Add-on: ' || coalesce(offer.title_en, offer.title_tr, offer.title_ar), 200);

    insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description,
       amount_minor, charge_category, idempotency_key)
    values
      (target.organization_id, target.property_id, folio.id, 'charge', wording,
       target.total_minor,
       case offer.category when 'dining' then 'dining' else 'other' end,
       'upsell:' || target.id::text)
    on conflict (folio_id, idempotency_key) where idempotency_key is not null
      do nothing
    returning id into line_id;

    if line_id is null then
      select kept.id into line_id
        from public.folio_lines as kept
       where kept.folio_id = folio.id
         and kept.idempotency_key = 'upsell:' || target.id::text;
    end if;
  end if;

  update public.upsell_orders as placed
     set status = p_decision,
         folio_line_id = line_id,
         decided_by = acting,
         decided_at = pg_catalog.now()
   where placed.id = target.id;

  perform app.audit_and_publish(
    target.organization_id, 'upsell.order_decided', 'upsell_order', target.id,
    pg_catalog.jsonb_build_object(
      'from', target.status, 'to', p_decision, 'totalMinor', target.total_minor),
    'upsell.order_decided',
    pg_catalog.jsonb_build_object(
      'orderId', target.id, 'stayId', target.stay_id, 'offerId', target.offer_id,
      'propertyId', target.property_id, 'status', p_decision,
      'totalMinor', target.total_minor, 'currency', target.currency));

  return query select target.id, p_decision, line_id;
end;
$$;

comment on function app.decide_upsell_order(uuid, text) is
  'Moves an add-on order along requested, approved, fulfilled, declined or cancelled for a caller holding loyalty.manage at its Property. Accepting it posts its total to the Stay''s open Folio, once (ADR 0085).';

revoke execute on function app.decide_upsell_order(uuid, text) from public;
grant execute on function app.decide_upsell_order(uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- The Resident's own path (ADR 0009)
-- ---------------------------------------------------------------------------

-- What the Property sells, as the Resident's own Stay may be sold it: active
-- offers of that Property in the currency of the Stay's Property. Nothing about
-- who made them.
create function app.resident_upsell_offers(p_stay_id uuid)
returns table (
  offer_id uuid,
  code text,
  title_tr text,
  title_en text,
  title_ar text,
  description_tr text,
  description_en text,
  description_ar text,
  price_minor bigint,
  currency text,
  category text
)
language sql
stable
security definer
set search_path = ''
as $$
  select offer.id, offer.code, offer.title_tr, offer.title_en, offer.title_ar,
         offer.description_tr, offer.description_en, offer.description_ar,
         offer.price_minor, offer.currency, offer.category
    from app.resident_own_stay(p_stay_id) as own
    join public.upsell_offers as offer
      on offer.property_id = own.property_id
     and offer.organization_id = own.organization_id
     and offer.is_active
   where app.resident_can_use_capability(own.property_id, 'loyalty', 'loyalty')
   order by offer.category, offer.code
   limit 100
$$;

comment on function app.resident_upsell_offers(uuid) is
  'The active add-ons of the Property the acting user''s own current Stay is at, and nothing else (ADR 0085, ADR 0009).';

revoke execute on function app.resident_upsell_offers(uuid) from public;
grant execute on function app.resident_upsell_offers(uuid) to ranza_app;

create function app.resident_request_upsell(
  p_stay_id uuid,
  p_offer_id uuid,
  p_quantity integer,
  p_note text,
  p_request_key text
)
returns table (order_id uuid, replayed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  own record;
  chosen record;
  prior record;
  open_count integer;
  made_id uuid;
begin
  select * into own from app.resident_own_stay(p_stay_id);
  if not found
     or not app.resident_can_use_capability(own.property_id, 'loyalty', 'loyalty') then
    raise exception 'that Stay cannot ask for an add-on'
      using errcode = 'RZR01';
  end if;

  if p_request_key is null or p_request_key !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'a request key is needed'
      using errcode = 'RZY01';
  end if;

  select placed.id, placed.stay_id, placed.offer_id, placed.quantity
    into prior
    from public.upsell_orders as placed
   where placed.organization_id = own.organization_id
     and placed.request_key = p_request_key;
  if found then
    if prior.stay_id <> own.stay_id
       or prior.offer_id <> p_offer_id
       or prior.quantity is distinct from p_quantity then
      raise exception 'that key was used for a different order'
        using errcode = 'RZY04';
    end if;
    return query select prior.id, true;
    return;
  end if;

  select offer.id, offer.price_minor, offer.currency
    into chosen
    from public.upsell_offers as offer
   where offer.id = p_offer_id
     and offer.property_id = own.property_id
     and offer.organization_id = own.organization_id
     and offer.is_active;
  if not found then
    raise exception 'that offer cannot be sold to that Stay'
      using errcode = 'RZY07';
  end if;

  select pg_catalog.count(*)::integer into open_count
    from public.upsell_orders as pending
   where pending.stay_id = own.stay_id and pending.status = 'requested';
  if open_count >= 10 then
    raise exception 'too many orders are still waiting'
      using errcode = 'RZY09';
  end if;

  begin
    insert into public.upsell_orders
      (organization_id, property_id, stay_id, guest_id, offer_id, quantity,
       unit_price_minor, total_minor, currency, note, request_key,
       requested_by, requested_by_resident)
    select own.organization_id, own.property_id, own.stay_id, reservation.guest_id,
           p_offer_id, p_quantity, chosen.price_minor,
           chosen.price_minor * coalesce(p_quantity, 0), chosen.currency,
           nullif(pg_catalog.btrim(coalesce(p_note, '')), ''), p_request_key,
           app.current_user_id(), true
      from (select 1) as one
      left join public.reservations as reservation
        on reservation.id = own.reservation_id
    returning id into made_id;
  exception
    when unique_violation then
      -- Another call with this key got in between the lookup and the write: it
      -- is the same order when it asked for the same thing, and not otherwise.
      select placed.id, placed.stay_id, placed.offer_id, placed.quantity
        into prior
        from public.upsell_orders as placed
       where placed.organization_id = own.organization_id
         and placed.request_key = p_request_key;
      if not found
         or prior.stay_id <> own.stay_id
         or prior.offer_id <> p_offer_id
         or prior.quantity is distinct from p_quantity then
        raise exception 'that key was used for a different order'
          using errcode = 'RZY04';
      end if;
      return query select prior.id, true;
      return;
    when check_violation or not_null_violation then
      raise exception 'a value of that order is outside its bounds'
        using errcode = 'RZY01';
  end;

  perform app.audit_and_publish(
    own.organization_id, 'upsell.order_requested', 'upsell_order', made_id,
    pg_catalog.jsonb_build_object('quantity', p_quantity, 'viaPortal', true),
    'upsell.order_requested',
    pg_catalog.jsonb_build_object(
      'orderId', made_id, 'stayId', own.stay_id, 'offerId', p_offer_id,
      'propertyId', own.property_id, 'quantity', p_quantity));

  return query select made_id, false;
end;
$$;

comment on function app.resident_request_upsell(uuid, uuid, integer, text, text) is
  'Asks for an add-on for the acting user''s own current Stay, at the offer''s price now. Idempotent by key. It charges nothing until Staff accept it (ADR 0085, ADR 0009).';

revoke execute on function app.resident_request_upsell(uuid, uuid, integer, text, text) from public;
grant execute on function app.resident_request_upsell(uuid, uuid, integer, text, text) to ranza_app;

-- What a Resident reads of their own orders: what was asked, at what price and
-- how it stands. Not who decided it.
create function app.resident_upsell_orders(p_stay_id uuid)
returns table (
  order_id uuid,
  offer_id uuid,
  title_tr text,
  title_en text,
  title_ar text,
  quantity integer,
  total_minor bigint,
  currency text,
  status text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select placed.id, placed.offer_id, offer.title_tr, offer.title_en, offer.title_ar,
         placed.quantity, placed.total_minor, placed.currency, placed.status,
         placed.created_at
    from app.resident_own_stay(p_stay_id, true) as own
    join public.upsell_orders as placed
      on placed.stay_id = own.stay_id
     and placed.property_id = own.property_id
    join public.upsell_offers as offer
      on offer.id = placed.offer_id
   where app.resident_can_use_capability(own.property_id, 'loyalty', 'loyalty')
      or own.status = 'departed'
   order by placed.created_at desc, placed.id
   limit 100
$$;

comment on function app.resident_upsell_orders(uuid) is
  'The add-on orders of the acting user''s own Stay, newest first, without anything a Staff Member typed (ADR 0085, ADR 0009).';

revoke execute on function app.resident_upsell_orders(uuid) from public;
grant execute on function app.resident_upsell_orders(uuid) to ranza_app;

-- A Resident withdraws an order nobody has accepted yet. One that was accepted
-- has been charged, and un-charging is the desk's.
create function app.resident_cancel_upsell(p_order_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.upsell_orders%rowtype;
  own record;
begin
  select placed.* into target
    from public.upsell_orders as placed
   where placed.id = p_order_id
     for update;
  if not found then
    raise exception 'that order is not one this Stay can withdraw'
      using errcode = 'RZR01';
  end if;

  select * into own from app.resident_own_stay(target.stay_id);
  if not found
     or not app.resident_can_use_capability(own.property_id, 'loyalty', 'loyalty') then
    raise exception 'that order is not one this Stay can withdraw'
      using errcode = 'RZR01';
  end if;

  if target.status <> 'requested' then
    raise exception 'that order has been decided'
      using errcode = 'RZY05';
  end if;

  update public.upsell_orders as placed
     set status = 'cancelled',
         decided_by = app.current_user_id(),
         decided_at = pg_catalog.now()
   where placed.id = target.id;

  perform app.audit_and_publish(
    target.organization_id, 'upsell.order_decided', 'upsell_order', target.id,
    pg_catalog.jsonb_build_object(
      'from', target.status, 'to', 'cancelled', 'totalMinor', target.total_minor),
    'upsell.order_decided',
    pg_catalog.jsonb_build_object(
      'orderId', target.id, 'stayId', target.stay_id, 'offerId', target.offer_id,
      'propertyId', target.property_id, 'status', 'cancelled',
      'totalMinor', target.total_minor, 'currency', target.currency));
end;
$$;

comment on function app.resident_cancel_upsell(uuid) is
  'Withdraws an add-on order of the acting user''s own Stay while nobody has accepted it (ADR 0085, ADR 0009).';

revoke execute on function app.resident_cancel_upsell(uuid) from public;
grant execute on function app.resident_cancel_upsell(uuid) to ranza_app;
