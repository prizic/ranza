-- Reinstating a cancelled or no-show booking (ADR 0068).
--
-- A cancellation is the commonest slip a front desk makes: the wrong row, a
-- Guest who rang back, a no-show who arrived at midnight. Until now it could
-- not be taken back at all, because `reservation_transition_is_drawn` has no
-- arrow out of `cancelled` or `no_show`, and the desk's answer was a new
-- booking with a new reference and none of the history.
--
-- One new arrow, `cancelled`/`no_show` -> `confirmed`, drawn only inside
-- `app.reinstate_reservation()`. The same device as the check-out reversal
-- (20260916015600): a security definer command that asks the five gates and
-- `front_desk.amend` itself, and a trigger that opens the arrow only when the
-- session is running as that function's owner, so a direct update by a request
-- is still refused (23514).
--
-- What the command does and does not do:
--   * It puts the booking back as `confirmed`, whatever it was before it was
--     cancelled. A booking the desk is reinstating is one they intend to
--     honour, and a `requested` booking has no meaning at a desk that books
--     directly (`createReservation` writes `confirmed`).
--   * It does not move the dates, the Unit or the price: a finished row keeps
--     them (`a_finished_row_keeps_its_dates`, `reservation_keeps_its_price`),
--     and reinstating is not amending. A booking whose nights are gone, or
--     whose room is taken, is refused with the reason, and the desk makes a new
--     booking or amends the nights it can.
--   * It does not bring back instalments a cancellation withdrew
--     (`reservations_ending_withdraw_their_instalments`). Money is not
--     resurrected by a status change; Finance sets a plan again.
--
-- Refusals have codes of their own so a desk is told which, and not a
-- constraint's name:
--   RZR01  the reason is not between its bounds (3 to 500, the revision's note)
--   RZR02  the booking is not cancelled or a no-show
--   RZR03  every night of it has passed
--   RZR04  the Unit is promised to another booking or somebody is in it
--   RZR05  the Unit or its room is blocked or out of service

-- ---------------------------------------------------------------------------
-- The revision a reinstatement leaves
-- ---------------------------------------------------------------------------

-- A reinstatement changes nothing the revision's columns describe, so it
-- records the dates, Unit and price as they are on both sides, and carries its
-- reason in the note, which is why a reason is bounded at the note's 500.
alter table public.reservation_changes
  drop constraint reservation_changes_kind_check,
  drop constraint reservation_changes_stay_when_in_house;

alter table public.reservation_changes
  add constraint reservation_changes_kind_check
    check (kind in ('amended', 'departure_changed', 'moved',
                    'arrival_time_changed', 'reinstated')),
  -- A booking not yet arrived has no Stay, and a reinstated one is one.
  add constraint reservation_changes_stay_when_in_house
    check ((kind in ('amended', 'arrival_time_changed', 'reinstated'))
             = (stay_id is null)),
  add constraint reservation_changes_a_reinstatement_has_a_reason
    check (kind <> 'reinstated' or nullif(btrim(note), '') is not null);

-- ---------------------------------------------------------------------------
-- The arrow
-- ---------------------------------------------------------------------------

-- Re-created from the live definition (20260916015600) with one arrow added.
create or replace function app.reservation_transition_is_drawn()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and not (
       (old.status = 'requested'  and new.status in ('confirmed', 'cancelled'))
    or (old.status = 'confirmed'  and new.status in ('checked_in', 'cancelled', 'no_show'))
    or (old.status = 'checked_in' and new.status in ('confirmed', 'checked_out'))
    or (old.status = 'checked_out' and new.status = 'checked_in'
        and app.runs_as_owner_of('app.reverse_check_out(uuid, text)'::regprocedure))
    or (old.status in ('cancelled', 'no_show') and new.status = 'confirmed'
        and app.runs_as_owner_of('app.reinstate_reservation(uuid, text)'::regprocedure))
  ) then
    raise exception 'a Reservation cannot go from % to %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The command
-- ---------------------------------------------------------------------------

-- The arrow names this function, and `regprocedure` resolves it when the
-- trigger runs, not when the trigger is created, so the function may follow.
create function app.reinstate_reservation(p_reservation_id uuid, p_reason text)
returns table (
  out_change_id uuid,
  out_organization_id uuid,
  out_property_id uuid,
  out_unit_id uuid,
  out_from_status text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.reservations%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  today date;
  unit_status text;
  room_id uuid;
  room_status text;
  revision uuid;
begin
  select reservation.* into booking
    from public.reservations as reservation
   where reservation.id = p_reservation_id;

  -- One answer for "no such booking", "out of reach" and "not permitted", as
  -- every command here gives: a refusal is not a way to learn what exists.
  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(booking.property_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(booking.organization_id, 'front_desk.amend') then
    raise exception 'that booking cannot be reinstated'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZR01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    2, pg_catalog.hashtext(booking.accommodation_unit_id::text));
  perform pg_catalog.pg_advisory_xact_lock_shared(
    3, pg_catalog.hashtext(booking.property_id::text));

  -- Read again under the locks: two people pressing the button, or one pressing
  -- it as somebody else books the room, see the state the other left.
  select reservation.* into booking
    from public.reservations as reservation
   where reservation.id = p_reservation_id
     for update;

  if booking.status not in ('cancelled', 'no_show') then
    raise exception 'that booking is not cancelled or a no-show'
      using errcode = 'RZR02';
  end if;

  today := app.property_today(booking.property_id);
  if booking.ends_on is not null and booking.ends_on <= today then
    raise exception 'every night of that booking has passed'
      using errcode = 'RZR03';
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
      using errcode = 'RZR05';
  end if;

  -- Whose nights they now are, said before the exclusion constraint and the
  -- occupancy trigger would refuse the same with a message about a constraint.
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
    raise exception 'that Accommodation Unit has been taken since the cancellation'
      using errcode = 'RZR04';
  end if;

  update public.reservations as reservation
     set status = 'confirmed',
         updated_at = now()
   where reservation.id = booking.id
     and reservation.status in ('cancelled', 'no_show');

  insert into public.reservation_changes (
    organization_id, property_id, reservation_id, stay_id, kind, business_date,
    from_starts_on, to_starts_on, from_ends_on, to_ends_on,
    from_unit_id, to_unit_id,
    from_rate_minor, from_rate_currency, to_rate_minor, to_rate_currency,
    note, changed_by
  )
  values (
    booking.organization_id, booking.property_id, booking.id, null, 'reinstated', today,
    booking.starts_on, booking.starts_on, booking.ends_on, booking.ends_on,
    booking.accommodation_unit_id, booking.accommodation_unit_id,
    booking.nightly_rate_minor, booking.rate_currency,
    booking.nightly_rate_minor, booking.rate_currency,
    explanation, app.current_user_id()
  )
  returning id into revision;

  return query
    select revision, booking.organization_id, booking.property_id,
           booking.accommodation_unit_id, booking.status;
end;
$$;

comment on function app.reinstate_reservation(uuid, text) is
  'Puts a cancelled or no-show booking back as confirmed, for a caller holding front_desk.amend within the front desk''s gates, while its nights are still ahead and its Unit is free, and records the revision (ADR 0068).';

revoke execute on function app.reinstate_reservation(uuid, text) from public;
grant execute on function app.reinstate_reservation(uuid, text) to ranza_app;
