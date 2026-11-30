-- A check-out made in error can be reversed (CO-DIFF-06, PRE-07, CO-S3-*, ADR 0068).
--
-- Hand-written from the table down; Prisma's part is the new table, which
-- prisma/schema.prisma mirrors.
--
-- Until now nothing undid a check-out: a Stay "does not come back in house" was
-- an assertion in front_desk_permissions.test.sql. Three things are needed, and
-- each is a decision this migration makes:
--
--   1. A record of what a Stay was before it changed. A check-out overwrites
--      ends_on with the day the Guest left, so the planned departure is gone
--      the moment the Stay departs; restoring it needs it kept. stay_status_history
--      is that record: one row per status change, never changed or removed.
--
--   2. A permission nobody holds by accident. front_desk.reverse_check_out is the
--      owner's and the manager's, not the desk's and not housekeeping's. A
--      check-out is the fact most things react to (a final bill, a housekeeping
--      task); taking it back is a decision with that weight.
--
--   3. One way back, and only one. Four triggers draw which moves exist and
--      which dates a finished row keeps; the arrow from departed back to
--      in_house is drawn only for code running as the owner of
--      app.reverse_check_out(). stays_update_front_desk lets any holder of
--      front_desk.check_out UPDATE a Stay, so a redrawn arrow alone would hand
--      every desk an undo that writes no reason and no audit record. The guard
--      is `current_user`: inside a security definer function it is the function's
--      owner, and for a request it is ranza_app. No role is named and nothing a
--      request can set decides it (a GUC would be, which is why none is used).
--
-- SQLSTATEs, Ranza's own class (see 20260916005000), read by the application:
--   RZU01  the reason is missing or outside its bounds
--   RZU02  the Unit has been taken since: a Stay or a booking holds those nights
--   RZU03  the Folio was closed after the check-out, so it is not this
--          check-out's to reopen
--   RZU04  the Stay is not departed, or its planned departure is not known
--   RZ001  the business day of the departure is closed (20260916005000)
--   42501  not permitted, out of reach, or does not exist: one answer

-- ---------------------------------------------------------------------------
-- The permission
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key) values
  ('front_desk.reverse_check_out', 'front_office');

update public.staff_roles
   set permissions = array_append(permissions, 'front_desk.reverse_check_out'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager')
   and not ('front_desk.reverse_check_out' = any (permissions));

-- ---------------------------------------------------------------------------
-- Who is running
-- ---------------------------------------------------------------------------

-- Whether the code now running is running as the owner of the function named.
-- Security invoker on purpose: a security definer function would answer for its
-- own owner every time.
create function app.runs_as_owner_of(target regprocedure)
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user = (
    select pg_catalog.pg_get_userbyid(function.proowner)
      from pg_catalog.pg_proc as function
     where function.oid = target
  );
$$;

comment on function app.runs_as_owner_of(regprocedure) is
  'True inside a security definer function owned by the owner of the one named, false for a request. How a trigger tells a sanctioned command from a direct update (ADR 0068).';

-- ---------------------------------------------------------------------------
-- What a Stay was
-- ---------------------------------------------------------------------------

create table public.stay_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  stay_id uuid not null,
  from_status text not null,
  to_status text not null,
  -- The planned departure before the change, and the one after. A check-out
  -- writes the day the Guest left over the first, so the first is only here.
  ends_on_before date,
  ends_on_after date,
  changed_by uuid references public.users (id) on delete restrict,
  reason text,
  created_at timestamptz not null default now(),
  constraint stay_status_history_stay_id_property_id_organization_id_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id)
    on delete restrict,
  constraint stay_status_history_moves check (from_status <> to_status),
  constraint stay_status_history_reason_check
    check (reason is null or (char_length(btrim(reason)) between 3 and 2000))
);

create index stay_status_history_stay_idx
  on public.stay_status_history (stay_id, created_at desc, id desc);

comment on table public.stay_status_history is
  'One row per change of a Stay''s status, with the planned departure before and after it. Append-only: what a Stay was is read from here to undo a check-out (CO-DIFF-06, PRE-07).';

alter table public.stay_status_history enable row level security;
alter table public.stay_status_history force row level security;

-- Read by the people who work the desk of the Property, which is who a reversal
-- is offered to: whoever can check in, check out or reverse. Housekeeping reaches
-- the Property and does none of those, and the reason a Stay went back is not
-- its to read. Written by nobody directly: the trigger below is the only writer.
create policy stay_status_history_read_front_desk
  on public.stay_status_history for select
  to ranza_app
  using (
    app.can_use_capability(property_id, 'front_office', 'front_desk')
    and (app.has_organization_permission(organization_id, 'front_desk.check_in')
         or app.has_organization_permission(organization_id, 'front_desk.check_out')
         or app.has_organization_permission(organization_id, 'front_desk.reverse_check_out'))
  );

revoke all on public.stay_status_history from public;
grant select on public.stay_status_history to ranza_app;

create function app.stay_status_history_is_never_rewritten()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'the history of a Stay''s status is never rewritten'
    using errcode = '42501';
end;
$$;

create trigger stay_status_history_append_only
  before update or delete or truncate on public.stay_status_history
  for each statement execute function app.stay_status_history_is_never_rewritten();

-- The one writer. After the change, so a change the other triggers refuse
-- leaves nothing behind; security definer, because a request has no insert
-- grant on the table. The reason, when there is one, is carried by a
-- transaction-local setting that app.reverse_check_out() sets: it is a note on
-- the row and decides nothing, and the audit record keeps the authoritative copy.
create function app.stay_status_is_recorded()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  noted text := nullif(pg_catalog.btrim(pg_catalog.current_setting('app.stay_status_reason', true)), '');
begin
  insert into public.stay_status_history
    (organization_id, property_id, stay_id, from_status, to_status,
     ends_on_before, ends_on_after, changed_by, reason)
  values
    (new.organization_id, new.property_id, new.id, old.status, new.status,
     old.ends_on, new.ends_on, app.current_user_id(),
     case when noted is not null and pg_catalog.char_length(noted) between 3 and 2000
          then noted end);
  return null;
end;
$$;

create trigger stays_record_their_status_history
  after update of status on public.stays
  for each row
  when (old.status is distinct from new.status)
  execute function app.stay_status_is_recorded();

-- ---------------------------------------------------------------------------
-- The arrow back, drawn for one function
-- ---------------------------------------------------------------------------

-- Each body below is the live one (read with pg_get_functiondef) with one
-- clause added, so a change made since the migration that created it is kept.

create or replace function app.stay_transition_is_drawn()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and not (
       (old.status = 'reserved' and new.status in ('in_house', 'cancelled'))
    or (old.status = 'in_house' and new.status in ('departed', 'cancelled'))
    or (old.status = 'departed' and new.status = 'in_house'
        and app.runs_as_owner_of('app.reverse_check_out(uuid, text)'::regprocedure))
  ) then
    raise exception 'a Stay cannot go from % to %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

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
  ) then
    raise exception 'a Reservation cannot go from % to %', old.status, new.status
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- A Stay that comes back in house has no departure stamp.
create or replace function app.stay_departure_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.departed_at := case
      when new.status = 'departed' then coalesce(new.departed_at, now())
    end;
  elsif new.status = 'departed' and old.status <> 'departed' then
    new.departed_at := now();
  elsif old.status = 'departed' and new.status = 'in_house' then
    new.departed_at := null;
  else
    new.departed_at := old.departed_at;
  end if;
  return new;
end;
$$;

-- A finished row keeps its dates, except the departed Stay that is coming back:
-- its ends_on is the planned one again.
create or replace function app.a_finished_row_keeps_its_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (old.starts_on, old.ends_on, old.accommodation_unit_id)
       is not distinct from (new.starts_on, new.ends_on, new.accommodation_unit_id) then
    return new;
  end if;

  if tg_table_name = 'stays' and old.status = 'departed' and new.status = 'in_house'
     and app.runs_as_owner_of('app.reverse_check_out(uuid, text)'::regprocedure) then
    return new;
  end if;

  if (tg_table_name = 'reservations' and old.status in ('checked_out', 'cancelled', 'no_show'))
     or (tg_table_name = 'stays' and old.status in ('departed', 'cancelled')) then
    raise exception 'a finished % keeps its dates and Unit', tg_table_name
      using errcode = '23514';
  end if;

  return new;
end;
$$;

-- A Stay is dated by the day it changed. Going back in house is dated by the
-- departure it takes back: the first branch below. It used to fall to
-- `new.status = 'in_house'`, which dates a move by starts_on — and any Guest
-- who had stayed a night across a closed day would have been refused for a day
-- the reversal does not touch.
create or replace function app.stays_keep_closed_days()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  dated date;
begin
  if tg_op = 'INSERT' then
    dated := new.starts_on;
  else
    if new.status is distinct from old.status then
      dated := case
        when old.status = 'departed' and new.status = 'in_house' then old.ends_on
        when new.status = 'in_house' then new.starts_on
        when new.status = 'departed' then new.ends_on
        when old.status = 'in_house' and new.status = 'cancelled' then old.starts_on
        when old.status = 'departed' then old.ends_on
      end;
    end if;
    -- least() skips nulls, so each of these only ever narrows the date.
    if new.starts_on is distinct from old.starts_on then
      dated := least(dated, old.starts_on, new.starts_on);
    end if;
    if old.status = 'departed' and new.status = 'departed'
       and new.ends_on is distinct from old.ends_on then
      dated := least(dated, old.ends_on, new.ends_on);
    end if;
  end if;

  if dated is null then
    return new;
  end if;

  perform pg_advisory_xact_lock_shared(3, hashtext(new.property_id::text));
  if exists (
    select 1
      from public.business_day_closes as close
     where close.property_id = new.property_id
       and close.business_date >= dated
  ) then
    raise exception 'business day % is closed at this Property', dated
      using errcode = 'RZ001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The command
-- ---------------------------------------------------------------------------

-- Reverses a check-out, whole or not at all: the Stay comes back in house on its
-- planned departure, its Reservation checked in again, and the Folio the
-- check-out closed open again. It returns what it did so the caller can record
-- it; the audit record and the event are the caller's, in the same transaction.
--
-- Refused, each with its own answer, when:
--   - the caller may not (any of the five gates, or the permission), cannot see
--     the Stay, or there is none: 42501, one answer for all of them;
--   - the reason is not 3 to 2000 characters: RZU01;
--   - the Stay is not departed, or neither its history nor its booking say when
--     it was to leave: RZU04;
--   - the day it left on is closed: RZ001, from stays_keep_closed_days, which
--     dates this move by the departure it takes back and is the one place that
--     knows what a closed day is;
--   - somebody else is now in that Unit, or the Unit is promised to another
--     booking over the nights the Guest would hold: RZU02;
--   - the Folio was closed by somebody after the check-out: RZU03. The check-out
--     closed it in its own transaction (closed_at is the departure's own
--     timestamp); one closed later was closed by a decision of finance's, and
--     this reversal does not undo that.
--
-- The Stay's locks are taken in the order every other command takes them: the
-- Unit's (2), then the Property's business day, shared (3), then the Stay's (1)
-- (ADR 0038), so none of them waits on this for a lock this holds.
create function app.reverse_check_out(p_stay_id uuid, p_reason text)
returns table (
  out_reservation_id uuid,
  out_organization_id uuid,
  out_property_id uuid,
  out_unit_id uuid,
  out_folio_id uuid,
  out_folio_reopened boolean,
  out_departed_on date,
  out_restored_ends_on date
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  stay record;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  today date;
  prior_ends_on date;
  hold daterange;
  folio_id uuid;
  folio_status text;
  folio_closed_at timestamptz;
  reopened boolean := false;
begin
  select s.* into stay from public.stays as s where s.id = p_stay_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(stay.property_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(stay.organization_id, 'front_desk.reverse_check_out') then
    raise exception 'that check-out cannot be reversed'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 2000 then
    raise exception 'a reason must be between 3 and 2000 characters'
      using errcode = 'RZU01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    2, pg_catalog.hashtext(stay.accommodation_unit_id::text));
  perform pg_catalog.pg_advisory_xact_lock_shared(
    3, pg_catalog.hashtext(stay.property_id::text));
  perform pg_catalog.pg_advisory_xact_lock(
    1, pg_catalog.hashtext(p_stay_id::text));

  -- Read again under the lock: a second reversal that waited for the first
  -- finds the Stay in house and is refused, so two people pressing the button
  -- make one reversal.
  select s.* into stay from public.stays as s where s.id = p_stay_id;
  if stay.status <> 'departed' then
    raise exception 'that Stay has not departed'
      using errcode = 'RZU04';
  end if;

  -- The planned departure: what the last check-out overwrote, from the history;
  -- or, for a Stay that departed before the history existed, the booking's,
  -- which a check-out leaves as it was. A guest is always leaving on a day, so
  -- a guest's Stay with neither is refused rather than restored open-ended.
  select history.ends_on_before into prior_ends_on
    from public.stay_status_history as history
   where history.stay_id = p_stay_id
     and history.to_status = 'departed'
   order by history.created_at desc, history.id desc
   limit 1;

  if not found then
    select reservation.ends_on into prior_ends_on
      from public.reservations as reservation
     where reservation.id = stay.reservation_id;
    if prior_ends_on is null and stay.stay_type = 'guest' then
      raise exception 'when that Stay was to leave is not known'
        using errcode = 'RZU04';
    end if;
  end if;

  today := app.property_today(stay.property_id);
  hold := app.stay_holds('in_house', stay.starts_on, prior_ends_on, today);

  -- The nights the Guest would hold, against anything that now holds them. The
  -- exclusion constraint and the occupancy trigger would refuse the same, but
  -- with a message about a constraint; this says whose nights they are.
  if exists (
       select 1
         from public.stays as other
        where other.accommodation_unit_id = stay.accommodation_unit_id
          and other.id <> stay.id
          and other.status in ('reserved', 'in_house')
          and app.stay_holds(other.status, other.starts_on, other.ends_on, today) && hold)
     or exists (
       select 1
         from public.reservations as promised
        where promised.accommodation_unit_id = stay.accommodation_unit_id
          and promised.status = 'confirmed'
          and promised.id is distinct from stay.reservation_id
          and daterange(promised.starts_on, promised.ends_on, '[)')
                && (hold * daterange(today, null, '[)'))) then
    raise exception 'that Accommodation Unit has been taken since the check-out'
      using errcode = 'RZU02';
  end if;

  select f.id, f.status, f.closed_at into folio_id, folio_status, folio_closed_at
    from public.folios as f
   where f.stay_id = p_stay_id
   order by f.created_at desc, f.id desc
   limit 1;

  if folio_status = 'closed' and folio_closed_at is distinct from stay.departed_at then
    raise exception 'that Folio was closed after the check-out'
      using errcode = 'RZU03';
  end if;

  perform pg_catalog.set_config('app.stay_status_reason', explanation, true);

  update public.stays as s
     set status = 'in_house',
         ends_on = prior_ends_on,
         updated_at = now()
   where s.id = p_stay_id
     and s.status = 'departed';

  perform pg_catalog.set_config('app.stay_status_reason', '', true);

  if stay.reservation_id is not null then
    update public.reservations as r
       set status = 'checked_in',
           updated_at = now()
     where r.id = stay.reservation_id
       and r.status = 'checked_out';
    if not found then
      raise exception 'that Stay''s Reservation is not checked out'
        using errcode = 'RZU04';
    end if;
  end if;

  if folio_status = 'closed' then
    update public.folios as f
       set status = 'open',
           closed_at = null,
           updated_at = now()
     where f.id = folio_id
       and f.status = 'closed';
    reopened := true;
  end if;

  return query select stay.reservation_id, stay.organization_id, stay.property_id,
                      stay.accommodation_unit_id, folio_id, reopened,
                      stay.ends_on, prior_ends_on;
end;
$$;

comment on function app.reverse_check_out(uuid, text) is
  'Takes a check-out back: the Stay in house on its planned departure, its Reservation checked in, the Folio the check-out closed open again. Needs front_desk.reverse_check_out and the five gates; refuses a closed day, a Unit taken since, and a Folio closed later (CO-DIFF-06, ADR 0068).';

revoke execute on function app.reverse_check_out(uuid, text) from public;
grant execute on function app.reverse_check_out(uuid, text) to ranza_app;
