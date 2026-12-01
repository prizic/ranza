-- Bookable resources: meeting rooms, parking, spa slots and the like
-- (blueprint 5.19, ADR 0085 Proposed).
--
-- A resource is NOT an Accommodation Unit. A Unit keeps its specialised stay
-- and occupancy rules (a bed under a room, a gender, a turnover state); a
-- resource has a name, a price per hour and a slot. Nothing here reads or
-- writes accommodation_units, stays' occupancy or the room calendar, and the
-- two tables below share no key with them. A booking may name a Stay only to
-- charge its Folio.
--
-- The same precedent as a Stay (ADR 0012): the rule that two bookings of one
-- resource never overlap is an exclusion constraint, not a check. Two people
-- booking the same meeting room for the same hour at the same moment end with
-- one confirmed booking and one refusal from Postgres, rather than from
-- whichever application noticed first. Half-open ranges, so a booking that
-- ends at 11:00 and one that starts at 11:00 sit side by side.
--
-- Refusals have codes of their own, Ranza's class RZQ:
--   RZQ01  a value is outside its bounds
--   RZQ02  that slot is already taken
--   RZQ03  that code is already in use
--   RZQ04  that resource is not open for booking
--   RZQ05  the Stay has no open Folio to charge, or it is in another currency
--   RZQ06  that booking cannot move that way
--   RZQ07  that Stay is not one this booking can be charged to

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Gates 1 to 4 of blueprint 3.5 and a resources permission, for a row that
-- belongs to a Property. Invoker, like app.loyalty_reaches().
create function app.resources_reaches(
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
     and app.can_use_capability(p_property_id, 'resources', 'resources');
$$;

comment on function app.resources_reaches(uuid, uuid, text) is
  'The commercial gates, reach of the Property and a resources permission. Used by every resources read policy and every resources command (ADR 0085).';

revoke execute on function app.resources_reaches(uuid, uuid, text) from public;
grant execute on function app.resources_reaches(uuid, uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Resources
-- ---------------------------------------------------------------------------

create table public.bookable_resources (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  name text not null,
  resource_kind text not null,
  capacity integer not null,
  hourly_rate_minor bigint not null default 0,
  currency text not null,
  status text not null default 'active',
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookable_resources_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint bookable_resources_created_by_fkey
    foreign key (created_by) references public.users (id)
    on delete restrict on update no action,
  constraint bookable_resources_code_unique unique (organization_id, property_id, code),
  constraint bookable_resources_scope_unique unique (id, organization_id, property_id),
  constraint bookable_resources_code_format check (code ~ '^[a-z][a-z0-9_]{1,31}$'),
  constraint bookable_resources_name_format
    check (name = btrim(name) and char_length(name) between 1 and 80
           and name !~ '[[:cntrl:]<>]'),
  constraint bookable_resources_kind_known
    check (resource_kind in ('meeting_room', 'parking', 'spa', 'cabana',
                             'workspace', 'equipment', 'other')),
  constraint bookable_resources_capacity_check check (capacity between 1 and 10000),
  constraint bookable_resources_rate_check
    check (hourly_rate_minor between 0 and 1000000000000),
  constraint bookable_resources_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint bookable_resources_status_known
    check (status in ('active', 'maintenance', 'retired'))
);

comment on table public.bookable_resources is
  'Something a Property lets by the hour that is not a room: a meeting room, a parking bay, a spa slot. Not an Accommodation Unit and sharing nothing with one. Written only by app.save_bookable_resource() (ADR 0085).';

alter table public.bookable_resources enable row level security;
alter table public.bookable_resources force row level security;

create policy bookable_resources_read_reach
  on public.bookable_resources for select
  to ranza_app
  using (app.resources_reaches(organization_id, property_id, 'resources.view'));

revoke all on public.bookable_resources from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.bookable_resources to ranza_app;

-- ---------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------

create table public.resource_bookings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  resource_id uuid not null,
  stay_id uuid,
  guest_id uuid,
  booked_for_name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'confirmed',
  total_minor bigint not null default 0,
  currency text not null,
  folio_line_id uuid,
  note text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  closed_by uuid,
  closed_at timestamptz,
  constraint resource_bookings_resource_fkey
    foreign key (resource_id, organization_id, property_id)
    references public.bookable_resources (id, organization_id, property_id)
    on delete restrict on update no action,
  constraint resource_bookings_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint resource_bookings_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint resource_bookings_folio_line_fkey
    foreign key (folio_line_id) references public.folio_lines (id)
    on delete restrict on update no action,
  constraint resource_bookings_created_by_fkey
    foreign key (created_by) references public.users (id)
    on delete restrict on update no action,
  constraint resource_bookings_closed_by_fkey
    foreign key (closed_by) references public.users (id)
    on delete restrict on update no action,
  constraint resource_bookings_slot_is_ordered check (starts_at < ends_at),
  -- Booked in whole slots of a sensible size: a quarter of an hour at least and
  -- a day at most, so a typo cannot hold a room for a year.
  constraint resource_bookings_slot_length
    check (ends_at - starts_at between interval '15 minutes' and interval '24 hours'),
  constraint resource_bookings_status_known
    check (status in ('confirmed', 'cancelled', 'completed')),
  constraint resource_bookings_total_check check (total_minor >= 0),
  constraint resource_bookings_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint resource_bookings_name_format
    check (booked_for_name = btrim(booked_for_name)
           and char_length(booked_for_name) between 1 and 120
           and booked_for_name !~ '[[:cntrl:]<>]'),
  constraint resource_bookings_note_format
    check (note is null
           or (note = btrim(note) and char_length(note) between 1 and 300
               and note !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]')),
  constraint resource_bookings_closed_is_stamped
    check ((status = 'confirmed') = (closed_at is null)),
  -- The invariant. Two confirmed bookings of one resource never share a moment:
  -- a cancelled or completed one holds nothing, so its slot can be let again.
  constraint resource_bookings_no_overlap
    exclude using gist (
      resource_id with =,
      tstzrange(starts_at, ends_at, '[)') with &&
    ) where (status = 'confirmed')
);

create unique index resource_bookings_folio_line_unique
  on public.resource_bookings (folio_line_id)
  where folio_line_id is not null;
create index resource_bookings_property_starts_idx
  on public.resource_bookings (property_id, starts_at);

comment on table public.resource_bookings is
  'A slot of a resource let to somebody. Two confirmed bookings of one resource never overlap, which the database enforces itself: the loser of a race is refused by the exclusion constraint, not by the application. Written only by the resource commands (ADR 0085).';

alter table public.resource_bookings enable row level security;
alter table public.resource_bookings force row level security;

create policy resource_bookings_read_reach
  on public.resource_bookings for select
  to ranza_app
  using (app.resources_reaches(organization_id, property_id, 'resources.view'));

revoke all on public.resource_bookings from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.resource_bookings to ranza_app;

-- ---------------------------------------------------------------------------
-- Saving a resource
-- ---------------------------------------------------------------------------

create function app.save_bookable_resource(
  p_property_id uuid,
  p_code text,
  p_name text,
  p_resource_kind text,
  p_capacity integer,
  p_hourly_rate_minor bigint,
  p_currency text,
  p_status text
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
     or not app.resources_reaches(target.organization_id, p_property_id, 'resources.manage') then
    raise exception 'that resource cannot be saved'
      using errcode = '42501';
  end if;

  -- A charge to a Folio is in the Folio's currency, so a resource in another
  -- one could never be charged to a Stay.
  if pg_catalog.upper(pg_catalog.btrim(coalesce(p_currency, ''))) <> pg_catalog.btrim(target.currency) then
    raise exception 'a resource is priced in the currency of its Property'
      using errcode = 'RZQ01';
  end if;

  begin
    insert into public.bookable_resources
      (organization_id, property_id, code, name, resource_kind, capacity,
       hourly_rate_minor, currency, status, created_by)
    values
      (target.organization_id, p_property_id,
       pg_catalog.lower(pg_catalog.btrim(coalesce(p_code, ''))),
       pg_catalog.btrim(coalesce(p_name, '')), p_resource_kind, p_capacity,
       coalesce(p_hourly_rate_minor, 0), pg_catalog.upper(pg_catalog.btrim(p_currency)),
       coalesce(p_status, 'active'), acting)
    on conflict (organization_id, property_id, code) do update
      set name = excluded.name,
          resource_kind = excluded.resource_kind,
          capacity = excluded.capacity,
          hourly_rate_minor = excluded.hourly_rate_minor,
          currency = excluded.currency,
          status = excluded.status,
          updated_at = pg_catalog.now()
    returning id into saved_id;
  exception
    when check_violation or not_null_violation then
      raise exception 'a value of that resource is outside its bounds'
        using errcode = 'RZQ01';
  end;

  perform app.audit_and_publish(
    target.organization_id, 'resources.resource_saved', 'bookable_resource', saved_id,
    pg_catalog.jsonb_build_object(
      'propertyId', p_property_id, 'resourceKind', p_resource_kind,
      'status', coalesce(p_status, 'active')),
    null, null);

  return saved_id;
end;
$$;

comment on function app.save_bookable_resource(uuid, text, text, text, integer, bigint, text, text) is
  'Creates or replaces a Property''s bookable resource by its code for a caller holding resources.manage at that Property. A resource is retired by its status, never removed (ADR 0085).';

revoke execute on function app.save_bookable_resource(uuid, text, text, text, integer, bigint, text, text) from public;
grant execute on function app.save_bookable_resource(uuid, text, text, text, integer, bigint, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Booking a slot
-- ---------------------------------------------------------------------------

-- The price is the hourly rate for the minutes held, rounded up to the next
-- minor unit, and is stamped on the booking so a later change of rate does not
-- move it. When a Stay is named the charge is posted to its open primary Folio
-- in the same transaction, once (the line's key is the booking); a Stay that
-- cannot be charged refuses the booking rather than leaving it uncharged.
--
-- The exclusion constraint is what refuses a taken slot. The refusal is
-- translated to RZQ02 here, and the insert that would have broken it, and the
-- Folio line that follows it, are undone together.
create function app.book_resource(
  p_resource_id uuid,
  p_booked_for_name text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_stay_id uuid,
  p_guest_id uuid,
  p_note text
)
returns table (booking_id uuid, total_minor bigint, currency text, folio_line_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  acting uuid := app.current_user_id();
  chosen record;
  linked record;
  folio record;
  made_id uuid;
  price bigint;
  line_id uuid;
  who uuid := p_guest_id;
begin
  select resource.organization_id, resource.property_id, resource.name,
         resource.hourly_rate_minor, resource.currency, resource.status
    into chosen
    from public.bookable_resources as resource
   where resource.id = p_resource_id;

  if not found
     or acting is null
     or not app.resources_reaches(chosen.organization_id, chosen.property_id, 'resources.book') then
    raise exception 'that resource cannot be booked'
      using errcode = '42501';
  end if;

  if chosen.status <> 'active' then
    raise exception 'that resource is not open for booking'
      using errcode = 'RZQ04';
  end if;

  if p_starts_at is null or p_ends_at is null or p_ends_at <= pg_catalog.now() then
    raise exception 'that slot is not one that can be booked'
      using errcode = 'RZQ01';
  end if;

  price := (chosen.hourly_rate_minor
            * (extract(epoch from (p_ends_at - p_starts_at))::bigint / 60)
            + 59) / 60;

  if p_stay_id is not null then
    select stay.status, reservation.guest_id
      into linked
      from public.stays as stay
      left join public.reservations as reservation
        on reservation.id = stay.reservation_id
     where stay.id = p_stay_id
       and stay.property_id = chosen.property_id
       and stay.organization_id = chosen.organization_id;
    if not found or linked.status <> 'in_house' then
      raise exception 'that Stay cannot be charged'
        using errcode = 'RZQ07';
    end if;
    who := coalesce(p_guest_id, linked.guest_id);
  end if;

  begin
    insert into public.resource_bookings
      (organization_id, property_id, resource_id, stay_id, guest_id,
       booked_for_name, starts_at, ends_at, total_minor, currency, note, created_by)
    values
      (chosen.organization_id, chosen.property_id, p_resource_id, p_stay_id, who,
       pg_catalog.btrim(coalesce(p_booked_for_name, '')), p_starts_at, p_ends_at,
       price, chosen.currency, nullif(pg_catalog.btrim(coalesce(p_note, '')), ''), acting)
    returning id into made_id;

    if p_stay_id is not null and price > 0 then
      -- The Stay's lock, the one a check-out takes before it reads the balance
      -- it is about to close.
      perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(p_stay_id::text));

      select open_folio.id, open_folio.currency::text as currency
        into folio
        from public.folios as open_folio
       where open_folio.stay_id = p_stay_id
         and open_folio.property_id = chosen.property_id
         and open_folio.organization_id = chosen.organization_id
         and open_folio.is_primary
         and open_folio.status = 'open'
         for share;

      if not found or pg_catalog.btrim(folio.currency) <> chosen.currency then
        raise exception 'that Stay has no open Folio in the currency of the resource'
          using errcode = 'RZQ05';
      end if;

      insert into public.folio_lines
        (organization_id, property_id, folio_id, line_type, description,
         amount_minor, charge_category, idempotency_key)
      values
        (chosen.organization_id, chosen.property_id, folio.id, 'charge',
         pg_catalog.left('Booking: ' || chosen.name, 200), price, 'other',
         'resource:' || made_id::text)
      returning id into line_id;

      update public.resource_bookings as booking
         set folio_line_id = line_id
       where booking.id = made_id;
    end if;
  exception
    when exclusion_violation then
      raise exception 'that slot is already taken'
        using errcode = 'RZQ02';
    when check_violation or not_null_violation or foreign_key_violation then
      raise exception 'a value of that booking is outside its bounds'
        using errcode = 'RZQ01';
  end;

  perform app.audit_and_publish(
    chosen.organization_id, 'resources.booking_made', 'resource_booking', made_id,
    pg_catalog.jsonb_build_object(
      'resourceId', p_resource_id, 'totalMinor', price, 'charged', line_id is not null),
    'resource.booked',
    pg_catalog.jsonb_build_object(
      'bookingId', made_id, 'resourceId', p_resource_id,
      'propertyId', chosen.property_id,
      'startsAt', pg_catalog.to_char(p_starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'endsAt', pg_catalog.to_char(p_ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'totalMinor', price, 'currency', chosen.currency));

  return query select made_id, price, chosen.currency, line_id;
end;
$$;

comment on function app.book_resource(uuid, text, timestamptz, timestamptz, uuid, uuid, text) is
  'Books a slot of a resource for a caller holding resources.book at its Property, prices it by the minutes held and, when a Stay is named, charges its open Folio in the same transaction. A taken slot is refused by the exclusion constraint (RZQ02) (ADR 0085).';

revoke execute on function app.book_resource(uuid, text, timestamptz, timestamptz, uuid, uuid, text) from public;
grant execute on function app.book_resource(uuid, text, timestamptz, timestamptz, uuid, uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Closing a booking
-- ---------------------------------------------------------------------------

-- confirmed to cancelled, or confirmed to completed once the slot has begun.
-- Cancelling a booking that charged a Folio reverses that charge on the same
-- Folio, in full, as a line of its own; a Folio that has since closed refuses
-- the cancellation and says so (RZQ05), because a closed Folio is the desk's.
-- A repeat of the status the booking already has changes nothing.
create function app.set_resource_booking_status(p_booking_id uuid, p_status text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target public.resource_bookings%rowtype;
  charged public.folio_lines%rowtype;
begin
  select booking.* into target
    from public.resource_bookings as booking
   where booking.id = p_booking_id
     for update;

  if not found
     or acting is null
     or not app.resources_reaches(target.organization_id, target.property_id, 'resources.book') then
    raise exception 'that booking cannot be changed'
      using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('cancelled', 'completed') then
    raise exception 'that is not a status a booking can be given'
      using errcode = 'RZQ01';
  end if;

  if target.status = p_status then
    return;
  end if;

  if target.status <> 'confirmed'
     or (p_status = 'completed' and target.starts_at > pg_catalog.now()) then
    raise exception 'that booking cannot move from % to %', target.status, p_status
      using errcode = 'RZQ06';
  end if;

  if p_status = 'cancelled' and target.folio_line_id is not null then
    select line.* into charged
      from public.folio_lines as line
     where line.id = target.folio_line_id;

    perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(target.stay_id::text));

    -- A charge the desk has already reversed needs no second reversal: the
    -- booking is cancelled all the same, and the Folio is already right.
    if not exists (
         select 1 from public.folio_lines as reversal
          where reversal.reverses_line_id = charged.id) then
      begin
        insert into public.folio_lines
          (organization_id, property_id, folio_id, line_type, description,
           amount_minor, reverses_line_id, idempotency_key)
        values
          (charged.organization_id, charged.property_id, charged.folio_id, 'reversal',
           pg_catalog.left('Cancelled: ' || charged.description, 200),
           -charged.amount_minor, charged.id, 'resource-cancel:' || target.id::text);
      exception
        when insufficient_privilege then
          raise exception 'that booking was charged to a Folio that is closed'
            using errcode = 'RZQ05';
      end;
    end if;
  end if;

  update public.resource_bookings as booking
     set status = p_status,
         closed_by = acting,
         closed_at = pg_catalog.now()
   where booking.id = target.id;

  perform app.audit_and_publish(
    target.organization_id, 'resources.booking_closed', 'resource_booking', target.id,
    pg_catalog.jsonb_build_object('to', p_status, 'reversed', p_status = 'cancelled' and target.folio_line_id is not null),
    'resource.booking_closed',
    pg_catalog.jsonb_build_object(
      'bookingId', target.id, 'resourceId', target.resource_id,
      'propertyId', target.property_id, 'status', p_status));
end;
$$;

comment on function app.set_resource_booking_status(uuid, text) is
  'Cancels a confirmed booking, reversing its Folio charge in full, or marks one that has begun completed, for a caller holding resources.book at its Property (ADR 0085).';

revoke execute on function app.set_resource_booking_status(uuid, text) from public;
grant execute on function app.set_resource_booking_status(uuid, text) to ranza_app;
