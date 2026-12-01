-- platform/inventory: items, locations, the immutable stock ledger, transfers,
-- reversals and physical counts (blueprint 5.7, ADR 0075 Proposed).
--
-- Proves:
--   - nothing writes the tables but the commands: ranza_app holds SELECT and
--     nothing else, and the commands answer one refusal to every failed gate
--     (INV-S1-01 .. INV-S1-16)
--   - the ledger refuses a rewrite from every role, a negative balance from every
--     writer, a cross-Organization row and a currency that is not the item's
--     (INV-S2-01 .. INV-S2-10)
--   - a transfer is both legs or neither, linked to each other (INV-S3-01 .. 06)
--   - a retry finds its movement; a different request on the same key is refused
--     (INV-S4-01 .. 05)
--   - a reversal answers one movement, once, for both legs of a transfer, and
--     is itself bound by the stock guard (INV-S5-01 .. 08)
--   - a count posts its variance against the ledger under the lock, once
--     (INV-S6-01 .. 10)
--   - every command writes an audit record and an outbox event in its own
--     statement (INV-S7-01 .. 06)
--   - the permissions and the roles that hold them (INV-S8-01 .. 04)
--
-- The two things a single session cannot show, the stock lock under a second
-- writer and a retry racing itself, are proved in
-- tests/integration/platform-inventory.test.ts with two connections.

begin;
select plan(93);

-- ---------------------------------------------------------------------------
-- Fixtures. Written as the table owner: ranza_app may not create Properties,
-- and nobody but the commands may write the ledger.
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('c1000001-0000-4000-8000-000000000001', 'inv-owner-a@example.test'),
  ('c1000001-0000-4000-8000-000000000002', 'inv-owner-b@example.test'),
  ('c1000001-0000-4000-8000-000000000003', 'inv-manager-a1@example.test'),
  ('c1000001-0000-4000-8000-000000000004', 'inv-manager-a2@example.test'),
  ('c1000001-0000-4000-8000-000000000005', 'inv-housekeeping-a@example.test'),
  ('c1000001-0000-4000-8000-000000000006', 'inv-frontdesk-a@example.test'),
  ('c1000001-0000-4000-8000-000000000007', 'inv-stocker-a@example.test'),
  ('c1000001-0000-4000-8000-000000000008', 'inv-owner-c@example.test'),
  ('c1000001-0000-4000-8000-000000000009', 'inv-owner-d@example.test'),
  ('c1000001-0000-4000-8000-000000000010', 'inv-owner-a-and-b@example.test');

insert into public.organizations (id, name, status) values
  ('c2000002-0000-4000-8000-000000000001', 'Inventory Org A', 'active'),
  ('c2000002-0000-4000-8000-000000000002', 'Inventory Org B', 'active'),
  ('c2000002-0000-4000-8000-000000000003', 'Inventory Org C, no entitlement', 'active'),
  ('c2000002-0000-4000-8000-000000000004', 'Inventory Org D, suspended', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('c4000004-0000-4000-8000-000000000001', 'c2000002-0000-4000-8000-000000000001', 'Inventory A1', 'TRY'),
  ('c4000004-0000-4000-8000-000000000002', 'c2000002-0000-4000-8000-000000000001', 'Inventory A2', 'TRY'),
  ('c4000004-0000-4000-8000-000000000003', 'c2000002-0000-4000-8000-000000000001', 'Inventory A3, capability off', 'TRY'),
  ('c4000004-0000-4000-8000-000000000011', 'c2000002-0000-4000-8000-000000000002', 'Inventory B1', 'TRY'),
  ('c4000004-0000-4000-8000-000000000021', 'c2000002-0000-4000-8000-000000000003', 'Inventory C1', 'TRY'),
  ('c4000004-0000-4000-8000-000000000031', 'c2000002-0000-4000-8000-000000000004', 'Inventory D1', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('c2000002-0000-4000-8000-000000000001', 'active'),
  ('c2000002-0000-4000-8000-000000000002', 'active'),
  ('c2000002-0000-4000-8000-000000000003', 'active'),
  ('c2000002-0000-4000-8000-000000000004', 'suspended');

insert into public.entitlements (organization_id, module_key) values
  ('c2000002-0000-4000-8000-000000000001', 'inventory'),
  ('c2000002-0000-4000-8000-000000000002', 'inventory'),
  ('c2000002-0000-4000-8000-000000000004', 'inventory');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c4000004-0000-4000-8000-000000000001', 'c2000002-0000-4000-8000-000000000001', 'inventory', true),
  ('c4000004-0000-4000-8000-000000000002', 'c2000002-0000-4000-8000-000000000001', 'inventory', true),
  ('c4000004-0000-4000-8000-000000000003', 'c2000002-0000-4000-8000-000000000001', 'inventory', false),
  ('c4000004-0000-4000-8000-000000000011', 'c2000002-0000-4000-8000-000000000002', 'inventory', true),
  ('c4000004-0000-4000-8000-000000000021', 'c2000002-0000-4000-8000-000000000003', 'inventory', true),
  ('c4000004-0000-4000-8000-000000000031', 'c2000002-0000-4000-8000-000000000004', 'inventory', true);

-- A role an Organization wrote: it may stock and count but not adjust, which is
-- what makes the permission, not the role's name, the thing the commands ask.
insert into public.staff_roles
  (scope_id, key, organization_id, name, permissions) values
  ('c2000002-0000-4000-8000-000000000001', 'stocker',
   'c2000002-0000-4000-8000-000000000001', 'Stock keeper',
   array['inventory.manage']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000001',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000002', 'c1000001-0000-4000-8000-000000000002',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000003',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000004',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000005',
   'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000006',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000007',
   'stocker', 'c2000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000003', 'c1000001-0000-4000-8000-000000000008',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000004', 'c1000001-0000-4000-8000-000000000009',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000001', 'c1000001-0000-4000-8000-000000000010',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c2000002-0000-4000-8000-000000000002', 'c1000001-0000-4000-8000-000000000010',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('c4000004-0000-4000-8000-000000000001', 'c2000002-0000-4000-8000-000000000001',
   'c1000001-0000-4000-8000-000000000003'),
  ('c4000004-0000-4000-8000-000000000002', 'c2000002-0000-4000-8000-000000000001',
   'c1000001-0000-4000-8000-000000000004');

-- The ids the commands return, readable to whichever role is speaking.
create temp table ids (k text primary key, id uuid not null);
grant select, insert on ids to public;

-- ---------------------------------------------------------------------------
-- Setup as the Owner of Organization A: two locations at A1, one at A2, two items
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000001');

insert into ids values
  ('store', app.inventory_create_location(
     'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
     'store', 'Main store', 'main_store')),
  ('kitchen', app.inventory_create_location(
     'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
     'kitchen', 'Kitchen', 'kitchen')),
  ('store2', app.inventory_create_location(
     'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000002',
     'store', 'Second main store', 'main_store')),
  ('flour', app.inventory_create_item(
     'c2000002-0000-4000-8000-000000000001', 'FLOUR', 'Flour', 'dry goods',
     'kg', 2000, 300, 'TRY')),
  ('cup', app.inventory_create_item(
     'c2000002-0000-4000-8000-000000000001', 'CUP', 'Paper cup', 'disposables',
     'piece', 0, 5, 'TRY'));

select is(
  (select count(*)::int from inventory.locations
    where organization_id = 'c2000002-0000-4000-8000-000000000001'),
  3,
  'INV-S1-01: the Owner of an Organization adds locations and items to it');

select is(
  (select code from inventory.locations where id = (select id from ids where k = 'store')),
  'STORE',
  'INV-S1-02: a location code is kept in upper case');

-- ---------------------------------------------------------------------------
-- 1. The five gates, and one answer for all of them
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-03: another Organization''s Owner cannot add a location to this one');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000002', 'c4000004-0000-4000-8000-000000000001',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-04: nor name their own Organization to reach a scope that is not theirs');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'receipt', 5000, 300, 'Delivery 1')$$,
  '42501', 'that cannot be done here',
  'INV-S1-05: nor post a movement against this Organization''s rows');

select is(
  (select count(*)::int from inventory.items) + (select count(*)::int from inventory.locations)
    + (select count(*)::int from inventory.movements),
  0,
  'INV-S1-06: another Organization''s Owner reads none of its items, locations or movements');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000003');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000002',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-07: a Manager assigned to one Property cannot add a location at another');

select is(
  (select count(*)::int from inventory.locations),
  2,
  'INV-S1-08: nor read the locations of a Property that is not theirs');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000005');

select throws_ok(
  $$select app.inventory_create_item(
      'c2000002-0000-4000-8000-000000000001', 'SUGAR', 'Sugar', 'dry goods', 'kg', 0, 0, 'TRY')$$,
  '42501', 'that cannot be done here',
  'INV-S1-09: Housekeeping holds inventory.view and cannot add an item');

select is(
  (select count(*)::int from inventory.stock_on_hand) + (select count(*)::int from inventory.items),
  2,
  'INV-S1-10: but reads the items, because inventory.view is a read');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'receipt', 1000, 300, 'View is not manage')$$,
  '42501', 'that cannot be done here',
  'INV-S1-18: nor post a movement: inventory.view reads, inventory.manage writes');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000006');

select is(
  (select count(*)::int from inventory.items) + (select count(*)::int from inventory.locations),
  0,
  'INV-S1-11: the front desk holds no inventory permission and reads nothing');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000003',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-12: a Property that has not switched the capability on refuses even its Owner');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000008');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000003', 'c4000004-0000-4000-8000-000000000021',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-13: an Organization without the inventory Entitlement is refused');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000009');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000004', 'c4000004-0000-4000-8000-000000000031',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-14: a suspended Subscription is refused');

reset role;
set local role ranza_app;
select set_config('app.user_id', '', true);

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-15: no signed-in Staff Member, no command');

-- Somebody who is Owner of both Organizations holds the permission in one and
-- the reach to a Property of the other. Each half is true; the row would
-- belong to neither.
reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000010');

select throws_ok(
  $$select app.inventory_create_location(
      'c2000002-0000-4000-8000-000000000002', 'c4000004-0000-4000-8000-000000000001',
      'bar', 'Bar', 'bar')$$,
  '42501', 'that cannot be done here',
  'INV-S1-17: a person in two Organizations cannot file a location of one under the other''s name');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$insert into inventory.movements
      (organization_id, scope_id, item_id, location_id, movement_type, delta_milli,
       currency, reason, recorded_by)
    values ('c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
            (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
            'receipt', 1000, 'TRY', 'Forged receipt', 'c1000001-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'INV-S1-16: not even the Owner writes the ledger directly: the grant is SELECT and nothing else');

-- ---------------------------------------------------------------------------
-- 2. The ledger's invariants
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'receipt', 10500, 300, 'Delivery note 1')$$,
  'INV-S2-01: a receipt of 10.5 kg is posted in whole milli-units');

select is(
  (select on_hand_milli from inventory.stock_on_hand
    where item_id = (select id from ids where k = 'flour') and location_id = (select id from ids where k = 'store')),
  10500::bigint,
  'INV-S2-02: stock on hand is the sum of the ledger, 10500 and not 10.5');

select is(
  (select value_minor from inventory.stock_on_hand
    where item_id = (select id from ids where k = 'flour') and location_id = (select id from ids where k = 'store')),
  3150::bigint,
  'INV-S2-03: 10.5 kg at 3.00 is valued at 31.50, in whole minor units');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'issue', -10501, null, 'Too much')$$,
  'RZI01', 'there is not enough stock at that location',
  'INV-S2-04: an issue of one milli-unit more than is on hand is refused');

select lives_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'issue', -10500, null, 'Everything to the line')$$,
  'INV-S2-05: an issue of exactly what is on hand is posted and leaves zero');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'issue', -1, null, 'One more')$$,
  'RZI01', NULL,
  'INV-S2-06: and the next milli-unit is refused, sequentially, after the first took it');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'issue', 1000, null, 'Wrong sign')$$,
  '23514', NULL,
  'INV-S2-07: an issue that adds stock is refused; the sign follows the type');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'receipt', 1000, 300, '  ')$$,
  '23514', 'a reason of three to five hundred characters is required',
  'INV-S2-08: a movement without a reason is refused');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
      (select id from ids where k = 'store'), 'transfer_in', 1000, 300, 'Not this way')$$,
  '23514', NULL,
  'INV-S2-09: a transfer leg is not posted as a movement of its own');

-- The refusals below are the table's, so they are asked as the owner of the
-- tables, the role every guarantee is hardest to keep from.
reset role;

select throws_ok(
  $$insert into inventory.movements
      (organization_id, scope_id, item_id, location_id, movement_type, delta_milli,
       currency, reason, recorded_by)
    values ('c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
            (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
            'issue', -1, 'TRY', 'Written around the command', 'c1000001-0000-4000-8000-000000000001')$$,
  'RZI01', NULL,
  'INV-S2-10: the stock guard binds a writer that skips the command, the table owner included');

select throws_ok(
  $$insert into inventory.movements
      (organization_id, scope_id, item_id, location_id, movement_type, delta_milli,
       currency, reason, recorded_by)
    values ('c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000001',
            (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
            'receipt', 1000, 'USD', 'Wrong currency', 'c1000001-0000-4000-8000-000000000001')$$,
  '23514', 'a movement is in the currency of its item',
  'INV-S2-11: a movement in a currency that is not its item''s is refused');

select throws_ok(
  $$insert into inventory.movements
      (organization_id, scope_id, item_id, location_id, movement_type, delta_milli,
       currency, reason, recorded_by)
    values ('c2000002-0000-4000-8000-000000000002', 'c4000004-0000-4000-8000-000000000011',
            (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
            'receipt', 1000, 'TRY', 'Another Organization''s shelf', 'c1000001-0000-4000-8000-000000000001')$$,
  '23503', NULL,
  'INV-S2-12: a movement cannot join one Organization''s item to another''s location');

select throws_ok(
  $$insert into inventory.movements
      (organization_id, scope_id, item_id, location_id, movement_type, delta_milli,
       currency, reason, recorded_by)
    values ('c2000002-0000-4000-8000-000000000001', 'c4000004-0000-4000-8000-000000000002',
            (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
            'receipt', 1000, 'TRY', 'Right Organization, wrong scope', 'c1000001-0000-4000-8000-000000000001')$$,
  '23503', NULL,
  'INV-S2-13: nor name a scope the location is not in');

select throws_ok(
  $$update inventory.movements set reason = 'Rewritten' where reason = 'Delivery note 1'$$,
  '42501', 'inventory history is append-only: a correction is a reversal',
  'INV-S2-14: a movement is never updated, even by the table owner');

select throws_ok(
  $$delete from inventory.movements where reason = 'Delivery note 1'$$,
  '42501', 'inventory history is append-only: a correction is a reversal',
  'INV-S2-15: nor deleted');

-- A truncate is refused while a deferred check is still owed on the table, with
-- a different error, so what is owed is settled first and the trigger is asked.
set constraints all immediate;

-- Postgres refuses to truncate a table another table references before any
-- trigger runs, so the tables that point at the ledger are named with it
-- (procurement's receipt and return lines point at the movement they made,
-- PR-S4-04) and what is asked is whether the ledger's own trigger refuses.
select throws_ok(
  $$truncate table inventory.movements,
      procurement.goods_receipt_lines, procurement.supplier_return_lines$$,
  '42501', 'inventory history is append-only: a correction is a reversal',
  'INV-S2-16: nor truncated');

-- Back to how the application runs: the pair of legs is checked at COMMIT.
set constraints all deferred;

select throws_ok(
  $$update inventory.items set uom = 'g' where sku = 'FLOUR'$$,
  '42501', 'an item keeps its SKU, unit of measure and currency',
  'INV-S2-17: an item keeps its unit of measure, because every quantity is in it');

select throws_ok(
  $$delete from inventory.items where sku = 'CUP'$$,
  '42501', 'inventory records are retired or answered, never deleted',
  'INV-S2-18: an item is retired, never deleted');

-- ---------------------------------------------------------------------------
-- 3. A transfer is both legs or neither
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000001');

select app.inventory_post_movement(
  'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
  (select id from ids where k = 'store'), 'receipt', 8000, 340, 'Delivery note 2');

insert into ids
  select 'transfer_out', out_movement_id from app.inventory_transfer(
    (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
    (select id from ids where k = 'kitchen'), 3000, 'Daily bake');
insert into ids
  select 'transfer_in', m.paired_movement_id from inventory.movements m
   where m.id = (select id from ids where k = 'transfer_out');

select is(
  (select array_agg(delta_milli order by delta_milli)
     from inventory.movements
    where id in (select id from ids where k in ('transfer_out', 'transfer_in'))),
  array[-3000, 3000]::bigint[],
  'INV-S3-01: a transfer posts its two legs, the same quantity out and in');

select is(
  (select count(*)::int from inventory.movements out_leg
     join inventory.movements in_leg on in_leg.id = out_leg.paired_movement_id
    where out_leg.id = (select id from ids where k = 'transfer_out')
      and in_leg.paired_movement_id = out_leg.id),
  1,
  'INV-S3-02: and each leg names the other');

select is(
  (select on_hand_milli from inventory.stock_on_hand
    where item_id = (select id from ids where k = 'flour') and location_id = (select id from ids where k = 'store')),
  5000::bigint,
  'INV-S3-03: the source holds what is left');

select is(
  (select on_hand_milli from inventory.stock_on_hand
    where item_id = (select id from ids where k = 'flour') and location_id = (select id from ids where k = 'kitchen')),
  3000::bigint,
  'INV-S3-04: and the destination holds what arrived');

select throws_ok(
  $$select * from app.inventory_transfer(
      (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
      (select id from ids where k = 'kitchen'), 5001, 'More than the store has')$$,
  'RZI01', NULL,
  'INV-S3-05: a transfer of more than the source holds is refused');

select is(
  (select count(*)::int from inventory.movements where reason = 'More than the store has'),
  0,
  'INV-S3-06: and neither leg was written');

select throws_ok(
  $$select * from app.inventory_transfer(
      (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
      (select id from ids where k = 'store'), 100, 'Nowhere')$$,
  'RZI05', NULL,
  'INV-S3-07: a transfer to the same location is refused');

select throws_ok(
  $$select * from app.inventory_transfer(
      (select id from ids where k = 'flour'), (select id from ids where k = 'store'),
      (select id from ids where k = 'store2'), 100, 'Across Properties')$$,
  'RZI05', NULL,
  'INV-S3-08: a transfer between two scopes is refused');

-- ---------------------------------------------------------------------------
-- 4. Idempotency
-- ---------------------------------------------------------------------------

insert into ids values ('keyed', app.inventory_post_movement(
  'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'cup'),
  (select id from ids where k = 'store'), 'receipt', 100000, 5, 'GRN 4711', 'goods_receipt',
  'c9000009-0000-4000-8000-000000000001', 'grn:4711'));

select is(
  app.inventory_post_movement(
    'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'cup'),
    (select id from ids where k = 'store'), 'receipt', 100000, 5, 'GRN 4711', 'goods_receipt',
    'c9000009-0000-4000-8000-000000000001', 'grn:4711'),
  (select id from ids where k = 'keyed'),
  'INV-S4-01: the same request on the same key returns the movement it made');

select is(
  (select count(*)::int from inventory.movements where idempotency_key = 'grn:4711'),
  1,
  'INV-S4-02: and there is one row for it');

select throws_ok(
  $$select app.inventory_post_movement(
      'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'cup'),
      (select id from ids where k = 'store'), 'receipt', 99999, 5, 'GRN 4711', null, null, 'grn:4711')$$,
  'RZI02', NULL,
  'INV-S4-03: the same key for a different quantity is refused');

select is(
  (select count(*)::int from audit.records
    where action = 'inventory.movement_posted'
      and subject_id = (select id from ids where k = 'keyed')),
  1,
  'INV-S4-04: a replay writes no second audit record');

insert into ids
  select 'keyed_transfer', out_movement_id from app.inventory_transfer(
    (select id from ids where k = 'cup'), (select id from ids where k = 'store'),
    (select id from ids where k = 'kitchen'), 1000, 'Cups to the kitchen', 'transfer:cups:1');

select is(
  (select out_movement_id from app.inventory_transfer(
    (select id from ids where k = 'cup'), (select id from ids where k = 'store'),
    (select id from ids where k = 'kitchen'), 1000, 'Cups to the kitchen', 'transfer:cups:1')),
  (select id from ids where k = 'keyed_transfer'),
  'INV-S4-05: a retried transfer finds its outgoing leg');

select is(
  (select count(*)::int from inventory.movements where item_id = (select id from ids where k = 'cup')),
  3,
  'INV-S4-06: and posts nothing more: the cups have a receipt and one transfer of two legs');

-- ---------------------------------------------------------------------------
-- 5. Reversals
-- ---------------------------------------------------------------------------

insert into ids values ('wrong_delivery', app.inventory_post_movement(
  'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'cup'),
  (select id from ids where k = 'store'), 'receipt', 5000, 5, 'GRN 4712'));

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000007');

select throws_ok(
  $$select app.inventory_reverse_movement((select id from ids where k = 'wrong_delivery'), 'Wrong delivery')$$,
  '42501', 'that cannot be done here',
  'INV-S5-01: a role that may stock but not adjust cannot reverse');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.inventory_reverse_movement((select id from ids where k = 'wrong_delivery'), ' ')$$,
  '23514', NULL,
  'INV-S5-02: a reversal without a reason is refused');

insert into ids values ('reversal', app.inventory_reverse_movement(
  (select id from ids where k = 'wrong_delivery'), 'Delivery refused at the door'));

select is(
  (select delta_milli from inventory.movements where id = (select id from ids where k = 'reversal')),
  -5000::bigint,
  'INV-S5-03: a reversal is the opposite movement');

select is(
  (select reference_id from inventory.movements where id = (select id from ids where k = 'reversal')),
  (select id from ids where k = 'wrong_delivery'),
  'INV-S5-04: and records which movement it answers');

select throws_ok(
  $$select app.inventory_reverse_movement((select id from ids where k = 'wrong_delivery'), 'Again')$$,
  'RZI03', NULL,
  'INV-S5-05: a movement is reversed once');

select throws_ok(
  $$select app.inventory_reverse_movement((select id from ids where k = 'reversal'), 'Undo the undo')$$,
  'RZI03', NULL,
  'INV-S5-06: a reversal is not itself reversed');

insert into ids values ('transfer_reversal', app.inventory_reverse_movement(
  (select id from ids where k = 'transfer_in'), 'The bake was cancelled'));

select is(
  (select count(*)::int from inventory.movements
    where movement_type = 'reversal'
      and reference_id in (select id from ids where k in ('transfer_out', 'transfer_in'))),
  2,
  'INV-S5-07: reversing one leg of a transfer reverses both');

select is(
  (select on_hand_milli from inventory.stock_on_hand
    where item_id = (select id from ids where k = 'flour') and location_id = (select id from ids where k = 'store')),
  8000::bigint,
  'INV-S5-08: and the source has its stock back');

select app.inventory_post_movement(
  'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
  (select id from ids where k = 'store'), 'issue', -7500, null, 'Bread run');
insert into ids values ('late_delivery', app.inventory_post_movement(
  'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
  (select id from ids where k = 'store'), 'receipt', 1000, 300, 'Late delivery'));
select app.inventory_post_movement(
  'c4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
  (select id from ids where k = 'store'), 'issue', -1000, null, 'Used it at once');

select throws_ok(
  $$select app.inventory_reverse_movement((select id from ids where k = 'late_delivery'), 'Take it back')$$,
  'RZI01', NULL,
  'INV-S5-09: a reversal that would take a location below zero is refused, like any movement');

select is(
  (select count(*)::int from inventory.movements where reference_id = (select id from ids where k = 'late_delivery')),
  0,
  'INV-S5-10: and nothing of it was written');

-- ---------------------------------------------------------------------------
-- 6. Stock counts. At the store the ledger says 500 flour and 99000 cups.
-- ---------------------------------------------------------------------------

insert into ids values ('count', app.inventory_start_stock_count(
  (select id from ids where k = 'store'), 'Month end'));

select app.inventory_record_count_line(
  (select id from ids where k = 'count'), (select id from ids where k = 'flour'), 800);
select app.inventory_record_count_line(
  (select id from ids where k = 'count'), (select id from ids where k = 'cup'), 98500);

select is(
  (select count(*)::int from inventory.stock_count_lines where count_id = (select id from ids where k = 'count')),
  2,
  'INV-S6-01: a count holds a line for each item counted');

select app.inventory_record_count_line(
  (select id from ids where k = 'count'), (select id from ids where k = 'flour'), 300);

select is(
  (select counted_milli from inventory.stock_count_lines
    where count_id = (select id from ids where k = 'count') and item_id = (select id from ids where k = 'flour')),
  300::bigint,
  'INV-S6-02: counting an item again replaces what was entered');

select throws_ok(
  $$select app.inventory_record_count_line(
      (select id from ids where k = 'count'), (select id from ids where k = 'flour'), -1)$$,
  '23514', NULL,
  'INV-S6-03: a counted quantity is not negative');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000007');

select throws_ok(
  $$select app.inventory_post_stock_count((select id from ids where k = 'count'))$$,
  '42501', 'that cannot be done here',
  'INV-S6-04: posting a count needs inventory.adjust, which a role that only manages does not hold');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000001');

select is(
  app.inventory_post_stock_count((select id from ids where k = 'count')),
  2,
  'INV-S6-05: posting writes one adjustment for each line that differs from the ledger');

select is(
  (select array_agg(delta_milli order by delta_milli)
     from inventory.movements
    where movement_type = 'count_adjustment'
      and reference_id = (select id from ids where k = 'count')),
  array[-500, -200]::bigint[],
  'INV-S6-06: each is the counted quantity less the ledger: 300 against 500 flour, 98500 against 99000 cups');

select is(
  (select system_milli::text || '/' || variance_milli::text from inventory.stock_count_lines
    where count_id = (select id from ids where k = 'count') and item_id = (select id from ids where k = 'flour')),
  '500/-200',
  'INV-S6-07: the line keeps the system figure it was made against and the variance');

select is(
  (select on_hand_milli from inventory.stock_on_hand
    where item_id = (select id from ids where k = 'flour') and location_id = (select id from ids where k = 'store')),
  300::bigint,
  'INV-S6-08: after posting, the ledger says what was counted');

select throws_ok(
  $$select app.inventory_post_stock_count((select id from ids where k = 'count'))$$,
  'RZI04', NULL,
  'INV-S6-09: a count is posted once');

select throws_ok(
  $$select app.inventory_record_count_line(
      (select id from ids where k = 'count'), (select id from ids where k = 'flour'), 100)$$,
  'RZI04', NULL,
  'INV-S6-10: and its lines are history once it is');

insert into ids values ('empty_count', app.inventory_start_stock_count(
  (select id from ids where k = 'kitchen'), null));

select throws_ok(
  $$select app.inventory_post_stock_count((select id from ids where k = 'empty_count'))$$,
  'RZI04', NULL,
  'INV-S6-11: a count with nothing counted is not posted');

select lives_ok(
  $$select app.inventory_cancel_stock_count((select id from ids where k = 'empty_count'))$$,
  'INV-S6-12: a draft is cancelled, and stays on record');

select throws_ok(
  $$select app.inventory_post_stock_count((select id from ids where k = 'empty_count'))$$,
  'RZI04', NULL,
  'INV-S6-13: a cancelled count is not posted');

reset role;

select throws_ok(
  $$update inventory.stock_count_lines set counted_milli = 1
     where count_id = (select id from ids where k = 'count')$$,
  'RZI04', NULL,
  'INV-S6-14: the lines of a posted count are frozen against the table owner too');

select throws_ok(
  $$update inventory.stock_counts set status = 'draft' where id = (select id from ids where k = 'count')$$,
  'RZI04', NULL,
  'INV-S6-15: a posted count never goes back to draft');

-- ---------------------------------------------------------------------------
-- 7. Audit and outbox, written by the command that made the change
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from audit.records
    where action = 'inventory.movement_posted'
      and organization_id = 'c2000002-0000-4000-8000-000000000001'
      and actor_id = 'c1000001-0000-4000-8000-000000000001'
      and location_id = 'c4000004-0000-4000-8000-000000000001'
      and reason is not null),
  (select count(*)::int from inventory.movements
    where movement_type in ('receipt', 'issue')
      and organization_id = 'c2000002-0000-4000-8000-000000000001'),
  'INV-S7-01: every receipt and issue has an audit record naming who, where and why');

select is(
  (select count(*)::int from audit.records
    where action = 'inventory.movement_reversed'
      and subject_id in (select id from ids where k in ('wrong_delivery', 'transfer_in'))
      and reason in ('Delivery refused at the door', 'The bake was cancelled')),
  2,
  'INV-S7-02: a reversal is audited against the movement it answers, with its reason');

select is(
  (select count(*)::int from audit.records
    where action = 'inventory.stock_transferred' and organization_id = 'c2000002-0000-4000-8000-000000000001'),
  2,
  'INV-S7-03: a transfer is audited once, not once a leg, and a replay or a refusal writes none');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'inventory.movement_posted'
      and organization_id = 'c2000002-0000-4000-8000-000000000001'),
  (select count(*)::int from inventory.movements where organization_id = 'c2000002-0000-4000-8000-000000000001'),
  'INV-S7-04: every movement publishes inventory.movement_posted, and nothing else does');

select is(
  (select array_agg(n order by n) from (
     select count(*)::int as n from outbox.events
      where event_type = 'inventory.low_stock_reached'
        and payload ->> 'itemId' = (select id::text from ids where k = 'flour')
      group by payload ->> 'locationId') as per_location),
  array[1, 2],
  'INV-S7-05: low stock is published when a location crosses its reorder level, not at every movement below it');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'inventory.low_stock_reached'
      and payload ->> 'itemId' = (select id::text from ids where k = 'cup')),
  0,
  'INV-S7-06: an item with no reorder level is never low');

select is(
  (select (context ->> 'adjustments')::int from audit.records
    where action = 'inventory.stock_count_posted' and subject_id = (select id from ids where k = 'count')),
  2,
  'INV-S7-07: a posted count is audited with how many adjustments it made');

-- ---------------------------------------------------------------------------
-- 9. Reads, once there is something to read. Section 1 asked the same of empty
-- tables; a policy opened to everyone passes that and fails here.
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000002');

select is(
  (select count(*)::int from inventory.movements)
    + (select count(*)::int from inventory.stock_on_hand)
    + (select count(*)::int from inventory.stock_counts)
    + (select count(*)::int from inventory.stock_count_lines)
    + (select count(*)::int from inventory.items)
    + (select count(*)::int from inventory.locations),
  0,
  'INV-S9-01: another Organization''s Owner reads nothing of this one: no movement, balance, count, line, item or location');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000004');

select is(
  (select count(*)::int from inventory.movements)
    + (select count(*)::int from inventory.stock_on_hand)
    + (select count(*)::int from inventory.stock_counts)
    + (select count(*)::int from inventory.stock_count_lines)
    + (select count(*)::int from inventory.locations
        where scope_id = 'c4000004-0000-4000-8000-000000000001'),
  0,
  'INV-S9-02: a Manager assigned to the other Property reads nothing held at this one');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000006');

select is(
  (select count(*)::int from inventory.movements)
    + (select count(*)::int from inventory.stock_on_hand)
    + (select count(*)::int from inventory.stock_counts)
    + (select count(*)::int from inventory.stock_count_lines)
    + (select count(*)::int from inventory.items),
  0,
  'INV-S9-03: a role with no inventory permission reads no ledger, balance, count or item');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000005');

select ok(
  (select count(*) from inventory.movements) > 0
  and (select count(*) from inventory.stock_on_hand) > 0
  and (select count(*) from inventory.stock_counts) > 0
  and (select count(*) from inventory.stock_count_lines) > 0,
  'INV-S9-04: Housekeeping, which holds inventory.view, reads the ledger, balances and counts');

reset role;
set local role ranza_app;
select app.set_request_context('c1000001-0000-4000-8000-000000000003');

select is(
  (select count(*)::int from inventory.locations where scope_id = 'c4000004-0000-4000-8000-000000000002'),
  0,
  'INV-S9-05: the Manager of the first Property reads no location of the second');

reset role;

-- ---------------------------------------------------------------------------
-- 8. The permissions and the grants
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(key order by key) from public.staff_permissions where module_key = 'inventory'),
  array['inventory.adjust', 'inventory.manage', 'inventory.view']::text[],
  'INV-S8-01: the catalogue holds the three permissions, under the inventory Entitlement');

select is(
  (select count(*)::int from public.staff_roles
    where organization_id is null and key in ('owner', 'manager')
      and permissions @> array['inventory.view', 'inventory.manage', 'inventory.adjust']),
  2,
  'INV-S8-02: the shipped Owner and Manager roles hold all three');

select is(
  (select array_agg(key || ':' || (select count(*)::int from unnest(permissions) p where p like 'inventory.%') order by key)
     from public.staff_roles
    where organization_id is null and key in ('housekeeping', 'front_desk', 'finance')),
  array['finance:0', 'front_desk:0', 'housekeeping:1']::text[],
  'INV-S8-03: Housekeeping may read, and the front desk and Finance hold none');

select is_empty(
  $$select c.relname || ' ' || a.privilege_type
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) as a
     where n.nspname = 'inventory' and c.relkind in ('r', 'v')
       and (a.grantee in ('ranza_app'::regrole, 'ranza_worker'::regrole, 'ranza_auth'::regrole)
            or a.grantee = 0)
       and a.privilege_type <> 'SELECT'$$,
  'INV-S8-04: no application role holds anything on an inventory table but SELECT, and PUBLIC holds nothing');

select is(
  (select count(*)::int from pg_class as c
     join pg_namespace as n on n.oid = c.relnamespace
    where n.nspname = 'inventory' and c.relkind = 'r' and c.relrowsecurity and c.relforcerowsecurity),
  5,
  'INV-S8-05: all five tables are under forced row-level security');

select ok(
  not has_function_privilege('ranza_worker',
        'app.inventory_post_movement(uuid, uuid, uuid, text, bigint, bigint, text, text, uuid, text)', 'execute')
  and not has_function_privilege('ranza_auth',
        'app.inventory_post_movement(uuid, uuid, uuid, text, bigint, bigint, text, text, uuid, text)', 'execute')
  and has_function_privilege('ranza_app',
        'app.inventory_post_movement(uuid, uuid, uuid, text, bigint, bigint, text, text, uuid, text)', 'execute')
  and not has_function_privilege('ranza_app',
        'inventory.write_movement(uuid, uuid, uuid, uuid, text, bigint, bigint, text, text, text, uuid, uuid, text, uuid)', 'execute'),
  'INV-S8-06: the commands are executable by the application role alone, and the helpers behind them by nobody');

-- What COMMIT would check: every transfer leg names a leg that exists. The
-- suite rolls back, so without this the deferred pair check is never run.
set constraints all immediate;

select * from finish();
rollback;
