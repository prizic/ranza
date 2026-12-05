-- Webhook keyring rotation, endpoint editing, secret rotation with a grace
-- window, Property-scoped endpoints, a subscription gate on sending, and the
-- outbox dead-letter index (Phase 6 station 6B, ADR 0086).
--
-- LY-DEF-05   a signing secret is encrypted under a numbered key; two keys can
--             be configured at once, and app.reencrypt_webhook_secrets()
--             rewrites what is stored under an older one.
-- INT-DEF-01  an endpoint is edited: name, address, events, Property, on or off.
-- INT-DEF-02  a secret is rotated, and the old one keeps signing beside the new
--             one for 24 hours so a receiver can switch without dropping events.
-- INT-DEF-04  an Organization that may not operate (suspended, archived, or a
--             Subscription that is suspended or cancelled) has nothing queued
--             and nothing sent.
-- INT-DEF-06  an endpoint can be scoped to one Property.
--
-- Only additive changes to existing objects: two tables gain columns, three
-- functions are replaced with their bodies unchanged except for the clauses
-- named where they are, and everything else is new. An applied migration is
-- never edited (AGENTS.md), so none of 20260916011200 is.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

-- The secret that signed until the last rotation, kept only until it expires.
-- Both columns or neither: a previous secret with no end would sign for ever.
alter table public.webhook_endpoint_secrets
  add column previous_signing_secret text,
  add column previous_secret_expires_at timestamptz,
  add constraint webhook_endpoint_secrets_previous_check
    check ((previous_signing_secret is null) = (previous_secret_expires_at is null)),
  add constraint webhook_endpoint_secrets_previous_length_check
    check (previous_signing_secret is null or char_length(previous_signing_secret) >= 32);

comment on column public.webhook_endpoint_secrets.previous_signing_secret is
  'The secret before the last rotation, signing beside the current one until previous_secret_expires_at. Same envelope as secret; never readable by ranza_app.';

-- Null means the endpoint receives every Property's events, as it always has;
-- a Property scopes it to that Property's. The foreign key is composite, like
-- every other one that names a Property, so an endpoint cannot be pointed at
-- another Organization's. `enabled` is the switch a person flips without
-- throwing the endpoint and its secret away.
alter table public.webhook_endpoints
  add column property_id uuid,
  add column enabled boolean not null default true;

alter table public.webhook_endpoints
  add constraint webhook_endpoints_property_id_organization_id_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action;

comment on column public.webhook_endpoints.property_id is
  'Null: the endpoint receives the events of every Property. Set: only that Property''s.';
comment on column public.webhook_endpoints.enabled is
  'False holds the endpoint: nothing is queued for it and what is queued is not sent, until it is switched back on.';

-- Readable like the columns beside them: where an endpoint reports to and
-- whether it is on say nothing the address does not, and the list shows both.
grant select (property_id, enabled) on public.webhook_endpoints to ranza_app;

-- ---------------------------------------------------------------------------
-- The outbox dead-letter index
-- ---------------------------------------------------------------------------

-- HeartbeatService counts dead letters every minute with
--   where dead_at is not null and published_at is null.
-- The existing index covers the live queue (neither set) and so cannot answer
-- it; this one holds only the dead rows, so the count reads as many entries as
-- there are dead letters and not as many as there are events.
create index outbox_events_dead_idx
  on outbox.events (dead_at)
  where dead_at is not null and published_at is null;

-- ---------------------------------------------------------------------------
-- The subscription gate (INT-DEF-04)
-- ---------------------------------------------------------------------------

-- Whether data may leave for an Organization: it operates, and its
-- Subscription is in a state that serves (past_due is a grace period, ADR
-- 0040, as it is for the capability gate). An Organization with no
-- Subscription row does not.
create function app.webhook_dispatch_is_allowed(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.organization_is_operating(target_organization_id)
     and exists (
           select 1
             from public.subscriptions as subscription
            where subscription.organization_id = target_organization_id
              and subscription.status in ('trialing', 'active', 'past_due'))
$$;

revoke execute on function app.webhook_dispatch_is_allowed(uuid)
  from public, ranza_app, ranza_auth, ranza_worker;

-- ---------------------------------------------------------------------------
-- The worker's half, replaced
-- ---------------------------------------------------------------------------

-- Three functions from 20260916011200, each with its body unchanged except for:
--   enqueue_webhook_deliveries  an Organization that may not operate queues
--                               nothing; a disabled endpoint is skipped; a
--                               Property-scoped endpoint receives only its own
--                               Property's events (and only refusals filed there).
--   due_webhook_deliveries      holds the deliveries of a disabled endpoint and
--                               of an Organization that may not operate. They
--                               stay queued and go out when it is allowed again.
--   claim_webhook_delivery      the same two conditions, so a delivery offered a
--                               moment before the switch is not leased after it.
-- Their owner, signature and grants are unchanged, which create or replace keeps.

create or replace function app.enqueue_webhook_deliveries(target_event_id uuid)
returns table (queued_count integer, refused_count integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  source_event record;
  built record;
  filing_property uuid;
  queued integer;
  refused integer;
begin
  if acting_organization is null then
    raise exception 'queueing webhook deliveries requires a worker context'
      using errcode = '42501';
  end if;

  select e.organization_id, e.event_type, e.payload, e.occurred_at
    into source_event
    from outbox.events as e
   where e.id = target_event_id;

  if not found then
    raise exception 'there is no outbox event %', target_event_id
      using errcode = 'P0002';
  end if;

  if source_event.organization_id <> acting_organization then
    raise exception 'that event belongs to another Organization'
      using errcode = '42501';
  end if;

  -- Nothing leaves for an Organization that may not operate, and nothing is
  -- sent to an endpoint that has been switched off (INT-DEF-04).
  if app.webhook_event_keys(source_event.event_type) is null
     or not app.webhook_dispatch_is_allowed(acting_organization)
     or not exists (select 1 from public.webhook_endpoints as endpoint
                     where endpoint.organization_id = acting_organization
                       and endpoint.status = 'active'
                       and endpoint.enabled
                       and source_event.event_type = any (endpoint.event_types)) then
    return query select 0, 0;
    return;
  end if;

  select origin.source_property_id, origin.source_data
    into built
    from app.webhook_event_source(
           acting_organization, source_event.event_type, source_event.payload) as origin;

  if not found then
    select property.id
      into filing_property
      from public.properties as property
     where property.organization_id = acting_organization
     order by coalesce(property.id = app.webhook_uuid(source_event.payload ->> 'propertyId'), false) desc,
              property.created_at, property.id
     limit 1;

    if filing_property is null then
      raise exception 'event % has no source and the Organization has no Property to file it at', target_event_id
        using errcode = '22023';
    end if;

    insert into public.webhook_deliveries
      (organization_id, endpoint_id, property_id, event_id, event_type, body,
       status, last_failure, last_attempt_at)
    select acting_organization, endpoint.id, filing_property, target_event_id,
           source_event.event_type, '{}'::jsonb, 'failed', 'source_mismatch', now()
      from public.webhook_endpoints as endpoint
     where endpoint.organization_id = acting_organization
       and endpoint.status = 'active'
       and endpoint.enabled
       and (endpoint.property_id is null or endpoint.property_id = filing_property)
       and source_event.event_type = any (endpoint.event_types)
    on conflict (endpoint_id, event_id) do nothing;

    get diagnostics refused = row_count;

    insert into public.failed_operations
      (organization_id, property_id, endpoint_id, delivery_id, integration_name,
       operation, error, status, attempts, last_attempt_at)
    select acting_organization, delivery.property_id, delivery.endpoint_id, delivery.id,
           endpoint.name, delivery.event_type, 'source_mismatch', 'failed', 0, now()
      from public.webhook_deliveries as delivery
      join public.webhook_endpoints as endpoint on endpoint.id = delivery.endpoint_id
     where delivery.organization_id = acting_organization
       and delivery.event_id = target_event_id
       and delivery.last_failure = 'source_mismatch'
    on conflict (delivery_id, organization_id) do nothing;

    return query select 0, refused;
    return;
  end if;

  insert into public.webhook_deliveries
    (organization_id, endpoint_id, property_id, event_id, event_type, body, next_attempt_at)
  select
    acting_organization, endpoint.id, built.source_property_id, target_event_id,
    source_event.event_type,
    jsonb_build_object(
      'id', target_event_id,
      'type', source_event.event_type,
      'occurredAt', to_char(source_event.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'organizationId', acting_organization,
      'propertyId', built.source_property_id,
      'data', app.webhook_event_data(source_event.event_type, built.source_data)),
    now()
    from public.webhook_endpoints as endpoint
   where endpoint.organization_id = acting_organization
     and endpoint.status = 'active'
     and endpoint.enabled
     and (endpoint.property_id is null
          or endpoint.property_id = built.source_property_id)
     and source_event.event_type = any (endpoint.event_types)
  on conflict (endpoint_id, event_id) do nothing;

  get diagnostics queued = row_count;
  return query select queued, 0;
end;
$$;


create or replace function app.due_webhook_deliveries(batch_size integer)
returns table (delivery_id uuid, organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select oldest.id, oldest.organization_id
    from (
      select distinct on (delivery.endpoint_id)
             delivery.id, delivery.organization_id, delivery.next_attempt_at
        from public.webhook_deliveries as delivery
        join public.webhook_endpoints as endpoint
          on endpoint.id = delivery.endpoint_id
         and endpoint.status = 'active'
         and endpoint.enabled
       where delivery.status in ('pending', 'retrying')
         and app.webhook_dispatch_is_allowed(delivery.organization_id)
         and delivery.next_attempt_at <= now()
         and (delivery.claimed_until is null or delivery.claimed_until < now())
         and not exists (select 1 from public.webhook_deliveries as other
                          where other.endpoint_id = delivery.endpoint_id
                            and other.claimed_until > now())
       order by delivery.endpoint_id, delivery.created_at, delivery.id
    ) as oldest
   order by oldest.next_attempt_at
   limit least(greatest(batch_size, 1), 50)
$$;


create or replace function app.claim_webhook_delivery(target_delivery_id uuid)
returns table (
  url text,
  event_id uuid,
  event_type text,
  body jsonb,
  attempt integer,
  lease_id uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  due_endpoint uuid;
begin
  if acting_organization is null then
    raise exception 'claiming a webhook delivery requires a worker context'
      using errcode = '42501';
  end if;

  select delivery.endpoint_id
    into due_endpoint
    from public.webhook_deliveries as delivery
    join public.webhook_endpoints as endpoint
      on endpoint.id = delivery.endpoint_id
     and endpoint.status = 'active'
     and endpoint.enabled
   where delivery.id = target_delivery_id
     and delivery.organization_id = acting_organization
     and app.webhook_dispatch_is_allowed(delivery.organization_id)
     and delivery.status in ('pending', 'retrying')
     and delivery.next_attempt_at <= now()
     and (delivery.claimed_until is null or delivery.claimed_until < now());

  if due_endpoint is null then
    return;
  end if;

  perform 1
     from public.webhook_endpoints as endpoint
    where endpoint.id = due_endpoint
      for no key update skip locked;

  if not found then
    return;
  end if;

  return query
  with ready as (
    select delivery.id
      from public.webhook_deliveries as delivery
     where delivery.id = target_delivery_id
       and delivery.organization_id = acting_organization
       and delivery.status in ('pending', 'retrying')
       and delivery.next_attempt_at <= now()
       and (delivery.claimed_until is null or delivery.claimed_until < now())
       and not exists (select 1 from public.webhook_deliveries as other
                        where other.endpoint_id = delivery.endpoint_id
                          and other.id <> delivery.id
                          and other.claimed_until > now())
       for update of delivery skip locked
  ),
  claimed as (
    update public.webhook_deliveries as leased
       set claimed_until = now() + interval '5 minutes',
           lease_id = gen_random_uuid(),
           updated_at = now()
      from ready
     where leased.id = ready.id
    returning leased.endpoint_id, leased.event_id, leased.event_type,
              leased.body, leased.attempts, leased.lease_id
  )
  select endpoint.url, claimed.event_id, claimed.event_type, claimed.body,
         claimed.attempts + 1, claimed.lease_id
    from claimed
    join public.webhook_endpoints as endpoint on endpoint.id = claimed.endpoint_id;
end;
$$;


-- The secret that signed until the last rotation, to the worker, for a delivery
-- it holds the lease on in its own Organization, and only while the grace window
-- is open. Null at any other time: no rotation, an expired window, a stale lease.
-- The delivery is then signed with the current secret alone.
create function app.webhook_delivery_previous_secret(
  target_delivery_id uuid,
  target_lease_id uuid
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  grace_secret text;
begin
  if acting_organization is null then
    raise exception 'reading a signing secret requires a worker context'
      using errcode = '42501';
  end if;

  select signing_key.previous_signing_secret
    into grace_secret
    from public.webhook_deliveries as delivery
    join public.webhook_endpoint_secrets as signing_key on signing_key.endpoint_id = delivery.endpoint_id
   where delivery.id = target_delivery_id
     and delivery.organization_id = acting_organization
     and delivery.status in ('pending', 'retrying')
     and delivery.lease_id = target_lease_id
     and delivery.claimed_until > now()
     and signing_key.previous_secret_expires_at > now();

  return grace_secret;
end;
$$;

revoke execute on function app.webhook_delivery_previous_secret(uuid, uuid)
  from public, ranza_app, ranza_auth;
grant execute on function app.webhook_delivery_previous_secret(uuid, uuid) to ranza_worker;

-- ---------------------------------------------------------------------------
-- Editing an endpoint, rotating its secret (INT-DEF-01, INT-DEF-02)
-- ---------------------------------------------------------------------------

-- Everything a person can change about an endpoint except its secret, in one
-- statement and one audit record, with the gates of registering one: the
-- permission, reach to the whole Organization and the commercial gates. The
-- address is checked the way registering checks it (the table's own constraint,
-- and the module's target check before this is called) and may not collide with
-- another active endpoint's. What was on its way keeps going: a delivery reads
-- the address when it is claimed, so a changed address takes what is queued with
-- it, and events the endpoint no longer subscribes to that were already queued
-- are still sent.
--
-- The audit record names the host, never the path or query, and which fields
-- changed, never what they were changed from.
create function app.update_webhook_endpoint(
  target_endpoint_id uuid,
  endpoint_name text,
  endpoint_url text,
  endpoint_events text[],
  endpoint_property_id uuid,
  endpoint_enabled boolean
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor uuid := app.current_user_id();
  current_endpoint public.webhook_endpoints%rowtype;
  changed text[] := '{}';
begin
  select endpoint.* into current_endpoint
    from public.webhook_endpoints as endpoint
   where endpoint.id = target_endpoint_id
     and endpoint.status = 'active'
     for update;

  if actor is null
     or current_endpoint.id is null
     or not app.webhook_endpoints_are_managed_by_caller(current_endpoint.organization_id) then
    raise exception 'editing a webhook needs integrations.manage with reach to the whole Organization'
      using errcode = '42501';
  end if;

  if endpoint_enabled is null then
    raise exception 'an endpoint is either on or off'
      using errcode = '22023';
  end if;

  if endpoint_property_id is not null
     and not exists (select 1 from public.properties as property
                      where property.id = endpoint_property_id
                        and property.organization_id = current_endpoint.organization_id) then
    raise exception 'that Property is not the Organization''s'
      using errcode = '22023';
  end if;

  if exists (select 1 from public.webhook_endpoints as other
              where other.organization_id = current_endpoint.organization_id
                and other.status = 'active'
                and other.url = endpoint_url
                and other.id <> target_endpoint_id) then
    raise exception 'that address is already registered'
      using errcode = '23505';
  end if;

  if btrim(endpoint_name) is distinct from current_endpoint.name then
    changed := array_append(changed, 'name');
  end if;
  if endpoint_url is distinct from current_endpoint.url then
    changed := array_append(changed, 'url');
  end if;
  if (select array_agg(event order by event) from unnest(endpoint_events) as event)
     is distinct from
     (select array_agg(event order by event) from unnest(current_endpoint.event_types) as event) then
    changed := array_append(changed, 'eventTypes');
  end if;
  if endpoint_property_id is distinct from current_endpoint.property_id then
    changed := array_append(changed, 'property');
  end if;
  if endpoint_enabled is distinct from current_endpoint.enabled then
    changed := array_append(changed, 'enabled');
  end if;

  update public.webhook_endpoints
     set name = btrim(endpoint_name),
         url = endpoint_url,
         event_types = endpoint_events,
         property_id = endpoint_property_id,
         enabled = endpoint_enabled,
         updated_at = now()
   where id = target_endpoint_id;

  perform app.record_webhook_audit(
    current_endpoint.organization_id, null, 'webhook_endpoint.updated',
    'webhook_endpoint', target_endpoint_id, null,
    jsonb_build_object(
      'host', substring(endpoint_url from '^https?://([^/?#:]+)'),
      'changed', to_jsonb(changed),
      'eventTypes', to_jsonb(endpoint_events),
      'propertyId', endpoint_property_id,
      'enabled', endpoint_enabled));

  return true;
end;
$$;

-- The secret is generated and enveloped by the caller, as at registration. The
-- one that signed until now becomes the previous secret and keeps signing for
-- twenty-four hours, so a receiver can be given the new one without a gap; a
-- rotation inside that window replaces the previous secret too, because there
-- is one. Returns when the old one stops signing.
create function app.rotate_webhook_endpoint_secret(
  target_endpoint_id uuid,
  new_secret text
)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor uuid := app.current_user_id();
  endpoint_organization uuid;
  grace_ends timestamptz := now() + interval '24 hours';
begin
  select endpoint.organization_id into endpoint_organization
    from public.webhook_endpoints as endpoint
   where endpoint.id = target_endpoint_id
     and endpoint.status = 'active'
     for update;

  if actor is null
     or endpoint_organization is null
     or not app.webhook_endpoints_are_managed_by_caller(endpoint_organization) then
    raise exception 'rotating a webhook secret needs integrations.manage with reach to the whole Organization'
      using errcode = '42501';
  end if;

  update public.webhook_endpoint_secrets
     set previous_signing_secret = secret,
         previous_secret_expires_at = grace_ends,
         secret = new_secret
   where endpoint_id = target_endpoint_id;

  if not found then
    raise exception 'that endpoint has no secret to rotate'
      using errcode = '22023';
  end if;

  update public.webhook_endpoints
     set updated_at = now()
   where id = target_endpoint_id;

  perform app.record_webhook_audit(
    endpoint_organization, null, 'webhook_endpoint.secret_rotated',
    'webhook_endpoint', target_endpoint_id, null,
    jsonb_build_object('previousValidUntil', grace_ends));

  return grace_ends;
end;
$$;

-- When each endpoint's previous secret stops signing, for the endpoints whose
-- window is still open, to someone who manages endpoints. The secret itself is
-- never returned.
create function app.webhook_endpoint_grace(target_organization_id uuid)
returns table (endpoint_id uuid, previous_valid_until timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select signing_key.endpoint_id, signing_key.previous_secret_expires_at
    from public.webhook_endpoint_secrets as signing_key
    join public.webhook_endpoints as endpoint on endpoint.id = signing_key.endpoint_id
   where endpoint.organization_id = target_organization_id
     and endpoint.status = 'active'
     and signing_key.previous_secret_expires_at > now()
     and app.webhook_endpoints_are_managed_by_caller(target_organization_id)
$$;

revoke execute on function app.update_webhook_endpoint(uuid, text, text, text[], uuid, boolean)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.rotate_webhook_endpoint_secret(uuid, text)
  from public, ranza_auth, ranza_worker;
revoke execute on function app.webhook_endpoint_grace(uuid)
  from public, ranza_auth, ranza_worker;
grant execute on function app.update_webhook_endpoint(uuid, text, text, text[], uuid, boolean) to ranza_app;
grant execute on function app.rotate_webhook_endpoint_secret(uuid, text) to ranza_app;
grant execute on function app.webhook_endpoint_grace(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Rewriting stored secrets under the current key (LY-DEF-05)
-- ---------------------------------------------------------------------------

-- The database never holds a key, so it cannot re-encrypt anything itself: the
-- worker reads what is stored under another key, opens and seals it with the
-- keyring it was given, and writes it back through the function below. Three
-- functions, all the worker's alone:
--
--   webhook_organizations_to_reencrypt  which Organizations have anything to do:
--                                       ids, no context, nothing secret (the
--                                       shape of due_webhook_deliveries).
--   webhook_secrets_to_reencrypt        one Organization's stale secrets, in its
--                                       own worker context, a batch at a time.
--   reencrypt_webhook_secrets           writes one back, only if the row is still
--                                       what was read.
--
-- A secret is stale when it is not an envelope under `current_key_version`: an
-- older version, or text stored before encryption was configured. A previous
-- secret whose window has closed is stale too, and is dropped and not rewritten:
-- it signs nothing and the less of it is kept the better.
create function app.webhook_organizations_to_reencrypt(current_key_version integer)
returns table (organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct endpoint.organization_id
    from public.webhook_endpoint_secrets as signing_key
    join public.webhook_endpoints as endpoint on endpoint.id = signing_key.endpoint_id
   where signing_key.secret !~ ('^enc:v' || current_key_version::text || ':')
      or (signing_key.previous_signing_secret is not null
          and (signing_key.previous_secret_expires_at <= now()
               or signing_key.previous_signing_secret !~ ('^enc:v' || current_key_version::text || ':')))
$$;

create function app.webhook_secrets_to_reencrypt(
  current_key_version integer,
  batch_size integer
)
returns table (
  endpoint_id uuid,
  secret text,
  previous_signing_secret text,
  previous_expired boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading signing secrets requires a worker context'
      using errcode = '42501';
  end if;

  return query
  select signing_key.endpoint_id, signing_key.secret,
         signing_key.previous_signing_secret,
         coalesce(signing_key.previous_secret_expires_at <= now(), false)
    from public.webhook_endpoint_secrets as signing_key
    join public.webhook_endpoints as endpoint on endpoint.id = signing_key.endpoint_id
   where endpoint.organization_id = acting_organization
     and (signing_key.secret !~ ('^enc:v' || current_key_version::text || ':')
          or (signing_key.previous_signing_secret is not null
              and (signing_key.previous_secret_expires_at <= now()
                   or signing_key.previous_signing_secret !~ ('^enc:v' || current_key_version::text || ':'))))
   order by signing_key.endpoint_id
   limit least(greatest(batch_size, 1), 100);
end;
$$;

-- Compare and swap: the row is written only if both secrets are still what the
-- worker read, so a rotation that landed in between is not undone by a rewrite
-- of the secret it replaced. False means somebody changed it first and the next
-- pass will read it again. A null `new_previous` clears the previous secret and
-- its expiry together.
create function app.reencrypt_webhook_secrets(
  target_endpoint_id uuid,
  expected_secret text,
  new_secret text,
  expected_previous text,
  new_previous text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'rewriting signing secrets requires a worker context'
      using errcode = '42501';
  end if;

  update public.webhook_endpoint_secrets as signing_key
     set secret = new_secret,
         previous_signing_secret = new_previous,
         previous_secret_expires_at =
           case when new_previous is null then null
                else signing_key.previous_secret_expires_at end
    from public.webhook_endpoints as endpoint
   where signing_key.endpoint_id = target_endpoint_id
     and endpoint.id = signing_key.endpoint_id
     and endpoint.organization_id = acting_organization
     and signing_key.secret = expected_secret
     and signing_key.previous_signing_secret is not distinct from expected_previous;

  return found;
end;
$$;

revoke execute on function app.webhook_organizations_to_reencrypt(integer)
  from public, ranza_app, ranza_auth;
revoke execute on function app.webhook_secrets_to_reencrypt(integer, integer)
  from public, ranza_app, ranza_auth;
revoke execute on function app.reencrypt_webhook_secrets(uuid, text, text, text, text)
  from public, ranza_app, ranza_auth;
grant execute on function app.webhook_organizations_to_reencrypt(integer) to ranza_worker;
grant execute on function app.webhook_secrets_to_reencrypt(integer, integer) to ranza_worker;
grant execute on function app.reencrypt_webhook_secrets(uuid, text, text, text, text) to ranza_worker;
