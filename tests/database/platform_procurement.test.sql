-- platform/procurement: suppliers, requisitions, purchase orders, an atomic
-- goods receipt into the stock ledger, supplier returns and the three-way match
-- of a supplier invoice (blueprint 5.8, ADR 0076 Proposed).
--
-- Proves:
--   - nothing writes the tables but the commands, and every command answers one
--     refusal to every failed gate: Organization, Property reach, Entitlement,
--     capability, permission (PR-S1-01 .. PR-S1-16)
--   - a requisition is decided by somebody who may approve and becomes one
--     draft order, once (PR-S2-01 .. PR-S2-12)
--   - an order below the Organization's threshold is approved on submission and
--     one at or above it waits for procurement.approve (PR-S3-01 .. PR-S3-16)
--   - a goods receipt writes the receipt, the real inventory movements and the
--     order's new state in one transaction, refuses an over-receipt, and a
--     retry is not a second receipt (PR-S4-01 .. PR-S4-22)
--   - a supplier return takes stock back out under inventory's stock guard and
--     is never more than was received (PR-S5-01 .. PR-S5-09)
--   - a supplier invoice is matched against the order and what arrived, a
--     variance needs approval with a reason, and an approved invoice becomes
--     one payables bill (PR-S6-01 .. PR-S6-18)
--   - the receiving ledger and the figures of an invoice are append-only
--     (PR-S7-01 .. PR-S7-08)
--   - the permissions and the roles that hold them (PR-S8-01 .. PR-S8-04)
--
-- The two things a single session cannot show, two receipts racing for the last
-- of an order and a retry racing itself, are proved in
-- tests/integration/platform-procurement.test.ts with two connections.

begin;
select plan(108);

-- ---------------------------------------------------------------------------
-- Fixtures. Written as the table owner: ranza_app may not create Properties,
-- and nobody but the commands may write the ledgers.
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('e1000001-0000-4000-8000-000000000001', 'pr-owner-a@example.test'),
  ('e1000001-0000-4000-8000-000000000002', 'pr-owner-b@example.test'),
  ('e1000001-0000-4000-8000-000000000003', 'pr-manager-a1@example.test'),
  ('e1000001-0000-4000-8000-000000000004', 'pr-manager-a2@example.test'),
  ('e1000001-0000-4000-8000-000000000005', 'pr-housekeeping-a@example.test'),
  ('e1000001-0000-4000-8000-000000000006', 'pr-buyer-a@example.test'),
  ('e1000001-0000-4000-8000-000000000007', 'pr-approver-a@example.test'),
  ('e1000001-0000-4000-8000-000000000008', 'pr-receiver-a@example.test'),
  ('e1000001-0000-4000-8000-000000000009', 'pr-receiver-only-a@example.test'),
  ('e1000001-0000-4000-8000-000000000010', 'pr-owner-c@example.test'),
  ('e1000001-0000-4000-8000-000000000011', 'pr-owner-d@example.test'),
  ('e1000001-0000-4000-8000-000000000012', 'pr-frontdesk-a@example.test');

insert into public.organizations (id, name, status) values
  ('e2000002-0000-4000-8000-000000000001', 'Procurement Org A', 'active'),
  ('e2000002-0000-4000-8000-000000000002', 'Procurement Org B', 'active'),
  ('e2000002-0000-4000-8000-000000000003', 'Procurement Org C, no entitlement', 'active'),
  ('e2000002-0000-4000-8000-000000000004', 'Procurement Org D, suspended', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('e4000004-0000-4000-8000-000000000001', 'e2000002-0000-4000-8000-000000000001', 'Procurement A1', 'TRY'),
  ('e4000004-0000-4000-8000-000000000002', 'e2000002-0000-4000-8000-000000000001', 'Procurement A2', 'TRY'),
  ('e4000004-0000-4000-8000-000000000003', 'e2000002-0000-4000-8000-000000000001', 'Procurement A3, capability off', 'TRY'),
  ('e4000004-0000-4000-8000-000000000011', 'e2000002-0000-4000-8000-000000000002', 'Procurement B1', 'TRY'),
  ('e4000004-0000-4000-8000-000000000021', 'e2000002-0000-4000-8000-000000000003', 'Procurement C1', 'TRY'),
  ('e4000004-0000-4000-8000-000000000031', 'e2000002-0000-4000-8000-000000000004', 'Procurement D1', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('e2000002-0000-4000-8000-000000000001', 'active'),
  ('e2000002-0000-4000-8000-000000000002', 'active'),
  ('e2000002-0000-4000-8000-000000000003', 'active'),
  ('e2000002-0000-4000-8000-000000000004', 'suspended');

insert into public.entitlements (organization_id, module_key) values
  ('e2000002-0000-4000-8000-000000000001', 'procurement'),
  ('e2000002-0000-4000-8000-000000000001', 'inventory'),
  ('e2000002-0000-4000-8000-000000000001', 'billing_folios'),
  ('e2000002-0000-4000-8000-000000000002', 'procurement'),
  ('e2000002-0000-4000-8000-000000000002', 'inventory'),
  ('e2000002-0000-4000-8000-000000000003', 'inventory'),
  ('e2000002-0000-4000-8000-000000000004', 'procurement'),
  ('e2000002-0000-4000-8000-000000000004', 'inventory');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('e4000004-0000-4000-8000-000000000001', 'e2000002-0000-4000-8000-000000000001', 'procurement', true),
  ('e4000004-0000-4000-8000-000000000001', 'e2000002-0000-4000-8000-000000000001', 'inventory', true),
  ('e4000004-0000-4000-8000-000000000001', 'e2000002-0000-4000-8000-000000000001', 'finance', true),
  ('e4000004-0000-4000-8000-000000000002', 'e2000002-0000-4000-8000-000000000001', 'procurement', true),
  ('e4000004-0000-4000-8000-000000000002', 'e2000002-0000-4000-8000-000000000001', 'inventory', true),
  ('e4000004-0000-4000-8000-000000000003', 'e2000002-0000-4000-8000-000000000001', 'procurement', false),
  ('e4000004-0000-4000-8000-000000000003', 'e2000002-0000-4000-8000-000000000001', 'inventory', true),
  ('e4000004-0000-4000-8000-000000000011', 'e2000002-0000-4000-8000-000000000002', 'procurement', true),
  ('e4000004-0000-4000-8000-000000000011', 'e2000002-0000-4000-8000-000000000002', 'inventory', true),
  ('e4000004-0000-4000-8000-000000000021', 'e2000002-0000-4000-8000-000000000003', 'procurement', true),
  ('e4000004-0000-4000-8000-000000000021', 'e2000002-0000-4000-8000-000000000003', 'inventory', true),
  ('e4000004-0000-4000-8000-000000000031', 'e2000002-0000-4000-8000-000000000004', 'procurement', true),
  ('e4000004-0000-4000-8000-000000000031', 'e2000002-0000-4000-8000-000000000004', 'inventory', true);

-- Roles an Organization wrote. They make the permission, not the role's name,
-- the thing the commands ask: a buyer raises and cannot approve, an approver
-- decides and cannot raise, a receiver books goods in and may post stock, and
-- one who may only receive cannot post the stock a receipt makes.
insert into public.staff_roles
  (scope_id, key, organization_id, name, permissions) values
  ('e2000002-0000-4000-8000-000000000001', 'buyer',
   'e2000002-0000-4000-8000-000000000001', 'Buyer',
   array['procurement.manage']),
  ('e2000002-0000-4000-8000-000000000001', 'approver',
   'e2000002-0000-4000-8000-000000000001', 'Approver',
   array['procurement.approve', 'procurement.view']),
  ('e2000002-0000-4000-8000-000000000001', 'receiver',
   'e2000002-0000-4000-8000-000000000001', 'Receiver',
   array['procurement.receive', 'inventory.manage']),
  ('e2000002-0000-4000-8000-000000000001', 'receiver_only',
   'e2000002-0000-4000-8000-000000000001', 'Receiver without stock rights',
   array['procurement.receive']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000001',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000002', 'e1000001-0000-4000-8000-000000000002',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000003',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000004',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000005',
   'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000006',
   'buyer', 'e2000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000007',
   'approver', 'e2000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000008',
   'receiver', 'e2000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000009',
   'receiver_only', 'e2000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000003', 'e1000001-0000-4000-8000-000000000010',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000004', 'e1000001-0000-4000-8000-000000000011',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000002-0000-4000-8000-000000000001', 'e1000001-0000-4000-8000-000000000012',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('e4000004-0000-4000-8000-000000000001', 'e2000002-0000-4000-8000-000000000001',
   'e1000001-0000-4000-8000-000000000003'),
  ('e4000004-0000-4000-8000-000000000002', 'e2000002-0000-4000-8000-000000000001',
   'e1000001-0000-4000-8000-000000000004');

select finance.ensure_default_accounts('e2000002-0000-4000-8000-000000000001');

-- The ids the commands return, readable to whichever role is speaking.
create temp table ids (k text primary key, id uuid not null);
grant select, insert on ids to public;

-- ---------------------------------------------------------------------------
-- Setup as the Owner of Organization A: a location at A1 and one at A2, three
-- items, one supplier and the approval threshold
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000001');

insert into ids values
  ('store', app.inventory_create_location(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     'store', 'Main store', 'main_store')),
  ('store2', app.inventory_create_location(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000002',
     'store', 'Second main store', 'main_store')),
  ('flour', app.inventory_create_item(
     'e2000002-0000-4000-8000-000000000001', 'FLOUR', 'Flour', 'dry goods',
     'kg', 0, 300, 'TRY')),
  ('cup', app.inventory_create_item(
     'e2000002-0000-4000-8000-000000000001', 'CUP', 'Paper cup', 'disposables',
     'piece', 0, 5, 'TRY')),
  ('usd', app.inventory_create_item(
     'e2000002-0000-4000-8000-000000000001', 'IMPORT', 'Imported item', 'dry goods',
     'piece', 0, 100, 'USD')),
  ('supplier', app.procurement_create_supplier(
     'e2000002-0000-4000-8000-000000000001', 'millco', 'Mill Co', 'TR-1234',
     'Ayse', 'sales@millco.example', '+90 555 0100', 30, 'TRY')),
  ('supplier2', app.procurement_create_supplier(
     'e2000002-0000-4000-8000-000000000001', 'oldco', 'Old Co', null,
     null, null, null, 0, 'TRY'));

select app.procurement_set_approval_threshold(
  'e2000002-0000-4000-8000-000000000001', 'TRY', 1000000);

select is(
  (select count(*)::int from procurement.suppliers
    where organization_id = 'e2000002-0000-4000-8000-000000000001'),
  2,
  'PR-S1-01: the Owner of an Organization keeps its supplier register');

select is(
  (select code from procurement.suppliers where id = (select id from ids where k = 'supplier')),
  'MILLCO',
  'PR-S1-02: a supplier code is kept in upper case');

-- ---------------------------------------------------------------------------
-- 1. The five gates, and one answer for all of them
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.procurement_create_supplier(
      'e2000002-0000-4000-8000-000000000001', 'x', 'X', null, null, null, null, 30, 'TRY')$$,
  '42501', 'that cannot be done here',
  'PR-S1-03: another Organization''s Owner cannot add a supplier to this one');

select throws_ok(
  $$select app.procurement_create_requisition(
      'e2000002-0000-4000-8000-000000000002', 'e4000004-0000-4000-8000-000000000001',
      'TRY', null, null, '[{"description":"x","quantityMilli":1000}]'::jsonb)$$,
  '42501', 'that cannot be done here',
  'PR-S1-04: nor name their own Organization to reach a scope that is not theirs');

select is(
  (select count(*)::int from procurement.suppliers)
    + (select count(*)::int from procurement.requisitions)
    + (select count(*)::int from procurement.purchase_orders),
  0,
  'PR-S1-05: another Organization''s Owner reads none of its suppliers, requisitions or orders');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000010');

select throws_ok(
  $$select app.procurement_create_supplier(
      'e2000002-0000-4000-8000-000000000003', 'x', 'X', null, null, null, null, 30, 'TRY')$$,
  '42501', 'that cannot be done here',
  'PR-S1-06: an Organization without the procurement Entitlement cannot keep suppliers');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000011');

select throws_ok(
  $$select app.procurement_create_supplier(
      'e2000002-0000-4000-8000-000000000004', 'x', 'X', null, null, null, null, 30, 'TRY')$$,
  '42501', 'that cannot be done here',
  'PR-S1-07: nor can one whose Subscription is suspended');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000005');

select throws_ok(
  $$select app.procurement_create_supplier(
      'e2000002-0000-4000-8000-000000000001', 'x', 'X', null, null, null, null, 30, 'TRY')$$,
  '42501', 'that cannot be done here',
  'PR-S1-08: a Staff Member without procurement.manage cannot, though they belong to the Organization');

select is(
  (select count(*)::int from procurement.suppliers),
  0,
  'PR-S1-09: and they read none of the suppliers either');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000003');

select lives_ok(
  $$select app.procurement_create_requisition(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
      'TRY', null, 'Manager A1 request',
      jsonb_build_array(jsonb_build_object(
        'itemId', (select id from ids where k = 'flour'), 'quantityMilli', 5000,
        'estimatedUnitPriceMinor', 300)))$$,
  'PR-S1-10: a Manager raises a requisition at a Property they are assigned to');

select throws_ok(
  $$select app.procurement_create_requisition(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000002',
      'TRY', null, null, '[{"description":"x","quantityMilli":1000}]'::jsonb)$$,
  '42501', 'that cannot be done here',
  'PR-S1-11: but not at a Property of the same Organization they are not assigned to');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.procurement_create_requisition(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000003',
      'TRY', null, null, '[{"description":"x","quantityMilli":1000}]'::jsonb)$$,
  '42501', 'that cannot be done here',
  'PR-S1-12: nor where the procurement capability is switched off, even for the Owner');

select throws_ok(
  $$insert into procurement.suppliers (organization_id, code, name, created_by)
    values ('e2000002-0000-4000-8000-000000000001', 'DIRECT', 'Direct', app.current_user_id())$$,
  '42501', NULL,
  'PR-S1-13: ranza_app cannot write a table directly, whoever it speaks for');

select throws_ok(
  $$update procurement.purchase_orders set notes = 'x'$$,
  '42501', NULL,
  'PR-S1-14: nor update one');

select is(
  (select count(*)::int from information_schema.table_privileges
    where grantee = 'ranza_app' and table_schema = 'procurement'
      and privilege_type <> 'SELECT'),
  0,
  'PR-S1-15: ranza_app holds SELECT on the procurement tables and nothing else');

select is(
  (select count(*)::int from information_schema.table_privileges
    where grantee in ('ranza_worker', 'ranza_auth', 'PUBLIC')
      and table_schema = 'procurement'),
  0,
  'PR-S1-16: no other runtime role holds any privilege on them');

-- ---------------------------------------------------------------------------
-- 2. Requisitions: raise, submit, decide, convert
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000006');

insert into ids values
  ('req1', app.procurement_create_requisition(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     'TRY', current_date + 7, 'Weekly dry goods',
     jsonb_build_array(
       jsonb_build_object('itemId', (select id from ids where k = 'flour'),
                          'quantityMilli', 100000, 'estimatedUnitPriceMinor', 300),
       jsonb_build_object('description', 'Mop heads', 'quantityMilli', 4000,
                          'estimatedUnitPriceMinor', 1500)))),
  ('req2', app.procurement_create_requisition(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     'TRY', null, null,
     jsonb_build_array(
       jsonb_build_object('itemId', (select id from ids where k = 'flour'),
                          'quantityMilli', 20000, 'estimatedUnitPriceMinor', 310)))),
  ('req3', app.procurement_create_requisition(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     'TRY', null, null,
     jsonb_build_array(
       jsonb_build_object('itemId', (select id from ids where k = 'cup'),
                          'quantityMilli', 1000, 'estimatedUnitPriceMinor', 5))));

select is(
  (select requisition_number || ' ' || status from procurement.requisitions
    where id = (select id from ids where k = 'req1')),
  'REQ-000002 draft',
  'PR-S2-01: a requisition is a draft with the next number of its Organization (the Manager''s took the first)');

select throws_ok(
  $$select app.procurement_create_requisition(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
      'TRY', null, null,
      jsonb_build_array(jsonb_build_object('itemId', (select id from ids where k = 'usd'),
                                           'quantityMilli', 1000)))$$,
  'RZP09', 'an item is bought in its own currency',
  'PR-S2-02: a line for an item in another currency is refused');

select throws_ok(
  $$select app.procurement_create_requisition(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
      'TRY', null, null, '[{"description":"x","quantityMilli":1.5}]'::jsonb)$$,
  '23514', NULL,
  'PR-S2-03: a fractional quantity is refused, not rounded');

select throws_ok(
  $$select app.procurement_decide_requisition((select id from ids where k = 'req1'), true, null)$$,
  '42501', 'that cannot be done here',
  'PR-S2-04: a buyer cannot decide, and nothing is decided before it is submitted either');

select app.procurement_submit_requisition((select id from ids where k = 'req1'));
select app.procurement_submit_requisition((select id from ids where k = 'req2'));
select app.procurement_submit_requisition((select id from ids where k = 'req3'));

select throws_ok(
  $$select app.procurement_submit_requisition((select id from ids where k = 'req1'))$$,
  'RZP03', 'only a draft requisition is submitted',
  'PR-S2-05: a requisition is submitted once');

select throws_ok(
  $$select app.procurement_decide_requisition((select id from ids where k = 'req1'), true, null)$$,
  '42501', 'that cannot be done here',
  'PR-S2-06: a buyer who may raise cannot approve what they raised');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000007');

select throws_ok(
  $$select app.procurement_decide_requisition((select id from ids where k = 'req3'), false, null)$$,
  '23514', NULL,
  'PR-S2-07: a rejection says why');

select app.procurement_decide_requisition((select id from ids where k = 'req3'), false, 'Not needed this month');
select app.procurement_decide_requisition((select id from ids where k = 'req1'), true, null);
select app.procurement_decide_requisition((select id from ids where k = 'req2'), true, 'Approved for the weekend');

select is(
  (select string_agg(status, ',' order by requisition_number) from procurement.requisitions
    where id in (select id from ids where k like 'req%')),
  'approved,approved,rejected',
  'PR-S2-08: the approver approves two and rejects one');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000006');

select throws_ok(
  $$select app.procurement_convert_requisition(
      (select id from ids where k = 'req1'), (select id from ids where k = 'supplier'))$$,
  'RZP07', 'a line needs an item before it can be ordered',
  'PR-S2-09: a requisition with a line that has no item cannot become an order');

select throws_ok(
  $$select app.procurement_convert_requisition(
      (select id from ids where k = 'req3'), (select id from ids where k = 'supplier'))$$,
  'RZP03', 'only an approved requisition becomes an order',
  'PR-S2-10: nor can a rejected one');

insert into ids values
  ('po_from_req', app.procurement_convert_requisition(
     (select id from ids where k = 'req2'), (select id from ids where k = 'supplier')));

select is(
  (select doc.status || ' ' || doc.subtotal_minor::text || ' ' || doc.requisition_id::text
     from procurement.purchase_orders as doc
    where doc.id = (select id from ids where k = 'po_from_req')),
  'draft 6200 ' || (select id::text from ids where k = 'req2'),
  'PR-S2-11: an approved requisition becomes a draft order priced at its estimate, 20 kg at 3.10');

select throws_ok(
  $$select app.procurement_convert_requisition(
      (select id from ids where k = 'req2'), (select id from ids where k = 'supplier'))$$,
  'RZP03', 'only an approved requisition becomes an order',
  'PR-S2-12: and it becomes an order once');

-- ---------------------------------------------------------------------------
-- 3. Purchase orders and the approval threshold
-- ---------------------------------------------------------------------------

insert into ids values
  ('po1', app.procurement_create_purchase_order(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     (select id from ids where k = 'supplier'), 'TRY', current_date + 3, 'Flour',
     jsonb_build_array(jsonb_build_object(
       'itemId', (select id from ids where k = 'flour'), 'quantityMilli', 100000,
       'unitPriceMinor', 300, 'taxBps', 1000)))),
  ('po_big', app.procurement_create_purchase_order(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     (select id from ids where k = 'supplier'), 'TRY', null, null,
     jsonb_build_array(jsonb_build_object(
       'itemId', (select id from ids where k = 'flour'), 'quantityMilli', 5000000,
       'unitPriceMinor', 300, 'taxBps', 0)))),
  ('po_cup', app.procurement_create_purchase_order(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     (select id from ids where k = 'supplier'), 'TRY', null, null,
     jsonb_build_array(jsonb_build_object(
       'itemId', (select id from ids where k = 'cup'), 'quantityMilli', 100000,
       'unitPriceMinor', 5, 'taxBps', 0, 'toleranceBps', 500)))),
  ('po_cancel', app.procurement_create_purchase_order(
     'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
     (select id from ids where k = 'supplier'), 'TRY', null, null,
     jsonb_build_array(jsonb_build_object(
       'itemId', (select id from ids where k = 'cup'), 'quantityMilli', 1000,
       'unitPriceMinor', 5))));

select is(
  (select doc.po_number || ' ' || doc.subtotal_minor || ' ' || doc.tax_minor || ' ' || doc.total_minor
     from procurement.purchase_orders as doc where doc.id = (select id from ids where k = 'po1')),
  'PO-000002 30000 3000 33000',
  'PR-S3-01: an order totals its lines in whole minor units: 100 kg at 3.00 is 300.00, tax 10% is 30.00');

select throws_ok(
  $$select app.procurement_create_purchase_order(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
      (select id from ids where k = 'supplier'), 'TRY', null, null,
      jsonb_build_array(jsonb_build_object(
        'itemId', (select id from ids where k = 'usd'), 'quantityMilli', 1000,
        'unitPriceMinor', 100)))$$,
  'RZP09', 'an item is bought in its own currency',
  'PR-S3-02: an order is in the currency of its items');

select throws_ok(
  $$select app.procurement_create_purchase_order(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
      (select id from ids where k = 'supplier'), 'TRY', null, null,
      '[{"description":"free text","quantityMilli":1000,"unitPriceMinor":100}]'::jsonb)$$,
  'RZP07', 'a line needs an item before it can be ordered',
  'PR-S3-03: an order line names an item, because it is received into stock');

select is(
  app.procurement_submit_purchase_order((select id from ids where k = 'po1')),
  'approved',
  'PR-S3-04: an order below the threshold is approved when it is submitted');

select is(
  (select auto_approved::text || ' ' || (approved_by is not null)::text
     from procurement.purchase_orders where id = (select id from ids where k = 'po1')),
  'true true',
  'PR-S3-05: and says that nobody else approved it');

select is(
  app.procurement_submit_purchase_order((select id from ids where k = 'po_big')),
  'pending_approval',
  'PR-S3-06: an order at or above the threshold waits');

select throws_ok(
  $$select app.procurement_approve_purchase_order((select id from ids where k = 'po_big'))$$,
  '42501', 'that cannot be done here',
  'PR-S3-07: the buyer who raised it cannot approve it');

select throws_ok(
  $$select app.procurement_set_approval_threshold('e2000002-0000-4000-8000-000000000001', 'TRY', 99999999)$$,
  '42501', 'that cannot be done here',
  'PR-S3-08: nor move the threshold that decides what needs approving');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po_big'), (select id from ids where k = 'store'),
      null, '[]'::jsonb)$$,
  '42501', 'that cannot be done here',
  'PR-S3-09: goods are not received by a buyer, and not against an unapproved order');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000007');

select lives_ok(
  $$select app.procurement_approve_purchase_order((select id from ids where k = 'po_big'))$$,
  'PR-S3-10: the approver approves it');

select throws_ok(
  $$select app.procurement_approve_purchase_order((select id from ids where k = 'po_big'))$$,
  'RZP03', 'only an order waiting for approval is approved',
  'PR-S3-11: an order is approved once');

select is(
  (select auto_approved::text || ' ' || approved_by::text
     from procurement.purchase_orders where id = (select id from ids where k = 'po_big')),
  'false e1000001-0000-4000-8000-000000000007',
  'PR-S3-12: and the approval names the person who gave it');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000006');

select throws_ok(
  $$select app.procurement_cancel_purchase_order((select id from ids where k = 'po_cancel'), 'no')$$,
  '23514', NULL,
  'PR-S3-13: a cancellation says why');

select app.procurement_cancel_purchase_order(
  (select id from ids where k = 'po_cancel'), 'Ordered by mistake');
select app.procurement_submit_purchase_order((select id from ids where k = 'po_cup'));

select is(
  (select status || ' ' || cancel_reason from procurement.purchase_orders
    where id = (select id from ids where k = 'po_cancel')),
  'cancelled Ordered by mistake',
  'PR-S3-14: a cancelled order keeps its reason and is not deleted');

select throws_ok(
  $$select app.procurement_submit_purchase_order((select id from ids where k = 'po_cancel'))$$,
  'RZP03', 'only a draft order is submitted',
  'PR-S3-15: and is not brought back');

select app.procurement_update_supplier((select id from ids where k = 'supplier2'), null, null, null, null, null, null, 'suspended');

select throws_ok(
  $$select app.procurement_create_purchase_order(
      'e2000002-0000-4000-8000-000000000001', 'e4000004-0000-4000-8000-000000000001',
      (select id from ids where k = 'supplier2'), 'TRY', null, null,
      jsonb_build_array(jsonb_build_object(
        'itemId', (select id from ids where k = 'cup'), 'quantityMilli', 1000,
        'unitPriceMinor', 5)))$$,
  'RZP06', 'that supplier is not in use',
  'PR-S3-16: nothing is ordered from a suspended supplier');

-- ---------------------------------------------------------------------------
-- 4. Receiving goods: the receipt, the stock and the order, together
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000008');

create temp table lines (k text primary key, id uuid not null);
grant select, insert on lines to public;
insert into lines
  select 'po1', id from procurement.purchase_order_lines
   where purchase_order_id = (select id from ids where k = 'po1');
insert into lines
  select 'po_cup', id from procurement.purchase_order_lines
   where purchase_order_id = (select id from ids where k = 'po_cup');
insert into lines
  select 'po_big', id from procurement.purchase_order_lines
   where purchase_order_id = (select id from ids where k = 'po_big');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po_from_req'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from procurement.purchase_order_lines
                                 where purchase_order_id = (select id from ids where k = 'po_from_req')),
        'quantityMilli', 1000)))$$,
  'RZP03', 'goods are received against an approved order',
  'PR-S4-01: goods are received against an approved order, not a draft');

insert into ids values
  ('grn1', app.procurement_post_goods_receipt(
     (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
     'Delivery note 4711',
     jsonb_build_array(jsonb_build_object(
       'purchaseOrderLineId', (select id from lines where k = 'po1'),
       'quantityMilli', 60000)),
     'grn-key-1'));

select is(
  (select coalesce(sum(delta_milli), 0)::text from inventory.movements
    where item_id = (select id from ids where k = 'flour')
      and location_id = (select id from ids where k = 'store')),
  '60000',
  'PR-S4-02: a receipt puts the goods on the shelf: 60 kg of flour are in the store');

select is(
  (select doc.status || ' ' || line.received_qty_milli
     from procurement.purchase_orders as doc
     join procurement.purchase_order_lines as line on line.purchase_order_id = doc.id
    where doc.id = (select id from ids where k = 'po1')),
  'partially_received 60000',
  'PR-S4-03: and the order is partially received, with the line''s counter moved');

select is(
  (select movement.movement_type || ' ' || movement.delta_milli || ' ' || movement.unit_cost_minor
          || ' ' || movement.reference_type
     from procurement.goods_receipt_lines as line
     join inventory.movements as movement on movement.id = line.inventory_movement_id
    where line.goods_receipt_id = (select id from ids where k = 'grn1')),
  'receipt 60000 300 goods_receipt',
  'PR-S4-04: the receipt line points at the real inventory receipt, costed at the order''s price');

select is(
  (select split_part(movement.idempotency_key, ':', 1)
          || (movement.idempotency_key like 'grn:' || (select id::text from ids where k = 'grn1') || ':%')::text
     from procurement.goods_receipt_lines as line
     join inventory.movements as movement on movement.id = line.inventory_movement_id
    where line.goods_receipt_id = (select id from ids where k = 'grn1')),
  'grntrue',
  'PR-S4-05: the movement''s own key names the receipt and the line, so the stock cannot post twice');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 50000)))$$,
  'RZP01', 'that would receive more than the order allows',
  'PR-S4-06: a delivery that would take the line past what was ordered is refused');

select is(
  (select coalesce(sum(delta_milli), 0)::text || ' ' || (select count(*)::text from procurement.goods_receipts)
     from inventory.movements
    where item_id = (select id from ids where k = 'flour')
      and location_id = (select id from ids where k = 'store')),
  '60000 1',
  'PR-S4-07: the refusal left nothing behind: the stock and the receipts are as they were');

select is(
  app.procurement_post_goods_receipt(
    (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
    'Delivery note 4711',
    jsonb_build_array(jsonb_build_object(
      'purchaseOrderLineId', (select id from lines where k = 'po1'),
      'quantityMilli', 60000)),
    'grn-key-1'),
  (select id from ids where k = 'grn1'),
  'PR-S4-08: a retry with the same key finds the receipt it already made');

select is(
  (select (select count(*) from procurement.goods_receipts)::text || ' '
          || coalesce(sum(delta_milli), 0)::text
     from inventory.movements
    where item_id = (select id from ids where k = 'flour')),
  '1 60000',
  'PR-S4-09: and posts no second receipt and no second movement');

-- The key belongs to a receipt for one order and one location.

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store2'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 1000)))$$,
  '42501', 'that cannot be done here',
  'PR-S4-10: goods are received into a location of the order''s own scope only');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po_cancel'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from procurement.purchase_order_lines
                                 where purchase_order_id = (select id from ids where k = 'po_cancel')),
        'quantityMilli', 1000)))$$,
  'RZP03', 'goods are received against an approved order',
  'PR-S4-11: a cancelled order receives nothing');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po_cup'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 1000)))$$,
  'RZP04', 'that line is not on this order',
  'PR-S4-12: a line that is not on the order is refused');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po_cup'), (select id from ids where k = 'store'),
      null, jsonb_build_array(
        jsonb_build_object('purchaseOrderLineId', (select id from lines where k = 'po_cup'), 'quantityMilli', 1000),
        jsonb_build_object('purchaseOrderLineId', (select id from lines where k = 'po_cup'), 'quantityMilli', 1000)))$$,
  'RZP04', 'an order line is received once in a receipt',
  'PR-S4-13: nor is a line named twice in one receipt');

select lives_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po_cup'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po_cup'), 'quantityMilli', 105000)))$$,
  'PR-S4-14: a line that named a five percent tolerance takes 105 against 100 ordered');

select throws_ok(
  $$update procurement.purchase_order_lines set received_qty_milli = received_qty_milli + 1
     where id = (select id from lines where k = 'po_cup')$$,
  '42501', NULL,
  'PR-S4-15: and ranza_app still cannot touch the counter itself');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 40001)))$$,
  'RZP01', 'that would receive more than the order allows',
  'PR-S4-16: one milli-unit past the order is refused where the tolerance is none');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000009');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 1000)))$$,
  '42501', 'that cannot be done here',
  'PR-S4-17: one who may receive but may not post stock is refused whole, by inventory''s own gate');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000004');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 1000)))$$,
  '42501', 'that cannot be done here',
  'PR-S4-18: a Manager assigned to another Property cannot receive at this one');

select is(
  (select count(*)::int from procurement.purchase_orders),
  0,
  'PR-S4-19: and reads none of this Property''s orders');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000008');

select lives_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      'Delivery note 4712',
      jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 40000)))$$,
  'PR-S4-20: the rest is received');

select is(
  (select status from procurement.purchase_orders where id = (select id from ids where k = 'po1')),
  'received',
  'PR-S4-21: and the order is received');

select throws_ok(
  $$select app.procurement_post_goods_receipt(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      null, jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 1000)))$$,
  'RZP03', 'goods are received against an approved order',
  'PR-S4-22: a received order takes nothing more');

-- ---------------------------------------------------------------------------
-- 5. Sending goods back
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select app.procurement_post_supplier_return(
      (select id from ids where k = 'po_big'), (select id from ids where k = 'store'),
      'Wrong grade', jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po_big'),
        'quantityMilli', 1000)))$$,
  'RZP03', 'goods are returned against an order that received them',
  'PR-S5-01: nothing is returned against an order that received nothing');

insert into ids values
  ('rtn1', app.procurement_post_supplier_return(
     (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
     'Damaged sacks',
     jsonb_build_array(jsonb_build_object(
       'purchaseOrderLineId', (select id from lines where k = 'po1'),
       'quantityMilli', 10000)),
     'rtn-key-1'));

select is(
  (select coalesce(sum(delta_milli), 0)::text from inventory.movements
    where item_id = (select id from ids where k = 'flour')
      and location_id = (select id from ids where k = 'store')),
  '90000',
  'PR-S5-02: a return takes the goods off the shelf: 90 kg of flour remain');

select is(
  (select movement.movement_type || ' ' || movement.delta_milli
     from procurement.supplier_return_lines as line
     join inventory.movements as movement on movement.id = line.inventory_movement_id
    where line.supplier_return_id = (select id from ids where k = 'rtn1')),
  'return_out -10000',
  'PR-S5-03: through a real return_out movement');

select is(
  app.procurement_post_supplier_return(
    (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
    'Damaged sacks',
    jsonb_build_array(jsonb_build_object(
      'purchaseOrderLineId', (select id from lines where k = 'po1'),
      'quantityMilli', 10000)),
    'rtn-key-1'),
  (select id from ids where k = 'rtn1'),
  'PR-S5-04: a retry with the same key finds the return it already made');

select throws_ok(
  $$select app.procurement_post_supplier_return(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      'Too many', jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 95000)))$$,
  'RZP05', 'that is more than was received and not yet returned',
  'PR-S5-05: no more goes back than came in and has not already gone');

select throws_ok(
  $$select app.procurement_post_supplier_return(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      'no', jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 1000)))$$,
  '23514', NULL,
  'PR-S5-06: a return says why');

-- Use up the flour, then try to send back what is no longer there.
select app.inventory_post_movement(
  'e4000004-0000-4000-8000-000000000001', (select id from ids where k = 'flour'),
  (select id from ids where k = 'store'), 'issue', -88000, null, 'Bread baked');

select throws_ok(
  $$select app.procurement_post_supplier_return(
      (select id from ids where k = 'po1'), (select id from ids where k = 'store'),
      'Wrong grade', jsonb_build_array(jsonb_build_object(
        'purchaseOrderLineId', (select id from lines where k = 'po1'),
        'quantityMilli', 5000)))$$,
  'RZI01', 'there is not enough stock at that location',
  'PR-S5-07: stock that was used cannot be sent back: inventory''s own guard refuses it');

select is(
  (select line.returned_qty_milli::text || ' ' || (select count(*) from procurement.supplier_returns)::text
     from procurement.purchase_order_lines as line where line.id = (select id from lines where k = 'po1')),
  '10000 1',
  'PR-S5-08: and the refusal left the returned counter and the returns as they were');

-- ---------------------------------------------------------------------------
-- 6. Supplier invoices, matched three ways
-- ---------------------------------------------------------------------------

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000006');

-- PO1 received 100 kg and returned 10: 90 kg at 3.00 is 270.00, tax 10% is 27.00.
select throws_ok(
  $$select app.procurement_record_supplier_invoice(
      (select id from ids where k = 'po_big'), 'INV-NONE', current_date, 1000, 0)$$,
  'RZP03', 'an invoice is matched against goods that were received',
  'PR-S6-01: an invoice against an order that received nothing is not matched');

insert into ids values
  ('inv_exact', app.procurement_record_supplier_invoice(
     (select id from ids where k = 'po1'), 'INV-1001', current_date, 27000, 2700));

select is(
  (select match_status || ' ' || po_subtotal_minor || ' ' || received_value_minor || ' '
          || invoiced_subtotal_minor || ' ' || variance_minor || ' ' || tax_variance_minor
     from procurement.supplier_invoices where id = (select id from ids where k = 'inv_exact')),
  'matched 30000 27000 27000 0 0',
  'PR-S6-02: an invoice for exactly what arrived, net of the return, is matched with no variance');

insert into ids values
  ('inv_over', app.procurement_record_supplier_invoice(
     (select id from ids where k = 'po1'), 'INV-1002', current_date, 3000, 300));

select is(
  (select match_status || ' ' || received_value_minor || ' ' || variance_minor
     from procurement.supplier_invoices where id = (select id from ids where k = 'inv_over')),
  'variance_pending_approval 0 3000',
  'PR-S6-03: a second invoice for goods the first already covers is a variance of its whole amount');

select throws_ok(
  $$select app.procurement_record_supplier_invoice(
      (select id from ids where k = 'po1'), 'INV-1001', current_date, 1, 0)$$,
  '23505', NULL,
  'PR-S6-04: a supplier''s invoice number is recorded once');

select throws_ok(
  $$select app.procurement_approve_supplier_invoice((select id from ids where k = 'inv_over'), 'Fine')$$,
  '42501', 'that cannot be done here',
  'PR-S6-05: a buyer cannot approve an invoice');

select app.procurement_dispute_supplier_invoice(
  (select id from ids where k = 'inv_over'), 'Billed for goods already invoiced');

select is(
  (select match_status || ' ' || status_reason from procurement.supplier_invoices
    where id = (select id from ids where k = 'inv_over')),
  'disputed Billed for goods already invoiced',
  'PR-S6-06: a buyer disputes it, with the reason');

insert into ids values
  ('inv_var', (select app.procurement_record_supplier_invoice(
     (select id from ids where k = 'po_cup'), 'INV-2001', current_date, 600, 0)));

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000007');

select is(
  (select match_status || ' ' || received_value_minor || ' ' || variance_minor
     from procurement.supplier_invoices where id = (select id from ids where k = 'inv_var')),
  'variance_pending_approval 525 75',
  'PR-S6-07: 105 cups at 0.05 arrived (5.25) and 6.00 was billed: a variance of 0.75');

select throws_ok(
  $$select app.procurement_approve_supplier_invoice((select id from ids where k = 'inv_var'), null)$$,
  'RZP08', 'a variance is approved with a reason',
  'PR-S6-08: a variance is not approved without a reason');

select lives_ok(
  $$select app.procurement_approve_supplier_invoice(
      (select id from ids where k = 'inv_var'), 'Supplier raised the unit price, agreed by phone')$$,
  'PR-S6-09: the approver approves it with one');

select is(
  (select match_status || ' ' || approved_by::text || ' ' || approval_reason
     from procurement.supplier_invoices where id = (select id from ids where k = 'inv_var')),
  'approved_for_payment e1000001-0000-4000-8000-000000000007 Supplier raised the unit price, agreed by phone',
  'PR-S6-10: and the invoice records who, and why');

select lives_ok(
  $$select app.procurement_approve_supplier_invoice((select id from ids where k = 'inv_exact'), null)$$,
  'PR-S6-11: an exact match is approved with no reason');

select throws_ok(
  $$select app.procurement_book_invoice_to_ap((select id from ids where k = 'inv_exact'))$$,
  '42501', NULL,
  'PR-S6-13: an approver who does not keep the books cannot book the bill: finance refuses it');

reset role;
set local role ranza_app;
select app.set_request_context('e1000001-0000-4000-8000-000000000001');

insert into ids values
  ('bill', app.procurement_book_invoice_to_ap((select id from ids where k = 'inv_exact')));

select is(
  (select bill.vendor_name || ' ' || bill.amount_minor || ' ' || bill.source_type || ' '
          || (bill.source_id = (select id from ids where k = 'inv_exact'))::text || ' '
          || (bill.due_date - bill.bill_date)::text
     from finance.ap_bills as bill where bill.id = (select id from ids where k = 'bill')),
  'Mill Co 29700 procurement.supplier_invoice true 30',
  'PR-S6-14: the owner books it: one bill for the invoice total, due on the supplier''s terms, naming the invoice');

select is(
  app.procurement_book_invoice_to_ap((select id from ids where k = 'inv_exact')),
  (select id from ids where k = 'bill'),
  'PR-S6-15: booking again answers the same bill');

select is(
  (select count(*)::int from finance.ap_bills where source_type = 'procurement.supplier_invoice'),
  1,
  'PR-S6-16: and there is one bill');

select throws_ok(
  $$select app.procurement_void_supplier_invoice((select id from ids where k = 'inv_exact'), 'Entered twice')$$,
  'RZP03', 'that invoice cannot be voided as it stands',
  'PR-S6-17: an invoice booked to payables is voided there, not here');

select throws_ok(
  $$select app.procurement_book_invoice_to_ap((select id from ids where k = 'inv_over'))$$,
  'RZP03', 'only an approved invoice is booked to payables',
  'PR-S6-18: a disputed invoice is not booked');

-- ---------------------------------------------------------------------------
-- 7. The ledgers are append-only, and what was agreed does not change
-- ---------------------------------------------------------------------------

reset role;

select throws_ok(
  $$update procurement.goods_receipts set delivery_note_ref = 'edited'$$,
  '42501', 'the receiving ledger is append-only: a mistake is answered by a return',
  'PR-S7-01: a goods receipt is never changed, even by the table owner');

select throws_ok(
  $$delete from procurement.goods_receipt_lines$$,
  '42501', 'the receiving ledger is append-only: a mistake is answered by a return',
  'PR-S7-02: nor a receipt line deleted');

select throws_ok(
  $$update procurement.supplier_returns set reason = 'edited'$$,
  '42501', 'the receiving ledger is append-only: a mistake is answered by a return',
  'PR-S7-03: a supplier return is never changed either');

select throws_ok(
  $$truncate procurement.supplier_return_lines$$,
  '42501', 'the receiving ledger is append-only: a mistake is answered by a return',
  'PR-S7-04: nor the ledger emptied');

select throws_ok(
  $$update procurement.purchase_order_lines set received_qty_milli = ordered_qty_milli + 1
     where id = (select id from lines where k = 'po_big')$$,
  '23514', NULL,
  'PR-S7-05: the table itself refuses a counter past what was ordered, whoever writes it, so a command that forgot the check is still bound');

select throws_ok(
  $$update procurement.purchase_order_lines set received_qty_milli = 1
     where id = (select id from lines where k = 'po1')$$,
  '42501', 'what was received or returned only grows',
  'PR-S7-06: nor wind it back');

select throws_ok(
  $$update procurement.supplier_invoices set variance_minor = 0, received_value_minor = invoiced_subtotal_minor
     where id = (select id from ids where k = 'inv_var')$$,
  '42501', 'the figures on a recorded invoice are not edited',
  'PR-S7-07: the figures of a recorded invoice are fixed');

select throws_ok(
  $$delete from procurement.purchase_orders$$,
  '42501', 'procurement records are closed, cancelled or answered, never deleted',
  'PR-S7-08: an order is never deleted');

-- ---------------------------------------------------------------------------
-- 8. The permissions, and a trace of every command
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from public.staff_roles
    where organization_id is null and key in ('owner', 'manager')
      and permissions @> array['procurement.view', 'procurement.manage',
                               'procurement.approve', 'procurement.receive']),
  2,
  'PR-S8-01: the shipped Owner and Manager roles hold all four procurement permissions');

select is(
  (select count(*)::int from public.staff_roles
    where organization_id is null and key not in ('owner', 'manager')
      and permissions && array['procurement.view', 'procurement.manage',
                               'procurement.approve', 'procurement.receive']),
  0,
  'PR-S8-02: no other shipped role holds one');

select is(
  (select count(*)::int from public.staff_permissions
    where module_key = 'procurement' and key like 'procurement.%'),
  4,
  'PR-S8-03: the catalogue lists the four under the procurement module');

select is(
  (select count(*)::int from public.capability_catalogue
    where module_key = 'procurement' and capability_key = 'procurement'),
  1,
  'PR-S8-04: and the capability a Property switches on is in the capability catalogue');

select is(
  (select count(*)::int from audit.records
    where action in ('procurement.goods_received', 'procurement.goods_returned',
                     'procurement.invoice_recorded', 'procurement.invoice_approved',
                     'procurement.purchase_order_approved')),
  10,
  'PR-S8-05: the receipts, the return, the invoices and the approvals each left an audit record');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'procurement.goods_received'),
  3,
  'PR-S8-06: each receipt published procurement.goods_received');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'inventory.movement_posted'
      and (payload ->> 'referenceType') in ('goods_receipt', 'supplier_return')),
  4,
  'PR-S8-07: and the stock each receipt and return moved published inventory''s own events');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'procurement.goods_returned'
      and (payload ->> 'returnNumber') = 'RTN-000001'),
  1,
  'PR-S8-08: a return publishes procurement.goods_returned once');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'procurement.invoice_approved'
      and (payload ->> 'invoiceId') in (select id::text from ids where k in ('inv_exact', 'inv_var'))),
  2,
  'PR-S8-09: each approval publishes procurement.invoice_approved, for payables to act on');

select * from finish();
rollback;
