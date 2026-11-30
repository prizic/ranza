-- The public storefront and direct booking engine (SF-*, docs/features/storefront,
-- ADR 0082). Migrations 20260916023000 to 20260916023200.
--
-- Every assertion carries the id of the edge-case row it proves. The boundary
-- sabotages that were run against this suite, and the assertions that went
-- red, are recorded in docs/features/storefront/sabotage.md.
--
-- Dates are relative to the Property's own today and never fixed, so the suite
-- is the same suite on every day it runs.
begin;
select plan(108);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

-- Organizations:
--   A  active, good standing.   A1 sells, A2 has direct_booking switched off,
--      A3 has a page that is not published, A4 takes requests only.
--   B  active, somebody else's, with its own verified domain and one Property.
--   S  Subscription suspended.   P  Subscription past due.
--   X  Subscription active, the Organization itself suspended.
-- Users: 01 owner of A, 02 front desk of A (no configuration.manage), 03 owner of B.
insert into public.users (id, email) values
  ('5f100000-0000-4000-8000-000000000001', 'sf-owner-a@example.test'),
  ('5f100000-0000-4000-8000-000000000002', 'sf-desk-a@example.test'),
  ('5f100000-0000-4000-8000-000000000003', 'sf-owner-b@example.test');

insert into public.organizations (id, name, status) values
  ('5f200000-0000-4000-8000-00000000000a', 'SF Org A', 'active'),
  ('5f200000-0000-4000-8000-00000000000b', 'SF Org B', 'active'),
  ('5f200000-0000-4000-8000-00000000000c', 'SF Org S', 'active'),
  ('5f200000-0000-4000-8000-00000000000d', 'SF Org P', 'active'),
  ('5f200000-0000-4000-8000-00000000000e', 'SF Org X', 'suspended');

insert into public.properties (id, organization_id, name) values
  ('5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF Aurora Kadikoy'),
  ('5f300000-0000-4000-8000-0000000000a2', '5f200000-0000-4000-8000-00000000000a', 'SF Aurora Besiktas'),
  ('5f300000-0000-4000-8000-0000000000a3', '5f200000-0000-4000-8000-00000000000a', 'SF Aurora Draft'),
  ('5f300000-0000-4000-8000-0000000000a4', '5f200000-0000-4000-8000-00000000000a', 'SF Aurora Requests'),
  ('5f300000-0000-4000-8000-0000000000a5', '5f200000-0000-4000-8000-00000000000a', 'SF Aurora Hidden'),
  ('5f300000-0000-4000-8000-0000000000a6', '5f200000-0000-4000-8000-00000000000a', 'SF Aurora Dark'),
  ('5f300000-0000-4000-8000-0000000000b1', '5f200000-0000-4000-8000-00000000000b', 'SF Bosphorus One'),
  ('5f300000-0000-4000-8000-0000000000c1', '5f200000-0000-4000-8000-00000000000c', 'SF Suspended One'),
  ('5f300000-0000-4000-8000-0000000000d1', '5f200000-0000-4000-8000-00000000000d', 'SF PastDue One'),
  ('5f300000-0000-4000-8000-0000000000e1', '5f200000-0000-4000-8000-00000000000e', 'SF Closed One');

insert into public.subscriptions (organization_id, status) values
  ('5f200000-0000-4000-8000-00000000000a', 'active'),
  ('5f200000-0000-4000-8000-00000000000b', 'active'),
  ('5f200000-0000-4000-8000-00000000000c', 'suspended'),
  ('5f200000-0000-4000-8000-00000000000d', 'past_due'),
  ('5f200000-0000-4000-8000-00000000000e', 'active');

insert into public.entitlements (organization_id, module_key, status)
select organization.id, module.key, 'active'
  from public.organizations as organization
 cross join (values ('platform_core'), ('front_office')) as module (key)
 where organization.name like 'SF Org %';

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled)
select property.id, property.organization_id, capability.key,
       not ((property.name in ('SF Aurora Besiktas', 'SF Aurora Dark') and capability.key = 'direct_booking')
            or (property.name = 'SF Aurora Hidden' and capability.key = 'configuration'))
  from public.properties as property
 cross join (values ('configuration'), ('direct_booking')) as capability (key)
 where property.name like 'SF %';

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('5f200000-0000-4000-8000-00000000000a', '5f100000-0000-4000-8000-000000000001', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('5f200000-0000-4000-8000-00000000000a', '5f100000-0000-4000-8000-000000000002', 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('5f200000-0000-4000-8000-00000000000b', '5f100000-0000-4000-8000-000000000003', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide');

-- Rooms of A1. 101 and 102 are plain rooms, 201 a suite; 103 is blocked, 104
-- admits women only, 105 is of a kind with no price, 107 is let by the bed.
insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity, status, status_reason, admits) values
  ('5f400000-0000-4000-8000-000000000101', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-101', 'room', 2, 'available', null, null),
  ('5f400000-0000-4000-8000-000000000102', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-102', 'room', 4, 'available', null, null),
  ('5f400000-0000-4000-8000-000000000201', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-201', 'suite', 4, 'available', null, null),
  ('5f400000-0000-4000-8000-000000000103', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-103', 'room', 2, 'blocked', 'boiler', null),
  ('5f400000-0000-4000-8000-000000000104', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-104', 'room', 2, 'available', null, 'female'),
  ('5f400000-0000-4000-8000-000000000105', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-105', 'apartment', 2, 'available', null, null),
  ('5f400000-0000-4000-8000-000000000107', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'SF-107', 'room', 4, 'available', null, null);

insert into public.accommodation_units
  (id, property_id, organization_id, parent_id, parent_unit_type, name, unit_type, capacity) values
  ('5f400000-0000-4000-8000-000000000108', '5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a',
   '5f400000-0000-4000-8000-000000000107', 'room', 'SF-107-1', 'bed', 1);

-- One room each at the Properties that must not sell, and at the one that
-- takes requests.
insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity) values
  ('5f400000-0000-4000-8000-0000000000b1', '5f300000-0000-4000-8000-0000000000b1', '5f200000-0000-4000-8000-00000000000b', 'SF-B1', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000c1', '5f300000-0000-4000-8000-0000000000c1', '5f200000-0000-4000-8000-00000000000c', 'SF-C1', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000d1', '5f300000-0000-4000-8000-0000000000d1', '5f200000-0000-4000-8000-00000000000d', 'SF-D1', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000e1', '5f300000-0000-4000-8000-0000000000e1', '5f200000-0000-4000-8000-00000000000e', 'SF-E1', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000a2', '5f300000-0000-4000-8000-0000000000a2', '5f200000-0000-4000-8000-00000000000a', 'SF-A2', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000a3', '5f300000-0000-4000-8000-0000000000a3', '5f200000-0000-4000-8000-00000000000a', 'SF-A3', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000a4', '5f300000-0000-4000-8000-0000000000a4', '5f200000-0000-4000-8000-00000000000a', 'SF-A4', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000a5', '5f300000-0000-4000-8000-0000000000a5', '5f200000-0000-4000-8000-00000000000a', 'SF-A5', 'room', 2),
  ('5f400000-0000-4000-8000-0000000000a6', '5f300000-0000-4000-8000-0000000000a6', '5f200000-0000-4000-8000-00000000000a', 'SF-A6', 'room', 2);

insert into public.property_rates (organization_id, property_id, unit_type, amount_minor)
select property.organization_id, property.id, kind.unit_type, kind.amount
  from public.properties as property
 cross join (values ('room', 150000), ('suite', 300000)) as kind (unit_type, amount)
 where property.name like 'SF %';

-- Listings. Written as the owner of the tables, as a migration would, so that
-- the Staff command is tested on its own below.
insert into public.storefront_properties
  (property_id, organization_id, slug, is_published, headline_en, headline_tr, city, booking_mode, updated_by) values
  ('5f300000-0000-4000-8000-0000000000a1', '5f200000-0000-4000-8000-00000000000a', 'sf-aurora-kadikoy', true,  'Quiet rooms by the sea', 'Denizin yanında sessiz odalar', 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000001'),
  ('5f300000-0000-4000-8000-0000000000a2', '5f200000-0000-4000-8000-00000000000a', 'sf-aurora-besiktas', true, 'Besiktas rooms', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000001'),
  ('5f300000-0000-4000-8000-0000000000a3', '5f200000-0000-4000-8000-00000000000a', 'sf-aurora-draft', false, 'Not yet', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000001'),
  ('5f300000-0000-4000-8000-0000000000a4', '5f200000-0000-4000-8000-00000000000a', 'sf-aurora-requests', true, 'Ask us', null, 'Istanbul', 'request_only', '5f100000-0000-4000-8000-000000000001'),
  ('5f300000-0000-4000-8000-0000000000a5', '5f200000-0000-4000-8000-00000000000a', 'sf-aurora-hidden', false, 'Not for sale', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000001'),
  ('5f300000-0000-4000-8000-0000000000a6', '5f200000-0000-4000-8000-00000000000a', 'sf-aurora-dark', true, 'Switched off', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000001'),
  ('5f300000-0000-4000-8000-0000000000b1', '5f200000-0000-4000-8000-00000000000b', 'sf-bosphorus-one', true, 'On the strait', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000003'),
  ('5f300000-0000-4000-8000-0000000000c1', '5f200000-0000-4000-8000-00000000000c', 'sf-suspended-one', true, 'Closed', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000003'),
  ('5f300000-0000-4000-8000-0000000000d1', '5f200000-0000-4000-8000-00000000000d', 'sf-pastdue-one', true, 'Still open', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000003'),
  ('5f300000-0000-4000-8000-0000000000e1', '5f200000-0000-4000-8000-00000000000e', 'sf-closed-one', true, 'Closed org', null, 'Istanbul', 'instant_confirmed', '5f100000-0000-4000-8000-000000000003');

-- Domains. A holds one for A1 alone and one for the whole Organization; B holds
-- one for everything; one of A's is only claimed.
insert into public.brand_custom_domains
  (organization_id, property_id, hostname, status, verified_at, created_by) values
  ('5f200000-0000-4000-8000-00000000000a', '5f300000-0000-4000-8000-0000000000a1', 'book.sf-aurora.example', 'verified', now(), '5f100000-0000-4000-8000-000000000001'),
  ('5f200000-0000-4000-8000-00000000000a', null, 'group.sf-aurora.example', 'verified', now(), '5f100000-0000-4000-8000-000000000001'),
  ('5f200000-0000-4000-8000-00000000000a', null, 'pending.sf-aurora.example', 'pending_dns', null, '5f100000-0000-4000-8000-000000000001'),
  ('5f200000-0000-4000-8000-00000000000b', null, 'stay.sf-bosphorus.example', 'verified', now(), '5f100000-0000-4000-8000-000000000003');

-- What is already taken at A1. A confirmed booking holds 101 four to six nights
-- from now; a Stay holds 102 until the fifth night from now; a quote on 201
-- holds nothing.
create temp table sf_day (today date);
insert into sf_day select app.property_today('5f300000-0000-4000-8000-0000000000a1');
grant select on sf_day to ranza_app;

insert into public.guests (id, organization_id, full_name, email, phone) values
  ('5f500000-0000-4000-8000-000000000001', '5f200000-0000-4000-8000-00000000000a', 'Ada Existing', 'ada@example.test', '+90 555 000 0001');

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on) values
  ('5f600000-0000-4000-8000-000000000001', '5f200000-0000-4000-8000-00000000000a', '5f300000-0000-4000-8000-0000000000a1',
   '5f400000-0000-4000-8000-000000000101', '5f500000-0000-4000-8000-000000000001', 'guest', 'confirmed',
   (select today + 4 from sf_day), (select today + 6 from sf_day));

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on, hold_expires_at) values
  ('5f600000-0000-4000-8000-000000000002', '5f200000-0000-4000-8000-00000000000a', '5f300000-0000-4000-8000-0000000000a1',
   '5f400000-0000-4000-8000-000000000201', '5f500000-0000-4000-8000-000000000001', 'guest', 'requested',
   (select today + 4 from sf_day), (select today + 6 from sf_day), now() + interval '2 days');

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, stay_type, status, starts_on, ends_on) values
  ('5f700000-0000-4000-8000-000000000001', '5f200000-0000-4000-8000-00000000000a', '5f300000-0000-4000-8000-0000000000a1',
   '5f400000-0000-4000-8000-000000000102', 'guest', 'in_house',
   (select today - 1 from sf_day), (select today + 5 from sf_day));

-- The Property-wide bucket of A4 is full, so the next stranger is refused by
-- the door whatever address they come from.
insert into public.storefront_rate_limits (bucket_key, window_started_at, request_count) values
  ('sf:booking-property:5f300000-0000-4000-8000-0000000000a4', clock_timestamp(), 120);

-- A booking by 'who' on a given night offset, as a person would make it.
create function pg_temp.sf_book(
  slug text, unit uuid, a integer, b integer, guest_email text, key text, caller text,
  adults integer default 1
)
returns table (outcome text, code text, replayed boolean, total bigint, booking_status text)
language plpgsql as $$
begin
  return query
    select r.outcome, r.confirmation_code, r.replayed, r.total_minor, r.booking_status
      from app.storefront_create_direct_booking(
             slug, unit,
             (select today + a from sf_day), (select today + b from sf_day),
             adults, 0, 'Test', 'Guest', guest_email, '+90 555 111 2233', null,
             key, caller) as r;
end;
$$;
grant execute on function pg_temp.sf_book(text, uuid, integer, integer, text, text, text, integer) to ranza_app;

create function pg_temp.sf_units(slug text, a integer, b integer, guests integer)
returns text language sql as $$
  select coalesce(string_agg(unit_name, ',' order by unit_name), '')
    from app.storefront_search_availability(
           slug, (select today + a from sf_day), (select today + b from sf_day), guests)
$$;
grant execute on function pg_temp.sf_units(text, integer, integer, integer) to ranza_app;

create function pg_temp.sf_lead(kind text, slug text, who text, caller text)
returns text language sql as $$
  select outcome from app.storefront_submit_lead(
    kind, slug, 'Test Person', who, '+90 555 000 1111', 'Test Hotels', 3, 'en',
    'Hello there', 'example.test', caller)
$$;
grant execute on function pg_temp.sf_lead(text, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Publishing a Property's page (SF-S1-0x)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('5f100000-0000-4000-8000-000000000001');

select is(
  (select is_published::text from app.storefront_save_property_listing(
     '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-draft', true,
     'Now open', null, null, 'A quiet house', null, null, 'Istanbul', 'TR',
     '15:00', '11:00', 'Free until 48 hours before', null, null,
     'instant_confirmed', 'ready to sell')),
  'true',
  'SF-S1-01: the owner publishes a Property''s page');

select is(
  (select check_in_time || ' ' || check_out_time || ' ' || country_code
     from public.storefront_properties
    where property_id = '5f300000-0000-4000-8000-0000000000a3'),
  '15:00 11:00 TR',
  'SF-S1-01: and the hours it states are the ones it keeps');

select is(
  (select changed::text from app.storefront_save_property_listing(
     '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-draft', true,
     'Now open', null, null, 'A quiet house', null, null, 'Istanbul', 'TR',
     '15:00', '11:00', 'Free until 48 hours before', null, null,
     'instant_confirmed', null)),
  'false',
  'SF-S1-02: saving what is already there changes nothing');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-kadikoy', true,
      'Now open', null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  'RZS02',
  null,
  'SF-S1-03: an address another Property has is refused');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a3', 'Not A Slug!', false,
      null, null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  'RZS01',
  null,
  'SF-S1-04: an address that is not lower-case letters, digits and hyphens is refused');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-draft', true,
      '  ', null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  'RZS03',
  null,
  'SF-S1-05: a page with nothing to say is not published');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-draft', true,
      'Open <script>', null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  '23514',
  null,
  'SF-S1-06: a headline that carries markup is refused by the table');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a2', 'sf-aurora-besiktas', true,
      'Besiktas rooms', null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  '42501',
  null,
  'SF-S1-07: a Property that has not switched direct booking on cannot be published');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a5', 'sf-aurora-hidden', false,
      'Not for sale', null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  '42501',
  null,
  'SF-S1-07a: nor can a page be saved where the Configuration capability is off');

select is(
  (select is_published::text from app.storefront_save_property_listing(
     '5f300000-0000-4000-8000-0000000000a2', 'sf-aurora-besiktas', false,
     'Besiktas rooms', null, null, null, null, null, null, 'TR', '14:00', '12:00',
     null, null, null, 'instant_confirmed', 'withdrawn')),
  'false',
  'SF-S1-08: but a page can always be taken down');

select is(
  (select count(*)::int from audit.records
    where action = 'storefront.listing_saved'
      and subject_id = '5f300000-0000-4000-8000-0000000000a3'),
  2,
  'SF-S1-09: every save is in the audit record, the unchanged one too');

select is(
  (select count(*)::int from public.storefront_properties),
  5,
  'SF-S1-10: the owner reads the listings of the five Properties of their Organization where Configuration is on, and none of anyone else''s');

select throws_ok(
  $$update public.storefront_properties set is_published = false$$,
  '42501',
  null,
  'SF-S1-11: no client writes a listing except through the command');

select throws_ok(
  $$select * from public.storefront_rate_limits$$,
  '42501',
  null,
  'SF-S1-12: nobody reads the buckets');

select throws_ok(
  $$select * from public.storefront_bookings$$,
  '42501',
  null,
  'SF-S1-13: nor the idempotency keys');

select app.set_request_context('5f100000-0000-4000-8000-000000000002');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-draft', false,
      null, null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  '42501',
  null,
  'SF-S1-14: front desk, who lacks configuration.manage, cannot publish');

select is(
  (select count(*)::int from public.storefront_properties),
  0,
  'SF-S1-15: nor read the listings');

select app.set_request_context('5f100000-0000-4000-8000-000000000003');

select throws_ok(
  $$select * from app.storefront_save_property_listing(
      '5f300000-0000-4000-8000-0000000000a3', 'sf-aurora-draft', false,
      null, null, null, null, null, null, null, 'TR', '14:00', '12:00',
      null, null, null, 'instant_confirmed', null)$$,
  '42501',
  null,
  'SF-S1-16: the owner of another Organization cannot publish this Property');

select is(
  (select count(*)::int from public.storefront_properties
    where organization_id = '5f200000-0000-4000-8000-00000000000a'),
  0,
  'SF-S1-17: nor read its listing');

-- ---------------------------------------------------------------------------
-- Nobody has signed in: what a page may be shown (SF-S2-0x)
-- ---------------------------------------------------------------------------

select app.set_request_context(null);

select is(
  (select count(*)::int from public.storefront_properties),
  0,
  'SF-S2-01: a caller with no identity reads no listing from the table');

select is(
  (select property_name from app.storefront_resolve_property('storefront.example.test', 'sf-aurora-kadikoy')),
  'SF Aurora Kadikoy',
  'SF-S2-02: a published Property''s page is resolved by its address');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'SF-Aurora-Kadikoy ')),
  1,
  'SF-S2-03: whatever the case or the stray space of the address');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-aurora-besiktas')),
  0,
  'SF-S2-04: a page that is not published, since it was taken down, is nothing');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-aurora-hidden')),
  0,
  'SF-S2-04a: nor one never published, though it is switched on');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-aurora-dark')),
  0,
  'SF-S2-04b: nor one whose page is published but whose direct booking is switched off');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-aurora-requests')),
  1,
  'SF-S2-05: while a request-only page is shown');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-aurora-nowhere')),
  0,
  'SF-S2-06: an address nobody has is nothing, the same nothing');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-suspended-one')),
  0,
  'SF-S2-07: a Property of an Organization whose Subscription is suspended is not shown');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-pastdue-one')),
  1,
  'SF-S2-08: one whose Subscription is past due, in its grace period, is');

select is(
  (select count(*)::int from app.storefront_resolve_property('storefront.example.test', 'sf-closed-one')),
  0,
  'SF-S2-09: nor one of a suspended Organization');

select is(
  (select count(*)::int from app.storefront_resolve_property('book.sf-aurora.example', 'sf-bosphorus-one')),
  0,
  'SF-S2-10: a custom domain serves nobody else''s Property: another Organization''s address, asked at this one''s hostname, is nothing');

select is(
  (select count(*)::int from app.storefront_resolve_property('group.sf-aurora.example', 'sf-bosphorus-one')),
  0,
  'SF-S2-10a: nor does a domain held for the whole Organization serve another Organization''s');

select is(
  (select count(*)::int from app.storefront_resolve_property('group.sf-aurora.example', 'sf-aurora-requests')),
  1,
  'SF-S2-10b: but serves any Property of its own');

select is(
  (select count(*)::int from app.storefront_resolve_property('book.sf-aurora.example', 'sf-aurora-requests')),
  0,
  'SF-S2-11: nor another Property of its own Organization when the domain is for one Property');

select is(
  (select on_custom_domain::text from app.storefront_resolve_property('book.sf-aurora.example', 'sf-aurora-kadikoy')),
  'true',
  'SF-S2-12: but its own, and says it is on a custom domain');

select is(
  (select slug from app.storefront_resolve_property('book.sf-aurora.example', null)),
  'sf-aurora-kadikoy',
  'SF-S2-13: with no address, a domain held for one Property shows that Property');

select is(
  (select slug from app.storefront_resolve_property('stay.sf-bosphorus.example', null)),
  'sf-bosphorus-one',
  'SF-S2-14: an Organization-wide domain with one published Property shows it');

select is(
  (select count(*)::int from app.storefront_resolve_property('group.sf-aurora.example', null)),
  0,
  'SF-S2-15: with several published Properties it picks none');

select is(
  (select string_agg(slug, ',' order by slug) from app.storefront_list_properties('group.sf-aurora.example')),
  'sf-aurora-draft,sf-aurora-kadikoy,sf-aurora-requests',
  'SF-S2-16: and offers the published ones, and only those of its own Organization');

select is(
  (select count(*)::int from app.storefront_list_properties('storefront.example.test')),
  0,
  'SF-S2-17: the product''s own address lists nothing');

select is(
  (select count(*)::int from app.storefront_resolve_property('pending.sf-aurora.example', null)),
  0,
  'SF-S2-18: a domain that is only claimed names nothing');

select doesnt_match(
  pg_get_function_result('app.storefront_resolve_property(text,text)'::regprocedure),
  '(^|[ ,(])[a-z_]*_id ',
  'SF-S2-19: the page''s answer carries no identifier of an Organization or a Property');

select doesnt_match(
  pg_get_function_result('app.storefront_list_properties(text)'::regprocedure),
  '(^|[ ,(])[a-z_]*_id ',
  'SF-S2-20: nor does the list of a company''s Properties');

-- ---------------------------------------------------------------------------
-- What can be booked, and for how much (SF-S3-0x)
-- ---------------------------------------------------------------------------

select is(
  pg_temp.sf_units('sf-aurora-kadikoy', 20, 22, 2),
  'SF-101,SF-102,SF-201',
  'SF-S3-01: the rooms offered are the ones a desk could sell whole: not the blocked, the women-only, the unpriced, the one let by the bed, nor the bed');

select is(
  pg_temp.sf_units('sf-aurora-kadikoy', 20, 22, 3),
  'SF-102,SF-201',
  'SF-S3-02: a party is offered only rooms that sleep it');

select is(
  (select total_minor::text || ' ' || nightly_minor::text || ' ' || nights::text || ' ' || currency
     from app.storefront_search_availability(
            'sf-aurora-kadikoy', (select today + 20 from sf_day), (select today + 23 from sf_day), 1)
    where unit_name = 'SF-101'),
  '450000 150000 3 TRY',
  'SF-S3-03: the price is integer minor units, nightly times nights, in the Property''s currency');

select is(
  pg_temp.sf_units('sf-aurora-kadikoy', 4, 6, 1),
  'SF-201',
  'SF-S3-04: a confirmed booking and a Stay take their rooms off the list over their own nights, and a quote does not take the suite');

select is(
  pg_temp.sf_units('sf-aurora-kadikoy', 6, 8, 1),
  'SF-101,SF-102,SF-201',
  'SF-S3-05: a booking that ends the morning the search begins does not hold the room (nights are half-open)');

select is(
  pg_temp.sf_units('sf-aurora-kadikoy', 3, 5, 1),
  'SF-201',
  'SF-S3-06: a search that straddles the first night of a booking, or of a Stay, loses the room');

select is(
  pg_temp.sf_units('sf-aurora-kadikoy', 5, 7, 1),
  'SF-102,SF-201',
  'SF-S3-07: a Stay holds its room through the night before it leaves and not the night it leaves');

select is(
  pg_temp.sf_units('sf-suspended-one', 20, 22, 1),
  '',
  'SF-S3-08: a Property that may not be shown has no rooms to offer');

select is(
  pg_temp.sf_units('sf-aurora-draft-nowhere', 20, 22, 1),
  '',
  'SF-S3-09: nor one that does not exist');

select is(
  pg_temp.sf_units('sf-aurora-hidden', 20, 22, 1) || '|' || pg_temp.sf_units('sf-aurora-dark', 20, 22, 1),
  '|',
  'SF-S3-09a: nor one never published, nor one switched off');

select throws_ok(
  $$select * from app.storefront_search_availability(
      'sf-aurora-kadikoy', (select today + 5 from sf_day), (select today + 5 from sf_day), 1)$$,
  '22023', null,
  'SF-S3-10: a stay of no nights is not a search');

select throws_ok(
  $$select * from app.storefront_search_availability(
      'sf-aurora-kadikoy', (select today - 1 from sf_day), (select today + 2 from sf_day), 1)$$,
  '22023', null,
  'SF-S3-11: nor one that began before today');

select throws_ok(
  $$select * from app.storefront_search_availability(
      'sf-aurora-kadikoy', (select today + 5 from sf_day), (select today + 40 from sf_day), 1)$$,
  '22023', null,
  'SF-S3-12: nor one longer than thirty nights');

-- ---------------------------------------------------------------------------
-- Booking a room (SF-S4-0x)
-- ---------------------------------------------------------------------------

select is(
  (select outcome || ' ' || booking_status || ' ' || total::text from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 10, 12, 'new.guest@example.test',
     'idem-key-sf-0000001', 'caller-one')),
  'booked confirmed 300000',
  'SF-S4-01: a stranger books a room and is told the booking and its exact total');

select matches(
  (select code from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 10, 12, 'new.guest@example.test',
     'idem-key-sf-0000001', 'caller-one')),
  '^R[0-9A-Z]{6}$',
  'SF-S4-02: the confirmation code is the reference the desk reads out');

select is(
  (select replayed::text from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 10, 12, 'new.guest@example.test',
     'idem-key-sf-0000001', 'caller-one')),
  'true',
  'SF-S4-03: the same key again is the same booking, not a second');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 14, 16, 'new.guest@example.test',
     'idem-key-sf-0000001', 'caller-one')),
  'idempotency_conflict',
  'SF-S4-04: the same key for a different booking is refused, not answered with the first');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 11, 13, 'other.guest@example.test',
     'idem-key-sf-0000002', 'caller-two-01')),
  'unavailable',
  'SF-S4-05: a room taken over any of those nights is unavailable');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 12, 14, 'other.guest@example.test',
     'idem-key-sf-0000003', 'caller-two-02')),
  'booked',
  'SF-S4-06: but the night the first booking leaves is free to the next');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000103', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000004', 'caller-two-03')),
  'unavailable',
  'SF-S4-07: a blocked room cannot be booked by naming it');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000104', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000005', 'caller-two-04')),
  'unavailable',
  'SF-S4-08: nor a room that admits one gender, nor one let by the bed, nor a bed');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000108', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000006', 'caller-two-05')),
  'unavailable',
  'SF-S4-09: the bed itself is not for sale here');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000105', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000007', 'caller-two-06')),
  'unavailable',
  'SF-S4-10: a room with no price is not sold');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000102', 8, 10, 'other.guest@example.test',
     'idem-key-sf-0000008', 'caller-two-07')),
  'booked',
  'SF-S4-11: a room is free once the Stay that held it has left');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000102', 3, 5, 'other.guest@example.test',
     'idem-key-sf-0000009', 'caller-two-08')),
  'unavailable',
  'SF-S4-12: and not while it is held');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-0000000000b1', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000010', 'caller-two-09')),
  'unavailable',
  'SF-S4-13: a room of another Property cannot be booked through this one''s address');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-draft-nowhere', '5f400000-0000-4000-8000-000000000101', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000011', 'caller-two-10')),
  'not_found',
  'SF-S4-14: an address that sells nothing is not found');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-suspended-one', '5f400000-0000-4000-8000-0000000000c1', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000012', 'caller-two-11')),
  'not_found',
  'SF-S4-15: nor one whose Subscription is suspended');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-hidden', '5f400000-0000-4000-8000-0000000000a5', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000113', 'caller-hidden')),
  'not_found',
  'SF-S4-15a: nor one never published');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-dark', '5f400000-0000-4000-8000-0000000000a6', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000114', 'caller-dark')),
  'not_found',
  'SF-S4-16a: nor one that published a page and then switched direct booking off');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-besiktas', '5f400000-0000-4000-8000-0000000000a2', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000013', 'caller-two-12')),
  'not_found',
  'SF-S4-16: nor one that has switched direct booking off');

select is(
  (select outcome || ' ' || booking_status from pg_temp.sf_book(
     'sf-pastdue-one', '5f400000-0000-4000-8000-0000000000d1', 30, 32, 'other.guest@example.test',
     'idem-key-sf-0000014', 'caller-two-13')),
  'booked confirmed',
  'SF-S4-17: a Subscription past due, in its grace, still sells');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-requests', '5f400000-0000-4000-8000-0000000000a4', 30, 32, 'asker@example.test',
     'idem-key-sf-0000015', 'caller-three')),
  'rate_limited',
  'SF-S4-18: a door that is already full refuses a stranger whatever address they come from');

select throws_ok(
  $$select * from pg_temp.sf_book(
      'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 30, 32, 'not an email',
      'idem-key-sf-0000016', 'caller-two-14')$$,
  '22023', null,
  'SF-S4-19: a booking this form could not have sent is refused outright');

select throws_ok(
  $$select * from pg_temp.sf_book(
      'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 30, 32, 'a@example.test',
      'short', 'caller-two-15')$$,
  '22023', null,
  'SF-S4-20: and so is a key too short to be unguessable');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 30, 32, 'ada@example.test',
     'idem-key-sf-0000017', 'caller-four')),
  'booked',
  'SF-S4-21: a returning guest, matched by their email, books as themselves');

-- A caller is counted per address: the seventh in the hour is refused.
select is(
  (select string_agg(outcome, ',' order by n)
     from generate_series(1, 7) as n,
          lateral pg_temp.sf_book(
            'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000201', 40 + n, 41 + n,
            'burst@example.test', 'idem-key-sf-burst-' || n, 'caller-burst')),
  'booked,booked,booked,booked,booked,booked,rate_limited',
  'SF-S4-22: a burst past the limit is refused, from the seventh');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000201', 60, 61,
     'burst@example.test', 'idem-key-sf-burst-9', 'caller-burst')),
  'rate_limited',
  'SF-S4-23: and stays refused, because the refusal was counted and kept');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000201', 60, 61,
     'burst@example.test', 'idem-key-sf-burst-9', 'caller-elsewhere')),
  'booked',
  'SF-S4-24: while somebody else, from another address, is not');

-- What the public could not see, and what was written.
reset role;

select is(
  (select booking_source || ' ' || status || ' ' || nightly_rate_minor::text || ' ' || trim(rate_currency)
     from public.reservations
    where reference = (select code from pg_temp.sf_book(
            'sf-aurora-kadikoy', '5f400000-0000-4000-8000-000000000101', 10, 12,
            'new.guest@example.test', 'idem-key-sf-0000001', 'caller-one'))),
  'direct_web confirmed 150000 TRY',
  'SF-S4-25: the booking is a Reservation from the web, confirmed, stamped with the price the page quoted');

select is(
  (select count(*)::int from public.reservations
    where guest_id = (select id from public.guests where email = 'new.guest@example.test' and organization_id = '5f200000-0000-4000-8000-00000000000a')
      and booking_source = 'direct_web'),
  1,
  'SF-S4-26: and there is one, however many times the key was pressed');

select is(
  (select phone from public.guests where email = 'ada@example.test' and organization_id = '5f200000-0000-4000-8000-00000000000a'),
  '+90 555 000 0001',
  'SF-S4-27: a booking that names an existing guest does not rewrite their profile');

select is(
  (select count(*)::int from public.guests where email = 'ada@example.test' and organization_id = '5f200000-0000-4000-8000-00000000000a'),
  1,
  'SF-S4-28: nor create a second of them');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'reservation.direct_booked'
      and payload ->> 'reservationId' = (select id::text from public.reservations
            where guest_id = (select id from public.guests where email = 'new.guest@example.test' and organization_id = '5f200000-0000-4000-8000-00000000000a'))),
  1,
  'SF-S4-29: a booking leaves one reservation.direct_booked event');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'reservation.created'
      and payload ->> 'reservationId' = (select id::text from public.reservations
            where guest_id = (select id from public.guests where email = 'new.guest@example.test' and organization_id = '5f200000-0000-4000-8000-00000000000a'))),
  1,
  'SF-S4-30: and the reservation.created a desk''s booking would leave');

select is(
  (select string_agg(key, ',' order by key)
     from outbox.events, lateral jsonb_object_keys(payload) as key
    where event_type = 'reservation.direct_booked'
      and payload ->> 'reservationId' = (select id::text from public.reservations
            where guest_id = (select id from public.guests where email = 'new.guest@example.test' and organization_id = '5f200000-0000-4000-8000-00000000000a'))),
  'accommodationUnitId,bookingMode,guestId,propertyId,reservationId',
  'SF-S4-31: the event holds ids and the mode and no name or address');

set local role ranza_app;
select app.set_request_context(null);

select is(
  (select count(*)::int from public.reservations)
  + (select count(*)::int from public.guests)
  + (select count(*)::int from public.storefront_leads),
  0,
  'SF-S4-32: a caller with no identity reads no reservation, no guest and no lead');

-- ---------------------------------------------------------------------------
-- A request-only page records a quote (SF-S5-0x)
-- ---------------------------------------------------------------------------

reset role;
delete from public.storefront_rate_limits where bucket_key like 'sf:booking-property:%';
set local role ranza_app;
select app.set_request_context(null);

select is(
  (select outcome || ' ' || booking_status from pg_temp.sf_book(
     'sf-aurora-requests', '5f400000-0000-4000-8000-0000000000a4', 30, 32, 'asker@example.test',
     'idem-key-sf-0000018', 'caller-five')),
  'requested requested',
  'SF-S5-01: a request-only Property records a request and not a booking');

select is(
  (select outcome from pg_temp.sf_book(
     'sf-aurora-requests', '5f400000-0000-4000-8000-0000000000a4', 30, 32, 'second@example.test',
     'idem-key-sf-0000019', 'caller-five')),
  'requested',
  'SF-S5-02: and two people may ask for the same nights, because a request holds nothing');

select is(
  pg_temp.sf_units('sf-aurora-requests', 30, 32, 1),
  'SF-A4',
  'SF-S5-03: so the room is still offered');

reset role;

select is(
  (select count(*)::int from public.reservations
    where accommodation_unit_id = '5f400000-0000-4000-8000-0000000000a4'
      and status = 'requested' and hold_expires_at > now()),
  2,
  'SF-S5-04: each is a quote that lapses, as a quote at the desk does');

-- ---------------------------------------------------------------------------
-- Leads (SF-S6-0x)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context(null);

select is(
  pg_temp.sf_lead('platform_demo', null, 'demo.one@example.test', 'lead-caller-1'),
  'accepted',
  'SF-S6-01: somebody asks for a demo');

select is(
  pg_temp.sf_lead('property_inquiry', 'sf-aurora-kadikoy', 'ask.one@example.test', 'lead-caller-1'),
  'accepted',
  'SF-S6-02: somebody asks a Property a question');

select is(
  pg_temp.sf_lead('property_inquiry', 'sf-aurora-besiktas', 'ask.two@example.test', 'lead-caller-1'),
  'not_found',
  'SF-S6-03: a Property that is not shown cannot be asked');

select throws_ok(
  $$select pg_temp.sf_lead('somebody_else', null, 'x.one@example.test', 'lead-caller-1')$$,
  '22023', null,
  'SF-S6-04: a kind of lead this form never sends is refused');

select throws_ok(
  $$select pg_temp.sf_lead('platform_demo', null, 'not an email', 'lead-caller-1')$$,
  '22023', null,
  'SF-S6-05: as is an address that is not one');

select is(
  (select string_agg(pg_temp.sf_lead('platform_demo', null, 'flood.' || n || '@example.test', 'lead-caller-2'), ',' order by n)
     from generate_series(1, 6) as n),
  'accepted,accepted,accepted,accepted,accepted,rate_limited',
  'SF-S6-06: a sixth lead from one address in the hour is refused');

reset role;

select is(
  (select count(*)::int from public.storefront_leads where lead_kind = 'property_inquiry'
     and organization_id = '5f200000-0000-4000-8000-00000000000a'
     and property_id = '5f300000-0000-4000-8000-0000000000a1'),
  1,
  'SF-S6-07: an inquiry is kept against the Property it asked');

select is(
  (select count(*)::int from public.storefront_leads
    where lead_kind = 'platform_demo' and (organization_id is not null or property_id is not null)),
  0,
  'SF-S6-08: and a demo request against none');

select is(
  (select count(*)::int from outbox.events where event_type = 'storefront.lead_received'),
  1,
  'SF-S6-09: an inquiry tells the Organization''s queue, and a demo request tells nobody''s');

set local role ranza_app;
select app.set_request_context('5f100000-0000-4000-8000-000000000001');

select is(
  (select string_agg(email, ',' order by email) from public.storefront_leads),
  'ask.one@example.test',
  'SF-S6-10: the owner reads the inquiries put to their own Property, and no demo request');

select app.set_request_context('5f100000-0000-4000-8000-000000000002');

select is(
  (select count(*)::int from public.storefront_leads),
  0,
  'SF-S6-11: front desk, without configuration.manage, reads none');

select app.set_request_context('5f100000-0000-4000-8000-000000000003');

select is(
  (select count(*)::int from public.storefront_leads),
  0,
  'SF-S6-12: nor does another Organization');

-- ---------------------------------------------------------------------------
-- The price stamp is not a way in (SF-S7-0x)
-- ---------------------------------------------------------------------------

select app.set_request_context('5f100000-0000-4000-8000-000000000003');

do $$
begin
  perform set_config('app.storefront_booking_property', '5f300000-0000-4000-8000-0000000000a1', true);
end;
$$;

select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on, booking_source)
    values ('5f200000-0000-4000-8000-00000000000a', '5f300000-0000-4000-8000-0000000000a1',
            '5f400000-0000-4000-8000-000000000201', '5f500000-0000-4000-8000-000000000001',
            'guest', 'confirmed', current_date + 200, current_date + 201, 'direct_web')$$,
  '42501', null,
  'SF-S7-01: naming the storefront''s setting does not let another Organization''s Staff insert a booking');

select app.set_request_context(null);

select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on, booking_source)
    values ('5f200000-0000-4000-8000-00000000000a', '5f300000-0000-4000-8000-0000000000a1',
            '5f400000-0000-4000-8000-000000000201', '5f500000-0000-4000-8000-000000000001',
            'guest', 'confirmed', current_date + 200, current_date + 201, 'direct_web')$$,
  '42501', null,
  'SF-S7-02: and a caller with no identity cannot insert a booking at all, only call the definer');

select * from finish();
rollback;
