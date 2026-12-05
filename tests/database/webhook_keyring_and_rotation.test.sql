-- Webhook keyring rotation, endpoint editing, secret rotation with a grace
-- window, Property-scoped endpoints, the subscription gate and the dead-letter
-- index (20260916025300, ADR 0086; LY-DEF-05, INT-DEF-01, INT-DEF-02,
-- INT-DEF-04, INT-DEF-06).
--
-- Roles are entered and left with `set local role`; `none` returns to whichever
-- role connected, which bypasses policies locally and on the hosted database
-- alike. State the worker's or a Staff Member's functions wrote is read back as
-- that owner, because neither role holds a grant on the secrets table, which is
-- the point. Grants and privileges are read from the catalogue, so an absent
-- object is a failed assertion and not an error that ends the suite.
begin;
select plan(83);

-- ---------------------------------------------------------------------------
-- Fixture
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('d1000000-0000-4000-8000-000000000001', 'kr-manager@example.test'),
  ('d1000000-0000-4000-8000-000000000002', 'kr-assigned@example.test'),
  ('d1000000-0000-4000-8000-000000000003', 'kr-viewer@example.test'),
  ('d1000000-0000-4000-8000-000000000004', 'kr-other@example.test'),
  ('d1000000-0000-4000-8000-000000000005', 'kr-unlicensed@example.test');

insert into public.organizations (id, name, status) values
  ('d2000000-0000-4000-8000-000000000001', 'Keyring Org', 'active'),
  ('d2000000-0000-4000-8000-000000000002', 'Other Org', 'active'),
  ('d2000000-0000-4000-8000-000000000003', 'Lapsed Subscription Org', 'active'),
  ('d2000000-0000-4000-8000-000000000004', 'Suspended Org', 'suspended'),
  ('d2000000-0000-4000-8000-000000000005', 'Unlicensed Org', 'active');

insert into public.subscriptions (organization_id, status) values
  ('d2000000-0000-4000-8000-000000000001', 'active'),
  ('d2000000-0000-4000-8000-000000000002', 'active'),
  ('d2000000-0000-4000-8000-000000000003', 'suspended'),
  ('d2000000-0000-4000-8000-000000000004', 'active'),
  ('d2000000-0000-4000-8000-000000000005', 'active');

insert into public.entitlements (organization_id, module_key, status) values
  ('d2000000-0000-4000-8000-000000000001', 'platform_core', 'active'),
  ('d2000000-0000-4000-8000-000000000002', 'platform_core', 'active'),
  ('d2000000-0000-4000-8000-000000000003', 'platform_core', 'active'),
  ('d2000000-0000-4000-8000-000000000004', 'platform_core', 'active'),
  ('d2000000-0000-4000-8000-000000000005', 'platform_core', 'active');

insert into public.properties (id, organization_id, name) values
  ('d3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'First Property'),
  ('d3000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'Second Property'),
  ('d3000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000002', 'Other Org Property'),
  ('d3000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000003', 'Lapsed Property'),
  ('d3000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000004', 'Suspended Property'),
  ('d3000000-0000-4000-8000-000000000006', 'd2000000-0000-4000-8000-000000000005', 'Unlicensed Property');

insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('d3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'integrations', true),
  ('d3000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'integrations', true),
  ('d3000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000002', 'integrations', true),
  ('d3000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000003', 'integrations', true),
  ('d3000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000004', 'integrations', true),
  ('d3000000-0000-4000-8000-000000000006', 'd2000000-0000-4000-8000-000000000005', 'integrations', false);

insert into public.staff_roles (id, scope_id, organization_id, key, name, permissions) values
  ('d4000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'kr_manager', 'Manager', array['integrations.manage', 'integrations.view']),
  ('d4000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'kr_viewer', 'Viewer', array['integrations.view']),
  ('d4000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000002', 'kr_manager', 'Manager', array['integrations.manage', 'integrations.view']),
  ('d4000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000005', 'kr_manager', 'Manager', array['integrations.manage', 'integrations.view']);

insert into public.organization_memberships (organization_id, user_id, role, role_scope_id, access_scope) values
  ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'kr_manager', 'd2000000-0000-4000-8000-000000000001', 'organization_wide'),
  ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002', 'kr_manager', 'd2000000-0000-4000-8000-000000000001', 'assigned_properties'),
  ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000003', 'kr_viewer', 'd2000000-0000-4000-8000-000000000001', 'organization_wide'),
  ('d2000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000004', 'kr_manager', 'd2000000-0000-4000-8000-000000000002', 'organization_wide'),
  ('d2000000-0000-4000-8000-000000000005', 'd1000000-0000-4000-8000-000000000005', 'kr_manager', 'd2000000-0000-4000-8000-000000000005', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('d3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002');

-- E1 receives every Property's events; E2 only the first Property's; E3 is
-- switched off; E4 and E5 belong to the Organizations whose gate is closed; E6
-- belongs to the other Organization.
insert into public.webhook_endpoints
  (id, organization_id, name, url, event_types, created_by, property_id, enabled) values
  ('d5000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'Whole Organization', 'https://hooks.example.test/all',
   array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000001', null, true),
  ('d5000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'First Property only', 'https://hooks.example.test/first',
   array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001', true),
  ('d5000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000001', 'Switched off', 'https://hooks.example.test/off',
   array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000001', null, false),
  ('d5000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000003', 'Lapsed endpoint', 'https://hooks.example.test/lapsed',
   array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000001', null, true),
  ('d5000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000004', 'Suspended endpoint', 'https://hooks.example.test/suspended',
   array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000001', null, true),
  ('d5000000-0000-4000-8000-000000000006', 'd2000000-0000-4000-8000-000000000002', 'Other Org endpoint', 'https://hooks.example.test/other',
   array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000004', null, true);

insert into public.webhook_endpoints
  (id, organization_id, name, url, event_types, created_by) values
  ('d5000000-0000-4000-8000-000000000007', 'd2000000-0000-4000-8000-000000000001', 'Already current', 'https://hooks.example.test/current',
   array['reservation.created'], 'd1000000-0000-4000-8000-000000000001');

-- Secrets in three states: under key 1, under key 2, and never encrypted.
insert into public.webhook_endpoint_secrets (endpoint_id, secret) values
  ('d5000000-0000-4000-8000-000000000001', 'enc:v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc'),
  ('d5000000-0000-4000-8000-000000000002', 'enc:v2:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc'),
  ('d5000000-0000-4000-8000-000000000003', 'whsec_never_encrypted_0123456789abcdefghij'),
  ('d5000000-0000-4000-8000-000000000004', 'whsec_lapsed_org_secret_0123456789abcdefg'),
  ('d5000000-0000-4000-8000-000000000005', 'whsec_suspended_org_secret_0123456789abcd'),
  ('d5000000-0000-4000-8000-000000000006', 'enc:v1:dddddddddddddddd:eeeeeeeeeeeeeeeeeeeeee:ffffffffffffffff'),
  ('d5000000-0000-4000-8000-000000000007', 'enc:v2:currentcurrentcu:cccccccccccccccccccccc:cccccccccccccccc');

insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('d7000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'KR-101', 'room', 2),
  ('d7000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'KR-201', 'room', 2),
  ('d7000000-0000-4000-8000-000000000003', 'd3000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000003', 'KR-301', 'room', 2),
  ('d7000000-0000-4000-8000-000000000004', 'd3000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000004', 'KR-401', 'room', 2);

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id, stay_type, status, starts_on, ends_on) values
  ('d8000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000001',
   'd7000000-0000-4000-8000-000000000001', null, 'guest', 'in_house',
   app.property_today('d3000000-0000-4000-8000-000000000001'), app.property_today('d3000000-0000-4000-8000-000000000001') + 2),
  ('d8000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'd3000000-0000-4000-8000-000000000002',
   'd7000000-0000-4000-8000-000000000002', null, 'guest', 'in_house',
   app.property_today('d3000000-0000-4000-8000-000000000002'), app.property_today('d3000000-0000-4000-8000-000000000002') + 2),
  ('d8000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000003', 'd3000000-0000-4000-8000-000000000004',
   'd7000000-0000-4000-8000-000000000003', null, 'guest', 'in_house',
   app.property_today('d3000000-0000-4000-8000-000000000004'), app.property_today('d3000000-0000-4000-8000-000000000004') + 2),
  ('d8000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000004', 'd3000000-0000-4000-8000-000000000005',
   'd7000000-0000-4000-8000-000000000004', null, 'guest', 'in_house',
   app.property_today('d3000000-0000-4000-8000-000000000005'), app.property_today('d3000000-0000-4000-8000-000000000005') + 2);

-- The first Property's check-in, the second's, a check-in that claims the
-- second Property for a stay that is the first's (forged), and one event in
-- each Organization whose gate is closed.
insert into outbox.events (id, organization_id, event_type, payload) values
  ('d6000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'stay.checked_in',
   '{"stayId":"d8000000-0000-4000-8000-000000000001","propertyId":"d3000000-0000-4000-8000-000000000001"}'),
  ('d6000000-0000-4000-8000-000000000002', 'd2000000-0000-4000-8000-000000000001', 'stay.checked_in',
   '{"stayId":"d8000000-0000-4000-8000-000000000002","propertyId":"d3000000-0000-4000-8000-000000000002"}'),
  ('d6000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000001', 'stay.checked_in',
   '{"stayId":"d8000000-0000-4000-8000-000000000001","propertyId":"d3000000-0000-4000-8000-000000000002"}'),
  ('d6000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000003', 'stay.checked_in',
   '{"stayId":"d8000000-0000-4000-8000-000000000003","propertyId":"d3000000-0000-4000-8000-000000000004"}'),
  ('d6000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000004', 'stay.checked_in',
   '{"stayId":"d8000000-0000-4000-8000-000000000004","propertyId":"d3000000-0000-4000-8000-000000000005"}');

-- Run by the owner, who steps into the worker's role for the call and out again,
-- so a test reads one line.
create function pg_temp.worker_enqueue(organization uuid, event uuid)
returns text
language plpgsql
as $$
declare
  result text;
begin
  set local role ranza_worker;
  perform set_config('app.user_id', '', true);
  perform app.set_worker_context(organization, 'webhook-keyring.test');
  select queued_count || '/' || refused_count into result
    from app.enqueue_webhook_deliveries(event);
  set local role none;
  return result;
end;
$$;

-- One lease on a delivery, the way the delivery pass takes it.
create function pg_temp.worker_lease(organization uuid, delivery uuid)
returns uuid
language plpgsql
as $$
declare
  lease uuid;
begin
  set local role ranza_worker;
  perform set_config('app.user_id', '', true);
  perform app.set_worker_context(organization, 'webhook-keyring.test');
  select claimed.lease_id into lease from app.claim_webhook_delivery(delivery) as claimed;
  set local role none;
  return lease;
end;
$$;

-- ---------------------------------------------------------------------------
-- Shape, grants and the dead-letter index
-- ---------------------------------------------------------------------------

select col_not_null('public', 'webhook_endpoints', 'enabled',
  'INT-DEF-01: an endpoint is on or off, never undecided');

select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public'
      and ((table_name = 'webhook_endpoint_secrets'
            and column_name in ('previous_signing_secret', 'previous_secret_expires_at'))
        or (table_name = 'webhook_endpoints' and column_name = 'property_id'))),
  3,
  'INT-DEF-02: the previous secret, its expiry and an endpoint''s Property are columns');

select is(
  (select bool_or(has_table_privilege(role.name, 'public.webhook_endpoint_secrets', 'select'))
          or bool_or(has_any_column_privilege(role.name, 'public.webhook_endpoint_secrets', 'select'))
     from (values ('ranza_app'), ('ranza_auth'), ('ranza_worker')) as role(name)),
  false,
  'INT-DEF-02: no application role can read the secrets table, the previous secret included');

select is(
  (select count(*)::int from information_schema.columns as c
    where c.table_schema = 'public' and c.table_name = 'webhook_endpoints'
      and c.column_name in ('property_id', 'enabled')
      and has_column_privilege('ranza_app', 'public.webhook_endpoints', c.column_name, 'select')),
  2,
  'INT-DEF-06: ranza_app reads where an endpoint reports and whether it is on');

select is(
  (select has_column_privilege('ranza_app', 'public.webhook_endpoints', 'url', 'select')),
  false,
  'INT-DEF-06: the address is still not readable from the table');

select is(
  (select count(*)::int from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'app'
      and p.proname in ('reencrypt_webhook_secrets', 'webhook_secrets_to_reencrypt',
                        'webhook_organizations_to_reencrypt', 'webhook_delivery_previous_secret')
      and has_function_privilege('ranza_worker', p.oid, 'execute')),
  4,
  'LY-DEF-05: the worker holds the four functions that read and rewrite secrets');

select is(
  (select count(*)::int from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'app'
      and p.proname in ('reencrypt_webhook_secrets', 'webhook_secrets_to_reencrypt',
                        'webhook_organizations_to_reencrypt', 'webhook_delivery_previous_secret',
                        'webhook_dispatch_is_allowed')
      and (has_function_privilege('ranza_app', p.oid, 'execute')
        or has_function_privilege('ranza_auth', p.oid, 'execute'))),
  0,
  'LY-DEF-05: ranza_app and ranza_auth hold none of the worker''s secret functions, nor the dispatch gate');

select is(
  (select count(*)::int from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'app'
      and p.proname in ('update_webhook_endpoint', 'rotate_webhook_endpoint_secret',
                        'webhook_endpoint_grace')
      and has_function_privilege('ranza_app', p.oid, 'execute')
      and not has_function_privilege('ranza_worker', p.oid, 'execute')
      and not has_function_privilege('ranza_auth', p.oid, 'execute')),
  3,
  'INT-DEF-01: editing, rotating and reading a grace window are ranza_app''s and nobody else''s');

select is(
  (select count(*)::int from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'app'
      and p.proname in ('update_webhook_endpoint', 'rotate_webhook_endpoint_secret',
                        'reencrypt_webhook_secrets', 'webhook_secrets_to_reencrypt',
                        'webhook_organizations_to_reencrypt', 'webhook_delivery_previous_secret',
                        'webhook_endpoint_grace', 'webhook_dispatch_is_allowed')
      and p.prosecdef
      and p.proconfig @> array['search_path=""']),
  8,
  'every new function is a definer with an empty search path');

select is(
  (select pg_get_indexdef(i.indexrelid)
     from pg_index as i
     join pg_class as c on c.oid = i.indexrelid
     join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'outbox' and c.relname = 'outbox_events_dead_idx'),
  'CREATE INDEX outbox_events_dead_idx ON outbox.events USING btree (dead_at) WHERE ((dead_at IS NOT NULL) AND (published_at IS NULL))',
  'the dead-letter count reads an index that holds only dead letters');

set local enable_seqscan = off;
create function pg_temp.dead_count_plan() returns text language plpgsql as $$
declare line text; plan text := '';
begin
  for line in execute
    'explain select count(*) from outbox.events where dead_at is not null and published_at is null'
  loop plan := plan || line || E'\n'; end loop;
  return plan;
end;
$$;
select matches(
  pg_temp.dead_count_plan(),
  'outbox_events_dead_idx',
  'the heartbeat''s count is answered from that index');
set local enable_seqscan = on;

select throws_ok(
  $$ insert into public.webhook_endpoint_secrets (endpoint_id, secret, previous_signing_secret)
     values (gen_random_uuid(), 'whsec_x_0123456789abcdefghijklmnopqrstuv', 'whsec_previous_0123456789abcdefghijklmn') $$,
  '23514', null,
  'INT-DEF-02: a previous secret without an end date is refused, so it cannot sign for ever');

select throws_ok(
  $$ insert into public.webhook_endpoints (organization_id, name, url, event_types, created_by, property_id)
     values ('d2000000-0000-4000-8000-000000000001', 'Wrong', 'https://hooks.example.test/wrong',
             array['stay.checked_in'], 'd1000000-0000-4000-8000-000000000001',
             'd3000000-0000-4000-8000-000000000003') $$,
  '23503', null,
  'INT-DEF-06: an endpoint cannot be scoped to another Organization''s Property');

-- ---------------------------------------------------------------------------
-- Editing an endpoint (INT-DEF-01)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000001', '  Renamed hook  ',
       'https://hooks.example.test/moved?token=secret-in-the-query',
       array['stay.checked_in', 'stay.checked_out'],
       'd3000000-0000-4000-8000-000000000002', true) $$,
  'INT-DEF-01: a Manager with the whole Organization in reach edits an endpoint');

select results_eq(
  $$ select endpoint.name, address.url, endpoint.event_types::text,
            endpoint.property_id, endpoint.enabled
       from public.webhook_endpoints as endpoint
       join app.webhook_endpoint_urls('d2000000-0000-4000-8000-000000000001') as address
         on address.endpoint_id = endpoint.id
      where endpoint.id = 'd5000000-0000-4000-8000-000000000001' $$,
  $$ values ('Renamed hook'::text,
             'https://hooks.example.test/moved?token=secret-in-the-query'::text,
             '{stay.checked_in,stay.checked_out}'::text,
             'd3000000-0000-4000-8000-000000000002'::uuid, true) $$,
  'INT-DEF-01: the name, address, events, Property and switch are what was asked for');

select lives_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000001', 'Renamed hook',
       'https://hooks.example.test/moved?token=secret-in-the-query',
       array['stay.checked_in', 'stay.checked_out'], null, false) $$,
  'INT-DEF-01: a Property scope is cleared again, and the endpoint switched off');

select results_eq(
  $$ select property_id, enabled from public.webhook_endpoints
      where id = 'd5000000-0000-4000-8000-000000000001' $$,
  $$ values (null::uuid, false) $$,
  'INT-DEF-01: null Property means the whole Organization');

set local role none;

select is(
  (select count(*)::int from audit.records
    where action = 'webhook_endpoint.updated'
      and subject_id = 'd5000000-0000-4000-8000-000000000001'
      and actor_id = 'd1000000-0000-4000-8000-000000000001'),
  2,
  'INT-DEF-01: every edit writes an audit record naming who made it');

select is(
  (select context -> 'changed' from audit.records
    where action = 'webhook_endpoint.updated'
      and subject_id = 'd5000000-0000-4000-8000-000000000001'
      and context ->> 'enabled' = 'true'),
  '["name", "url", "eventTypes", "property"]'::jsonb,
  'INT-DEF-01: the record says which fields changed');

select is(
  (select context -> 'changed' from audit.records
    where action = 'webhook_endpoint.updated'
      and subject_id = 'd5000000-0000-4000-8000-000000000001'
      and context ->> 'enabled' = 'false'),
  '["property", "enabled"]'::jsonb,
  'INT-DEF-01: and a switch and a cleared Property are fields too');

select is(
  (select count(*)::int from audit.records
    where action in ('webhook_endpoint.updated', 'webhook_endpoint.secret_rotated')
      and (context::text like '%secret-in-the-query%' or context::text like '%whsec_%'
           or context::text like '%/moved%')),
  0,
  'INT-DEF-01: an audit record names the host and never a path, a query or a secret');

set local role ranza_app;

select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/moved?token=secret-in-the-query',
       array['stay.checked_in'], null, true) $$,
  '23505', null,
  'INT-DEF-01: an address another active endpoint already uses is refused');

select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['stay.checked_in'], 'd3000000-0000-4000-8000-000000000003', true) $$,
  '22023', null,
  'INT-DEF-01: another Organization''s Property is refused');

select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['staff.reach_changed'], null, true) $$,
  '23514', null,
  'INT-DEF-01: an event that cannot be subscribed to is refused');

select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'javascript:alert(1)',
       array['stay.checked_in'], null, true) $$,
  '23514', null,
  'INT-DEF-01: an address that is not https (or loopback http) is refused by the table');

select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['stay.checked_in'], null, null) $$,
  '22023', null,
  'INT-DEF-01: an endpoint is switched on or off, not left undecided');

select app.set_request_context('d1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['stay.checked_in'], null, true) $$,
  '42501', null,
  'INT-DEF-01: somebody who may only view cannot edit');

select app.set_request_context('d1000000-0000-4000-8000-000000000002');
select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['stay.checked_in'], null, true) $$,
  '42501', null,
  'INT-DEF-01: a Manager of one Property, without the whole Organization in reach, cannot edit');

select app.set_request_context('d1000000-0000-4000-8000-000000000004');
select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['stay.checked_in'], null, true) $$,
  '42501', null,
  'INT-DEF-01: a Manager of another Organization cannot edit this one''s endpoint');

select app.set_request_context('d1000000-0000-4000-8000-000000000005');
select throws_ok(
  $$ select app.rotate_webhook_endpoint_secret(
       'd5000000-0000-4000-8000-000000000001', 'whsec_new_0123456789abcdefghijklmnopqrstuvwxyz') $$,
  '42501', null,
  'INT-DEF-02: a Manager whose Organization lacks the capability cannot rotate');

select set_config('app.user_id', '', true);
select throws_ok(
  $$ select app.update_webhook_endpoint(
       'd5000000-0000-4000-8000-000000000002', 'x', 'https://hooks.example.test/first',
       array['stay.checked_in'], null, true) $$,
  '42501', null,
  'INT-DEF-01: nobody signed in cannot edit');

-- ---------------------------------------------------------------------------
-- Rotating a secret, and signing with both during the grace window (INT-DEF-02)
-- ---------------------------------------------------------------------------

select app.set_request_context('d1000000-0000-4000-8000-000000000001');

select cmp_ok(
  app.rotate_webhook_endpoint_secret(
    'd5000000-0000-4000-8000-000000000002', 'enc:v2:newnewnewnewnewn:nnnnnnnnnnnnnnnnnnnnnn:nnnnnnnnnnnnnnnn'),
  '>', now() + interval '23 hours 59 minutes',
  'INT-DEF-02: rotating returns when the old secret stops signing: twenty-four hours on');

select is(
  (select count(*)::int from app.webhook_endpoint_grace('d2000000-0000-4000-8000-000000000001')
    where endpoint_id = 'd5000000-0000-4000-8000-000000000002'),
  1,
  'INT-DEF-02: a Manager is told an endpoint''s grace window is open');

select throws_ok(
  $$ select secret from public.webhook_endpoint_secrets $$,
  '42501', null,
  'INT-DEF-02: ranza_app still cannot read a secret after a rotation');

set local role none;

select results_eq(
  $$ select secret, previous_signing_secret,
            previous_secret_expires_at > now() + interval '23 hours 59 minutes'
              and previous_secret_expires_at <= now() + interval '24 hours'
       from public.webhook_endpoint_secrets
      where endpoint_id = 'd5000000-0000-4000-8000-000000000002' $$,
  $$ values ('enc:v2:newnewnewnewnewn:nnnnnnnnnnnnnnnnnnnnnn:nnnnnnnnnnnnnnnn'::text,
             'enc:v2:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc'::text,
             true) $$,
  'INT-DEF-02: the new secret signs, the old one becomes the previous with a twenty-four hour end');

select is(
  (select context from audit.records
    where action = 'webhook_endpoint.secret_rotated'
      and subject_id = 'd5000000-0000-4000-8000-000000000002') ->> 'previousValidUntil' is not null,
  true,
  'INT-DEF-02: rotating is audited, with when the old secret ends and no secret');

set local role ranza_app;
select app.set_request_context('d1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$ select app.rotate_webhook_endpoint_secret(
       'd5000000-0000-4000-8000-000000000002', 'whsec_new_0123456789abcdefghijklmnopqrstuvwxyz') $$,
  '42501', null,
  'INT-DEF-02: somebody who may only view cannot rotate');

select is(
  (select count(*)::int from app.webhook_endpoint_grace('d2000000-0000-4000-8000-000000000001')),
  0,
  'INT-DEF-02: nor are they told when a grace window ends');

select app.set_request_context('d1000000-0000-4000-8000-000000000004');
select throws_ok(
  $$ select app.rotate_webhook_endpoint_secret(
       'd5000000-0000-4000-8000-000000000002', 'whsec_new_0123456789abcdefghijklmnopqrstuvwxyz') $$,
  '42501', null,
  'INT-DEF-02: a Manager of another Organization cannot rotate');

select app.set_request_context('d1000000-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.rotate_webhook_endpoint_secret(
       'd5000000-0000-4000-8000-000000000002', 'short') $$,
  '23514', null,
  'INT-DEF-02: a secret too short to be one is refused');

select lives_ok(
  $$ select app.rotate_webhook_endpoint_secret(
       'd5000000-0000-4000-8000-000000000002', 'whsec_second_0123456789abcdefghijklmnopqrstuv') $$,
  'INT-DEF-02: a second rotation inside the window is allowed');

set local role none;

select results_eq(
  $$ select secret, previous_signing_secret from public.webhook_endpoint_secrets
      where endpoint_id = 'd5000000-0000-4000-8000-000000000002' $$,
  $$ values ('whsec_second_0123456789abcdefghijklmnopqrstuv'::text,
             'enc:v2:newnewnewnewnewn:nnnnnnnnnnnnnnnnnnnnnn:nnnnnnnnnnnnnnnn'::text) $$,
  'INT-DEF-02: there is one previous secret: the one before the latest, not the first');

-- A delivery to the rotated endpoint, leased by the worker.
insert into public.webhook_deliveries
  (id, organization_id, endpoint_id, property_id, event_type, body, next_attempt_at) values
  ('d9000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001',
   'd5000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000001',
   'webhook.test', '{}'::jsonb, now());

create temporary table leases (label text primary key, lease uuid not null);
grant all on leases to public;
insert into leases
  select 'grace', pg_temp.worker_lease(
    'd2000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-000000000001');

set local role ranza_worker;
select set_config('app.user_id', '', true);
select set_config('app.worker_organization_id', '', true);

select throws_ok(
  $$ select app.webhook_delivery_previous_secret(
       'd9000000-0000-4000-8000-000000000001', (select lease from leases where label = 'grace')) $$,
  '42501', null,
  'INT-DEF-02: no previous secret without an Organization context');

select app.set_worker_context('d2000000-0000-4000-8000-000000000002', 'webhook-keyring.test');
select is(
  app.webhook_delivery_previous_secret(
    'd9000000-0000-4000-8000-000000000001', (select lease from leases where label = 'grace')),
  null,
  'INT-DEF-02: none for another Organization''s delivery');

select app.set_worker_context('d2000000-0000-4000-8000-000000000001', 'webhook-keyring.test');
select is(
  app.webhook_delivery_secret(
    'd9000000-0000-4000-8000-000000000001', (select lease from leases where label = 'grace')),
  'whsec_second_0123456789abcdefghijklmnopqrstuv',
  'INT-DEF-02: the delivery is signed with the new secret');

select is(
  app.webhook_delivery_previous_secret(
    'd9000000-0000-4000-8000-000000000001', (select lease from leases where label = 'grace')),
  'enc:v2:newnewnewnewnewn:nnnnnnnnnnnnnnnnnnnnnn:nnnnnnnnnnnnnnnn',
  'INT-DEF-02: and with the previous one beside it while the window is open');

select is(
  app.webhook_delivery_previous_secret(
    'd9000000-0000-4000-8000-000000000001', gen_random_uuid()),
  null,
  'INT-DEF-02: no previous secret on the strength of a lease that was not taken');

set local role none;
update public.webhook_endpoint_secrets
   set previous_secret_expires_at = now() - interval '1 second'
 where endpoint_id = 'd5000000-0000-4000-8000-000000000002';

set local role ranza_worker;
select set_config('app.user_id', '', true);
select app.set_worker_context('d2000000-0000-4000-8000-000000000001', 'webhook-keyring.test');
select is(
  app.webhook_delivery_previous_secret(
    'd9000000-0000-4000-8000-000000000001', (select lease from leases where label = 'grace')),
  null,
  'INT-DEF-02: once the window has closed only the new secret signs');

set local role ranza_app;
select app.set_request_context('d1000000-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from app.webhook_endpoint_grace('d2000000-0000-4000-8000-000000000001')),
  0,
  'INT-DEF-02: and the endpoint no longer shows a window');

select throws_ok(
  $$ select app.webhook_delivery_previous_secret(
       'd9000000-0000-4000-8000-000000000001', gen_random_uuid()) $$,
  '42501', null,
  'INT-DEF-02: ranza_app cannot ask for a previous secret');

-- ---------------------------------------------------------------------------
-- An endpoint of one Property (INT-DEF-06)
-- ---------------------------------------------------------------------------

set local role none;

-- The edit above left the whole-Organization endpoint switched off; for this
-- section it is on again, beside one scoped to the first Property and one that
-- stays off.
update public.webhook_endpoints set enabled = true
 where id = 'd5000000-0000-4000-8000-000000000001';

select is(
  pg_temp.worker_enqueue('d2000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000001'),
  '2/0',
  'INT-DEF-06: a check-in at the first Property is queued for the whole-Organization endpoint and for the one scoped to it, and not for the one switched off');

select is(
  pg_temp.worker_enqueue('d2000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000002'),
  '1/0',
  'INT-DEF-06: a check-in at the second Property reaches the whole-Organization endpoint and not the one scoped to the first');

select set_eq(
  $$ select endpoint_id from public.webhook_deliveries
      where event_id = 'd6000000-0000-4000-8000-000000000002' $$,
  $$ values ('d5000000-0000-4000-8000-000000000001'::uuid) $$,
  'INT-DEF-06: and it is the whole-Organization endpoint that holds it');

select is(
  pg_temp.worker_enqueue('d2000000-0000-4000-8000-000000000001', 'd6000000-0000-4000-8000-000000000003'),
  '0/1',
  'INT-DEF-06: a forged event, filed at the second Property, is refused for the whole-Organization endpoint and not for the one scoped to the first');

select is(
  (select endpoint_id::text || '/' || property_id::text || '/' || last_failure
     from public.webhook_deliveries
    where event_id = 'd6000000-0000-4000-8000-000000000003'),
  'd5000000-0000-4000-8000-000000000001/d3000000-0000-4000-8000-000000000002/source_mismatch',
  'INT-DEF-06: and the refusal is filed at the Property it was filed at');

-- ---------------------------------------------------------------------------
-- A switch, and a gate on sending (INT-DEF-01, INT-DEF-04)
-- ---------------------------------------------------------------------------

insert into public.webhook_deliveries
  (id, organization_id, endpoint_id, property_id, event_type, body, next_attempt_at) values
  ('d9000000-0000-4000-8000-000000000003', 'd2000000-0000-4000-8000-000000000001',
   'd5000000-0000-4000-8000-000000000003', 'd3000000-0000-4000-8000-000000000001',
   'webhook.test', '{}'::jsonb, now()),
  ('d9000000-0000-4000-8000-000000000004', 'd2000000-0000-4000-8000-000000000003',
   'd5000000-0000-4000-8000-000000000004', 'd3000000-0000-4000-8000-000000000004',
   'webhook.test', '{}'::jsonb, now()),
  ('d9000000-0000-4000-8000-000000000005', 'd2000000-0000-4000-8000-000000000004',
   'd5000000-0000-4000-8000-000000000005', 'd3000000-0000-4000-8000-000000000005',
   'webhook.test', '{}'::jsonb, now());

set local role ranza_worker;
select set_config('app.user_id', '', true);

select is(
  (select count(*)::int from app.due_webhook_deliveries(50)
    where delivery_id in ('d9000000-0000-4000-8000-000000000003',
                          'd9000000-0000-4000-8000-000000000004',
                          'd9000000-0000-4000-8000-000000000005')),
  0,
  'INT-DEF-04: nothing is due for a switched-off endpoint, a lapsed Subscription or a suspended Organization');

set local role none;

select is(pg_temp.worker_enqueue('d2000000-0000-4000-8000-000000000003', 'd6000000-0000-4000-8000-000000000004'),
  '0/0', 'INT-DEF-04: an Organization whose Subscription is suspended has nothing queued');
select is(pg_temp.worker_enqueue('d2000000-0000-4000-8000-000000000004', 'd6000000-0000-4000-8000-000000000005'),
  '0/0', 'INT-DEF-04: nor does an Organization that is suspended itself');

select is(
  (select count(*)::int from public.webhook_deliveries
    where event_id in ('d6000000-0000-4000-8000-000000000004', 'd6000000-0000-4000-8000-000000000005')),
  0,
  'INT-DEF-04: and no delivery row says otherwise');

select is(
  pg_temp.worker_lease('d2000000-0000-4000-8000-000000000003', 'd9000000-0000-4000-8000-000000000004'),
  null,
  'INT-DEF-04: a delivery queued before the lapse cannot be leased after it');

select is(
  pg_temp.worker_lease('d2000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-000000000003'),
  null,
  'INT-DEF-01: a switched-off endpoint''s delivery cannot be leased');

-- Reinstated: what was held goes out.
update public.subscriptions set status = 'past_due'
 where organization_id = 'd2000000-0000-4000-8000-000000000003';
update public.organizations set status = 'active'
 where id = 'd2000000-0000-4000-8000-000000000004';
update public.webhook_endpoints set enabled = true
 where id = 'd5000000-0000-4000-8000-000000000003';

set local role ranza_worker;
select set_config('app.user_id', '', true);
select is(
  (select count(*)::int from app.due_webhook_deliveries(50)
    where delivery_id in ('d9000000-0000-4000-8000-000000000003',
                          'd9000000-0000-4000-8000-000000000004',
                          'd9000000-0000-4000-8000-000000000005')),
  3,
  'INT-DEF-04: a past_due Subscription is a grace period, and an Organization that operates again sends what was held');

set local role none;
update public.subscriptions set status = 'cancelled'
 where organization_id = 'd2000000-0000-4000-8000-000000000003';

select is(
  (select app.webhook_dispatch_is_allowed('d2000000-0000-4000-8000-000000000003')),
  false,
  'INT-DEF-04: a cancelled Subscription does not send');

select is(
  (select app.webhook_dispatch_is_allowed('d2000000-0000-4000-8000-000000000005')
      and app.webhook_dispatch_is_allowed('d2000000-0000-4000-8000-000000000001')),
  true,
  'INT-DEF-04: an active Subscription does');

delete from public.subscriptions where organization_id = 'd2000000-0000-4000-8000-000000000002';
select is(
  (select app.webhook_dispatch_is_allowed('d2000000-0000-4000-8000-000000000002')),
  false,
  'INT-DEF-04: an Organization with no Subscription row does not');

-- ---------------------------------------------------------------------------
-- Rewriting stored secrets under the current key (LY-DEF-05)
-- ---------------------------------------------------------------------------

-- Endpoint 1: a v1 secret with a previous v1 secret still in its window.
-- Endpoint 2: a v1 secret and nothing else, so only its secret is stale.
-- Endpoint 3: stored in the clear, and a previous secret whose window has
-- closed. Endpoint 7: already current, with no previous secret. Endpoint 6:
-- another Organization's.
update public.webhook_endpoint_secrets
   set secret = 'enc:v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc',
       previous_signing_secret = null, previous_secret_expires_at = null
 where endpoint_id = 'd5000000-0000-4000-8000-000000000002';
update public.webhook_endpoint_secrets
   set previous_signing_secret = 'enc:v1:pppppppppppppppp:qqqqqqqqqqqqqqqqqqqqqq:rrrrrrrrrrrrrrrr',
       previous_secret_expires_at = now() + interval '3 hours'
 where endpoint_id = 'd5000000-0000-4000-8000-000000000001';
update public.webhook_endpoint_secrets
   set previous_signing_secret = 'enc:v2:oldoldoldoldoldo:oooooooooooooooooooooo:oooooooooooooooo',
       previous_secret_expires_at = now() - interval '1 hour'
 where endpoint_id = 'd5000000-0000-4000-8000-000000000003';

set local role ranza_worker;
select set_config('app.user_id', '', true);
select set_config('app.worker_organization_id', '', true);

select set_eq(
  $$ select organization_id from app.webhook_organizations_to_reencrypt(2)
      where organization_id::text like 'd2000000-0000-4000-8000-%' $$,
  $$ values ('d2000000-0000-4000-8000-000000000001'::uuid),
            ('d2000000-0000-4000-8000-000000000003'::uuid),
            ('d2000000-0000-4000-8000-000000000004'::uuid),
            ('d2000000-0000-4000-8000-000000000002'::uuid) $$,
  'LY-DEF-05: the worker is told which Organizations hold a secret under another key, or none');

select is(
  (select count(*)::int from app.webhook_organizations_to_reencrypt(1)
    where organization_id = 'd2000000-0000-4000-8000-000000000002'),
  0,
  'LY-DEF-05: an Organization whose secrets are all under the current key is not listed');

select throws_ok(
  $$ select * from app.webhook_secrets_to_reencrypt(2, 10) $$,
  '42501', null,
  'LY-DEF-05: secrets are listed only in an Organization''s own worker context');

select app.set_worker_context('d2000000-0000-4000-8000-000000000001', 'webhook-keyring.test');

select set_eq(
  $$ select endpoint_id from app.webhook_secrets_to_reencrypt(2, 10) $$,
  $$ values ('d5000000-0000-4000-8000-000000000001'::uuid),
            ('d5000000-0000-4000-8000-000000000002'::uuid),
            ('d5000000-0000-4000-8000-000000000003'::uuid) $$,
  'LY-DEF-05: in its context the worker is handed this Organization''s stale secrets (a stale secret alone is enough), and no other''s, and not the one already current');

select is(
  (select previous_expired from app.webhook_secrets_to_reencrypt(2, 10)
    where endpoint_id = 'd5000000-0000-4000-8000-000000000003'),
  true,
  'LY-DEF-05: a previous secret whose window has closed is flagged, to be dropped and not rewritten');

select is(
  (select count(*)::int from app.webhook_secrets_to_reencrypt(2, 1)),
  1,
  'LY-DEF-05: a batch is as large as it is asked to be');

select is(
  app.reencrypt_webhook_secrets(
    'd5000000-0000-4000-8000-000000000001',
    'enc:v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc',
    'enc:v2:rewritten1rewrit:rrrrrrrrrrrrrrrrrrrrrr:rrrrrrrrrrrrrrrr',
    'enc:v1:pppppppppppppppp:qqqqqqqqqqqqqqqqqqqqqq:rrrrrrrrrrrrrrrr',
    'enc:v2:rewrittenprevius:ssssssssssssssssssssss:ssssssssssssssss'),
  true,
  'LY-DEF-05: the worker writes a secret and its previous back under the current key');

select is(
  app.reencrypt_webhook_secrets(
    'd5000000-0000-4000-8000-000000000001',
    'enc:v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc',
    'enc:v2:overwritten0000:oooooooooooooooooooooo:oooooooooooooooo',
    'enc:v1:pppppppppppppppp:qqqqqqqqqqqqqqqqqqqqqq:rrrrrrrrrrrrrrrr',
    null),
  false,
  'LY-DEF-05: a rewrite of what was read is refused once somebody changed it since, so a rotation is not undone');

select is(
  app.reencrypt_webhook_secrets(
    'd5000000-0000-4000-8000-000000000002',
    'enc:v1:somebodyrotated0:xxxxxxxxxxxxxxxxxxxxxx:xxxxxxxxxxxxxxxx',
    'enc:v2:overwritten0000:oooooooooooooooooooooo:oooooooooooooooo',
    null, null),
  false,
  'LY-DEF-05: a rewrite is refused when the secret changed even though the previous secret is still what was read');

select is(
  app.reencrypt_webhook_secrets(
    'd5000000-0000-4000-8000-000000000002',
    'enc:v1:aaaaaaaaaaaaaaaa:bbbbbbbbbbbbbbbbbbbbbb:cccccccccccccccc',
    'enc:v2:endpointtwowrit:tttttttttttttttttttttt:tttttttttttttttt',
    null, null),
  true,
  'LY-DEF-05: and applied when both are still what was read');

select is(
  app.reencrypt_webhook_secrets(
    'd5000000-0000-4000-8000-000000000003',
    'whsec_never_encrypted_0123456789abcdefghij',
    'enc:v2:legacyrewritten0:llllllllllllllllllllll:llllllllllllllll',
    'enc:v2:oldoldoldoldoldo:oooooooooooooooooooooo:oooooooooooooooo',
    null),
  true,
  'LY-DEF-05: a secret stored in the clear is encrypted, and an expired previous secret is dropped');

select is(
  app.reencrypt_webhook_secrets(
    'd5000000-0000-4000-8000-000000000006',
    'enc:v1:dddddddddddddddd:eeeeeeeeeeeeeeeeeeeeee:ffffffffffffffff',
    'enc:v2:crossorganizati:cccccccccccccccccccccc:cccccccccccccccc',
    null, null),
  false,
  'LY-DEF-05: a worker in one Organization''s context cannot rewrite another''s secret');

set local role ranza_app;
select throws_ok(
  $$ select * from app.webhook_secrets_to_reencrypt(2, 10) $$,
  '42501', null,
  'LY-DEF-05: ranza_app cannot list secrets');
select throws_ok(
  $$ select app.reencrypt_webhook_secrets(
       'd5000000-0000-4000-8000-000000000001', 'a', 'b', null, null) $$,
  '42501', null,
  'LY-DEF-05: ranza_app cannot rewrite a secret');
select throws_ok(
  $$ select * from app.webhook_organizations_to_reencrypt(2) $$,
  '42501', null,
  'LY-DEF-05: ranza_app cannot ask which Organizations have secrets under another key');

set local role none;

select results_eq(
  $$ select secret, previous_signing_secret, previous_secret_expires_at
       from public.webhook_endpoint_secrets
      where endpoint_id in ('d5000000-0000-4000-8000-000000000001',
                            'd5000000-0000-4000-8000-000000000003')
      order by endpoint_id $$,
  $$ values ('enc:v2:rewritten1rewrit:rrrrrrrrrrrrrrrrrrrrrr:rrrrrrrrrrrrrrrr'::text,
             'enc:v2:rewrittenprevius:ssssssssssssssssssssss:ssssssssssssssss'::text,
             (select previous_secret_expires_at from public.webhook_endpoint_secrets
               where endpoint_id = 'd5000000-0000-4000-8000-000000000001')),
            ('enc:v2:legacyrewritten0:llllllllllllllllllllll:llllllllllllllll'::text,
             null::text, null::timestamptz) $$,
  'LY-DEF-05: what is stored is what was written: the window of a kept previous secret is unchanged and a dropped one has none');

select is(
  (select secret from public.webhook_endpoint_secrets
    where endpoint_id = 'd5000000-0000-4000-8000-000000000006'),
  'enc:v1:dddddddddddddddd:eeeeeeeeeeeeeeeeeeeeee:ffffffffffffffff',
  'LY-DEF-05: the other Organization''s secret was not touched');

select set_eq(
  $$ select organization_id from app.webhook_organizations_to_reencrypt(2)
      where organization_id::text like 'd2000000-0000-4000-8000-%' $$,
  $$ values ('d2000000-0000-4000-8000-000000000002'::uuid),
            ('d2000000-0000-4000-8000-000000000003'::uuid),
            ('d2000000-0000-4000-8000-000000000004'::uuid) $$,
  'LY-DEF-05: once rewritten, the Organization drops out of the list');

select * from finish();
rollback;
