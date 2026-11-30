-- AlterTable
ALTER TABLE "maintenance_requests" ADD COLUMN     "scheduled_due_date" DATE,
ADD COLUMN     "source_service_request_id" UUID,
ADD COLUMN     "vendor_id" UUID,
ALTER COLUMN "reported_by" DROP NOT NULL;

-- CreateTable
CREATE TABLE "maintenance_vendors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "trade" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "note" TEXT,
    "retired_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_parts_used" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" TEXT,
    "recorded_by" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_parts_used_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_vendors_id_property_id_organization_id_key" ON "maintenance_vendors"("id", "property_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_vendors_property_id_name_key" ON "maintenance_vendors"("property_id", "name");

-- CreateIndex
CREATE INDEX "maintenance_parts_used_request_idx" ON "maintenance_parts_used"("request_id");

-- CreateIndex
CREATE INDEX "maintenance_requests_vendor_idx" ON "maintenance_requests"("vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_requests_one_per_due_date" ON "maintenance_requests"("equipment_id", "scheduled_due_date");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_requests_one_open_escalation" ON "maintenance_requests"("source_service_request_id") WHERE ((source_service_request_id IS NOT NULL) AND (status <> 'cancelled'::text));

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_vendor_fkey" FOREIGN KEY ("vendor_id", "property_id", "organization_id") REFERENCES "maintenance_vendors"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_service_request_fkey" FOREIGN KEY ("source_service_request_id", "property_id", "organization_id") REFERENCES "service_requests"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "maintenance_vendors" ADD CONSTRAINT "maintenance_vendors_property_id_organization_id_fkey" FOREIGN KEY ("property_id", "organization_id") REFERENCES "properties"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "maintenance_parts_used" ADD CONSTRAINT "maintenance_parts_used_request_fkey" FOREIGN KEY ("request_id", "property_id", "organization_id") REFERENCES "maintenance_requests"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- ---------------------------------------------------------------------------
-- Hand-written from here down (MT-DEF-12, Blueprint 5.13, ADR 0073 Proposed)
-- ---------------------------------------------------------------------------

-- A fault reaches maintenance by five doors and two of them were missing:
--
--   manual         a Staff Member reported it on the board
--   portal         a Resident reported it (018500)
--   guest_service  a service request a Guest or Resident made was raised to a
--                  work order, here
--   housekeeping   somebody turning a room found it broken, here
--   preventive     the plan said the service was due, here, raised by the worker
--
-- and the board gains a list of vendors to send the work to, and a record of the
-- parts fitted. Nothing here moves money: a part has no price, because what a
-- repair cost is already recorded once, on the work order, and a second figure
-- would be a second truth.
--
-- SQLSTATE class RZM, Ranza's own for maintenance:
--   RZM01 the service request cannot be raised to a work order (closed, or
--         already raised)
--   RZM02 there is no room to send the work to
--   RZM03 a part cannot be recorded on that work order

alter table public.maintenance_requests
  add constraint maintenance_requests_reporter_check
    check (reported_by is not null or source_type = 'preventive'),
  add constraint maintenance_requests_escalation_check
    check (source_service_request_id is null or source_type = 'guest_service'),
  add constraint maintenance_requests_due_date_check
    check (scheduled_due_date is null or source_type = 'preventive');

alter table public.maintenance_vendors
  add constraint maintenance_vendors_name_check
    check (char_length(btrim(name)) between 1 and 120),
  add constraint maintenance_vendors_trade_check
    check (trade is null or char_length(btrim(trade)) between 1 and 80),
  add constraint maintenance_vendors_phone_check
    check (phone is null or char_length(btrim(phone)) between 1 and 40),
  add constraint maintenance_vendors_email_check
    check (email is null
           or (email = lower(btrim(email))
               and char_length(email) between 3 and 254
               and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add constraint maintenance_vendors_note_check
    check (note is null or char_length(note) <= 500);

alter table public.maintenance_parts_used
  add constraint maintenance_parts_used_name_check
    check (char_length(btrim(name)) between 1 and 120),
  add constraint maintenance_parts_used_quantity_check
    check (quantity between 1 and 10000),
  add constraint maintenance_parts_used_note_check
    check (note is null or char_length(note) <= 300);

-- ---------------------------------------------------------------------------
-- Vendors
-- ---------------------------------------------------------------------------

alter table public.maintenance_vendors enable row level security;
alter table public.maintenance_vendors force row level security;

create policy maintenance_vendors_read_manage on public.maintenance_vendors
  for select
  using (app.can_use_capability(property_id, 'maintenance', 'maintenance')
         and app.has_organization_permission(organization_id, 'maintenance.manage'));

create policy maintenance_vendors_insert_manage on public.maintenance_vendors
  for insert
  with check (app.can_use_capability(property_id, 'maintenance', 'maintenance')
              and app.has_organization_permission(organization_id, 'maintenance.manage'));

create policy maintenance_vendors_update_manage on public.maintenance_vendors
  for update
  using (app.can_use_capability(property_id, 'maintenance', 'maintenance')
         and app.has_organization_permission(organization_id, 'maintenance.manage'))
  with check (app.can_use_capability(property_id, 'maintenance', 'maintenance')
              and app.has_organization_permission(organization_id, 'maintenance.manage'));

grant select on public.maintenance_vendors to ranza_app;
grant insert (organization_id, property_id, name, trade, phone, email, note, retired_at)
  on public.maintenance_vendors to ranza_app;
grant update (name, trade, phone, email, note, retired_at)
  on public.maintenance_vendors to ranza_app;

create function app.maintenance_vendor_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
begin
  if tg_op = 'INSERT' then
    if acting is null then
      raise exception 'adding a vendor requires an acting Staff Member'
        using errcode = '42501';
    end if;
    new.created_by := acting;
    new.created_at := now();
    if new.retired_at is not null then
      new.retired_at := now();
    end if;
  elsif new.retired_at is not null and old.retired_at is null then
    new.retired_at := now();
  elsif new.retired_at is not null then
    new.retired_at := old.retired_at;
  end if;

  new.name := btrim(new.name);
  new.email := nullif(lower(btrim(new.email)), '');
  new.trade := nullif(btrim(new.trade), '');
  new.phone := nullif(btrim(new.phone), '');
  new.updated_at := now();
  return new;
end;
$$;

create trigger maintenance_vendors_stamped
  before insert or update on public.maintenance_vendors
  for each row execute function app.maintenance_vendor_is_stamped();

-- A vendor is never deleted: no grant says so, and a trigger says it to the owner.
create function app.maintenance_vendor_is_never_deleted()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a vendor is retired, never deleted'
    using errcode = '42501';
end;
$$;

create trigger maintenance_vendors_never_deleted
  before delete on public.maintenance_vendors
  for each row execute function app.maintenance_vendor_is_never_deleted();

-- The vendor picked on a work order. The text beside it is what the board and the
-- money panel already show, so it follows the pick; typing a name over it is a
-- vendor that is not on the list and lets go of the pick.
grant update (vendor_id) on public.maintenance_requests to ranza_app;

create function app.maintenance_request_vendor_follows_the_pick()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  picked text;
begin
  if new.vendor_id is distinct from old.vendor_id then
    if new.vendor_id is null then
      new.vendor := null;
    else
      select vendor.name into picked
        from public.maintenance_vendors as vendor
       where vendor.id = new.vendor_id
         and vendor.property_id = new.property_id
         and vendor.organization_id = new.organization_id;
      new.vendor := picked;
    end if;
  elsif new.vendor is distinct from old.vendor then
    new.vendor_id := null;
  end if;
  return new;
end;
$$;

create trigger maintenance_requests_vendor_follows_the_pick
  before update of vendor, vendor_id on public.maintenance_requests
  for each row execute function app.maintenance_request_vendor_follows_the_pick();

-- ---------------------------------------------------------------------------
-- Parts fitted
-- ---------------------------------------------------------------------------

alter table public.maintenance_parts_used enable row level security;
alter table public.maintenance_parts_used force row level security;

create policy maintenance_parts_used_read_accessible_property
  on public.maintenance_parts_used
  for select
  using (property_id in (select app.accessible_property_ids()));

create policy maintenance_parts_used_insert_manage on public.maintenance_parts_used
  for insert
  with check (app.can_use_capability(property_id, 'maintenance', 'maintenance')
              and app.has_organization_permission(organization_id, 'maintenance.manage'));

grant select on public.maintenance_parts_used to ranza_app;
grant insert (organization_id, property_id, request_id, name, quantity, note)
  on public.maintenance_parts_used to ranza_app;

create function app.maintenance_part_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  request_status text;
begin
  if acting is null then
    raise exception 'recording a part requires an acting Staff Member'
      using errcode = '42501';
  end if;

  select request.status into request_status
    from public.maintenance_requests as request
   where request.id = new.request_id
     and request.property_id = new.property_id
     and request.organization_id = new.organization_id;
  if request_status = 'cancelled' then
    raise exception 'a part is not recorded on a cancelled work order'
      using errcode = 'RZM03';
  end if;

  new.name := btrim(new.name);
  new.recorded_by := acting;
  new.recorded_at := now();
  return new;
end;
$$;

create trigger maintenance_parts_used_stamped
  before insert on public.maintenance_parts_used
  for each row execute function app.maintenance_part_is_stamped();

create function app.maintenance_part_is_never_rewritten()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a part that was fitted is written once, and answered by another line, never edited or deleted'
    using errcode = '42501';
end;
$$;

create trigger maintenance_parts_used_never_rewritten
  before update or delete on public.maintenance_parts_used
  for each row execute function app.maintenance_part_is_never_rewritten();

-- ---------------------------------------------------------------------------
-- The reporter of a work order the worker raised
-- ---------------------------------------------------------------------------

-- The same function, with one more way in: no acting Staff Member, but the
-- worker's own Organization context and a preventive work order. Nothing else
-- is changed, so a request role still cannot insert without being somebody.
create or replace function app.maintenance_request_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
begin
  if tg_op = 'INSERT' then
    if acting is null then
      if new.source_type is distinct from 'preventive'
         or app.worker_organization_id() is distinct from new.organization_id then
        raise exception 'reporting a problem requires an acting Staff Member'
          using errcode = '42501';
      end if;
    end if;

    perform pg_advisory_xact_lock(
      hashtextextended('maintenance_requests:' || new.property_id::text, 0));

    select coalesce(max(request.number), 0) + 1
      into new.number
      from public.maintenance_requests as request
     where request.property_id = new.property_id;

    new.status := 'new';
    new.cancel_reason := null;
    new.reported_by := acting;
    new.reported_at := now();
    new.status_changed_at := now();
    new.created_at := now();
  else
    if old.status = 'done' and new.status = 'cancelled' then
      raise exception using
        errcode = '55000',
        message = 'a done request is not cancelled; reopen it first';
    end if;

    if old.status = 'cancelled' and new.status not in ('cancelled', 'new') then
      raise exception using
        errcode = '55000',
        message = 'a cancelled request is reopened as new';
    end if;

    if new.status is distinct from old.status then
      new.status_changed_at := now();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Raising a service request, or a room, to a work order
-- ---------------------------------------------------------------------------

create function app.escalate_service_request_to_maintenance(
  target_service_request uuid,
  wanted_priority text default 'this_week',
  wanted_unit uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  request public.service_requests%rowtype;
  unit_id uuid;
  created uuid;
begin
  select * into request
    from public.service_requests as candidate
   where candidate.id = target_service_request
     and candidate.property_id in (select app.accessible_property_ids());

  if not found
     or not app.can_use_capability(
              request.property_id, 'guest_services', 'guest_experience')
     or not app.has_organization_permission(
              request.organization_id, 'guest_services.manage_requests')
     or not app.can_use_capability(
              request.property_id, 'maintenance', 'maintenance')
     or not app.has_organization_permission(
              request.organization_id, 'maintenance.report') then
    raise exception 'that service request cannot be raised to a work order'
      using errcode = '42501';
  end if;

  if request.status in ('resolved', 'cancelled') then
    raise exception 'a service request that is closed is not raised to a work order'
      using errcode = 'RZM01';
  end if;

  unit_id := coalesce(wanted_unit, request.accommodation_unit_id);
  if unit_id is null then
    raise exception 'name the room the work is in'
      using errcode = 'RZM02';
  end if;

  begin
    insert into public.maintenance_requests
      (organization_id, property_id, title, details, accommodation_unit_id,
       priority, source_type, source_service_request_id, stay_id)
    values
      (request.organization_id, request.property_id, request.title,
       request.details, unit_id, wanted_priority, 'guest_service',
       request.id, request.stay_id)
    returning id into created;
  exception when unique_violation then
    raise exception 'that service request was already raised to a work order'
      using errcode = 'RZM01';
  end;

  return created;
end;
$$;

comment on function app.escalate_service_request_to_maintenance(uuid, text, uuid) is
  'Raises a service request to a maintenance work order, once, under the gates of both screens (MT-DEF-12, ADR 0073).';

revoke execute on function app.escalate_service_request_to_maintenance(uuid, text, uuid) from public;
grant execute on function app.escalate_service_request_to_maintenance(uuid, text, uuid) to ranza_app;

create function app.report_room_issue_to_maintenance(
  target_unit uuid,
  wanted_title text,
  wanted_details text default null,
  wanted_priority text default 'this_week'
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  room public.accommodation_units%rowtype;
  created uuid;
begin
  select * into room
    from public.accommodation_units as candidate
   where candidate.id = target_unit
     and candidate.property_id in (select app.accessible_property_ids());

  if not found
     or not app.can_use_capability(
              room.property_id, 'housekeeping', 'housekeeping')
     or not app.has_organization_permission(
              room.organization_id, 'housekeeping.update_status')
     or not app.can_use_capability(
              room.property_id, 'maintenance', 'maintenance')
     or not app.has_organization_permission(
              room.organization_id, 'maintenance.report') then
    raise exception 'that room issue cannot be raised to a work order'
      using errcode = '42501';
  end if;

  insert into public.maintenance_requests
    (organization_id, property_id, title, details, accommodation_unit_id,
     priority, source_type)
  values
    (room.organization_id, room.property_id, btrim(wanted_title),
     nullif(btrim(wanted_details), ''), room.id, wanted_priority, 'housekeeping')
  returning id into created;

  return created;
end;
$$;

comment on function app.report_room_issue_to_maintenance(uuid, text, text, text) is
  'Raises what housekeeping found in a room to a maintenance work order, under the gates of both screens (MT-DEF-12, ADR 0073).';

revoke execute on function app.report_room_issue_to_maintenance(uuid, text, text, text) from public;
grant execute on function app.report_room_issue_to_maintenance(uuid, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- The plan raises its own work orders
-- ---------------------------------------------------------------------------

-- Equipment whose service is due within the lead time and has no work order
-- open for it. One definition, asked by the two worker functions and nobody
-- else. "Due" is the interval after the last service, or after the equipment
-- was entered if it was never serviced: the same arithmetic the board shows.
create function app.preventive_maintenance_candidates(target_organization uuid default null)
returns table (
  organization_id uuid,
  property_id uuid,
  equipment_id uuid,
  equipment_name text,
  accommodation_unit_id uuid,
  due_on date
)
language sql
stable
security definer
set search_path = ''
as $$
  select equipment.organization_id, equipment.property_id, equipment.id,
         equipment.name, equipment.accommodation_unit_id,
         due.day
    from public.maintenance_equipment as equipment
   cross join lateral (
     select (coalesce(equipment.last_serviced_on, equipment.created_at::date)
             + make_interval(months => equipment.service_interval_months))::date as day
   ) as due
   where equipment.retired_at is null
     and equipment.service_interval_months is not null
     and (target_organization is null
          or equipment.organization_id = target_organization)
     and due.day <= app.property_today(equipment.property_id) + 14
     and app.capability_is_available(
           equipment.property_id, 'maintenance', 'maintenance')
     and not exists (
       select 1 from public.maintenance_requests as request
        where request.equipment_id = equipment.id
          and request.property_id = equipment.property_id
          and (request.scheduled_due_date = due.day
               or (request.kind = 'service'
                   and request.status not in ('done', 'cancelled'))))
$$;

comment on function app.preventive_maintenance_candidates(uuid) is
  'The equipment whose service falls due within two weeks and has no work order for that due date. Granted to nobody; asked by the two worker functions (MT-DEF-12).';

revoke execute on function app.preventive_maintenance_candidates(uuid) from public;
revoke execute on function app.preventive_maintenance_candidates(uuid) from ranza_app;
revoke execute on function app.preventive_maintenance_candidates(uuid) from ranza_auth;
revoke execute on function app.preventive_maintenance_candidates(uuid) from ranza_worker;

create function app.organizations_with_preventive_maintenance_due()
returns table (organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct due.organization_id
    from app.preventive_maintenance_candidates() as due
$$;

comment on function app.organizations_with_preventive_maintenance_due() is
  'The Organizations with a service to plan: ids only, executable by ranza_worker alone (MT-DEF-12).';

revoke execute on function app.organizations_with_preventive_maintenance_due() from public;
revoke execute on function app.organizations_with_preventive_maintenance_due() from ranza_app;
revoke execute on function app.organizations_with_preventive_maintenance_due() from ranza_auth;
grant execute on function app.organizations_with_preventive_maintenance_due() to ranza_worker;

-- Raises one work order for each service due, for the Organization the worker's
-- transaction is scoped to, and answers how many it raised. A second pass, or a
-- second replica at the same moment, raises none: the unique key on the item and
-- its due date is the idempotency, not this function's reading before it writes.
create function app.worker_generate_preventive_maintenance()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  raised integer;
begin
  if acting_organization is null then
    raise exception 'planning maintenance requires a worker context'
      using errcode = '42501';
  end if;

  with due as (
    select * from app.preventive_maintenance_candidates(acting_organization)
  ), inserted as (
    insert into public.maintenance_requests
      (organization_id, property_id, title, details, accommodation_unit_id,
       equipment_id, kind, priority, source_type, scheduled_due_date)
    select due.organization_id, due.property_id,
           left('Scheduled service: ' || due.equipment_name, 200),
           'Raised by the service plan; due ' || due.due_on::text || '.',
           due.accommodation_unit_id, due.equipment_id, 'service', 'this_week',
           'preventive', due.due_on
      from due
    on conflict do nothing
    returning 1
  )
  select count(*)::integer into raised from inserted;

  return raised;
end;
$$;

comment on function app.worker_generate_preventive_maintenance() is
  'Raises a work order for each service falling due, once per item and due date, inside the worker''s Organization context (MT-DEF-12, ADR 0073).';

revoke execute on function app.worker_generate_preventive_maintenance() from public;
revoke execute on function app.worker_generate_preventive_maintenance() from ranza_app;
revoke execute on function app.worker_generate_preventive_maintenance() from ranza_auth;
grant execute on function app.worker_generate_preventive_maintenance() to ranza_worker;
