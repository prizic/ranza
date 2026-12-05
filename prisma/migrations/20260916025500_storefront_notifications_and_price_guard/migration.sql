-- Storefront: the price the guest was shown is the price they are charged, and
-- the guest is written to about the booking they just made (SF-DEF-02,
-- SF-DEF-05, NT-DEF-01, ADR 0087).
--
-- ON THE NUMBER. 025500 to 025700 belong to Station 6D.
--
-- Three things, in one migration because they touch one function:
--
--   1. app.storefront_create_direct_booking() learns two optional arguments. The
--      total the page quoted, which is compared inside the booking's own
--      transaction (the check the storefront module made before calling it
--      narrowed the window and did not close it), and the language the page was
--      read in, kept on the booking so the confirmation is written in it.
--      A function cannot gain a parameter with create or replace: that would add
--      a second overload and make every thirteen-argument call ambiguous. The
--      old one is dropped and the new one carries the same body, the same grants
--      and the same comment, and a call with thirteen arguments still resolves.
--
--   2. public.storefront_bookings keeps that language. Nullable, because every
--      booking before this had none and the Organization's default says it.
--
--   3. app.direct_booking_notification_details() is what the worker reads to
--      write the confirmation. reservation.direct_booked was already published
--      by the booking (20260916023200) and nothing consumed it.

alter table public.storefront_bookings
  add column locale text
    constraint storefront_bookings_locale_known
      check (locale is null or locale in ('tr', 'en', 'ar'));

comment on column public.storefront_bookings.locale is
  'The language of the page the guest booked from, so the confirmation email is written in it. Null for a booking made before it was kept: the Organization''s default language then.';

drop function app.storefront_create_direct_booking(
  text, uuid, date, date, integer, integer, text, text, text, text, text, text, text);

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
  p_rate_limit_key text,
  p_expected_total_minor bigint default null,
  p_locale text default null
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
     or p_rate_limit_key !~ '^[a-z0-9:_.-]{1,120}$'
     or (p_expected_total_minor is not null and p_expected_total_minor < 0)
     or (p_locale is not null and p_locale not in ('tr', 'en', 'ar')) then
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

  -- The price the page showed, or not sold. Asked here, after a repeat of a
  -- booking already made has been answered (that one is owed its own answer,
  -- whatever the rate has done since) and before anything is written, inside
  -- the one transaction that also holds the room's lock: a rate edited between
  -- the quote and the click can no longer slip in between the two (SF-DEF-05).
  -- The same refusal as the stamp check below, because to the guest it is the
  -- same thing: what they were shown is not what is offered.
  if p_expected_total_minor is not null
     and p_expected_total_minor is distinct from unit.amount_minor * night_count then
    outcome := 'price_changed';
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
      (organization_id, idempotency_key, property_id, reservation_id,
       request_digest, locale)
    values (listing.organization_id, p_idempotency_key, listing.property_id,
            v_reservation, v_digest, p_locale);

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

comment on function app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text, bigint, text) is
  'Takes a room for a person with no account: counted, locked, checked and written as one Reservation (source direct_web), idempotent on its key, answered with a confirmation code and the exact total in integer minor units. When the quoted total is given and no longer the price, nothing is written and the answer is price_changed. Returns no Guest and no identifier (ADR 0082, ADR 0087).';

revoke execute on function app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text, bigint, text) from public;
grant execute on function app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text, bigint, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- What the worker writes the confirmation from
-- ---------------------------------------------------------------------------

-- Read by the handler of reservation.direct_booked, inside the Organization
-- context its transaction was scoped to. It is handed the reservation id that
-- event's payload names, and a payload is whatever any member of the
-- Organization chose to publish, so nothing here trusts it:
--
--   - the worker's own Organization must be the booking's, so an event cannot
--     name another Organization's reservation;
--   - the booking must be one the storefront made (a row in storefront_bookings
--     is written by nothing else), so an event cannot name a booking made at
--     the desk and have its guest written to;
--   - it must still be live (confirmed or requested): a booking cancelled
--     before the worker got to it is told to nobody;
--   - the guest must be reachable: an anonymized guest has no address, and a
--     booking taken with none, which the form forbids, has nobody to write to.
--
-- No row is the answer to every one of them, and the handler does nothing with
-- no row. What it returns is what the email says and nothing more: no Guest id,
-- no phone, no notes, no particulars.
create function app.direct_booking_notification_details(p_reservation_id uuid)
returns table (
  organization_id uuid,
  property_name text,
  guest_name text,
  guest_email text,
  locale text,
  reference_code text,
  starts_on date,
  ends_on date,
  unit_name text,
  nights integer,
  total_minor bigint,
  currency text,
  booking_mode text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading a booking confirmation requires a worker context'
      using errcode = '42501';
  end if;

  return query
  select booking.organization_id,
         property.name,
         guest.full_name,
         guest.email,
         coalesce(kept.locale, organization.default_locale),
         booking.reference,
         booking.starts_on,
         booking.ends_on,
         room.name,
         booking.ends_on - booking.starts_on,
         booking.nightly_rate_minor * (booking.ends_on - booking.starts_on),
         pg_catalog.btrim(booking.rate_currency),
         case booking.status when 'confirmed' then 'instant_confirmed'
                             else 'request_only' end
    from public.reservations as booking
    join public.storefront_bookings as kept
      on kept.reservation_id = booking.id
     and kept.organization_id = booking.organization_id
    join public.organizations as organization
      on organization.id = booking.organization_id
    join public.properties as property
      on property.id = booking.property_id
     and property.organization_id = booking.organization_id
    join public.accommodation_units as room
      on room.id = booking.accommodation_unit_id
    join public.guests as guest
      on guest.id = booking.guest_id
     and guest.organization_id = booking.organization_id
   where booking.id = p_reservation_id
     and booking.organization_id = acting_organization
     and booking.booking_source = 'direct_web'
     and booking.status in ('confirmed', 'requested')
     and booking.nightly_rate_minor is not null
     and guest.anonymized_at is null
     and guest.email is not null;
end;
$$;

comment on function app.direct_booking_notification_details(uuid) is
  'What the confirmation email of a storefront booking says: names, dates, room, total. Nothing for a booking the storefront did not make, another Organization''s, a cancelled one or a guest with no address. Inside the worker''s Organization context; executable by ranza_worker alone (SF-DEF-02, ADR 0087).';

revoke execute on function app.direct_booking_notification_details(uuid) from public;
revoke execute on function app.direct_booking_notification_details(uuid) from ranza_app;
revoke execute on function app.direct_booking_notification_details(uuid) from ranza_auth;
grant execute on function app.direct_booking_notification_details(uuid) to ranza_worker;
