-- Loyalty and upsells, bookable resources and the public API (LY-*,
-- docs/features/loyalty-resources-api, ADR 0085). Migrations 20260916024500 to
-- 20260916024800.
--
-- Every assertion carries the id of the edge-case row it proves. The boundary
-- sabotages that were run against this suite, and the assertions that went
-- red, are recorded in docs/features/loyalty-resources-api/sabotage.md.
--
-- Dates and times are relative to now() and to the Property's own today, never
-- fixed, so the suite is the same suite on every day it runs.
begin;
select plan(221);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

-- Organizations:
--   A  active, good standing, holds Loyalty and Resources.
--   B  somebody else's, the same.
--   N  active, holds neither Loyalty nor Resources.
--   S  Subscription suspended.   X  the Organization itself suspended.
-- Users: 01 owner of A, 02 front desk of A, 03 owner of B, 04 to 08 Residents
-- of A (see the Stays), 09 owner of N, 0a owner of S, 0b owner of X, 0c a
-- manager of A, 0d a manager of A assigned to Property Two alone.
insert into public.users (id, email) values
  ('1f100000-0000-4000-8000-000000000001', 'ly-owner-a@example.test'),
  ('1f100000-0000-4000-8000-000000000002', 'ly-desk-a@example.test'),
  ('1f100000-0000-4000-8000-000000000003', 'ly-owner-b@example.test'),
  ('1f100000-0000-4000-8000-000000000004', 'ly-resident-1@example.test'),
  ('1f100000-0000-4000-8000-000000000005', 'ly-resident-2@example.test'),
  ('1f100000-0000-4000-8000-000000000006', 'ly-resident-3@example.test'),
  ('1f100000-0000-4000-8000-000000000007', 'ly-resident-4@example.test'),
  ('1f100000-0000-4000-8000-000000000008', 'ly-resident-5@example.test'),
  ('1f100000-0000-4000-8000-000000000009', 'ly-owner-n@example.test'),
  ('1f100000-0000-4000-8000-00000000000a', 'ly-owner-s@example.test'),
  ('1f100000-0000-4000-8000-00000000000b', 'ly-owner-x@example.test'),
  ('1f100000-0000-4000-8000-00000000000c', 'ly-manager-a@example.test'),
  ('1f100000-0000-4000-8000-00000000000d', 'ly-manager-two@example.test');

insert into public.organizations (id, name, status) values
  ('1f200000-0000-4000-8000-00000000000a', 'LY Org A', 'active'),
  ('1f200000-0000-4000-8000-00000000000b', 'LY Org B', 'active'),
  ('1f200000-0000-4000-8000-00000000000c', 'LY Org N', 'active'),
  ('1f200000-0000-4000-8000-00000000000d', 'LY Org S', 'active'),
  ('1f200000-0000-4000-8000-00000000000e', 'LY Org X', 'suspended');

insert into public.properties (id, organization_id, name, currency) values
  ('1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY Aurora One', 'TRY'),
  ('1f300000-0000-4000-8000-0000000000a2', '1f200000-0000-4000-8000-00000000000a', 'LY Aurora Two', 'TRY'),
  ('1f300000-0000-4000-8000-0000000000b1', '1f200000-0000-4000-8000-00000000000b', 'LY Bosphorus', 'TRY'),
  ('1f300000-0000-4000-8000-0000000000c1', '1f200000-0000-4000-8000-00000000000c', 'LY Plain', 'TRY'),
  ('1f300000-0000-4000-8000-0000000000d1', '1f200000-0000-4000-8000-00000000000d', 'LY Suspended', 'TRY'),
  ('1f300000-0000-4000-8000-0000000000e1', '1f200000-0000-4000-8000-00000000000e', 'LY Closed', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('1f200000-0000-4000-8000-00000000000a', 'active'),
  ('1f200000-0000-4000-8000-00000000000b', 'active'),
  ('1f200000-0000-4000-8000-00000000000c', 'active'),
  ('1f200000-0000-4000-8000-00000000000d', 'suspended'),
  ('1f200000-0000-4000-8000-00000000000e', 'active');

insert into public.entitlements (organization_id, module_key, status)
select organization.id, module.key, 'active'
  from public.organizations as organization
 cross join (values ('platform_core'), ('front_office'), ('billing_folios'),
                    ('loyalty'), ('resources')) as module (key)
 where organization.name like 'LY Org %'
   and not (organization.name = 'LY Org N' and module.key in ('loyalty', 'resources'));

-- Property Two of A has Loyalty switched off. Everything else that is
-- entitled is on, and integrations is on wherever a key could be used.
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled)
select property.id, property.organization_id, capability.key,
       not (property.name = 'LY Aurora Two' and capability.key = 'loyalty')
  from public.properties as property
 cross join (values ('integrations'), ('loyalty'), ('resources'), ('finance')) as capability (key)
 where property.name like 'LY %'
   and not (property.name = 'LY Plain' and capability.key in ('loyalty', 'resources'));

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('1f200000-0000-4000-8000-00000000000a', '1f100000-0000-4000-8000-000000000001', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('1f200000-0000-4000-8000-00000000000a', '1f100000-0000-4000-8000-000000000002', 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('1f200000-0000-4000-8000-00000000000a', '1f100000-0000-4000-8000-00000000000c', 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('1f200000-0000-4000-8000-00000000000a', '1f100000-0000-4000-8000-00000000000d', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('1f200000-0000-4000-8000-00000000000b', '1f100000-0000-4000-8000-000000000003', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('1f200000-0000-4000-8000-00000000000c', '1f100000-0000-4000-8000-000000000009', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('1f200000-0000-4000-8000-00000000000d', '1f100000-0000-4000-8000-00000000000a', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('1f200000-0000-4000-8000-00000000000e', '1f100000-0000-4000-8000-00000000000b', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('1f300000-0000-4000-8000-0000000000a2', '1f200000-0000-4000-8000-00000000000a', '1f100000-0000-4000-8000-00000000000d');

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity) values
  ('1f400000-0000-4000-8000-000000000101', '1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY-101', 'room', 2),
  ('1f400000-0000-4000-8000-000000000103', '1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY-103', 'room', 2),
  ('1f400000-0000-4000-8000-000000000104', '1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY-104', 'room', 2),
  ('1f400000-0000-4000-8000-000000000105', '1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY-105', 'room', 2),
  ('1f400000-0000-4000-8000-000000000201', '1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY-201', 'room', 2),
  ('1f400000-0000-4000-8000-000000000202', '1f300000-0000-4000-8000-0000000000a1', '1f200000-0000-4000-8000-00000000000a', 'LY-202', 'room', 2),
  ('1f400000-0000-4000-8000-000000000301', '1f300000-0000-4000-8000-0000000000a2', '1f200000-0000-4000-8000-00000000000a', 'LY-301', 'room', 2),
  ('1f400000-0000-4000-8000-000000000401', '1f300000-0000-4000-8000-0000000000b1', '1f200000-0000-4000-8000-00000000000b', 'LY-401', 'room', 2);

insert into public.property_rates (organization_id, property_id, unit_type, amount_minor)
select property.organization_id, property.id, 'room', 150000
  from public.properties as property
 where property.name in ('LY Aurora One', 'LY Aurora Two', 'LY Bosphorus');

create temp table ly_day (today date, noon timestamptz);
insert into ly_day
select app.property_today('1f300000-0000-4000-8000-0000000000a1'),
       date_trunc('day', now()) + interval '1 day' + interval '10 hours';
grant select on ly_day to ranza_app;

insert into public.guests (id, organization_id, full_name, email) values
  ('1f500000-0000-4000-8000-000000000001', '1f200000-0000-4000-8000-00000000000a', 'Ada Loyal', 'ada-ly@example.test'),
  ('1f500000-0000-4000-8000-000000000002', '1f200000-0000-4000-8000-00000000000a', 'Bora Second', 'bora-ly@example.test'),
  ('1f500000-0000-4000-8000-000000000003', '1f200000-0000-4000-8000-00000000000b', 'Cem Other', 'cem-ly@example.test'),
  ('1f500000-0000-4000-8000-000000000004', '1f200000-0000-4000-8000-00000000000a', 'Dilek Gone', null);
update public.guests
   set merged_into_guest_id = '1f500000-0000-4000-8000-000000000001'
 where id = '1f500000-0000-4000-8000-000000000004';

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on)
select '1f600000-0000-4000-8000-000000000001', '1f200000-0000-4000-8000-00000000000a',
       '1f300000-0000-4000-8000-0000000000a1', '1f400000-0000-4000-8000-000000000101',
       '1f500000-0000-4000-8000-000000000001', 'guest', 'checked_in',
       today - 1, today + 5
  from ly_day;

-- Stays. 1 and 5 are in house at Property One (5 with no Folio), 2
-- is in house at Property Two where Loyalty is off, 3 is not yet arrived, and
-- 4 has left.
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id,
   user_id, stay_type, status, starts_on, ends_on)
select stay.id, stay.organization_id, stay.property_id, stay.unit, stay.reservation_id,
       stay.user_id, 'guest', stay.status, day.today + stay.starts_offset,
       day.today + stay.ends_offset
  from ly_day as day
 cross join (values
   ('1f700000-0000-4000-8000-000000000001'::uuid, '1f200000-0000-4000-8000-00000000000a'::uuid,
    '1f300000-0000-4000-8000-0000000000a1'::uuid, '1f400000-0000-4000-8000-000000000101'::uuid,
    '1f600000-0000-4000-8000-000000000001'::uuid, '1f100000-0000-4000-8000-000000000004'::uuid, 'in_house', -1, 5),
   ('1f700000-0000-4000-8000-000000000002', '1f200000-0000-4000-8000-00000000000a',
    '1f300000-0000-4000-8000-0000000000a2', '1f400000-0000-4000-8000-000000000301',
    null, '1f100000-0000-4000-8000-000000000005', 'in_house', -1, 5),
   ('1f700000-0000-4000-8000-000000000003', '1f200000-0000-4000-8000-00000000000a',
    '1f300000-0000-4000-8000-0000000000a1', '1f400000-0000-4000-8000-000000000103',
    null, '1f100000-0000-4000-8000-000000000006', 'reserved', 3, 6),
   ('1f700000-0000-4000-8000-000000000005', '1f200000-0000-4000-8000-00000000000a',
    '1f300000-0000-4000-8000-0000000000a1', '1f400000-0000-4000-8000-000000000105',
    null, '1f100000-0000-4000-8000-000000000008', 'in_house', -1, 5)
 ) as stay (id, organization_id, property_id, unit, reservation_id, user_id,
            status, starts_offset, ends_offset);

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, user_id, stay_type,
   status, starts_on)
select '1f700000-0000-4000-8000-000000000004', '1f200000-0000-4000-8000-00000000000a',
       '1f300000-0000-4000-8000-0000000000a1', '1f400000-0000-4000-8000-000000000104',
       '1f100000-0000-4000-8000-000000000007', 'guest', 'in_house', today - 6
  from ly_day;
update public.stays set status = 'departed' where id = '1f700000-0000-4000-8000-000000000004';

insert into public.folios (id, organization_id, property_id, stay_id, currency) values
  ('1f800000-0000-4000-8000-000000000001', '1f200000-0000-4000-8000-00000000000a', '1f300000-0000-4000-8000-0000000000a1', '1f700000-0000-4000-8000-000000000001', 'TRY'),
  ('1f800000-0000-4000-8000-000000000002', '1f200000-0000-4000-8000-00000000000a', '1f300000-0000-4000-8000-0000000000a2', '1f700000-0000-4000-8000-000000000002', 'TRY');
-- Stay 5 is in house and has no open Folio: the database refuses to close a
-- Folio under a Guest who is in house, so "no open Folio" is the state a
-- charge can meet.

-- What a key hashes to: the raw keys live only in this file.
create function pg_temp.ly_hash(raw text) returns text language sql immutable as $$
  select encode(sha256(convert_to(raw, 'UTF8')), 'hex')
$$;
grant execute on function pg_temp.ly_hash(text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Permissions and the catalogue (LY-S0)
-- ---------------------------------------------------------------------------

select ok(
  array['loyalty.view', 'loyalty.manage', 'resources.view', 'resources.manage',
        'resources.book', 'api_keys.manage'] <@
    (select permissions from public.staff_roles where organization_id is null and key = 'owner')
  and array['loyalty.view', 'loyalty.manage', 'resources.view', 'resources.manage',
            'resources.book', 'api_keys.manage'] <@
    (select permissions from public.staff_roles where organization_id is null and key = 'manager'),
  'LY-S0-01: the owner and the manager hold all six permissions');

select is(
  (select count(*)::int from public.staff_roles
    where organization_id is null and key in ('front_desk', 'housekeeping', 'finance')
      and permissions && array['loyalty.view', 'loyalty.manage', 'resources.view',
                               'resources.manage', 'resources.book', 'api_keys.manage']),
  0,
  'LY-S0-02: no shipped front desk, housekeeping or finance role holds one of them');

select set_eq(
  $$select module_key || '.' || capability_key from public.capability_catalogue
     where module_key in ('loyalty', 'resources')$$,
  array['loyalty.loyalty', 'resources.resources'],
  'LY-S0-03: the two capabilities are in the catalogue that Configuration switches');

-- ---------------------------------------------------------------------------
-- Tiers (LY-S1)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'bronze', 'Bronze', 0, 1, 'Welcome drink', 10),
           app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'silver', 'Silver', 500, 2, 'Late checkout when free', 20),
           app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'gold', 'Gold', 2000, 3, null, 30)$$,
  'LY-S1-01: an owner defines the tiers of the programme');

select throws_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'platinum', 'Platinum', 500, 4, null, 40)$$,
  'RZY03', null,
  'LY-S1-02: two tiers never start at the same balance');

select throws_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'Bad Code!', 'Bad', 9000, 1, null, 50)$$,
  'RZY01', null,
  'LY-S1-03: a code outside its format is refused');

select is(
  (select name from public.loyalty_tiers where code = 'silver'),
  'Silver',
  'LY-S1-04: saving a code again replaces the tier and does not add one');
select lives_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'silver', 'Silver', 500, 2, 'Late checkout when free', 20)$$,
  'LY-S1-04: saving the same tier twice is no error');
select is((select count(*)::int from public.loyalty_tiers), 3,
  'LY-S1-04: and there are still three tiers');

-- A Staff Member without the permission, and one of another Organization.
select app.set_request_context('1f100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'desk', 'Desk', 7000, 1, null, 60)$$,
  '42501', null,
  'LY-S1-05: the front desk holds no loyalty permission and cannot define a tier');
select is((select count(*)::int from public.loyalty_tiers), 0,
  'LY-S1-05: and the front desk cannot read the tiers either');

select app.set_request_context('1f100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'rival', 'Rival', 8000, 1, null, 70)$$,
  '42501', null,
  'LY-S1-06: another Organization''s owner cannot define a tier here');
select is((select count(*)::int from public.loyalty_tiers), 0,
  'LY-S1-06: and reads none of A''s tiers');

select app.set_request_context('1f100000-0000-4000-8000-000000000009');
select throws_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000c', 'plain', 'Plain', 0, 1, null, 1)$$,
  '42501', null,
  'LY-S1-07: an Organization that did not buy Loyalty cannot use it (gate 2)');

select app.set_request_context('1f100000-0000-4000-8000-00000000000a');
select throws_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000d', 'susp', 'Susp', 0, 1, null, 1)$$,
  '42501', null,
  'LY-S1-07: nor can one whose Subscription is suspended (gate 1)');

select app.set_request_context('1f100000-0000-4000-8000-00000000000c');
select lives_ok(
  $$select app.save_loyalty_tier('1f200000-0000-4000-8000-00000000000a', 'bronze', 'Bronze', 0, 1, 'Welcome drink', 10)$$,
  'LY-S1-08: a manager holds the permission as well as an owner');

-- ---------------------------------------------------------------------------
-- The point ledger (LY-S1)
-- ---------------------------------------------------------------------------

select app.set_request_context('1f100000-0000-4000-8000-000000000001');

select is(
  (select balance::text || '/' || tier_code
     from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
            '1f300000-0000-4000-8000-0000000000a1', null, 'earn', 600,
            'Stay of five nights', 'ly-earn-ada-0001')),
  '600/silver',
  'LY-S1-10: earning 600 points gives a balance of 600 and the silver tier');

select is(
  (select replayed::text || '/' || balance::text
     from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
            '1f300000-0000-4000-8000-0000000000a1', null, 'earn', 600,
            'Stay of five nights', 'ly-earn-ada-0001')),
  'true/600',
  'LY-S1-11: the same key with the same entry is the same entry and changes nothing');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
      '1f300000-0000-4000-8000-0000000000a1', null, 'earn', 50, 'Other facts', 'ly-earn-ada-0001')$$,
  'RZY04', null,
  'LY-S1-12: the same key with different facts is refused, not made a second entry');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000002',
      null, null, 'earn', 600, 'Another guest, same key', 'ly-earn-ada-0001')$$,
  'RZY04', null,
  'LY-S1-12: nor can another Guest take the key');

select is(
  (select balance::text || '/' || tier_code
     from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
            null, null, 'redeem', -150, 'Spa voucher', 'ly-redeem-ada-0001')),
  '450/bronze',
  'LY-S1-13: redeeming 150 leaves 450 and drops the tier to bronze');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
      null, null, 'redeem', -451, 'More than there is', 'ly-redeem-ada-0002')$$,
  'RZY02', null,
  'LY-S1-14: a redemption that would take the balance below zero is refused');

select is(
  (select balance from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
            null, null, 'redeem', -450, 'Exactly what is left', 'ly-redeem-ada-0003')),
  0,
  'LY-S1-15: redeeming exactly the balance is allowed and leaves zero');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
      null, null, 'earn', -5, 'Wrong sign', 'ly-sign-ada-0001')$$,
  'RZY01', null,
  'LY-S1-16: an earn that is negative is refused: the sign belongs to the kind');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
      null, null, 'adjust', 0, 'Nothing', 'ly-zero-ada-0001')$$,
  'RZY01', null,
  'LY-S1-16: an entry of zero points is refused');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000004',
      null, null, 'earn', 10, 'Merged away', 'ly-gone-dilek-0001')$$,
  'RZY01', null,
  'LY-S1-17: a Guest merged into another holds no balance of their own');

select throws_ok(
  $$select * from app.loyalty_record_points('1f500000-0000-4000-8000-000000000003',
      null, null, 'earn', 10, 'Other Organization', 'ly-other-cem-0001')$$,
  '42501', null,
  'LY-S1-18: a Guest of another Organization is out of reach');

select is(
  (select balance from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
            null, null, 'adjust', 25, 'Goodwill', 'ly-adjust-ada-0001')),
  25,
  'LY-S1-19: an adjustment may go up');
select is(
  (select balance from app.loyalty_record_points('1f500000-0000-4000-8000-000000000001',
            null, null, 'adjust', -10, 'Correction', 'ly-adjust-ada-0002')),
  15,
  'LY-S1-19: or down');

select is(
  (select count(*)::int from public.loyalty_point_ledger
    where guest_id = '1f500000-0000-4000-8000-000000000001'),
  5,
  'LY-S1-20: the ledger holds one row per entry made, and a replay made none');

select is(
  (select sum(points_delta)::int from public.loyalty_point_ledger
    where guest_id = '1f500000-0000-4000-8000-000000000001'),
  15,
  'LY-S1-20: and the balance is the sum of its rows');

-- Who reads the ledger
select app.set_request_context('1f100000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.loyalty_point_ledger), 0,
  'LY-S1-21: the front desk reads no ledger row');
select app.set_request_context('1f100000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.loyalty_point_ledger), 0,
  'LY-S1-21: nor does another Organization''s owner');
select app.set_request_context('1f100000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.loyalty_point_ledger), 0,
  'LY-S1-21: nor does a Resident, whose own path is a function and not a table');
select app.set_request_context('1f100000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.loyalty_point_ledger), 5,
  'LY-S1-21: the owner reads all five');

-- The ledger is history, for the runtime role and for the owner of the table
select throws_ok(
  $$insert into public.loyalty_point_ledger
      (organization_id, guest_id, entry_kind, points_delta, reason, idempotency_key, created_by)
    values ('1f200000-0000-4000-8000-00000000000a', '1f500000-0000-4000-8000-000000000001',
            'earn', 1000000, 'Forged', 'ly-forged-0001', '1f100000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'LY-S1-22: the runtime role cannot write the ledger directly');

-- The refusal above holds with no grant as well, because the table has no write
-- policy. Both must hold on their own, so the grant is asked of the catalogue:
-- were it given, the only thing left between the runtime role and a forged entry
-- would be a policy somebody can add.
select is(
  (select count(*)::integer
     from information_schema.table_privileges as privilege
    where privilege.grantee = 'ranza_app'
      and privilege.table_schema = 'public'
      and privilege.table_name = 'loyalty_point_ledger'
      and privilege.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),
  0,
  'LY-S1-22b: the runtime role holds no write grant on the ledger, whatever the policies say');

reset role;

select throws_ok(
  $$update public.loyalty_point_ledger set points_delta = 999999 where idempotency_key = 'ly-earn-ada-0001'$$,
  'RZY08', null,
  'LY-S1-23: an entry is never rewritten, not even by the owner of the table');
select throws_ok(
  $$delete from public.loyalty_point_ledger where idempotency_key = 'ly-earn-ada-0001'$$,
  'RZY08', null,
  'LY-S1-24: an entry is never removed, not even by the owner of the table');
select throws_ok(
  $$truncate public.loyalty_point_ledger$$,
  'RZY08', null,
  'LY-S1-25: the ledger is never truncated either');
select is(
  (select sum(points_delta)::int from public.loyalty_point_ledger
    where guest_id = '1f500000-0000-4000-8000-000000000001'),
  15,
  'LY-S1-25: and the refused statements changed nothing');

-- ---------------------------------------------------------------------------
-- Offers and orders (LY-S2)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'late_out', null, 'Late checkout', null,
         null, 'Keep the room until 16:00', null, 50000, 'TRY', 'late_checkout', true),
       app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'breakfast', 'Kahvalti', 'Breakfast', null,
         null, null, null, 25000, 'TRY', 'dining', true),
       app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'old_deal', 'Eski', null, null,
         null, null, null, 10000, 'TRY', 'other', false)$$,
  'LY-S2-01: a manager of the Property lists its add-ons');

select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a2', 'spa_two', null, 'Spa at Two', null,
      null, null, null, 90000, 'TRY', 'amenity', true)$$,
  '42501', null,
  'LY-S2-02: a Property where Loyalty is switched off lists no add-on (gate 3)');
select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'euro', null, 'In euros', null,
      null, null, null, 100, 'EUR', 'other', true)$$,
  'RZY01', null,
  'LY-S2-02: an offer is priced in the currency of its Property');
select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'free', null, 'Free', null,
      null, null, null, 0, 'TRY', 'other', true)$$,
  'RZY01', null,
  'LY-S2-02: and costs something');
select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'untitled', null, null, null,
      null, null, null, 100, 'TRY', 'other', true)$$,
  'RZY01', null,
  'LY-S2-02: and is named in some language');
select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000b1', 'foreign', null, 'Foreign', null,
      null, null, null, 100, 'TRY', 'other', true)$$,
  '42501', null,
  'LY-S2-03: a Property of another Organization is out of reach');

select app.set_request_context('1f100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'desk', null, 'Desk', null,
      null, null, null, 100, 'TRY', 'other', true)$$,
  '42501', null,
  'LY-S2-03: the front desk cannot list an add-on');

reset role;
-- An offer from before Loyalty was switched off at Property Two: it is there,
-- and nothing reaches it.
insert into public.upsell_offers
  (organization_id, property_id, code, title_en, price_minor, currency, category, created_by)
values ('1f200000-0000-4000-8000-00000000000a', '1f300000-0000-4000-8000-0000000000a2',
        'spa_two', 'Spa at Two', 90000, 'TRY', 'amenity', '1f100000-0000-4000-8000-000000000001');
-- The ids are captured here, as the owner of the table, because a Resident
-- reads no offer from it: a lookup made while acting as one returns NULL, and a
-- refusal for "no such offer" would then pass for the reason under test.
create temp table ly_offers as
  select code, id from public.upsell_offers
   where organization_id = '1f200000-0000-4000-8000-00000000000a';
grant select on ly_offers to ranza_app;
set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');
create temp table ly_orders (name text primary key, id uuid);
grant select, insert on ly_orders to ranza_app;

insert into ly_orders
select 'late_s1', app.create_upsell_order('1f700000-0000-4000-8000-000000000001',
         (select id from ly_offers where code = 'late_out'), 2, 'For two rooms');

select is(
  (select unit_price_minor::text || '/' || total_minor::text || '/' || status
     from public.upsell_orders where id = (select id from ly_orders where name = 'late_s1')),
  '50000/100000/requested',
  'LY-S2-04: an order copies the price, totals it exactly and charges nothing yet');
select is(
  (select count(*)::int from public.folio_lines where folio_id = '1f800000-0000-4000-8000-000000000001'),
  0,
  'LY-S2-04: the Folio has no line while the order is only asked for');

select throws_ok(
  $$select app.create_upsell_order('1f700000-0000-4000-8000-000000000001',
      (select id from ly_offers where code = 'old_deal'), 1, null)$$,
  'RZY07', null,
  'LY-S2-05: an offer that is switched off cannot be sold');
select throws_ok(
  $$select app.create_upsell_order('1f700000-0000-4000-8000-000000000001',
      (select id from ly_offers where code = 'spa_two'), 1, null)$$,
  'RZY07', null,
  'LY-S2-05: nor an offer of another Property');
select throws_ok(
  $$select app.create_upsell_order('1f700000-0000-4000-8000-000000000001',
      (select id from ly_offers where code = 'late_out'), 21, null)$$,
  'RZY01', null,
  'LY-S2-05: nor more than twenty of it');
select throws_ok(
  $$select app.create_upsell_order('1f700000-0000-4000-8000-000000000004',
      (select id from ly_offers where code = 'late_out'), 1, null)$$,
  'RZY07', null,
  'LY-S2-06: a Stay that has left cannot be sold to');

-- A price change after the order was asked for does not move it
select lives_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'late_out', null, 'Late checkout', null,
      null, 'Keep the room until 16:00', null, 80000, 'TRY', 'late_checkout', true)$$,
  'LY-S2-07: the manager raises the price of an offer');
select is(
  (select total_minor from public.upsell_orders where id = (select id from ly_orders where name = 'late_s1')),
  100000::bigint,
  'LY-S2-07: raising the price afterwards does not change an order already asked for');

-- Approving posts exactly the total, once
select is(
  (select order_status from app.decide_upsell_order((select id from ly_orders where name = 'late_s1'), 'approved')),
  'approved',
  'LY-S2-08: approving the order');
select is(
  (select amount_minor::text || '/' || line_type || '/' || coalesce(charge_category, '-')
     from public.folio_lines where folio_id = '1f800000-0000-4000-8000-000000000001'),
  '100000/charge/other',
  'LY-S2-08: posts exactly its total as one charge to the Stay''s open Folio');
select is(
  (select upsell_orders.folio_line_id = line.id
     from public.upsell_orders
     join public.folio_lines as line on line.folio_id = '1f800000-0000-4000-8000-000000000001'
    where upsell_orders.id = (select id from ly_orders where name = 'late_s1')),
  true,
  'LY-S2-08: and the order names the line');

select is(
  (select order_status from app.decide_upsell_order((select id from ly_orders where name = 'late_s1'), 'approved')),
  'approved',
  'LY-S2-09: approving again answers with the order as it is');
select is(
  (select count(*)::int from public.folio_lines where folio_id = '1f800000-0000-4000-8000-000000000001'),
  1,
  'LY-S2-09: and the Folio still holds one line: the charge is made once');

select is(
  (select order_status from app.decide_upsell_order((select id from ly_orders where name = 'late_s1'), 'fulfilled')),
  'fulfilled',
  'LY-S2-10: an approved order is then fulfilled');
select is(
  (select count(*)::int from public.folio_lines where folio_id = '1f800000-0000-4000-8000-000000000001'),
  1,
  'LY-S2-10: without a second charge');
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'late_s1'), 'declined')$$,
  'RZY05', null,
  'LY-S2-11: a fulfilled order cannot be declined');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'upsell.order_decided'
      and subject_id = (select id from ly_orders where name = 'late_s1')),
  2,
  'LY-S2-10: each decision is in the audit record once: approved and fulfilled, and the repeat of the approval left none');
select is(
  (select count(*)::int from outbox.events
    where event_type = 'upsell.order_decided'
      and payload ->> 'orderId' = (select id::text from ly_orders where name = 'late_s1')),
  2,
  'LY-S2-10: and each is published once');
select is(
  (select string_agg(distinct key, ',' order by key)
     from audit.records, lateral jsonb_object_keys(context) as key
    where action = 'upsell.order_decided'
      and subject_id = (select id from ly_orders where name = 'late_s1')),
  'from,to,totalMinor',
  'LY-S2-10: the audit record holds the two statuses and the amount and nothing the guest wrote');
select is(
  (select string_agg(distinct key, ',' order by key)
     from outbox.events, lateral jsonb_object_keys(payload) as key
    where event_type = 'upsell.order_decided'
      and payload ->> 'orderId' = (select id::text from ly_orders where name = 'late_s1')),
  'currency,offerId,orderId,propertyId,status,stayId,totalMinor',
  'LY-S2-10: the event holds ids, the status and the amount: no name and no note');
set local role ranza_app;

-- Fulfilled straight from requested also charges, once
insert into ly_orders
select 'breakfast_s1', app.create_upsell_order('1f700000-0000-4000-8000-000000000001',
         (select id from ly_offers where code = 'breakfast'), 3, null);
select is(
  (select order_status from app.decide_upsell_order((select id from ly_orders where name = 'breakfast_s1'), 'fulfilled')),
  'fulfilled',
  'LY-S2-12: an order can be fulfilled straight from requested');
select is(
  (select charge_category from public.folio_lines where amount_minor = 75000
      and folio_id = '1f800000-0000-4000-8000-000000000001'),
  'dining',
  'LY-S2-12: and a dining offer is posted as dining, for three times its price');

-- Declined and cancelled orders charge nothing
insert into ly_orders
select 'declined_s1', app.create_upsell_order('1f700000-0000-4000-8000-000000000001',
         (select id from ly_offers where code = 'breakfast'), 1, null);
select is(
  (select folio_line_id::text from app.decide_upsell_order((select id from ly_orders where name = 'declined_s1'), 'declined')),
  null,
  'LY-S2-13: a declined order carries no charge');
select is(
  (select count(*)::int from public.folio_lines where folio_id = '1f800000-0000-4000-8000-000000000001'),
  2,
  'LY-S2-13: and the Folio holds the two charges of the accepted orders only');
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'declined_s1'), 'approved')$$,
  'RZY05', null,
  'LY-S2-14: a declined order cannot be approved afterwards');
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'declined_s1'), 'shipped')$$,
  'RZY01', null,
  'LY-S2-14: and a word that is not a decision is refused');

-- No open Folio: not yet arrived, and closed
insert into ly_orders
select 'reserved_s3', app.create_upsell_order('1f700000-0000-4000-8000-000000000003',
         (select id from ly_offers where code = 'breakfast'), 1, null);
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'reserved_s3'), 'approved')$$,
  'RZY06', null,
  'LY-S2-15: a Stay that has not arrived has no Folio to charge, so its order cannot be approved yet');
select is(
  (select status from public.upsell_orders where id = (select id from ly_orders where name = 'reserved_s3')),
  'requested',
  'LY-S2-15: and the order stays asked for');
insert into ly_orders
select 'closed_s5', app.create_upsell_order('1f700000-0000-4000-8000-000000000005',
         (select id from ly_offers where code = 'breakfast'), 1, null);
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'closed_s5'), 'approved')$$,
  'RZY06', null,
  'LY-S2-16: a Stay with no open Folio takes no charge');

-- Who may decide
select app.set_request_context('1f100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'reserved_s3'), 'declined')$$,
  '42501', null,
  'LY-S2-17: the front desk cannot decide an order');
select is((select count(*)::int from public.upsell_orders), 0,
  'LY-S2-17: nor read the queue');
select app.set_request_context('1f100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select app.decide_upsell_order((select id from ly_orders where name = 'reserved_s3'), 'declined')$$,
  '42501', null,
  'LY-S2-17: nor can another Organization''s owner');

-- ---------------------------------------------------------------------------
-- A Resident's own path (LY-S2, ADR 0009)
-- ---------------------------------------------------------------------------

select app.set_request_context('1f100000-0000-4000-8000-000000000004');

select is(
  (select string_agg(code, ',' order by code) from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000001')),
  'breakfast,late_out',
  'LY-S2-20: a Resident sees the active add-ons of their own Property, and not a switched-off one');
select is(
  (select count(*)::int from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000005')),
  0,
  'LY-S2-21: a Stay that is not theirs, at the same Property and with the same offers on, shows them nothing: only ownership explains it');
select is((select count(*)::int from public.upsell_offers), 0,
  'LY-S2-22: a Resident reads no offer straight from the table');
select is((select count(*)::int from public.upsell_orders), 0,
  'LY-S2-22: nor an order');
select throws_ok(
  $$select app.save_upsell_offer('1f300000-0000-4000-8000-0000000000a1', 'mine', null, 'Mine', null,
      null, null, null, 1, 'TRY', 'other', true)$$,
  '42501', null,
  'LY-S2-22: and cannot list an add-on of their own');

create temp table ly_resident (name text primary key, id uuid);
grant select, insert on ly_resident to ranza_app;

insert into ly_resident
select 'first', order_id
  from app.resident_request_upsell('1f700000-0000-4000-8000-000000000001',
         (select offer_id from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000001') where code = 'breakfast'),
         2, 'Please at eight', 'ly-resident-req-0001');
select is(
  (select count(*)::int from app.resident_upsell_orders('1f700000-0000-4000-8000-000000000001')
    where order_id = (select id from ly_resident where name = 'first')),
  1,
  'LY-S2-23: a Resident asks for an add-on and sees it among their orders');

select is(
  (select replayed from app.resident_request_upsell('1f700000-0000-4000-8000-000000000001',
         (select offer_id from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000001') where code = 'breakfast'),
         2, 'Please at eight', 'ly-resident-req-0001')),
  true,
  'LY-S2-24: the same request key is the same order');
select throws_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000001',
      (select offer_id from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000001') where code = 'breakfast'),
      5, null, 'ly-resident-req-0001')$$,
  'RZY04', null,
  'LY-S2-24: and a different request under it is refused');
reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'upsell.order_requested'
      and subject_id = (select id from ly_resident where name = 'first')
      and context ->> 'viaPortal' = 'true'),
  1,
  'LY-S2-24: a Portal request is in the audit record once, as the Resident''s own, and its replay left none');
select is(
  (select count(*)::int from outbox.events
    where event_type = 'upsell.order_requested'
      and payload ->> 'orderId' = (select id::text from ly_resident where name = 'first')),
  1,
  'LY-S2-24: and is published once');
set local role ranza_app;
select throws_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000001',
      (select id from ly_offers where code = 'old_deal'), 1, null, 'ly-resident-req-0002')$$,
  'RZY07', null,
  'LY-S2-25: a Resident cannot order what is switched off');
select throws_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000001',
      (select offer_id from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000001') where code = 'breakfast'),
      1, null, 'short')$$,
  'RZY01', null,
  'LY-S2-25: nor without a proper request key');
select throws_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000005',
      (select id from ly_offers where code = 'breakfast'), 1, null, 'ly-resident-req-0003')$$,
  'RZR01', null,
  'LY-S2-26: a Resident cannot order for somebody else''s Stay, though its Property sells the offer');

select app.set_request_context('1f100000-0000-4000-8000-000000000006');
select lives_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000003',
      (select id from ly_offers where code = 'breakfast'), 1, null, 'ly-resident-req-0004')$$,
  'LY-S2-27: a Resident who has not yet arrived may ask for an add-on ahead of arrival');
select is(
  (select status from app.resident_upsell_orders('1f700000-0000-4000-8000-000000000003')
    order by created_at desc limit 1),
  'requested',
  'LY-S2-27: and it is only asked for: nothing is charged to a Folio before they are in house');

select app.set_request_context('1f100000-0000-4000-8000-000000000005');
select is(
  (select count(*)::int from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000002')),
  0,
  'LY-S2-28: where Loyalty is switched off at the Property a Resident is shown no add-on');
select throws_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000002',
      (select id from ly_offers where code = 'spa_two'), 1, null, 'ly-resident-req-0005')$$,
  'RZR01', null,
  'LY-S2-28: and cannot ask for one');

select app.set_request_context('1f100000-0000-4000-8000-000000000007');
select is(
  (select count(*)::int from app.resident_upsell_offers('1f700000-0000-4000-8000-000000000004')),
  0,
  'LY-S2-29: a Resident who has left is shown no add-on');
select throws_ok(
  $$select * from app.resident_request_upsell('1f700000-0000-4000-8000-000000000004',
      (select id from ly_offers where code = 'breakfast'), 1, null, 'ly-resident-req-0006')$$,
  'RZR01', null,
  'LY-S2-29: and cannot ask for one');

-- Withdrawing: while it is asked for, and only one's own
select app.set_request_context('1f100000-0000-4000-8000-000000000008');
select throws_ok(
  $$select app.resident_cancel_upsell((select id from ly_resident where name = 'first'))$$,
  'RZR01', null,
  'LY-S2-30: a Resident cannot withdraw another Stay''s order');

select app.set_request_context('1f100000-0000-4000-8000-000000000004');
select lives_ok(
  $$select app.resident_cancel_upsell((select id from ly_resident where name = 'first'))$$,
  'LY-S2-31: a Resident withdraws their own order while nobody has accepted it');
select is(
  (select status from app.resident_upsell_orders('1f700000-0000-4000-8000-000000000001')
    where order_id = (select id from ly_resident where name = 'first')),
  'cancelled',
  'LY-S2-31: and it is cancelled');
select throws_ok(
  $$select app.resident_cancel_upsell((select id from ly_orders where name = 'late_s1'))$$,
  'RZY05', null,
  'LY-S2-32: an order that has been accepted and charged cannot be withdrawn from the Portal');
reset role;
select is(
  (select context ->> 'to' from audit.records
    where action = 'upsell.order_decided'
      and subject_id = (select id from ly_resident where name = 'first')),
  'cancelled',
  'LY-S2-31: the withdrawal is in the audit record too');
set local role ranza_app;

-- ---------------------------------------------------------------------------
-- Bookable resources (LY-S3)
-- ---------------------------------------------------------------------------

select app.set_request_context('1f100000-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'boardroom', 'Boardroom', 'meeting_room', 12, 60000, 'TRY', 'active'),
       app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'bay_1', 'Parking bay 1', 'parking', 1, 0, 'TRY', 'active'),
       app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'cabana', 'Cabana', 'cabana', 4, 30000, 'TRY', 'maintenance')$$,
  'LY-S3-01: a manager of the Property defines its bookable resources');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'euro_room', 'Euro room', 'meeting_room', 4, 100, 'EUR', 'active')$$,
  'RZQ01', null,
  'LY-S3-02: a resource is priced in the currency of its Property');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'big', 'Big', 'meeting_room', 0, 100, 'TRY', 'active')$$,
  'RZQ01', null,
  'LY-S3-02: and holds at least one');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'weird', 'Weird', 'spaceship', 4, 100, 'TRY', 'active')$$,
  'RZQ01', null,
  'LY-S3-02: and is of a kind the product knows');
select is(
  (select count(*)::int from public.accommodation_units where name in ('Boardroom', 'Parking bay 1', 'Cabana')),
  0,
  'LY-S3-03: a resource is not an Accommodation Unit: none was created');
select is(
  (select count(*)::int from pg_constraint
    where conrelid in ('public.bookable_resources'::regclass, 'public.resource_bookings'::regclass)
      and confrelid = 'public.accommodation_units'::regclass),
  0,
  'LY-S3-03: and neither table points at the Accommodation Units');

select app.set_request_context('1f100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'desk_room', 'Desk', 'other', 2, 0, 'TRY', 'active')$$,
  '42501', null,
  'LY-S3-04: the front desk cannot define a resource');
select is((select count(*)::int from public.bookable_resources), 0,
  'LY-S3-04: nor read one');

select app.set_request_context('1f100000-0000-4000-8000-000000000001');
create temp table ly_bookings (name text primary key, id uuid);
grant select, insert on ly_bookings to ranza_app;

insert into ly_bookings
select 'ten', booking_id from app.book_resource(
  (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
  'Kaya Consulting', (select noon from ly_day), (select noon + interval '1 hour' from ly_day), null, null, null);

select is(
  (select total_minor::text || '/' || status from public.resource_bookings
    where id = (select id from ly_bookings where name = 'ten')),
  '60000/confirmed',
  'LY-S3-05: an hour of the boardroom costs its hourly rate and is confirmed');

insert into ly_bookings
select 'eleven', booking_id from app.book_resource(
  (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
  'Back to back', (select noon + interval '1 hour' from ly_day), (select noon + interval '2 hours' from ly_day), null, null, null);
select is(
  (select count(*)::int from public.resource_bookings where status = 'confirmed'),
  2,
  'LY-S3-06: a booking that starts when another ends sits beside it: [10:00, 11:00) and [11:00, 12:00)');

select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Overlap', (select noon + interval '30 minutes' from ly_day),
      (select noon + interval '90 minutes' from ly_day), null, null, null)$$,
  'RZQ02', null,
  'LY-S3-07: a booking that overlaps a confirmed one is refused as taken');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Inside', (select noon + interval '15 minutes' from ly_day),
      (select noon + interval '45 minutes' from ly_day), null, null, null)$$,
  'RZQ02', null,
  'LY-S3-07: so is one wholly inside it');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Around', (select noon - interval '1 hour' from ly_day),
      (select noon + interval '3 hours' from ly_day), null, null, null)$$,
  'RZQ02', null,
  'LY-S3-07: and one that covers it');

select is(
  (select count(*)::int from public.resource_bookings where status = 'confirmed'),
  2,
  'LY-S3-07: and none of the refused attempts left a row behind');

-- A different resource is a different slot
select lives_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where code = 'bay_1'),
      'Bay at ten', (select noon from ly_day), (select noon + interval '1 hour' from ly_day), null, null, null)$$,
  'LY-S3-08: the same hour of another resource is free');
select is(
  (select total_minor from public.resource_bookings where booked_for_name = 'Bay at ten'),
  0::bigint,
  'LY-S3-08: and a resource with no hourly rate costs nothing');

-- Cancelling frees the slot; a completed booking holds nothing either
select lives_ok(
  $$select app.set_resource_booking_status((select id from ly_bookings where name = 'ten'), 'cancelled')$$,
  'LY-S3-09: cancelling a booking');
select lives_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Taking it over', (select noon from ly_day), (select noon + interval '1 hour' from ly_day), null, null, null)$$,
  'LY-S3-09: frees its slot for somebody else');
select lives_ok(
  $$select app.set_resource_booking_status((select id from ly_bookings where name = 'ten'), 'cancelled')$$,
  'LY-S3-10: cancelling again changes nothing');
select throws_ok(
  $$select app.set_resource_booking_status((select id from ly_bookings where name = 'ten'), 'completed')$$,
  'RZQ06', null,
  'LY-S3-10: and a cancelled booking cannot be completed');
select throws_ok(
  $$select app.set_resource_booking_status((select id from ly_bookings where name = 'eleven'), 'completed')$$,
  'RZQ06', null,
  'LY-S3-11: a booking that has not begun cannot be completed');

select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where code = 'cabana'),
      'Under repair', (select noon from ly_day), (select noon + interval '1 hour' from ly_day), null, null, null)$$,
  'RZQ04', null,
  'LY-S3-12: a resource under maintenance is not open for booking');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Too short', (select noon + interval '5 hours' from ly_day),
      (select noon + interval '5 hours 10 minutes' from ly_day), null, null, null)$$,
  'RZQ01', null,
  'LY-S3-13: a slot is a quarter of an hour at least');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Too long', (select noon + interval '5 hours' from ly_day),
      (select noon + interval '31 hours' from ly_day), null, null, null)$$,
  'RZQ01', null,
  'LY-S3-13: and a day at most');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Yesterday', now() - interval '3 hours', now() - interval '2 hours', null, null, null)$$,
  'RZQ01', null,
  'LY-S3-13: and cannot be wholly in the past');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      '   ', (select noon + interval '6 hours' from ly_day),
      (select noon + interval '7 hours' from ly_day), null, null, null)$$,
  'RZQ01', null,
  'LY-S3-13: and is for somebody by name');

-- Charged to a Stay's Folio, and reversed on cancel
create temp table ly_stay_booking (id uuid, line uuid);
grant select, insert on ly_stay_booking to ranza_app;
insert into ly_stay_booking
select booking_id, folio_line_id from app.book_resource(
  (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
  'Ada Loyal', (select noon + interval '3 hours' from ly_day),
  (select noon + interval '4 hours 30 minutes' from ly_day),
  '1f700000-0000-4000-8000-000000000001', null, null);
select is(
  (select amount_minor from public.folio_lines where id = (select line from ly_stay_booking)),
  90000::bigint,
  'LY-S3-14: ninety minutes of the boardroom is charged to the Stay''s Folio at its price: 90,000');
select is(
  (select guest_id from public.resource_bookings where id = (select id from ly_stay_booking)),
  '1f500000-0000-4000-8000-000000000001'::uuid,
  'LY-S3-14: and the booking names the Stay''s Guest');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Not here', (select noon + interval '8 hours' from ly_day),
      (select noon + interval '9 hours' from ly_day),
      '1f700000-0000-4000-8000-000000000003', null, null)$$,
  'RZQ07', null,
  'LY-S3-15: a Stay that has not arrived cannot be charged');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Closed', (select noon + interval '8 hours' from ly_day),
      (select noon + interval '9 hours' from ly_day),
      '1f700000-0000-4000-8000-000000000005', null, null)$$,
  'RZQ05', null,
  'LY-S3-16: a Stay with no open Folio refuses the booking rather than leaving it uncharged');
select is(
  (select count(*)::int from public.resource_bookings where booked_for_name = 'Closed'),
  0,
  'LY-S3-16: and the booking is not left behind');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Elsewhere', (select noon + interval '8 hours' from ly_day),
      (select noon + interval '9 hours' from ly_day),
      '1f700000-0000-4000-8000-000000000002', null, null)$$,
  'RZQ07', null,
  'LY-S3-17: a Stay of another Property cannot be charged');

select lives_ok(
  $$select app.set_resource_booking_status((select id from ly_stay_booking), 'cancelled')$$,
  'LY-S3-18: cancelling a booking that was charged');
select is(
  (select count(*)::int from public.folio_lines
    where reverses_line_id = (select line from ly_stay_booking)
      and folio_id = '1f800000-0000-4000-8000-000000000001'),
  1,
  'LY-S3-18: reverses the charge once, on the same Folio');
select is(
  (select sum(amount_minor)::int from public.folio_lines
    where id = (select line from ly_stay_booking)
       or reverses_line_id = (select line from ly_stay_booking)),
  0,
  'LY-S3-18: and in full: the charge and its reversal net to nothing');

-- Reach
select app.set_request_context('1f100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select * from app.book_resource(
      (select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom'),
      'Rival', (select noon + interval '20 hours' from ly_day),
      (select noon + interval '21 hours' from ly_day), null, null, null)$$,
  '42501', null,
  'LY-S3-19: another Organization''s owner cannot book it');
select throws_ok(
  $$select app.set_resource_booking_status((select id from ly_bookings where name = 'eleven'), 'cancelled')$$,
  '42501', null,
  'LY-S3-19: nor cancel a booking of it');
select is((select count(*)::int from public.resource_bookings), 0,
  'LY-S3-19: and they read none of its bookings');
select app.set_request_context('1f100000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.bookable_resources), 0,
  'LY-S3-19: a Resident reads no resource from the table');

-- The database refuses the overlap on its own, whoever writes
reset role;
select throws_ok(
  $$insert into public.resource_bookings
      (organization_id, property_id, resource_id, booked_for_name, starts_at, ends_at, currency, created_by)
    select resource.organization_id, resource.property_id, resource.id, 'Direct insert',
           day.noon + interval '1 hour 15 minutes', day.noon + interval '1 hour 45 minutes', 'TRY',
           '1f100000-0000-4000-8000-000000000001'
      from public.bookable_resources as resource, ly_day as day
     where resource.code = 'boardroom'$$,
  '23P01', null,
  'LY-S3-20: the exclusion constraint refuses an overlap that no function was asked about');
select lives_ok(
  $$insert into public.resource_bookings
      (organization_id, property_id, resource_id, booked_for_name, starts_at, ends_at, currency, created_by, status, closed_at)
    select resource.organization_id, resource.property_id, resource.id, 'Cancelled twin',
           day.noon + interval '1 hour', day.noon + interval '2 hours', 'TRY',
           '1f100000-0000-4000-8000-000000000001', 'cancelled', now()
      from public.bookable_resources as resource, ly_day as day
     where resource.code = 'boardroom'$$,
  'LY-S3-21: a cancelled booking holds nothing, so its slot can hold another row');

-- The gates and the reach, for resources (LY-S3-30..)
create temp table ly_boardroom as
  select id from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1' and code = 'boardroom';
grant select on ly_boardroom to ranza_app;
set local role ranza_app;

select app.set_request_context('1f100000-0000-4000-8000-000000000009');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000c1', 'plain_room', 'Plain room', 'meeting_room', 4, 100, 'TRY', 'active')$$,
  '42501', null,
  'LY-S3-30: an Organization that did not buy Resources cannot define one (gate 2)');
select app.set_request_context('1f100000-0000-4000-8000-00000000000a');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000d1', 'susp_room', 'Susp room', 'meeting_room', 4, 100, 'TRY', 'active')$$,
  '42501', null,
  'LY-S3-30: nor one whose Subscription is suspended (gate 1)');
select app.set_request_context('1f100000-0000-4000-8000-00000000000b');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000e1', 'closed_room', 'Closed room', 'meeting_room', 4, 100, 'TRY', 'active')$$,
  '42501', null,
  'LY-S3-30: nor one that is itself suspended');

-- Capability off at the Property (gate 3), then on again.
reset role;
update public.property_capabilities set enabled = false
 where property_id = '1f300000-0000-4000-8000-0000000000a1' and capability_key = 'resources';
set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'late_room', 'Late room', 'meeting_room', 4, 100, 'TRY', 'active')$$,
  '42501', null,
  'LY-S3-31: where Resources is switched off at the Property nobody can define a resource');
select throws_ok(
  $$select app.book_resource((select id from ly_boardroom), 'Kaya',
      (select noon + interval '5 hours' from ly_day), (select noon + interval '6 hours' from ly_day), null, null, null)$$,
  '42501', null,
  'LY-S3-31: nor book one');
select is((select count(*)::int from public.bookable_resources where property_id = '1f300000-0000-4000-8000-0000000000a1'), 0,
  'LY-S3-31: and the resources already there are not read either');
reset role;
update public.property_capabilities set enabled = true
 where property_id = '1f300000-0000-4000-8000-0000000000a1' and capability_key = 'resources';
set local role ranza_app;

-- A manager assigned to Property Two alone.
select app.set_request_context('1f100000-0000-4000-8000-00000000000d');
select lives_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a2', 'two_room', 'Room at Two', 'meeting_room', 4, 100, 'TRY', 'active')$$,
  'LY-S3-32: a manager assigned to Property Two defines a resource there');
select throws_ok(
  $$select app.save_bookable_resource('1f300000-0000-4000-8000-0000000000a1', 'one_room', 'Room at One', 'meeting_room', 4, 100, 'TRY', 'active')$$,
  '42501', null,
  'LY-S3-32: and not at Property One, which is not theirs');
select is(
  (select string_agg(code, ',' order by code) from public.bookable_resources),
  'two_room',
  'LY-S3-32: and reads the resources of Property Two and no other');
select throws_ok(
  $$select app.book_resource((select id from ly_boardroom), 'Kaya',
      (select noon + interval '7 hours' from ly_day), (select noon + interval '8 hours' from ly_day), null, null, null)$$,
  '42501', null,
  'LY-S3-32: nor can they book a resource of Property One');
reset role;

-- ---------------------------------------------------------------------------
-- Public API keys (LY-S4)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');

create temp table ly_keys (name text primary key, id uuid);
grant select, insert on ly_keys to ranza_app;

insert into ly_keys
select 'all', app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Channel manager', 'rk_live_AbCd',
         pg_temp.ly_hash('rk_live_all'),
         array['properties:read', 'availability:read', 'reservations:read', 'reservations:write', 'folios:read', 'resources:read'],
         now() + interval '30 days');
insert into ly_keys
select 'read', app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Reporting', 'rk_live_EfGh',
         pg_temp.ly_hash('rk_live_read'), array['properties:read', 'folios:read'], null);
select is((select count(*)::int from ly_keys), 2,
  'LY-S4-01: an owner issues keys');

select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Bad scope', 'rk_live_MnOp',
      pg_temp.ly_hash('rk_live_bad'), array['properties:read', 'admin:everything'], null)$$,
  'RZJ01', null,
  'LY-S4-02: a scope that is not on the allowlist is refused');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'No scope', 'rk_live_QrSt',
      pg_temp.ly_hash('rk_live_none'), array[]::text[], null)$$,
  'RZJ01', null,
  'LY-S4-02: and a key with no scope at all');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Not a hash', 'rk_live_UvWx',
      'rk_live_this-is-the-raw-key', array['properties:read'], null)$$,
  'RZJ01', null,
  'LY-S4-03: a raw key where the hash belongs is refused, so the raw key can never be stored by mistake');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Same again', 'rk_live_AbCd',
      pg_temp.ly_hash('rk_live_all'), array['properties:read'], null)$$,
  'RZJ03', null,
  'LY-S4-04: a key that already exists cannot be recorded twice');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Past', 'rk_live_YzAb',
      pg_temp.ly_hash('rk_live_past'), array['properties:read'], now() - interval '1 day')$$,
  'RZJ01', null,
  'LY-S4-04: nor one that has already expired');

select is(
  (select key_prefix from public.public_api_keys where id = (select id from ly_keys where name = 'all')),
  'rk_live_AbCd',
  'LY-S4-05: the owner reads the prefix of a key');
select throws_ok(
  $$select key_hash from public.public_api_keys$$,
  '42501', null,
  'LY-S4-06: and cannot read its hash: no grant names that column');
select throws_ok(
  $$select * from public.public_api_keys$$,
  '42501', null,
  'LY-S4-06: so a select of every column is refused as well');
select throws_ok(
  $$update public.public_api_keys set status = 'revoked'$$,
  '42501', null,
  'LY-S4-07: and a key is revoked by its command, not by a statement');

select app.set_request_context('1f100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Desk key', 'rk_live_CdEf',
      pg_temp.ly_hash('rk_live_desk'), array['properties:read'], null)$$,
  '42501', null,
  'LY-S4-08: the front desk cannot issue a key');
select is((select count(*)::int from public.public_api_keys), 0,
  'LY-S4-08: nor see that any exist');
reset role;
update public.property_capabilities set enabled = false
 where organization_id = '1f200000-0000-4000-8000-00000000000a' and capability_key = 'integrations';
set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Off key', 'rk_live_KlMn',
      pg_temp.ly_hash('rk_live_off'), array['properties:read'], null)$$,
  '42501', null,
  'LY-S4-09: where Integrations is switched off at every Property no key can be issued (gate 3)');
reset role;
update public.property_capabilities set enabled = true
 where organization_id = '1f200000-0000-4000-8000-00000000000a' and capability_key = 'integrations';
set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-00000000000a');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000d', 'Susp key', 'rk_live_OpQr',
      pg_temp.ly_hash('rk_live_susp'), array['properties:read'], null)$$,
  '42501', null,
  'LY-S4-09: nor one whose Subscription is suspended (gate 1)');
select app.set_request_context('1f100000-0000-4000-8000-00000000000d');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Scoped key', 'rk_live_StUv',
      pg_temp.ly_hash('rk_live_scoped'), array['properties:read'], null)$$,
  '42501', null,
  'LY-S4-09: nor a manager assigned to one Property: a key speaks for the whole Organization');

select app.set_request_context('1f100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select app.create_public_api_key('1f200000-0000-4000-8000-00000000000a', 'Rival key', 'rk_live_GhIj',
      pg_temp.ly_hash('rk_live_rival'), array['properties:read'], null)$$,
  '42501', null,
  'LY-S4-08: nor can another Organization''s owner issue one for A');
-- B issues its own key, so the isolation below has two sides
select app.set_request_context('1f100000-0000-4000-8000-000000000003');
insert into ly_keys
select 'b', app.create_public_api_key('1f200000-0000-4000-8000-00000000000b', 'B channel', 'rk_live_IjKl',
         pg_temp.ly_hash('rk_live_b'),
         array['properties:read', 'availability:read', 'reservations:read', 'reservations:write', 'folios:read', 'resources:read'], null);

-- Authenticating
reset role;
set local role ranza_app;

select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  'ok',
  'LY-S4-10: a good key with the scope asked is let in');
select is(
  (select organization_id from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  '1f200000-0000-4000-8000-00000000000a'::uuid,
  'LY-S4-10: and the Organization is the key''s own, which nothing the caller sends can change');
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_unknown'), 'properties:read', 'read')),
  'invalid',
  'LY-S4-11: a key nobody issued is invalid');
select is(
  (select outcome from app.authenticate_public_api_key('not-even-a-hash', 'properties:read', 'read')),
  'invalid',
  'LY-S4-11: and so is a string that is not a hash');
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_read'), 'reservations:write', 'write')),
  'forbidden_scope',
  'LY-S4-12: a key without the scope is forbidden, not unknown');
select app.set_request_context('1f100000-0000-4000-8000-000000000001');
select ok(
  (select last_used_at is not null from public.public_api_keys where id = (select id from ly_keys where name = 'all')),
  'LY-S4-13: a successful call stamps when the key was last used');

-- Revoke, expire, suspend
select lives_ok(
  $$select app.revoke_public_api_key((select id from ly_keys where name = 'read'))$$,
  'LY-S4-14: an owner revokes a key');
select lives_ok(
  $$select app.revoke_public_api_key((select id from ly_keys where name = 'read'))$$,
  'LY-S4-14: and revoking it again changes nothing');
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_read'), 'properties:read', 'read')),
  'invalid',
  'LY-S4-14: a revoked key is invalid on its very next call');
select is(
  (select status || '/' || (revoked_by is not null)::text from public.public_api_keys
    where id = (select id from ly_keys where name = 'read')),
  'revoked/true',
  'LY-S4-14: and who revoked it is kept');

select app.set_request_context('1f100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select app.revoke_public_api_key((select id from ly_keys where name = 'all'))$$,
  '42501', null,
  'LY-S4-15: another Organization''s owner cannot revoke A''s key');

reset role;
update public.public_api_keys set expires_at = now() - interval '1 minute'
 where id = (select id from ly_keys where name = 'all');
set local role ranza_app;
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  'invalid',
  'LY-S4-16: an expired key is invalid');
reset role;
update public.public_api_keys set expires_at = now() + interval '30 days'
 where id = (select id from ly_keys where name = 'all');

update public.subscriptions set status = 'suspended'
 where organization_id = '1f200000-0000-4000-8000-00000000000a';
set local role ranza_app;
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  'forbidden_organization',
  'LY-S4-17: a key whose Organization''s Subscription is suspended is forbidden');
reset role;
update public.subscriptions set status = 'past_due'
 where organization_id = '1f200000-0000-4000-8000-00000000000a';
set local role ranza_app;
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  'ok',
  'LY-S4-18: a Subscription that is past due is a grace period and the key still works');
reset role;
update public.subscriptions set status = 'active'
 where organization_id = '1f200000-0000-4000-8000-00000000000a';
update public.organizations set status = 'suspended'
 where id = '1f200000-0000-4000-8000-00000000000a';
set local role ranza_app;
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  'forbidden_organization',
  'LY-S4-19: a key of a suspended Organization is forbidden');
reset role;
update public.organizations set status = 'active'
 where id = '1f200000-0000-4000-8000-00000000000a';
delete from public.entitlements
 where organization_id = '1f200000-0000-4000-8000-00000000000a' and module_key = 'platform_core';
set local role ranza_app;
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_all'), 'properties:read', 'read')),
  'forbidden_organization',
  'LY-S4-20: and so is a key whose Organization has lost the integrations entitlement');
reset role;
insert into public.entitlements (organization_id, module_key, status)
values ('1f200000-0000-4000-8000-00000000000a', 'platform_core', 'active');
set local role ranza_app;

-- Rate limit: thirty writes a minute
create temp table ly_rate (n integer, outcome text, retry integer);
grant select, insert on ly_rate to ranza_app;
-- Late in a minute the thirty-two calls could straddle two windows.
select pg_sleep(case when extract(second from clock_timestamp()) > 45 then 16 else 0 end);
insert into ly_rate
select g, r.outcome, r.retry_after_seconds
  from generate_series(1, 32) as g
 cross join lateral app.authenticate_public_api_key(
        pg_temp.ly_hash('rk_live_b' || case when g > 0 then '' else 'x' end),
        'reservations:write', 'write') as r;
select is(
  (select count(*)::int from ly_rate where outcome = 'ok'),
  30,
  'LY-S4-21: a key may make thirty writes in a minute');
select is(
  (select count(*)::int from ly_rate where outcome = 'rate_limited' and retry >= 1),
  2,
  'LY-S4-21: and the thirty-first and after are rate limited, with a time to wait');
select is(
  (select outcome from app.authenticate_public_api_key(pg_temp.ly_hash('rk_live_b'), 'properties:read', 'read')),
  'ok',
  'LY-S4-22: reads are counted apart from writes, so a busy writer can still read');

-- What a key reads
select is(
  (select string_agg(name, ',' order by name) from app.public_api_properties(pg_temp.ly_hash('rk_live_all'))),
  'LY Aurora One,LY Aurora Two',
  'LY-S4-30: a key lists the Properties of its own Organization, and no other');
select is(
  (select string_agg(name, ',') from app.public_api_properties(pg_temp.ly_hash('rk_live_b'))),
  'LY Bosphorus',
  'LY-S4-30: and B''s key lists B''s');
select throws_ok(
  $$select * from app.public_api_properties(pg_temp.ly_hash('rk_live_unknown'))$$,
  'RZJ02', null,
  'LY-S4-31: an unknown key reads nothing');
select throws_ok(
  $$select * from app.public_api_properties(pg_temp.ly_hash('rk_live_read'))$$,
  'RZJ02', null,
  'LY-S4-31: a revoked key reads nothing');

select is(
  (select count(*)::int from app.public_api_availability(pg_temp.ly_hash('rk_live_all'),
     '1f300000-0000-4000-8000-0000000000a1', (select today + 10 from ly_day), (select today + 12 from ly_day), 2)),
  6,
  'LY-S4-32: availability lists the six rooms a Property can sell over those nights');
select is(
  (select count(*)::int from app.public_api_availability(pg_temp.ly_hash('rk_live_all'),
     '1f300000-0000-4000-8000-0000000000b1', (select today + 10 from ly_day), (select today + 12 from ly_day), 2)),
  0,
  'LY-S4-33: and for another Organization''s Property nothing, whatever id is sent');
select is(
  (select min(nightly_minor) || '/' || min(currency) from app.public_api_availability(pg_temp.ly_hash('rk_live_all'),
     '1f300000-0000-4000-8000-0000000000a1', (select today + 10 from ly_day), (select today + 12 from ly_day), 2)),
  '150000/TRY',
  'LY-S4-32: priced in integer minor units');
select throws_ok(
  $$select * from app.public_api_availability(pg_temp.ly_hash('rk_live_all'),
      '1f300000-0000-4000-8000-0000000000a1', current_date + 10, current_date + 80, 2)$$,
  'RZJ05', null,
  'LY-S4-34: more than thirty nights is not a stay');

-- Reservations: taken once per key, and nobody else's
create temp table ly_reservation (ref text, reservation uuid);
grant select, insert on ly_reservation to ranza_app;
insert into ly_reservation
select reference, reservation_id from app.public_api_create_reservation(
  pg_temp.ly_hash('rk_live_all'), '1f300000-0000-4000-8000-0000000000a1',
  '1f400000-0000-4000-8000-000000000201',
  (select today + 10 from ly_day), (select today + 12 from ly_day), 2, 0,
  'Eda', 'Yilmaz', 'eda-ly@example.test', '+90 555 123 4567', 'Late arrival', 'ly-api-booking-0001');
select is((select count(*)::int from ly_reservation), 1,
  'LY-S4-35: a key books a room');
select is(
  (select outcome || '/' || replayed::text || '/' || total_minor::text
     from app.public_api_create_reservation(
       pg_temp.ly_hash('rk_live_all'), '1f300000-0000-4000-8000-0000000000a1',
       '1f400000-0000-4000-8000-000000000201',
       (select today + 10 from ly_day), (select today + 12 from ly_day), 2, 0,
       'Eda', 'Yilmaz', 'eda-ly@example.test', '+90 555 123 4567', 'Late arrival', 'ly-api-booking-0001')),
  'booked/true/300000',
  'LY-S4-36: the same Idempotency-Key is the same booking, priced as quoted: two nights of 150,000');
reset role;
select is(
  (select count(*)::int from public.reservations where guest_id in
     (select id from public.guests where email = 'eda-ly@example.test')),
  1,
  'LY-S4-36: and there is one reservation');
select is(
  (select string_agg(event_type, ',' order by event_type) from outbox.events
    where payload ->> 'reservationId' = (select reservation::text from ly_reservation)),
  'reservation.api_booked,reservation.created',
  'LY-S4-36: a booking leaves the reservation.created a desk''s booking would leave and one reservation.api_booked, and the replay left no more');
select is(
  (select string_agg(distinct key, ',' order by key)
     from outbox.events, lateral jsonb_object_keys(payload) as key
    where event_type = 'reservation.api_booked'
      and payload ->> 'reservationId' = (select reservation::text from ly_reservation)),
  'keyId,propertyId,reservationId',
  'LY-S4-36: the event holds ids only: no name, no address, no key');
set local role ranza_app;
select is(
  (select outcome from app.public_api_create_reservation(
       pg_temp.ly_hash('rk_live_all'), '1f300000-0000-4000-8000-0000000000a1',
       '1f400000-0000-4000-8000-000000000201',
       (select today + 10 from ly_day), (select today + 13 from ly_day), 2, 0,
       'Eda', 'Yilmaz', 'eda-ly@example.test', '+90 555 123 4567', 'Late arrival', 'ly-api-booking-0001')),
  'idempotency_conflict',
  'LY-S4-37: a different request under the same key is refused');
select is(
  (select outcome from app.public_api_create_reservation(
       pg_temp.ly_hash('rk_live_all'), '1f300000-0000-4000-8000-0000000000a1',
       '1f400000-0000-4000-8000-000000000201',
       (select today + 11 from ly_day), (select today + 13 from ly_day), 2, 0,
       'Other', 'Person', 'other-ly@example.test', null, null, 'ly-api-booking-0002')),
  'unavailable',
  'LY-S4-38: a room already promised over those nights is unavailable');
select is(
  (select outcome from app.public_api_create_reservation(
       pg_temp.ly_hash('rk_live_all'), '1f300000-0000-4000-8000-0000000000b1',
       '1f400000-0000-4000-8000-000000000401',
       (select today + 10 from ly_day), (select today + 12 from ly_day), 2, 0,
       'Rival', 'Person', 'rival-ly@example.test', null, null, 'ly-api-booking-0003')),
  'not_found',
  'LY-S4-39: a Property of another Organization is not found, and nothing is booked there');
select is(
  (select count(*)::int from public.reservations where organization_id = '1f200000-0000-4000-8000-00000000000b'),
  0,
  'LY-S4-39: B has no reservation');
select throws_ok(
  $$select * from app.public_api_create_reservation(
      pg_temp.ly_hash('rk_live_read'), '1f300000-0000-4000-8000-0000000000a1',
      '1f400000-0000-4000-8000-000000000202',
      (select today + 10 from ly_day), (select today + 12 from ly_day), 2, 0,
      'No', 'Scope', 'noscope-ly@example.test', null, null, 'ly-api-booking-0004')$$,
  'RZJ02', null,
  'LY-S4-40: a key that may not write cannot book');
select throws_ok(
  $$select * from app.public_api_create_reservation(
      pg_temp.ly_hash('rk_live_all'), '1f300000-0000-4000-8000-0000000000a1',
      '1f400000-0000-4000-8000-000000000202',
      (select today + 10 from ly_day), (select today + 12 from ly_day), 2, 0,
      '<b>Bad', 'Name', 'bad-ly@example.test', null, null, 'ly-api-booking-0005')$$,
  'RZJ05', null,
  'LY-S4-41: a name with markup in it is not a name this API takes');

select is(
  (select count(*)::int from app.public_api_reservations(pg_temp.ly_hash('rk_live_all'), null, 50, 0)),
  2,
  'LY-S4-42: the key lists its Organization''s reservations: the desk''s and its own');
select is(
  (select count(*)::int from app.public_api_reservations(pg_temp.ly_hash('rk_live_b'), null, 50, 0)),
  0,
  'LY-S4-42: and B''s key none of them');

select is(
  (select count(*)::int from app.public_api_folios(pg_temp.ly_hash('rk_live_all'), null, 50, 0)),
  2,
  'LY-S4-43: a key lists the Folios of its own Organization');
select is(
  (select balance_minor from app.public_api_folios(pg_temp.ly_hash('rk_live_all'), null, 50, 0)
    where folio_id = '1f800000-0000-4000-8000-000000000001'),
  175000::bigint,
  'LY-S4-43: with the balance a Folio owes in minor units: the two add-ons, 100,000 and 75,000');
select is(
  (select count(*)::int from app.public_api_folios(pg_temp.ly_hash('rk_live_b'), null, 50, 0)),
  0,
  'LY-S4-44: and B''s key sees none of A''s');

select is(
  (select count(*)::int from app.public_api_resources(pg_temp.ly_hash('rk_live_all'), null, null, null)),
  4,
  'LY-S4-45: a key lists the resources of its Organization, across its Properties');
select is(
  (select jsonb_array_length(booked_slots) from app.public_api_resources(
      pg_temp.ly_hash('rk_live_all'), null,
      (select noon - interval '1 hour' from ly_day), (select noon + interval '12 hours' from ly_day))
    where code = 'boardroom'),
  2,
  'LY-S4-45: with the slots that are taken in a window, and nothing about who holds them');
select is(
  (select count(*)::int from app.public_api_resources(pg_temp.ly_hash('rk_live_b'), null, null, null)),
  0,
  'LY-S4-46: B''s key sees none of A''s');

-- The keys table is unreadable by a key and by anybody not entitled, and the
-- hash and the rate counters are not reachable by the runtime role
select throws_ok(
  $$select * from public.public_api_rate_limits$$,
  '42501', null,
  'LY-S4-47: the rate counters are nobody''s to read');
select throws_ok(
  $$select * from public.public_api_reservations$$,
  '42501', null,
  'LY-S4-47: nor the record of which key took which reservation');
select throws_ok(
  $$select app.public_api_key_organization(pg_temp.ly_hash('rk_live_all'), null)$$,
  '42501', null,
  'LY-S4-48: and the one definition of a good key cannot be asked directly, so it cannot be used to test hashes');

reset role;

-- ---------------------------------------------------------------------------
-- A webhook secret that is encrypted at rest still fits the table (LY-S5)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('1f100000-0000-4000-8000-000000000001');
select lives_ok(
  $$select app.create_webhook_endpoint('1f200000-0000-4000-8000-00000000000a', 'Encrypted secret',
      'https://hooks.example.test/ly', array['reservation.created'],
      'enc:v1:AAAAAAAAAAAAAAAA:BBBBBBBBBBBBBBBBBBBBBB:CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC')$$,
  'LY-S5-01: the signing-secret table accepts an enveloped secret as it accepts a bare one');
reset role;

select * from finish();
rollback;
