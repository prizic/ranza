-- Food and beverage: outlets, menus, recipes, meal plans, orders, the kitchen and
-- settlement (blueprint 5.6, ADR 0077 Proposed, edge-case prefix FB).
--
-- "Nothing sold is ever deleted, a void and a discount carry a reason, a charge to
-- a Folio is the order's own figure or nothing, and a fired line takes its recipe
-- from stock, once."
--
-- Every assertion carries the id of the edge-case row it proves
-- (docs/features/food-and-beverage/edge-cases.csv). Written after the migrations
-- 20260916020500 to 20260916020700, and then each boundary named below was broken,
-- in a rolled-back copy of this file, to see it go red. The line marked
-- SABOTAGE-POINT is where a break is applied: after the fixtures and before the
-- first thing the application role does. The runs are recorded in the ADR.
--
--   a  the permission check removed from app.fnb_void_line
--        red: FB-S5-11 (a waiter voids nothing), FB-S5-04/05/06; the suite then aborts
--        on its next step, because the waiter's void went through
--   b  fnb_orders_final_once_closed dropped
--        red: FB-S8-05 (a voided order is final), FB-S8-11 (the figures cannot be rewritten)
--   c  the reason check removed from app.fnb_apply_discount
--        red: FB-S5-02 (a discount needs a reason)
--   d  the stock movement removed from app.fnb_fire_order
--        red: FB-S6-03/04/05/09/10/11/12, FB-S8-01, FB-S8-08 (a fired line takes its recipe from stock)
--   e  the open-status check removed from the Folio lookup in app.fnb_settle_order
--        red: FB-S9-30 (a closed Folio of a Guest still in house takes nothing); FB-S9-27 stays
--        green, because for a Guest who left the in-house check refuses it as well
--   f  the Stay match removed from the Folio lookup in app.fnb_settle_order
--        red: FB-S9-03 (another Guest's Folio takes nothing), FB-S9-04/05/06/10/11/13/16; the
--        suite then aborts on the next step
--   g  the largest-remainder step removed from app.fnb_apply_discount
--        red: FB-S5-04 (the shares of a discount add up exactly), FB-S5-05
--   h  fnb_meal_consumptions_meal_key dropped
--        red: FB-S10-09 (a meal is included once a day)
--   i  the capability clause removed from policy fnb_orders_read
--        red: FB-S2-08, FB-S2-09, FB-S4-16 (a Property without the capability reads no order)
--   j  fnb_order_lines_never_deleted dropped
--        red: FB-S8-04 (a line is never deleted), FB-S8-09
--
-- Each run was against the lane database with nothing else changed, and the unbroken
-- file passes 150 of 150 there. The counts the suite makes are scoped to its own
-- Organizations, so it holds on a database that already has food and beverage data.
begin;
select plan(150);

-- ---------------------------------------------------------------------------
-- Fixtures. Written as the table owner: ranza_app may not create Properties,
-- Stays or Folios, and nobody but the commands may write the ledger.
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('fb100001-0000-4000-8000-000000000001', 'fb-owner-a@example.test'),
  ('fb100001-0000-4000-8000-000000000002', 'fb-manager-a1@example.test'),
  ('fb100001-0000-4000-8000-000000000003', 'fb-waiter-a@example.test'),
  ('fb100001-0000-4000-8000-000000000004', 'fb-cook-a@example.test'),
  ('fb100001-0000-4000-8000-000000000005', 'fb-viewer-a@example.test'),
  ('fb100001-0000-4000-8000-000000000006', 'fb-frontdesk-a@example.test'),
  ('fb100001-0000-4000-8000-000000000007', 'fb-owner-b@example.test'),
  ('fb100001-0000-4000-8000-000000000008', 'fb-owner-c@example.test'),
  ('fb100001-0000-4000-8000-000000000009', 'fb-manager-a2@example.test');

insert into public.organizations (id, name, status) values
  ('fb200002-0000-4000-8000-000000000001', 'FB Org A', 'active'),
  ('fb200002-0000-4000-8000-000000000002', 'FB Org B', 'active'),
  ('fb200002-0000-4000-8000-000000000003', 'FB Org C, no entitlement', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'FB A1 full', 'TRY'),
  ('fb400004-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'FB A2 no stock', 'TRY'),
  ('fb400004-0000-4000-8000-000000000003', 'fb200002-0000-4000-8000-000000000001', 'FB A3 capability off', 'TRY'),
  ('fb400004-0000-4000-8000-000000000011', 'fb200002-0000-4000-8000-000000000002', 'FB B1', 'TRY'),
  ('fb400004-0000-4000-8000-000000000021', 'fb200002-0000-4000-8000-000000000003', 'FB C1', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('fb200002-0000-4000-8000-000000000001', 'active'),
  ('fb200002-0000-4000-8000-000000000002', 'active'),
  ('fb200002-0000-4000-8000-000000000003', 'active');

insert into public.entitlements (organization_id, module_key) values
  ('fb200002-0000-4000-8000-000000000001', 'food_and_beverage'),
  ('fb200002-0000-4000-8000-000000000001', 'inventory'),
  ('fb200002-0000-4000-8000-000000000001', 'billing_folios'),
  ('fb200002-0000-4000-8000-000000000002', 'food_and_beverage'),
  ('fb200002-0000-4000-8000-000000000002', 'inventory');

-- Property A2 keeps no stock and A3 has switched food and beverage off. Organization
-- C holds the capability but never bought the entitlement: gate two alone keeps it out.
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'food_and_beverage', true),
  ('fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'inventory', true),
  ('fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'finance', true),
  ('fb400004-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'food_and_beverage', true),
  ('fb400004-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'inventory', false),
  ('fb400004-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'finance', true),
  ('fb400004-0000-4000-8000-000000000003', 'fb200002-0000-4000-8000-000000000001', 'food_and_beverage', false),
  ('fb400004-0000-4000-8000-000000000011', 'fb200002-0000-4000-8000-000000000002', 'food_and_beverage', true),
  ('fb400004-0000-4000-8000-000000000011', 'fb200002-0000-4000-8000-000000000002', 'inventory', true),
  ('fb400004-0000-4000-8000-000000000021', 'fb200002-0000-4000-8000-000000000003', 'food_and_beverage', true);

insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
  ('fb200002-0000-4000-8000-000000000001', 'waiter', 'fb200002-0000-4000-8000-000000000001', 'Waiter',
   array['fnb.take_orders']),
  ('fb200002-0000-4000-8000-000000000001', 'cook', 'fb200002-0000-4000-8000-000000000001', 'Cook',
   array['fnb.kitchen']),
  ('fb200002-0000-4000-8000-000000000001', 'fnb_viewer', 'fb200002-0000-4000-8000-000000000001', 'Viewer',
   array['fnb.view']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000001',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000002',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000003',
   'waiter', 'fb200002-0000-4000-8000-000000000001', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000004',
   'cook', 'fb200002-0000-4000-8000-000000000001', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000005',
   'fnb_viewer', 'fb200002-0000-4000-8000-000000000001', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000006',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000002', 'fb100001-0000-4000-8000-000000000007',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000003', 'fb100001-0000-4000-8000-000000000008',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('fb200002-0000-4000-8000-000000000001', 'fb100001-0000-4000-8000-000000000009',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001',
   'fb100001-0000-4000-8000-000000000002'),
  ('fb400004-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001',
   'fb100001-0000-4000-8000-000000000009');

insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('fb500005-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'R101', 'room', 2),
  ('fb500005-0000-4000-8000-000000000002', 'fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'R102', 'room', 2),
  ('fb500005-0000-4000-8000-000000000003', 'fb400004-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'R103', 'room', 2),
  ('fb500005-0000-4000-8000-000000000004', 'fb400004-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'R201', 'room', 2),
  ('fb500005-0000-4000-8000-000000000005', 'fb400004-0000-4000-8000-000000000011', 'fb200002-0000-4000-8000-000000000002', 'B101', 'room', 2);

-- Four Guests in house at A1, A2 and B1: S1 pays by Folio, S2's Folio is in euros,
-- S3 will leave, S4 is at the Property that keeps no stock.
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, stay_type, status, starts_on, ends_on) values
  ('fb600006-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb500005-0000-4000-8000-000000000001', 'guest', 'in_house', app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 5),
  ('fb600006-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb500005-0000-4000-8000-000000000002', 'guest', 'in_house', app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 5),
  ('fb600006-0000-4000-8000-000000000003', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb500005-0000-4000-8000-000000000003', 'guest', 'in_house', app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 5),
  ('fb600006-0000-4000-8000-000000000004', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000002', 'fb500005-0000-4000-8000-000000000004', 'guest', 'in_house', app.property_today('fb400004-0000-4000-8000-000000000002'), app.property_today('fb400004-0000-4000-8000-000000000002') + 5),
  ('fb600006-0000-4000-8000-000000000011', 'fb200002-0000-4000-8000-000000000002', 'fb400004-0000-4000-8000-000000000011', 'fb500005-0000-4000-8000-000000000005', 'guest', 'in_house', app.property_today('fb400004-0000-4000-8000-000000000011'), app.property_today('fb400004-0000-4000-8000-000000000011') + 5);

insert into public.folios (id, organization_id, property_id, stay_id, currency, status) values
  ('fb700007-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb600006-0000-4000-8000-000000000001', 'TRY', 'open'),
  ('fb700007-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb600006-0000-4000-8000-000000000002', 'EUR', 'open'),
  ('fb700007-0000-4000-8000-000000000003', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'fb600006-0000-4000-8000-000000000003', 'TRY', 'open'),
  ('fb700007-0000-4000-8000-000000000004', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000002', 'fb600006-0000-4000-8000-000000000004', 'TRY', 'open'),
  ('fb700007-0000-4000-8000-000000000011', 'fb200002-0000-4000-8000-000000000002', 'fb400004-0000-4000-8000-000000000011', 'fb600006-0000-4000-8000-000000000011', 'TRY', 'open');

-- KDV10 is added on top; KDV10I is already inside the price; ROOM10 taxes room
-- nights and may not tax a meal; OFF10 was switched off.
insert into public.property_tax_rules
  (id, organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category, is_active) values
  ('fb800008-0000-4000-8000-000000000001', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'KDV10', 'KDV 10%', 'vat', 1000, false, 'all', true),
  ('fb800008-0000-4000-8000-000000000002', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'KDV10I', 'KDV 10% inclusive', 'vat', 1000, true, 'incidental', true),
  ('fb800008-0000-4000-8000-000000000003', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'ROOM10', 'Room tax', 'accommodation_tax', 1000, false, 'room', true),
  ('fb800008-0000-4000-8000-000000000004', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001', 'OFF10', 'Switched off', 'vat', 1000, false, 'all', false),
  ('fb800008-0000-4000-8000-000000000005', 'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000002', 'KDV10', 'KDV 10% at A2', 'vat', 1000, false, 'all', true);

-- The ids the commands return, readable to whichever role is speaking.
create temp table ids (k text primary key, id uuid not null);
grant select, insert on ids to public;

-- Stock: a kitchen at A1 holding ten kilos of flour and two of cheese, bought and
-- received as the Owner. A location at B1 is another Organization's.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');
insert into ids values
  ('kitchen', app.inventory_create_location(
     'fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001',
     'KITCHEN', 'Kitchen', 'kitchen')),
  ('flour', app.inventory_create_item(
     'fb200002-0000-4000-8000-000000000001', 'FLOUR', 'Flour', 'dry goods', 'kg', 0, 300, 'TRY')),
  ('cheese', app.inventory_create_item(
     'fb200002-0000-4000-8000-000000000001', 'CHEESE', 'Cheese', 'dairy', 'kg', 0, 900, 'TRY'));
insert into ids values
  ('receipt-flour', app.inventory_post_movement(
     'fb400004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
     (select id from ids where k = 'kitchen'), 'receipt', 10000, 300, 'Delivery of flour')),
  ('receipt-cheese', app.inventory_post_movement(
     'fb400004-0000-4000-8000-000000000001', (select id from ids where k = 'cheese'),
     (select id from ids where k = 'kitchen'), 'receipt', 2000, 900, 'Delivery of cheese'));

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000007');
insert into ids values
  ('b-location', app.inventory_create_location(
     'fb200002-0000-4000-8000-000000000002', 'fb400004-0000-4000-8000-000000000011',
     'KITCHEN', 'B kitchen', 'kitchen')),
  ('b-item', app.inventory_create_item(
     'fb200002-0000-4000-8000-000000000002', 'SUGAR', 'Sugar', 'dry goods', 'kg', 0, 100, 'TRY'));

reset role;

-- SABOTAGE-POINT

-- ---------------------------------------------------------------------------
-- 1. What the schema is: select-only, forced row level security, five permissions
-- ---------------------------------------------------------------------------

select is_empty(
  $$select a.privilege_type || ' ' || c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) a
     where n.nspname = 'public' and c.relname like 'fnb\_%'
       and a.grantee = 'ranza_app'::regrole
       and a.privilege_type <> 'SELECT'$$,
  'FB-S1-01: ranza_app holds SELECT on the food and beverage tables and nothing else');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname like 'fnb\_%' and c.relkind = 'r'
      and c.relrowsecurity and c.relforcerowsecurity),
  9,
  'FB-S1-02: all nine tables enable and force row level security');

select is(
  (select array_agg(key order by key) from public.staff_permissions where module_key = 'food_and_beverage'),
  array['fnb.kitchen', 'fnb.manage', 'fnb.take_orders', 'fnb.view', 'fnb.void_or_discount'],
  'FB-S1-03: food and beverage has five permissions of its own');

select is(
  (select array_agg(key order by key) from public.staff_roles r
    where r.organization_id is null
      and r.permissions @> array['fnb.view', 'fnb.take_orders', 'fnb.kitchen', 'fnb.manage', 'fnb.void_or_discount']),
  array['manager', 'owner'],
  'FB-S1-04: the shipped Owner and Manager hold all five');

select is(
  (select count(*)::int from public.staff_roles r
    where r.organization_id is null and r.key not in ('owner', 'manager')
      and exists (select 1 from unnest(r.permissions) p where p like 'fnb.%')),
  0,
  'FB-S1-05: no other shipped role holds one');

-- ---------------------------------------------------------------------------
-- 2. The five gates, and one answer for all of them
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000001', 'REST', 'Restaurant', 'restaurant')$$,
  '42501', 'that cannot be done here',
  'FB-S2-01: a waiter, who holds fnb.take_orders and not fnb.manage, creates no outlet');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000007');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000001', 'REST', 'Restaurant', 'restaurant')$$,
  '42501', 'that cannot be done here',
  'FB-S2-02: another Organization''s Owner creates no outlet at this Property');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000008');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000021', 'REST', 'Restaurant', 'restaurant')$$,
  '42501', 'that cannot be done here',
  'FB-S2-03: an Organization that never bought food and beverage creates no outlet');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000003', 'REST', 'Restaurant', 'restaurant')$$,
  '42501', 'that cannot be done here',
  'FB-S2-04: a Property that switched food and beverage off creates no outlet, even for the Owner');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000002', 'REST', 'Restaurant', 'restaurant')$$,
  '42501', 'that cannot be done here',
  'FB-S2-05: a Manager assigned to one Property creates nothing at another');

reset role;
set local role ranza_app;
select app.set_request_context(null);

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000001', 'REST', 'Restaurant', 'restaurant')$$,
  '42501', 'that cannot be done here',
  'FB-S2-06: nobody in particular, a request with no acting Staff Member, creates nothing');

-- ---------------------------------------------------------------------------
-- 3. Configuration, as the Owner
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

insert into ids values
  ('rest', app.fnb_create_outlet(
     'fb400004-0000-4000-8000-000000000001', ' rest ', 'Restaurant', 'restaurant',
     (select id from ids where k = 'kitchen'))),
  ('room', app.fnb_create_outlet(
     'fb400004-0000-4000-8000-000000000001', 'ROOM', 'Room service', 'room_service')),
  ('minibar', app.fnb_create_outlet(
     'fb400004-0000-4000-8000-000000000001', 'MINI', 'Minibar', 'minibar')),
  ('hall', app.fnb_create_outlet(
     'fb400004-0000-4000-8000-000000000001', 'HALL', 'Dining hall', 'dining_hall')),
  ('a2-rest', app.fnb_create_outlet(
     'fb400004-0000-4000-8000-000000000002', 'REST', 'A2 restaurant', 'restaurant'));

select is(
  (select code || ' ' || currency from public.fnb_outlets where id = (select id from ids where k = 'rest')),
  'REST TRY',
  'FB-S3-01: an outlet code is kept in upper case and its currency is its Property''s');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000001', 'REST', 'Again', 'bar')$$,
  '23505', null,
  'FB-S3-02: a code is used once per Property');

select throws_ok(
  format($$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000001', 'BAR', 'Bar', 'bar', %L)$$,
         (select id from ids where k = 'b-location')),
  'RZN05', 'that stock location is not an active one of this Property',
  'FB-S3-03: an outlet draws on its own Property''s stock location, not another Organization''s');

select throws_ok(
  $$select app.fnb_create_outlet('fb400004-0000-4000-8000-000000000002', 'BAR', 'Bar', 'bar',
      (select id from ids where k = 'kitchen'))$$,
  'RZN05', null,
  'FB-S3-04: nor one at a Property that keeps no stock');

insert into ids values
  ('pizza', app.fnb_create_menu_item(
     (select id from ids where k = 'rest'), 'PIZZA', 'Margherita', 'main', 10000,
     'fb800008-0000-4000-8000-000000000001', 0, true, 'hot')),
  ('lemonade', app.fnb_create_menu_item(
     (select id from ids where k = 'rest'), 'LEMON', 'Lemonade', 'beverage', 2000,
     'fb800008-0000-4000-8000-000000000002', 0, false, 'bar')),
  ('water', app.fnb_create_menu_item(
     (select id from ids where k = 'rest'), 'WATER', 'Water', 'beverage', 500)),
  ('cola', app.fnb_create_menu_item(
     (select id from ids where k = 'rest'), 'COLA', 'Cola', 'beverage', 1000, null, 1800, true, 'bar')),
  ('room-tea', app.fnb_create_menu_item(
     (select id from ids where k = 'room'), 'TEA', 'Tea', 'beverage', 800, null, 0, true, 'bar')),
  ('minibar-nuts', app.fnb_create_menu_item(
     (select id from ids where k = 'minibar'), 'NUTS', 'Minibar nuts', 'minibar', 3000)),
  ('breakfast', app.fnb_create_menu_item(
     (select id from ids where k = 'hall'), 'BKFT', 'Breakfast buffet', 'meal_plan', 0)),
  ('a2-soup', app.fnb_create_menu_item(
     (select id from ids where k = 'a2-rest'), 'SOUP', 'Soup', 'main', 4000, null, 0, true, 'hot'));

select is(
  (select tax_bps::text || ' ' || tax_inclusive::text from public.fnb_menu_items
    where id = (select id from ids where k = 'lemonade')),
  '1000 true',
  'FB-S3-05: an item that names a tax rule takes the rule''s rate and its inclusive flag, not the ones passed');

select throws_ok(
  $$select app.fnb_create_menu_item((select id from ids where k = 'rest'), 'X1', 'X', 'main', 100,
      'fb800008-0000-4000-8000-000000000003')$$,
  'RZN01', 'that tax rule cannot tax a sale at this Property',
  'FB-S3-06: a tax rule for room nights cannot tax a meal');

select throws_ok(
  $$select app.fnb_create_menu_item((select id from ids where k = 'rest'), 'X2', 'X', 'main', 100,
      'fb800008-0000-4000-8000-000000000004')$$,
  'RZN01', null,
  'FB-S3-07: nor can a rule that was switched off');

select throws_ok(
  $$select app.fnb_create_menu_item((select id from ids where k = 'rest'), 'X3', 'X', 'main', 100,
      'fb800008-0000-4000-8000-000000000005')$$,
  'RZN01', null,
  'FB-S3-08: nor another Property''s rule');

select throws_ok(
  $$select app.fnb_create_menu_item((select id from ids where k = 'rest'), 'X4', 'X', 'main', -1)$$,
  '23514', null,
  'FB-S3-09: a price is not negative');

insert into ids values
  ('cheese-mod', app.fnb_create_modifier((select id from ids where k = 'pizza'), 'Extra cheese', 1500)),
  ('no-onion', app.fnb_create_modifier((select id from ids where k = 'pizza'), 'No onion', 0)),
  ('tea-mod', app.fnb_create_modifier((select id from ids where k = 'room-tea'), 'Lemon', 0));

select app.fnb_set_recipe_line(
  (select id from ids where k = 'pizza'), (select id from ids where k = 'flour'), 250);
select app.fnb_set_recipe_line(
  (select id from ids where k = 'pizza'), (select id from ids where k = 'cheese'), 120);
select app.fnb_set_recipe_line(
  (select id from ids where k = 'pizza'), (select id from ids where k = 'cheese'), 150);

select is(
  (select qty_milli from public.fnb_recipes
    where menu_item_id = (select id from ids where k = 'pizza')
      and inventory_item_id = (select id from ids where k = 'cheese')),
  150::bigint,
  'FB-S3-10: setting a recipe line twice replaces the quantity, it does not add a second row');

select throws_ok(
  format($$select app.fnb_set_recipe_line(%L, %L, 100)$$,
         (select id from ids where k = 'pizza'), (select id from ids where k = 'b-item')),
  'RZN05', 'that stock item is not an active one of this Organization',
  'FB-S3-11: a recipe names this Organization''s stock, not another''s');

select throws_ok(
  format($$select app.fnb_set_recipe_line(%L, %L, 0)$$,
         (select id from ids where k = 'pizza'), (select id from ids where k = 'flour')),
  '23514', null,
  'FB-S3-12: a recipe line draws something');

select throws_ok(
  format($$select app.fnb_set_recipe_line(%L, %L, 100)$$,
         (select id from ids where k = 'a2-soup'), (select id from ids where k = 'flour')),
  'RZN05', 'this Property does not keep stock',
  'FB-S3-13: a Property that keeps no stock has no recipes');

reset role;

select throws_ok(
  $$update public.fnb_menu_items set sku = 'CHANGED' where id = (select id from ids where k = 'pizza')$$,
  '42501', 'fnb_menu_items keeps its sku',
  'FB-S3-14: an item keeps its SKU, whoever updates it, the table owner included');

select throws_ok(
  $$delete from public.fnb_outlets where id = (select id from ids where k = 'rest')$$,
  '42501', 'food and beverage records are retired, voided or answered, never deleted',
  'FB-S3-15: an outlet is retired, never deleted');

-- Rows at a Property that switched food and beverage off, and at an Organization
-- that never bought it, are there (written as the table owner) and are not read.
insert into public.fnb_outlets (organization_id, property_id, code, name, outlet_type) values
  ('fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000003', 'OFF', 'Switched off', 'bar'),
  ('fb200002-0000-4000-8000-000000000003', 'fb400004-0000-4000-8000-000000000021', 'OFF', 'Never bought', 'bar');

insert into public.fnb_orders
  (organization_id, property_id, outlet_id, order_number, service_context, currency, opened_by)
select outlet.organization_id, outlet.property_id, outlet.id, 'OFF-00001', 'takeaway',
       outlet.currency, 'fb100001-0000-4000-8000-000000000001'
  from public.fnb_outlets as outlet
 where outlet.code = 'OFF';

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

select is(
  (select string_agg(code, ',' order by code) from public.fnb_outlets),
  'HALL,MINI,REST,REST,ROOM',
  'FB-S2-07: the Owner reads the outlets of the Properties that sell, and not the one that switched food and beverage off');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000008');

select is(
  (select count(*)::int from public.fnb_outlets) + (select count(*)::int from public.fnb_orders),
  0,
  'FB-S2-08: an Organization that never bought it reads no outlet and no order of its own, though the capability is on');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

select is(
  (select count(*)::int from public.fnb_orders),
  0,
  'FB-S2-09: nor does the Owner read an order at a Property that switched food and beverage off');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000006');

select is(
  (select count(*)::int from public.fnb_outlets) + (select count(*)::int from public.fnb_menu_items),
  0,
  'FB-S2-10: the front desk, which holds no food and beverage permission, reads nothing of it');

reset role;

-- ---------------------------------------------------------------------------
-- 4. Orders, lines and the exact figure
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

insert into ids values
  ('o1', app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T1', null, null, 'open-key-0001'));

select is(
  (select order_number from public.fnb_orders where id = (select id from ids where k = 'o1')),
  'REST-00001',
  'FB-S4-01: an order is numbered by its outlet, in order');

select is(
  app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T1', null, null, 'open-key-0001'),
  (select id from ids where k = 'o1'),
  'FB-S4-02: a double press on open is one order');

select throws_ok(
  $$select app.fnb_open_order((select id from ids where k = 'hall'), 'table', 'T1', null, null, 'open-key-0001')$$,
  'RZN09', 'that idempotency key was used for a different order',
  'FB-S4-03: the same key for another outlet is refused');

select throws_ok(
  $$select app.fnb_open_order((select id from ids where k = 'room'), 'room_service', null, null, null)$$,
  '23514', null,
  'FB-S4-04: a room service order names the Guest it is for');

select throws_ok(
  $$select app.fnb_open_order((select id from ids where k = 'room'), 'room_service', null,
      'fb600006-0000-4000-8000-000000000011')$$,
  'RZN01', 'an order is charged to a Guest who is in house',
  'FB-S4-05: nor a Guest of another Organization''s Property');

select throws_ok(
  $$select app.fnb_open_order((select id from ids where k = 'hall'), 'meal_plan', null,
      'fb600006-0000-4000-8000-000000000001')$$,
  'RZN01', 'a meal plan order names its meal',
  'FB-S4-06: a meal plan order names its meal');

insert into ids values
  ('l-pizza', app.fnb_add_line((select id from ids where k = 'o1'), (select id from ids where k = 'pizza'), 2,
     array[(select id from ids where k = 'cheese-mod')], '  well done ')),
  ('l-lemon', app.fnb_add_line((select id from ids where k = 'o1'), (select id from ids where k = 'lemonade'), 1));

select is(
  (select quantity::text || ' ' || unit_price_minor::text || ' ' || modifiers_delta_minor::text
          || ' ' || line_total_minor::text || ' ' || tax_minor::text || ' ' || notes
     from public.fnb_order_lines where id = (select id from ids where k = 'l-pizza')),
  '2 10000 1500 23000 2300 well done',
  'FB-S4-07: a line is portions times the price and its modifiers, with the tax added on top');

select is(
  (select tax_minor from public.fnb_order_lines where id = (select id from ids where k = 'l-lemon')),
  182::bigint,
  'FB-S4-08: an inclusive price holds its tax, rounded half up on the integers');

select is(
  (select subtotal_minor::text || ' ' || tax_minor::text || ' ' || total_minor::text
     from public.fnb_orders where id = (select id from ids where k = 'o1')),
  '25000 2482 27300',
  'FB-S4-09: the order is the sum of its lines, and only the tax added on top raises the total');

reset role;
update public.fnb_menu_items set unit_price_minor = 99999
 where id = (select id from ids where k = 'pizza');
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select is(
  (select unit_price_minor from public.fnb_order_lines where id = (select id from ids where k = 'l-pizza')),
  10000::bigint,
  'FB-S4-10: a later price never rewrites a line that was sold');

reset role;
update public.fnb_menu_items set unit_price_minor = 10000
 where id = (select id from ids where k = 'pizza');
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  format($$select app.fnb_add_line(%L, %L, 1, array[%L]::uuid[])$$,
         (select id from ids where k = 'o1'), (select id from ids where k = 'pizza'),
         (select id from ids where k = 'tea-mod')),
  'RZN10', null,
  'FB-S4-11: a modifier is one of the item''s own');

select throws_ok(
  format($$select app.fnb_add_line(%L, %L, 1)$$,
         (select id from ids where k = 'o1'), (select id from ids where k = 'room-tea')),
  'RZN10', 'that item cannot be ordered here',
  'FB-S4-12: an item of another outlet cannot be added');

select throws_ok(
  format($$select app.fnb_add_line(%L, %L, 1)$$,
         (select id from ids where k = 'o1'), (select id from ids where k = 'breakfast')),
  'RZN10', null,
  'FB-S4-13: a meal of a plan is ordered on a meal plan order, never on a table');

select throws_ok(
  format($$select app.fnb_add_line(%L, %L, 1000)$$,
         (select id from ids where k = 'o1'), (select id from ids where k = 'water')),
  'RZN01', null,
  'FB-S4-14: a line is one to nine hundred and ninety-nine portions');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000005');

select throws_ok(
  $$select app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T9')$$,
  '42501', 'that cannot be done here',
  'FB-S4-15: a viewer reads the floor and takes no order');

select is(
  (select count(*)::int from public.fnb_orders),
  1,
  'FB-S4-16: but reads the order that is there');

-- ---------------------------------------------------------------------------
-- 5. Discounts and voids: a reason, a permission, and the shares add up
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

insert into ids values
  ('o2', app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T2'));
insert into ids values
  ('o2-pizza', app.fnb_add_line((select id from ids where k = 'o2'), (select id from ids where k = 'pizza'), 1)),
  ('o2-water', app.fnb_add_line((select id from ids where k = 'o2'), (select id from ids where k = 'water'), 1)),
  ('o2-lemon', app.fnb_add_line((select id from ids where k = 'o2'), (select id from ids where k = 'lemonade'), 1));

select throws_ok(
  $$select app.fnb_apply_discount((select id from ids where k = 'o2'), 1001, 'regular guest')$$,
  '42501', 'that cannot be done here',
  'FB-S5-01: a waiter discounts nothing');

select throws_ok(
  $$select app.fnb_void_line((select id from ids where k = 'o2-water'), 'dropped on the floor')$$,
  '42501', 'that cannot be done here',
  'FB-S5-11: and voids nothing');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.fnb_apply_discount((select id from ids where k = 'o2'), 1001, '  ')$$,
  'RZN02', 'a reason of three to five hundred characters is required',
  'FB-S5-02: a discount needs a reason');

select throws_ok(
  $$select app.fnb_void_line((select id from ids where k = 'o2-water'), null)$$,
  'RZN02', null,
  'FB-S5-03: and so does a void');

select throws_ok(
  $$select app.fnb_apply_discount((select id from ids where k = 'o2'), 12501, 'too generous')$$,
  'RZN01', 'a discount is no more than what the order comes to',
  'FB-S5-12: a discount is no more than the order comes to');

select app.fnb_apply_discount((select id from ids where k = 'o2'), 1001, 'Regular guest, manager''s offer');

select is(
  (select string_agg(discount_minor::text, ',' order by line_total_minor desc)
     from public.fnb_order_lines where order_id = (select id from ids where k = 'o2')),
  '801,160,40',
  'FB-S5-04: the shares of a discount add up exactly, the odd minor unit going to the largest remainder');

select is(
  (select subtotal_minor::text || ' ' || discount_minor::text || ' ' || tax_minor::text || ' ' || total_minor::text
          || ' ' || discount_reason
     from public.fnb_orders where id = (select id from ids where k = 'o2')),
  '12500 1001 1087 12419 Regular guest, manager''s offer',
  'FB-S5-05: the order carries the discount, its reason, and tax recomputed on what is charged');

select app.fnb_apply_discount((select id from ids where k = 'o2'), 0, 'Offer withdrawn');

select is(
  (select discount_minor::text || ' ' || coalesce(discount_reason, 'none') || ' ' || total_minor::text
     from public.fnb_orders where id = (select id from ids where k = 'o2')),
  '0 none 13500',
  'FB-S5-06: applying zero takes the discount off, and the order is whole again');

select is(
  (select count(*)::int from audit.records
    where subject_id = (select id from ids where k = 'o2') and action = 'fnb.discount_applied'
      and reason in ('Regular guest, manager''s offer', 'Offer withdrawn')),
  2,
  'FB-S5-07: both applications are on the record, with their reasons, though the figure was replaced');

select app.fnb_void_line((select id from ids where k = 'o2-water'), 'Dropped on the floor');

select is(
  (select kot_status || ' ' || void_reason || ' ' || (voided_by is not null)::text
     from public.fnb_order_lines where id = (select id from ids where k = 'o2-water')),
  'voided Dropped on the floor true',
  'FB-S5-08: a voided line stays, with its reason and who voided it');

select is(
  (select subtotal_minor::text || ' ' || total_minor::text from public.fnb_orders
    where id = (select id from ids where k = 'o2')),
  '12000 13000',
  'FB-S5-09: and it leaves the bill');

select throws_ok(
  $$select app.fnb_void_line((select id from ids where k = 'o2-water'), 'again, by mistake')$$,
  'RZN04', 'that line is already voided',
  'FB-S5-10: a voided line is voided once');

reset role;

select throws_ok(
  $$delete from public.fnb_order_lines where id = (select id from ids where k = 'o2-water')$$,
  '42501', 'food and beverage records are retired, voided or answered, never deleted',
  'FB-S8-04: a line is never deleted, by anyone');

select throws_ok(
  $$update public.fnb_order_lines set kot_status = 'pending' where id = (select id from ids where k = 'o2-water')$$,
  'RZN04', 'a line moves forward in the kitchen and a voided line stays voided',
  'FB-S8-09: a voided line cannot be brought back');

-- ---------------------------------------------------------------------------
-- 6. Firing: the kitchen sees it and the recipe leaves stock, or neither
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

-- ---------------------------------------------------------------------------
-- 6. Firing: the kitchen sees it and the recipe leaves stock, or neither
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select is(
  app.fnb_fire_order((select id from ids where k = 'o1')),
  2,
  'FB-S6-01: firing sends every pending line to the kitchen');

select is(
  (select status || ' ' || (select string_agg(kot_status, ',' order by item_name)
                              from public.fnb_order_lines where order_id = placed.id)
     from public.fnb_orders as placed where id = (select id from ids where k = 'o1')),
  'sent_to_kitchen fired,fired',
  'FB-S6-02: and the order is with the kitchen');

reset role;

select is(
  (select string_agg(item.sku || ' ' || movement.movement_type || ' ' || movement.delta_milli::text
                     || ' ' || movement.reference_type, ', ' order by item.sku)
     from inventory.movements as movement
     join inventory.items as item on item.id = movement.item_id
    where movement.reference_id = (select id from ids where k = 'l-pizza')),
  'CHEESE issue -300 fnb_order_line, FLOUR issue -500 fnb_order_line',
  'FB-S6-03: a fired line takes its recipe from stock, two portions at 250 and 150 milli-units each');

select is(
  (select string_agg(item.sku || ' ' || stock.on_hand_milli::text, ', ' order by item.sku)
     from (select item_id, sum(delta_milli) as on_hand_milli from inventory.movements
            where location_id = (select id from ids where k = 'kitchen') group by item_id) as stock
     join inventory.items as item on item.id = stock.item_id),
  'CHEESE 1700, FLOUR 9500',
  'FB-S6-04: and the kitchen holds that much less');

select is(
  (select movement.idempotency_key = 'fnb_order_line:' || (select id from ids where k = 'l-pizza')::text
                                     || ':' || (select id from ids where k = 'flour')::text
          and movement.recorded_by = 'fb100001-0000-4000-8000-000000000003'
     from inventory.movements as movement
    where movement.reference_id = (select id from ids where k = 'l-pizza')
      and movement.item_id = (select id from ids where k = 'flour')),
  true,
  'FB-S6-05: the issue is under a key made of the line and the ingredient, and is the waiter''s');

select is(
  (select recipe_deducted::text from public.fnb_order_lines where id = (select id from ids where k = 'l-pizza'))
  || ' ' ||
  (select recipe_deducted::text from public.fnb_order_lines where id = (select id from ids where k = 'l-lemon')),
  'true false',
  'FB-S6-06: a line records that its recipe was taken, and a line with no recipe takes nothing');

select is(
  (select count(*)::int from audit.records
    where action = 'inventory.movement_posted'
      and actor_id = 'fb100001-0000-4000-8000-000000000003'
      and reason like 'Order REST-00001: 2 x Margherita'),
  2,
  'FB-S6-07: the stock ledger''s own audit trail names the order, so stock is explained where it is read');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_fire_order((select id from ids where k = 'o1'))$$,
  'RZN07', 'there is nothing on that order to fire',
  'FB-S6-08: an order is fired once; there is nothing left to send');

reset role;

select is(
  (select count(*)::int from inventory.movements
    where reference_type = 'fnb_order_line' and organization_id::text like 'fb200002-%'),
  2,
  'FB-S6-09: and the second attempt took nothing more from stock');

-- Too many pizzas for the flour on the shelf: the ledger refuses, and so does the firing.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o4', app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T4'));
insert into ids values ('o4-pizza', app.fnb_add_line((select id from ids where k = 'o4'), (select id from ids where k = 'pizza'), 80));

select throws_ok(
  $$select app.fnb_fire_order((select id from ids where k = 'o4'))$$,
  'RZI01', 'there is not enough stock at that location',
  'FB-S6-10: not enough flour refuses the whole firing, with the ledger''s own answer');

reset role;

select is(
  (select kot_status || ' ' || recipe_deducted::text from public.fnb_order_lines where id = (select id from ids where k = 'o4-pizza'))
  || ' ' || (select status from public.fnb_orders where id = (select id from ids where k = 'o4'))
  || ' ' || (select count(*)::text from inventory.movements
                    where reference_type = 'fnb_order_line' and organization_id::text like 'fb200002-%'),
  'pending false open 2',
  'FB-S6-11: and nothing was fired, marked or taken: the firing is one act');

-- A line whose issue was already written (a retry after a crash) is not taken twice.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o5', app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T5'));
insert into ids values ('o5-pizza', app.fnb_add_line((select id from ids where k = 'o5'), (select id from ids where k = 'pizza'), 1));
reset role;
insert into inventory.movements
  (organization_id, scope_id, item_id, location_id, movement_type, delta_milli, unit_cost_minor,
   currency, reason, reference_type, reference_id, idempotency_key, recorded_by)
values
  ('fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001',
   (select id from ids where k = 'flour'), (select id from ids where k = 'kitchen'), 'issue', -250, 300,
   'TRY', 'Written before the crash', 'fnb_order_line', (select id from ids where k = 'o5-pizza'),
   'fnb_order_line:' || (select id from ids where k = 'o5-pizza')::text || ':' || (select id from ids where k = 'flour')::text,
   'fb100001-0000-4000-8000-000000000003');
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
select app.fnb_fire_order((select id from ids where k = 'o5'));
reset role;

select is(
  (select string_agg(sku || ' ' || n::text, ', ' order by sku)
     from (select item.sku, count(*) as n
             from inventory.movements as movement join inventory.items as item on item.id = movement.item_id
            where movement.reference_id = (select id from ids where k = 'o5-pizza')
            group by item.sku) as per_item),
  'CHEESE 1, FLOUR 1',
  'FB-S6-12: a line whose flour issue was already written takes the flour no second time and the cheese once');

-- A Property that keeps no stock fires without touching it, and says so.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000009');
insert into ids values ('a2-order', app.fnb_open_order((select id from ids where k = 'a2-rest'), 'table', 'T1'));
insert into ids values ('a2-line', app.fnb_add_line((select id from ids where k = 'a2-order'), (select id from ids where k = 'a2-soup'), 1));
select app.fnb_fire_order((select id from ids where k = 'a2-order'));
reset role;

select is(
  (select context ->> 'stockTracked' from audit.records
    where subject_id = (select id from ids where k = 'a2-order') and action = 'fnb.order_fired'),
  'false',
  'FB-S6-13: a Property with no stock fires, takes nothing, and the record says stock was not tracked');

-- A stock item that was retired refuses the firing.
update inventory.items set is_active = false where id = (select id from ids where k = 'cheese');
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o3', app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T3'));
insert into ids values ('o3-pizza', app.fnb_add_line((select id from ids where k = 'o3'), (select id from ids where k = 'pizza'), 1));

select throws_ok(
  $$select app.fnb_fire_order((select id from ids where k = 'o3'))$$,
  'RZN05', 'a stock item of that recipe is no longer in use',
  'FB-S6-14: a retired ingredient refuses the firing instead of firing without it');

reset role;
update inventory.items set is_active = true where id = (select id from ids where k = 'cheese');
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

-- A line with no station (water, a minibar bottle) is served the moment it is fired.
insert into ids values ('o3-water', app.fnb_add_line((select id from ids where k = 'o3'), (select id from ids where k = 'water'), 1));
reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000002');
select app.fnb_void_line((select id from ids where k = 'o3-pizza'), 'Guest changed their mind');
reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
select app.fnb_fire_order((select id from ids where k = 'o3'));

select is(
  (select kot_status || ' ' || (served_at is not null)::text from public.fnb_order_lines
    where id = (select id from ids where k = 'o3-water')),
  'served true',
  'FB-S6-15: a line with no kitchen station is served the moment it is fired');

select is(
  (select status from public.fnb_orders where id = (select id from ids where k = 'o3')),
  'served',
  'FB-S6-16: and an order whose every live line is served is served');

-- ---------------------------------------------------------------------------
-- 7. The kitchen: forward only, by the people whose work it is
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000004');

select throws_ok(
  $$select app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T8')$$,
  '42501', 'that cannot be done here',
  'FB-S7-01: a cook takes no order');

select throws_ok(
  $$select app.fnb_void_line((select id from ids where k = 'o2-pizza'), 'not wanted')$$,
  '42501', 'that cannot be done here',
  'FB-S7-02: and voids nothing');

select throws_ok(
  $$select app.fnb_advance_kot_line((select id from ids where k = 'l-pizza'), 'ready')$$,
  'RZN04', 'a ticket moves from fired to preparing to ready to served',
  'FB-S7-03: a ticket does not skip a step');

select throws_ok(
  $$select app.fnb_advance_kot_line((select id from ids where k = 'l-pizza'), 'fired')$$,
  'RZN04', null,
  'FB-S7-04: nor go back');

select app.fnb_advance_kot_line((select id from ids where k = 'l-pizza'), 'preparing');

select is(
  (select kot_status || ' ' || (preparing_at is not null)::text from public.fnb_order_lines
    where id = (select id from ids where k = 'l-pizza')),
  'preparing true',
  'FB-S7-05: the cook starts a ticket, and the time is kept');

select is(
  (select status from public.fnb_orders where id = (select id from ids where k = 'o1')),
  'sent_to_kitchen',
  'FB-S7-06: the order stays with the kitchen while any line has not been started');

select app.fnb_advance_kot_line((select id from ids where k = 'l-lemon'), 'preparing');
select app.fnb_advance_kot_line((select id from ids where k = 'l-pizza'), 'ready');
select app.fnb_advance_kot_line((select id from ids where k = 'l-lemon'), 'ready');

select is(
  (select status from public.fnb_orders where id = (select id from ids where k = 'o1')),
  'ready',
  'FB-S7-07: and is ready when every line is');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_advance_kot_line((select id from ids where k = 'o5-pizza'), 'preparing')$$,
  '42501', 'that cannot be done here',
  'FB-S7-08: a waiter does not start the kitchen''s tickets');

select app.fnb_advance_kot_line((select id from ids where k = 'l-pizza'), 'served');
select app.fnb_advance_kot_line((select id from ids where k = 'l-lemon'), 'served');

select is(
  (select status from public.fnb_orders where id = (select id from ids where k = 'o1')),
  'served',
  'FB-S7-09: but delivers them, and a delivered order is served');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000005');

select throws_ok(
  $$select app.fnb_advance_kot_line((select id from ids where k = 'o5-pizza'), 'preparing')$$,
  '42501', null,
  'FB-S7-10: a viewer moves no ticket');

-- ---------------------------------------------------------------------------
-- 8. Voiding an order: nothing is deleted, and stock is not quietly given back
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o6', app.fnb_open_order((select id from ids where k = 'rest'), 'table', 'T6'));
insert into ids values ('o6-pizza', app.fnb_add_line((select id from ids where k = 'o6'), (select id from ids where k = 'pizza'), 1));
select app.fnb_fire_order((select id from ids where k = 'o6'));
reset role;

select is(
  (select sum(delta_milli)::text from inventory.movements
    where item_id = (select id from ids where k = 'flour')),
  '9000',
  'FB-S8-01: before the void, 9000 milli-units of flour are left (10000 less four pizzas'' worth, 1000)');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_void_order((select id from ids where k = 'o6'), 'kitchen was out of time')$$,
  '42501', 'that cannot be done here',
  'FB-S8-02: a waiter voids no order');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000002');
select app.fnb_void_order((select id from ids where k = 'o6'), 'Guest left before the food came');

select is(
  (select o.status || ' ' || o.void_reason || ' ' || o.total_minor::text || ' '
          || (select kot_status from public.fnb_order_lines where order_id = o.id)
     from public.fnb_orders as o where o.id = (select id from ids where k = 'o6')),
  'voided Guest left before the food came 11000 voided',
  'FB-S8-03: a voided order keeps its lines, its reason and what it came to');

reset role;

select is(
  (select sum(delta_milli)::text from inventory.movements where item_id = (select id from ids where k = 'flour')),
  '9000',
  'FB-S8-08: the flour it drew is not given back by the void; that is a wastage or a receipt for someone who may adjust stock');

select throws_ok(
  $$delete from public.fnb_orders where id = (select id from ids where k = 'o6')$$,
  '42501', 'food and beverage records are retired, voided or answered, never deleted',
  'FB-S8-10: an order is never deleted');

select throws_ok(
  $$update public.fnb_orders set status = 'open' where id = (select id from ids where k = 'o6')$$,
  'RZN03', 'a settled or voided order cannot be changed',
  'FB-S8-05: a voided order is final, even for the table owner');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_add_line((select id from ids where k = 'o6'), (select id from ids where k = 'water'), 1)$$,
  'RZN03', null,
  'FB-S8-06: nothing is added to a voided order');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o6'), 'cash')$$,
  'RZN03', null,
  'FB-S8-07: nor is it settled');

-- ---------------------------------------------------------------------------
-- 9. Settling to a Folio: the order's own figure, or nothing
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

insert into ids values ('o7', app.fnb_open_order(
  (select id from ids where k = 'rest'), 'table', 'T7', 'fb600006-0000-4000-8000-000000000001'));
insert into ids values
  ('o7-pizza', app.fnb_add_line((select id from ids where k = 'o7'), (select id from ids where k = 'pizza'), 2,
     array[(select id from ids where k = 'cheese-mod')])),
  ('o7-lemon', app.fnb_add_line((select id from ids where k = 'o7'), (select id from ids where k = 'lemonade'), 1));

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000001', 'settle-key-0007')$$,
  'RZN07', 'an order is settled once it has lines and every one is fired',
  'FB-S9-01: an order with a line still to be fired is not settled');

select app.fnb_fire_order((select id from ids where k = 'o7'));

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000002', 'settle-key-0007')$$,
  'RZN06', 'that Folio cannot take this order',
  'FB-S9-02: a Folio in another currency takes nothing');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000003', 'settle-key-0007')$$,
  'RZN06', null,
  'FB-S9-03: nor does another Guest''s Folio, at the same Property');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000004', 'settle-key-0007')$$,
  'RZN06', null,
  'FB-S9-04: nor a Folio at another Property');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000011', 'settle-key-0007')$$,
  'RZN06', null,
  'FB-S9-05: nor another Organization''s');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'cash',
      'fb700007-0000-4000-8000-000000000001')$$,
  'RZN07', 'only a charge to a Folio names a Folio',
  'FB-S9-06: a cash settlement names no Folio');

reset role;
select is(
  (select count(*)::int from public.folio_lines where folio_id = 'fb700007-0000-4000-8000-000000000001'),
  0,
  'FB-S9-07: and none of those refusals left a line on any Folio');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000004');
select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000001', 'settle-key-0007')$$,
  '42501', null,
  'FB-S9-08: a cook settles nothing');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select is(
  app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
    'fb700007-0000-4000-8000-000000000001', 'settle-key-0007'),
  (select id from ids where k = 'o7'),
  'FB-S9-09: settling to the Guest''s own open Folio answers the order');

reset role;

select is(
  (select string_agg(line.line_type || ' ' || line.amount_minor::text || ' ' || coalesce(line.charge_category, '-'),
                     ', ' order by line.line_type desc, line.amount_minor desc)
     from public.folio_lines as line where line.folio_id = 'fb700007-0000-4000-8000-000000000001'),
  'tax 2300 dining, tax 182 dining, charge 24818 dining',
  'FB-S9-10: the Folio holds one charge, net of the tax inside the lemonade, and a tax line per rule');

select is(
  (select sum(amount_minor)::text from public.folio_lines where folio_id = 'fb700007-0000-4000-8000-000000000001'),
  (select total_minor::text from public.fnb_orders where id = (select id from ids where k = 'o7')),
  'FB-S9-11: and the Folio owes exactly what the order came to');

select is(
  (select count(*)::int from public.folio_lines tax
     join public.folio_lines charge on charge.id = tax.parent_line_id
    where tax.line_type = 'tax' and charge.id = (select folio_line_id from public.fnb_orders where id = (select id from ids where k = 'o7'))),
  2,
  'FB-S9-12: each tax line hangs off the charge the order names');

select is(
  (select status || ' ' || settlement_method || ' ' || (folio_id = 'fb700007-0000-4000-8000-000000000001')::text
          || ' ' || (settled_by = 'fb100001-0000-4000-8000-000000000003')::text
     from public.fnb_orders where id = (select id from ids where k = 'o7')),
  'settled folio_charge true true',
  'FB-S9-13: the order is settled, by whom, to which Folio');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'folio.line_posted'
      and payload ->> 'lineId' = (select folio_line_id::text from public.fnb_orders where id = (select id from ids where k = 'o7'))),
  1,
  'FB-S9-14: the charge reaches the ledger by the Folio''s own event, once, not by a second event of ours');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select is(
  app.fnb_settle_order((select id from ids where k = 'o7'), 'folio_charge',
    'fb700007-0000-4000-8000-000000000001', 'settle-key-0007'),
  (select id from ids where k = 'o7'),
  'FB-S9-15: a retry with the same key answers the same order');

reset role;
select is(
  (select count(*)::int from public.folio_lines where folio_id = 'fb700007-0000-4000-8000-000000000001'),
  3,
  'FB-S9-16: and posts nothing more');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o7'), 'cash', null, 'settle-key-0007')$$,
  'RZN03', 'a settled or voided order cannot be changed',
  'FB-S9-17: the same key for another way of paying is not a retry');

-- A settled order is final.
select throws_ok(
  $$select app.fnb_add_line((select id from ids where k = 'o7'), (select id from ids where k = 'water'), 1)$$,
  'RZN03', null,
  'FB-S9-18: a settled order takes no new line');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.fnb_void_line((select id from ids where k = 'o7-lemon'), 'changed my mind afterwards')$$,
  'RZN03', null,
  'FB-S9-19: no void, not even a manager''s');

select throws_ok(
  $$select app.fnb_apply_discount((select id from ids where k = 'o7'), 100, 'after the fact')$$,
  'RZN03', null,
  'FB-S9-20: and no discount');

reset role;

select throws_ok(
  $$update public.fnb_orders set total_minor = 1 where id = (select id from ids where k = 'o7')$$,
  'RZN03', 'a settled or voided order cannot be changed',
  'FB-S8-11: the order''s figures cannot be rewritten by anybody, the table owner included');

select throws_ok(
  $$update public.fnb_order_lines set unit_price_minor = 1 where id = (select id from ids where k = 'o7-pizza')$$,
  '42501', 'a line keeps what was sold',
  'FB-S9-21: nor what a line sold');

select throws_ok(
  $$update public.fnb_order_lines set discount_minor = 5 where id = (select id from ids where k = 'o7-pizza')$$,
  'RZN03', null,
  'FB-S9-22: nor what it was discounted by');

-- A settled order's tickets still move: the guest paid at the counter, the food comes after.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000004');
select app.fnb_advance_kot_line((select id from ids where k = 'o7-pizza'), 'preparing');
reset role;

select is(
  (select kot_status from public.fnb_order_lines where id = (select id from ids where k = 'o7-pizza')),
  'preparing',
  'FB-S9-23: the kitchen goes on working a settled order''s tickets, and that is all that moves');

-- Cash and card, a line with a rate and no rule, the minibar, a Folio that closed.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o8', app.fnb_open_order(
  (select id from ids where k = 'rest'), 'table', 'T8', 'fb600006-0000-4000-8000-000000000001'));
insert into ids values ('o8-cola', app.fnb_add_line((select id from ids where k = 'o8'), (select id from ids where k = 'cola'), 2));
select app.fnb_fire_order((select id from ids where k = 'o8'));

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o8'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000001', 'settle-key-0008')$$,
  'RZN06', 'a taxed item is charged to a Folio under a tax rule',
  'FB-S9-24: an item with a rate and no tax rule is not posted to a Folio as if it were untaxed');

select app.fnb_settle_order((select id from ids where k = 'o8'), 'card', null, 'settle-key-0008');

reset role;
select is(
  (select status || ' ' || settlement_method || ' ' || coalesce(folio_line_id::text, 'no line') || ' '
          || total_minor::text
     from public.fnb_orders where id = (select id from ids where k = 'o8')),
  'settled card no line 2000',
  'FB-S9-25: but it is paid by card, which settles it and posts nothing to any Folio');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o9', app.fnb_open_order(
  (select id from ids where k = 'minibar'), 'minibar', null, 'fb600006-0000-4000-8000-000000000001'));
insert into ids values ('o9-nuts', app.fnb_add_line((select id from ids where k = 'o9'), (select id from ids where k = 'minibar-nuts'), 1));
select app.fnb_fire_order((select id from ids where k = 'o9'));
select app.fnb_settle_order((select id from ids where k = 'o9'), 'folio_charge', 'fb700007-0000-4000-8000-000000000001');
reset role;

select is(
  (select line_type || ' ' || amount_minor::text || ' ' || charge_category from public.folio_lines
    where id = (select folio_line_id from public.fnb_orders where id = (select id from ids where k = 'o9'))),
  'charge 3000 minibar',
  'FB-S9-26: a minibar order is a minibar charge, and an untaxed item brings no tax line');

-- The Guest in R103 leaves, and the Folio closes, before the bill is settled.
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o10', app.fnb_open_order(
  (select id from ids where k = 'rest'), 'table', 'T10', 'fb600006-0000-4000-8000-000000000003'));
insert into ids values ('o10-water', app.fnb_add_line((select id from ids where k = 'o10'), (select id from ids where k = 'water'), 1));
insert into ids values ('o10-lemon', app.fnb_add_line((select id from ids where k = 'o10'), (select id from ids where k = 'lemonade'), 1));
select app.fnb_fire_order((select id from ids where k = 'o10'));
reset role;
update public.stays set status = 'departed' where id = 'fb600006-0000-4000-8000-000000000003';
update public.folios set status = 'closed', closed_at = now() where id = 'fb700007-0000-4000-8000-000000000003';
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o10'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000003', 'settle-key-0010')$$,
  'RZN06', 'that Folio cannot take this order',
  'FB-S9-27: a Folio that closed takes nothing, and a Guest who left is not charged to');

-- A secondary Folio that was closed while its Guest is still in house: the Guest
-- check does not reach it, so only the Folio's own state refuses.
reset role;
insert into public.folios
  (id, organization_id, property_id, stay_id, currency, status, closed_at, folio_label,
   billing_party_name, is_primary) values
  ('fb700007-0000-4000-8000-000000000021', 'fb200002-0000-4000-8000-000000000001',
   'fb400004-0000-4000-8000-000000000001', 'fb600006-0000-4000-8000-000000000001', 'TRY',
   'closed', now(), 'Company', 'Acme Ltd', false);
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');
insert into ids values ('o11', app.fnb_open_order(
  (select id from ids where k = 'rest'), 'table', 'T11', 'fb600006-0000-4000-8000-000000000001'));
insert into ids values ('o11-water', app.fnb_add_line((select id from ids where k = 'o11'), (select id from ids where k = 'water'), 1));
select app.fnb_fire_order((select id from ids where k = 'o11'));

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o11'), 'folio_charge',
      'fb700007-0000-4000-8000-000000000021')$$,
  'RZN06', 'that Folio cannot take this order',
  'FB-S9-30: a closed Folio of a Guest who is still in house takes nothing either');

select is(
  (select status from public.fnb_orders where id = (select id from ids where k = 'o10')),
  'sent_to_kitchen',
  'FB-S9-28: and the order stays as it was, still to be settled another way');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o10'), 'bitcoin')$$,
  'RZN07', 'that is not a way to settle an order',
  'FB-S9-29: there are four ways to settle');

-- ---------------------------------------------------------------------------
-- 10. Meal plans: a meal is included once a day, under a plan the Guest holds
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

insert into ids values
  ('bb', app.fnb_create_meal_plan('fb400004-0000-4000-8000-000000000001', 'bb', 'Bed and breakfast', 'bb', true, false, false, 5000)),
  ('hb', app.fnb_create_meal_plan('fb400004-0000-4000-8000-000000000001', 'HB', 'Half board', 'hb', true, false, true, 9000));

select throws_ok(
  $$select app.fnb_create_meal_plan('fb400004-0000-4000-8000-000000000001', 'NONE', 'Nothing', 'bb', false, false, false)$$,
  '23514', null,
  'FB-S10-01: a plan includes at least one meal');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  format($$select app.fnb_assign_stay_meal_plan('fb600006-0000-4000-8000-000000000001', %L, app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 2)$$,
         (select id from ids where k = 'bb')),
  '42501', 'that cannot be done here',
  'FB-S10-02: a waiter assigns no plan');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

insert into ids values
  ('s1-bb', app.fnb_assign_stay_meal_plan('fb600006-0000-4000-8000-000000000001', (select id from ids where k = 'bb'),
     app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 2));

select throws_ok(
  format($$select app.fnb_assign_stay_meal_plan('fb600006-0000-4000-8000-000000000001', %L, app.property_today('fb400004-0000-4000-8000-000000000001') + 1, app.property_today('fb400004-0000-4000-8000-000000000001') + 3)$$,
         (select id from ids where k = 'hb')),
  '23P01', null,
  'FB-S10-03: a Stay holds one plan at a time, whoever assigns the second');

select throws_ok(
  format($$select app.fnb_assign_stay_meal_plan('fb600006-0000-4000-8000-000000000002', %L, app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 9)$$,
         (select id from ids where k = 'hb')),
  'RZN01', 'a meal plan covers nights inside a current Stay',
  'FB-S10-04: a plan covers nights inside the Stay, not beyond it');

insert into ids values
  ('s2-hb', app.fnb_assign_stay_meal_plan('fb600006-0000-4000-8000-000000000002', (select id from ids where k = 'hb'),
     app.property_today('fb400004-0000-4000-8000-000000000001'), app.property_today('fb400004-0000-4000-8000-000000000001') + 2));

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

insert into ids values
  ('m1', app.fnb_open_order((select id from ids where k = 'hall'), 'meal_plan', null, 'fb600006-0000-4000-8000-000000000001', 'breakfast')),
  ('m2', app.fnb_open_order((select id from ids where k = 'hall'), 'meal_plan', null, 'fb600006-0000-4000-8000-000000000001', 'breakfast')),
  ('m3', app.fnb_open_order((select id from ids where k = 'hall'), 'meal_plan', null, 'fb600006-0000-4000-8000-000000000001', 'dinner')),
  ('m4', app.fnb_open_order((select id from ids where k = 'hall'), 'meal_plan', null, 'fb600006-0000-4000-8000-000000000002', 'dinner')),
  ('m5', app.fnb_open_order((select id from ids where k = 'hall'), 'meal_plan', null, 'fb600006-0000-4000-8000-000000000002', 'breakfast'));
insert into ids select 'm' || n || '-line', app.fnb_add_line((select id from ids where k = 'm' || n), (select id from ids where k = 'breakfast'), 1)
  from generate_series(1, 5) as n;
select app.fnb_fire_order((select id from ids where k = 'm' || n)) from generate_series(1, 5) as n;

select throws_ok(
  $$select app.fnb_add_line((select id from ids where k = 'm1'), (select id from ids where k = 'water'), 1)$$,
  'RZN10', null,
  'FB-S10-05: a meal plan order holds the plan''s meals and nothing for sale');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'o10'), 'meal_plan_included')$$,
  'RZN07', 'only the meals of a plan are included in it',
  'FB-S10-06: an ordinary order is not included in a plan');

select is(
  app.fnb_settle_order((select id from ids where k = 'm1'), 'meal_plan_included', null, 'meal-key-0001'),
  (select id from ids where k = 'm1'),
  'FB-S10-07: the Guest''s breakfast is included under the plan they hold');

reset role;
select is(
  (select business_date = app.property_today('fb400004-0000-4000-8000-000000000001') and meal = 'breakfast'
     from public.fnb_meal_consumptions where order_id = (select id from ids where k = 'm1')),
  true,
  'FB-S10-08: and the day''s breakfast is recorded as eaten');

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'm2'), 'meal_plan_included')$$,
  'RZN08', 'that meal has already been used today',
  'FB-S10-09: a meal is included once a day: a second breakfast is not');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'm3'), 'meal_plan_included')$$,
  'RZN08', 'that meal is not part of the Guest''s plan today',
  'FB-S10-10: a dinner is not in a bed and breakfast plan');

select is(
  app.fnb_settle_order((select id from ids where k = 'm4'), 'meal_plan_included'),
  (select id from ids where k = 'm4'),
  'FB-S10-11: but is in half board');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000001');

select throws_ok(
  format($$select app.fnb_end_stay_meal_plan(%L, '')$$, (select id from ids where k = 's2-hb')),
  'RZN02', null,
  'FB-S10-12: ending a plan takes a reason');

select app.fnb_end_stay_meal_plan((select id from ids where k = 's2-hb'), 'Guest moved to bed and breakfast');

select throws_ok(
  format($$select app.fnb_end_stay_meal_plan(%L, 'again please')$$, (select id from ids where k = 's2-hb')),
  'RZN03', 'that meal plan has already ended',
  'FB-S10-13: a plan ends once');

reset role;
set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.fnb_settle_order((select id from ids where k = 'm5'), 'meal_plan_included')$$,
  'RZN08', null,
  'FB-S10-14: an ended plan includes nothing more');

reset role;

select throws_ok(
  $$delete from public.fnb_meal_consumptions where order_id = (select id from ids where k = 'm1')$$,
  '42501', null,
  'FB-S10-15: a meal that was included is never taken back, by anyone');

select throws_ok(
  $$update public.fnb_meal_consumptions set meal = 'dinner' where order_id = (select id from ids where k = 'm1')$$,
  '42501', 'a meal that was included stays included',
  'FB-S10-16: nor rewritten');

-- ---------------------------------------------------------------------------
-- 11. The record: who did what, with the reason, and the events a consumer acts on
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from audit.records
    where action like 'fnb.%' and actor_id is null and organization_id::text like 'fb200002-%'),
  0,
  'FB-S11-01: every food and beverage audit record names who acted');

select is(
  (select array_agg(distinct action order by action) from audit.records
    where action like 'fnb.%' and organization_id::text like 'fb200002-%'),
  array['fnb.discount_applied', 'fnb.line_added', 'fnb.line_voided', 'fnb.meal_plan_created',
        'fnb.menu_item_created', 'fnb.modifier_created', 'fnb.order_fired', 'fnb.order_opened',
        'fnb.order_settled', 'fnb.order_voided', 'fnb.outlet_created', 'fnb.recipe_line_set',
        'fnb.stay_meal_plan_assigned', 'fnb.stay_meal_plan_ended'],
  'FB-S11-02: each command left a record of its own kind');

select is(
  (select array_agg(distinct event_type order by event_type) from outbox.events
    where event_type like 'fnb.%' and organization_id::text like 'fb200002-%'),
  array['fnb.discount_applied', 'fnb.kot_line_advanced', 'fnb.line_voided', 'fnb.order_fired',
        'fnb.order_opened', 'fnb.order_settled', 'fnb.order_voided', 'fnb.outlet_created'],
  'FB-S11-03: and the events a consumer would act on were published in the same transaction');

select is(
  (select context ->> 'method' || ' ' || (context ->> 'totalMinor') from audit.records
    where subject_id = (select id from ids where k = 'o7') and action = 'fnb.order_settled'),
  'folio_charge 27300',
  'FB-S11-04: the settlement record carries the method and the figure, and no guest, no name and no free text');

-- ---------------------------------------------------------------------------
-- 12. Another Organization
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('fb100001-0000-4000-8000-000000000007');

select is(
  (select count(*)::int from public.fnb_outlets) + (select count(*)::int from public.fnb_menu_items)
    + (select count(*)::int from public.fnb_orders) + (select count(*)::int from public.fnb_order_lines)
    + (select count(*)::int from public.fnb_recipes) + (select count(*)::int from public.fnb_meal_plans)
    + (select count(*)::int from public.fnb_stay_meal_plans)
    + (select count(*)::int from public.fnb_meal_consumptions) + (select count(*)::int from public.fnb_menu_modifiers),
  0,
  'FB-S12-01: another Organization''s Owner reads none of it');

select throws_ok(
  $$select app.fnb_fire_order((select id from ids where k = 'o5'))$$,
  '42501', 'that cannot be done here',
  'FB-S12-02: nor fires, voids or settles a line of it');

select throws_ok(
  $$select app.fnb_void_order((select id from ids where k = 'o5'), 'a rival''s mischief')$$,
  '42501', null,
  'FB-S12-03: not even when the reason is given');

reset role;

select throws_ok(
  $$insert into public.fnb_order_lines
      (organization_id, property_id, order_id, menu_item_id, item_name, quantity, unit_price_minor,
       line_total_minor, kitchen_station)
    values ('fb200002-0000-4000-8000-000000000001', 'fb400004-0000-4000-8000-000000000001',
            (select id from ids where k = 'o5'), (select id from ids where k = 'a2-soup'), 'Soup', 1, 1, 1, 'hot')$$,
  '23503', null,
  'FB-S12-04: a line names an item of its own Property, because the foreign key says so');

select throws_ok(
  $$update public.fnb_orders set total_minor = 0, subtotal_minor = 100 where id = (select id from ids where k = 'o5')$$,
  '23514', null,
  'FB-S12-05: an order''s total is its lines less the discount plus the tax on top, because the table says so');
