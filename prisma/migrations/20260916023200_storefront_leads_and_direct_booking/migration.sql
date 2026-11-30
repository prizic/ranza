-- The public storefront and direct booking engine, part 3 (SF-*, ADR 0082).
--
-- Hand-written. The two commands a person with no account may call:
-- asking for a demo or putting a question to a Property, and booking a room.
--
-- Both are definers for the reason the reads are (20260916023100), and both
-- are written to be called by anybody, so each one:
--
--   * validates every argument as the boundary it is, and raises 22023 for one
--     that no form this product draws would send;
--   * resolves the Property through the published-listing gates before it
--     touches anything, and answers 'not_found' for every reason a page may not
--     be shown;
--   * counts the caller in a bucket BEFORE it does any work, and answers
--     'rate_limited' rather than raising, so the count is committed;
--   * returns an outcome and the few fields the page draws, never an id.
--
-- A refusal that the page can act on is an outcome, not an error: an error rolls
-- the transaction back, and with it the count that was meant to stop a flood.

-- ---------------------------------------------------------------------------
-- Leads
-- ---------------------------------------------------------------------------

create table public.storefront_leads (
  id uuid primary key default gen_random_uuid(),
  -- platform_demo: somebody asking Prizic to show them the product, with no
  -- Organization yet. property_inquiry: somebody putting a question to one
  -- Property's staff.
  lead_kind text not null,
  organization_id uuid,
  property_id uuid,
  full_name text not null,
  email text not null,
  phone text,
  company_name text,
  property_count integer,
  locale text not null default 'tr',
  message text,
  source_host text,
  created_at timestamptz not null default now(),
  constraint storefront_leads_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint storefront_leads_kind_known
    check (lead_kind in ('platform_demo', 'property_inquiry')),
  -- An inquiry belongs to a Property, and a demo request to none.
  constraint storefront_leads_kind_owns_a_property
    check ((lead_kind = 'property_inquiry')
           = (property_id is not null and organization_id is not null)),
  constraint storefront_leads_full_name_format
    check (full_name = btrim(full_name)
           and char_length(full_name) between 2 and 120
           and full_name !~ '[[:cntrl:]<>]'),
  constraint storefront_leads_email_format
    check (email = lower(btrim(email))
           and char_length(email) between 5 and 254
           and email ~ '^[a-z0-9._%+''-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$'),
  constraint storefront_leads_phone_format
    check (phone is null
           or (phone = btrim(phone) and char_length(phone) between 5 and 40
               and phone ~ '^[0-9+()./ -]+$')),
  constraint storefront_leads_company_name_format
    check (company_name is null
           or (company_name = btrim(company_name)
               and char_length(company_name) between 2 and 120
               and company_name !~ '[[:cntrl:]<>]')),
  constraint storefront_leads_property_count_bounds
    check (property_count is null or property_count between 1 and 10000),
  constraint storefront_leads_locale_known
    check (locale in ('tr', 'en', 'ar')),
  constraint storefront_leads_message_format
    check (message is null
           or (message = btrim(message)
               and char_length(message) between 2 and 2000
               and message !~ '[\x01-\x08\x0b\x0c\x0e-\x1f]')),
  constraint storefront_leads_source_host_format
    check (source_host is null
           or (char_length(source_host) between 1 and 253
               and source_host ~ '^[a-z0-9.:-]+$'))
);

create index storefront_leads_property_idx
  on public.storefront_leads (property_id, created_at desc)
  where property_id is not null;

comment on table public.storefront_leads is
  'A person asking for a demo or putting a question to a Property, taken from the public storefront by app.storefront_submit_lead(). The public cannot read it; a Property''s own Staff read their inquiries (ADR 0082).';

alter table public.storefront_leads enable row level security;
alter table public.storefront_leads force row level security;

-- The Staff Member who may configure the Property read what was asked of it.
-- Demo requests have no Property and no Organization, so no Staff Member reads
-- them here: they are Prizic's, and are read from the database by whoever
-- operates the product until the control plane has a screen for them.
create policy storefront_leads_read_property_staff
  on public.storefront_leads for select
  to ranza_app
  using (
    lead_kind = 'property_inquiry'
    and property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'configuration.manage')
    and app.can_use_capability(property_id, 'platform_core', 'configuration')
  );

grant select (id, lead_kind, organization_id, property_id, full_name, email,
              phone, message, locale, created_at)
  on public.storefront_leads to ranza_app;

-- ---------------------------------------------------------------------------
-- Asking for a demo, or asking a Property a question
-- ---------------------------------------------------------------------------

create function app.storefront_submit_lead(
  p_lead_kind text,
  p_slug text,
  p_full_name text,
  p_email text,
  p_phone text,
  p_company_name text,
  p_property_count integer,
  p_locale text,
  p_message text,
  p_source_host text,
  p_rate_limit_key text
)
returns table (outcome text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  listing record;
  v_full_name text := pg_catalog.btrim(p_full_name);
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
  v_phone text := nullif(pg_catalog.btrim(p_phone), '');
  v_company text := nullif(pg_catalog.btrim(p_company_name), '');
  v_message text := nullif(pg_catalog.btrim(p_message), '');
  v_host text := nullif(pg_catalog.lower(pg_catalog.btrim(p_source_host)), '');
  v_lead uuid;
begin
  if p_lead_kind is null or p_lead_kind not in ('platform_demo', 'property_inquiry')
     or p_locale is null or p_locale not in ('tr', 'en', 'ar')
     or p_rate_limit_key is null or p_rate_limit_key !~ '^[a-z0-9:_.-]{1,120}$'
     or v_full_name is null
     or v_full_name !~ '^[^<>[:cntrl:]]{2,120}$'
     or v_email is null or char_length(v_email) > 254
     or v_email !~ '^[a-z0-9._%+''-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$'
     or (v_phone is not null and v_phone !~ '^[0-9+()./ -]{5,40}$')
     or (v_company is not null and v_company !~ '^[^<>[:cntrl:]]{2,120}$')
     or (p_property_count is not null and p_property_count not between 1 and 10000)
     or (v_message is not null
         and (char_length(v_message) not between 2 and 2000
              or v_message ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]'))
     or (v_host is not null and v_host !~ '^[a-z0-9.:-]{1,253}$') then
    raise exception 'that is not a request this form sends'
      using errcode = '22023';
  end if;

  if p_lead_kind = 'property_inquiry' then
    select found.* into listing from app.storefront_property_by_slug(p_slug) as found;
    if not found then
      outcome := 'not_found';
      return next;
      return;
    end if;
  end if;

  -- The caller first, then the door: a flood from one address is stopped by the
  -- first, and a flood spread over many by the second.
  if not app.storefront_consume_rate_limit(
           'sf:lead:' || p_rate_limit_key, 5, 3600)
     or not app.storefront_consume_rate_limit(
           case when p_lead_kind = 'platform_demo'
                then 'sf:lead-demo'
                else 'sf:lead-property:' || listing.property_id::text end,
           case when p_lead_kind = 'platform_demo' then 300 else 60 end,
           3600) then
    outcome := 'rate_limited';
    return next;
    return;
  end if;

  insert into public.storefront_leads
    (lead_kind, organization_id, property_id, full_name, email, phone,
     company_name, property_count, locale, message, source_host)
  values (
    p_lead_kind,
    case when p_lead_kind = 'property_inquiry' then listing.organization_id end,
    case when p_lead_kind = 'property_inquiry' then listing.property_id end,
    v_full_name, v_email, v_phone, v_company, p_property_count, p_locale,
    v_message, v_host)
  returning id into v_lead;

  -- Ids only, like every event: the queue is read across Organizations.
  if p_lead_kind = 'property_inquiry' then
    insert into outbox.events (organization_id, event_type, payload)
    values (
      listing.organization_id, 'storefront.lead_received',
      pg_catalog.jsonb_build_object(
        'leadId', v_lead, 'propertyId', listing.property_id));
  end if;

  outcome := 'accepted';
  return next;
end;
$$;

comment on function app.storefront_submit_lead(text, text, text, text, text, text, integer, text, text, text, text) is
  'Takes a demo request or a Property inquiry from the public storefront, counted per caller and per door before anything is written. Returns an outcome and nothing else (ADR 0082).';

revoke execute on function app.storefront_submit_lead(text, text, text, text, text, text, integer, text, text, text, text) from public;
grant execute on function app.storefront_submit_lead(text, text, text, text, text, text, integer, text, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Booking a room
-- ---------------------------------------------------------------------------

-- Order matters, and each step is the reason for the next:
--
--   1. validate, then resolve the Property through the gates ('not_found');
--   2. count the caller and the Property ('rate_limited'), committing the count;
--   3. lock the Unit, the same lock the desk's triggers take, so two people
--      booking one room are two transactions that take turns;
--   4. ask the idempotency key. After the lock and not before: a double click
--      is two transactions that take turns on the same Unit, and the second one
--      must see the first one's booking and answer with it, not find the room
--      taken;
--   5. check the nights are free, and take them.
--
-- The nights are held by the constraint, not by this check
-- (reservations_no_double_booking) and by the occupancy trigger against Stays.
-- This function's own check only chooses the better answer; the two database
-- rules stay the boundary, and a violation of either is 'unavailable'.
--
-- A request_only Property records a quote (status requested, lapsing in 72
-- hours) that holds nothing, exactly as a quote at the desk does; the desk
-- confirms it through app.confirm_tentative_reservation, which takes the room.
-- instant_confirmed takes it now.
--
-- The guest is matched on an exact email within the Organization, as the desk
-- does, and an existing profile is never rewritten by a booking that names it:
-- somebody typing another phone number into a public form must not change what
-- the Organization holds about a person.
create function app.storefront_create_direct_booking(
  p_slug text,
  p_unit_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_adults integer,
  p_children integer,
  p_guest_first_name text,
  p_guest_last_name text,
  p_guest_email text,
  p_guest_phone text,
  p_notes text,
  p_idempotency_key text,
  p_rate_limit_key text
)
returns table (
  outcome text,
  replayed boolean,
  confirmation_code text,
  booking_status text,
  starts_on date,
  ends_on date,
  unit_name text,
  nights integer,
  nightly_minor bigint,
  total_minor bigint,
  currency text,
  property_name text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  listing record;
  unit record;
  prior record;
  made record;
  today date;
  night_count integer;
  wanted daterange;
  v_first text := pg_catalog.btrim(p_guest_first_name);
  v_last text := pg_catalog.btrim(p_guest_last_name);
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_guest_email));
  v_phone text := nullif(pg_catalog.btrim(p_guest_phone), '');
  v_notes text := nullif(pg_catalog.btrim(p_notes), '');
  v_digest text;
  v_guest uuid;
  v_reservation uuid;
begin
  if p_unit_id is null or p_starts_on is null or p_ends_on is null
     or p_adults is null or p_adults not between 1 and 50
     or p_children is null or p_children not between 0 and 50
     or v_first is null or v_first !~ '^[^<>[:cntrl:]]{1,60}$'
     or v_last is null or v_last !~ '^[^<>[:cntrl:]]{1,59}$'
     or v_email is null or char_length(v_email) > 254
     or v_email !~ '^[a-z0-9._%+''-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$'
     or (v_phone is not null and v_phone !~ '^[0-9+()./ -]{5,40}$')
     or (v_notes is not null
         and (char_length(v_notes) > 2000
              or v_notes ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]'))
     or p_idempotency_key is null
     or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,64}$'
     or p_rate_limit_key is null
     or p_rate_limit_key !~ '^[a-z0-9:_.-]{1,120}$' then
    raise exception 'that is not a booking this form sends'
      using errcode = '22023';
  end if;

  night_count := p_ends_on - p_starts_on;
  if night_count not between 1 and 30 then
    raise exception 'a stay is between 1 and 30 nights'
      using errcode = '22023';
  end if;

  select found.* into listing from app.storefront_property_by_slug(p_slug) as found;
  if not found then
    outcome := 'not_found';
    return next;
    return;
  end if;

  if not app.storefront_consume_rate_limit(
           'sf:booking:' || p_rate_limit_key, 6, 3600)
     or not app.storefront_consume_rate_limit(
           'sf:booking-property:' || listing.property_id::text, 120, 3600) then
    outcome := 'rate_limited';
    return next;
    return;
  end if;

  today := app.property_today(listing.property_id);
  if p_starts_on < today or p_starts_on > today + 365 then
    outcome := 'unavailable';
    return next;
    return;
  end if;

  -- The room, as the search offers it: a room that is let whole, in service,
  -- open to anybody, large enough, and priced. One answer when it is not.
  select candidate.id, candidate.name, price.amount_minor, price.currency
    into unit
    from public.accommodation_units as candidate
    cross join lateral app.rate_for_unit(candidate.id, candidate.property_id) as price
   where candidate.id = p_unit_id
     and candidate.property_id = listing.property_id
     and candidate.parent_id is null
     and candidate.unit_type <> 'bed'
     and candidate.status not in ('out_of_service', 'blocked')
     and candidate.admits is null
     and candidate.capacity >= p_adults + p_children
     and price.amount_minor is not null
     and not exists (
           select 1 from public.accommodation_units as child
            where child.parent_id = candidate.id);
  if not found then
    outcome := 'unavailable';
    return next;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    2, pg_catalog.hashtext(p_unit_id::text));

  v_digest := pg_catalog.md5(pg_catalog.concat_ws('|',
    p_unit_id, p_starts_on, p_ends_on, p_adults, p_children, v_email));

  select kept.reservation_id, kept.request_digest into prior
    from public.storefront_bookings as kept
   where kept.organization_id = listing.organization_id
     and kept.idempotency_key = p_idempotency_key;
  if found then
    if prior.request_digest <> v_digest then
      outcome := 'idempotency_conflict';
      return next;
      return;
    end if;

    select booking.reference, booking.status, booking.starts_on, booking.ends_on,
           room.name as unit_name,
           (booking.ends_on - booking.starts_on) as nights,
           booking.nightly_rate_minor, booking.rate_currency
      into made
      from public.reservations as booking
      join public.accommodation_units as room
        on room.id = booking.accommodation_unit_id
     where booking.id = prior.reservation_id;

    outcome := case made.status when 'confirmed' then 'booked' else 'requested' end;
    replayed := true;
    confirmation_code := made.reference;
    booking_status := made.status;
    starts_on := made.starts_on;
    ends_on := made.ends_on;
    unit_name := made.unit_name;
    nights := made.nights;
    nightly_minor := made.nightly_rate_minor;
    total_minor := made.nightly_rate_minor * made.nights;
    currency := pg_catalog.btrim(made.rate_currency);
    property_name := listing.property_name;
    return next;
    return;
  end if;

  wanted := pg_catalog.daterange(p_starts_on, p_ends_on, '[)');
  if exists (
       select 1 from public.reservations as booking
        where booking.accommodation_unit_id = p_unit_id
          and booking.status = 'confirmed'
          and pg_catalog.daterange(booking.starts_on, booking.ends_on, '[)') && wanted)
     or exists (
       select 1 from public.stays as stay
        where stay.accommodation_unit_id = p_unit_id
          and stay.status in ('reserved', 'in_house')
          and app.stay_holds(stay.status, stay.starts_on, stay.ends_on, today) && wanted) then
    outcome := 'unavailable';
    return next;
    return;
  end if;

  -- Everything that follows is one unit of work: a refusal by the database
  -- undoes the guest, the booking, the key and the events together, and leaves
  -- the counts above, which are outside it.
  begin
    insert into public.guests (organization_id, full_name, email, phone)
    values (listing.organization_id, v_first || ' ' || v_last, v_email, v_phone)
    on conflict (organization_id, email) where email is not null do nothing
    returning id into v_guest;

    if v_guest is null then
      select existing.id into v_guest
        from public.guests as existing
       where existing.organization_id = listing.organization_id
         and existing.email = v_email;
    end if;

    -- Tells the price stamp which Property this transaction is selling.
    perform pg_catalog.set_config(
      'app.storefront_booking_property', listing.property_id::text, true);

    insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, adults, children, notes,
       booking_source, hold_expires_at)
    values (
      listing.organization_id, listing.property_id, p_unit_id, v_guest,
      'guest',
      case listing.booking_mode when 'instant_confirmed' then 'confirmed' else 'requested' end,
      p_starts_on, p_ends_on, p_adults, p_children, v_notes,
      'direct_web',
      case listing.booking_mode when 'instant_confirmed' then null
           else pg_catalog.now() + interval '72 hours' end)
    returning id, reference, status, nightly_rate_minor, rate_currency
         into made;

    perform pg_catalog.set_config('app.storefront_booking_property', '', true);

    -- Priced as the page quoted it, or not sold: a booking with no stamp can
    -- never be given one, and one stamped otherwise is not what was shown.
    if made.nightly_rate_minor is null then
      raise exception 'that room has no price' using errcode = 'RZS04';
    end if;
    if made.nightly_rate_minor is distinct from unit.amount_minor
       or pg_catalog.btrim(made.rate_currency) is distinct from unit.currency then
      raise exception 'the price changed while the booking was taken'
        using errcode = 'RZS05';
    end if;

    v_reservation := made.id;

    insert into public.storefront_bookings
      (organization_id, idempotency_key, property_id, reservation_id, request_digest)
    values (listing.organization_id, p_idempotency_key, listing.property_id,
            v_reservation, v_digest);

    -- Ids only. reservation.created is what the desk's own booking publishes, so
    -- a subscriber to it hears of this one; reservation.direct_booked says how.
    insert into outbox.events (organization_id, event_type, payload)
    values
      (listing.organization_id, 'reservation.created',
       pg_catalog.jsonb_build_object(
         'reservationId', v_reservation, 'guestId', v_guest,
         'propertyId', listing.property_id, 'accommodationUnitId', p_unit_id)),
      (listing.organization_id, 'reservation.direct_booked',
       pg_catalog.jsonb_build_object(
         'reservationId', v_reservation, 'guestId', v_guest,
         'propertyId', listing.property_id, 'accommodationUnitId', p_unit_id,
         'bookingMode', listing.booking_mode));
  exception
    -- In order: the room is promised to another booking, somebody is staying
    -- over those nights, a room let by the bed, the business day closed
    -- meanwhile, a room that does not admit this guest, and a guest anonymized
    -- or merged meanwhile.
    when exclusion_violation
      or sqlstate '55006'
      or sqlstate '55000'
      or sqlstate 'RZ001'
      or sqlstate 'RZ005'
      or sqlstate 'RZG02'
    then
      outcome := 'unavailable';
      return next;
      return;
    when sqlstate 'RZS05' then
      outcome := 'price_changed';
      return next;
      return;
  end;

  outcome := case made.status when 'confirmed' then 'booked' else 'requested' end;
  replayed := false;
  confirmation_code := made.reference;
  booking_status := made.status;
  starts_on := p_starts_on;
  ends_on := p_ends_on;
  unit_name := unit.name;
  nights := night_count;
  nightly_minor := made.nightly_rate_minor;
  total_minor := made.nightly_rate_minor * night_count;
  currency := pg_catalog.btrim(made.rate_currency);
  property_name := listing.property_name;
  return next;
end;
$$;

comment on function app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text) is
  'Takes a room for a person with no account: counted, locked, checked and written as one Reservation (source direct_web), idempotent on its key, answered with a confirmation code and the exact total in integer minor units. Returns no Guest and no identifier (ADR 0082).';

revoke execute on function app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text) from public;
grant execute on function app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text) to ranza_app;
