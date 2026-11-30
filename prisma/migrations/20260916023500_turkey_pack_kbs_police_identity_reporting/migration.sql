-- Turkey Regional Capability Pack, part 1: the permissions, and KBS police
-- identity reporting (blueprint 10.1, ADR 0083, edge cases TR-*).
--
-- Hand-written. 20260916023500 to 20260916023900 belong to the Turkey pack lane.
--
--   1. Four permissions in the `turkey_pack` module: compliance.view reads,
--      compliance.kbs reports identities to the police system,
--      compliance.gib issues fiscal documents, compliance.kvkk runs the
--      Organization's data-protection register. The owner and the manager hold
--      all four; no other shipped role holds any, so the front desk's pages do
--      not change. An Organization that wants the front desk to report a
--      check-in makes a role of its own.
--   2. app.is_vkn() and app.tr_mask_identity(): the tax number checksum and the
--      one way an identity number is shown.
--   3. tr_kbs_settings: a Property's KBS configuration. Off until somebody turns
--      it on.
--   4. tr_kbs_dispatches: the submission ledger. A row is written once, by
--      app.tr_kbs_record_dispatch(), and moves through a short list of statuses
--      by app.tr_kbs_mark_dispatch(); it is never deleted.
--
-- The pack is a regional capability: every read and every write asks gate 1 to 3
-- of blueprint 3.5 for the `turkey_pack` entitlement and the `turkey_pack`
-- capability at the Property, then the permission, so a Property outside Turkey
-- is not offered the screen and cannot reach a row.
--
-- WHAT THE LEDGER KEEPS OF AN IDENTITY. A KBS report has to carry the Guest's
-- identity number to the police system, and the ledger is append-only and kept.
-- So the row keeps the number MASKED (document_number_masked, and payload_xml
-- written with the number masked) and the SHA-256 of the payload as it is sent.
-- The full number is read at the moment of sending, by
-- app.tr_kbs_identity_for_stay(), which asks compliance.kbs and records that it
-- was read; it is never copied into the ledger, the audit record or a log. A
-- Guest erased under KVKK is therefore erased from this table too, with nothing
-- to rewrite in an append-only ledger.

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('compliance.view', 'turkey_pack'),
       ('compliance.kbs', 'turkey_pack'),
       ('compliance.gib', 'turkey_pack'),
       ('compliance.kvkk', 'turkey_pack')
on conflict (key) do nothing;

update public.staff_roles
   set permissions = array_append(permissions, 'compliance.view'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager')
   and not ('compliance.view' = any (permissions));

update public.staff_roles
   set permissions = array_append(permissions, 'compliance.kbs'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager')
   and not ('compliance.kbs' = any (permissions));

update public.staff_roles
   set permissions = array_append(permissions, 'compliance.gib'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager')
   and not ('compliance.gib' = any (permissions));

update public.staff_roles
   set permissions = array_append(permissions, 'compliance.kvkk'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager')
   and not ('compliance.kvkk' = any (permissions));

-- ---------------------------------------------------------------------------
-- Two pure helpers
-- ---------------------------------------------------------------------------

-- The Turkish tax number (VKN) checksum. For each of the first nine digits d at
-- position i (0 to 8): t = (d + 9 - i) mod 10; v = (t * 2^(9 - i)) mod 9, or 9
-- when t is not zero and v is; the check digit is (10 - sum(v) mod 10) mod 10.
create function app.is_vkn(candidate text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  digit int[];
  total int := 0;
  shifted int;
  weighted int;
  place int;
begin
  if candidate is null or candidate !~ '^[0-9]{10}$' then
    return false;
  end if;
  digit := array(
    select substr(candidate, step, 1)::int
      from generate_series(1, 10) as step
     order by step
  );
  for place in 0..8 loop
    shifted := (digit[place + 1] + 9 - place) % 10;
    weighted := (shifted * (2 ^ (9 - place))::int) % 9;
    if shifted <> 0 and weighted = 0 then
      weighted := 9;
    end if;
    total := total + weighted;
  end loop;
  return (10 - total % 10) % 10 = digit[10];
end;
$$;

revoke execute on function app.is_vkn(text) from public;

comment on function app.is_vkn(text) is
  'The Turkish tax number (VKN) checksum: ten digits, the last of which is derived from the first nine (ADR 0083).';

-- An identity number as a screen, a log or a ledger may show it: everything but
-- the last four characters is a star. A number of four or fewer is all stars.
create function app.tr_mask_identity(candidate text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when candidate is null then null
           when pg_catalog.char_length(candidate) <= 4
             then pg_catalog.repeat('*', pg_catalog.char_length(candidate))
           else pg_catalog.repeat('*', pg_catalog.char_length(candidate) - 4)
                || pg_catalog.right(candidate, 4)
         end;
$$;

revoke execute on function app.tr_mask_identity(text) from public;
grant execute on function app.tr_mask_identity(text) to ranza_app;

-- ---------------------------------------------------------------------------
-- tr_kbs_settings
-- ---------------------------------------------------------------------------

create table public.tr_kbs_settings (
  property_id     uuid primary key,
  organization_id uuid not null,
  facility_code   text not null,
  facility_type   text not null,
  endpoint_mode   text not null,
  enabled         boolean not null default false,
  updated_by      uuid references public.users (id) on delete restrict,
  updated_at      timestamptz not null default now(),

  constraint tr_kbs_settings_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict,
  constraint tr_kbs_settings_facility_code_check
    check (char_length(btrim(facility_code)) between 1 and 40),
  constraint tr_kbs_settings_facility_type_check
    check (facility_type in ('hotel', 'dormitory', 'hostel', 'apart')),
  constraint tr_kbs_settings_endpoint_mode_check
    check (endpoint_mode in ('xml_export', 'sandbox_http', 'live_http'))
);

create index tr_kbs_settings_organization_idx
  on public.tr_kbs_settings (organization_id);

comment on table public.tr_kbs_settings is
  'A Property''s KBS (police identity reporting) configuration: its facility code, what kind of facility it is and how reports leave. Written only by app.tr_kbs_save_settings(). Off until enabled (ADR 0083).';

alter table public.tr_kbs_settings enable row level security;
alter table public.tr_kbs_settings force row level security;

create policy tr_kbs_settings_read
  on public.tr_kbs_settings for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.can_use_capability(property_id, 'turkey_pack', 'turkey_pack')
    and (app.has_organization_permission(organization_id, 'compliance.view')
         or app.has_organization_permission(organization_id, 'compliance.kbs'))
  );

revoke all on public.tr_kbs_settings from ranza_app;
grant select on public.tr_kbs_settings to ranza_app;

-- ---------------------------------------------------------------------------
-- tr_kbs_dispatches
-- ---------------------------------------------------------------------------

create table public.tr_kbs_dispatches (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null,
  property_id            uuid not null,
  stay_id                uuid not null,
  guest_id               uuid not null,
  event_kind             text not null,
  document_type          text not null,
  document_number_masked text not null,
  payload_sha256         text not null,
  payload_xml            text not null,
  status                 text not null default 'pending',
  external_reference     text,
  error_message          text,
  attempt_count          integer not null default 0,
  idempotency_key        text not null,
  created_by             uuid not null references public.users (id) on delete restrict,
  created_at             timestamptz not null default now(),
  submitted_at           timestamptz,

  constraint tr_kbs_dispatches_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict,
  constraint tr_kbs_dispatches_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id) on delete restrict,
  constraint tr_kbs_dispatches_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id) on delete restrict,
  constraint tr_kbs_dispatches_event_kind_check
    check (event_kind in ('check_in', 'check_out', 'room_change')),
  constraint tr_kbs_dispatches_document_type_check
    check (document_type in ('tc_kimlik', 'passport', 'foreign_id')),
  constraint tr_kbs_dispatches_masked_check
    check (document_number_masked ~ '^[*]*[A-Z0-9]{0,4}$'
           and char_length(document_number_masked) between 1 and 40),
  constraint tr_kbs_dispatches_sha_check
    check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  constraint tr_kbs_dispatches_payload_check
    check (payload_xml like '<?xml%' and char_length(payload_xml) <= 100000),
  constraint tr_kbs_dispatches_status_check
    check (status in ('pending', 'submitted', 'acknowledged', 'failed')),
  constraint tr_kbs_dispatches_attempts_check check (attempt_count >= 0),
  constraint tr_kbs_dispatches_key_check
    check (char_length(idempotency_key) between 8 and 120),
  constraint tr_kbs_dispatches_key_unique unique (organization_id, idempotency_key),
  constraint tr_kbs_dispatches_submitted_dated
    check ((status in ('submitted', 'acknowledged')) = (submitted_at is not null)
           or status in ('pending', 'failed')),
  constraint tr_kbs_dispatches_failure_explained
    check ((status = 'failed') = (error_message is not null)),
  constraint tr_kbs_dispatches_acknowledged_referenced
    check (status <> 'acknowledged' or external_reference is not null)
);

create index tr_kbs_dispatches_property_idx
  on public.tr_kbs_dispatches (property_id, created_at desc);
create index tr_kbs_dispatches_stay_idx
  on public.tr_kbs_dispatches (stay_id, event_kind);
create index tr_kbs_dispatches_open_idx
  on public.tr_kbs_dispatches (property_id, status)
  where status in ('pending', 'failed');

comment on table public.tr_kbs_dispatches is
  'The KBS submission ledger: one row per report of a Guest''s check-in, check-out or room change. Never deleted. It keeps the identity number masked and the SHA-256 of the payload as sent; the full number is read when the report is built, by app.tr_kbs_identity_for_stay(), and is not kept here (ADR 0083). Written by app.tr_kbs_record_dispatch(), moved by app.tr_kbs_mark_dispatch().';
comment on column public.tr_kbs_dispatches.payload_xml is
  'The <KbsBildirim> payload with the identity number masked. Its hash is payload_sha256, taken over the payload with the real number, which is how a download is checked against what was sent.';

-- A report is written once. What moves is its progress, never what it said and
-- never who it was about: status, the reference the other end gave, the reason
-- it failed, how many tries, and when it went. And only along the path a report
-- can take.
create function public.tr_kbs_dispatches_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE' then
    raise exception 'a KBS dispatch is never deleted: it is the record of what was reported'
      using errcode = '55000';
  end if;

  if (pg_catalog.to_jsonb(new)
        - 'status' - 'external_reference' - 'error_message'
        - 'attempt_count' - 'submitted_at')
     is distinct from
     (pg_catalog.to_jsonb(old)
        - 'status' - 'external_reference' - 'error_message'
        - 'attempt_count' - 'submitted_at') then
    raise exception 'a KBS dispatch says what it said: only its progress moves'
      using errcode = '55000';
  end if;

  if new.status <> old.status
     and not ((old.status = 'pending' and new.status in ('submitted', 'failed'))
              or (old.status = 'submitted' and new.status in ('acknowledged', 'failed'))
              or (old.status = 'failed' and new.status = 'pending')) then
    raise exception 'a KBS dispatch does not go from % to %', old.status, new.status
      using errcode = '55000';
  end if;

  if new.attempt_count < old.attempt_count then
    raise exception 'a KBS dispatch does not forget a try'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger tr_kbs_dispatches_guard_trg
  before update or delete on public.tr_kbs_dispatches
  for each row
  execute function public.tr_kbs_dispatches_guard();

create function public.tr_kbs_dispatches_never_truncated()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'a KBS dispatch is never deleted: it is the record of what was reported'
    using errcode = '55000';
end;
$$;

create trigger tr_kbs_dispatches_never_truncated_trg
  before truncate on public.tr_kbs_dispatches
  for each statement
  execute function public.tr_kbs_dispatches_never_truncated();

alter table public.tr_kbs_dispatches enable row level security;
alter table public.tr_kbs_dispatches force row level security;

create policy tr_kbs_dispatches_read
  on public.tr_kbs_dispatches for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.can_use_capability(property_id, 'turkey_pack', 'turkey_pack')
    and (app.has_organization_permission(organization_id, 'compliance.view')
         or app.has_organization_permission(organization_id, 'compliance.kbs'))
  );

revoke all on public.tr_kbs_dispatches from ranza_app;
grant select on public.tr_kbs_dispatches to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kbs_save_settings
-- ---------------------------------------------------------------------------

create function app.tr_kbs_save_settings(
  p_property_id uuid,
  p_facility_code text,
  p_facility_type text,
  p_endpoint_mode text,
  p_enabled boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.properties%rowtype;
  code text := pg_catalog.btrim(coalesce(p_facility_code, ''));
begin
  select property.* into target
    from public.properties as property
   where property.id = p_property_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.kbs') then
    raise exception 'that KBS configuration cannot be saved'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(code) not between 1 and 40
     or p_facility_type is null
     or p_facility_type not in ('hotel', 'dormitory', 'hostel', 'apart')
     or p_endpoint_mode is null
     or p_endpoint_mode not in ('xml_export', 'sandbox_http', 'live_http')
     or p_enabled is null then
    raise exception 'a facility code, a facility type and how reports leave are required'
      using errcode = 'RZK01';
  end if;

  insert into public.tr_kbs_settings
    (property_id, organization_id, facility_code, facility_type, endpoint_mode,
     enabled, updated_by, updated_at)
  values
    (target.id, target.organization_id, code, p_facility_type, p_endpoint_mode,
     p_enabled, app.current_user_id(), pg_catalog.now())
  on conflict (property_id) do update
    set facility_code = excluded.facility_code,
        facility_type = excluded.facility_type,
        endpoint_mode = excluded.endpoint_mode,
        enabled = excluded.enabled,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'kbs_settings.saved',
    'property', target.id,
    pg_catalog.jsonb_build_object(
      'facilityType', p_facility_type,
      'endpointMode', p_endpoint_mode,
      'enabled', p_enabled)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_kbs.settings_saved',
    pg_catalog.jsonb_build_object(
      'propertyId', target.id,
      'enabled', p_enabled)
  );
end;
$$;

comment on function app.tr_kbs_save_settings(uuid, text, text, text, boolean) is
  'Saves a Property''s KBS configuration for a caller holding compliance.kbs at a Property that has the turkey_pack capability, and records it (ADR 0083).';

revoke execute on function app.tr_kbs_save_settings(uuid, text, text, text, boolean) from public;
grant execute on function app.tr_kbs_save_settings(uuid, text, text, text, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kbs_queue: what has not been reported yet
-- ---------------------------------------------------------------------------

-- A Stay is owed a check-in report once it is in house or gone and has none, and
-- a check-out report once it has departed after one was made. Stays that began
-- more than forty-five days ago and are gone are history from before the pack
-- was turned on, and are not offered as work. The identity is described, never
-- shown: its kind, the last four characters, and whether it would pass.
create function app.tr_kbs_queue(p_property_id uuid)
returns table (
  out_stay_id uuid,
  out_event_kind text,
  out_guest_name text,
  out_unit_name text,
  out_starts_on date,
  out_ends_on date,
  out_document_type text,
  out_document_masked text,
  out_identity_valid boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.properties%rowtype;
  today date;
begin
  select property.* into target
    from public.properties as property
   where property.id = p_property_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.id, 'turkey_pack', 'turkey_pack')
     or not (app.has_organization_permission(target.organization_id, 'compliance.kbs')
             or app.has_organization_permission(target.organization_id, 'compliance.view')) then
    raise exception 'that KBS queue cannot be read'
      using errcode = '42501';
  end if;

  today := app.property_today(target.id);

  return query
  select stay.id,
         wanted.event_kind,
         guest.full_name,
         unit.name,
         stay.starts_on,
         stay.ends_on,
         case particulars.document_type
           when 'tc_kimlik' then 'tc_kimlik'
           when 'passport' then 'passport'
           when 'residence_permit' then 'foreign_id'
         end,
         app.tr_mask_identity(particulars.document_number),
         case particulars.document_type
           when 'tc_kimlik' then app.is_tc_kimlik(particulars.document_number)
           when 'passport' then true
           when 'residence_permit' then true
           else false
         end
    from public.stays as stay
    join public.reservations as booking on booking.id = stay.reservation_id
    join public.guests as guest on guest.id = booking.guest_id
    join public.accommodation_units as unit on unit.id = stay.accommodation_unit_id
    left join public.guest_particulars as particulars on particulars.guest_id = guest.id
    cross join lateral (
      values ('check_in'), ('check_out')
    ) as wanted (event_kind)
   where stay.property_id = target.id
     and guest.anonymized_at is null
     and stay.status in ('in_house', 'departed')
     and (stay.status = 'in_house' or stay.starts_on >= today - 45)
     and (
       (wanted.event_kind = 'check_in'
        and not exists (
          select 1 from public.tr_kbs_dispatches as sent
           where sent.stay_id = stay.id and sent.event_kind = 'check_in'))
       or
       (wanted.event_kind = 'check_out'
        and stay.status = 'departed'
        and exists (
          select 1 from public.tr_kbs_dispatches as sent
           where sent.stay_id = stay.id and sent.event_kind = 'check_in')
        and not exists (
          select 1 from public.tr_kbs_dispatches as sent
           where sent.stay_id = stay.id and sent.event_kind = 'check_out'))
     )
   order by stay.starts_on, guest.full_name, wanted.event_kind;
end;
$$;

comment on function app.tr_kbs_queue(uuid) is
  'The check-ins and check-outs at a Property that have not been reported to KBS, with the identity described and never shown. Needs compliance.kbs or compliance.view (ADR 0083).';

revoke execute on function app.tr_kbs_queue(uuid) from public;
grant execute on function app.tr_kbs_queue(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kbs_identity_for_stay: the one place a number is read out for a report
-- ---------------------------------------------------------------------------

create function app.tr_kbs_identity_for_stay(p_stay_id uuid)
returns table (
  out_stay_id uuid,
  out_guest_id uuid,
  out_full_name text,
  out_date_of_birth date,
  out_nationality text,
  out_document_type text,
  out_document_number text,
  out_unit_name text,
  out_starts_on date,
  out_ends_on date
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target record;
  kind text;
begin
  select stay.id, stay.organization_id, stay.property_id, stay.starts_on,
         stay.ends_on, stay.status, guest.id as guest_id, guest.full_name,
         guest.anonymized_at, unit.name as unit_name,
         particulars.date_of_birth, particulars.nationality,
         particulars.document_type, particulars.document_number
    into target
    from public.stays as stay
    join public.reservations as booking on booking.id = stay.reservation_id
    join public.guests as guest on guest.id = booking.guest_id
    join public.accommodation_units as unit on unit.id = stay.accommodation_unit_id
    left join public.guest_particulars as particulars on particulars.guest_id = guest.id
   where stay.id = p_stay_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.kbs') then
    raise exception 'that identity cannot be read for a report'
      using errcode = '42501';
  end if;

  kind := case target.document_type
            when 'tc_kimlik' then 'tc_kimlik'
            when 'passport' then 'passport'
            when 'residence_permit' then 'foreign_id'
          end;
  if target.anonymized_at is not null or kind is null or target.document_number is null then
    raise exception 'that Guest has no identity document a report can carry'
      using errcode = 'RZK02';
  end if;
  if kind = 'tc_kimlik' and not app.is_tc_kimlik(target.document_number) then
    raise exception 'that T.C. kimlik number does not pass its checksum'
      using errcode = 'RZK02';
  end if;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'kbs_identity.revealed',
    'stay', target.id,
    pg_catalog.jsonb_build_object('documentType', kind)
  );

  return query
  select target.id, target.guest_id, target.full_name, target.date_of_birth,
         target.nationality, kind, target.document_number, target.unit_name,
         target.starts_on, target.ends_on;
end;
$$;

comment on function app.tr_kbs_identity_for_stay(uuid) is
  'Reads a Stay''s Guest identity for building a KBS report, for a caller holding compliance.kbs, and records that it was read, with the kind of document and never the number (ADR 0083).';

revoke execute on function app.tr_kbs_identity_for_stay(uuid) from public;
grant execute on function app.tr_kbs_identity_for_stay(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kbs_record_dispatch
-- ---------------------------------------------------------------------------

create function app.tr_kbs_record_dispatch(
  p_stay_id uuid,
  p_event_kind text,
  p_payload_sha256 text,
  p_payload_xml text,
  p_idempotency_key text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target record;
  settings public.tr_kbs_settings%rowtype;
  earlier public.tr_kbs_dispatches%rowtype;
  kind text;
  dispatch_id uuid;
begin
  select stay.id, stay.organization_id, stay.property_id, stay.status,
         guest.id as guest_id, guest.anonymized_at,
         particulars.document_type, particulars.document_number
    into target
    from public.stays as stay
    join public.reservations as booking on booking.id = stay.reservation_id
    join public.guests as guest on guest.id = booking.guest_id
    left join public.guest_particulars as particulars on particulars.guest_id = guest.id
   where stay.id = p_stay_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.kbs') then
    raise exception 'that report cannot be recorded'
      using errcode = '42501';
  end if;

  if p_idempotency_key is null
     or pg_catalog.char_length(p_idempotency_key) not between 8 and 120
     or p_event_kind is null
     or p_event_kind not in ('check_in', 'check_out', 'room_change')
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or p_payload_xml is null or p_payload_xml not like '<?xml%' then
    raise exception 'a report names its kind, its payload, the hash of it and an idempotency key'
      using errcode = 'RZK03';
  end if;

  -- The same key is the same request, once: it answers with what it wrote.
  select sent.* into earlier
    from public.tr_kbs_dispatches as sent
   where sent.organization_id = target.organization_id
     and sent.idempotency_key = p_idempotency_key;
  if found then
    if earlier.stay_id <> target.id or earlier.event_kind <> p_event_kind then
      raise exception 'that idempotency key was used for a different report'
        using errcode = 'RZK05';
    end if;
    return earlier.id;
  end if;

  select configured.* into settings
    from public.tr_kbs_settings as configured
   where configured.property_id = target.property_id;
  if not found or not settings.enabled then
    raise exception 'KBS reporting is not turned on at this Property'
      using errcode = 'RZK04';
  end if;

  if (p_event_kind = 'check_in' and target.status not in ('in_house', 'departed'))
     or (p_event_kind = 'check_out' and target.status <> 'departed')
     or (p_event_kind = 'room_change' and target.status <> 'in_house') then
    raise exception 'that Stay is not in the state this report is about'
      using errcode = 'RZK06';
  end if;

  kind := case target.document_type
            when 'tc_kimlik' then 'tc_kimlik'
            when 'passport' then 'passport'
            when 'residence_permit' then 'foreign_id'
          end;
  if target.anonymized_at is not null or kind is null or target.document_number is null then
    raise exception 'that Guest has no identity document a report can carry'
      using errcode = 'RZK02';
  end if;
  if kind = 'tc_kimlik' and not app.is_tc_kimlik(target.document_number) then
    raise exception 'that T.C. kimlik number does not pass its checksum'
      using errcode = 'RZK02';
  end if;

  insert into public.tr_kbs_dispatches
    (organization_id, property_id, stay_id, guest_id, event_kind, document_type,
     document_number_masked, payload_sha256, payload_xml, status,
     idempotency_key, created_by)
  values
    (target.organization_id, target.property_id, target.id, target.guest_id,
     p_event_kind, kind, app.tr_mask_identity(target.document_number),
     p_payload_sha256, p_payload_xml, 'pending', p_idempotency_key,
     app.current_user_id())
  returning id into dispatch_id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'kbs_dispatch.recorded',
    'kbs_dispatch', dispatch_id,
    pg_catalog.jsonb_build_object(
      'stayId', target.id,
      'eventKind', p_event_kind,
      'documentType', kind)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_kbs.dispatch_recorded',
    pg_catalog.jsonb_build_object(
      'dispatchId', dispatch_id,
      'propertyId', target.property_id,
      'stayId', target.id,
      'eventKind', p_event_kind)
  );

  return dispatch_id;
end;
$$;

comment on function app.tr_kbs_record_dispatch(uuid, text, text, text, text) is
  'Writes a KBS report to the ledger as pending, masking the identity number it carries, idempotent on its key. Needs compliance.kbs, the turkey_pack capability and KBS turned on at the Property (ADR 0083).';

revoke execute on function app.tr_kbs_record_dispatch(uuid, text, text, text, text) from public;
grant execute on function app.tr_kbs_record_dispatch(uuid, text, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kbs_mark_dispatch
-- ---------------------------------------------------------------------------

create function app.tr_kbs_mark_dispatch(
  p_dispatch_id uuid,
  p_status text,
  p_external_reference text default null,
  p_error_message text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.tr_kbs_dispatches%rowtype;
  reference text := nullif(pg_catalog.btrim(coalesce(p_external_reference, '')), '');
  failure text := nullif(pg_catalog.btrim(coalesce(p_error_message, '')), '');
begin
  select sent.* into target
    from public.tr_kbs_dispatches as sent
   where sent.id = p_dispatch_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.kbs') then
    raise exception 'that report cannot be moved'
      using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('pending', 'submitted', 'acknowledged', 'failed')
     or (p_status = 'failed') <> (failure is not null)
     or (p_status = 'acknowledged' and reference is null) then
    raise exception 'a failed report says why, and an acknowledged one carries the reference it was given'
      using errcode = 'RZK03';
  end if;

  if p_status = target.status then
    return;
  end if;

  if not ((target.status = 'pending' and p_status in ('submitted', 'failed'))
          or (target.status = 'submitted' and p_status in ('acknowledged', 'failed'))
          or (target.status = 'failed' and p_status = 'pending')) then
    raise exception 'a KBS report does not go from % to %', target.status, p_status
      using errcode = 'RZK07';
  end if;

  update public.tr_kbs_dispatches as sent
     set status = p_status,
         external_reference = case when p_status = 'pending' then null
                                   else coalesce(reference, sent.external_reference) end,
         error_message = case when p_status = 'failed' then pg_catalog.left(failure, 500) end,
         attempt_count = sent.attempt_count
                         + case when p_status in ('submitted', 'failed') then 1 else 0 end,
         submitted_at = case when p_status = 'submitted' then pg_catalog.now()
                             when p_status = 'acknowledged' then sent.submitted_at
                             end
   where sent.id = target.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'kbs_dispatch.moved',
    'kbs_dispatch', target.id,
    pg_catalog.jsonb_build_object(
      'from', target.status,
      'to', p_status,
      'eventKind', target.event_kind)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_kbs.dispatch_moved',
    pg_catalog.jsonb_build_object(
      'dispatchId', target.id,
      'propertyId', target.property_id,
      'status', p_status)
  );
end;
$$;

comment on function app.tr_kbs_mark_dispatch(uuid, text, text, text) is
  'Moves a KBS report along pending, submitted, acknowledged or failed (and failed back to pending to try again), counting the tries. Needs compliance.kbs; the trigger on the ledger holds the same path (ADR 0083).';

revoke execute on function app.tr_kbs_mark_dispatch(uuid, text, text, text) from public;
grant execute on function app.tr_kbs_mark_dispatch(uuid, text, text, text) to ranza_app;
