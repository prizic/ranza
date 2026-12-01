-- External payment gateways, distribution and revenue management
-- (blueprint 5.9 and 5.16, ADR 0084).
--
-- Proves:
--   - the six permissions belong to Owner and Manager and to nobody else
--     shipped, and both capabilities are in the catalogue (PG-S1-*)
--   - ranza_app reads the tables and writes none; the secrets table is not
--     readable by ranza_app at all, and what it holds is ciphertext (PG-S1-*)
--   - every command refuses a caller of another Organization, a caller without
--     the permission, and a Property whose capability is off (PG-S2-*)
--   - a payment intent and a Folio line are separate things; a webhook that
--     is replayed, or sent twice under two event ids, posts exactly one Folio
--     payment; one that does not verify, does not match, or does not agree on
--     the amount posts none (PG-S3-*)
--   - the webhook log and an intent's course are history for every role,
--     including the owner (PG-S4-*)
--   - the quote: list, plan, winning rule, restrictions, in integers (PG-S5-*)
--   - the forecast: on the books, never predicted (PG-S6-*)
--   - an inbound channel booking becomes one Reservation once, or a row that
--     says why not, and leaves no Guest behind when it fails (PG-S7-*)
--
-- Every date is relative to a Property's own today, never a fixed one.

begin;
select plan(157);

-- ---------------------------------------------------------------------------
-- Fixtures, written as the table owner
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('d1000001-0000-4000-8000-000000000001', 'pd-owner-a@example.test'),
  ('d1000001-0000-4000-8000-000000000002', 'pd-owner-b@example.test'),
  ('d1000001-0000-4000-8000-000000000003', 'pd-manager-a@example.test'),
  ('d1000001-0000-4000-8000-000000000004', 'pd-frontdesk-a@example.test'),
  ('d1000001-0000-4000-8000-000000000005', 'pd-manager-assigned-a@example.test'),
  ('d1000001-0000-4000-8000-000000000006', 'pd-viewer-a@example.test');

insert into public.organizations (id, name, status, default_locale) values
  ('d1000002-0000-4000-8000-000000000001', 'PD Org A', 'active', 'en'),
  ('d1000002-0000-4000-8000-000000000002', 'PD Org B', 'active', 'tr');

insert into public.properties (id, organization_id, name, currency) values
  ('d1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'PD Property A1', 'TRY'),
  ('d1000004-0000-4000-8000-000000000002', 'd1000002-0000-4000-8000-000000000001', 'PD Property A2', 'TRY'),
  ('d1000004-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002', 'PD Property B1', 'TRY'),
  ('d1000004-0000-4000-8000-000000000004', 'd1000002-0000-4000-8000-000000000001', 'PD Property A3 (nothing switched on)', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('d1000002-0000-4000-8000-000000000001', 'active'),
  ('d1000002-0000-4000-8000-000000000002', 'active');

insert into public.entitlements (organization_id, module_key) values
  ('d1000002-0000-4000-8000-000000000001', 'payments'),
  ('d1000002-0000-4000-8000-000000000001', 'distribution'),
  ('d1000002-0000-4000-8000-000000000001', 'front_office'),
  ('d1000002-0000-4000-8000-000000000002', 'payments'),
  ('d1000002-0000-4000-8000-000000000002', 'distribution');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('d1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'payments', true),
  ('d1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'distribution', true),
  ('d1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'front_desk', true),
  ('d1000004-0000-4000-8000-000000000002', 'd1000002-0000-4000-8000-000000000001', 'payments', true),
  ('d1000004-0000-4000-8000-000000000002', 'd1000002-0000-4000-8000-000000000001', 'distribution', true),
  ('d1000004-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002', 'payments', true),
  ('d1000004-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002', 'distribution', true);

-- A role an Organization wrote: it may look and may not touch.
insert into public.staff_roles
  (scope_id, key, organization_id, name, permissions) values
  ('d1000002-0000-4000-8000-000000000001', 'pd_viewer',
   'd1000002-0000-4000-8000-000000000001', 'Payments reader',
   array['payments.view', 'distribution.view']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('d1000002-0000-4000-8000-000000000001', 'd1000001-0000-4000-8000-000000000001',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d1000002-0000-4000-8000-000000000002', 'd1000001-0000-4000-8000-000000000002',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d1000002-0000-4000-8000-000000000001', 'd1000001-0000-4000-8000-000000000003',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d1000002-0000-4000-8000-000000000001', 'd1000001-0000-4000-8000-000000000004',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d1000002-0000-4000-8000-000000000001', 'd1000001-0000-4000-8000-000000000005',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('d1000002-0000-4000-8000-000000000001', 'd1000001-0000-4000-8000-000000000006',
   'pd_viewer', 'd1000002-0000-4000-8000-000000000001', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('d1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001',
   'd1000001-0000-4000-8000-000000000005');

create temp table pd_day as
  select app.property_today('d1000004-0000-4000-8000-000000000001') as today;
grant select on pd_day to ranza_app, ranza_worker;

create temp table pd_ids (name text primary key, id uuid, note text);
grant select, insert on pd_ids to ranza_app, ranza_worker;

-- Rooms: two to sell, one out of service. Prices: a room costs 1000.00.
insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity, status) values
  ('d1000005-0000-4000-8000-000000000101', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', '101', 'room', 2, 'available'),
  ('d1000005-0000-4000-8000-000000000102', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', '102', 'room', 2, 'available'),
  ('d1000005-0000-4000-8000-000000000103', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', '103', 'room', 2, 'out_of_service'),
  ('d1000005-0000-4000-8000-000000000301', 'd1000004-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002', 'B-1', 'room', 2, 'available');

insert into public.property_rates (organization_id, property_id, unit_type, amount_minor) values
  ('d1000002-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001', 'room', 100000),
  ('d1000002-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001', 'apartment', 15),
  ('d1000002-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001', 'suite', 5);

-- Folios. 1 is open at A1; 2 is closed; 3 is open at A1 and will be closed
-- under a payment's feet; 4 belongs to the other Organization.
insert into public.stays
  (id, property_id, organization_id, accommodation_unit_id, stay_type, status, starts_on, ends_on) values
  ('d1000006-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001',
   'd1000005-0000-4000-8000-000000000101', 'guest', 'in_house', (select today from pd_day) - 1, (select today from pd_day) + 2),
  ('d1000006-0000-4000-8000-000000000002', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001',
   'd1000005-0000-4000-8000-000000000102', 'guest', 'departed', (select today from pd_day) - 9, (select today from pd_day) - 6),
  ('d1000006-0000-4000-8000-000000000003', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001',
   'd1000005-0000-4000-8000-000000000102', 'guest', 'departed', (select today from pd_day) - 5, (select today from pd_day) - 3),
  ('d1000006-0000-4000-8000-000000000004', 'd1000004-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002',
   'd1000005-0000-4000-8000-000000000301', 'guest', 'in_house', (select today from pd_day) - 1, (select today from pd_day) + 2);

insert into public.folios (id, property_id, organization_id, stay_id, currency, status) values
  ('d1000007-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'd1000006-0000-4000-8000-000000000001', 'TRY', 'open'),
  ('d1000007-0000-4000-8000-000000000003', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'd1000006-0000-4000-8000-000000000003', 'TRY', 'open'),
  ('d1000007-0000-4000-8000-000000000004', 'd1000004-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002', 'd1000006-0000-4000-8000-000000000004', 'TRY', 'open');
insert into public.folios (id, property_id, organization_id, stay_id, currency, status, closed_at) values
  ('d1000007-0000-4000-8000-000000000002', 'd1000004-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'd1000006-0000-4000-8000-000000000002', 'TRY', 'closed', now());

-- AES-256-GCM looks like this: v<key>.<iv>.<ciphertext>.<tag>, base64url.
create temp table pd_secret as
  select 'v1.AAAAAAAAAAAAAAAA.c2VjcmV0LWtleQ.AAAAAAAAAAAAAAAAAAAAAA'::text as key,
         'v1.BBBBBBBBBBBBBBBB.d2Via2V5.BBBBBBBBBBBBBBBBBBBBBB'::text as hook;
grant select on pd_secret to ranza_app, ranza_worker;

-- ---------------------------------------------------------------------------
-- 1. Permissions, catalogue and the shape of what is written (PG-S1)
-- ---------------------------------------------------------------------------

select set_eq(
  $$select key from public.staff_permissions where module_key in ('payments', 'distribution')$$,
  array['payments.view', 'payments.manage', 'payments.charge',
        'distribution.view', 'distribution.manage', 'distribution.channels'],
  'PG-S1-01: the six permissions are in the catalogue under payments and distribution');

select set_eq(
  $$select key from public.staff_roles
     where organization_id is null
       and array['payments.view', 'payments.manage', 'payments.charge',
                 'distribution.view', 'distribution.manage', 'distribution.channels'] <@ permissions$$,
  array['owner', 'manager'],
  'PG-S1-01: Owner and Manager hold all six and no other shipped role holds any');

select is_empty(
  $$select key from public.staff_roles
     where organization_id is null
       and permissions && array['payments.view', 'payments.manage', 'payments.charge',
                                'distribution.view', 'distribution.manage', 'distribution.channels']
       and key not in ('owner', 'manager')$$,
  'PG-S1-01: the front desk, housekeeping and finance hold none of them');

select set_eq(
  $$select module_key || '/' || capability_key from public.capability_catalogue
     where module_key in ('payments', 'distribution')$$,
  array['payments/payments', 'distribution/distribution'],
  'PG-S1-02: both capabilities are in the catalogue, so Configuration can switch them (WL-S2-05)');

select is_empty(
  $$select gated.module_key || '/' || gated.capability_key
      from (select distinct m[1] as module_key, m[2] as capability_key
              from pg_proc p
              join pg_namespace n on n.oid = p.pronamespace
              cross join lateral regexp_matches(
                     regexp_replace(p.prosrc, '--[^\n]*', '', 'g'),
                     'can_use_capability[a-z_]*\(\s*[a-z_.]+\s*,\s*''([a-z_]+)''\s*,\s*''([a-z_.]+)''',
                     'g') as m
             where n.nspname = 'app') as gated
     where gated.module_key in ('payments', 'distribution')
       and not exists (select 1 from public.capability_catalogue catalogue
                        where catalogue.module_key = gated.module_key
                          and catalogue.capability_key = gated.capability_key)$$,
  'PG-S1-02: every payments and distribution capability a function gates on is in the catalogue');

select is_empty(
  $$select c.relname || ' ' || a.privilege_type
      from pg_class c
      cross join lateral aclexplode(c.relacl) a
     where c.relnamespace = 'public'::regnamespace
       and c.relname in ('payment_gateway_configs', 'payment_intents', 'payment_webhook_events',
                         'rate_plans', 'rate_rules', 'rate_restrictions', 'channel_connections',
                         'channel_sync_logs', 'channel_booking_imports')
       and (a.grantee in ('ranza_app'::regrole, 'ranza_worker'::regrole, 'ranza_auth'::regrole)
            or a.grantee = 0)
       and a.privilege_type <> 'SELECT'$$,
  'PG-S1-03: ranza_app holds SELECT on the nine tables and nothing that writes; nor do the worker, the credential role and PUBLIC');

select is_empty(
  $$select c.relname || ' ' || a.privilege_type || ' ' || a.grantee::regrole::text
      from pg_class c
      cross join lateral aclexplode(c.relacl) a
     where c.relnamespace = 'public'::regnamespace
       and c.relname = 'payment_gateway_secrets'
       and (a.grantee in ('ranza_app'::regrole, 'ranza_worker'::regrole, 'ranza_auth'::regrole)
            or a.grantee = 0)$$,
  'PG-S1-04: the secrets table is granted to nobody but its owner: not ranza_app, not the worker, not PUBLIC');

select is_empty(
  $$select c.relname::text from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relname in ('payment_gateway_configs', 'payment_gateway_secrets', 'payment_intents',
                         'payment_webhook_events', 'rate_plans', 'rate_rules', 'rate_restrictions',
                         'channel_connections', 'channel_sync_logs', 'channel_booking_imports')
       and not (c.relrowsecurity and c.relforcerowsecurity)$$,
  'PG-S1-05: every one of the ten tables has row level security enabled and forced');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace = 'app'::regnamespace
       and p.proname in ('configure_payment_gateway', 'payment_gateway_credentials',
                         'create_payment_intent', 'record_payment_intent_checkout',
                         'fail_payment_intent', 'cancel_payment_intent',
                         'payment_webhook_organization', 'payment_gateway_webhook_material',
                         'reconcile_payment_webhook', 'save_rate_plan', 'save_rate_rule',
                         'save_rate_restriction', 'remove_rate_restriction',
                         'save_channel_connection', 'record_channel_sync', 'import_channel_booking')
       and not (p.prosecdef and p.proconfig @> array['search_path=""'])$$,
  'PG-S1-06: the sixteen commands are definers with an empty search_path');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace = 'app'::regnamespace
       and p.proname in ('payment_webhook_organization', 'payment_gateway_webhook_material',
                         'reconcile_payment_webhook')
       and (has_function_privilege('ranza_app', p.oid, 'execute')
            or has_function_privilege('ranza_auth', p.oid, 'execute')
            or has_function_privilege('public', p.oid, 'execute')
            or not has_function_privilege('ranza_worker', p.oid, 'execute'))$$,
  'PG-S1-07: the three functions a provider''s delivery reaches are executable by the worker role and by nobody else');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace = 'app'::regnamespace
       and p.proname in ('payments_record', 'distribution_record')
       and (has_function_privilege('ranza_app', p.oid, 'execute')
            or has_function_privilege('ranza_worker', p.oid, 'execute')
            or has_function_privilege('public', p.oid, 'execute'))$$,
  'PG-S1-08: the two audit helpers are executable by nobody but their owner');

-- ---------------------------------------------------------------------------
-- 2. A gateway is set up, and its secrets are never read back (PG-S2)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.configure_payment_gateway(
      'd1000004-0000-4000-8000-000000000001', 'stripe', 'sandbox', 'Stripe',
      'pk_test_x', null, 'sk_test_plaintext', 'whsec_plaintext', 1, true)$$,
  'RZP01',
  null,
  'PG-S2-01: a plaintext key is refused: only ciphertext of the right shape is stored');

select throws_ok(
  $$select app.configure_payment_gateway(
      'd1000004-0000-4000-8000-000000000001', 'iyzico', 'sandbox', 'iyzico',
      null, 'merchant-1', null, null, null, true)$$,
  'RZP01',
  null,
  'PG-S2-02: a gateway with no secrets cannot be switched on');

select throws_ok(
  format($$select app.configure_payment_gateway(
      'd1000004-0000-4000-8000-000000000001', 'stripe', 'sandbox', 'Stripe',
      'pk_test_x', null, %L, null, 1, false)$$, (select key from pd_secret)),
  'RZP01',
  null,
  'PG-S2-03: the secret key and the webhook secret are set together');

insert into pd_ids
  select 'stripe',
         app.configure_payment_gateway(
           'd1000004-0000-4000-8000-000000000001', 'stripe', 'sandbox', 'Stripe sandbox',
           'pk_test_x', null, (select key from pd_secret), (select hook from pd_secret), 1, true),
         null;

insert into pd_ids
  select 'iyzico',
         app.configure_payment_gateway(
           'd1000004-0000-4000-8000-000000000001', 'iyzico', 'sandbox', 'iyzico sandbox',
           null, 'merchant-1', null, null, null, false),
         null;

select is(
  (select count(*)::int from public.payment_gateway_configs),
  2,
  'PG-S2-04: the owner sets two gateways up at the Property and reads both');

select throws_ok(
  $$select count(*) from public.payment_gateway_secrets$$,
  '42501',
  null,
  'PG-S2-05: the application role cannot read the secrets table at all, not even as an owner of the Organization');

select is(
  (select out_secret_key_encrypted from app.payment_gateway_credentials((select id from pd_ids where name = 'stripe'))),
  (select key from pd_secret),
  'PG-S2-06: the only way a secret reaches the application is as the same ciphertext, for somebody who may collect a payment');

select throws_ok(
  format($$select * from app.payment_gateway_credentials(%L)$$, (select id from pd_ids where name = 'iyzico')),
  'RZP02',
  null,
  'PG-S2-07: a gateway that is not switched on gives up no credentials');

select is(
  (select (context ->> 'secretsChanged')::boolean from audit.records
    where organization_id = 'd1000002-0000-4000-8000-000000000001' and action = 'payments.gateway_configured'
      and subject_id = (select id from pd_ids where name = 'stripe')),
  true,
  'PG-S2-08: configuring a gateway is audited, and says only that the secrets changed');

select is_empty(
  $$select id from audit.records
     where organization_id = 'd1000002-0000-4000-8000-000000000001' and action like 'payments.%'
       and context::text ~* '(sk_test|whsec|plaintext|secret_key|c2VjcmV0|d2Via2V5)'$$,
  'PG-S2-08: no audit record of payments carries a key, a secret or ciphertext');

-- Who may not.
select app.set_request_context('d1000001-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from public.payment_gateway_configs),
  0,
  'PG-S2-09: another Organization''s owner reads none of them');
select throws_ok(
  $$select app.configure_payment_gateway(
      'd1000004-0000-4000-8000-000000000001', 'stripe', 'sandbox', 'Mine now',
      null, null, null, null, null, false)$$,
  '42501', null,
  'PG-S2-09: and cannot configure a gateway at a Property of another Organization');

select app.set_request_context('d1000001-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.payment_gateway_configs),
  0,
  'PG-S2-10: the front desk, which holds no payments permission, reads no gateway');
select throws_ok(
  $$select * from app.payment_gateway_credentials((select id from pd_ids where name = 'stripe'))$$,
  '42501', null,
  'PG-S2-10: and gets no credentials');

select app.set_request_context('d1000001-0000-4000-8000-000000000006');
select is(
  (select count(*)::int from public.payment_gateway_configs),
  2,
  'PG-S2-11: a reader sees the gateways');
select throws_ok(
  $$select app.configure_payment_gateway(
      'd1000004-0000-4000-8000-000000000001', 'stripe', 'sandbox', 'Edited',
      null, null, null, null, null, true)$$,
  '42501', null,
  'PG-S2-11: and may not change one');

select app.set_request_context('d1000001-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.configure_payment_gateway(
      'd1000004-0000-4000-8000-000000000004', 'stripe', 'sandbox', 'Nowhere',
      null, null, null, null, null, false)$$,
  '42501', null,
  'PG-S2-12: a Property where payments is not switched on takes no gateway, whoever asks');

select app.set_request_context('d1000001-0000-4000-8000-000000000005');
select is(
  (select count(*)::int from public.payment_gateway_configs),
  2,
  'PG-S2-13: a manager assigned to the Property reads its gateways');
select app.set_request_context('d1000001-0000-4000-8000-000000000003');
select is(
  (select count(*)::int from public.payment_gateway_configs),
  2,
  'PG-S2-13: and the Organization-wide manager reads them as well');

-- ---------------------------------------------------------------------------
-- 3. A payment intent is not a Folio line (PG-S3)
-- ---------------------------------------------------------------------------

select app.set_request_context('d1000001-0000-4000-8000-000000000001');

insert into pd_ids
  select 'intent1', out_intent_id, out_status
    from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      50000, 'intent-key-0001');

select is(
  (select note from pd_ids where name = 'intent1'),
  'created',
  'PG-S3-01: collecting online starts an intent in the created state');

select is(
  (select count(*)::int from public.folio_lines
    where folio_id = 'd1000007-0000-4000-8000-000000000001'),
  0,
  'PG-S3-01: and records nothing on the Folio: moving money is not recording it');

select is(
  (select out_created from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      50000, 'intent-key-0001')),
  false,
  'PG-S3-02: a retried request is the intent it already made');

select is(
  (select count(*)::int from public.payment_intents),
  1,
  'PG-S3-02: and there is still one');

select throws_ok(
  $$select * from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      60000, 'intent-key-0001')$$,
  'RZP01', null,
  'PG-S3-03: a key reused for a different amount is refused, not answered with the old intent');

select throws_ok(
  $$select * from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000002', (select id from pd_ids where name = 'stripe'),
      50000, 'intent-key-closed')$$,
  'RZP04', null,
  'PG-S3-04: a closed Folio takes no online payment');

select throws_ok(
  $$select * from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'iyzico'),
      50000, 'intent-key-off')$$,
  'RZP02', null,
  'PG-S3-05: a gateway that is not switched on takes none either');

select throws_ok(
  $$select * from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      0, 'intent-key-zero')$$,
  'RZP01', null,
  'PG-S3-06: an amount is positive');

select throws_ok(
  $$select * from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000004', (select id from pd_ids where name = 'stripe'),
      50000, 'intent-key-cross')$$,
  '42501', null,
  'PG-S3-07: another Organization''s Folio is not found, which is also what refusal looks like');

select app.set_request_context('d1000001-0000-4000-8000-000000000006');
select throws_ok(
  $$select * from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      50000, 'intent-key-viewer')$$,
  '42501', null,
  'PG-S3-07: and a reader may not collect a payment');

select app.set_request_context('d1000001-0000-4000-8000-000000000001');
select lives_ok(
  $$select app.record_payment_intent_checkout(
      (select id from pd_ids where name = 'intent1'), 'pi_test_0001', 'https://pay.example.test/c/1')$$,
  'PG-S3-08: the provider''s answer is recorded');
select is(
  (select status from public.payment_intents where id = (select id from pd_ids where name = 'intent1')),
  'pending_capture',
  'PG-S3-08: and the intent waits for the Guest');

insert into pd_ids
  select 'intent_spare', out_intent_id, out_status
    from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      10000, 'intent-key-0002');
select lives_ok(
  $$select app.cancel_payment_intent((select id from pd_ids where name = 'intent_spare'))$$,
  'PG-S3-09: a payment still waiting can be withdrawn');
select throws_ok(
  $$select app.cancel_payment_intent((select id from pd_ids where name = 'intent_spare'))$$,
  'RZP03', null,
  'PG-S3-09: and only once');

-- Three more intents for the webhook, made as the Staff Member would.
insert into pd_ids
  select 'intent2', out_intent_id, out_status
    from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000001', (select id from pd_ids where name = 'stripe'),
      70000, 'intent-key-0003');
insert into pd_ids
  select 'intent3', out_intent_id, out_status
    from app.create_payment_intent(
      'd1000007-0000-4000-8000-000000000003', (select id from pd_ids where name = 'stripe'),
      30000, 'intent-key-0004');

reset role;

-- The Folio closes under a payment that is still on its way.
update public.folios set status = 'closed', closed_at = now()
 where id = 'd1000007-0000-4000-8000-000000000003';

-- ---------------------------------------------------------------------------
-- 4. A provider's delivery: exactly one Folio payment (PG-S4)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select throws_ok(
  $$select * from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_app', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent1'), null, 'succeeded', 50000, 'TRY',
      repeat('a', 64), true)$$,
  '42501', null,
  'PG-S4-01: a Staff session cannot call the reconciler: it cannot mint a Folio payment');
reset role;

set local role ranza_worker;
select app.set_worker_context('d1000002-0000-4000-8000-000000000002', 'pgtap');
select throws_ok(
  $$select * from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_cross', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent1'), null, 'succeeded', 50000, 'TRY',
      repeat('a', 64), true)$$,
  '42501', null,
  'PG-S4-02: a worker scoped to another Organization cannot reconcile this gateway''s delivery');
select throws_ok(
  $$select * from app.payment_gateway_webhook_material((select id from pd_ids where name = 'stripe'))$$,
  '42501', null,
  'PG-S4-02: nor read its webhook secret');

select app.set_worker_context('d1000002-0000-4000-8000-000000000001', 'pgtap');
select is(
  app.payment_webhook_organization((select id from pd_ids where name = 'stripe')),
  'd1000002-0000-4000-8000-000000000001'::uuid,
  'PG-S4-03: the worker learns which Organization a gateway belongs to, to scope the delivery by');
select is(
  (select out_webhook_secret_encrypted from app.payment_gateway_webhook_material((select id from pd_ids where name = 'stripe'))),
  (select hook from pd_secret),
  'PG-S4-03: and reads the webhook secret as ciphertext');

-- Not genuine.
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_forged', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent1'), null, 'succeeded', 50000, 'TRY',
      repeat('b', 64), false)),
  'failed',
  'PG-S4-04: a delivery whose signature did not verify does nothing');
reset role;
select is(
  (select count(*)::int from public.folio_lines where folio_id = 'd1000007-0000-4000-8000-000000000001'),
  0,
  'PG-S4-04: and posts nothing to the Folio');
select is(
  (select error_message from public.payment_webhook_events where external_event_id = 'evt_forged'),
  'signature_invalid',
  'PG-S4-04: but is logged, so somebody can see it was tried');

-- Genuine.
set local role ranza_worker;
select app.set_worker_context('d1000002-0000-4000-8000-000000000001', 'pgtap');

insert into pd_ids
  select 'reconciled', out_folio_line_id, out_status
    from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_1', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent1'), null, 'succeeded', 50000, 'try',
      repeat('c', 64), true);
reset role;

select is(
  (select note from pd_ids where name = 'reconciled'),
  'reconciled',
  'PG-S4-05: the provider says the money arrived and the delivery is reconciled');
select is(
  (select amount_minor from public.folio_lines where id = (select id from pd_ids where name = 'reconciled')),
  -50000::bigint,
  'PG-S4-05: and the Folio holds one payment, signed negative like every payment');
select is(
  (select payment_method || '/' || line_type || '/' || idempotency_key
     from public.folio_lines where id = (select id from pd_ids where name = 'reconciled')),
  'card/payment/pi:' || (select id from pd_ids where name = 'intent1'),
  'PG-S4-05: by card, keyed on the intent, so no second route can post it again');
select is(
  (select status || '/' || (reconciled_folio_line_id = (select id from pd_ids where name = 'reconciled'))::text
     from public.payment_intents where id = (select id from pd_ids where name = 'intent1')),
  'succeeded/true',
  'PG-S4-05: the intent is succeeded and linked to that line, the only place the two meet');

set local role ranza_worker;
select app.set_worker_context('d1000002-0000-4000-8000-000000000001', 'pgtap');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_1', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent1'), null, 'succeeded', 50000, 'TRY',
      repeat('c', 64), true)),
  'duplicate_ignored',
  'PG-S4-06: the same event sent again is recognised');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_2', 'charge.succeeded',
      null, 'pi_test_0001', 'succeeded', 50000, 'TRY',
      repeat('d', 64), true)),
  'duplicate_ignored',
  'PG-S4-07: a different event for the same intent, found by the provider''s id, is recognised too');
reset role;

select is(
  (select count(*)::int from public.folio_lines
    where folio_id = 'd1000007-0000-4000-8000-000000000001' and line_type = 'payment'),
  1,
  'PG-S4-06: and after the replay and the second event there is still exactly one Folio payment');
select is(
  (select duplicate_count from public.payment_webhook_events where external_event_id = 'evt_1'),
  1,
  'PG-S4-06: the replay was counted on the event it repeated');
select is(
  (select reconciliation_status from public.payment_webhook_events where external_event_id = 'evt_2'),
  'duplicate_ignored',
  'PG-S4-07: the second event is logged as ignored, with the line it found');

-- The amount is what was asked for.
set local role ranza_worker;
select app.set_worker_context('d1000002-0000-4000-8000-000000000001', 'pgtap');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_3', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent2'), null, 'succeeded', 60000, 'TRY',
      repeat('e', 64), true)),
  'failed',
  'PG-S4-08: a provider that says a different amount arrived posts nothing');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_3b', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent2'), null, 'succeeded', 70000, 'USD',
      repeat('e', 64), true)),
  'failed',
  'PG-S4-08: nor does a different currency');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_4', 'payment_intent.succeeded',
      gen_random_uuid(), 'pi_nobody', 'succeeded', 70000, 'TRY',
      repeat('f', 64), true)),
  'unmatched',
  'PG-S4-09: a delivery about no intent of ours is logged as unmatched');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_5', 'payment_intent.payment_failed',
      (select id from pd_ids where name = 'intent2'), null, 'failed', null, null,
      repeat('1', 64), true)),
  'reconciled',
  'PG-S4-10: a failed payment moves the intent and nothing else');
reset role;

select is(
  (select status from public.payment_intents where id = (select id from pd_ids where name = 'intent2')),
  'failed',
  'PG-S4-10: the intent is failed');
select is(
  (select count(*)::int from public.folio_lines where folio_id = 'd1000007-0000-4000-8000-000000000001'),
  1,
  'PG-S4-10: and no mismatched, unmatched or failed delivery touched the Folio');

-- A Folio that closed while the Guest was paying.
set local role ranza_worker;
select app.set_worker_context('d1000002-0000-4000-8000-000000000001', 'pgtap');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_6', 'payment_intent.succeeded',
      (select id from pd_ids where name = 'intent3'), null, 'succeeded', 30000, 'TRY',
      repeat('2', 64), true)),
  'failed',
  'PG-S4-11: money that arrives for a closed Folio is a failed delivery, not a lost one');
reset role;
select is(
  (select status || '/' || coalesce(reconciled_folio_line_id::text, 'unposted')
     from public.payment_intents where id = (select id from pd_ids where name = 'intent3')),
  'succeeded/unposted',
  'PG-S4-11: the intent says the money was taken and that no Folio line holds it yet');
select isnt(
  (select error_message from public.payment_webhook_events where external_event_id = 'evt_6'),
  null,
  'PG-S4-11: and the delivery says why, for a person to settle');

-- A refund.
set local role ranza_worker;
select app.set_worker_context('d1000002-0000-4000-8000-000000000001', 'pgtap');
select is(
  (select out_status from app.reconcile_payment_webhook(
      (select id from pd_ids where name = 'stripe'), 'evt_7', 'charge.refunded',
      (select id from pd_ids where name = 'intent1'), null, 'refunded', 20000, 'TRY',
      repeat('3', 64), true)),
  'reconciled',
  'PG-S4-12: a refund is posted as a refund');
reset role;
select is(
  (select line_type || '/' || amount_minor::text from public.folio_lines
    where folio_id = 'd1000007-0000-4000-8000-000000000001' and line_type = 'refund'),
  'refund/20000',
  'PG-S4-12: positive, by card, for what the provider refunded');
select is(
  (select status from public.payment_intents where id = (select id from pd_ids where name = 'intent1')),
  'refunded',
  'PG-S4-12: and the intent is refunded');

select is(
  (select count(*)::int from audit.records
    where organization_id = 'd1000002-0000-4000-8000-000000000001' and action in ('payments.intent_reconciled', 'payments.intent_refunded', 'payments.webhook_rejected',
                     'payments.webhook_failed', 'payments.webhook_unmatched', 'payments.intent_unposted')),
  7,
  'PG-S4-13: every delivery that did something, or failed to, is in the audit log');
select is(
  (select count(*)::int from outbox.events
    where organization_id = 'd1000002-0000-4000-8000-000000000001' and event_type = 'payments.intent_succeeded'),
  1,
  'PG-S4-13: and the one that posted money published it');
select is_empty(
  $$select id from audit.records
     where organization_id = 'd1000002-0000-4000-8000-000000000001' and action like 'payments.%'
       and context::text ~* '(sk_test|whsec|c2VjcmV0|d2Via2V5|payer|email)'$$,
  'PG-S4-13: none of them carries a secret or anything about the payer');

-- ---------------------------------------------------------------------------
-- 5. What is history stays history, for every role (PG-S5)
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.payment_webhook_events set event_type = 'changed' where external_event_id = 'evt_1'$$,
  'RZP08', null,
  'PG-S5-01: what a delivery said is never changed, even by the owner');
select throws_ok(
  $$update public.payment_webhook_events set reconciliation_status = 'failed' where external_event_id = 'evt_1'$$,
  'RZP08', null,
  'PG-S5-01: and its one outcome is never changed');
select throws_ok(
  $$delete from public.payment_webhook_events where external_event_id = 'evt_1'$$,
  'RZP08', null,
  'PG-S5-01: nor removed');
select throws_ok(
  $$update public.payment_intents set amount_minor = 1 where id = (select id from pd_ids where name = 'intent1')$$,
  'RZP08', null,
  'PG-S5-02: what an intent was asked to move is never changed');
select throws_ok(
  $$update public.payment_intents set status = 'created' where id = (select id from pd_ids where name = 'intent1')$$,
  'RZP03', null,
  'PG-S5-02: and it never goes back');
select throws_ok(
  $$delete from public.payment_intents where id = (select id from pd_ids where name = 'intent1')$$,
  'RZP08', null,
  'PG-S5-02: nor is removed');
select throws_ok(
  $$delete from public.payment_gateway_configs$$,
  'RZP08', null,
  'PG-S5-03: a gateway is switched off and never removed');

-- ---------------------------------------------------------------------------
-- 6. Rate plans and the quote (PG-S6)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

insert into pd_ids
  select 'plan_bb', app.save_rate_plan(
    'd1000004-0000-4000-8000-000000000001', null, 'BB', 'Bed and breakfast',
    'bed_and_breakfast', 'flexible', 1500, true), null;
insert into pd_ids
  select 'plan_nr', app.save_rate_plan(
    'd1000004-0000-4000-8000-000000000001', null, 'NR', 'Non-refundable',
    'room_only', 'non_refundable', -1000, true), null;

select throws_ok(
  $$select app.save_rate_plan('d1000004-0000-4000-8000-000000000001', null, 'BB', 'Again',
                              'room_only', 'flexible', 0, true)$$,
  'RZD01', null,
  'PG-S6-01: a plan code is used once at a Property');
select throws_ok(
  $$select app.save_rate_plan('d1000004-0000-4000-8000-000000000001', null, 'WAY', 'Too much',
                              'room_only', 'flexible', 100001, true)$$,
  'RZD01', null,
  'PG-S6-01: an adjustment beyond a thousand per cent is refused');
select is(
  (select currency::text from public.rate_plans where id = (select id from pd_ids where name = 'plan_bb')),
  'TRY',
  'PG-S6-02: a plan takes the Property''s currency; the caller cannot name one');

select app.set_request_context('d1000001-0000-4000-8000-000000000004');
select throws_ok(
  $$select app.save_rate_plan('d1000004-0000-4000-8000-000000000001', null, 'FD', 'Front desk',
                              'room_only', 'flexible', 0, true)$$,
  '42501', null,
  'PG-S6-03: the front desk may not write a plan');
select app.set_request_context('d1000001-0000-4000-8000-000000000006');
select throws_ok(
  $$select app.save_rate_plan('d1000004-0000-4000-8000-000000000001', null, 'RO', 'Reader',
                              'room_only', 'flexible', 0, true)$$,
  '42501', null,
  'PG-S6-03: nor a reader');
select is(
  (select count(*)::int from public.rate_plans),
  2,
  'PG-S6-03: but a reader sees the plans');
select app.set_request_context('d1000001-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.save_rate_plan('d1000004-0000-4000-8000-000000000004', null, 'NO', 'Nowhere',
                              'room_only', 'flexible', 0, true)$$,
  '42501', null,
  'PG-S6-03: nor at a Property where distribution is not switched on');

-- The week the quotes are about: arrive on a Friday ten or more days out.
reset role;
create temp table pd_week as
  select d as friday
    from (select (select today from pd_day) + 10
                 + ((5 - extract(isodow from (select today from pd_day) + 10)::int + 7) % 7) as d) as w;
grant select on pd_week to ranza_app;
set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

create function pg_temp.night(quote jsonb, which integer) returns bigint
language sql immutable as $$ select (quote -> 'nights' -> which ->> 'amountMinor')::bigint $$;
grant execute on function pg_temp.night(jsonb, integer) to ranza_app;

select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
      'room', (select friday from pd_week), (select friday from pd_week) + 1), 0),
  100000::bigint,
  'PG-S6-04: with no plan a night is the price list');
select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_bb'),
      'room', (select friday from pd_week), (select friday from pd_week) + 1), 0),
  115000::bigint,
  'PG-S6-04: bed and breakfast is fifteen per cent more, exactly');
select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_nr'),
      'room', (select friday from pd_week), (select friday from pd_week) + 1), 0),
  90000::bigint,
  'PG-S6-04: non-refundable is ten per cent less');
select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_nr'),
      'apartment', (select friday from pd_week), (select friday from pd_week) + 1), 0),
  14::bigint,
  'PG-S6-05: a half rounds up: ten per cent off fifteen minor units is fourteen, not thirteen');
select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_nr'),
      'suite', (select friday from pd_week), (select friday from pd_week) + 1), 0),
  5::bigint,
  'PG-S6-05: and ten per cent off five is five, not four');
select is(
  (app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
      'bed', (select friday from pd_week), (select friday from pd_week) + 2)
   -> 'violations' -> 0 ->> 'code') || '/' ||
  coalesce(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
      'bed', (select friday from pd_week), (select friday from pd_week) + 2) ->> 'totalMinor', 'none'),
  'no_base_rate/none',
  'PG-S6-06: a kind of Unit with no price is no price, never zero');

-- A weekend rule, a season on one night, and the tie between two.
insert into pd_ids
  select 'rule_weekend', app.save_rate_rule(
    (select id from pd_ids where name = 'plan_bb'), null, null, 'Weekend',
    (select friday from pd_week), (select friday from pd_week) + 60, array[5, 6]::smallint[],
    'delta_minor', 20000, 100, true), null;
select is(
  (select array_agg(pg_temp.night(q, i) order by i)
     from (select app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
             (select id from pd_ids where name = 'plan_bb'),
             'room', (select friday from pd_week), (select friday from pd_week) + 3) as q) x,
          generate_series(0, 2) as i),
  array[135000, 135000, 115000]::bigint[],
  'PG-S6-07: a weekend rule adds to Friday and Saturday and leaves Sunday');

insert into pd_ids
  select 'rule_event', app.save_rate_rule(
    (select id from pd_ids where name = 'plan_bb'), null, null, 'Saturday event',
    (select friday from pd_week) + 1, (select friday from pd_week) + 1, null,
    'override_minor', 99900, 200, true), null;
select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_bb'),
      'room', (select friday from pd_week), (select friday from pd_week) + 3), 1),
  99900::bigint,
  'PG-S6-08: the higher priority wins the night, and an override replaces the figure');

insert into pd_ids
  select 'rule_sun_any', app.save_rate_rule(
    (select id from pd_ids where name = 'plan_bb'), null, null, 'Sunday any kind',
    (select friday from pd_week) + 2, (select friday from pd_week) + 2, null,
    'delta_minor', -1000, 300, true), null;
insert into pd_ids
  select 'rule_sun_room', app.save_rate_rule(
    (select id from pd_ids where name = 'plan_bb'), null, 'room', 'Sunday rooms',
    (select friday from pd_week) + 2, (select friday from pd_week) + 2, null,
    'delta_minor', -5000, 300, true), null;
select is(
  pg_temp.night(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_bb'),
      'room', (select friday from pd_week), (select friday from pd_week) + 3), 2),
  110000::bigint,
  'PG-S6-09: at one priority the rule that names the kind of Unit beats the one that names none');

insert into pd_ids
  select 'rule_mon', app.save_rate_rule(
    (select id from pd_ids where name = 'plan_bb'), null, null, 'Monday half',
    (select friday from pd_week) + 3, (select friday from pd_week) + 3, null,
    'percent_bps', -5000, 100, true), null;
select is(
  (app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_bb'),
      'room', (select friday from pd_week), (select friday from pd_week) + 4) ->> 'totalMinor')::bigint,
  (135000 + 99900 + 110000 + 57500)::bigint,
  'PG-S6-10: a percentage rule is basis points on the plan''s figure, and the stay is the sum of its nights');

insert into pd_ids
  select 'rule_neg', app.save_rate_rule(
    (select id from pd_ids where name = 'plan_nr'), null, null, 'Too generous',
    (select friday from pd_week) + 20, (select friday from pd_week) + 20, null,
    'delta_minor', -999999, 100, true), null;
select is(
  app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_nr'),
      'room', (select friday from pd_week) + 20, (select friday from pd_week) + 21)
    -> 'violations' -> 0 ->> 'code',
  'negative_rate',
  'PG-S6-11: a rule that takes a night below nothing is reported');

select throws_ok(
  $$select app.save_rate_rule((select id from pd_ids where name = 'plan_bb'), null, null, 'Backwards',
      (select friday from pd_week) + 5, (select friday from pd_week), null, 'delta_minor', 1, 100, true)$$,
  'RZD01', null,
  'PG-S6-12: a rule that ends before it starts is refused');
select throws_ok(
  $$select app.save_rate_rule((select id from pd_ids where name = 'plan_bb'), null, null, 'Eighth day',
      (select friday from pd_week), (select friday from pd_week) + 5, array[8]::smallint[], 'delta_minor', 1, 100, true)$$,
  'RZD01', null,
  'PG-S6-12: nor one for a day that is not in the week');

-- Restrictions.
insert into pd_ids
  select 'stop', app.save_rate_restriction(
    'd1000004-0000-4000-8000-000000000001', null, null, 'room',
    (select friday from pd_week) + 40, (select friday from pd_week) + 40,
    true, null, null, false, false), null;
select is(
  (select v ->> 'code' || '@' || (v ->> 'date') = 'stop_sell@' || ((select friday from pd_week) + 40)::text
     from jsonb_array_elements(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
            'room', (select friday from pd_week) + 39, (select friday from pd_week) + 42) -> 'violations') v),
  true,
  'PG-S6-13: a stop-sell on a night inside the stay is reported with the night');
select is(
  (app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
     'room', (select friday from pd_week) + 41, (select friday from pd_week) + 43) ->> 'bookable')::boolean,
  true,
  'PG-S6-13: and a stay beside it is still bookable');

insert into pd_ids
  select 'minmax', app.save_rate_restriction(
    'd1000004-0000-4000-8000-000000000001', null, null, null,
    (select friday from pd_week) + 50, (select friday from pd_week) + 55,
    false, 3, 5, true, false), null;
select is(
  (select array_agg(v ->> 'code' order by v ->> 'code')
     from jsonb_array_elements(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
            'room', (select friday from pd_week) + 50, (select friday from pd_week) + 52) -> 'violations') v),
  array['closed_to_arrival', 'min_stay'],
  'PG-S6-14: two nights is under the minimum of three, and arrival is closed that day');
select is(
  (select v ->> 'code' from jsonb_array_elements(
      app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
        'room', (select friday from pd_week) + 51, (select friday from pd_week) + 57) -> 'violations') v
    order by v ->> 'code' limit 1),
  'closed_to_arrival',
  'PG-S6-14: arriving inside the window is closed too');
select is(
  (select array_agg(v ->> 'code' order by v ->> 'code')
     from jsonb_array_elements(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
            'room', (select friday from pd_week) + 56, (select friday from pd_week) + 63) -> 'violations') v),
  null::text[],
  'PG-S6-14: arriving the day after the window is judged by none of it, however long the stay');

insert into pd_ids
  select 'maxstay', app.save_rate_restriction(
    'd1000004-0000-4000-8000-000000000001', null, null, 'room',
    (select friday from pd_week) + 70, (select friday from pd_week) + 73,
    false, null, 2, false, true), null;
select is(
  (select array_agg(v ->> 'code' order by v ->> 'code')
     from jsonb_array_elements(app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null,
            'room', (select friday from pd_week) + 70, (select friday from pd_week) + 73) -> 'violations') v),
  array['closed_to_departure', 'max_stay'],
  'PG-S6-15: three nights is over the maximum of two, and departure on the 73rd day is closed');

insert into pd_ids
  select 'planonly', app.save_rate_restriction(
    'd1000004-0000-4000-8000-000000000001', null, (select id from pd_ids where name = 'plan_nr'), null,
    (select friday from pd_week) + 80, (select friday from pd_week) + 81,
    true, null, null, false, false), null;
select is(
  (select (app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_bb'), 'room',
      (select friday from pd_week) + 80, (select friday from pd_week) + 81) ->> 'bookable')::boolean),
  true,
  'PG-S6-16: a restriction on one plan leaves another plan''s stay alone');
select is(
  (select (app.quote_stay_rate('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'plan_nr'), 'room',
      (select friday from pd_week) + 80, (select friday from pd_week) + 81) ->> 'bookable')::boolean),
  false,
  'PG-S6-16: and stops the plan it names');

select throws_ok(
  $$select app.save_rate_restriction('d1000004-0000-4000-8000-000000000001', null, null, null,
      (select friday from pd_week), (select friday from pd_week) + 1, false, null, null, false, false)$$,
  'RZD01', null,
  'PG-S6-17: a restriction that restricts nothing is refused');
select throws_ok(
  $$select app.save_rate_restriction('d1000004-0000-4000-8000-000000000001', null, null, null,
      (select friday from pd_week), (select friday from pd_week) + 1, false, 5, 2, false, false)$$,
  'RZD01', null,
  'PG-S6-17: and so is a minimum above the maximum');

select lives_ok(
  $$select app.remove_rate_restriction((select id from pd_ids where name = 'planonly'))$$,
  'PG-S6-18: a restriction window is closed by a definer');
select is(
  (select count(*)::int from audit.records
    where organization_id = 'd1000002-0000-4000-8000-000000000001' and action = 'distribution.restriction_removed' and subject_id = (select id from pd_ids where name = 'planonly')),
  1,
  'PG-S6-18: and the audit log remembers it');

select app.set_request_context('d1000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', null, 'room',
      (select friday from pd_week), (select friday from pd_week) + 1)$$,
  '42501', null,
  'PG-S6-19: another Organization''s owner cannot quote a Property that is not theirs');
select is(
  (select count(*)::int from public.rate_plans) + (select count(*)::int from public.rate_rules)
    + (select count(*)::int from public.rate_restrictions),
  0,
  'PG-S6-19: nor read its plans, rules or restrictions');

-- ---------------------------------------------------------------------------
-- 7. The forecast: on the books (PG-S7)
-- ---------------------------------------------------------------------------

reset role;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');
insert into public.guests (id, organization_id, full_name) values
  ('d1000003-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'PD Guest');
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on) values
  ('d100000e-0000-4000-8000-000000000001', 'd1000002-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001',
   'd1000005-0000-4000-8000-000000000102', 'd1000003-0000-4000-8000-000000000001', 'guest', 'confirmed',
   (select today from pd_day) + 1, (select today from pd_day) + 4);
select app.set_request_context(null);

set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

select is(
  (select out_available_nights || '/' || out_booked_nights || '/' || out_revenue_minor
     from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000001', (select today from pd_day))
    where out_horizon_days = 30),
  '60/3/300000',
  'PG-S7-01: thirty nights of two sellable rooms is sixty, three are booked for 3000.00; the room out of service is not inventory');
select is(
  (select out_occupancy_bps || '/' || out_adr_minor || '/' || out_revpar_minor
     from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000001', (select today from pd_day))
    where out_horizon_days = 30),
  '500/100000/5000',
  'PG-S7-01: five per cent occupied, an ADR of 1000.00, a RevPAR of 50.00, all integers');
select is(
  (select out_available_nights || '/' || out_occupancy_bps || '/' || out_revpar_minor
     from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000001', (select today from pd_day))
    where out_horizon_days = 90),
  '180/167/1667',
  'PG-S7-02: the same three nights over ninety are 1.67 per cent, rounded half up');
select is(
  (select count(*)::int
     from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000001', (select today from pd_day))),
  3,
  'PG-S7-02: three horizons: 30, 60 and 90');
select is(
  (select out_revpar_minor
     from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000002', (select today from pd_day))
    where out_horizon_days = 30) is null
  and (select out_occupancy_bps
     from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000002', (select today from pd_day))
    where out_horizon_days = 30) = 0,
  true,
  'PG-S7-03: a Property with no units has no RevPAR and no occupancy to divide by');
select app.set_request_context('d1000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.property_revenue_forecast('d1000004-0000-4000-8000-000000000001', (select today from pd_day))$$,
  '42501', null,
  'PG-S7-04: another Organization''s owner cannot read the forecast');

-- ---------------------------------------------------------------------------
-- 8. Channels: one booking is one Reservation, or the reason it is not (PG-S8)
-- ---------------------------------------------------------------------------

select app.set_request_context('d1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.save_channel_connection('d1000004-0000-4000-8000-000000000001', null, 'ical_feed',
      'feed-1', null, null, 'pull_only')$$,
  'RZD01', null,
  'PG-S8-01: a calendar feed needs its address');
select throws_ok(
  $$select app.save_channel_connection('d1000004-0000-4000-8000-000000000001', null, 'ical_feed',
      'feed-1', 'http://calendar.example.test/feed.ics', null, 'pull_only')$$,
  'RZD01', null,
  'PG-S8-01: and the address is https');

insert into pd_ids
  select 'bdc', app.save_channel_connection(
    'd1000004-0000-4000-8000-000000000001', null, 'booking_com', 'BDC-PROP-1', null,
    (select id from pd_ids where name = 'plan_bb'), 'two_way'), null;
select throws_ok(
  $$select app.save_channel_connection('d1000004-0000-4000-8000-000000000001', null, 'booking_com',
      'BDC-PROP-2', null, null, 'pull_only')$$,
  'RZD01', null,
  'PG-S8-02: a channel is connected to a Property once');

select app.set_request_context('d1000001-0000-4000-8000-000000000004');
select throws_ok(
  $$select app.save_channel_connection('d1000004-0000-4000-8000-000000000001', null, 'expedia',
      'EXP-1', null, null, 'pull_only')$$,
  '42501', null,
  'PG-S8-03: the front desk cannot connect a channel');
select throws_ok(
  $$select * from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-X',
      'room', (select today from pd_day) + 10, (select today from pd_day) + 12,
      'Desk Guest', null, null, 1, 0)$$,
  '42501', null,
  'PG-S8-03: nor import a booking from one, however much of the front desk it is');

select app.set_request_context('d1000001-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.guests where full_name = 'Ayse Demir'),
  0,
  'PG-S8-04: before the import the Guest is nobody we know');

insert into pd_ids
  select 'import1', out_import_id, out_status
    from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1001',
      'room', (select today from pd_day) + 10, (select today from pd_day) + 13,
      'Ayse Demir', 'ayse@example.test', null, 2, 0);
select is(
  (select note from pd_ids where name = 'import1'),
  'imported',
  'PG-S8-04: a booking from the channel becomes an import');

reset role;
select is(
  (select r.booking_source || '/' || r.status || '/' || unit.name
     from public.channel_booking_imports i
     join public.reservations r on r.id = i.reservation_id
     join public.accommodation_units unit on unit.id = r.accommodation_unit_id
    where i.id = (select id from pd_ids where name = 'import1')),
  'ota/confirmed/101',
  'PG-S8-04: a confirmed Reservation from the channel, on the first Unit that was free');
select is(
  (select quoted_total_minor from public.channel_booking_imports where id = (select id from pd_ids where name = 'import1')),
  (app.quote_stay_rate('d1000004-0000-4000-8000-000000000001', (select id from pd_ids where name = 'plan_bb'),
      'room', (select today from pd_day) + 10, (select today from pd_day) + 13) ->> 'totalMinor')::bigint,
  'PG-S8-05: the import remembers what the plan the channel sells under made of the stay: the same figure the quote gives');
set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

select is(
  (select out_created from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1001',
      'room', (select today from pd_day) + 10, (select today from pd_day) + 13,
      'Ayse Demir', 'ayse@example.test', null, 2, 0)),
  false,
  'PG-S8-06: the same booking sent again is the one it already made');
select is(
  (select count(*)::int from public.channel_booking_imports where external_booking_id = 'BDC-1001'),
  1,
  'PG-S8-06: and there is one row for it');
reset role;
select is(
  (select count(*)::int from public.reservations where notes like '%BDC-1001'),
  1,
  'PG-S8-06: and one Reservation');
set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

-- Refused by a restriction.
insert into pd_ids
  select 'ss', app.save_rate_restriction(
    'd1000004-0000-4000-8000-000000000001', null, null, 'room',
    (select today from pd_day) + 30, (select today from pd_day) + 30,
    true, null, null, false, false), null;
insert into pd_ids
  select 'import2', out_import_id, out_conflict_reason
    from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1002',
      'room', (select today from pd_day) + 30, (select today from pd_day) + 32,
      'Conflict Guest', 'conflict@example.test', null, 1, 0);
select is(
  (select note from pd_ids where name = 'import2'),
  'stop_sell',
  'PG-S8-07: a booking onto a stop-sell night is a conflict that says so');
select is(
  (select count(*)::int from public.guests where full_name = 'Conflict Guest'),
  0,
  'PG-S8-07: and leaves no Guest behind');
select is(
  (select status || '/' || coalesce(reservation_id::text, 'none') from public.channel_booking_imports
    where id = (select id from pd_ids where name = 'import2')),
  'conflict/none',
  'PG-S8-07: it is kept as a row, not dropped');

select lives_ok(
  $$select app.remove_rate_restriction((select id from pd_ids where name = 'ss'))$$,
  'PG-S8-08: the stop-sell is lifted');
select is(
  (select out_status || '/' || out_created::text
     from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1002',
       'room', (select today from pd_day) + 30, (select today from pd_day) + 32,
       'Conflict Guest', 'conflict@example.test', null, 1, 0)),
  'imported/false',
  'PG-S8-08: the same booking, sent again, is now imported, into the row it already had');

select is(
  (select out_conflict_reason
     from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1003',
       'room', (select today from pd_day) - 2, (select today from pd_day) + 1,
       'Late Guest', null, null, 1, 0)),
  'dates_in_the_past',
  'PG-S8-09: a booking that starts before today is a conflict');

-- Both rooms are promised for the same nights.
reset role;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');
insert into public.reservations
  (organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on) values
  ('d1000002-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001',
   'd1000005-0000-4000-8000-000000000101', 'd1000003-0000-4000-8000-000000000001', 'guest', 'confirmed',
   (select today from pd_day) + 20, (select today from pd_day) + 23),
  ('d1000002-0000-4000-8000-000000000001', 'd1000004-0000-4000-8000-000000000001',
   'd1000005-0000-4000-8000-000000000102', 'd1000003-0000-4000-8000-000000000001', 'guest', 'confirmed',
   (select today from pd_day) + 20, (select today from pd_day) + 23);
select app.set_request_context(null);
set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

select is(
  (select out_conflict_reason
     from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1004',
       'room', (select today from pd_day) + 21, (select today from pd_day) + 22,
       'Nowhere Guest', 'nowhere@example.test', null, 1, 0)),
  'no_unit_available',
  'PG-S8-10: when every room is promised the booking is a conflict, not an overbooking');
select is(
  (select count(*)::int from public.guests where full_name = 'Nowhere Guest'),
  0,
  'PG-S8-10: and the Guest written for the attempt went with it');

select is(
  (select out_conflict_reason
     from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-1005',
       'bed', (select today from pd_day) + 10, (select today from pd_day) + 12,
       'Bed Guest', null, null, 1, 0)),
  'no_base_rate'::text,
  'PG-S8-11: a kind of Unit the Property has not priced is refused for that reason' );

-- History.
reset role;
select throws_ok(
  $$update public.channel_booking_imports set unit_type = 'bed'
     where id = (select id from pd_ids where name = 'import1')$$,
  'RZD08', null,
  'PG-S8-12: an import is never rewritten');
select throws_ok(
  $$delete from public.channel_booking_imports where id = (select id from pd_ids where name = 'import1')$$,
  'RZD08', null,
  'PG-S8-12: nor removed');

set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.record_channel_sync((select id from pd_ids where name = 'bdc'), 'pull', 'failed', 0, 0, 0,
      'timeout', 'the channel did not answer in time')$$,
  'PG-S8-13: a failed pass is recorded');
select is(
  (select status || '/' || (last_error is not null)::text from public.channel_connections
    where id = (select id from pd_ids where name = 'bdc')),
  'degraded/true',
  'PG-S8-13: and the connection says it is degraded, and why');
select throws_ok(
  $$select app.record_channel_sync((select id from pd_ids where name = 'bdc'), 'pull', 'failed', 0, 0, 0,
      null, null)$$,
  'RZD01', null,
  'PG-S8-14: a failure with no code is refused: it must say what failed');
select lives_ok(
  $$select app.record_channel_sync((select id from pd_ids where name = 'bdc'), 'pull', 'partial', 3, 2, 1,
      null, null)$$,
  'PG-S8-14: a partial pass, where some bookings could not be taken, is recorded without a failure code: each conflict says why on its own row');
select is(
  (select status from public.channel_connections where id = (select id from pd_ids where name = 'bdc')),
  'degraded',
  'PG-S8-14: and the connection still asks for attention');
select lives_ok(
  $$select app.record_channel_sync((select id from pd_ids where name = 'bdc'), 'pull', 'succeeded', 3, 2, 1,
      null, null)$$,
  'PG-S8-15: a good pass is recorded');
select is(
  (select status || '/' || (last_error is null)::text || '/' || (last_synced_at is not null)::text
     from public.channel_connections where id = (select id from pd_ids where name = 'bdc')),
  'connected/true/true',
  'PG-S8-15: and the connection is connected again, with its error cleared');
reset role;
select throws_ok(
  $$update public.channel_sync_logs set outcome = 'succeeded'$$,
  'RZD08', null,
  'PG-S8-16: the sync ledger is history');

set local role ranza_app;
select app.set_request_context('d1000001-0000-4000-8000-000000000001');
select lives_ok(
  $$select app.save_channel_connection('d1000004-0000-4000-8000-000000000001',
      (select id from pd_ids where name = 'bdc'), 'booking_com', 'BDC-PROP-1', null,
      (select id from pd_ids where name = 'plan_bb'), 'paused')$$,
  'PG-S8-17: a channel is paused by changing its mode');
select throws_ok(
  $$select * from app.import_channel_booking((select id from pd_ids where name = 'bdc'), 'BDC-2000',
      'room', (select today from pd_day) + 40, (select today from pd_day) + 42,
      'Paused Guest', null, null, 1, 0)$$,
  'RZD03', null,
  'PG-S8-17: and takes no bookings while it is');

select app.set_request_context('d1000001-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from public.channel_connections)
    + (select count(*)::int from public.channel_booking_imports)
    + (select count(*)::int from public.channel_sync_logs),
  0,
  'PG-S8-18: another Organization''s owner reads no connection, import or sync');
select is(
  (select count(*)::int from audit.records
    where organization_id = 'd1000002-0000-4000-8000-000000000001' and action in ('distribution.booking_imported', 'distribution.booking_conflicted')
      and context::text !~* '(ayse|demir|conflict guest|example\.test)'),
  (select count(*)::int from audit.records
    where organization_id = 'd1000002-0000-4000-8000-000000000001' and action in ('distribution.booking_imported', 'distribution.booking_conflicted')),
  'PG-S8-19: no import audit record names a Guest');

select * from finish();
rollback;
