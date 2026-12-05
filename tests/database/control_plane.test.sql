-- The Prizic Control Plane's boundary (ADR 0070, blueprint 4.4 and 14).
--
-- Three claims, and they pull in different directions:
--
--   1. The role that runs the Control Plane reaches NOTHING by table, and no
--      other runtime role reaches the Control Plane at all. The first is what
--      makes a stolen Control Plane connection a bounded problem; the second is
--      what makes "Prizic permissions are never mixed with Organization staff
--      permissions" a fact about the database rather than about a screen.
--   2. Every function it may call asks who is acting, insists on a reason when
--      it changes anything, and writes its audit record in the same
--      transaction: a refused call leaves nothing behind, and an accepted one
--      leaves exactly one record.
--   3. What it changes is really changed — a suspended Organization really
--      stops reaching its rows, a reset second factor really ends the sessions.
--
-- Every assertion here was checked by breaking the thing it asserts (the list
-- is in docs/features/control-plane/sabotage.md) and confirming it went red.
begin;
select plan(164);

-- The suite runs on a database that may already hold operator history (a
-- developer's, or the hosted one), so what it asserts about the audit trail is
-- what it ADDED. The baseline lives in a setting because a temporary table
-- would not be readable once a test has switched to the Control Plane's role.
select set_config('cp.baseline_acts',
  (select count(*)::text from control_plane.audit_records where action <> 'fixture.recorded'), true);
select set_config('cp.baseline_resets',
  (select count(*)::text from control_plane.audit_records where action = 'user.mfa_reset'), true);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into public.users (id, email, status) values
  ('c0000001-0000-4000-8000-000000000001', 'cp-admin@prizic.test', 'active'),
  ('c0000002-0000-4000-8000-000000000002', 'cp-support@prizic.test', 'active'),
  ('c0000003-0000-4000-8000-000000000003', 'cp-billing@prizic.test', 'active'),
  ('c0000004-0000-4000-8000-000000000004', 'cp-readonly@prizic.test', 'active'),
  ('c0000005-0000-4000-8000-000000000005', 'cp-suspended-op@prizic.test', 'active'),
  ('c0000006-0000-4000-8000-000000000006', 'cp-suspended-user@prizic.test', 'suspended'),
  ('c0000007-0000-4000-8000-000000000007', 'cp-org-owner@hotel.test', 'active'),
  ('c0000008-0000-4000-8000-000000000008', 'cp-target@hotel.test', 'active'),
  ('c0000009-0000-4000-8000-000000000009', 'cp-admin2@prizic.test', 'active'),
  ('c000000a-0000-4000-8000-00000000000a', 'cp-nologin@hotel.test', 'active'),
  ('c000000b-0000-4000-8000-00000000000b', 'cp-nomfa@hotel.test', 'active'),
  ('c000000c-0000-4000-8000-00000000000c', 'cp-bystander@hotel.test', 'active'),
  ('c000000d-0000-4000-8000-00000000000d', 'cp-frozen-owner@hotel.test', 'suspended');

insert into control_plane.operators (user_id, role, status) values
  ('c0000001-0000-4000-8000-000000000001', 'platform_admin', 'active'),
  ('c0000002-0000-4000-8000-000000000002', 'support_agent', 'active'),
  ('c0000003-0000-4000-8000-000000000003', 'billing_admin', 'active'),
  ('c0000004-0000-4000-8000-000000000004', 'ops_readonly', 'active'),
  ('c0000005-0000-4000-8000-000000000005', 'platform_admin', 'suspended'),
  ('c0000006-0000-4000-8000-000000000006', 'platform_admin', 'active'),
  ('c0000009-0000-4000-8000-000000000009', 'platform_admin', 'active');

-- Logins. The second-factor secret is a recognisable string so that a leak into
-- the audit trail can be searched for.
insert into public.auth_user (id, name, email, "twoFactorEnabled") values
  ('cp-acc-target', 'Target', 'cp-target@hotel.test', true),
  ('cp-acc-admin2', 'Admin Two', 'cp-admin2@prizic.test', true),
  ('cp-acc-nomfa', 'No MFA', 'cp-nomfa@hotel.test', false),
  ('cp-acc-bystander', 'Bystander', 'cp-bystander@hotel.test', true);

insert into public.auth_identities (user_id, issuer, subject) values
  ('c0000008-0000-4000-8000-000000000008', 'better-auth', 'cp-acc-target'),
  ('c0000009-0000-4000-8000-000000000009', 'better-auth', 'cp-acc-admin2'),
  ('c000000b-0000-4000-8000-00000000000b', 'better-auth', 'cp-acc-nomfa'),
  ('c000000c-0000-4000-8000-00000000000c', 'better-auth', 'cp-acc-bystander');

insert into public.auth_two_factor (id, secret, "backupCodes", "userId") values
  ('cp-factor-target', 'SECRET-VALUE-XYZ', 'BACKUP-CODES-XYZ', 'cp-acc-target'),
  ('cp-factor-admin2', 'SECRET-ADMIN-TWO', 'BACKUP-ADMIN-TWO', 'cp-acc-admin2'),
  ('cp-factor-bystander', 'SECRET-BYSTANDER', 'BACKUP-BYSTANDER', 'cp-acc-bystander');

insert into public.auth_session (id, "expiresAt", token, "userId") values
  ('cp-s1', now() + interval '1 day', 'cp-token-1', 'cp-acc-target'),
  ('cp-s2', now() + interval '1 day', 'cp-token-2', 'cp-acc-target'),
  ('cp-s3', now() + interval '1 day', 'cp-token-3', 'cp-acc-admin2'),
  ('cp-s4', now() + interval '1 day', 'cp-token-4', 'cp-acc-bystander');

-- An Organization somebody else already runs: its Owner is an ordinary person
-- and is NOT an operator, which is the point of several assertions below.
insert into public.organizations (id, name, status) values
  ('c1000000-0000-4000-8000-000000000001', 'Control Plane Fixture Hotel', 'active'),
  ('c1000000-0000-4000-8000-000000000002', 'Control Plane Archived Hotel', 'archived');

insert into public.properties (id, organization_id, name) values
  ('c2000000-0000-4000-8000-000000000001',
   'c1000000-0000-4000-8000-000000000001', 'Fixture Property');

insert into public.organization_memberships
  (organization_id, user_id, role, access_scope) values
  ('c1000000-0000-4000-8000-000000000001',
   'c0000007-0000-4000-8000-000000000007', 'owner', 'organization_wide');

insert into public.subscriptions (organization_id, status) values
  ('c1000000-0000-4000-8000-000000000001', 'active');

insert into public.entitlements (organization_id, module_key, status) values
  ('c1000000-0000-4000-8000-000000000001', 'platform_core', 'active'),
  ('c1000000-0000-4000-8000-000000000001', 'front_office', 'active');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c2000000-0000-4000-8000-000000000001',
   'c1000000-0000-4000-8000-000000000001', 'front_desk', true);

insert into outbox.events
  (id, organization_id, event_type, payload, attempts, last_error, dead_at) values
  ('c3000000-0000-4000-8000-000000000001',
   'c1000000-0000-4000-8000-000000000001', 'stay.checked_in',
   '{"stayId": "c4000000-0000-4000-8000-000000000001", "secretish": "VALUE-NOT-SHOWN"}',
   7, 'handler exploded', now());
insert into outbox.events
  (id, organization_id, event_type, payload, published_at) values
  ('c3000000-0000-4000-8000-000000000002',
   'c1000000-0000-4000-8000-000000000001', 'stay.checked_out', '{}', now());
insert into outbox.events (id, organization_id, event_type, payload) values
  ('c3000000-0000-4000-8000-000000000003',
   'c1000000-0000-4000-8000-000000000001', 'stay.moved', '{}');

-- ---------------------------------------------------------------------------
-- 1. The role: bounded, and not an owner
-- ---------------------------------------------------------------------------

select is(
  (select rolsuper from pg_roles where rolname = 'ranza_control_plane'),
  false, 'the Control Plane role is not a superuser');

select is(
  (select rolbypassrls from pg_roles where rolname = 'ranza_control_plane'),
  false, 'and does not bypass row-level security');

select is_empty(
  $$select c.oid::regclass
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
     where n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\_%'
       and c.relkind in ('r', 'p')
       and pg_has_role('ranza_control_plane', c.relowner, 'USAGE')$$,
  'and owns no table, nor belongs to a role that does');

select is_empty(
  $$select c.oid::regclass
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
     where n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\_%'
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
       -- pgTAP's own views are public by design and exist only where it is
       -- installed, which production never does.
       and not exists (select 1 from pg_depend as d
                        where d.objid = c.oid and d.deptype = 'e')
       and (has_table_privilege('ranza_control_plane', c.oid,
              'select, insert, update, delete, truncate, references, trigger')
            or has_any_column_privilege('ranza_control_plane', c.oid,
              'select, insert, update, references'))$$,
  'it holds no privilege on any table, view or column, in any schema — everything it does is a function');

select set_eq(
  $$select p.proname::text
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'control_plane'
       and has_function_privilege('ranza_control_plane', p.oid, 'execute')$$,
  $$values ('whoami'), ('list_organizations'), ('get_organization'),
           ('list_audit_records'), ('get_platform_health'),
           ('create_organization_and_property'), ('set_organization_status'),
           ('update_subscription_and_entitlements'),
           ('lookup_user_for_support'), ('reset_user_mfa'),
           ('list_dead_letters'), ('replay_dead_letter'),
           ('set_user_status')$$,
  'the functions it may call are exactly the thirteen named, so a fourteenth left at the PUBLIC default fails here');

select is_empty(
  $$select p.oid::regprocedure
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'control_plane'
       and p.proname in ('require_operator', 'require_reason', 'record_action',
                         'entitlement_snapshot', 'capability_snapshot',
                         'forbid_rewrite')
       and has_function_privilege('ranza_control_plane', p.oid, 'execute')$$,
  'none of the helpers is callable by it: a helper it could call itself would be a second front door');

select is(
  has_function_privilege('ranza_control_plane',
    'outbox.replay_dead_letter(uuid)', 'execute'),
  false, 'it cannot call the outbox''s own replay directly, only through the audited function');

select is(
  (select count(*)::int from pg_proc as p
     join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'control_plane' and not p.prosecdef
      and p.proname not in ('forbid_rewrite', 'require_reason')),
  0, 'every function in the schema that does anything is SECURITY DEFINER with a pinned search_path');

select is_empty(
  $$select p.oid::regprocedure
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'control_plane'
       and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) as setting
                        where setting like 'search_path=%')$$,
  'and every definer has its search_path pinned');

-- ---------------------------------------------------------------------------
-- 2. Nobody else reaches it
-- ---------------------------------------------------------------------------

select is(has_schema_privilege('ranza_app', 'control_plane', 'usage'), false,
  'the tenant query path cannot enter the schema');
select is(has_schema_privilege('ranza_worker', 'control_plane', 'usage'), false,
  'the worker cannot enter the schema');
select is(has_schema_privilege('ranza_auth', 'control_plane', 'usage'), false,
  'the credential role cannot enter the schema');

select is_empty(
  $$select p.oid::regprocedure
      from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'control_plane'
       and (has_function_privilege('ranza_app', p.oid, 'execute')
         or has_function_privilege('ranza_worker', p.oid, 'execute')
         or has_function_privilege('ranza_auth', p.oid, 'execute'))$$,
  'none of the other runtime roles may execute any of its functions');

select is_empty(
  $$select c.oid::regclass
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
     where n.nspname = 'control_plane' and c.relkind in ('r', 'p')
       and (has_table_privilege('ranza_app', c.oid, 'select, insert, update, delete')
         or has_table_privilege('ranza_worker', c.oid, 'select, insert, update, delete')
         or has_table_privilege('ranza_auth', c.oid, 'select, insert, update, delete'))$$,
  'nor any table in it');

select is(
  (select count(*)::int from pg_class as c
     join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'control_plane' and c.relkind = 'r'
      and c.relrowsecurity and c.relforcerowsecurity),
  2, 'both tables have row-level security enabled and forced, with no policy, as a second wall');

set local role ranza_app;
select throws_ok(
  $$select * from control_plane.operators$$, '42501', NULL,
  'ranza_app is refused the operators table');
select throws_ok(
  $$select control_plane.whoami('c0000001-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'and the functions: an Organization''s Owner cannot ask who the operators are');
set local role ranza_worker;
select throws_ok(
  $$select * from control_plane.audit_records$$, '42501', NULL,
  'ranza_worker is refused the audit trail');
set local role ranza_auth;
select throws_ok(
  $$select * from control_plane.operators$$, '42501', NULL,
  'ranza_auth is refused the operators table');
reset role;

-- ---------------------------------------------------------------------------
-- 3. What the Control Plane role cannot read, however it asks
-- ---------------------------------------------------------------------------

set local role ranza_control_plane;

select throws_ok($$select * from public.auth_user$$, '42501', NULL,
  'it cannot read accounts');
select throws_ok($$select * from public.auth_account$$, '42501', NULL,
  'it cannot read password hashes');
select throws_ok($$select * from public.auth_two_factor$$, '42501', NULL,
  'it cannot read second-factor secrets or backup codes');
select throws_ok($$select * from public.auth_session$$, '42501', NULL,
  'it cannot read session tokens');
select throws_ok($$select * from public.organization_memberships$$, '42501', NULL,
  'it cannot read who belongs to an Organization: operators are not Staff Members');
select throws_ok($$select * from public.organizations$$, '42501', NULL,
  'it cannot read Organizations by table either');
select throws_ok($$select * from outbox.events$$, '42501', NULL,
  'or the queue');
select throws_ok($$select * from control_plane.operators$$, '42501', NULL,
  'or its own operator list');
select throws_ok(
  $$insert into control_plane.audit_records
      (operator_id, operator_user_id, action, target_type, target_id, reason)
    select id, user_id, 'forged.record', 'user', user_id, 'a forged record'
      from control_plane.operators limit 1$$,
  '42501', NULL, 'and it cannot insert an audit record of its own');
select throws_ok(
  $$select control_plane.record_action(null, null, 'forged.record', 'user',
      gen_random_uuid(), null, 'a forged record', null, null, null)$$,
  '42501', NULL, 'nor call the function that does');
select throws_ok(
  $$select app.set_request_context('c0000007-0000-4000-8000-000000000007')$$,
  '42501', NULL, 'it cannot become an Organization''s Staff Member');
reset role;

-- ---------------------------------------------------------------------------
-- 4. The audit trail cannot be rewritten
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select control_plane.record_action(
      (select id from control_plane.operators
        where user_id = 'c0000001-0000-4000-8000-000000000001'),
      'c0000001-0000-4000-8000-000000000001',
      'fixture.recorded', 'user', 'c0000008-0000-4000-8000-000000000008', null,
      'fixture row for the immutability checks', null, null, 'req-fixture')$$,
  'the owner path can append a record');

select throws_ok(
  $$update control_plane.audit_records set reason = 'rewritten history'$$,
  '42501', 'control_plane.audit_records is append-only',
  'a record cannot be updated');
select throws_ok(
  $$delete from control_plane.audit_records$$,
  '42501', 'control_plane.audit_records is append-only',
  'or deleted');
select throws_ok(
  $$update control_plane.audit_records set reason = 'x' where false$$,
  '42501', 'control_plane.audit_records is append-only',
  'even by a statement that matches no row, because the trigger is per statement');
select throws_ok(
  $$truncate control_plane.audit_records$$,
  '42501', 'control_plane.audit_records is append-only',
  'or truncated');
select throws_ok(
  $$insert into control_plane.audit_records
      (operator_id, operator_user_id, action, target_type, target_id, reason)
    select id, user_id, 'fixture.short_reason', 'user', user_id, 'abcd'
      from control_plane.operators limit 1$$,
  '23514', NULL, 'and a record with a four-character reason cannot be written at all');

-- ---------------------------------------------------------------------------
-- 5. Who is asking
-- ---------------------------------------------------------------------------

set local role ranza_control_plane;

select is(
  (select role from control_plane.whoami('c0000002-0000-4000-8000-000000000002')),
  'support_agent', 'whoami names an operator''s role');
select is_empty(
  $$select * from control_plane.whoami('c0000007-0000-4000-8000-000000000007')$$,
  'and answers nothing for an Organization''s Owner — owning one makes nobody an operator');
select is(
  (select status from control_plane.whoami('c0000005-0000-4000-8000-000000000005')),
  'suspended', 'a suspended operator is named as such, so the refusal can say why');
select is_empty(
  $$select * from control_plane.whoami('c0000006-0000-4000-8000-000000000006')$$,
  'but an operator whose person is suspended is nobody');

-- Every function refuses somebody who is not an operator, with its own code.
select throws_ok($$select * from control_plane.list_organizations('c0000007-0000-4000-8000-000000000007')$$,
  'CP001', NULL, 'list_organizations: an Organization''s Owner is not an operator');
select throws_ok($$select control_plane.get_organization('c0000007-0000-4000-8000-000000000007', 'c1000000-0000-4000-8000-000000000001')$$,
  'CP001', NULL, 'get_organization: not an operator');
select throws_ok($$select * from control_plane.list_audit_records('c0000007-0000-4000-8000-000000000007')$$,
  'CP001', NULL, 'list_audit_records: not an operator');
select throws_ok($$select control_plane.get_platform_health('c0000007-0000-4000-8000-000000000007')$$,
  'CP001', NULL, 'get_platform_health: not an operator');
select throws_ok($$select * from control_plane.list_dead_letters('c0000007-0000-4000-8000-000000000007')$$,
  'CP001', NULL, 'list_dead_letters: not an operator');
select throws_ok($$select * from control_plane.lookup_user_for_support('c0000007-0000-4000-8000-000000000007', 'cp-target@hotel.test')$$,
  'CP001', NULL, 'lookup_user_for_support: not an operator');
select throws_ok($$select * from control_plane.set_organization_status('c0000007-0000-4000-8000-000000000007', 'c1000000-0000-4000-8000-000000000001', 'suspended', 'an owner suspending themselves')$$,
  'CP001', NULL, 'set_organization_status: not an operator');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000007-0000-4000-8000-000000000007', 'c1000000-0000-4000-8000-000000000001', 'active', null, null, 'an owner granting themselves')$$,
  'CP001', NULL, 'update_subscription_and_entitlements: not an operator');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000007-0000-4000-8000-000000000007', 'c0000008-0000-4000-8000-000000000008', 'an owner resetting someone')$$,
  'CP001', NULL, 'reset_user_mfa: not an operator');
select throws_ok($$select * from control_plane.replay_dead_letter('c0000007-0000-4000-8000-000000000007', 'c3000000-0000-4000-8000-000000000001', 'an owner replaying')$$,
  'CP001', NULL, 'replay_dead_letter: not an operator');
select throws_ok($$select * from control_plane.create_organization_and_property('c0000007-0000-4000-8000-000000000007', 'Rogue', 'en', 'Rogue', 'Europe/Istanbul', 'TRY', 'trialing', '{}', '{}', null, null, null, 'an owner making an organization')$$,
  'CP001', NULL, 'create_organization_and_property: not an operator');

-- A suspended operator, and an operator whose person is suspended, are refused too.
select throws_ok($$select * from control_plane.list_organizations('c0000005-0000-4000-8000-000000000005')$$,
  'CP001', NULL, 'a suspended operator is refused a read');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000005-0000-4000-8000-000000000005', 'c0000008-0000-4000-8000-000000000008', 'while suspended')$$,
  'CP001', NULL, 'and an action');
select throws_ok($$select * from control_plane.list_organizations('c0000006-0000-4000-8000-000000000006')$$,
  'CP001', NULL, 'an operator whose person is suspended is refused a read');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000006-0000-4000-8000-000000000006', 'c0000008-0000-4000-8000-000000000008', 'person suspended')$$,
  'CP001', NULL, 'and an action');

-- ---------------------------------------------------------------------------
-- 6. Who may do what
-- ---------------------------------------------------------------------------

-- ops_readonly reads everything and changes nothing.
select lives_ok($$select * from control_plane.list_organizations('c0000004-0000-4000-8000-000000000004')$$,
  'ops_readonly may read the Organizations');
select lives_ok($$select * from control_plane.list_dead_letters('c0000004-0000-4000-8000-000000000004')$$,
  'and the dead letters');
select throws_ok($$select * from control_plane.create_organization_and_property('c0000004-0000-4000-8000-000000000004', 'Nope Hotel', 'en', 'Nope', 'Europe/Istanbul', 'TRY', 'trialing', '{}', '{}', null, null, null, 'read only trying')$$,
  'CP002', NULL, 'ops_readonly cannot create an Organization');
select throws_ok($$select * from control_plane.set_organization_status('c0000004-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000001', 'suspended', 'read only trying')$$,
  'CP002', NULL, 'cannot suspend one');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000004-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000001', 'active', null, null, 'read only trying')$$,
  'CP002', NULL, 'cannot change a subscription');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000004-0000-4000-8000-000000000004', 'c0000008-0000-4000-8000-000000000008', 'read only trying')$$,
  'CP002', NULL, 'cannot reset a second factor');
select throws_ok($$select * from control_plane.replay_dead_letter('c0000004-0000-4000-8000-000000000004', 'c3000000-0000-4000-8000-000000000001', 'read only trying')$$,
  'CP002', NULL, 'cannot replay a dead letter');
select throws_ok($$select * from control_plane.lookup_user_for_support('c0000004-0000-4000-8000-000000000004', 'cp-target@hotel.test')$$,
  'CP002', NULL, 'cannot look a person up');

-- The commercial roles do not do support, and support does not do commerce.
select throws_ok($$select * from control_plane.reset_user_mfa('c0000003-0000-4000-8000-000000000003', 'c0000008-0000-4000-8000-000000000008', 'billing trying')$$,
  'CP002', NULL, 'billing_admin cannot reset a second factor');
select throws_ok($$select * from control_plane.replay_dead_letter('c0000003-0000-4000-8000-000000000003', 'c3000000-0000-4000-8000-000000000001', 'billing trying')$$,
  'CP002', NULL, 'nor replay a dead letter');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000002-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000001', 'active', null, null, 'support trying')$$,
  'CP002', NULL, 'support_agent cannot change a subscription');
select throws_ok($$select * from control_plane.set_organization_status('c0000002-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000001', 'suspended', 'support trying')$$,
  'CP002', NULL, 'nor suspend an Organization');
select throws_ok($$select * from control_plane.create_organization_and_property('c0000003-0000-4000-8000-000000000003', 'Nope Hotel', 'en', 'Nope', 'Europe/Istanbul', 'TRY', 'trialing', '{}', '{}', null, null, null, 'billing trying')$$,
  'CP002', NULL, 'only a platform_admin creates an Organization');

-- ---------------------------------------------------------------------------
-- 7. A reason, always, for anything that changes something
-- ---------------------------------------------------------------------------

select throws_ok($$select * from control_plane.create_organization_and_property('c0000001-0000-4000-8000-000000000001', 'Reasonless Hotel', 'en', 'Main', 'Europe/Istanbul', 'TRY', 'trialing', '{}', '{}', null, null, null, null)$$,
  'CP003', NULL, 'creating an Organization with no reason is refused');
select throws_ok($$select * from control_plane.set_organization_status('c0000001-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'suspended', 'abcd')$$,
  'CP003', NULL, 'suspending on a four-character reason is refused');
select throws_ok($$select * from control_plane.set_organization_status('c0000001-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'suspended', '   a   ')$$,
  'CP003', NULL, 'and padding does not make one');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000001-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'past_due', null, null, null)$$,
  'CP003', NULL, 'changing a subscription with no reason is refused');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000001-0000-4000-8000-000000000001', 'c0000008-0000-4000-8000-000000000008', null)$$,
  'CP003', NULL, 'resetting a second factor with no reason is refused');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000001-0000-4000-8000-000000000001', 'c0000008-0000-4000-8000-000000000008', 'oops')$$,
  'CP003', NULL, 'or with a four-character one');
select throws_ok($$select * from control_plane.replay_dead_letter('c0000001-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000001', '')$$,
  'CP003', NULL, 'replaying a dead letter with an empty reason is refused');

reset role;

select is(
  (select count(*)::int from control_plane.audit_records where action <> 'fixture.recorded')
    - current_setting('cp.baseline_acts')::int,
  0, 'every refusal above left no audit record and no change behind');

-- ---------------------------------------------------------------------------
-- 8. Creating an Organization
-- ---------------------------------------------------------------------------

set local role ranza_control_plane;

select throws_ok($$select * from control_plane.create_organization_and_property('c0000001-0000-4000-8000-000000000001', 'Frozen Owner Hotel', 'en', 'Main', 'Europe/Istanbul', 'TRY', 'trialing', array['platform_core'], array['today'], 'cp-frozen-owner@hotel.test', repeat('b', 64), now() + interval '7 days', 'owner is suspended')$$,
  'CP006', NULL, 'an Owner who is a suspended person cannot be invited');
select throws_ok($$select * from control_plane.create_organization_and_property('c0000001-0000-4000-8000-000000000001', 'Bad Locale Hotel', 'de', 'Main', 'Europe/Istanbul', 'TRY', 'trialing', '{}', '{}', null, null, null, 'bad locale')$$,
  'CP005', NULL, 'a language outside tr, en and ar is refused');
select throws_ok($$select * from control_plane.create_organization_and_property('c0000001-0000-4000-8000-000000000001', 'Bad Hash Hotel', 'en', 'Main', 'Europe/Istanbul', 'TRY', 'trialing', '{}', '{}', 'someone@hotel.test', 'not-a-digest', now() + interval '7 days', 'bad digest')$$,
  'CP005', NULL, 'an invitation without the digest of a token is refused');

select lives_ok(
  $$select * from control_plane.create_organization_and_property(
      'c0000001-0000-4000-8000-000000000001', 'Provisioned Hotel', 'en',
      'Provisioned Main', 'Europe/Istanbul', 'TRY', 'trialing',
      array['platform_core', 'front_office'], array['today', 'front_desk'],
      'New-Owner@Provisioned.test',
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      now() + interval '7 days', 'signed contract 2026-11-30', 'req-create')$$,
  'a platform_admin provisions an Organization, its first Property and its Owner invitation');
reset role;

select is(
  (select count(*)::int from public.organizations where name = 'Frozen Owner Hotel'),
  0, 'a create that failed after inserting the Organization left no Organization: the whole act rolls back');

select is(
  (select status || '/' || default_locale from public.organizations where name = 'Provisioned Hotel'),
  'active/en', 'the Organization exists and is active');
select is(
  (select count(*)::int from public.properties as p
     join public.organizations as o on o.id = p.organization_id
    where o.name = 'Provisioned Hotel' and p.name = 'Provisioned Main'),
  1, 'with its first Property');
select is(
  (select s.status from public.subscriptions as s
     join public.organizations as o on o.id = s.organization_id
    where o.name = 'Provisioned Hotel'),
  'trialing', 'a trialing subscription');
select is(
  (select count(*)::int from public.entitlements as e
     join public.organizations as o on o.id = e.organization_id
    where o.name = 'Provisioned Hotel' and e.status = 'active'),
  2, 'its two modules');
select is(
  (select count(*)::int from public.property_capabilities as c
     join public.organizations as o on o.id = c.organization_id
    where o.name = 'Provisioned Hotel' and c.enabled),
  2, 'and its two capabilities');
select is(
  (select m.role || '/' || m.access_scope || '/' || m.status
     from public.organization_memberships as m
     join public.organizations as o on o.id = m.organization_id
    where o.name = 'Provisioned Hotel'),
  'owner/organization_wide/active', 'the Owner is a member on the shipped owner role');
select is(
  (select i.status || '/' || i.token_hash
     from public.staff_invitations as i
     join public.organizations as o on o.id = i.organization_id
    where o.name = 'Provisioned Hotel'),
  'pending/0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  'the invitation is pending and stores the digest');
select is(
  (select u.email from public.users as u
     join public.organization_memberships as m on m.user_id = u.id
     join public.organizations as o on o.id = m.organization_id
    where o.name = 'Provisioned Hotel'),
  'new-owner@provisioned.test', 'the address is stored lower-cased');
select is(
  (select count(*)::int from control_plane.audit_records
    where action = 'organization.created' and reason = 'signed contract 2026-11-30'
      and request_id = 'req-create'
      and operator_user_id = 'c0000001-0000-4000-8000-000000000001'),
  1, 'exactly one audit record, naming the operator, the reason and the request');
select is(
  (select count(*)::int from control_plane.audit_records
    where action = 'organization.created'
      and (after_state::text ilike '%provisioned.test%'
        or after_state::text like '%0123456789abcdef%')),
  0, 'and the record carries neither the address nor the token digest');

-- ---------------------------------------------------------------------------
-- 9. Suspending an Organization really stops it
-- ---------------------------------------------------------------------------

-- The column value alone proves nothing: the claim is that the Owner stops
-- reaching their rows (the 015000 gates), so it is asked as the Owner would.
set local role ranza_app;
select app.set_request_context('c0000007-0000-4000-8000-000000000007');
select is((select count(*)::int from public.properties), 1,
  'before: the Owner reaches their Property');
reset role;

set local role ranza_control_plane;
select lives_ok(
  $$select * from control_plane.set_organization_status(
      'c0000003-0000-4000-8000-000000000003',
      'c1000000-0000-4000-8000-000000000001', 'suspended',
      'invoice 4411 unpaid after the grace period', 'req-suspend')$$,
  'a billing_admin suspends the Organization');
select throws_ok($$select * from control_plane.set_organization_status('c0000003-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000001', 'suspended', 'suspending it again')$$,
  'CP006', NULL, 'suspending what is suspended is refused, and leaves no record');
reset role;

set local role ranza_app;
select app.set_request_context('c0000007-0000-4000-8000-000000000007');
select is((select count(*)::int from public.properties), 0,
  'after: the Owner reaches no Property — the suspension is enforced by the database');
reset role;
select is(
  app.capability_is_available('c2000000-0000-4000-8000-000000000001', 'front_office', 'front_desk'),
  false, 'and every capability gate denies');

set local role ranza_control_plane;
select lives_ok(
  $$select * from control_plane.set_organization_status(
      'c0000001-0000-4000-8000-000000000001',
      'c1000000-0000-4000-8000-000000000001', 'active',
      'invoice 4411 paid in full', 'req-reactivate')$$,
  'a platform_admin reactivates it');
reset role;

set local role ranza_app;
select app.set_request_context('c0000007-0000-4000-8000-000000000007');
select is((select count(*)::int from public.properties), 1,
  'and the Owner reaches their Property again: nothing was deleted');
reset role;

select is(
  (select before_state ->> 'status' || '>' || (after_state ->> 'status')
     from control_plane.audit_records where request_id = 'req-suspend'),
  'active>suspended', 'the suspension is recorded with its before and after');
select is(
  (select action from control_plane.audit_records where request_id = 'req-reactivate'),
  'organization.reactivated', 'and the reactivation under its own name');

set local role ranza_control_plane;
select throws_ok($$select * from control_plane.set_organization_status('c0000001-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'active', 'trying to revive')$$,
  'CP006', NULL, 'an archived Organization is not reactivated here');
select throws_ok($$select * from control_plane.set_organization_status('c0000001-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-0000000000ff', 'suspended', 'no such organization')$$,
  'CP004', NULL, 'an unknown Organization is named as such');
select throws_ok($$select * from control_plane.set_organization_status('c0000001-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'archived', 'archiving is not this')$$,
  'CP005', NULL, 'and archiving is not something this function does');

-- ---------------------------------------------------------------------------
-- 10. Subscription, entitlements, capabilities
-- ---------------------------------------------------------------------------

select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000003-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000001', null, null, null, 'asking for nothing')$$,
  'CP005', NULL, 'a call that asks for no change is refused');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000003-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000001', 'active', null, null, 'already active')$$,
  'CP006', NULL, 'and so is one that asks for what is already true');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000003-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000001', null, '{"front_office": "paused"}', null, 'bad entitlement status')$$,
  'CP005', NULL, 'an entitlement is active or revoked and nothing else');
select throws_ok($$select control_plane.update_subscription_and_entitlements('c0000003-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000001', null, null, '[{"property_id": "c2000000-0000-4000-8000-0000000000ee", "capability_key": "front_desk", "enabled": false}]', 'a stranger Property')$$,
  'CP004', NULL, 'a capability on a Property that is not this Organization''s is refused');

select lives_ok(
  $$select control_plane.update_subscription_and_entitlements(
      'c0000003-0000-4000-8000-000000000003',
      'c1000000-0000-4000-8000-000000000001', 'past_due',
      '{"front_office": "revoked", "housekeeping": "active"}',
      '[{"property_id": "c2000000-0000-4000-8000-000000000001", "capability_key": "front_desk", "enabled": false}]',
      'downgrade requested by the customer, ticket 8812', 'req-plan')$$,
  'a billing_admin changes the subscription, two modules and a capability in one act');
reset role;

select is(
  (select status from public.subscriptions where organization_id = 'c1000000-0000-4000-8000-000000000001'),
  'past_due', 'the subscription changed');
select is(
  (select status from public.entitlements where organization_id = 'c1000000-0000-4000-8000-000000000001' and module_key = 'front_office'),
  'revoked', 'a module was revoked and not deleted');
select is(
  (select status from public.entitlements where organization_id = 'c1000000-0000-4000-8000-000000000001' and module_key = 'housekeeping'),
  'active', 'and another was granted');
select is(
  (select enabled from public.property_capabilities where property_id = 'c2000000-0000-4000-8000-000000000001' and capability_key = 'front_desk'),
  false, 'a capability was turned off');
select is(
  (select before_state #>> '{entitlements,housekeeping}' is null
          and before_state ->> 'subscription_status' = 'active'
          and after_state #>> '{entitlements,front_office}' = 'revoked'
     from control_plane.audit_records where request_id = 'req-plan'),
  true, 'the record holds the before (a module that did not exist reads as null, not as off) and the after');

-- ---------------------------------------------------------------------------
-- 11. Resetting a second factor
-- ---------------------------------------------------------------------------

set local role ranza_control_plane;

select is(
  (select two_factor_enabled and has_login and not is_operator
     from control_plane.lookup_user_for_support('c0000002-0000-4000-8000-000000000002', ' CP-Target@Hotel.test ')),
  true, 'a support agent finds a person by exact address, case-insensitively');
select is_empty(
  $$select * from control_plane.lookup_user_for_support('c0000002-0000-4000-8000-000000000002', 'cp-ghost@hotel.test')$$,
  'and finds nobody for an address with no account');
select throws_ok($$select * from control_plane.lookup_user_for_support('c0000002-0000-4000-8000-000000000002', 'cp')$$,
  'CP005', NULL, 'a fragment is not an address: the screen is a lookup, not a directory');

select throws_ok($$select * from control_plane.reset_user_mfa('c0000002-0000-4000-8000-000000000002', 'c0000002-0000-4000-8000-000000000002', 'resetting my own factor')$$,
  'CP006', NULL, 'nobody resets their own second factor');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000002-0000-4000-8000-000000000002', 'c0000009-0000-4000-8000-000000000009', 'support resetting an admin')$$,
  'CP002', NULL, 'a support agent cannot reset an operator''s second factor');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000002-0000-4000-8000-000000000002', 'c000000a-0000-4000-8000-00000000000a', 'person has no login')$$,
  'CP006', NULL, 'a person with no login has nothing to reset');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000002-0000-4000-8000-000000000002', 'c000000b-0000-4000-8000-00000000000b', 'never enrolled')$$,
  'CP006', NULL, 'nor one who never enrolled a second factor');
select throws_ok($$select * from control_plane.reset_user_mfa('c0000002-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-0000000000ff', 'nobody by that id')$$,
  'CP004', NULL, 'nor an id that is nobody');

select lives_ok(
  $$select * from control_plane.reset_user_mfa(
      'c0000002-0000-4000-8000-000000000002',
      'c0000008-0000-4000-8000-000000000008',
      'lost phone and backup codes; identity confirmed by video call, ticket 9120',
      'req-mfa')$$,
  'a support agent resets a locked-out person''s second factor');
reset role;

select is(
  (select "twoFactorEnabled" from public.auth_user where id = 'cp-acc-target'),
  false, 'the account no longer has a second factor, so the next sign-in is sent to enrol');
select is(
  (select count(*)::int from public.auth_two_factor where "userId" = 'cp-acc-target'),
  0, 'the secret and the backup codes are gone');
select is(
  (select count(*)::int from public.auth_session where "userId" = 'cp-acc-target'),
  0, 'and every session the person had is ended');
select is(
  (select count(*)::int from public.auth_two_factor where "userId" = 'cp-acc-bystander')
  + (select count(*)::int from public.auth_session where "userId" = 'cp-acc-bystander'),
  2, 'while somebody else''s second factor and session are untouched');
select is(
  (select (before_state ->> 'factors')::int * 10 + (before_state ->> 'sessions')::int
     from control_plane.audit_records where request_id = 'req-mfa'),
  12, 'the record says what was removed: one factor and two sessions');
select is(
  (select count(*)::int from control_plane.audit_records
    where after_state::text like '%SECRET%' or before_state::text like '%SECRET%'
       or after_state::text like '%BACKUP%' or before_state::text like '%BACKUP%'
       or after_state::text like '%cp-token%' or before_state::text like '%cp-token%'),
  0, 'and never what the secret or a token was');
select is(
  (select operator_user_id::text || '/' || target_type || '/' || target_id::text
     from control_plane.audit_records where request_id = 'req-mfa'),
  'c0000002-0000-4000-8000-000000000002/user/c0000008-0000-4000-8000-000000000008',
  'it names who acted and on whom');

set local role ranza_control_plane;
select throws_ok($$select * from control_plane.reset_user_mfa('c0000002-0000-4000-8000-000000000002', 'c0000008-0000-4000-8000-000000000008', 'resetting twice')$$,
  'CP006', NULL, 'a second reset has nothing left to reset');
select lives_ok(
  $$select * from control_plane.reset_user_mfa(
      'c0000001-0000-4000-8000-000000000001',
      'c0000009-0000-4000-8000-000000000009',
      'second platform admin lost their device; confirmed in person')$$,
  'a platform_admin may reset another operator''s second factor');
reset role;

-- ---------------------------------------------------------------------------
-- 12. Dead letters
-- ---------------------------------------------------------------------------

set local role ranza_control_plane;
select is(
  (select count(*)::int from control_plane.list_dead_letters('c0000004-0000-4000-8000-000000000004')),
  1, 'the dead letters list holds the one event that was given up on');
select is(
  (select payload_keys from control_plane.list_dead_letters('c0000004-0000-4000-8000-000000000004')),
  array['secretish', 'stayId'], 'it shows the shape of the payload by its keys');
select is(
  (select count(*)::int from control_plane.list_dead_letters('c0000004-0000-4000-8000-000000000004') as l
    where l.last_error is null or l.event_type is null or l.attempts <> 7),
  0, 'with its type, its attempts and its last error');

select throws_ok($$select * from control_plane.replay_dead_letter('c0000001-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000002', 'replaying a delivered event')$$,
  'CP004', NULL, 'an event that was delivered is not replayed: its consumers would run twice');
select throws_ok($$select * from control_plane.replay_dead_letter('c0000001-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000003', 'replaying a live event')$$,
  'CP004', NULL, 'nor one that is still scheduled');

select lives_ok(
  $$select * from control_plane.replay_dead_letter(
      'c0000002-0000-4000-8000-000000000002',
      'c3000000-0000-4000-8000-000000000001',
      'handler fixed in release 41; replaying the failed check-in', 'req-replay')$$,
  'a support agent replays a dead letter');
reset role;

select is(
  (select (dead_at is null)::text || '/' || attempts::text
     from outbox.events where id = 'c3000000-0000-4000-8000-000000000001'),
  'true/0', 'the event is back in the queue with a fresh count');
select is(
  (select before_state ->> 'attempts' || '/' || (before_state ->> 'last_error')
     from control_plane.audit_records where request_id = 'req-replay'),
  '7/handler exploded', 'and the record keeps what the replay overwrote: the attempts and the error');
select is(
  (select target_organization_id::text from control_plane.audit_records where request_id = 'req-replay'),
  'c1000000-0000-4000-8000-000000000001', 'against the Organization it concerned');

-- ---------------------------------------------------------------------------
-- 13. Reading the trail
-- ---------------------------------------------------------------------------

set local role ranza_control_plane;
select is(
  (select count(*)::int from control_plane.list_audit_records(
     'c0000004-0000-4000-8000-000000000004', 'user.mfa_reset'))
    - current_setting('cp.baseline_resets')::int,
  2, 'the audit trail filters by action, and ops_readonly may read it');
select is(
  (select count(*)::int from control_plane.list_audit_records(
     'c0000004-0000-4000-8000-000000000004', null,
     'c1000000-0000-4000-8000-000000000001')),
  4, 'and by Organization (suspend, reactivate, subscription, replay)');
reset role;
select is(
  (select max(total_count)::int from control_plane.list_audit_records(
     'c0000004-0000-4000-8000-000000000004', null, null, null, 2, 0)),
  (select count(*)::int from control_plane.audit_records),
  'a page carries the total, so the screen can say how many there are');
set local role ranza_control_plane;
select is(
  (select (control_plane.get_platform_health('c0000004-0000-4000-8000-000000000004') ->> 'dead_letters')::int),
  0, 'the platform health counts what is still dead, and the replay is no longer counted');
select is(
  (select jsonb_array_length(
     control_plane.get_platform_health('c0000004-0000-4000-8000-000000000004') -> 'recent_actions')),
  5, 'and shows the five most recent actions');
reset role;

-- ---------------------------------------------------------------------------
-- 14. Suspending a person (OA-S1-24, ADR 0088)
-- ---------------------------------------------------------------------------

insert into public.users (id, email, status) values
  ('c000000e-0000-4000-8000-00000000000e', 'cp-archived@hotel.test', 'archived');
insert into public.auth_session (id, "expiresAt", token, "userId") values
  ('cp-s5', now() + interval '1 day', 'cp-token-5', 'cp-acc-bystander'),
  ('cp-s6', now() + interval '1 day', 'cp-token-6', 'cp-acc-nomfa');

select is_empty(
  $$select 1 from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'control_plane' and p.proname = 'set_user_status'
       and (has_function_privilege('ranza_app', p.oid, 'execute')
            or has_function_privilege('ranza_auth', p.oid, 'execute'))$$,
  'OA-S1-24: suspending a person is the Control Plane''s alone, not the Workspace''s or the sign-in''s');

set local role ranza_control_plane;
select throws_ok($$select * from control_plane.set_user_status('c0000002-0000-4000-8000-000000000002', 'c000000c-0000-4000-8000-00000000000c', 'suspended', 'support suspending someone')$$,
  'CP002', NULL, 'OA-S1-24: a support agent cannot suspend a person');
select throws_ok($$select * from control_plane.set_user_status('c0000005-0000-4000-8000-000000000005', 'c000000c-0000-4000-8000-00000000000c', 'suspended', 'a suspended admin trying')$$,
  'CP001', NULL, 'OA-S1-24: nor can a platform_admin who is suspended');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c000000c-0000-4000-8000-00000000000c', 'suspended', 'oops')$$,
  'CP003', NULL, 'OA-S1-24: a suspension needs a reason');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c000000c-0000-4000-8000-00000000000c', 'archived', 'archiving through the wrong door')$$,
  'CP005', NULL, 'OA-S1-24: a status is active or suspended, nothing else');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c0000001-0000-4000-8000-000000000001', 'suspended', 'suspending my own account')$$,
  'CP006', NULL, 'OA-S1-24: nobody suspends themselves, so the last administrator cannot lock everyone out');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-0000000000ff', 'suspended', 'nobody by that id')$$,
  'CP004', NULL, 'OA-S1-24: an id that is nobody is not found');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c000000e-0000-4000-8000-00000000000e', 'suspended', 'suspending an archived person')$$,
  'CP006', NULL, 'OA-S1-24: an archived person is neither suspended nor reactivated');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c0000006-0000-4000-8000-000000000006', 'suspended', 'suspending them again')$$,
  'CP006', NULL, 'OA-S1-24: suspending a person already suspended is refused, so the trail holds no act that did nothing');

select results_eq(
  $$select new_status, sessions_revoked from control_plane.set_user_status(
      'c0000001-0000-4000-8000-000000000001',
      'c000000c-0000-4000-8000-00000000000c',
      'suspended',
      'account reported compromised by the Organization owner, ticket 9211',
      'req-suspend-user')$$,
  $$values ('suspended'::text, 2)$$,
  'OA-S1-24: a platform_admin suspends a person, and is told how many sessions ended');
reset role;

select is(
  (select status from public.users where id = 'c000000c-0000-4000-8000-00000000000c'),
  'suspended', 'OA-S1-24: the person is suspended, so every policy reads them as nobody (OA-S1-15)');
select is(
  (select count(*)::int from public.auth_session where "userId" = 'cp-acc-bystander'),
  0, 'OA-S1-24: and every session they held is ended at once, not when it expires');
select is(
  (select count(*)::int from public.auth_session where "userId" = 'cp-acc-nomfa')
  + (select count(*)::int from public.auth_user where id = 'cp-acc-bystander'),
  2, 'OA-S1-24: while somebody else''s session stays, and their login is kept for a reactivation');
select is(
  (select action || '/' || target_type || '/' || (before_state ->> 'status') || '/'
          || (after_state ->> 'status') || '/' || (after_state ->> 'sessions_revoked')
     from control_plane.audit_records where request_id = 'req-suspend-user'),
  'user.suspended/user/active/suspended/2',
  'OA-S1-24: the record says who was suspended, from what, and how many sessions ended');

set local role ranza_control_plane;
select results_eq(
  $$select new_status, sessions_revoked from control_plane.set_user_status(
      'c0000009-0000-4000-8000-000000000009',
      'c000000c-0000-4000-8000-00000000000c',
      'active',
      'owner confirmed the account is theirs again, ticket 9211',
      'req-reactivate-user')$$,
  $$values ('active'::text, 0)$$,
  'OA-S1-24: another platform_admin reactivates them');
select throws_ok($$select * from control_plane.set_user_status('c0000001-0000-4000-8000-000000000001', 'c000000c-0000-4000-8000-00000000000c', 'active', 'reactivating them twice')$$,
  'CP006', NULL, 'OA-S1-24: and reactivating an active person is refused');
reset role;

select is(
  (select status from public.users where id = 'c000000c-0000-4000-8000-00000000000c'),
  'active', 'OA-S1-24: reactivated, the person reaches again what their memberships give');
select is(
  (select action || '/' || (before_state ->> 'status') || '/' || (after_state ->> 'status')
     from control_plane.audit_records where request_id = 'req-reactivate-user'),
  'user.reactivated/suspended/active', 'OA-S1-24: and that is recorded too');
select is(
  (select count(*)::int from control_plane.audit_records
    where action in ('user.suspended', 'user.reactivated')
      and target_id = 'c000000c-0000-4000-8000-00000000000c'),
  2, 'OA-S1-24: the nine refusals left no record, and the two acts one each');

select * from finish();
rollback;
