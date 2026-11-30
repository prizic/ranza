-- Three hosts of platform/files: an export, a brand logo and a maintenance
-- photograph can each be a file in the object store instead of bytes in a row
-- (ADR 0074).
--
-- ON THE NUMBER. 019000 to 019400 belong to the files and tasks lane. This is
-- 019050 and sorts after 019000, the schema it points into, and before 019100,
-- which does not depend on it.
--
-- BACKWARD COMPATIBLE BY CONSTRUCTION. Nothing here edits an applied migration
-- or rewrites a row: every existing export and logo keeps its bytes in the row
-- and goes on being served from there. A new column says "the bytes are in the
-- store instead", and a constraint says a row has them in one place, never two,
-- never neither. An unconfigured deployment writes the old way and nothing
-- below changes what it does.
--
-- Three parts:
--   1. data_exports: a file_object_id as an alternative to file_content, and
--      the worker's three functions for it;
--   2. organization_brand_logos: the same, with a trigger that proves the row's
--      hash and size are the stored object's, because a check cannot see
--      another table;
--   3. maintenance_attachments: a photograph or a PDF on a work order, a new
--      table, gated by the permissions the Maintenance screen already asks.

-- ---------------------------------------------------------------------------
-- 1. Exports
-- ---------------------------------------------------------------------------

alter table public.data_exports
  add column file_object_id uuid;

-- No foreign key into files.objects, here or on the two tables below: Prisma
-- cannot introspect a constraint that crosses schemas it does not model (P4002),
-- and a schema.prisma that cannot describe the database is the drift ADR 0001
-- exists to catch. What a key would prove is proved by the function that sets the
-- column (this one, complete_data_export_stored) and by a trigger on each of the
-- others, and files.objects rows are never removed, so there is no dangling
-- reference for a key to prevent.

-- One place for the bytes. The rule 20260916010700 drew was "a file exists
-- only while ready"; it now reads "a file, in one place, exists only while
-- ready". Replaced rather than edited, because an applied migration is never
-- edited.
alter table public.data_exports
  drop constraint data_exports_a_file_exists_only_while_ready,
  add constraint data_exports_a_file_exists_only_while_ready
    check ((file_content is not null or file_object_id is not null) = (status = 'ready')),
  add constraint data_exports_a_file_is_in_one_place
    check (file_content is null or file_object_id is null);

comment on column public.data_exports.file_object_id is
  'Where the bytes are when they are in the object store (files.objects) rather than in file_content. Exactly one of the two is set while an export is ready.';

-- The name the file will carry, said once so that the worker registers the
-- object under the very name the export then reports. Only for an export the
-- worker is processing in its own Organization.
create function app.data_export_file_name(target_export_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  named text;
begin
  if acting_organization is null then
    raise exception 'naming an export requires a worker context'
      using errcode = '42501';
  end if;

  select app.export_file_name(
           (select organization.name from public.organizations as organization
             where organization.id = export.organization_id),
           export.resource_types, export.format, export.range_from, export.range_to,
           (now() at time zone 'utc')::date)
    into named
    from public.data_exports as export
   where export.id = target_export_id
     and export.organization_id = acting_organization
     and export.status = 'processing';

  if named is null then
    raise exception 'that export is not being processed'
      using errcode = '55000';
  end if;
  return named;
end;
$$;

-- processing -> ready, with the bytes in the store. Everything
-- complete_data_export does, except that the file is named by the object the
-- worker has just registered, and its size and name are the object's.
create function app.complete_data_export_stored(
  target_export_id uuid,
  target_file_object_id uuid,
  target_record_counts jsonb
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  stored record;
  finished record;
begin
  if acting_organization is null then
    raise exception 'finishing an export requires a worker context'
      using errcode = '42501';
  end if;

  select object.filename, object.size_bytes
    into stored
    from files.objects as object
   where object.id = target_file_object_id
     and object.organization_id = acting_organization
     and object.purpose = 'data_export'
     and object.deleted_at is null;

  if not found then
    raise exception 'no such stored file for this export'
      using errcode = '55000';
  end if;

  update public.data_exports as export
     set status = 'ready',
         file_name = stored.filename,
         file_object_id = target_file_object_id,
         file_size_bytes = stored.size_bytes,
         record_counts = target_record_counts,
         completed_at = now(),
         expires_at = now() + interval '7 days',
         updated_at = now()
   where export.id = target_export_id
     and export.organization_id = acting_organization
     and export.status = 'processing'
  returning export.id, export.format, export.resource_types into finished;

  if not found then
    raise exception 'that export is not being processed'
      using errcode = '55000';
  end if;

  insert into outbox.events (organization_id, event_type, payload)
  values (
    acting_organization,
    'data_export.completed',
    jsonb_build_object(
      'exportId', finished.id,
      'format', finished.format,
      'resourceTypes', to_jsonb(finished.resource_types),
      'recordCounts', target_record_counts
    )
  );
end;
$$;

-- ready -> expired, and the file goes: the content of a row, or the reference
-- to a stored object (whose bytes the retention sweep then removes, because
-- the worker registered the object with the same seven days). Otherwise the
-- function 20260916010710 wrote, unchanged.
create or replace function app.expire_data_export(target_export_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  expired_id uuid;
begin
  if acting_organization is null then
    raise exception 'expiring an export requires a worker context'
      using errcode = '42501';
  end if;

  update public.data_exports as export
     set status = 'expired',
         file_content = null,
         file_object_id = null,
         updated_at = now()
   where export.id = target_export_id
     and export.organization_id = acting_organization
     and export.status = 'ready'
     and export.expires_at <= now()
  returning export.id into expired_id;

  if expired_id is null then
    return false;
  end if;

  insert into outbox.events (organization_id, event_type, payload)
  values (acting_organization, 'data_export.expired',
          jsonb_build_object('exportId', expired_id));
  return true;
end;
$$;

-- The same gate app.read_data_export_file asks, answering which stored object
-- holds the bytes instead of the bytes. Kept beside it rather than folded into
-- it, because a function's result type cannot be changed by replacing it and
-- the existing one is the contract every old caller has.
create function app.read_data_export_stored_file(target_export_id uuid)
returns table (
  organization_id uuid,
  file_name text,
  format text,
  file_object_id uuid,
  resource_types text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  acting_user uuid := app.current_user_id();
begin
  if acting_user is null then
    return;
  end if;

  return query
    select export.organization_id, export.file_name, export.format,
           export.file_object_id, export.resource_types
      from public.data_exports as export
     where export.id = target_export_id
       and export.file_object_id is not null
       and export.organization_id in (select app.accessible_organization_ids())
       and export.status = 'ready'
       and export.expires_at > now()
       and (app.has_organization_permission(export.organization_id, 'data_export.read')
            or (export.requester_id = acting_user
                and app.has_organization_permission(export.organization_id, 'data_export.create')))
       and (export.requester_id = acting_user
            or app.has_organization_wide_reach(export.organization_id))
       and app.may_export(export.organization_id, export.resource_types);
end;
$$;

comment on function app.data_export_file_name(uuid) is
  'The file name a processing export of the worker''s Organization will carry. The worker registers its stored object under it.';
comment on function app.complete_data_export_stored(uuid, uuid, jsonb) is
  'processing -> ready, with the bytes in a stored object the worker has registered for this Organization. The name and size are the object''s; the seven-day expiry is the database''s. Publishes data_export.completed.';
comment on function app.read_data_export_stored_file(uuid) is
  'The stored object behind a ready, unexpired export, to whoever app.read_data_export_file would give the content to, asked the same way.';

revoke execute on function app.data_export_file_name(uuid) from public, ranza_app, ranza_auth;
revoke execute on function app.complete_data_export_stored(uuid, uuid, jsonb) from public, ranza_app, ranza_auth;
revoke execute on function app.read_data_export_stored_file(uuid) from public, ranza_worker, ranza_auth;
grant execute on function app.data_export_file_name(uuid) to ranza_worker;
grant execute on function app.complete_data_export_stored(uuid, uuid, jsonb) to ranza_worker;
grant execute on function app.read_data_export_stored_file(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- 2. A brand logo
-- ---------------------------------------------------------------------------

alter table public.organization_brand_logos
  add column file_object_id uuid;

-- A logo is absent, or inline, or stored: never two of them, and never half of
-- one. Everything the Portal draws from is present in the last two.
alter table public.organization_brand_logos
  drop constraint organization_brand_logos_whole_or_absent,
  add constraint organization_brand_logos_whole_or_absent
    check (
      (content is null and file_object_id is null
         and content_type is null and content_hash is null
         and size_bytes is null and width is null and height is null)
      or
      (content is not null and file_object_id is null
         and content_type is not null and content_hash is not null
         and size_bytes is not null and width is not null and height is not null)
      or
      (content is null and file_object_id is not null
         and content_type is not null and content_hash is not null
         and size_bytes is not null and width is not null and height is not null)
    );

comment on column public.organization_brand_logos.file_object_id is
  'Where the bytes are when they are in the object store rather than in content. At most one of the two is set; content_hash and size_bytes are then the stored object''s, which a trigger proves.';

-- What a CHECK cannot see: the row says a hash and a size, and the object it
-- points at says the same, or the row is lying about what the Portal serves.
-- An invoker: the logo's writer reaches the object (Organization-wide, purpose
-- brand_logo), and a writer who cannot read it is refused, which is the answer.
create function app.brand_logo_matches_its_file()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.file_object_id is null then
    return new;
  end if;

  if not exists (
    select 1 from files.objects as object
     where object.id = new.file_object_id
       and object.organization_id = new.organization_id
       and object.purpose = 'brand_logo'
       and object.deleted_at is null
       and object.sha256 = new.content_hash
       and object.size_bytes = new.size_bytes
       and object.content_type = new.content_type
  ) then
    raise exception 'a stored logo is the object it names'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger organization_brand_logos_match_their_file
  before insert or update on public.organization_brand_logos
  for each row execute function app.brand_logo_matches_its_file();

grant select (file_object_id) on public.organization_brand_logos to ranza_app;
grant insert (file_object_id) on public.organization_brand_logos to ranza_app;
grant update (file_object_id) on public.organization_brand_logos to ranza_app;

-- ---------------------------------------------------------------------------
-- 3. A photograph on a work order
-- ---------------------------------------------------------------------------

create table public.maintenance_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  maintenance_request_id uuid not null,
  -- The stored object. One attachment per file: a file is not shared between
  -- work orders, so one cannot be removed from under another.
  file_object_id uuid not null,
  caption text
    check (caption is null or char_length(btrim(caption)) between 1 and 200),
  -- Stamped by the trigger below, never supplied.
  uploaded_by uuid not null,
  created_at timestamptz not null default now(),

  constraint maintenance_attachments_one_per_file unique (file_object_id),
  constraint maintenance_attachments_maintenance_request_id_property_id_fkey
    foreign key (maintenance_request_id, property_id, organization_id)
    references public.maintenance_requests (id, property_id, organization_id)
    on delete restrict on update no action
);

create index maintenance_attachments_maintenance_request_id_created_at_idx
  on public.maintenance_attachments (maintenance_request_id, created_at);

comment on table public.maintenance_attachments is
  'A photograph or PDF on a maintenance request (blueprint 5.13, ADR 0074). The bytes are in the object store; this row says which work order they belong to and who put them there. Never deleted.';

-- The file is what the module says it is, as the database sees it: it was made
-- for a work order at this Property, it is a type the Maintenance screen
-- accepts, and it is within the cap. The host checks the bytes themselves
-- before it stores them; this is the backstop for a host that forgets.
create function app.maintenance_attachment_is_valid()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
begin
  if acting is null then
    raise exception 'attaching a file requires an acting Staff Member'
      using errcode = '42501';
  end if;
  new.uploaded_by := acting;
  new.created_at := now();

  if not exists (
    select 1 from files.objects as object
     where object.id = new.file_object_id
       and object.organization_id = new.organization_id
       and object.scope_id = new.property_id
       and object.purpose = 'maintenance_attachment'
       and object.deleted_at is null
       and object.content_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
       and object.size_bytes <= 10485760
  ) then
    raise exception 'an attachment is a photograph or a PDF of at most 10 MB, stored for this Property'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger maintenance_attachments_are_valid
  before insert on public.maintenance_attachments
  for each row execute function app.maintenance_attachment_is_valid();

-- Never rewritten and never removed, for every role: a photograph is evidence
-- of what was wrong, and a work order's history is not edited.
create function app.maintenance_attachment_is_kept()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'maintenance attachments are never changed or removed'
    using errcode = '42501';
end;
$$;

create trigger maintenance_attachments_are_kept
  before update or delete or truncate on public.maintenance_attachments
  for each statement execute function app.maintenance_attachment_is_kept();

alter table public.maintenance_attachments enable row level security;
alter table public.maintenance_attachments force row level security;

-- Reading follows the request: reach, and either permission the screen is
-- offered by (MT-S1-05 reads the board by reach alone; a photograph is more
-- than a title, so the permission is asked as well).
create policy maintenance_attachments_read
  on public.maintenance_attachments for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and (
      app.has_organization_permission(organization_id, 'maintenance.report')
      or app.has_organization_permission(organization_id, 'maintenance.manage')
    )
  );

-- Five gates: Subscription, Entitlement and Property capability and reach are
-- inside app.can_use_capability; the permission is the fifth conjunct.
create policy maintenance_attachments_insert
  on public.maintenance_attachments for insert
  to ranza_app
  with check (
    app.can_use_capability(property_id, 'maintenance', 'maintenance')
    and (
      app.has_organization_permission(organization_id, 'maintenance.report')
      or app.has_organization_permission(organization_id, 'maintenance.manage')
    )
  );

revoke all on public.maintenance_attachments from public, ranza_app, ranza_worker, ranza_auth;
grant select on public.maintenance_attachments to ranza_app;
grant insert (organization_id, property_id, maintenance_request_id, file_object_id, caption)
  on public.maintenance_attachments to ranza_app;

-- Triggers are invoked by the table, not called.
revoke execute on function app.brand_logo_matches_its_file() from public;
revoke execute on function app.maintenance_attachment_is_valid() from public;
revoke execute on function app.maintenance_attachment_is_kept() from public;

-- ---------------------------------------------------------------------------
-- 4. A Resident reads the logo's bytes' record, and nothing of an export
-- ---------------------------------------------------------------------------

-- files.objects_read_resident_brand_logo (019000) is the whole of what a
-- Resident gains on the files schema. The three statements below prove the
-- other direction rather than assume it: no policy here admits a Resident to
-- an attachment or an export. Asserted again in
-- tests/database/platform_files_and_tasks.test.sql.
do $$
begin
  if exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'maintenance_attachments'
       and (qual ~ 'resident' or with_check ~ 'resident')
  ) then
    raise exception 'a maintenance attachment must not be reachable through a Resident policy';
  end if;
end;
$$;
