-- The governed public API: scoped, hashed keys and what a key may read and
-- write (blueprint 5.15, ADR 0085 Proposed).
--
-- A key is a bearer credential an Organization hands to a system it trusts. The
-- raw key is made by the host, shown once, and never stored: this table holds
-- its SHA-256, which is enough because the key is 256 bits of randomness and
-- there is nothing to brute-force. Staff see a prefix, the scopes, when it was
-- last used and whether it is revoked, and no column of this table that could
-- be replayed: ranza_app is granted the columns by name and key_hash is not one.
--
-- Everything a key reaches goes through a definer that takes the key's hash and
-- resolves the Organization from it inside its own body. A request body never
-- names an Organization, so there is none to trust. The hash is the credential
-- and there is no ambient state to spoof: every call proves it again.
--
-- ranza_app is the role a Staff Member and the public API both run as, so the
-- functions below are executable by it and are the whole surface: no table
-- here is readable by a key, only by a Staff Member holding api_keys.manage.
--
-- Refusals have codes of their own, Ranza's class RZJ:
--   RZJ01  a value is outside its bounds
--   RZJ02  that key cannot do that
--   RZJ03  that key already exists
--   RZJ04  the Organization already holds as many active keys as it may
--   RZJ05  that request is not one this API takes

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.public_api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  name text not null,
  key_prefix text not null,
  key_hash text not null,
  scopes text[] not null,
  status text not null default 'active',
  expires_at timestamptz,
  last_used_at timestamptz,
  created_by uuid not null,
  revoked_by uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint public_api_keys_organization_fkey
    foreign key (organization_id) references public.organizations (id)
    on delete restrict on update no action,
  constraint public_api_keys_created_by_fkey
    foreign key (created_by) references public.users (id)
    on delete restrict on update no action,
  constraint public_api_keys_revoked_by_fkey
    foreign key (revoked_by) references public.users (id)
    on delete restrict on update no action,
  constraint public_api_keys_hash_unique unique (key_hash),
  constraint public_api_keys_scope_unique unique (id, organization_id),
  constraint public_api_keys_name_format
    check (name = btrim(name) and char_length(name) between 1 and 80
           and name !~ '[[:cntrl:]<>]'),
  constraint public_api_keys_prefix_format check (key_prefix ~ '^rk_live_[A-Za-z0-9_-]{4}$'),
  constraint public_api_keys_hash_format check (key_hash ~ '^[0-9a-f]{64}$'),
  -- The allowlist. A scope that is not here is not a scope, and cannot be
  -- granted by a client that invented one.
  constraint public_api_keys_scopes_known
    check (cardinality(scopes) between 1 and 6
           and scopes <@ array['properties:read', 'availability:read',
                               'reservations:read', 'reservations:write',
                               'folios:read', 'resources:read']::text[]),
  constraint public_api_keys_status_known check (status in ('active', 'revoked')),
  constraint public_api_keys_revocation_is_stamped
    check ((status = 'revoked') = (revoked_at is not null and revoked_by is not null))
);

create index public_api_keys_organization_idx
  on public.public_api_keys (organization_id, status);

comment on table public.public_api_keys is
  'A credential an Organization gave to a system. Only the SHA-256 of the key is kept: the key is shown once, when it is made. Written only by app.create_public_api_key(), app.revoke_public_api_key() and app.authenticate_public_api_key() (ADR 0085).';
comment on column public.public_api_keys.key_hash is
  'SHA-256 of the raw key, lower-case hex. No role the application connects as holds a grant on this column.';

create function app.api_keys_reach(p_organization_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.current_user_id() is not null
     and p_organization_id in (select app.accessible_organization_ids())
     and app.has_organization_wide_reach(p_organization_id)
     and app.has_organization_permission(p_organization_id, 'api_keys.manage')
     and app.can_use_capability_in_organization(p_organization_id, 'platform_core', 'integrations');
$$;

comment on function app.api_keys_reach(uuid) is
  'Blueprint 3.5''s gates and api_keys.manage, for the whole Organization: keys belong to it and not to a Property (ADR 0085).';

revoke execute on function app.api_keys_reach(uuid) from public;
grant execute on function app.api_keys_reach(uuid) to ranza_app;

alter table public.public_api_keys enable row level security;
alter table public.public_api_keys force row level security;

create policy public_api_keys_read_manage
  on public.public_api_keys for select
  to ranza_app
  using (app.api_keys_reach(organization_id));

revoke all on public.public_api_keys from public, ranza_app, ranza_auth, ranza_worker;
-- By column, and key_hash is not among them.
grant select (id, organization_id, name, key_prefix, scopes, status, expires_at,
              last_used_at, created_by, revoked_by, created_at, revoked_at)
  on public.public_api_keys to ranza_app;

-- Counts of calls, a minute at a time, for the sliding window below. Nothing
-- reads this but app.authenticate_public_api_key().
create table public.public_api_rate_limits (
  key_id uuid not null,
  bucket text not null,
  window_start timestamptz not null,
  request_count integer not null default 0,
  constraint public_api_rate_limits_pkey primary key (key_id, bucket, window_start),
  constraint public_api_rate_limits_key_fkey
    foreign key (key_id) references public.public_api_keys (id)
    on delete cascade on update no action,
  constraint public_api_rate_limits_bucket_known check (bucket in ('read', 'write')),
  constraint public_api_rate_limits_count_check check (request_count >= 0)
);

comment on table public.public_api_rate_limits is
  'How many calls a key made in each minute, per bucket. Operational counters, not history; old windows are swept as new ones are written.';

alter table public.public_api_rate_limits enable row level security;
alter table public.public_api_rate_limits force row level security;
revoke all on public.public_api_rate_limits from public, ranza_app, ranza_auth, ranza_worker;

-- A reservation taken through the API, kept under the caller's own key so a
-- retry is the same booking (the way the storefront's is).
create table public.public_api_reservations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  key_id uuid not null,
  idempotency_key text not null,
  property_id uuid not null,
  reservation_id uuid not null,
  request_digest text not null,
  created_at timestamptz not null default now(),
  constraint public_api_reservations_key_fkey
    foreign key (key_id, organization_id)
    references public.public_api_keys (id, organization_id)
    on delete restrict on update no action,
  constraint public_api_reservations_reservation_fkey
    foreign key (reservation_id, property_id, organization_id)
    references public.reservations (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint public_api_reservations_idempotency_unique
    unique (organization_id, idempotency_key),
  constraint public_api_reservations_key_format
    check (idempotency_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  constraint public_api_reservations_digest_format check (request_digest ~ '^[0-9a-f]{32}$')
);

create unique index public_api_reservations_one_per_reservation
  on public.public_api_reservations (reservation_id);

comment on table public.public_api_reservations is
  'Which key took which reservation, and the digest of what it asked, so a retry with the same Idempotency-Key is the same booking and a different request under it is refused. Written only by app.public_api_create_reservation() (ADR 0085).';

alter table public.public_api_reservations enable row level security;
alter table public.public_api_reservations force row level security;
revoke all on public.public_api_reservations from public, ranza_app, ranza_auth, ranza_worker;

-- ---------------------------------------------------------------------------
-- Making and revoking a key
-- ---------------------------------------------------------------------------

create function app.create_public_api_key(
  p_organization_id uuid,
  p_name text,
  p_key_prefix text,
  p_key_hash text,
  p_scopes text[],
  p_expires_at timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  active_count integer;
  made_id uuid;
begin
  if acting is null or not app.api_keys_reach(p_organization_id) then
    raise exception 'that key cannot be made'
      using errcode = '42501';
  end if;

  if p_expires_at is not null
     and (p_expires_at <= pg_catalog.now()
          or p_expires_at > pg_catalog.now() + interval '5 years') then
    raise exception 'a key expires between now and five years from now'
      using errcode = 'RZJ01';
  end if;

  select pg_catalog.count(*)::integer into active_count
    from public.public_api_keys as existing
   where existing.organization_id = p_organization_id
     and existing.status = 'active';
  if active_count >= 20 then
    raise exception 'that Organization holds as many active keys as it may'
      using errcode = 'RZJ04';
  end if;

  begin
    insert into public.public_api_keys
      (organization_id, name, key_prefix, key_hash, scopes, expires_at, created_by)
    values
      (p_organization_id, pg_catalog.btrim(coalesce(p_name, '')), p_key_prefix,
       p_key_hash, p_scopes, p_expires_at, acting)
    returning id into made_id;
  exception
    when unique_violation then
      raise exception 'that key already exists'
        using errcode = 'RZJ03';
    when check_violation or not_null_violation then
      raise exception 'a value of that key is outside its bounds'
        using errcode = 'RZJ01';
  end;

  perform app.audit_and_publish(
    p_organization_id, 'api_key.created', 'public_api_key', made_id,
    pg_catalog.jsonb_build_object('scopeCount', pg_catalog.cardinality(p_scopes)),
    'api_key.created',
    pg_catalog.jsonb_build_object('keyId', made_id, 'scopes', pg_catalog.to_jsonb(p_scopes)));

  return made_id;
end;
$$;

comment on function app.create_public_api_key(uuid, text, text, text, text[], timestamptz) is
  'Records a public API key by its hash for a caller holding api_keys.manage with reach of the whole Organization. The raw key never reaches the database (ADR 0085).';

revoke execute on function app.create_public_api_key(uuid, text, text, text, text[], timestamptz) from public;
grant execute on function app.create_public_api_key(uuid, text, text, text, text[], timestamptz) to ranza_app;

create function app.revoke_public_api_key(p_key_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target public.public_api_keys%rowtype;
begin
  select held.* into target
    from public.public_api_keys as held
   where held.id = p_key_id
     for update;

  if not found
     or acting is null
     or not app.api_keys_reach(target.organization_id) then
    raise exception 'that key cannot be revoked'
      using errcode = '42501';
  end if;

  if target.status = 'revoked' then
    return;
  end if;

  update public.public_api_keys as held
     set status = 'revoked',
         revoked_by = acting,
         revoked_at = pg_catalog.now()
   where held.id = target.id;

  perform app.audit_and_publish(
    target.organization_id, 'api_key.revoked', 'public_api_key', target.id,
    '{}'::jsonb, 'api_key.revoked',
    pg_catalog.jsonb_build_object('keyId', target.id));
end;
$$;

comment on function app.revoke_public_api_key(uuid) is
  'Revokes a public API key at once for a caller holding api_keys.manage with reach of the whole Organization. A revoked key is refused on its next call; repeating the revocation changes nothing (ADR 0085).';

revoke execute on function app.revoke_public_api_key(uuid) from public;
grant execute on function app.revoke_public_api_key(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Who a key is
-- ---------------------------------------------------------------------------

-- The Organization a key belongs to, when the key may be used for the scope
-- right now: active, not expired, its Organization operating with a
-- Subscription in good standing, and the integrations capability available at
-- one of its Properties (blueprint 3.5 gates 1 to 3). Null in every other case,
-- so "no such key", "revoked", "expired", "suspended" and "not entitled" are one
-- answer to anything that cannot see the table.
--
-- Invoker, and executable by nobody but the definers that call it (which run as
-- the table owner): it is the one definition of "this key is good" and must not
-- be a way to test hashes.
create function app.public_api_key_organization(p_key_hash text, p_scope text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select held.organization_id
    from public.public_api_keys as held
    join public.organizations as organization
      on organization.id = held.organization_id
   where held.key_hash = p_key_hash
     and held.status = 'active'
     and (held.expires_at is null or held.expires_at > pg_catalog.now())
     and (p_scope is null or p_scope = any (held.scopes))
     and organization.status = 'active'
     and exists (
           select 1 from public.properties as property
            where property.organization_id = held.organization_id
              and app.capability_is_available(property.id, 'platform_core', 'integrations'))
$$;

revoke execute on function app.public_api_key_organization(text, text)
  from public, ranza_app, ranza_worker, ranza_auth;

-- Answers a call's first question: who is this, and may they, and are they
-- going too fast. It answers with an outcome rather than raising, because a
-- refusal for rate must COMMIT the count that earned it: a raise would roll the
-- increment back and a flood would never accumulate.
--
--   ok                      the key may do this; its Organization is returned
--   invalid                 no such key, revoked or expired (HTTP 401)
--   forbidden_organization  the key is fine and its Organization is not
--                           operating, or has lost the entitlement (403)
--   forbidden_scope         the key does not hold the scope asked (403)
--   rate_limited            too many calls this minute (429); retry_after says when
--
-- The window is a sliding one, estimated from two adjacent minutes: the calls
-- in this minute plus the calls of the last, weighted by how much of that
-- minute still falls inside the last sixty seconds. Reads may make 120 a
-- minute and writes 30. A call that is refused still counts.
create function app.authenticate_public_api_key(
  p_key_hash text,
  p_required_scope text,
  p_rate_bucket text
)
returns table (
  outcome text,
  key_id uuid,
  organization_id uuid,
  scopes text[],
  retry_after_seconds integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  held record;
  org uuid;
  budget integer;
  now_at timestamptz := pg_catalog.clock_timestamp();
  this_minute timestamptz;
  elapsed numeric;
  seen integer;
  before_it integer;
  estimated numeric;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$'
     or p_required_scope is null
     or p_rate_bucket is null or p_rate_bucket not in ('read', 'write') then
    return query select 'invalid'::text, null::uuid, null::uuid, null::text[], null::integer;
    return;
  end if;

  select candidate.id, candidate.organization_id, candidate.scopes, candidate.last_used_at
    into held
    from public.public_api_keys as candidate
   where candidate.key_hash = p_key_hash
     and candidate.status = 'active'
     and (candidate.expires_at is null or candidate.expires_at > pg_catalog.now());
  if not found then
    return query select 'invalid'::text, null::uuid, null::uuid, null::text[], null::integer;
    return;
  end if;

  org := app.public_api_key_organization(p_key_hash, null);
  if org is null then
    return query select 'forbidden_organization'::text, held.id, held.organization_id,
                        held.scopes, null::integer;
    return;
  end if;

  if not (p_required_scope = any (held.scopes)) then
    return query select 'forbidden_scope'::text, held.id, org, held.scopes, null::integer;
    return;
  end if;

  budget := case p_rate_bucket when 'write' then 30 else 120 end;
  this_minute := pg_catalog.date_trunc('minute', now_at);
  elapsed := extract(epoch from (now_at - this_minute));

  insert into public.public_api_rate_limits as counter
    (key_id, bucket, window_start, request_count)
  values (held.id, p_rate_bucket, this_minute, 1)
  on conflict (key_id, bucket, window_start) do update
    set request_count = counter.request_count + 1
  returning counter.request_count into seen;

  select previous.request_count into before_it
    from public.public_api_rate_limits as previous
   where previous.key_id = held.id
     and previous.bucket = p_rate_bucket
     and previous.window_start = this_minute - interval '1 minute';

  estimated := seen + coalesce(before_it, 0) * (1 - elapsed / 60.0);

  if pg_catalog.random() < 0.01 then
    delete from public.public_api_rate_limits as old
     where old.window_start < pg_catalog.now() - interval '10 minutes';
  end if;

  if estimated > budget then
    return query select 'rate_limited'::text, held.id, org, held.scopes,
                        greatest(1, pg_catalog.ceil(60 - elapsed)::integer);
    return;
  end if;

  if held.last_used_at is null or held.last_used_at < pg_catalog.now() - interval '1 minute' then
    update public.public_api_keys as used
       set last_used_at = pg_catalog.now()
     where used.id = held.id;
  end if;

  return query select 'ok'::text, held.id, org, held.scopes, null::integer;
end;
$$;

comment on function app.authenticate_public_api_key(text, text, text) is
  'Answers whether a key may make this call now, with an outcome and never a raise, so a rate refusal commits its own count. Counts the call in a sliding window and stamps last_used_at at most once a minute (ADR 0085).';

revoke execute on function app.authenticate_public_api_key(text, text, text) from public;
grant execute on function app.authenticate_public_api_key(text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- What a key reads
-- ---------------------------------------------------------------------------

create function app.public_api_properties(p_key_hash text)
returns table (
  property_id uuid,
  name text,
  timezone text,
  currency text,
  status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org uuid := app.public_api_key_organization(p_key_hash, 'properties:read');
begin
  if org is null then
    raise exception 'that key cannot do that'
      using errcode = 'RZJ02';
  end if;

  return query
  select property.id, property.name, property.timezone,
         pg_catalog.btrim(property.currency), property.status
    from public.properties as property
   where property.organization_id = org
   order by property.name, property.id;
end;
$$;

comment on function app.public_api_properties(text) is
  'The Properties of the Organization a key belongs to, and no other (ADR 0085).';

revoke execute on function app.public_api_properties(text) from public;
grant execute on function app.public_api_properties(text) to ranza_app;

create function app.public_api_availability(
  p_key_hash text,
  p_property_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_guests integer
)
returns table (
  unit_id uuid,
  unit_name text,
  unit_type text,
  capacity integer,
  nights integer,
  nightly_minor bigint,
  total_minor bigint,
  currency text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org uuid := app.public_api_key_organization(p_key_hash, 'availability:read');
  today date;
  night_count integer;
  wanted daterange;
begin
  if org is null then
    raise exception 'that key cannot do that'
      using errcode = 'RZJ02';
  end if;

  if p_property_id is null or p_starts_on is null or p_ends_on is null
     or p_guests is null or p_guests not between 1 and 100 then
    raise exception 'a Property, dates and the number of guests are needed'
      using errcode = 'RZJ05';
  end if;

  night_count := p_ends_on - p_starts_on;
  if night_count not between 1 and 30 then
    raise exception 'a stay is between 1 and 30 nights'
      using errcode = 'RZJ05';
  end if;

  if not exists (
       select 1 from public.properties as property
        where property.id = p_property_id
          and property.organization_id = org
          and property.status = 'active') then
    return;
  end if;

  today := app.property_today(p_property_id);
  if p_starts_on < today or p_starts_on > today + 365 then
    raise exception 'those nights are outside what can be booked'
      using errcode = 'RZJ05';
  end if;

  wanted := pg_catalog.daterange(p_starts_on, p_ends_on, '[)');

  return query
  select unit.id, unit.name, unit.unit_type, unit.capacity,
         night_count, rate.amount_minor, rate.amount_minor * night_count,
         rate.currency
    from public.accommodation_units as unit
    cross join lateral app.rate_for_unit(unit.id, unit.property_id) as rate
   where unit.property_id = p_property_id
     and unit.organization_id = org
     and unit.parent_id is null
     and unit.unit_type <> 'bed'
     and unit.status not in ('out_of_service', 'blocked')
     and unit.admits is null
     and unit.capacity >= p_guests
     and rate.amount_minor is not null
     and not exists (
           select 1 from public.accommodation_units as child
            where child.parent_id = unit.id)
     and not exists (
           select 1 from public.reservations as booking
            where booking.accommodation_unit_id = unit.id
              and booking.status = 'confirmed'
              and pg_catalog.daterange(booking.starts_on, booking.ends_on, '[)')
                    && wanted)
     and not exists (
           select 1 from public.stays as stay
            where stay.accommodation_unit_id = unit.id
              and stay.status in ('reserved', 'in_house')
              and app.stay_holds(stay.status, stay.starts_on, stay.ends_on, today)
                    && wanted)
   order by rate.amount_minor, unit.name
   limit 100;
end;
$$;

comment on function app.public_api_availability(text, uuid, date, date, integer) is
  'The rooms a Property of the key''s Organization can sell over those nights, each with its nightly and total price in integer minor units. Empty for a Property that is not the Organization''s (ADR 0085).';

revoke execute on function app.public_api_availability(text, uuid, date, date, integer) from public;
grant execute on function app.public_api_availability(text, uuid, date, date, integer) to ranza_app;

create function app.public_api_reservations(
  p_key_hash text,
  p_property_id uuid,
  p_limit integer,
  p_offset integer
)
returns table (
  reservation_id uuid,
  reference text,
  property_id uuid,
  unit_id uuid,
  guest_id uuid,
  status text,
  starts_on date,
  ends_on date,
  adults integer,
  children integer,
  nightly_minor bigint,
  currency text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org uuid := app.public_api_key_organization(p_key_hash, 'reservations:read');
begin
  if org is null then
    raise exception 'that key cannot do that'
      using errcode = 'RZJ02';
  end if;

  return query
  select booking.id, booking.reference, booking.property_id,
         booking.accommodation_unit_id, booking.guest_id, booking.status,
         booking.starts_on, booking.ends_on, booking.adults::integer, booking.children::integer,
         booking.nightly_rate_minor, pg_catalog.btrim(booking.rate_currency),
         booking.created_at
    from public.reservations as booking
   where booking.organization_id = org
     and (p_property_id is null or booking.property_id = p_property_id)
   order by booking.created_at desc, booking.id
   limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function app.public_api_reservations(text, uuid, integer, integer) is
  'The reservations of the key''s Organization, newest first, a page at a time. A Guest is named by id and nothing about them (ADR 0085).';

revoke execute on function app.public_api_reservations(text, uuid, integer, integer) from public;
grant execute on function app.public_api_reservations(text, uuid, integer, integer) to ranza_app;

create function app.public_api_folios(
  p_key_hash text,
  p_property_id uuid,
  p_limit integer,
  p_offset integer
)
returns table (
  folio_id uuid,
  property_id uuid,
  stay_id uuid,
  currency text,
  status text,
  line_count integer,
  charged_minor bigint,
  settled_minor bigint,
  balance_minor bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org uuid := app.public_api_key_organization(p_key_hash, 'folios:read');
begin
  if org is null then
    raise exception 'that key cannot do that'
      using errcode = 'RZJ02';
  end if;

  return query
  select folio.id, folio.property_id, folio.stay_id,
         pg_catalog.btrim(folio.currency), folio.status,
         pg_catalog.count(line.id)::integer,
         coalesce(pg_catalog.sum(line.amount_minor) filter (where line.amount_minor > 0), 0)::bigint,
         -coalesce(pg_catalog.sum(line.amount_minor) filter (where line.amount_minor < 0), 0)::bigint,
         coalesce(pg_catalog.sum(line.amount_minor), 0)::bigint
    from public.folios as folio
    left join public.folio_lines as line
      on line.folio_id = folio.id
   where folio.organization_id = org
     and (p_property_id is null or folio.property_id = p_property_id)
   group by folio.id
   order by folio.created_at desc, folio.id
   limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function app.public_api_folios(text, uuid, integer, integer) is
  'The Folios of the key''s Organization with what was charged, what was settled and what is owed, in integer minor units. No line, no description and no Guest (ADR 0085).';

revoke execute on function app.public_api_folios(text, uuid, integer, integer) from public;
grant execute on function app.public_api_folios(text, uuid, integer, integer) to ranza_app;

-- The Organization's bookable resources and when each is taken: the slots, and
-- nothing about who holds them.
create function app.public_api_resources(
  p_key_hash text,
  p_property_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  resource_id uuid,
  property_id uuid,
  code text,
  name text,
  resource_kind text,
  capacity integer,
  hourly_rate_minor bigint,
  currency text,
  status text,
  booked_slots jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  org uuid := app.public_api_key_organization(p_key_hash, 'resources:read');
  window_from timestamptz := coalesce(p_from, pg_catalog.now());
  window_to timestamptz := coalesce(p_to, coalesce(p_from, pg_catalog.now()) + interval '7 days');
begin
  if org is null then
    raise exception 'that key cannot do that'
      using errcode = 'RZJ02';
  end if;

  if window_to <= window_from or window_to - window_from > interval '31 days' then
    raise exception 'a window is between a moment and thirty-one days'
      using errcode = 'RZJ05';
  end if;

  return query
  select resource.id, resource.property_id, resource.code, resource.name,
         resource.resource_kind, resource.capacity, resource.hourly_rate_minor,
         resource.currency, resource.status,
         coalesce((
           select pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                      'startsAt', pg_catalog.to_char(booking.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                      'endsAt', pg_catalog.to_char(booking.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
                    order by booking.starts_at)
             from public.resource_bookings as booking
            where booking.resource_id = resource.id
              and booking.status = 'confirmed'
              and pg_catalog.tstzrange(booking.starts_at, booking.ends_at, '[)')
                    && pg_catalog.tstzrange(window_from, window_to, '[)')
         ), '[]'::jsonb)
    from public.bookable_resources as resource
   where resource.organization_id = org
     and (p_property_id is null or resource.property_id = p_property_id)
   order by resource.name, resource.id
   limit 200;
end;
$$;

comment on function app.public_api_resources(text, uuid, timestamptz, timestamptz) is
  'The bookable resources of the key''s Organization and the slots of each that are taken in a window. Who holds a slot is not said (ADR 0085).';

revoke execute on function app.public_api_resources(text, uuid, timestamptz, timestamptz) from public;
grant execute on function app.public_api_resources(text, uuid, timestamptz, timestamptz) to ranza_app;

-- ---------------------------------------------------------------------------
-- What a key writes: a reservation
-- ---------------------------------------------------------------------------

-- The storefront's direct booking (ADR 0082) for a caller that is a key: the
-- same room rule (let whole, in service, open to anybody, large enough,
-- priced), the same price stamp, the same refusal by the database when the room
-- is promised elsewhere, and the same idempotency. What differs is who is
-- asking (a key, resolved from its hash) and that a booking is confirmed
-- straight away, because the system that made it already chose the room.
create function app.public_api_create_reservation(
  p_key_hash text,
  p_property_id uuid,
  p_unit_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_adults integer,
  p_children integer,
  p_guest_first_name text,
  p_guest_last_name text,
  p_guest_email text,
  p_guest_phone text,
  p_notes text,
  p_idempotency_key text
)
returns table (
  outcome text,
  replayed boolean,
  reservation_id uuid,
  reference text,
  status text,
  starts_on date,
  ends_on date,
  nights integer,
  nightly_minor bigint,
  total_minor bigint,
  currency text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  org uuid := app.public_api_key_organization(p_key_hash, 'reservations:write');
  held_key uuid;
  unit record;
  prior record;
  made record;
  today date;
  night_count integer;
  wanted daterange;
  v_first text := pg_catalog.btrim(p_guest_first_name);
  v_last text := pg_catalog.btrim(p_guest_last_name);
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_guest_email));
  v_phone text := nullif(pg_catalog.btrim(p_guest_phone), '');
  v_notes text := nullif(pg_catalog.btrim(p_notes), '');
  v_digest text;
  v_guest uuid;
  v_reservation uuid;
begin
  if org is null then
    raise exception 'that key cannot do that'
      using errcode = 'RZJ02';
  end if;

  if p_property_id is null or p_unit_id is null or p_starts_on is null or p_ends_on is null
     or p_adults is null or p_adults not between 1 and 50
     or p_children is null or p_children not between 0 and 50
     or v_first is null or v_first !~ '^[^<>[:cntrl:]]{1,60}$'
     or v_last is null or v_last !~ '^[^<>[:cntrl:]]{1,59}$'
     or v_email is null or char_length(v_email) > 254
     or v_email !~ '^[a-z0-9._%+''-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$'
     or (v_phone is not null and v_phone !~ '^[0-9+()./ -]{5,40}$')
     or (v_notes is not null
         and (char_length(v_notes) > 2000
              or v_notes ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]'))
     or p_idempotency_key is null
     or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'that is not a reservation this API takes'
      using errcode = 'RZJ05';
  end if;

  night_count := p_ends_on - p_starts_on;
  if night_count not between 1 and 30 then
    raise exception 'a stay is between 1 and 30 nights'
      using errcode = 'RZJ05';
  end if;

  select candidate.id into held_key
    from public.public_api_keys as candidate
   where candidate.key_hash = p_key_hash;

  perform 1
     from public.properties as property
    where property.id = p_property_id
      and property.organization_id = org
      and property.status = 'active';
  if not found then
    outcome := 'not_found';
    return next;
    return;
  end if;

  today := app.property_today(p_property_id);
  if p_starts_on < today or p_starts_on > today + 365 then
    outcome := 'unavailable';
    return next;
    return;
  end if;

  select candidate.id, candidate.name, price.amount_minor, price.currency
    into unit
    from public.accommodation_units as candidate
    cross join lateral app.rate_for_unit(candidate.id, candidate.property_id) as price
   where candidate.id = p_unit_id
     and candidate.property_id = p_property_id
     and candidate.organization_id = org
     and candidate.parent_id is null
     and candidate.unit_type <> 'bed'
     and candidate.status not in ('out_of_service', 'blocked')
     and candidate.admits is null
     and candidate.capacity >= p_adults + p_children
     and price.amount_minor is not null
     and not exists (
           select 1 from public.accommodation_units as child
            where child.parent_id = candidate.id);
  if not found then
    outcome := 'unavailable';
    return next;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    2, pg_catalog.hashtext(p_unit_id::text));

  v_digest := pg_catalog.md5(pg_catalog.concat_ws('|',
    p_property_id, p_unit_id, p_starts_on, p_ends_on, p_adults, p_children, v_email));

  select kept.reservation_id, kept.request_digest into prior
    from public.public_api_reservations as kept
   where kept.organization_id = org
     and kept.idempotency_key = p_idempotency_key;
  if found then
    if prior.request_digest <> v_digest then
      outcome := 'idempotency_conflict';
      return next;
      return;
    end if;

    select booking.id, booking.reference, booking.status, booking.starts_on,
           booking.ends_on, (booking.ends_on - booking.starts_on) as nights,
           booking.nightly_rate_minor, booking.rate_currency
      into made
      from public.reservations as booking
     where booking.id = prior.reservation_id;

    outcome := 'booked';
    replayed := true;
    reservation_id := made.id;
    reference := made.reference;
    status := made.status;
    starts_on := made.starts_on;
    ends_on := made.ends_on;
    nights := made.nights;
    nightly_minor := made.nightly_rate_minor;
    total_minor := made.nightly_rate_minor * made.nights;
    currency := pg_catalog.btrim(made.rate_currency);
    return next;
    return;
  end if;

  wanted := pg_catalog.daterange(p_starts_on, p_ends_on, '[)');
  if exists (
       select 1 from public.reservations as booking
        where booking.accommodation_unit_id = p_unit_id
          and booking.status = 'confirmed'
          and pg_catalog.daterange(booking.starts_on, booking.ends_on, '[)') && wanted)
     or exists (
       select 1 from public.stays as stay
        where stay.accommodation_unit_id = p_unit_id
          and stay.status in ('reserved', 'in_house')
          and app.stay_holds(stay.status, stay.starts_on, stay.ends_on, today) && wanted) then
    outcome := 'unavailable';
    return next;
    return;
  end if;

  begin
    insert into public.guests (organization_id, full_name, email, phone)
    values (org, v_first || ' ' || v_last, v_email, v_phone)
    on conflict (organization_id, email) where email is not null do nothing
    returning id into v_guest;

    if v_guest is null then
      select existing.id into v_guest
        from public.guests as existing
       where existing.organization_id = org
         and existing.email = v_email;
    end if;

    perform pg_catalog.set_config(
      'app.storefront_booking_property', p_property_id::text, true);

    insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, adults, children, notes,
       booking_source)
    values (
      org, p_property_id, p_unit_id, v_guest, 'guest', 'confirmed',
      p_starts_on, p_ends_on, p_adults, p_children, v_notes, 'direct')
    returning id, reference, status, nightly_rate_minor, rate_currency
         into made;

    perform pg_catalog.set_config('app.storefront_booking_property', '', true);

    if made.nightly_rate_minor is null then
      raise exception 'that room has no price' using errcode = 'RZS04';
    end if;
    if made.nightly_rate_minor is distinct from unit.amount_minor
       or pg_catalog.btrim(made.rate_currency) is distinct from unit.currency then
      raise exception 'the price changed while the reservation was taken'
        using errcode = 'RZS05';
    end if;

    v_reservation := made.id;

    insert into public.public_api_reservations
      (organization_id, key_id, idempotency_key, property_id, reservation_id, request_digest)
    values (org, held_key, p_idempotency_key, p_property_id, v_reservation, v_digest);

    insert into outbox.events (organization_id, event_type, payload)
    values
      (org, 'reservation.created',
       pg_catalog.jsonb_build_object(
         'reservationId', v_reservation, 'guestId', v_guest,
         'propertyId', p_property_id, 'accommodationUnitId', p_unit_id)),
      (org, 'reservation.api_booked',
       pg_catalog.jsonb_build_object(
         'reservationId', v_reservation, 'propertyId', p_property_id,
         'keyId', held_key));
  exception
    when exclusion_violation
      or sqlstate '55006'
      or sqlstate '55000'
      or sqlstate 'RZ001'
      or sqlstate 'RZ005'
      or sqlstate 'RZG02'
    then
      outcome := 'unavailable';
      return next;
      return;
    when sqlstate 'RZS05' then
      outcome := 'price_changed';
      return next;
      return;
  end;

  outcome := 'booked';
  replayed := false;
  reservation_id := v_reservation;
  reference := made.reference;
  status := made.status;
  starts_on := p_starts_on;
  ends_on := p_ends_on;
  nights := night_count;
  nightly_minor := made.nightly_rate_minor;
  total_minor := made.nightly_rate_minor * night_count;
  currency := pg_catalog.btrim(made.rate_currency);
  return next;
end;
$$;

comment on function app.public_api_create_reservation(text, uuid, uuid, date, date, integer, integer, text, text, text, text, text, text) is
  'Takes a confirmed reservation for a key holding reservations:write, at the price the Property''s list gives today, once per Idempotency-Key. A room promised elsewhere is refused by the database (ADR 0085).';

revoke execute on function app.public_api_create_reservation(text, uuid, uuid, date, date, integer, integer, text, text, text, text, text, text) from public;
grant execute on function app.public_api_create_reservation(text, uuid, uuid, date, date, integer, integer, text, text, text, text, text, text) to ranza_app;
