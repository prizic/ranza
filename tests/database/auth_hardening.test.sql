-- A suspended person and a suspended Organization are denied (OA-S1-15,
-- migration 20260916015000, ADR 0067).
--
-- Each fixture changes ONE thing about an otherwise fully open case, so a
-- denial has exactly one possible cause: the reach, the commercial gates and the
-- permission are open for all of them, and the only difference between the
-- control and the case is a status column.
--
--   control      Owner A, Organization A operating   -> everything admitted
--   person       Owner S, same Organization, but users.status = suspended
--   archived     a third, users.status = archived
--   organization Owner B, Organization B suspended   -> Property reach, the
--                capability gate and the permission all deny
--   archived org Owner C, Organization C archived
--   pending org  Owner D, Organization D pending     -> still operates
--
-- Each clause of the migration was weakened in turn, as DDL in the same
-- transaction as this suite (its own ROLLBACK undoes it), after printing the
-- definition that changed. The assertions that went red, by number:
--
--   a  `person.status = 'active'` out of app.set_request_context()
--        7, 8, 9, 10, 11, 13, 14: a suspended and an archived person are
--        published as themselves, reach a Property and an Organization, hold
--        the capability and the permission, and their write lands
--   b  the Organization clause out of app.accessible_property_ids()
--        18, 24: a suspended and an archived Organization's Property is reached
--   c  the Organization clause out of gate 1 of app.capability_is_available()
--        20 only. 19 stays green, and that is the finding rather than a gap:
--        app.can_use_capability() also asks gate 4, and (b) already denies it
--        there. The two never diverge for Staff, so 20 is what pins gate 1, and
--        it is the one the Resident path leans on
--   d  the Organization clause out of app.has_organization_permission()
--        21
--   e  the Organization clause out of app.organization_permissions()
--        22
--   f  the allowlist in app.organization_is_operating() widened to every status
--        18, 19, 20, 21, 22, 24: every Organization is operating, so the six
--        denials all fail at once
--   g  the allowlist narrowed to 'active' alone
--        25, 26: an Organization that is pending is denied, which is what
--        "pending operates" asserts, and a proposed decision (OA-S1-22)
begin;
select plan(28);


insert into public.users (id, email, status) values
  ('fa000001-0000-4000-8000-000000000001', 'hardening-a@example.test', 'active'),
  ('fa000001-0000-4000-8000-000000000002', 'hardening-s@example.test', 'suspended'),
  ('fa000001-0000-4000-8000-000000000003', 'hardening-z@example.test', 'archived'),
  ('fa000001-0000-4000-8000-000000000004', 'hardening-b@example.test', 'active'),
  ('fa000001-0000-4000-8000-000000000005', 'hardening-c@example.test', 'active'),
  ('fa000001-0000-4000-8000-000000000006', 'hardening-d@example.test', 'active');

insert into public.organizations (id, name, status) values
  ('fb000001-0000-4000-8000-00000000000a', 'Hardening A', 'active'),
  ('fb000001-0000-4000-8000-00000000000b', 'Hardening B', 'suspended'),
  ('fb000001-0000-4000-8000-00000000000c', 'Hardening C', 'archived'),
  ('fb000001-0000-4000-8000-00000000000d', 'Hardening D', 'pending');

insert into public.properties (id, organization_id, name) values
  ('fc000001-0000-4000-8000-0000000000a1', 'fb000001-0000-4000-8000-00000000000a', 'Hardening A One'),
  ('fc000001-0000-4000-8000-0000000000b1', 'fb000001-0000-4000-8000-00000000000b', 'Hardening B One'),
  ('fc000001-0000-4000-8000-0000000000c1', 'fb000001-0000-4000-8000-00000000000c', 'Hardening C One'),
  ('fc000001-0000-4000-8000-0000000000d1', 'fb000001-0000-4000-8000-00000000000d', 'Hardening D One');

insert into public.subscriptions (organization_id, status)
select id, 'active' from public.organizations
 where id in ('fb000001-0000-4000-8000-00000000000a',
              'fb000001-0000-4000-8000-00000000000b',
              'fb000001-0000-4000-8000-00000000000c',
              'fb000001-0000-4000-8000-00000000000d');

insert into public.entitlements (organization_id, module_key)
select id, 'platform_core' from public.organizations
 where id in ('fb000001-0000-4000-8000-00000000000a',
              'fb000001-0000-4000-8000-00000000000b',
              'fb000001-0000-4000-8000-00000000000c',
              'fb000001-0000-4000-8000-00000000000d');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled)
select id, organization_id, 'configuration', true from public.properties
 where id in ('fc000001-0000-4000-8000-0000000000a1',
              'fc000001-0000-4000-8000-0000000000b1',
              'fc000001-0000-4000-8000-0000000000c1',
              'fc000001-0000-4000-8000-0000000000d1');

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('fb000001-0000-4000-8000-00000000000a', 'fa000001-0000-4000-8000-000000000001', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb000001-0000-4000-8000-00000000000a', 'fa000001-0000-4000-8000-000000000002', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb000001-0000-4000-8000-00000000000a', 'fa000001-0000-4000-8000-000000000003', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb000001-0000-4000-8000-00000000000b', 'fa000001-0000-4000-8000-000000000004', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb000001-0000-4000-8000-00000000000c', 'fa000001-0000-4000-8000-000000000005', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb000001-0000-4000-8000-00000000000d', 'fa000001-0000-4000-8000-000000000006', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide');

set local role ranza_app;

-- ---------------------------------------------------------------------------
-- The control: an active person in an operating Organization
-- ---------------------------------------------------------------------------

select app.set_request_context('fa000001-0000-4000-8000-000000000001');

select is(
  app.current_user_id(), 'fa000001-0000-4000-8000-000000000001'::uuid,
  'OA-S1-15: an active person is published as themselves'
);
select is(
  (select count(*)::int from public.properties), 1,
  'OA-S1-15: an active Owner of an operating Organization reaches its Property'
);
select ok(
  app.can_use_capability('fc000001-0000-4000-8000-0000000000a1', 'platform_core', 'configuration'),
  'OA-S1-15: and holds the capability there, so every denial below is the status and nothing else'
);
select ok(
  app.has_organization_permission('fb000001-0000-4000-8000-00000000000a', 'configuration.manage'),
  'OA-S1-15: and the permission, for the same reason'
);

-- A write, so that a denial is the policy's and not an empty read.
select lives_ok(
  $$update public.properties set name = 'Hardening A One, renamed'
     where id = 'fc000001-0000-4000-8000-0000000000a1'$$,
  'OA-S1-15: the control writes'
);
select is(
  (select name from public.properties
    where id = 'fc000001-0000-4000-8000-0000000000a1'),
  'Hardening A One, renamed',
  'OA-S1-15: and the write landed'
);

-- ---------------------------------------------------------------------------
-- A suspended person
-- ---------------------------------------------------------------------------

select app.set_request_context('fa000001-0000-4000-8000-000000000002');

select is(
  app.current_user_id(), null::uuid,
  'OA-S1-15: a suspended person is published as nobody'
);
select is(
  (select count(*)::int from public.properties), 0,
  'OA-S1-15: a suspended person reaches no Property, though their membership is active'
);
select is(
  (select count(*)::int from public.organizations), 0,
  'OA-S1-15: nor reads their Organization'
);
select ok(
  not app.can_use_capability('fc000001-0000-4000-8000-0000000000a1', 'platform_core', 'configuration'),
  'OA-S1-15: and holds no capability, with the Organization, Subscription, Entitlement and Property all open'
);
select ok(
  not app.has_organization_permission('fb000001-0000-4000-8000-00000000000a', 'configuration.manage'),
  'OA-S1-15: and no permission, an Owner included'
);

select lives_ok(
  $$update public.properties set name = 'written by a suspended person'
     where id = 'fc000001-0000-4000-8000-0000000000a1'$$,
  'OA-S1-15: a suspended person''s write is not an error'
);

-- Read as the control again: the write above must have changed nothing.
select app.set_request_context('fa000001-0000-4000-8000-000000000001');
select is(
  (select name from public.properties
    where id = 'fc000001-0000-4000-8000-0000000000a1'),
  'Hardening A One, renamed',
  'OA-S1-15: and it changed nothing, the policy having no row to offer it'
);

select app.set_request_context('fa000001-0000-4000-8000-000000000003');
select is(
  (select count(*)::int from public.properties), 0,
  'OA-S1-15: an archived person is denied as a suspended one is'
);

-- Null context is still nobody; the setter did not start treating it as a bypass.
select app.set_request_context(null);
select is(
  app.current_user_id(), null::uuid,
  'OA-S1-15: no user at all is still nobody'
);

-- A user the table has never heard of: the same answer, not an error.
select app.set_request_context('fa000001-0000-4000-8000-0000000000ff');
select is(
  app.current_user_id(), null::uuid,
  'OA-S1-15: a user id that names no row is published as nobody'
);

-- ---------------------------------------------------------------------------
-- A suspended Organization
-- ---------------------------------------------------------------------------

select app.set_request_context('fa000001-0000-4000-8000-000000000004');

select is(
  app.current_user_id(), 'fa000001-0000-4000-8000-000000000004'::uuid,
  'OA-S1-15: the Owner of a suspended Organization is still themselves — the person is active'
);
select is(
  (select count(*)::int from public.properties), 0,
  'OA-S1-15: a suspended Organization''s Properties are out of everybody''s reach, its Owner included'
);
select ok(
  not app.can_use_capability('fc000001-0000-4000-8000-0000000000b1', 'platform_core', 'configuration'),
  'OA-S1-15: a suspended Organization holds no capability, with an active Subscription and an open Entitlement'
);
select ok(
  not app.capability_is_available('fc000001-0000-4000-8000-0000000000b1', 'platform_core', 'configuration'),
  'OA-S1-15: gates 1-3 deny it for the Resident path too'
);
select ok(
  not app.has_organization_permission('fb000001-0000-4000-8000-00000000000b', 'configuration.manage'),
  'OA-S1-15: a suspended Organization grants its Owner no permission'
);
select is(
  app.organization_permissions('fb000001-0000-4000-8000-00000000000b'), '{}'::text[],
  'OA-S1-15: and lists none'
);
select is(
  (select count(*)::int from public.organizations), 1,
  'OA-S1-15: but its Owner still reads the Organization, so the page can say why they are locked out'
);

select app.set_request_context('fa000001-0000-4000-8000-000000000005');
select is(
  (select count(*)::int from public.properties), 0,
  'OA-S1-15: an archived Organization is denied as a suspended one is'
);

-- ---------------------------------------------------------------------------
-- pending is not suspended
-- ---------------------------------------------------------------------------

select app.set_request_context('fa000001-0000-4000-8000-000000000006');
select is(
  (select count(*)::int from public.properties), 1,
  'OA-S1-15: an Organization still being set up (pending) operates'
);
select ok(
  app.can_use_capability('fc000001-0000-4000-8000-0000000000d1', 'platform_core', 'configuration'),
  'OA-S1-15: and holds its capability'
);

-- ---------------------------------------------------------------------------
-- Reversal: the denial is the status, so lifting it restores the answer
-- ---------------------------------------------------------------------------

set local role none;
update public.organizations set status = 'active'
 where id = 'fb000001-0000-4000-8000-00000000000b';
update public.users set status = 'active'
 where id = 'fa000001-0000-4000-8000-000000000002';
set local role ranza_app;

select app.set_request_context('fa000001-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.properties), 1,
  'OA-S1-15: an Organization marked active again is reached again'
);
select app.set_request_context('fa000001-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from public.properties), 1,
  'OA-S1-15: a person marked active again is reached again'
);

select * from finish();
rollback;
