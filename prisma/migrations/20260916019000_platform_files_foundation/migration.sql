-- platform/files — the record of a file that lives in an object store, and of
-- everybody who touched it (ADR 0074).
--
-- ON THE NUMBER. 019000 to 019400 belong to the files and tasks lane.
--
-- Owned by packages/platform/files (ADR 0008), and reusable, so it knows
-- nothing about what a file is for: `purpose` is a lower-case token the caller
-- chooses, `organization_id` and `scope_id` are opaque scopes this module never
-- learns the meaning of. The same arrangement as notifications.messages and
-- audit.records, for the same reason — blueprint 9.8 forbids a platform module
-- from naming what a host is made of.
--
-- What is stored where: the BYTES live in an object store (S3-compatible, local
-- disk for a laptop), and this schema holds the record that they exist — where,
-- how big, which hash, who put them there, when they may go. A row here without
-- bytes in the store is a repairable fault the host can see (the hash is the
-- proof); bytes in the store with no row are unreachable by design, because
-- nothing but this table says where they are.
--
-- The shape of the access is the notifications one, and it is the strict one:
--   - a request holds COLUMN-LIST grants only, never a table-level write grant
--     (IG-01 sweeps every schema and fails on one);
--   - the worker holds NO grant and reaches the table through four functions
--     that each name app.worker_organization_id() first;
--   - an object is never removed: deleting is stamping deleted_at, and the
--     access log is append-only for every role including the owner.
--
-- No Prisma-generated section. A module that owns a schema reaches it with raw
-- SQL through its injected client, so prisma/schema.prisma models none of this.

create schema files;

comment on schema files is
  'Owned by packages/platform/files. The record of files held in an object store, and an append-only log of who uploaded, downloaded and deleted them.';

-- ---------------------------------------------------------------------------
-- The record
-- ---------------------------------------------------------------------------

create table files.objects (
  -- Chosen by the caller before the bytes are stored, because the object key
  -- carries it: a row and its key can then be written in either order and still
  -- name each other.
  id uuid primary key default gen_random_uuid(),

  -- Opaque tenancy scope, with no foreign key, exactly as outbox.events and
  -- notifications.messages have none.
  organization_id uuid not null,

  -- A place inside the Organization the file belongs to, or null for the
  -- whole Organization. Opaque to this module; the policies below read it as
  -- the host's own reach.
  scope_id uuid,

  -- What the file is for, a name the host chooses. The module never reads it
  -- for meaning; a host maps it to the permission that may fetch the bytes.
  purpose text not null
    check (purpose ~ '^[a-z][a-z0-9_]*$' and length(purpose) <= 80),

  storage_driver text not null
    check (storage_driver in ('s3', 'local', 'memory')),
  bucket text not null
    check (btrim(bucket) <> '' and length(bucket) <= 255),
  object_key text not null
    check (btrim(object_key) <> '' and length(object_key) <= 1024
           -- A key is a path in a store that may be a disk. Never one that
           -- climbs, never an absolute one.
           and object_key !~ '(^|/)\.\.(/|$)'
           and object_key !~ '^/'),

  -- As supplied, bounded, and never trusted for what the bytes are: the host
  -- checks the content itself before it stores them.
  filename text not null
    check (btrim(filename) <> '' and length(filename) <= 255
           and filename !~ '[[:cntrl:]/\\]'),
  content_type text not null
    check (content_type ~ '^[a-z0-9][a-z0-9!#$&^_.+-]*/[a-z0-9][a-z0-9!#$&^_.+-]*$'
           and length(content_type) <= 127),

  -- 50 MiB, the ceiling for anything a host may store. A host narrows it per
  -- purpose; the database holds the outer bound whatever a host says.
  size_bytes bigint not null
    check (size_bytes > 0 and size_bytes <= 52428800),
  -- Lower-case hex SHA-256 of the bytes, computed before they were stored and
  -- checked again by every store that reads them back.
  sha256 text not null
    check (sha256 ~ '^[a-f0-9]{64}$'),

  -- Whoever was acting when the row was written. Stamped by the trigger below,
  -- never supplied: null for a job that has no acting Staff Member.
  uploaded_by uuid,

  -- When the bytes may be removed by the retention sweep. Null: kept until
  -- somebody deletes them.
  retention_until timestamptz,
  deleted_at timestamptz,

  created_at timestamptz not null default now(),

  constraint objects_one_per_key unique (bucket, object_key),
  -- The target of the access log's composite key, so an entry cannot name an
  -- object of another Organization.
  constraint objects_id_organization_key unique (id, organization_id)
);

create index objects_scope_idx
  on files.objects (organization_id, created_at desc)
  where deleted_at is null;

-- Partial on exactly the predicate the retention sweep finds work with, so a
-- store with a million kept files costs the same to sweep as an empty one.
create index objects_retention_idx
  on files.objects (retention_until)
  where deleted_at is null and retention_until is not null;

comment on table files.objects is
  'One row per stored file: where the bytes are, their size and SHA-256, who put them there, when they may go. Never deleted; deleted_at says the bytes were removed (ADR 0074).';
comment on column files.objects.purpose is
  'What the file is for, chosen by the host. Not interpreted here. Residents read purpose brand_logo only; everything else is Staff.';
comment on column files.objects.sha256 is
  'Hex SHA-256 of the bytes as stored. Every store checks it again on a read, so a bucket that was edited under us is an error and not a download.';

-- ---------------------------------------------------------------------------
-- Who touched it
-- ---------------------------------------------------------------------------

create table files.access_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  object_id uuid not null,
  action text not null
    check (action in ('upload', 'download', 'delete')),
  -- Stamped by the trigger below from the acting user; null for a job.
  actor_user_id uuid,
  occurred_at timestamptz not null default now(),

  constraint access_logs_object_fkey
    foreign key (object_id, organization_id)
    references files.objects (id, organization_id) on delete restrict
);

create index access_logs_object_idx
  on files.access_logs (object_id, occurred_at);
create index access_logs_scope_idx
  on files.access_logs (organization_id, occurred_at desc);

comment on table files.access_logs is
  'Append-only. One row per upload, download and delete of a stored file, so "who fetched that" has an answer that survives the file.';

-- ---------------------------------------------------------------------------
-- History is not rewritten
-- ---------------------------------------------------------------------------

-- A trigger, not only a missing grant: the grant stops a role, the trigger stops
-- everybody, including the owner that a migration runs as. Statement-level so a
-- TRUNCATE is stopped by the same function (the arrangement of
-- notifications.delivery_attempts and audit.records).
create function files.forbid_rewrite()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger access_logs_append_only
  before update or delete or truncate on files.access_logs
  for each statement
  execute function files.forbid_rewrite();

-- An object row is written once and then only ever marked deleted. What it
-- says about the bytes (where, how big, which hash) is a statement about
-- something that existed, and rewriting it would make that statement false.
create function files.object_is_kept()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or tg_op = 'TRUNCATE' then
    raise exception 'files.objects are never removed; the bytes are, and the row says so'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    -- Whoever wrote it is the database's to say.
    new.uploaded_by := app.current_user_id();
    new.deleted_at := null;
    new.created_at := now();
    return new;
  end if;

  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.scope_id is distinct from old.scope_id
     or new.purpose is distinct from old.purpose
     or new.storage_driver is distinct from old.storage_driver
     or new.bucket is distinct from old.bucket
     or new.object_key is distinct from old.object_key
     or new.filename is distinct from old.filename
     or new.content_type is distinct from old.content_type
     or new.size_bytes is distinct from old.size_bytes
     or new.sha256 is distinct from old.sha256
     or new.uploaded_by is distinct from old.uploaded_by
     or new.retention_until is distinct from old.retention_until
     or new.created_at is distinct from old.created_at then
    raise exception 'what a stored file is, and who put it there, is never rewritten'
      using errcode = '23514';
  end if;

  if old.deleted_at is not null and new.deleted_at is distinct from old.deleted_at then
    raise exception 'a deleted file stays deleted'
      using errcode = '23514';
  end if;

  if new.deleted_at is not null then
    new.deleted_at := now();
  end if;
  return new;
end;
$$;

create trigger objects_are_kept
  before insert or update on files.objects
  for each row execute function files.object_is_kept();

create trigger objects_are_never_removed
  before delete or truncate on files.objects
  for each statement execute function files.object_is_kept();

create function files.access_is_stamped()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.actor_user_id := app.current_user_id();
  new.occurred_at := now();
  return new;
end;
$$;

create trigger access_logs_are_stamped
  before insert on files.access_logs
  for each row execute function files.access_is_stamped();

-- ---------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------

alter table files.objects enable row level security;
alter table files.objects force row level security;
alter table files.access_logs enable row level security;
alter table files.access_logs force row level security;

-- Reading the RECORD of a file is bounded by the place it belongs to: a file
-- with a place is reached by whoever reaches the place, and a file with none
-- belongs to the whole Organization and is readable by any member of it. That
-- last half is the compromise: an export spans Properties and a Staff Member
-- assigned to one of them may have requested it, so "reach all of it" would
-- refuse them their own download. The record holds a name, a size, a hash and
-- a location, never the bytes, and a request holds no credential for the
-- store. WHAT a Staff Member may do with a file is the host's own table: an
-- attachment, an export, a logo each carry the permission that decides whether
-- the bytes are fetched (ADR 0074).
create policy objects_read_reach
  on files.objects for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and (scope_id is null or scope_id in (select app.accessible_property_ids()))
  );

-- A Resident reads the metadata of the logo of an Organization they have a
-- current Stay with, and of nothing else (ADR 0009): the Portal draws the
-- brand, and the bytes cannot be fetched without the record that says where.
-- A separate policy so that widening Staff reach never widens the Portal, and
-- the reverse.
create policy objects_read_resident_brand_logo
  on files.objects for select
  to ranza_app
  using (
    purpose = 'brand_logo'
    and deleted_at is null
    and organization_id in (select app.resident_organization_ids())
  );

create policy objects_insert_reach
  on files.objects for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.current_user_id() is not null
    and (
      (scope_id is not null and scope_id in (select app.accessible_property_ids()))
      or (scope_id is null and app.has_organization_wide_reach(organization_id))
    )
  );

create policy objects_update_reach
  on files.objects for update
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and (
      (scope_id is not null and scope_id in (select app.accessible_property_ids()))
      or (scope_id is null and app.has_organization_wide_reach(organization_id))
    )
  )
  with check (
    organization_id in (select app.accessible_organization_ids())
  );

-- Who fetched what is an audit question, so it is asked the way the audit log
-- is (ADR 0031): audit.read, in that Organization.
create policy access_logs_read_audit
  on files.access_logs for select
  to ranza_app
  using (app.has_organization_permission(organization_id, 'audit.read'));

-- Anybody who stored or fetched a file records that they did, about an object
-- they can read. The subquery runs as the inserting role, so it is the
-- object's own read policy that bounds it: the composite foreign key alone is
-- checked as the table owner and would admit a file the caller cannot reach.
create policy access_logs_insert_reach
  on files.access_logs for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.current_user_id() is not null
    and exists (
      select 1 from files.objects as object
       where object.id = object_id
         and object.organization_id = access_logs.organization_id)
  );

grant usage on schema files to ranza_app, ranza_worker;
revoke all on schema files from ranza_auth;
revoke all on files.objects from public, ranza_app, ranza_worker, ranza_auth;
revoke all on files.access_logs from public, ranza_app, ranza_worker, ranza_auth;

-- A policy bounds rows; a grant bounds columns (ADR 0012, amended). A request
-- names the file and what it is; the uploader, the time and the tombstone are
-- the database's.
grant insert (
  id, organization_id, scope_id, purpose, storage_driver, bucket, object_key,
  filename, content_type, size_bytes, sha256, retention_until
) on files.objects to ranza_app;

grant select on files.objects to ranza_app;

-- The one change a request makes to a stored file: saying its bytes are gone.
grant update (deleted_at) on files.objects to ranza_app;

grant insert (organization_id, object_id, action) on files.access_logs to ranza_app;
grant select on files.access_logs to ranza_app;

-- ---------------------------------------------------------------------------
-- What the worker may do
-- ---------------------------------------------------------------------------

-- Which files are past their retention, across every Organization, as two ids.
-- The one cross-Organization read, and the same chicken-and-egg ADR 0018
-- documents: a worker has to find out which Organization has work before it can
-- scope itself to one. Bounded, and nothing else about the file is said.
create function files.list_expired_objects(batch_size integer default 50)
returns table (object_id uuid, organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select object.id, object.organization_id
    from files.objects as object
   where object.deleted_at is null
     and object.retention_until is not null
     and object.retention_until <= now()
   order by object.retention_until, object.id
   limit least(greatest(batch_size, 1), 200)
$$;

comment on function files.list_expired_objects(integer) is
  'Ids of the stored files whose retention has ended, across every Organization. Ids only: reading where the bytes are needs a worker context.';

-- Where one file's bytes are, for the worker that is about to remove them.
-- Only inside the worker's own Organization context, and only for a file that
-- is past its retention and not yet marked deleted.
create function files.expired_object_location(target_object_id uuid)
returns table (storage_driver text, bucket text, object_key text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading where a file is requires a worker context'
      using errcode = '42501';
  end if;

  return query
    select object.storage_driver, object.bucket, object.object_key
      from files.objects as object
     where object.id = target_object_id
       and object.organization_id = acting_organization
       and object.deleted_at is null
       and object.retention_until is not null
       and object.retention_until <= now();
end;
$$;

-- Records that a file's bytes are gone. False when it was already marked or
-- was never the worker's Organization's, so a second replica's sweep is not an
-- error.
create function files.mark_object_deleted(target_object_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  marked uuid;
begin
  if acting_organization is null then
    raise exception 'marking a file deleted requires a worker context'
      using errcode = '42501';
  end if;

  update files.objects as object
     set deleted_at = now()
   where object.id = target_object_id
     and object.organization_id = acting_organization
     and object.deleted_at is null
  returning object.id into marked;

  if marked is null then
    return false;
  end if;

  insert into files.access_logs (organization_id, object_id, action)
  values (acting_organization, marked, 'delete');
  return true;
end;
$$;

-- A job stores a file it made (an export) and records that it did. The worker
-- has no insert grant, so this is the one way it writes a row here, and it
-- writes only into its own Organization.
create function files.worker_register_object(
  target_id uuid,
  target_scope_id uuid,
  target_purpose text,
  target_storage_driver text,
  target_bucket text,
  target_object_key text,
  target_filename text,
  target_content_type text,
  target_size_bytes bigint,
  target_sha256 text,
  target_retention_until timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'registering a file requires a worker context'
      using errcode = '42501';
  end if;

  insert into files.objects
    (id, organization_id, scope_id, purpose, storage_driver, bucket, object_key,
     filename, content_type, size_bytes, sha256, retention_until)
  values
    (target_id, acting_organization, target_scope_id, target_purpose,
     target_storage_driver, target_bucket, target_object_key, target_filename,
     target_content_type, target_size_bytes, target_sha256, target_retention_until);

  insert into files.access_logs (organization_id, object_id, action)
  values (acting_organization, target_id, 'upload');

  return target_id;
end;
$$;

-- Where a stored file is, for the host that is about to read it for a Staff
-- Member or a Resident who has already been shown the row that names it.
-- Reading is the table's policy; this is for the worker, which has none.
create function files.worker_object_location(target_object_id uuid)
returns table (storage_driver text, bucket text, object_key text, sha256 text, size_bytes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading where a file is requires a worker context'
      using errcode = '42501';
  end if;

  return query
    select object.storage_driver, object.bucket, object.object_key,
           object.sha256, object.size_bytes
      from files.objects as object
     where object.id = target_object_id
       and object.organization_id = acting_organization
       and object.deleted_at is null;
end;
$$;

-- EXECUTE is granted to PUBLIC by default, so without these revokes the whole
-- arrangement would be decorative.
revoke execute on function files.list_expired_objects(integer) from public, ranza_app, ranza_auth;
revoke execute on function files.expired_object_location(uuid) from public, ranza_app, ranza_auth;
revoke execute on function files.mark_object_deleted(uuid) from public, ranza_app, ranza_auth;
revoke execute on function files.worker_register_object(
  uuid, uuid, text, text, text, text, text, text, bigint, text, timestamptz)
  from public, ranza_app, ranza_auth;
revoke execute on function files.worker_object_location(uuid) from public, ranza_app, ranza_auth;

grant execute on function files.list_expired_objects(integer) to ranza_worker;
grant execute on function files.expired_object_location(uuid) to ranza_worker;
grant execute on function files.mark_object_deleted(uuid) to ranza_worker;
grant execute on function files.worker_register_object(
  uuid, uuid, text, text, text, text, text, text, bigint, text, timestamptz)
  to ranza_worker;
grant execute on function files.worker_object_location(uuid) to ranza_worker;

-- The trigger functions are invoked by the table, not called.
revoke execute on function files.forbid_rewrite() from public;
revoke execute on function files.object_is_kept() from public;
revoke execute on function files.access_is_stamped() from public;
