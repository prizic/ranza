-- The Prizic Control Plane's database boundary (ADR 0070).
--
-- ON THE NUMBER. 017000 to 017400 belong to the Control Plane lane.
--
-- Blueprint 14 forbids mixing Prizic Control Plane permissions with
-- Organization staff permissions, and blueprint 4.4 says a high-risk support
-- action needs strong authentication, explicit authorization, a reason and an
-- immutable audit record. This migration is the first half of making both true
-- in the database rather than in a screen:
--
--   * a role of its own, ranza_control_plane, that is nobody's Staff Member;
--   * a schema of its own, control_plane, that no other runtime role can enter;
--   * who may use it (control_plane.operators) and what they did
--     (control_plane.audit_records), neither of which reads
--     organization_memberships — a person is a Control Plane operator because a
--     row here says so, never because they own an Organization;
--   * the helpers every function below asks first.
--
-- The shape of the access is ADR 0027's strict one, and it is stricter than the
-- worker's: ranza_control_plane holds NO grant on any table, in this schema or
-- any other. Everything it can do is a SECURITY DEFINER function that names the
-- acting operator, asks require_operator() before it reads or writes anything,
-- and — when it changes something — writes its audit record in the same
-- statement list, so the action and its record commit or roll back together.
-- A connection that is stolen, or a query that is injected, can therefore call
-- the functions and nothing else: it cannot select a password hash, because no
-- function returns one and no grant reaches the table.
--
-- Terminology. "Operator" in this file is a person at Prizic who uses the
-- Control Plane. It is NOT an Organization (the pilot's word for that is
-- superseded and must not come back); the table name is the owner's brief for
-- this lane and ADR 0070 defines it.
--
-- Errors. Every refusal carries its own SQLSTATE so the module can name it
-- without parsing prose:
--   CP001  the caller is not an active operator
--   CP002  the caller is an operator whose role may not do this
--   CP003  a mutating call carried no reason, or one too short to be one
--   CP004  the thing named does not exist
--   CP005  an argument is not acceptable
--   CP006  the thing is not in a state this can be done to
--
-- No Prisma-generated section. A module that owns a schema reaches it with raw
-- SQL through its injected client, so prisma/schema.prisma models none of this.

-- ---------------------------------------------------------------------------
-- The role
-- ---------------------------------------------------------------------------

-- LOGIN without a password, like ranza_app and ranza_worker: each environment
-- supplies its own credential out of band. Deliberately not a superuser, no
-- BYPASSRLS and not an owner — the Control Plane's composition root asks
-- pg_roles at boot and refuses to start if any of that has become untrue,
-- because a connection URL cannot say it.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'ranza_control_plane') then
    create role ranza_control_plane login;
  end if;
end
$$;

comment on role ranza_control_plane is
  'The Prizic Control Plane. Reaches nothing by table: only the SECURITY DEFINER functions of schema control_plane, each of which asks who is acting first.';

-- ---------------------------------------------------------------------------
-- The schema, closed to everybody else
-- ---------------------------------------------------------------------------

create schema control_plane;

comment on schema control_plane is
  'Prizic Control Plane (ADR 0070). Operators, the immutable record of what they did, and the functions that are the only way in.';

revoke all on schema control_plane from public;
revoke all on schema control_plane from ranza_app;
revoke all on schema control_plane from ranza_auth;
revoke all on schema control_plane from ranza_worker;
grant usage on schema control_plane to ranza_control_plane;

-- Stated rather than assumed, as the outbox migration does: the Control Plane
-- role is granted nothing in the schemas the other roles use. It reaches them
-- only through the functions below, which run as their owner.
revoke all on schema app from ranza_control_plane;
revoke all on schema audit from ranza_control_plane;
revoke all on schema outbox from ranza_control_plane;
revoke all on schema notifications from ranza_control_plane;

-- ---------------------------------------------------------------------------
-- Who may use it
-- ---------------------------------------------------------------------------

create table control_plane.operators (
  id uuid primary key default gen_random_uuid(),

  -- One operator per person. The person is a Ranza user so that the one
  -- authentication system (ADR 0005) signs them in; what they may do here is
  -- this row's, and nothing about an Organization they might also belong to.
  user_id uuid not null unique references public.users(id) on delete restrict,

  -- platform_admin   everything, and may reset another operator's second factor
  -- support_agent    resets a non-operator's second factor, replays dead letters
  -- billing_admin    subscription, entitlements and Organization status
  -- ops_readonly     reads, and changes nothing
  role text not null
    check (role in ('platform_admin', 'support_agent', 'billing_admin', 'ops_readonly')),

  status text not null default 'active'
    check (status in ('active', 'suspended')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Who added this operator; null for the first, who is added from outside by
  -- somebody with database access (see scripts/db-seed-control-plane.mjs).
  created_by uuid references public.users(id) on delete restrict
);

comment on table control_plane.operators is
  'Prizic personnel who may use the Control Plane. Never derived from organization_memberships: an Organization Owner is not an operator, and an operator is not a Staff Member.';

-- ---------------------------------------------------------------------------
-- What they did
-- ---------------------------------------------------------------------------

create table control_plane.audit_records (
  id uuid primary key default gen_random_uuid(),

  -- Both, deliberately. The operator row is the authority at the time; the user
  -- id survives the operator being suspended and says who it was.
  operator_id uuid not null references control_plane.operators(id) on delete restrict,
  operator_user_id uuid not null references public.users(id) on delete restrict,

  -- Dotted and lower case, the vocabulary audit.records uses.
  action text not null
    check (action ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  target_type text not null
    check (target_type ~ '^[a-z][a-z0-9_]*$'),
  target_id uuid not null,

  -- Opaque scope, no foreign key, exactly as audit.records has none: the record
  -- must stay readable whatever happens to the thing it describes.
  target_organization_id uuid,

  reason text not null
    check (char_length(btrim(reason)) >= 5 and char_length(btrim(reason)) <= 2000),

  -- Facts before and after. Never a secret: no token, no hash, no address, no
  -- payload. Each function chooses what goes in; none copies a row whole.
  before_state jsonb,
  after_state jsonb,

  request_id text check (request_id is null or char_length(request_id) <= 128),
  occurred_at timestamptz not null default now()
);

create index audit_records_occurred_idx
  on control_plane.audit_records (occurred_at desc, id desc);
create index audit_records_organization_idx
  on control_plane.audit_records (target_organization_id, occurred_at desc, id desc);
create index audit_records_action_idx
  on control_plane.audit_records (action, occurred_at desc, id desc);

comment on table control_plane.audit_records is
  'Append-only. Written by the same function that did the thing it records, so the two cannot disagree (blueprint 4.4, 7.4).';

-- A statement-level trigger fires even when the statement matches no rows, so an
-- UPDATE with an unsatisfiable WHERE is refused as well as a real one. TRUNCATE
-- is a separate event and is closed separately.
create function control_plane.forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'control_plane.audit_records is append-only'
    using errcode = '42501';
end;
$$;

create trigger audit_records_append_only
  before update or delete on control_plane.audit_records
  for each statement execute function control_plane.forbid_rewrite();

create trigger audit_records_no_truncate
  before truncate on control_plane.audit_records
  for each statement execute function control_plane.forbid_rewrite();

-- Row-level security with no policy: a role that is somehow granted a table here
-- later still reads nothing. The functions below run as the table owner, which
-- is how every definer in this repository reaches a forced-RLS table.
alter table control_plane.operators enable row level security;
alter table control_plane.operators force row level security;
alter table control_plane.audit_records enable row level security;
alter table control_plane.audit_records force row level security;

revoke all on control_plane.operators from public;
revoke all on control_plane.audit_records from public;

-- ---------------------------------------------------------------------------
-- The helpers every function asks first
-- ---------------------------------------------------------------------------

-- Not granted to anyone: they are called from inside the functions below, which
-- run as their owner. A helper a role could call itself would be a second front
-- door.

-- Who is acting, and may they do this. The user must be active as well as the
-- operator row: a suspended person (OA-S1-15) is nobody here either.
create function control_plane.require_operator(
  p_user_id uuid,
  p_roles text[]
)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  acting_role text;
begin
  if p_user_id is null then
    raise exception 'the caller is not a Control Plane operator'
      using errcode = 'CP001';
  end if;

  select operator.id, operator.role
    into acting_operator, acting_role
    from control_plane.operators as operator
    join public.users as person on person.id = operator.user_id
   where operator.user_id = p_user_id
     and operator.status = 'active'
     and person.status = 'active';

  if acting_operator is null then
    raise exception 'the caller is not a Control Plane operator'
      using errcode = 'CP001';
  end if;

  if not (acting_role = any (p_roles)) then
    raise exception 'the operator role % may not do this', acting_role
      using errcode = 'CP002';
  end if;

  return acting_operator;
end;
$$;

-- A reason is trimmed before it is judged and before it is stored, so five
-- spaces and a letter is not a reason.
create function control_plane.require_reason(p_reason text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  trimmed text := btrim(coalesce(p_reason, ''));
begin
  if char_length(trimmed) < 5 or char_length(trimmed) > 2000 then
    raise exception 'a reason of 5 to 2000 characters is required'
      using errcode = 'CP003';
  end if;
  return trimmed;
end;
$$;

create function control_plane.record_action(
  p_operator_id uuid,
  p_operator_user_id uuid,
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_target_organization_id uuid,
  p_reason text,
  p_before jsonb,
  p_after jsonb,
  p_request_id text
)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  insert into control_plane.audit_records
    (operator_id, operator_user_id, action, target_type, target_id,
     target_organization_id, reason, before_state, after_state, request_id)
  values
    (p_operator_id, p_operator_user_id, p_action, p_target_type, p_target_id,
     p_target_organization_id, p_reason, p_before, p_after,
     nullif(btrim(p_request_id), ''))
  returning id;
$$;

revoke execute on function control_plane.forbid_rewrite() from public;
revoke execute on function control_plane.require_operator(uuid, text[]) from public;
revoke execute on function control_plane.require_reason(text) from public;
revoke execute on function control_plane.record_action(
  uuid, uuid, text, text, uuid, uuid, text, jsonb, jsonb, text) from public;

-- ---------------------------------------------------------------------------
-- Who is asking: the one function that does not raise
-- ---------------------------------------------------------------------------

-- The server funnel calls this to decide between a Control Plane screen and a
-- refusal page, so "no row" is an answer and not an error. A suspended operator
-- is returned, with their status, so the refusal can say why; every other
-- function treats them as nobody.
create function control_plane.whoami(p_operator_user_id uuid)
returns table (operator_id uuid, role text, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select operator.id, operator.role, operator.status
    from control_plane.operators as operator
    join public.users as person on person.id = operator.user_id
   where operator.user_id = p_operator_user_id
     and person.status = 'active';
$$;

-- ---------------------------------------------------------------------------
-- Reads: the Organizations
-- ---------------------------------------------------------------------------

-- Every operator role may read these. They carry names, counts and states —
-- never a Guest, a Resident, a folio or a Staff Member's name — which is why
-- reading is not itself audited and writing always is (ADR 0070).
create function control_plane.list_organizations(
  p_operator_user_id uuid,
  p_search text default null,
  p_status text default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  name text,
  status text,
  default_locale text,
  created_at timestamptz,
  property_count bigint,
  staff_count bigint,
  subscription_status text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  needle text := lower(btrim(coalesce(p_search, '')));
begin
  perform control_plane.require_operator(
    p_operator_user_id,
    array['platform_admin', 'support_agent', 'billing_admin', 'ops_readonly']);

  if p_status is not null
     and p_status not in ('pending', 'active', 'suspended', 'archived') then
    raise exception 'unknown Organization status %', p_status
      using errcode = 'CP005';
  end if;

  return query
  select organization.id,
         organization.name,
         organization.status,
         organization.default_locale,
         organization.created_at,
         (select count(*) from public.properties as property
           where property.organization_id = organization.id),
         (select count(*) from public.organization_memberships as membership
           where membership.organization_id = organization.id
             and membership.status = 'active'),
         subscription.status,
         count(*) over ()
    from public.organizations as organization
    left join public.subscriptions as subscription
      on subscription.organization_id = organization.id
   where (needle = '' or position(needle in lower(organization.name)) > 0)
     and (p_status is null or organization.status = p_status)
   order by organization.created_at desc, organization.id
   limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function control_plane.get_organization(
  p_operator_user_id uuid,
  p_org_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  detail jsonb;
begin
  perform control_plane.require_operator(
    p_operator_user_id,
    array['platform_admin', 'support_agent', 'billing_admin', 'ops_readonly']);

  select jsonb_build_object(
           'organization', jsonb_build_object(
             'id', organization.id,
             'name', organization.name,
             'status', organization.status,
             'default_locale', organization.default_locale,
             'created_at', organization.created_at,
             'updated_at', organization.updated_at),
           'subscription', (
             select jsonb_build_object(
                      'status', subscription.status,
                      'created_at', subscription.created_at,
                      'updated_at', subscription.updated_at)
               from public.subscriptions as subscription
              where subscription.organization_id = organization.id),
           'entitlements', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'module_key', entitlement.module_key,
                        'status', entitlement.status)
                      order by entitlement.module_key)
               from public.entitlements as entitlement
              where entitlement.organization_id = organization.id), '[]'::jsonb),
           'properties', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', property.id,
                        'name', property.name,
                        'status', property.status,
                        'timezone', property.timezone,
                        'currency', property.currency,
                        'operating_model', property.operating_model,
                        'capabilities', coalesce((
                          select jsonb_agg(
                                   jsonb_build_object(
                                     'capability_key', capability.capability_key,
                                     'enabled', capability.enabled)
                                   order by capability.capability_key)
                            from public.property_capabilities as capability
                           where capability.property_id = property.id), '[]'::jsonb))
                      order by property.name, property.id)
               from public.properties as property
              where property.organization_id = organization.id), '[]'::jsonb),
           'staff_count', (
             select count(*)
               from public.organization_memberships as membership
              where membership.organization_id = organization.id
                and membership.status = 'active'),
           'pending_invitations', (
             select count(*)
               from public.staff_invitations as invitation
              where invitation.organization_id = organization.id
                and invitation.status = 'pending'
                and invitation.expires_at > now()))
    into detail
    from public.organizations as organization
   where organization.id = p_org_id;

  if detail is null then
    raise exception 'no such Organization' using errcode = 'CP004';
  end if;
  return detail;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads: the audit trail and the platform's health
-- ---------------------------------------------------------------------------

create function control_plane.list_audit_records(
  p_operator_user_id uuid,
  p_action text default null,
  p_target_organization_id uuid default null,
  p_filter_operator_user_id uuid default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid,
  occurred_at timestamptz,
  operator_user_id uuid,
  operator_email text,
  action text,
  target_type text,
  target_id uuid,
  target_organization_id uuid,
  target_organization_name text,
  reason text,
  before_state jsonb,
  after_state jsonb,
  request_id text,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform control_plane.require_operator(
    p_operator_user_id,
    array['platform_admin', 'support_agent', 'billing_admin', 'ops_readonly']);

  return query
  select record.id,
         record.occurred_at,
         record.operator_user_id,
         person.email,
         record.action,
         record.target_type,
         record.target_id,
         record.target_organization_id,
         organization.name,
         record.reason,
         record.before_state,
         record.after_state,
         record.request_id,
         count(*) over ()
    from control_plane.audit_records as record
    join public.users as person on person.id = record.operator_user_id
    left join public.organizations as organization
      on organization.id = record.target_organization_id
   where (p_action is null or record.action = p_action)
     and (p_target_organization_id is null
          or record.target_organization_id = p_target_organization_id)
     and (p_filter_operator_user_id is null
          or record.operator_user_id = p_filter_operator_user_id)
   order by record.occurred_at desc, record.id desc
   limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- One round trip for the overview. What it counts is the platform's own
-- plumbing — the queue, the mail, the webhooks — and none of it carries a
-- person: ids, states and counts.
create function control_plane.get_platform_health(p_operator_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform control_plane.require_operator(
    p_operator_user_id,
    array['platform_admin', 'support_agent', 'billing_admin', 'ops_readonly']);

  return jsonb_build_object(
    'organizations', jsonb_build_object(
      'total', (select count(*) from public.organizations),
      'active', (select count(*) from public.organizations where status = 'active'),
      'pending', (select count(*) from public.organizations where status = 'pending'),
      'suspended', (select count(*) from public.organizations where status = 'suspended'),
      'archived', (select count(*) from public.organizations where status = 'archived')),
    'properties', (select count(*) from public.properties where status = 'active'),
    'dead_letters', (
      select count(*) from outbox.events
       where dead_at is not null and published_at is null),
    'stalled_events', (
      select count(*) from outbox.events
       where published_at is null and dead_at is null
         and available_at < now() - interval '15 minutes'),
    'dead_notifications', (
      select count(*) from notifications.messages
       where status = 'dead_letter'),
    'failed_webhook_deliveries_24h', (
      select count(*) from public.webhook_deliveries
       where status = 'failed' and updated_at > now() - interval '24 hours'),
    'recent_failed_deliveries', coalesce((
      select jsonb_agg(failed order by failed_at desc)
        from (
          select delivery.updated_at as failed_at,
                 jsonb_build_object(
                   'id', delivery.id,
                   'organization_id', delivery.organization_id,
                   'organization_name', organization.name,
                   'event_type', delivery.event_type,
                   'last_failure', delivery.last_failure,
                   'attempts', delivery.attempts,
                   'failed_at', delivery.updated_at) as failed
            from public.webhook_deliveries as delivery
            join public.organizations as organization
              on organization.id = delivery.organization_id
           where delivery.status = 'failed'
           order by delivery.updated_at desc
           limit 5) as latest), '[]'::jsonb),
    'recent_actions', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', recent.id,
                 'occurred_at', recent.occurred_at,
                 'action', recent.action,
                 'target_type', recent.target_type,
                 'target_organization_id', recent.target_organization_id)
               order by recent.occurred_at desc, recent.id desc)
        from (
          select * from control_plane.audit_records
           order by occurred_at desc, id desc
           limit 5) as recent), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- The grants: the functions above, and nothing else
-- ---------------------------------------------------------------------------

revoke execute on function control_plane.whoami(uuid) from public;
revoke execute on function control_plane.list_organizations(
  uuid, text, text, integer, integer) from public;
revoke execute on function control_plane.get_organization(uuid, uuid) from public;
revoke execute on function control_plane.list_audit_records(
  uuid, text, uuid, uuid, integer, integer) from public;
revoke execute on function control_plane.get_platform_health(uuid) from public;

grant execute on function control_plane.whoami(uuid) to ranza_control_plane;
grant execute on function control_plane.list_organizations(
  uuid, text, text, integer, integer) to ranza_control_plane;
grant execute on function control_plane.get_organization(uuid, uuid)
  to ranza_control_plane;
grant execute on function control_plane.list_audit_records(
  uuid, text, uuid, uuid, integer, integer) to ranza_control_plane;
grant execute on function control_plane.get_platform_health(uuid)
  to ranza_control_plane;
