-- Reopening a closed business day (CD-DEF-02, RANZ-90; ADR 0068).
--
-- Hand-written around what Prisma generated for the table and the column.
--
-- A close is final until now: the table is append-only for everybody, the day
-- cannot be opened and the only way to correct what happened on it is to charge
-- or credit today. This lets the most recent closed day be reopened, by the owner
-- or the manager, with a reason, and closed again — without deleting or rewriting
-- anything:
--
--   - the close row stays. It gains reopened_at, once, null to a time, by
--     app.reopen_business_day() and by nothing else;
--   - business_day_reopenings is the append-only record of who and why;
--   - a day is closed "in effect" when it has a close with reopened_at null, and
--     the unique key is now over those: re-closing a reopened day inserts a new
--     close row beside the old one;
--   - every reader of "is this day closed" now asks for a close in effect;
--   - the worker does not close a reopened day again by itself: a person opened
--     it and a person closes it.
--
-- A reopened day's room nights are not taken back. They are charges on Folios,
-- corrected as every charge is, by a reversal; re-closing the day posts the nights
-- that are still missing and no more, because folio_lines_room_night_key allows
-- one room-night line per Folio and day.

-- ---------------------------------------------------------------------------
-- The permission
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key) values
  ('front_desk.reopen_day', 'front_office');

update public.staff_roles
   set permissions = array_append(permissions, 'front_desk.reopen_day'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager')
   and not ('front_desk.reopen_day' = any (permissions));

-- ---------------------------------------------------------------------------
-- A close in effect
-- ---------------------------------------------------------------------------

ALTER TABLE "business_day_closes" ADD COLUMN "reopened_at" TIMESTAMPTZ(6);

DROP INDEX "business_day_closes_property_id_business_date_key";

CREATE UNIQUE INDEX "business_day_closes_effective_day_key"
  ON "business_day_closes"("property_id", "business_date")
  WHERE "reopened_at" IS NULL;

comment on column public.business_day_closes.reopened_at is
  'When this close was undone by app.reopen_business_day(). Null for a close in effect. Set once and never changed; the reopening itself is in business_day_reopenings.';

-- ---------------------------------------------------------------------------
-- Who reopened it, and why
-- ---------------------------------------------------------------------------

CREATE TABLE "business_day_reopenings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "close_id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "reopened_by" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "reopened_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

    CONSTRAINT "business_day_reopenings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "business_day_reopenings_reason_check"
      CHECK (char_length(btrim("reason")) BETWEEN 3 AND 2000)
);

CREATE UNIQUE INDEX "business_day_reopenings_close_id_key"
  ON "business_day_reopenings"("close_id");

CREATE INDEX "business_day_reopenings_property_id_business_date_idx"
  ON "business_day_reopenings"("property_id", "business_date");

ALTER TABLE "business_day_reopenings"
  ADD CONSTRAINT "business_day_reopenings_property_id_organization_id_fkey"
  FOREIGN KEY ("property_id", "organization_id")
  REFERENCES "properties"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "business_day_reopenings"
  ADD CONSTRAINT "business_day_reopenings_close_id_fkey"
  FOREIGN KEY ("close_id") REFERENCES "business_day_closes"("id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "business_day_reopenings"
  ADD CONSTRAINT "business_day_reopenings_reopened_by_fkey"
  FOREIGN KEY ("reopened_by") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE NO ACTION;

comment on table public.business_day_reopenings is
  'One row per reopened business day: who, why and when. Append-only; written by app.reopen_business_day() and by nothing else (CD-DEF-02).';

alter table public.business_day_reopenings enable row level security;
alter table public.business_day_reopenings force row level security;

-- Read by whoever closes or reopens a day. Housekeeping reaches the Property's
-- front_desk capability and does neither, and why a day was reopened is not its
-- to read.
create policy business_day_reopenings_read_front_desk
  on public.business_day_reopenings for select
  to ranza_app
  using (
    app.can_use_capability(property_id, 'front_office', 'front_desk')
    and (app.has_organization_permission(organization_id, 'front_desk.close_day')
         or app.has_organization_permission(organization_id, 'front_desk.reopen_day'))
  );

revoke all on public.business_day_reopenings from public;
grant select on public.business_day_reopenings to ranza_app;

create function app.business_day_reopening_is_never_rewritten()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a business day reopening is never rewritten'
    using errcode = '42501';
end;
$$;

create trigger business_day_reopenings_append_only
  before update or delete or truncate on public.business_day_reopenings
  for each statement execute function app.business_day_reopening_is_never_rewritten();

-- ---------------------------------------------------------------------------
-- A close is rewritten once, and only to say it was reopened
-- ---------------------------------------------------------------------------

drop trigger business_day_closes_append_only on public.business_day_closes;

create trigger business_day_closes_append_only
  before delete or truncate on public.business_day_closes
  for each statement execute function app.business_day_close_is_never_rewritten();

-- Row-level, because it has to read what changed: reopened_at from null to a
-- time, every other column as it was, and inside app.reopen_business_day(). A
-- request, whatever it holds, is refused. As with the arrow back out of a
-- check-out, this guard cannot tell the owner of the function from another
-- session of that role; nothing the application connects as is one.
create function app.business_day_close_is_only_reopened()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if app.runs_as_owner_of('app.reopen_business_day(uuid, date, text)'::regprocedure)
     and old.reopened_at is null
     and new.reopened_at is not null
     and (to_jsonb(new) - 'reopened_at') = (to_jsonb(old) - 'reopened_at') then
    return new;
  end if;
  raise exception 'a business day close is never rewritten'
    using errcode = '42501';
end;
$$;

create trigger business_day_closes_only_reopened
  before update on public.business_day_closes
  for each row execute function app.business_day_close_is_only_reopened();

-- ---------------------------------------------------------------------------
-- The command
-- ---------------------------------------------------------------------------

-- Reopens the most recent day closed in effect at a Property.
--
-- Refused, each with its own answer, when:
--   - the caller may not (any of the five gates or the permission), or the
--     Property is out of reach or does not exist: 42501, one answer;
--   - the reason is not 3 to 2000 characters: RZB01;
--   - the day has no close in effect: RZB02;
--   - a later day is closed: RZB03. Closes are contiguous, so opening one in the
--     middle would leave a closed day after an open one.
--
-- It takes the lock a close takes, exclusively, so a close and a reopening of
-- the same Property serialise. The audit record and the event are the caller's,
-- in the same transaction.
create function app.reopen_business_day(
  p_property_id uuid,
  p_business_date date,
  p_reason text
)
returns table (
  out_organization_id uuid,
  out_close_id uuid,
  out_reopening_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := app.current_user_id();
  property_organization uuid;
  explanation text := btrim(coalesce(p_reason, ''));
  target_close uuid;
  latest date;
  reopening uuid;
begin
  select property.organization_id
    into property_organization
    from public.properties as property
   where property.id = p_property_id;

  if actor is null
     or property_organization is null
     or not app.can_use_capability(p_property_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(property_organization, 'front_desk.reopen_day') then
    raise exception 'that business day cannot be reopened'
      using errcode = '42501';
  end if;

  if char_length(explanation) not between 3 and 2000 then
    raise exception 'a reason must be between 3 and 2000 characters'
      using errcode = 'RZB01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(3, pg_catalog.hashtext(p_property_id::text));

  select close.id
    into target_close
    from public.business_day_closes as close
   where close.property_id = p_property_id
     and close.business_date = p_business_date
     and close.reopened_at is null;

  if target_close is null then
    raise exception 'business day % is not closed at this Property', p_business_date
      using errcode = 'RZB02';
  end if;

  select max(close.business_date)
    into latest
    from public.business_day_closes as close
   where close.property_id = p_property_id
     and close.reopened_at is null;

  if p_business_date <> latest then
    raise exception 'only the most recent closed day, %, can be reopened', latest
      using errcode = 'RZB03';
  end if;

  insert into public.business_day_reopenings
    (organization_id, property_id, close_id, business_date, reopened_by, reason)
  values
    (property_organization, p_property_id, target_close, p_business_date, actor, explanation)
  returning id into reopening;

  update public.business_day_closes
     set reopened_at = now()
   where id = target_close;

  return query select property_organization, target_close, reopening;
end;
$$;

comment on function app.reopen_business_day(uuid, date, text) is
  'Reopens the most recent day closed in effect at a Property, with a reason, for front_desk.reopen_day (CD-DEF-02, ADR 0068). The close row stays; the reopening is recorded.';

revoke execute on function app.reopen_business_day(uuid, date, text) from public;
grant execute on function app.reopen_business_day(uuid, date, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Every reader of "is this day closed" asks for a close in effect
-- ---------------------------------------------------------------------------

-- Each of these is the live definition with one predicate added to every read of
-- business_day_closes: close.reopened_at is null. properties_due_for_close()
-- additionally leaves a reopened day alone until a person closes it again.
-- close_business_day_automatically() only inserts, and a duplicate of a close in
-- effect still raises the unique violation it always did.

-- app.business_day_close_is_stamped(): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.business_day_close_is_stamped()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  actor uuid := app.current_user_id();
  today date;
  first_closed date;
  last_closed date;
  nights record;
begin
  if actor is not null then
    if not app.can_use_capability(new.property_id, 'front_office', 'front_desk') then
      raise exception 'that business day cannot be closed'
        using errcode = '42501';
    end if;
  elsif app.worker_organization_id() is distinct from new.organization_id then
    raise exception 'that business day cannot be closed'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(3, hashtext(new.property_id::text));

  today := app.property_today(new.property_id);
  if new.business_date >= today then
    raise exception 'business day % has not ended at this Property', new.business_date
      using errcode = '55000';
  end if;

  select min(close.business_date), max(close.business_date)
    into first_closed, last_closed
    from public.business_day_closes as close
   where close.reopened_at is null
       and close.property_id = new.property_id;

  -- Closes are contiguous from the first, so a day between the first and the
  -- last is already closed. That is said here, with the unique key's own 23505,
  -- rather than left to the key: a check constraint is evaluated before a unique
  -- index, so a closed day with items open and no reason would otherwise answer
  -- "needs a reason" to somebody whose day is simply done.
  if new.business_date between first_closed and last_closed then
    raise exception 'business day % is already closed at this Property', new.business_date
      using errcode = '23505';
  elsif last_closed is null then
    if new.business_date <> today - 1 then
      raise exception 'the first close at a Property is the day before today, %', today - 1
        using errcode = '55000';
    end if;
  elsif new.business_date > last_closed + 1 then
    raise exception 'business day % waits for % to be closed',
      new.business_date, last_closed + 1
      using errcode = '55000';
  elsif new.business_date < first_closed then
    raise exception 'business day % is before the first close at this Property, %',
      new.business_date, first_closed
      using errcode = '55000';
  end if;

  new.closed_by := actor;
  new.closed_by_job := case
    when actor is null then nullif(current_setting('app.worker_job', true), '')
  end;

  -- The day's room nights, posted before anything is counted and inside this
  -- insert, so a hand close and the worker's post the same way and a second
  -- closer, refused above, posts nothing (ADR 0038). The totals are every
  -- room night dated this day, whoever posted it: a check-out may have charged
  -- a departing Guest's last night before the close reached it.
  select * into nights
    from app.post_room_nights(new.property_id, new.business_date);
  new.room_nights_posted := nights.posted;
  new.room_revenue_minor := nights.revenue;
  new.room_revenue_currency := nights.currency;
  new.room_nights_unposted := nights.unposted;
  new.unposted := nights.unposted_list;

  -- Arrived: began that day and was not withdrawn. Departed: left that day.
  -- A night: began that day or before, and was still in house that night — in
  -- house now, or departed after it. A Guest past their departure is a night,
  -- because they were in the room.
  select count(*) filter (where stay.starts_on = new.business_date),
         count(*) filter (where stay.status = 'departed'
                            and stay.ends_on = new.business_date),
         count(*) filter (where stay.starts_on <= new.business_date
                            and (stay.status = 'in_house'
                                 or stay.ends_on > new.business_date))
    into new.arrived, new.departed, new.nights_occupied
    from public.stays as stay
   where stay.property_id = new.property_id
     and stay.status in ('in_house', 'departed');

  -- Reported and never blocking: nothing can take a payment yet (ADR 0030).
  select count(*)
    into new.folios_left_open
    from public.folios as folio
    join public.stays as stay on stay.id = folio.stay_id
   where folio.property_id = new.property_id
     and folio.status = 'open'
     and stay.status = 'departed'
     and stay.ends_on <= new.business_date;

  -- What was left open: a booking whose first night has come and nobody
  -- arrived, requested or confirmed; and a Guest in house past their
  -- departure. An open-ended Stay is never open.
  select coalesce(
           jsonb_agg(open_item.item order by open_item.item ->> 'kind',
                                             open_item.item::text),
           '[]'::jsonb)
    into new.exceptions
    from (
      select jsonb_build_object('kind', 'not_arrived',
                                'reservationId', reservation.id) as item
        from public.reservations as reservation
       where reservation.property_id = new.property_id
         and reservation.status in ('requested', 'confirmed')
         and reservation.starts_on <= new.business_date
      union all
      select jsonb_build_object('kind', 'not_departed', 'stayId', stay.id)
        from public.stays as stay
       where stay.property_id = new.property_id
         and stay.status = 'in_house'
         and stay.ends_on <= new.business_date
    ) as open_item;

  return new;
end;
$function$;

-- app.post_room_nights(uuid,date): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.post_room_nights(target_property_id uuid, target_business_date date)
 RETURNS TABLE(posted integer, revenue bigint, currency text, unposted integer, unposted_list jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := app.current_user_id();
  property_organization uuid;
  stay_key integer;
begin
  select property.organization_id into property_organization
    from public.properties as property
   where property.id = target_property_id;

  if actor is not null then
    if property_organization is null
       or not app.can_use_capability(target_property_id, 'front_office', 'front_desk')
       or not app.has_organization_permission(property_organization, 'front_desk.close_day') then
      raise exception 'those room nights cannot be posted'
        using errcode = '42501';
    end if;
  elsif property_organization is null
        or app.worker_organization_id() is distinct from property_organization then
    raise exception 'those room nights cannot be posted'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(3, hashtext(target_property_id::text));

  if target_business_date >= app.property_today(target_property_id) then
    raise exception 'business day % has not ended at this Property', target_business_date
      using errcode = '55000';
  end if;

  if exists (
    select 1 from public.business_day_closes as close
     where close.reopened_at is null
       and close.property_id = target_property_id
       and close.business_date = target_business_date
  ) then
    raise exception 'business day % is closed at this Property', target_business_date
      using errcode = 'RZ001';
  end if;

  for stay_key in
    select distinct hashtext(due.stay_id::text)
      from app.room_nights_due(target_property_id, target_business_date,
                               target_business_date) as due
     where due.reason is null
     order by 1
  loop
    perform pg_advisory_xact_lock(1, stay_key);
  end loop;

  insert into public.folio_lines
    (organization_id, property_id, folio_id, line_type, description,
     amount_minor, source, business_date)
  select property_organization, target_property_id, due.folio_id, 'charge',
         'Room night', due.amount_minor, 'room_night', due.business_date
    from app.room_nights_due(target_property_id, target_business_date,
                             target_business_date) as due
   where due.reason is null
  on conflict (folio_id, business_date) where source = 'room_night'
  do nothing;

  return query
  select (select count(*)::integer
            from public.folio_lines as line
           where line.property_id = target_property_id
             and line.source = 'room_night'
             and line.business_date = target_business_date),
         (select coalesce(sum(line.amount_minor), 0)::bigint
            from public.folio_lines as line
           where line.property_id = target_property_id
             and line.source = 'room_night'
             and line.business_date = target_business_date),
         (select trim(max(folio.currency))
            from public.folio_lines as line
            join public.folios as folio on folio.id = line.folio_id
           where line.property_id = target_property_id
             and line.source = 'room_night'
             and line.business_date = target_business_date),
         missed.nights,
         missed.list
    from (
      select count(*)::integer as nights,
             coalesce(jsonb_agg(jsonb_build_object('stayId', due.stay_id,
                                                   'reason', due.reason)
                                order by due.stay_id), '[]'::jsonb) as list
        from app.room_nights_due(target_property_id, target_business_date,
                                 target_business_date) as due
       where due.reason is not null
         and due.reason <> 'already_posted'
    ) as missed;
end;
$function$;

-- app.post_room_nights_for_departure(uuid): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.post_room_nights_for_departure(target_stay_id uuid)
 RETURNS TABLE(posted integer, amount bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  stay_property uuid;
  stay_organization uuid;
  stay_began date;
  today date;
  first_closed date;
  last_closed date;
begin
  select stay.property_id, stay.organization_id, stay.starts_on
    into stay_property, stay_organization, stay_began
    from public.stays as stay
   where stay.id = target_stay_id
     and stay.status = 'in_house';

  if stay_property is null
     or app.current_user_id() is null
     or not app.can_use_capability(stay_property, 'front_office', 'front_desk')
     or not app.has_organization_permission(stay_organization, 'front_desk.check_out') then
    raise exception 'those room nights cannot be posted'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock_shared(3, hashtext(stay_property::text));
  perform pg_advisory_xact_lock(1, hashtext(target_stay_id::text));

  today := app.property_today(stay_property);
  select min(close.business_date), max(close.business_date)
    into first_closed, last_closed
    from public.business_day_closes as close
   where close.reopened_at is null
       and close.property_id = stay_property;

  return query
  with charged as (
    insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description,
       amount_minor, source, business_date)
    select stay_organization, stay_property, due.folio_id, 'charge',
           'Room night', due.amount_minor, 'room_night', due.business_date
      from app.room_nights_due(stay_property, stay_began, today - 1,
                               target_stay_id) as due
     where due.reason is null
       and (first_closed is null
            or due.business_date not between first_closed and last_closed)
    on conflict (folio_id, business_date) where source = 'room_night'
    do nothing
    returning folio_lines.amount_minor
  )
  select count(*)::integer, coalesce(sum(charged.amount_minor), 0)::bigint
    from charged;
end;
$function$;

-- app.properties_due_for_close(): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.properties_due_for_close()
 RETURNS TABLE(organization_id uuid, property_id uuid, business_date date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select property.organization_id, property.id, due.day
    from public.properties as property
    cross join lateral (
      select app.property_today(property.id) as today
    ) as clock
    cross join lateral (
      select max(close.business_date) as last
        from public.business_day_closes as close
       where close.reopened_at is null
       and close.property_id = property.id
    ) as history
    cross join lateral (
      select coalesce(history.last + 1, clock.today - 1) as day
    ) as due
   where property.status = 'active'
     and due.day < clock.today
     and app.capability_is_available(property.id, 'front_office', 'front_desk')
     -- A day somebody reopened stays open until somebody closes it again: the
     -- worker closing it a minute later would undo the reopening (ADR 0068).
     and not exists (
       select 1
         from public.business_day_closes as reopened
        where reopened.property_id = property.id
          and reopened.reopened_at is not null
          and not exists (
            select 1
              from public.business_day_closes as effective
             where effective.property_id = reopened.property_id
               and effective.business_date = reopened.business_date
               and effective.reopened_at is null
          )
     );
$function$;

-- app.properties_keep_today_after_the_last_close(): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.properties_keep_today_after_the_last_close()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform pg_advisory_xact_lock(3, hashtext(new.id::text));
  if not app.is_valid_timezone(new.timezone) then
    return new;
  end if;
  if app.business_date(now(), new.timezone, new.business_date_cutoff)
     <= (select max(close.business_date)
           from public.business_day_closes as close
          where close.reopened_at is null
       and close.property_id = new.id) then
    raise exception 'this change would make today a business day that is already closed'
      using errcode = 'RZ001';
  end if;
  return new;
end;
$function$;

-- app.reservations_keep_closed_days(): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.reservations_keep_closed_days()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(
    3, pg_catalog.hashtext(new.property_id::text)
  );
  if exists (
    select 1
      from public.business_day_closes as close
     where close.reopened_at is null
       and close.property_id = new.property_id
       and close.business_date >= new.starts_on
  ) then
    raise exception 'business day % is closed at this Property', new.starts_on
      using errcode = 'RZ001';
  end if;
  return new;
end;
$function$;

-- app.room_night_is_dated_on_an_ended_open_day(): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.room_night_is_dated_on_an_ended_open_day()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.source is distinct from 'room_night' then
    return new;
  end if;

  perform pg_advisory_xact_lock_shared(3, hashtext(new.property_id::text));

  if new.business_date >= app.property_today(new.property_id) then
    raise exception 'a room night is charged only for a day that has ended'
      using errcode = '55000';
  end if;

  if exists (
    select 1
      from public.business_day_closes as close
     where close.reopened_at is null
       and close.property_id = new.property_id
       and close.business_date = new.business_date
  ) then
    raise exception 'business day % is closed at this Property', new.business_date
      using errcode = 'RZ001';
  end if;

  return new;
end;
$function$;

-- app.stays_keep_closed_days(): 1 read(s) now ask for a close in effect.
CREATE OR REPLACE FUNCTION app.stays_keep_closed_days()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
     where close.reopened_at is null
       and close.property_id = new.property_id
       and close.business_date >= dated
  ) then
    raise exception 'business day % is closed at this Property', dated
      using errcode = 'RZ001';
  end if;
  return new;
end;
$function$;
