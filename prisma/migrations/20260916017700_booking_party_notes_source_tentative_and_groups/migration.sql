-- What a booking says about the party, where it came from, whether it is firm,
-- and which others it travels with (ADR 0071).
--
-- A booking was a Guest, a Unit and two dates. A desk takes more than that on
-- the telephone: how many adults and children, what they asked for, how they
-- found the Property, and sometimes that a client wants a price held while
-- they decide, or twelve rooms for a wedding.
--
-- A tentative booking is a quote, not a hold. `requested` was already in the
-- status check and already had its arrows (requested -> confirmed or
-- cancelled), and nothing wrote it, because a desk that books directly books
-- `confirmed`. It is used here as drawn, and it does NOT hold the Unit:
-- `reservations_no_double_booking` is over `confirmed` rows and so is every
-- availability read, and an expiry measured against a clock cannot be written
-- as an exclusion constraint. The honest rule is therefore the other one:
-- confirming a quote is the act that has to pass the constraint, and it asks
-- availability first so a desk is told the Unit was taken, not a constraint's
-- name. The screens say a quote does not hold the room.
--
-- A quote expires. `hold_expires_at` says when; the desk's form always sets
-- it, and a `requested` booking with none is open until somebody decides, as a
-- channel's request will be. A quote past its time is not confirmed, and
-- `app.release_expired_holds()` cancels the ones that lapsed, so a list of
-- quotes does not fill with the dead.
--
--   RZB01  that booking is not a quote
--   RZB02  the quote has lapsed
--   RZB03  the Unit has been taken since the quote
--   RZB04  every night of it has passed
--   RZB05  the Unit or its room is not in service

-- ---------------------------------------------------------------------------
-- Groups
-- ---------------------------------------------------------------------------

-- Several rooms taken together for one contact: a wedding, a team, a school
-- trip. Each room is still its own Reservation with its own Guest, price and
-- check-in; the group is what lets the desk see them as one and ask who is
-- still to arrive.
create table public.booking_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  group_code text not null
    default ('G' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))),
  group_name text not null,
  contact_guest_id uuid,
  company_name text,
  notes text,
  status text not null default 'open',
  created_by uuid not null,
  created_at timestamptz not null default current_timestamp,
  constraint booking_groups_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint booking_groups_contact_fkey
    foreign key (contact_guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint booking_groups_created_by_fkey
    foreign key (created_by) references public.users (id)
    on delete restrict on update no action,
  constraint booking_groups_id_property_organization_key
    unique (id, property_id, organization_id),
  constraint booking_groups_code_key unique (property_id, group_code),
  constraint booking_groups_name_check
    check (group_name = btrim(group_name)
           and char_length(group_name) between 2 and 120),
  constraint booking_groups_company_check
    check (company_name is null
           or (company_name = btrim(company_name)
               and char_length(company_name) between 1 and 120)),
  constraint booking_groups_notes_check
    check (notes is null or char_length(notes) <= 2000),
  constraint booking_groups_status_check
    check (status in ('open', 'closed'))
);

comment on table public.booking_groups is
  'Several rooms taken together for one contact. Each room is its own Reservation naming the group (ADR 0071).';

create index booking_groups_property_idx
  on public.booking_groups (property_id, created_at desc);

alter table public.booking_groups enable row level security;
alter table public.booking_groups force row level security;

create policy booking_groups_read_accessible_property
  on public.booking_groups for select
  using (property_id in (select app.accessible_property_ids()));

create policy booking_groups_insert_front_desk
  on public.booking_groups for insert
  with check (
    created_by = app.current_user_id()
    and app.can_use_capability(property_id, 'front_office', 'front_desk')
    and app.has_organization_permission(organization_id, 'front_desk.book')
  );

grant select on public.booking_groups to ranza_app;
grant insert (organization_id, property_id, group_name, contact_guest_id,
              company_name, notes, created_by)
  on public.booking_groups to ranza_app;

-- ---------------------------------------------------------------------------
-- The booking
-- ---------------------------------------------------------------------------

alter table public.reservations
  add column adults smallint not null default 1,
  add column children smallint not null default 0,
  add column notes text,
  add column booking_source text not null default 'direct',
  add column booking_group_id uuid,
  add column hold_expires_at timestamptz;

alter table public.reservations
  add constraint reservations_adults_check check (adults between 1 and 50),
  add constraint reservations_children_check check (children between 0 and 50),
  add constraint reservations_notes_check
    check (notes is null
           or (notes = btrim(notes) and char_length(notes) between 1 and 2000)),
  add constraint reservations_booking_source_check
    check (booking_source in
           ('direct', 'walk_in', 'phone', 'ota', 'corporate', 'agency')),
  add constraint reservations_booking_group_fkey
    foreign key (booking_group_id, property_id, organization_id)
    references public.booking_groups (id, property_id, organization_id)
    on delete restrict on update no action;

create index reservations_booking_group_idx
  on public.reservations (booking_group_id)
  where booking_group_id is not null;

comment on column public.reservations.adults is
  'Adults in the party, 1 to 50.';
comment on column public.reservations.children is
  'Children in the party, 0 to 50.';
comment on column public.reservations.notes is
  'What was asked for when the booking was taken. Cleared when its Guest is anonymized (KVKK).';
comment on column public.reservations.booking_source is
  'How the booking reached the desk: direct, walk_in, phone, ota, corporate or agency.';
comment on column public.reservations.booking_group_id is
  'The group this room was taken with, when it was.';
comment on column public.reservations.hold_expires_at is
  'When a requested (quoted) booking lapses. A quote does not hold its Unit; confirming it does (ADR 0071).';

grant insert (adults, children, notes, booking_source, booking_group_id,
              hold_expires_at)
  on public.reservations to ranza_app;

-- ---------------------------------------------------------------------------
-- Confirming a quote
-- ---------------------------------------------------------------------------

create function app.confirm_tentative_reservation(p_reservation_id uuid)
returns table (
  out_organization_id uuid,
  out_property_id uuid,
  out_unit_id uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  booking public.reservations%rowtype;
  today date;
  unit_status text;
  room_id uuid;
  room_status text;
begin
  select reservation.* into booking
    from public.reservations as reservation
   where reservation.id = p_reservation_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(booking.property_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(booking.organization_id, 'front_desk.book') then
    raise exception 'that quote cannot be confirmed'
      using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    2, pg_catalog.hashtext(booking.accommodation_unit_id::text));
  perform pg_catalog.pg_advisory_xact_lock_shared(
    3, pg_catalog.hashtext(booking.property_id::text));

  select reservation.* into booking
    from public.reservations as reservation
   where reservation.id = p_reservation_id
     for update;

  if booking.status <> 'requested' then
    raise exception 'that booking is not a quote'
      using errcode = 'RZB01';
  end if;

  if booking.hold_expires_at <= pg_catalog.now() then
    raise exception 'that quote has lapsed'
      using errcode = 'RZB02';
  end if;

  today := app.property_today(booking.property_id);
  if booking.ends_on is not null and booking.ends_on <= today then
    raise exception 'every night of that quote has passed'
      using errcode = 'RZB04';
  end if;

  select unit.status, unit.parent_id into unit_status, room_id
    from public.accommodation_units as unit
   where unit.id = booking.accommodation_unit_id
     for share;
  if room_id is not null then
    select room.status into room_status
      from public.accommodation_units as room
     where room.id = room_id
       for share;
  end if;
  if unit_status in ('blocked', 'out_of_service')
     or room_status in ('blocked', 'out_of_service') then
    raise exception 'that Accommodation Unit is not in service'
      using errcode = 'RZB05';
  end if;

  if exists (
       select 1
         from public.reservations as promised
        where promised.accommodation_unit_id = booking.accommodation_unit_id
          and promised.status = 'confirmed'
          and promised.id <> booking.id
          and daterange(promised.starts_on, promised.ends_on, '[)')
                && daterange(booking.starts_on, booking.ends_on, '[)'))
     or exists (
       select 1
         from public.stays as other
        where other.accommodation_unit_id = booking.accommodation_unit_id
          and other.status in ('reserved', 'in_house')
          and other.reservation_id is distinct from booking.id
          and app.stay_holds(other.status, other.starts_on, other.ends_on, today)
                && daterange(booking.starts_on, booking.ends_on, '[)')) then
    raise exception 'that Accommodation Unit has been taken since the quote'
      using errcode = 'RZB03';
  end if;

  update public.reservations as reservation
     set status = 'confirmed',
         hold_expires_at = null,
         updated_at = pg_catalog.now()
   where reservation.id = booking.id
     and reservation.status = 'requested';

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    booking.organization_id, app.current_user_id(), 'reservation.quote_confirmed',
    'reservation', booking.id,
    pg_catalog.jsonb_build_object('propertyId', booking.property_id)
  );

  return query
    select booking.organization_id, booking.property_id,
           booking.accommodation_unit_id;
end;
$$;

comment on function app.confirm_tentative_reservation(uuid) is
  'Turns a live quote into a confirmed booking for a caller holding front_desk.book within the front desk''s gates, after asking whether its Unit is still free (ADR 0071).';

revoke execute on function app.confirm_tentative_reservation(uuid) from public;
grant execute on function app.confirm_tentative_reservation(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Letting lapsed quotes go
-- ---------------------------------------------------------------------------

create function app.release_expired_holds(p_property_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  released integer := 0;
  quote record;
begin
  if app.current_user_id() is null
     or not app.can_use_capability(p_property_id, 'front_office', 'front_desk')
     or not exists (
          select 1 from public.properties as property
           where property.id = p_property_id
             and app.has_organization_permission(
                   property.organization_id, 'front_desk.cancel')) then
    raise exception 'quotes cannot be released here'
      using errcode = '42501';
  end if;

  for quote in
    select reservation.id, reservation.organization_id
      from public.reservations as reservation
     where reservation.property_id = p_property_id
       and reservation.status = 'requested'
       and reservation.hold_expires_at <= pg_catalog.now()
     order by reservation.id
       for update
  loop
    update public.reservations as reservation
       set status = 'cancelled',
           updated_at = pg_catalog.now()
     where reservation.id = quote.id;

    insert into audit.records
      (organization_id, actor_id, action, subject_type, subject_id, context)
    values (
      quote.organization_id, app.current_user_id(), 'reservation.quote_lapsed',
      'reservation', quote.id,
      pg_catalog.jsonb_build_object('propertyId', p_property_id)
    );
    released := released + 1;
  end loop;

  return released;
end;
$$;

comment on function app.release_expired_holds(uuid) is
  'Cancels the quotes at a Property whose time has lapsed, for a caller holding front_desk.cancel, and records each (ADR 0071).';

revoke execute on function app.release_expired_holds(uuid) from public;
grant execute on function app.release_expired_holds(uuid) to ranza_app;
