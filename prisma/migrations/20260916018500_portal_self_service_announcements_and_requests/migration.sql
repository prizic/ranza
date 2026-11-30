-- AlterTable
ALTER TABLE "maintenance_requests" ADD COLUMN     "source_type" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN     "stay_id" UUID;

-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'staff';

-- CreateTable
CREATE TABLE "property_portal_info" (
    "property_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "wifi_ssid" TEXT,
    "wifi_password" TEXT,
    "front_desk_phone" TEXT,
    "emergency_phone" TEXT,
    "check_in_instructions" TEXT,
    "house_rules" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "property_portal_info_pkey" PRIMARY KEY ("property_id")
);

-- CreateTable
CREATE TABLE "property_announcements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'info',
    "requires_acknowledgment" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,

    CONSTRAINT "property_announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_acknowledgments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "announcement_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "resident_user_id" UUID NOT NULL,
    "acknowledged_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcement_acknowledgments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_leave_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "stay_id" UUID NOT NULL,
    "from_night" DATE NOT NULL,
    "to_night" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "requested_by" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" TEXT,
    "leave_id" UUID,

    CONSTRAINT "attendance_leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "property_announcements_property_idx" ON "property_announcements"("property_id", "published_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "property_announcements_id_property_key" ON "property_announcements"("id", "property_id", "organization_id");

-- CreateIndex
CREATE INDEX "announcement_acknowledgments_property_idx" ON "announcement_acknowledgments"("property_id");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_acknowledgments_one_per_stay" ON "announcement_acknowledgments"("announcement_id", "stay_id");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_leave_requests_leave_id_key" ON "attendance_leave_requests"("leave_id");

-- CreateIndex
CREATE INDEX "attendance_leave_requests_property_status_idx" ON "attendance_leave_requests"("property_id", "status");

-- CreateIndex
CREATE INDEX "attendance_leave_requests_stay_idx" ON "attendance_leave_requests"("stay_id");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_leave_requests_id_property_key" ON "attendance_leave_requests"("id", "property_id", "organization_id");

-- CreateIndex
CREATE INDEX "maintenance_requests_stay_idx" ON "maintenance_requests"("stay_id");

-- AddForeignKey
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_stay_fkey" FOREIGN KEY ("stay_id", "property_id", "organization_id") REFERENCES "stays"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "property_portal_info" ADD CONSTRAINT "property_portal_info_property_fkey" FOREIGN KEY ("property_id", "organization_id") REFERENCES "properties"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "property_announcements" ADD CONSTRAINT "property_announcements_property_fkey" FOREIGN KEY ("property_id", "organization_id") REFERENCES "properties"("id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "announcement_acknowledgments" ADD CONSTRAINT "announcement_acknowledgments_announcement_fkey" FOREIGN KEY ("announcement_id", "property_id", "organization_id") REFERENCES "property_announcements"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "announcement_acknowledgments" ADD CONSTRAINT "announcement_acknowledgments_stay_fkey" FOREIGN KEY ("stay_id", "property_id", "organization_id") REFERENCES "stays"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "attendance_leave_requests" ADD CONSTRAINT "attendance_leave_requests_stay_fkey" FOREIGN KEY ("stay_id", "property_id", "organization_id") REFERENCES "stays"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "attendance_leave_requests" ADD CONSTRAINT "attendance_leave_requests_leave_fkey" FOREIGN KEY ("leave_id", "property_id", "organization_id") REFERENCES "attendance_leaves"("id", "property_id", "organization_id") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- ---------------------------------------------------------------------------
-- Hand-written from here down (RANZ-97, PS-S1-*, ADR 0073 Proposed)
-- ---------------------------------------------------------------------------

-- What a Resident does in the Portal beyond reading their Stay: is told the
-- Property's facts and notices, answers a notice, asks for a service, reports a
-- fault, asks for a night away and reads the statement of their account.
--
-- Every one is the Resident's own path (ADR 0009): a function that proves the
-- Stay is the acting user's own inside its own body, asks the Resident form of
-- the capability gate for its own module, and returns columns chosen one by
-- one. None widens a Staff policy, and none gives a Resident a table grant:
-- ranza_app is the role both a Staff Member and a Resident run as, so a column
-- granted to it is a column granted to both.
--
-- SQLSTATEs, Ranza's own class RZR:
--   RZR01  that Stay is not the caller's, or is not one this can be done for
--   RZR02  that announcement is not one the caller can answer
--   RZR03  those nights cannot be asked for
--   RZR04  too many requests of that kind are still open
--   RZR05  that leave request cannot be decided so

-- ---------------------------------------------------------------------------
-- The Resident's own Stay, asked once
-- ---------------------------------------------------------------------------

-- The one place "this Stay is the caller's" is written. Internal: granted to no
-- request role, called only by the definers below, which run as its owner.
--
-- `include_recent` widens current to "or left in the last sixty days", for the
-- reads that a Resident may still want after they have gone (the statement of
-- what they owed, what they asked for). Writes never pass it.
--
-- A null acting user never matches: `user_id = null` is not true, so both
-- directions fail closed.
create function app.resident_own_stay(
  target_stay_id uuid,
  include_recent boolean default false
)
returns table (
  stay_id uuid,
  organization_id uuid,
  property_id uuid,
  accommodation_unit_id uuid,
  reservation_id uuid,
  stay_type text,
  status text,
  starts_on date,
  ends_on date
)
language sql
stable
security definer
set search_path = ''
as $$
  select stay.id, stay.organization_id, stay.property_id,
         stay.accommodation_unit_id, stay.reservation_id, stay.stay_type,
         stay.status, stay.starts_on, stay.ends_on
    from public.stays as stay
   where stay.id = target_stay_id
     and stay.user_id = app.current_user_id()
     and (
       stay.status in ('reserved', 'in_house')
       or (include_recent
           and stay.status = 'departed'
           and stay.departed_at >= now() - interval '60 days')
     )
$$;

comment on function app.resident_own_stay(uuid, boolean) is
  'The acting user''s own Stay, current (or just ended, for reads). The one definition of "this Stay is the caller''s" for every Resident function in the Portal (RZR01, ADR 0009).';

revoke execute on function app.resident_own_stay(uuid, boolean) from public;
revoke execute on function app.resident_own_stay(uuid, boolean) from ranza_app;
revoke execute on function app.resident_own_stay(uuid, boolean) from ranza_auth;
revoke execute on function app.resident_own_stay(uuid, boolean) from ranza_worker;

-- ---------------------------------------------------------------------------
-- The Property's facts for a Resident
-- ---------------------------------------------------------------------------

-- What a Property tells everyone who stays there: how to get on the Wi-Fi, who
-- to ring, how to check in, what the house rules are. One row per Property,
-- written by whoever may configure the Property.
alter table public.property_portal_info
  add constraint property_portal_info_text_check
    check (
      (wifi_ssid is null or char_length(btrim(wifi_ssid)) between 1 and 64)
      and (wifi_password is null or char_length(wifi_password) between 1 and 128)
      and (front_desk_phone is null or char_length(btrim(front_desk_phone)) between 1 and 40)
      and (emergency_phone is null or char_length(btrim(emergency_phone)) between 1 and 40)
      and (check_in_instructions is null or char_length(check_in_instructions) <= 2000)
      and (house_rules is null or char_length(house_rules) <= 4000)
    );

comment on table public.property_portal_info is
  'What a Property tells its Residents: Wi-Fi, phones, check-in instructions and house rules. One row per Property; read by a Resident only through app.resident_property_portal_info() (PS-S1-*).';

alter table public.property_portal_info enable row level security;
alter table public.property_portal_info force row level security;

create policy property_portal_info_read_accessible_property
  on public.property_portal_info for select
  using (property_id in (select app.accessible_property_ids()));

create policy property_portal_info_insert_configure
  on public.property_portal_info for insert
  with check (
    app.can_use_capability(property_id, 'front_office', 'portal_stay_overview')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  );

create policy property_portal_info_update_configure
  on public.property_portal_info for update
  using (
    app.can_use_capability(property_id, 'front_office', 'portal_stay_overview')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  )
  with check (
    app.can_use_capability(property_id, 'front_office', 'portal_stay_overview')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  );

revoke all on public.property_portal_info from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.property_portal_info to ranza_app;
grant insert (property_id, organization_id, wifi_ssid, wifi_password,
              front_desk_phone, emergency_phone, check_in_instructions,
              house_rules)
  on public.property_portal_info to ranza_app;
grant update (wifi_ssid, wifi_password, front_desk_phone, emergency_phone,
              check_in_instructions, house_rules)
  on public.property_portal_info to ranza_app;

create function app.portal_info_is_stamped()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := current_timestamp;
  new.updated_by := app.current_user_id();
  return new;
end;
$$;

create trigger property_portal_info_stamped
  before insert or update on public.property_portal_info
  for each row execute function app.portal_info_is_stamped();

create function app.resident_property_portal_info(target_stay_id uuid)
returns table (
  wifi_ssid text,
  wifi_password text,
  front_desk_phone text,
  emergency_phone text,
  check_in_instructions text,
  house_rules text
)
language sql
stable
security definer
set search_path = ''
as $$
  select info.wifi_ssid, info.wifi_password, info.front_desk_phone,
         info.emergency_phone, info.check_in_instructions, info.house_rules
    from app.resident_own_stay(target_stay_id) as own
    join public.property_portal_info as info
      on info.property_id = own.property_id
     and info.organization_id = own.organization_id
   where app.resident_can_use_capability(
           own.property_id, 'front_office', 'portal_stay_overview')
$$;

comment on function app.resident_property_portal_info(uuid) is
  'The Property facts of the acting user''s own current Stay, and nothing about who wrote them (PS-S1-*).';

revoke execute on function app.resident_property_portal_info(uuid) from public;
grant execute on function app.resident_property_portal_info(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Announcements and what a Resident says to them
-- ---------------------------------------------------------------------------

alter table public.property_announcements
  add constraint property_announcements_title_check
    check (title = btrim(title) and char_length(title) between 3 and 120),
  add constraint property_announcements_body_check
    check (char_length(btrim(body)) between 1 and 2000),
  add constraint property_announcements_severity_check
    check (severity in ('info', 'important', 'urgent')),
  add constraint property_announcements_expiry_check
    check (expires_at is null or expires_at > published_at),
  -- An urgent notice is one somebody must have read.
  add constraint property_announcements_urgent_is_acknowledged_check
    check (severity <> 'urgent' or requires_acknowledgment);

comment on table public.property_announcements is
  'A notice to the Residents of a Property. Never rewritten and never deleted: one that is wrong is ended early, and a correction is a new notice (PS-S1-*).';

alter table public.property_announcements enable row level security;
alter table public.property_announcements force row level security;

create policy property_announcements_read_accessible_property
  on public.property_announcements for select
  using (property_id in (select app.accessible_property_ids()));

-- Five gates: publishing a notice is what the front desk does for Guest
-- Experience, so it asks the same question a service request's board does.
create policy property_announcements_insert_publish
  on public.property_announcements for insert
  with check (
    app.can_use_capability(property_id, 'guest_services', 'guest_experience')
    and app.has_organization_permission(organization_id, 'guest_services.manage_requests')
  );

create policy property_announcements_update_end
  on public.property_announcements for update
  using (
    app.can_use_capability(property_id, 'guest_services', 'guest_experience')
    and app.has_organization_permission(organization_id, 'guest_services.manage_requests')
  )
  with check (
    app.can_use_capability(property_id, 'guest_services', 'guest_experience')
    and app.has_organization_permission(organization_id, 'guest_services.manage_requests')
  );

-- A policy bounds rows; a grant bounds columns. What a notice says is fixed
-- when it is published, and when it was and by whom are the database's. The
-- only thing that moves is when it ends.
revoke all on public.property_announcements from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.property_announcements to ranza_app;
grant insert (organization_id, property_id, title, body, severity,
              requires_acknowledgment, expires_at)
  on public.property_announcements to ranza_app;
grant update (expires_at) on public.property_announcements to ranza_app;

create function app.announcement_is_stamped()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
begin
  if tg_op = 'INSERT' then
    if acting is null then
      raise exception 'publishing an announcement requires an acting Staff Member'
        using errcode = '42501';
    end if;
    new.published_at := now();
    new.created_by := acting;
    return new;
  end if;

  -- Ending a notice early is the one change: never later than it was going to
  -- end, and never before it began.
  if new.expires_at is null
     or new.expires_at > coalesce(old.expires_at, 'infinity'::timestamptz)
     or new.expires_at < old.published_at then
    raise exception 'an announcement can only be ended earlier than it was going to end'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger property_announcements_stamped
  before insert or update on public.property_announcements
  for each row execute function app.announcement_is_stamped();

create function app.announcement_row_is_never_rewritten()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'an announcement and its acknowledgments are never deleted, and an acknowledgment is never rewritten'
    using errcode = '42501';
end;
$$;

-- For every role, the owner included.
create trigger property_announcements_never_deleted
  before delete or truncate on public.property_announcements
  for each statement execute function app.announcement_row_is_never_rewritten();

-- ---------------------------------------------------------------------------
-- An acknowledgment
-- ---------------------------------------------------------------------------

comment on table public.announcement_acknowledgments is
  'One Stay''s answer to one announcement. Append-only for every role; written only by app.resident_acknowledge_announcement() (PS-S1-*).';

alter table public.announcement_acknowledgments enable row level security;
alter table public.announcement_acknowledgments force row level security;

-- Who has read a notice is what the front desk needs when the notice mattered.
create policy announcement_acknowledgments_read_manage_requests
  on public.announcement_acknowledgments for select
  using (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'guest_services.manage_requests')
  );

revoke all on public.announcement_acknowledgments from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.announcement_acknowledgments to ranza_app;

create trigger announcement_acknowledgments_append_only
  before update or delete or truncate on public.announcement_acknowledgments
  for each statement execute function app.announcement_row_is_never_rewritten();

-- What a Resident reads: the notices at the Property of their own Stay that
-- have begun and not ended, urgent first, each with the moment this Stay
-- answered it. Nothing about who wrote one.
create function app.resident_announcements(target_stay_id uuid)
returns table (
  announcement_id uuid,
  title text,
  body text,
  severity text,
  requires_acknowledgment boolean,
  published_at timestamptz,
  expires_at timestamptz,
  acknowledged_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select announcement.id, announcement.title, announcement.body,
         announcement.severity, announcement.requires_acknowledgment,
         announcement.published_at, announcement.expires_at,
         answer.acknowledged_at
    from app.resident_own_stay(target_stay_id) as own
    join public.property_announcements as announcement
      on announcement.property_id = own.property_id
     and announcement.organization_id = own.organization_id
    left join public.announcement_acknowledgments as answer
      on answer.announcement_id = announcement.id
     and answer.stay_id = own.stay_id
   where announcement.published_at <= now()
     and (announcement.expires_at is null or announcement.expires_at > now())
     and app.resident_can_use_capability(
           own.property_id, 'front_office', 'portal_stay_overview')
   order by case announcement.severity
              when 'urgent' then 0 when 'important' then 1 else 2 end,
            announcement.published_at desc, announcement.id
$$;

comment on function app.resident_announcements(uuid) is
  'The active announcements of the acting user''s own current Stay''s Property, each with when this Stay answered it (PS-S1-*).';

revoke execute on function app.resident_announcements(uuid) from public;
grant execute on function app.resident_announcements(uuid) to ranza_app;

-- Answers one notice for one Stay. Once: answering again returns the first
-- answer's moment and writes nothing, so a double tap is not two records. A
-- notice that asks for no answer, one that has ended and one at another
-- Property are all refused the same way, so a Resident learns nothing about
-- notices that are not theirs.
create function app.resident_acknowledge_announcement(
  target_stay_id uuid,
  target_announcement_id uuid
)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  own record;
  answered timestamptz;
begin
  select * into own from app.resident_own_stay(target_stay_id);
  if not found
     or not app.resident_can_use_capability(
          own.property_id, 'front_office', 'portal_stay_overview') then
    raise exception 'that Stay cannot answer announcements'
      using errcode = 'RZR01';
  end if;

  perform 1
    from public.property_announcements as announcement
   where announcement.id = target_announcement_id
     and announcement.property_id = own.property_id
     and announcement.organization_id = own.organization_id
     and announcement.requires_acknowledgment
     and announcement.published_at <= now()
     and (announcement.expires_at is null or announcement.expires_at > now());
  if not found then
    raise exception 'that announcement cannot be answered'
      using errcode = 'RZR02';
  end if;

  insert into public.announcement_acknowledgments
    (organization_id, property_id, announcement_id, stay_id, resident_user_id)
  values
    (own.organization_id, own.property_id, target_announcement_id,
     own.stay_id, app.current_user_id())
  on conflict (announcement_id, stay_id) do nothing;

  select answer.acknowledged_at into answered
    from public.announcement_acknowledgments as answer
   where answer.announcement_id = target_announcement_id
     and answer.stay_id = own.stay_id;
  return answered;
end;
$$;

comment on function app.resident_acknowledge_announcement(uuid, uuid) is
  'Records that the acting user''s own Stay read an announcement, once, and returns when (PS-S1-*).';

revoke execute on function app.resident_acknowledge_announcement(uuid, uuid) from public;
grant execute on function app.resident_acknowledge_announcement(uuid, uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- A service request from the Portal
-- ---------------------------------------------------------------------------

alter table public.service_requests
  add constraint service_requests_source_check
    check (source in ('staff', 'portal')),
  -- A request from the Portal is a Resident's, so it names their Stay.
  add constraint service_requests_portal_has_a_stay
    check (source <> 'portal' or stay_id is not null);

-- `source` is in no request role's insert grant: only the function below can
-- say a request came from the Portal.

create function app.resident_create_service_request(
  target_stay_id uuid,
  target_category text,
  target_title text,
  target_description text
)
returns table (request_id uuid, number integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  own record;
  made record;
  open_count integer;
begin
  select * into own from app.resident_own_stay(target_stay_id);
  if not found
     or own.status <> 'in_house'
     or not app.resident_can_use_capability(
          own.property_id, 'guest_services', 'guest_experience') then
    raise exception 'that Stay cannot ask for a service'
      using errcode = 'RZR01';
  end if;

  select count(*) into open_count
    from public.service_requests as request
   where request.stay_id = own.stay_id
     and request.source = 'portal'
     and request.status in ('new', 'in_progress');
  if open_count >= 10 then
    raise exception 'too many requests are still open'
      using errcode = 'RZR04';
  end if;

  insert into public.service_requests
    (organization_id, property_id, title, details, category,
     accommodation_unit_id, stay_id, guest_id, source)
  select own.organization_id, own.property_id, btrim(target_title),
         nullif(btrim(target_description), ''), target_category,
         own.accommodation_unit_id, own.stay_id, reservation.guest_id, 'portal'
    from (select 1) as one
    left join public.reservations as reservation
      on reservation.id = own.reservation_id
  returning public.service_requests.id, public.service_requests.number
       into made;

  return query select made.id, made.number;
end;
$$;

comment on function app.resident_create_service_request(uuid, text, text, text) is
  'Raises a service request for the acting user''s own in-house Stay, from the Portal (PS-S1-*).';

revoke execute on function app.resident_create_service_request(uuid, text, text, text) from public;
grant execute on function app.resident_create_service_request(uuid, text, text, text) to ranza_app;

-- What a Resident reads of their own requests: what was asked, how it stands
-- and when. Not who is assigned, not the notes the desk wrote while working
-- it, and not a request somebody else raised for the same room.
create function app.resident_list_service_requests(target_stay_id uuid)
returns table (
  request_id uuid,
  number integer,
  title text,
  details text,
  category text,
  status text,
  reported_at timestamptz,
  resolved_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select request.id, request.number, request.title, request.details,
         request.category, request.status, request.reported_at,
         request.resolved_at
    from app.resident_own_stay(target_stay_id, true) as own
    join public.service_requests as request
      on request.stay_id = own.stay_id
     and request.property_id = own.property_id
     and request.source = 'portal'
   where app.resident_can_use_capability(
           own.property_id, 'guest_services', 'guest_experience')
      or own.status = 'departed'
   order by request.reported_at desc, request.id
   limit 100
$$;

comment on function app.resident_list_service_requests(uuid) is
  'The service requests the acting user''s own Stay raised from the Portal, newest first, without anything a Staff Member typed (PS-S1-*).';

revoke execute on function app.resident_list_service_requests(uuid) from public;
grant execute on function app.resident_list_service_requests(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- A fault from the Portal
-- ---------------------------------------------------------------------------

alter table public.maintenance_requests
  add constraint maintenance_requests_source_type_check
    check (source_type in
      ('manual', 'portal', 'guest_service', 'housekeeping', 'preventive')),
  -- A Resident's report is theirs, so it names their Stay.
  add constraint maintenance_requests_portal_has_a_stay
    check (source_type <> 'portal' or stay_id is not null);

-- `source_type` and `stay_id` are in no request role's insert grant. A Staff
-- Member reporting a fault is `manual` by default; only the functions below can
-- say a request came from a Resident, a service request, housekeeping or the
-- worker.

create function app.resident_report_maintenance_fault(
  target_stay_id uuid,
  target_title text,
  target_description text,
  target_location text
)
returns table (request_id uuid, number integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  own record;
  made record;
  open_count integer;
  details_text text;
begin
  select * into own from app.resident_own_stay(target_stay_id);
  if not found
     or own.status <> 'in_house'
     or not app.resident_can_use_capability(
          own.property_id, 'maintenance', 'maintenance') then
    raise exception 'that Stay cannot report a fault'
      using errcode = 'RZR01';
  end if;

  select count(*) into open_count
    from public.maintenance_requests as request
   where request.stay_id = own.stay_id
     and request.source_type = 'portal'
     and request.status in ('new', 'in_progress', 'waiting_for_parts');
  if open_count >= 10 then
    raise exception 'too many faults are still open'
      using errcode = 'RZR04';
  end if;

  -- Where in the room it is goes first, in the Resident's words: the Unit is
  -- already known, the place in it is not.
  details_text := nullif(
    concat_ws(E'\n',
      nullif(btrim(target_location), ''),
      nullif(btrim(target_description), '')),
    '');

  insert into public.maintenance_requests
    (organization_id, property_id, title, details, accommodation_unit_id,
     priority, source_type, stay_id)
  values
    (own.organization_id, own.property_id, btrim(target_title), details_text,
     own.accommodation_unit_id, 'this_week', 'portal', own.stay_id)
  returning public.maintenance_requests.id, public.maintenance_requests.number
       into made;

  return query select made.id, made.number;
end;
$$;

comment on function app.resident_report_maintenance_fault(uuid, text, text, text) is
  'Reports a fault in the room of the acting user''s own in-house Stay, from the Portal (PS-S1-*).';

revoke execute on function app.resident_report_maintenance_fault(uuid, text, text, text) from public;
grant execute on function app.resident_report_maintenance_fault(uuid, text, text, text) to ranza_app;

-- A Resident reads how their reports stand, and nothing the technicians wrote:
-- not the assignee, the cost, the vendor or the equipment.
create function app.resident_list_maintenance_requests(target_stay_id uuid)
returns table (
  request_id uuid,
  number integer,
  title text,
  details text,
  status text,
  reported_at timestamptz,
  status_changed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select request.id, request.number, request.title, request.details,
         request.status, request.reported_at, request.status_changed_at
    from app.resident_own_stay(target_stay_id, true) as own
    join public.maintenance_requests as request
      on request.stay_id = own.stay_id
     and request.property_id = own.property_id
     and request.source_type = 'portal'
   where app.resident_can_use_capability(
           own.property_id, 'maintenance', 'maintenance')
      or own.status = 'departed'
   order by request.reported_at desc, request.id
   limit 100
$$;

comment on function app.resident_list_maintenance_requests(uuid) is
  'The faults the acting user''s own Stay reported from the Portal, newest first, without anything a technician wrote (PS-S1-*).';

revoke execute on function app.resident_list_maintenance_requests(uuid) from public;
grant execute on function app.resident_list_maintenance_requests(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- A night away, asked for
-- ---------------------------------------------------------------------------

-- A leave is granted by a Staff Member and is a record that is never changed
-- (ADR 0064). Asking for one is a different fact, made by somebody who cannot
-- grant it, so it is a table of its own: the request and how it ended. Approving
-- it records the immutable `attendance_leaves` row and points at it; nothing in
-- the granted leave changes meaning.
alter table public.attendance_leave_requests
  add constraint attendance_leave_requests_nights_check
    check (from_night <= to_night and to_night - from_night < 31),
  add constraint attendance_leave_requests_reason_check
    check (reason = btrim(reason) and char_length(reason) between 2 and 300),
  add constraint attendance_leave_requests_status_check
    check (status in ('requested', 'approved', 'declined', 'withdrawn')),
  add constraint attendance_leave_requests_note_check
    check (decision_note is null
           or (decision_note = btrim(decision_note)
               and char_length(decision_note) between 1 and 300)),
  -- Open while it waits; closed by somebody, with a moment, when it does not.
  -- Approved is the only outcome that names a leave, and a leave is what
  -- approved means.
  add constraint attendance_leave_requests_state_check
    check (case status
             when 'requested' then decided_at is null and decided_by is null
                                   and leave_id is null and decision_note is null
             when 'approved' then decided_at is not null and decided_by is not null
                                  and leave_id is not null
             when 'declined' then decided_at is not null and decided_by is not null
                                  and leave_id is null
             else decided_at is not null and leave_id is null
           end),
  -- One Resident asks once for any night while it waits or is granted.
  add constraint attendance_leave_requests_one_at_a_time
    exclude using gist (
      stay_id with =,
      daterange(from_night, to_night + 1) with &&
    ) where (status in ('requested', 'approved'));

comment on table public.attendance_leave_requests is
  'A Resident''s request for nights away and how it ended. Approving it records an attendance_leaves row; the request itself is never deleted (PS-S1-*, ADR 0064).';

alter table public.attendance_leave_requests enable row level security;
alter table public.attendance_leave_requests force row level security;

-- A reason can be a medical or a family matter of somebody who is seventeen
-- (KVKK), which is why leave reasons are read with `leave.grant` alone. The
-- request carries that reason, so it is read the same way.
create policy attendance_leave_requests_read_leave_grant
  on public.attendance_leave_requests for select
  using (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'leave.grant')
  );

-- No insert and no update policy, and no grant: a request is made by
-- app.resident_request_leave() and decided by app.decide_leave_request().
revoke all on public.attendance_leave_requests from public, ranza_app, ranza_auth, ranza_worker;
grant select on public.attendance_leave_requests to ranza_app;

-- A request moves once: from waiting to approved, declined or withdrawn, and
-- never again. For every role, the owner included.
create function app.leave_request_moves_once()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE' or old.status <> 'requested' then
    raise exception 'a leave request is decided once and never deleted'
      using errcode = '42501';
  end if;

  if new.id is distinct from old.id
     or new.stay_id is distinct from old.stay_id
     or new.from_night is distinct from old.from_night
     or new.to_night is distinct from old.to_night
     or new.reason is distinct from old.reason
     or new.requested_by is distinct from old.requested_by
     or new.requested_at is distinct from old.requested_at then
    raise exception 'what was asked for is never rewritten'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger attendance_leave_requests_move_once
  before update on public.attendance_leave_requests
  for each row execute function app.leave_request_moves_once();

create function app.leave_request_is_never_deleted()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'a leave request is decided once and never deleted'
    using errcode = '42501';
end;
$$;

create trigger attendance_leave_requests_never_deleted
  before delete or truncate on public.attendance_leave_requests
  for each statement execute function app.leave_request_is_never_deleted();

create function app.resident_request_leave(
  target_stay_id uuid,
  target_from_night date,
  target_to_night date,
  target_reason text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  own record;
  today date;
  pending integer;
  made uuid;
  reason_text text := btrim(target_reason);
begin
  select * into own from app.resident_own_stay(target_stay_id);
  if not found
     or own.stay_type <> 'resident'
     or not app.resident_can_use_capability(
          own.property_id, 'front_office', 'attendance') then
    raise exception 'that Stay cannot ask for leave'
      using errcode = 'RZR01';
  end if;

  today := app.property_today(own.property_id);

  -- The same conditions the granted leave is checked against (RZL01), asked
  -- now so the Resident is told at once rather than when a Staff Member
  -- decides: nights from the Stay's first and not already past, in order, and
  -- not beyond the Stay.
  if target_from_night is null or target_to_night is null
     or target_from_night < own.starts_on
     or target_from_night < today
     or target_to_night < target_from_night
     or (own.ends_on is not null and target_to_night >= own.ends_on) then
    raise exception 'those nights cannot be asked for'
      using errcode = 'RZR03';
  end if;

  if exists (
    select 1 from public.attendance_leaves as leave
     where leave.stay_id = own.stay_id
       and leave.status <> 'cancelled'
       and daterange(leave.from_night, leave.to_night + 1)
           && daterange(target_from_night, target_to_night + 1)
  ) then
    raise exception 'leave is already granted on some of those nights'
      using errcode = 'RZR03';
  end if;

  select count(*) into pending
    from public.attendance_leave_requests as request
   where request.stay_id = own.stay_id
     and request.status = 'requested';
  if pending >= 5 then
    raise exception 'too many requests are still waiting'
      using errcode = 'RZR04';
  end if;

  begin
    insert into public.attendance_leave_requests
      (organization_id, property_id, stay_id, from_night, to_night, reason,
       requested_by)
    values
      (own.organization_id, own.property_id, own.stay_id, target_from_night,
       target_to_night, reason_text, app.current_user_id())
    returning id into made;
  exception
    when exclusion_violation then
      raise exception 'those nights are already asked for'
        using errcode = 'RZR03';
  end;
  return made;
end;
$$;

comment on function app.resident_request_leave(uuid, date, date, text) is
  'Asks for nights away for the acting user''s own Stay, to be decided by a Staff Member with leave.grant (PS-S1-*).';

revoke execute on function app.resident_request_leave(uuid, date, date, text) from public;
grant execute on function app.resident_request_leave(uuid, date, date, text) to ranza_app;

-- What a Resident reads of their own requests: the nights, how it stands and
-- what the Staff Member wrote back to them.
create function app.resident_list_leave_requests(target_stay_id uuid)
returns table (
  request_id uuid,
  from_night date,
  to_night date,
  reason text,
  status text,
  requested_at timestamptz,
  decided_at timestamptz,
  decision_note text
)
language sql
stable
security definer
set search_path = ''
as $$
  select request.id, request.from_night, request.to_night, request.reason,
         request.status, request.requested_at, request.decided_at,
         request.decision_note
    from app.resident_own_stay(target_stay_id, true) as own
    join public.attendance_leave_requests as request
      on request.stay_id = own.stay_id
     and request.property_id = own.property_id
   order by request.requested_at desc, request.id
   limit 100
$$;

comment on function app.resident_list_leave_requests(uuid) is
  'The leave requests of the acting user''s own Stay, newest first (PS-S1-*).';

revoke execute on function app.resident_list_leave_requests(uuid) from public;
grant execute on function app.resident_list_leave_requests(uuid) to ranza_app;

create function app.resident_withdraw_leave_request(
  target_stay_id uuid,
  target_request_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  own record;
  moved integer;
begin
  select * into own from app.resident_own_stay(target_stay_id);
  if not found then
    raise exception 'that Stay cannot withdraw a request'
      using errcode = 'RZR01';
  end if;

  update public.attendance_leave_requests as request
     set status = 'withdrawn', decided_at = now()
   where request.id = target_request_id
     and request.stay_id = own.stay_id
     and request.status = 'requested';
  get diagnostics moved = row_count;
  if moved = 0 then
    raise exception 'that request cannot be withdrawn'
      using errcode = 'RZR05';
  end if;
end;
$$;

comment on function app.resident_withdraw_leave_request(uuid, uuid) is
  'Withdraws a leave request of the acting user''s own Stay that has not been decided (PS-S1-*).';

revoke execute on function app.resident_withdraw_leave_request(uuid, uuid) from public;
grant execute on function app.resident_withdraw_leave_request(uuid, uuid) to ranza_app;

-- A Staff Member decides a request. A definer, because the table gives them no
-- update grant: with one, the approval could be written without the leave it
-- promises, and a Resident told "approved" with no leave behind it would be
-- called absent that night. The five gates are asked again here, in the body,
-- before anything is written (the same shape as the service plan's done
-- trigger).
--
-- Approving records the leave and its reason in this transaction, as the Staff
-- Member: `granted_by` is stamped from the acting user by the leave's own
-- trigger, and the reason the Resident gave is the reason on the leave.
create function app.decide_leave_request(
  target_request_id uuid,
  decision text,
  note text default null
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
  made_leave uuid;
  clean_note text := nullif(btrim(note), '');
begin
  if acting is null or decision not in ('approved', 'declined') then
    raise exception 'that leave request cannot be decided so'
      using errcode = 'RZR05';
  end if;

  select request.* into target
    from public.attendance_leave_requests as request
   where request.id = target_request_id
     and request.property_id in (select app.accessible_property_ids())
     for update;

  if not found
     or not app.can_use_capability(
          target.property_id, 'front_office', 'attendance')
     or not app.has_organization_permission(
          target.organization_id, 'leave.grant') then
    raise exception 'that leave request cannot be decided so'
      using errcode = 'RZR05';
  end if;

  if target.status <> 'requested' then
    raise exception 'that leave request is already decided'
      using errcode = 'RZR05';
  end if;

  if decision = 'approved' then
    begin
      insert into public.attendance_leaves
        (organization_id, property_id, stay_id, from_night, to_night)
      values
        (target.organization_id, target.property_id, target.stay_id,
         target.from_night, target.to_night)
      returning id into made_leave;

      insert into public.attendance_leave_reasons
        (leave_id, organization_id, property_id, reason)
      values
        (made_leave, target.organization_id, target.property_id, target.reason);
    exception
      when exclusion_violation then
        raise exception 'leave is already granted on some of those nights'
          using errcode = 'RZR05';
    end;
  end if;

  update public.attendance_leave_requests
     set status = decision,
         decided_by = acting,
         decided_at = now(),
         decision_note = clean_note,
         leave_id = made_leave
   where id = target.id;

  return made_leave;
end;
$$;

comment on function app.decide_leave_request(uuid, text, text) is
  'Approves (recording the leave and its reason) or declines a Resident''s leave request, for a Staff Member with leave.grant at a Property with attendance (PS-S1-*, ADR 0064).';

revoke execute on function app.decide_leave_request(uuid, text, text) from public;
grant execute on function app.decide_leave_request(uuid, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- The statement of a Resident's account
-- ---------------------------------------------------------------------------

-- Every line of the Folio of the acting user's own Stay, oldest first, with the
-- running balance after it. What kind of line it is comes from its type, its
-- source and its payment method, and the Portal says it in the Resident's
-- language: the description is what the desk typed, and a charge for damage can
-- carry what happened in the room, so it is left where it was written.
--
-- The balance is the sum of the lines, a charge positive and a reversal
-- negative (ADR 0015), the same figure the Stay page shows.
create function app.resident_folio_statement(target_stay_id uuid)
returns table (
  line_id uuid,
  posted_at timestamptz,
  business_date date,
  kind text,
  source text,
  payment_method text,
  instalment_number integer,
  instalments_total integer,
  reverses_line_id uuid,
  amount_minor text,
  running_balance_minor text,
  currency text,
  folio_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  with own as (
    select * from app.resident_own_stay(target_stay_id, true)
  ),
  numbered as (
    select item.id,
           row_number() over (
             partition by item.plan_id order by item.due_on, item.ordinal
           ) as number,
           count(*) over (partition by item.plan_id) as total
      from public.plan_instalments as item
     where item.withdrawn_at is null
  )
  select line.id, line.posted_at, line.business_date, line.line_type,
         line.source, line.payment_method, numbered.number::integer,
         numbered.total::integer, line.reverses_line_id,
         line.amount_minor::text,
         (sum(line.amount_minor) over (
            order by line.posted_at, line.id))::text,
         folio.currency::text, folio.status
    from own
    join public.folios as folio
      on folio.stay_id = own.stay_id
     and folio.property_id = own.property_id
     and folio.organization_id = own.organization_id
    join public.folio_lines as line
      on line.folio_id = folio.id
    left join numbered
      on numbered.id = line.instalment_id
   where app.resident_can_use_capability(
           own.property_id, 'billing_folios', 'finance')
   order by line.posted_at, line.id
$$;

comment on function app.resident_folio_statement(uuid) is
  'The lines of the Folio of the acting user''s own Stay with a running balance, and nothing a Staff Member typed (PS-S1-*, GP-DEF-09).';

revoke execute on function app.resident_folio_statement(uuid) from public;
grant execute on function app.resident_folio_statement(uuid) to ranza_app;

-- The whole plan, not only the next instalment: each one's number, day, what it
-- is for, what has been paid towards it and where it stands. The standing is
-- app.payment_plan_standing(), the one definition of overdue.
create function app.resident_instalment_schedule(target_stay_id uuid)
returns table (
  instalment_number integer,
  instalments_total integer,
  due_on date,
  amount_minor text,
  paid_minor text,
  outstanding_minor text,
  currency text,
  state text
)
language sql
stable
security definer
set search_path = ''
as $$
  with own as (
    select * from app.resident_own_stay(target_stay_id, true)
     where reservation_id is not null
  ),
  standing as (
    select plan.*
      from own
     cross join lateral app.payment_plan_standing(
            own.property_id, own.reservation_id) as plan
     where plan.reservation_id = own.reservation_id
       and app.resident_can_use_capability(
             own.property_id, 'billing_folios', 'finance')
  )
  select standing.number, (count(*) over ())::integer, standing.due_on,
         standing.amount_minor::text, standing.paid_minor::text,
         standing.outstanding_minor::text, standing.currency, standing.state
    from standing
   order by standing.due_on, standing.number
$$;

comment on function app.resident_instalment_schedule(uuid) is
  'Every instalment of the payment plan of the acting user''s own Stay and where each stands, read from app.payment_plan_standing() (PS-S1-*, ADR 0059).';

revoke execute on function app.resident_instalment_schedule(uuid) from public;
grant execute on function app.resident_instalment_schedule(uuid) to ranza_app;
