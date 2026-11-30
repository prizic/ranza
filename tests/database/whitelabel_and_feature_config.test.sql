-- White-label completeness, feature-configuration scopes and saved views
-- (WL-S1-*, WL-S2-*, WL-S3-*; docs/features/whitelabel-and-command-palette,
-- ADR 0081). Migrations 20260916022500 to 20260916022700.
--
-- Every assertion carries the id of the edge-case row it proves, followed by what
-- it asserts. The boundary sabotages that were run against this suite, and the
-- assertions that went red, are recorded in
-- docs/features/whitelabel-and-command-palette/sabotage.md.
begin;
select plan(208);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

-- A is the Organization under test, with two Properties. B is somebody else's.
-- S has a suspended Subscription. Users:
--   01 owner of A, whole Organization      02 manager of A at A1 only
--   03 front desk of A                     04 owner of B
--   05 Resident staying at A1              06 manager of A at A2 only
--   07 owner of S                          08 owner of A at A1 only
insert into public.users (id, email) values
  ('e1000000-0000-4000-8000-000000000001', 'wl-owner-a@example.test'),
  ('e1000000-0000-4000-8000-000000000002', 'wl-manager-a1@example.test'),
  ('e1000000-0000-4000-8000-000000000003', 'wl-desk-a@example.test'),
  ('e1000000-0000-4000-8000-000000000004', 'wl-owner-b@example.test'),
  ('e1000000-0000-4000-8000-000000000005', 'wl-resident-a1@example.test'),
  ('e1000000-0000-4000-8000-000000000006', 'wl-manager-a2@example.test'),
  ('e1000000-0000-4000-8000-000000000007', 'wl-owner-s@example.test'),
  ('e1000000-0000-4000-8000-000000000008', 'wl-owner-a1@example.test');

insert into public.organizations (id, name, status) values
  ('e2000000-0000-4000-8000-00000000000a', 'WL Org A', 'active'),
  ('e2000000-0000-4000-8000-00000000000b', 'WL Org B', 'active'),
  ('e2000000-0000-4000-8000-00000000000c', 'WL Org S', 'active');

insert into public.properties (id, organization_id, name) values
  ('e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'WL A One'),
  ('e3000000-0000-4000-8000-0000000000a2', 'e2000000-0000-4000-8000-00000000000a', 'WL A Two'),
  ('e3000000-0000-4000-8000-0000000000b1', 'e2000000-0000-4000-8000-00000000000b', 'WL B One'),
  ('e3000000-0000-4000-8000-0000000000c1', 'e2000000-0000-4000-8000-00000000000c', 'WL S One');

insert into public.subscriptions (organization_id, status) values
  ('e2000000-0000-4000-8000-00000000000a', 'active'),
  ('e2000000-0000-4000-8000-00000000000b', 'active'),
  ('e2000000-0000-4000-8000-00000000000c', 'suspended');

-- A holds Platform Core, Front Office and Billing, and had Maintenance revoked.
-- It never held Human Resources, Analytics or Housekeeping.
insert into public.entitlements (organization_id, module_key, status) values
  ('e2000000-0000-4000-8000-00000000000a', 'platform_core', 'active'),
  ('e2000000-0000-4000-8000-00000000000a', 'front_office', 'active'),
  ('e2000000-0000-4000-8000-00000000000a', 'billing_folios', 'active'),
  ('e2000000-0000-4000-8000-00000000000a', 'maintenance', 'revoked'),
  ('e2000000-0000-4000-8000-00000000000b', 'platform_core', 'active'),
  ('e2000000-0000-4000-8000-00000000000c', 'platform_core', 'active');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'configuration', true),
  ('e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'portal_stay_overview', true),
  ('e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'finance', false),
  ('e3000000-0000-4000-8000-0000000000a2', 'e2000000-0000-4000-8000-00000000000a', 'configuration', true),
  ('e3000000-0000-4000-8000-0000000000b1', 'e2000000-0000-4000-8000-00000000000b', 'configuration', true),
  ('e3000000-0000-4000-8000-0000000000c1', 'e2000000-0000-4000-8000-00000000000c', 'configuration', true);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000001', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000002', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000003', 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000000-0000-4000-8000-00000000000b', 'e1000000-0000-4000-8000-000000000004', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000006', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('e2000000-0000-4000-8000-00000000000c', 'e1000000-0000-4000-8000-000000000007', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000008', 'owner', '00000000-0000-0000-0000-000000000000', 'assigned_properties');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000002'),
  ('e3000000-0000-4000-8000-0000000000a2', 'e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000006'),
  ('e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000008');

insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'WL-101', 'room', 2);

insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('e4000000-0000-4000-8000-000000000002', 'e3000000-0000-4000-8000-0000000000a1', 'e2000000-0000-4000-8000-00000000000a', 'WL-102', 'room', 2);

-- Staff who are also staying at the Property they manage: the one place a
-- Resident's read policy and a Staff write policy come apart. An update must
-- read the row it changes, and the Staff read policy asks for the same
-- permission as the write does, so for anybody who only passes by being staff a
-- clause deleted from the write policy changes nothing; this manager can read
-- the override as a Resident and must still write none.
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, user_id,
   stay_type, status, starts_on, ends_on) values
  ('e5000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1', 'e4000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000002', 'guest', 'in_house', date '2026-09-01', null);

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, user_id,
   stay_type, status, starts_on, ends_on) values
  ('e5000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1', 'e4000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000005', 'resident', 'in_house', date '2026-09-01', null);

insert into public.organization_brands (organization_id, primary_color, updated_by) values
  ('e2000000-0000-4000-8000-00000000000a', '#0f5132', 'e1000000-0000-4000-8000-000000000001'),
  ('e2000000-0000-4000-8000-00000000000b', '#7a1e3c', 'e1000000-0000-4000-8000-000000000004');

create temp table wl_ids (name text primary key, id uuid, token text);
grant select, insert, update on wl_ids to ranza_app;

-- How many rows a statement changed, or -1 when it was refused by raising.
create function pg_temp.rows_changed(statement text) returns integer
language plpgsql as $$
declare
  changed integer;
begin
  execute statement;
  get diagnostics changed = row_count;
  return changed;
exception
  when insufficient_privilege then return -1;
end;
$$;
grant execute on function pg_temp.rows_changed(text) to ranza_app;

-- ---------------------------------------------------------------------------
-- The brand's new columns (WL-S1-01 to WL-S1-06)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$update public.organization_brands
       set brand_name = 'Aurora Residences', typography_preset = 'inter',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  'WL-S1-01: a plain brand name and a known typography preset are kept');

select throws_ok(
  $$update public.organization_brands set brand_name = '<b>Aurora</b>',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-01: a brand name that carries markup is refused by the table');

select throws_ok(
  $$update public.organization_brands set brand_name = 'A',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-01: nor one a single character long');

select throws_ok(
  $$update public.organization_brands set brand_name = E'Aurora\nResidences',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-01: nor one with a line break in it');

select throws_ok(
  $$update public.organization_brands set brand_name = repeat('x', 81),
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-01: nor one over eighty characters');

select throws_ok(
  $$update public.organization_brands set typography_preset = 'comic_sans',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-02: a typography preset outside the four bundled ones is refused');

select throws_ok(
  $$update public.organization_brands
       set typography_preset = 'https://fonts.example/evil.css',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-02: and a font address is not a preset, so no remote CSS can be stored');

select lives_ok(
  $$update public.organization_brands
       set email_sender_name = 'Aurora Front Desk',
           email_sender_address = 'desk@portal.example.com',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  'WL-S1-03: a plain sender name and one lower-case address are kept');

select throws_ok(
  $$update public.organization_brands
       set email_sender_name = E'Desk\r\nBcc: x@example.com',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-03: a sender name with CR and LF in it, which could add a mail header, is refused');

select throws_ok(
  $$update public.organization_brands
       set email_sender_address = 'Desk@Portal.Example.com',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-03: a sender address in capitals is refused, because it is stored lower-case');

select throws_ok(
  $$update public.organization_brands
       set email_sender_address = 'a@b@portal.example.com',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-03: a sender address with two at-signs is refused');

select throws_ok(
  $$update public.organization_brands
       set email_sender_address = 'desk@localhost',
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-03: a sender address with no dotted domain is refused');

select lives_ok(
  $$update public.organization_brands
       set terminology_json = '{"guest_label":{"en":"Resident","tr":"Öğrenci","ar":"مقيم"},"unit_label":{"en":"Room"}}'::jsonb,
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  'WL-S1-05: the four allowlisted labels, in three languages, are kept');

select throws_ok(
  $$update public.organization_brands
       set terminology_json = '{"price_label":{"en":"Fee"}}'::jsonb,
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-05: a label outside the allowlist is refused');

select throws_ok(
  $$update public.organization_brands
       set terminology_json = '{"guest_label":{"de":"Gast"}}'::jsonb,
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-05: a language outside Turkish, English and Arabic is refused');

select throws_ok(
  $$update public.organization_brands
       set terminology_json = '{"guest_label":{"en":"<script>x</script>"}}'::jsonb,
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-05: a label that carries markup is refused');

select throws_ok(
  $$update public.organization_brands
       set terminology_json = jsonb_build_object('guest_label', jsonb_build_object('en', repeat('x', 41))),
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-05: nor one over forty characters');

select throws_ok(
  $$update public.organization_brands
       set terminology_json = '[]'::jsonb,
           updated_by = 'e1000000-0000-4000-8000-000000000001'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '23514', null,
  'WL-S1-05: a terminology map that is not an object is refused');

select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select is(
  pg_temp.rows_changed($$update public.organization_brands set brand_name = 'Rewritten',
       updated_by = 'e1000000-0000-4000-8000-000000000003'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$),
  0,
  'WL-S1-04: a front desk member names themselves author and still writes no brand');

-- Another Organization's owner cannot reach A's brand to write or to read.
select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select is(
  pg_temp.rows_changed($$update public.organization_brands set brand_name = 'Hijacked',
       updated_by = 'e1000000-0000-4000-8000-000000000004'
     where organization_id = 'e2000000-0000-4000-8000-00000000000a'$$),
  0,
  'WL-S1-04: the owner of another Organization changes no part of this brand');

select is(
  (select count(*)::int from public.organization_brands
    where organization_id = 'e2000000-0000-4000-8000-00000000000a'),
  0,
  'WL-S1-04: nor reads it');

-- ---------------------------------------------------------------------------
-- A custom domain is proved, never claimed (WL-S1-07 to WL-S1-12)
-- ---------------------------------------------------------------------------

select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'portal.example.com',
            'e1000000-0000-4000-8000-000000000001')$$,
  'WL-S1-07: the owner claims a hostname');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'Portal.Example.com',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S1-07: a hostname in capitals is refused, so no row has an uppercase twin');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'localhost',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S1-07: a name with no dot is not a hostname');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', '192.168.0.10',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S1-07: nor is an IP address');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'portal.example.com:8443',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S1-07: nor is a name with a port');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'portal.example.com/path',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S1-07: nor is a name with a path');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'under_score.example.com',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S1-07: nor is a name with an underscore');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'portal.example.com',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23505', null,
  'WL-S1-07: the same Organization claims one name once');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, status, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'sneaky.example.com', 'verified',
            'e1000000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'WL-S1-08: a client cannot write a status, so it cannot write verified');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, verification_token, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'chosen.example.com', repeat('a', 32),
            'e1000000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'WL-S1-08: nor choose its own verification token');

select throws_ok(
  $$update public.brand_custom_domains set status = 'verified', verified_at = now()
     where hostname = 'portal.example.com'$$,
  '42501', null,
  'WL-S1-08: nor update a claim to verified');

select throws_ok(
  $$insert into public.brand_custom_domains
      (organization_id, property_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a',
            'e3000000-0000-4000-8000-0000000000b1', 'cross.example.com',
            'e1000000-0000-4000-8000-000000000001')$$,
  '23503', null,
  'WL-S1-07: a domain cannot be pinned to another Organization''s Property');

select lives_ok(
  $$insert into public.brand_custom_domains
      (organization_id, property_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a',
            'e3000000-0000-4000-8000-0000000000a1', 'a1.example.com',
            'e1000000-0000-4000-8000-000000000001')$$,
  'WL-S1-07: a domain may be pinned to one of the Organization''s own Properties');

select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'other.example.com',
            'e1000000-0000-4000-8000-000000000004')$$,
  '42501', null,
  'WL-S1-04: a claim names the acting user as its author');

select ok(
  (select verification_token ~ '^[0-9a-f]{32}$' and status = 'pending_dns' and verified_at is null
     from public.brand_custom_domains where hostname = 'portal.example.com'),
  'WL-S1-08: a claim is minted pending, with a 128-bit token the database chose');

reset role;
insert into wl_ids (name, id, token)
select hostname, id, verification_token from public.brand_custom_domains
 where organization_id::text like 'e2000000-%';
set local role ranza_app;

-- Who may claim and who may prove.
select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'desk.example.com',
            'e1000000-0000-4000-8000-000000000003')$$,
  '42501', null,
  'WL-S1-04: a front desk member claims no hostname');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'manager.example.com',
            'e1000000-0000-4000-8000-000000000002')$$,
  '42501', null,
  'WL-S1-04: nor does a manager, who holds configuration.manage but not branding.manage');

select app.set_request_context('e1000000-0000-4000-8000-000000000008');
select throws_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'scoped.example.com',
            'e1000000-0000-4000-8000-000000000008')$$,
  '42501', null,
  'WL-S1-04: nor an owner who reaches only one Property, because a domain is the whole Organization''s');

select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'portal.example.com')])$$,
  '42501', null,
  'WL-S1-08: that owner cannot prove a domain either, with the right token in hand');

select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'portal.example.com')])$$,
  '42501', null,
  'WL-S1-08: a front desk member cannot prove one');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'portal.example.com')])$$,
  '42501', null,
  'WL-S1-08: nor can a manager');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'portal.example.com')])$$,
  '42501', null,
  'WL-S1-04: nor the owner of another Organization, with the token in hand');

select is(
  (select count(*)::int from public.brand_custom_domains),
  0,
  'WL-S1-04: who reads no claim of this Organization''s');

select throws_ok(
  $$select * from app.disable_brand_domain((select id from wl_ids where name = 'portal.example.com'))$$,
  '42501', null,
  'WL-S1-09: nor disables one');

-- Proving it.
select app.set_request_context('e1000000-0000-4000-8000-000000000001');
select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=ffffffffffffffffffffffffffffffff'])$$,
  'RZW01', null,
  'WL-S1-08: a DNS record that does not carry the token proves nothing');

select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'), array[]::text[])$$,
  'RZW01', null,
  'WL-S1-08: nor does no record at all');

select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'), null)$$,
  'RZW01', null,
  'WL-S1-08: nor an absent answer');

select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['v=spf1 -all', 'ranza-verify=' || (select token from wl_ids where name = 'a1.example.com')])$$,
  'RZW01', null,
  'WL-S1-08: another claim''s token proves nothing for this one');

select is(
  (select status from public.brand_custom_domains where hostname = 'portal.example.com'),
  'pending_dns',
  'WL-S1-08: and the claim is still pending after each failure');

select is(
  (select count(*)::int from app.resolve_brand_by_host('portal.example.com')),
  0,
  'WL-S1-10: a pending hostname resolves to nothing');

select is(
  (select count(*)::int from app.resolve_brand_by_host('nobody.example.com')),
  0,
  'WL-S1-10: and so does one nobody claimed');

select lives_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['v=spf1 -all', 'ranza-verify=' || (select token from wl_ids where name = 'portal.example.com')])$$,
  'WL-S1-08: a record carrying the token, among others, verifies the claim');

select is(
  (select status from public.brand_custom_domains where hostname = 'portal.example.com'),
  'verified',
  'WL-S1-08: and the domain is verified');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'branding.domain_verified'
      and organization_id = 'e2000000-0000-4000-8000-00000000000a'
      and actor_id = 'e1000000-0000-4000-8000-000000000001'
      and subject_id = (select id from wl_ids where name = 'portal.example.com')
      and context ->> 'hostname' = 'portal.example.com'
      and not (context ? 'token')),
  1,
  'WL-S1-08: verifying records who did it and which hostname, and never the token');
set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000001');

-- Resolution: only what the page draws.
select is(
  (select brand_name from app.resolve_brand_by_host('portal.example.com')),
  'Aurora Residences',
  'WL-S1-10: a verified hostname resolves to its Organization''s brand name');

select is(
  (select primary_color || ' ' || typography_preset from app.resolve_brand_by_host('portal.example.com')),
  '#0f5132 inter',
  'WL-S1-10: its colour and typography');

select is(
  (select default_locale from app.resolve_brand_by_host('Portal.Example.com ')),
  'tr',
  'WL-S1-10: in any case, with stray spaces, and with the Organization''s default language');

select is(
  pg_get_function_result('app.resolve_brand_by_host(text)'::regprocedure),
  'TABLE(brand_name text, primary_color text, typography_preset text, terminology_json jsonb, logo_hash text, logo_content_type text, default_locale text)',
  'WL-S1-10: what a hostname returns names no Organization, no Property and no token');

-- Two Organizations, one name.
select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select lives_ok(
  $$insert into public.brand_custom_domains (organization_id, hostname, created_by)
    values ('e2000000-0000-4000-8000-00000000000b', 'portal.example.com',
            'e1000000-0000-4000-8000-000000000004')$$,
  'WL-S1-11: another Organization may hold a pending claim on a name that is already verified');

reset role;
insert into wl_ids (name, id, token)
select 'b:' || hostname, id, verification_token
  from public.brand_custom_domains
 where organization_id = 'e2000000-0000-4000-8000-00000000000b';
set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000004');

select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'b:portal.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'b:portal.example.com')])$$,
  '23505', null,
  'WL-S1-11: but cannot verify it, even with its own token: a hostname serves one Organization');

select is(
  (select brand_name from app.resolve_brand_by_host('portal.example.com')),
  'Aurora Residences',
  'WL-S1-11: and the name still resolves to the Organization that proved it first');

select is(
  (select status from public.brand_custom_domains where hostname = 'portal.example.com'),
  'pending_dns',
  'WL-S1-11: the second claim stays pending');

-- Per-Property pinned domain with an override.
select app.set_request_context('e1000000-0000-4000-8000-000000000001');
select lives_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'a1.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'a1.example.com')])$$,
  'WL-S1-12: a domain pinned to a Property is proved the same way');

select is(
  (select brand_name from app.resolve_brand_by_host('a1.example.com')),
  'Aurora Residences',
  'WL-S1-12: and shows the Organization''s brand while the Property has no override');

-- ---------------------------------------------------------------------------
-- Per-Property overrides (WL-S1-13 to WL-S1-16)
-- ---------------------------------------------------------------------------

select lives_ok(
  $$insert into public.property_brand_overrides
      (property_id, organization_id, brand_name, accent_color, updated_by)
    values ('e3000000-0000-4000-8000-0000000000a1',
            'e2000000-0000-4000-8000-00000000000a', 'Aurora Harbour', '#124e66',
            'e1000000-0000-4000-8000-000000000001')$$,
  'WL-S1-13: the owner gives a Property its own name and accent');

select throws_ok(
  $$update public.property_brand_overrides set accent_color = 'blue',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where property_id = 'e3000000-0000-4000-8000-0000000000a1'$$,
  '23514', null,
  'WL-S1-13: an accent that is not #rrggbb is refused by the table');

select throws_ok(
  $$update public.property_brand_overrides set typography_preset = 'wingdings',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
     where property_id = 'e3000000-0000-4000-8000-0000000000a1'$$,
  '23514', null,
  'WL-S1-13: nor a typography outside the presets');

select throws_ok(
  $$insert into public.property_brand_overrides
      (property_id, organization_id, brand_name, updated_by)
    values ('e3000000-0000-4000-8000-0000000000b1',
            'e2000000-0000-4000-8000-00000000000a', 'Not mine',
            'e1000000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'WL-S1-14: an override cannot name another Organization''s Property under this one');

select throws_ok(
  $$insert into public.property_brand_overrides
      (property_id, organization_id, brand_name, updated_by)
    values ('e3000000-0000-4000-8000-0000000000b1',
            'e2000000-0000-4000-8000-00000000000b', 'Not mine',
            'e1000000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'WL-S1-14: nor can this owner write one for another Organization''s Property');

select is(
  (select brand_name from app.resolve_brand_by_host('a1.example.com')),
  'Aurora Harbour',
  'WL-S1-12: a hostname pinned to a Property shows the Property''s own name over the Organization''s');

select is(
  (select primary_color || ' ' || typography_preset from app.resolve_brand_by_host('a1.example.com')),
  '#124e66 inter',
  'WL-S1-12: its own accent, and the Organization''s typography where the override sets none');

select is(
  (select brand_name from app.resolve_brand_by_host('portal.example.com')),
  'Aurora Residences',
  'WL-S1-12: while the Organization-wide hostname is untouched by it');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from public.property_brand_overrides),
  1,
  'WL-S1-15: a manager who is also staying at the Property reads its override as a Resident does');

select is(
  pg_temp.rows_changed($$update public.property_brand_overrides set brand_name = 'Manager Edit',
       updated_by = 'e1000000-0000-4000-8000-000000000002'
     where property_id = 'e3000000-0000-4000-8000-0000000000a1'$$),
  0,
  'WL-S1-15: but changes none, branding.manage being the writer''s and not the reader''s');

select throws_ok(
  $$insert into public.property_brand_overrides
      (property_id, organization_id, brand_name, updated_by)
    values ('e3000000-0000-4000-8000-0000000000a1',
            'e2000000-0000-4000-8000-00000000000a', 'Manager Insert',
            'e1000000-0000-4000-8000-000000000002')$$,
  '42501', null,
  'WL-S1-15: nor inserts one');

select app.set_request_context('e1000000-0000-4000-8000-000000000008');
select is(
  (select count(*)::int from public.property_brand_overrides),
  1,
  'WL-S1-16: an owner who reaches only that Property reads its override');

select lives_ok(
  $$update public.property_brand_overrides set brand_name = 'Aurora Harbour Hotel',
       updated_by = 'e1000000-0000-4000-8000-000000000008'
     where property_id = 'e3000000-0000-4000-8000-0000000000a1'$$,
  'WL-S1-16: and changes it, a Property override being the Property''s own reach');

select is(
  pg_temp.rows_changed($$insert into public.property_brand_overrides
      (property_id, organization_id, brand_name, updated_by)
    values ('e3000000-0000-4000-8000-0000000000a2',
            'e2000000-0000-4000-8000-00000000000a', 'Out of reach',
            'e1000000-0000-4000-8000-000000000008')$$),
  -1,
  'WL-S1-16: but writes none for a Property they do not reach');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.property_brand_overrides),
  0,
  'WL-S1-14: another Organization''s owner reads no override of this one''s');

select app.set_request_context('e1000000-0000-4000-8000-000000000005');
select is(
  (select brand_name from public.property_brand_overrides
    where property_id = 'e3000000-0000-4000-8000-0000000000a1'),
  'Aurora Harbour Hotel',
  'WL-S1-17: a Resident staying at the Property reads its override, through a policy of their own');

select is(
  (select count(*)::int from public.brand_custom_domains),
  0,
  'WL-S1-17: and reads no domain, nor a token');

select throws_ok(
  $$select email_sender_address from public.organization_brands$$,
  '42501', null,
  'WL-S1-06: a Resident, who shares the runtime role, is not granted the sender identity to select');

select is(
  (select count(*)::int from app.brand_email_sender_settings('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-06: nor can they ask for it through the Branding screen''s reader');

select is(
  (select count(verification_token)::int from public.brand_custom_domains),
  0,
  'WL-S1-17: and so reads no verification token');

-- ---------------------------------------------------------------------------
-- Disabling, re-proving, and the sender identity
-- ---------------------------------------------------------------------------

select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select is(
  (select sender_name from app.brand_email_sender_settings('e2000000-0000-4000-8000-00000000000a')),
  'Aurora Front Desk',
  'WL-S1-06: whoever manages the brand reads the sender identity through the one reader');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from app.brand_email_sender_settings('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-06: a manager, who does not manage the brand, reads none');

select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select is(
  (select sender_address from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  'desk@portal.example.com',
  'WL-S1-18: a sender address on a verified domain of the Organization is the one mail goes out from');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-18: another Organization''s owner is told nothing of it');

select app.set_request_context('e1000000-0000-4000-8000-000000000001');
update public.organization_brands
   set email_sender_address = 'desk@eportal.example.com',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
 where organization_id = 'e2000000-0000-4000-8000-00000000000a';
select is(
  (select count(*)::int from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-18: an address on a look-alike name (eportal.example.com) is not on a verified domain');

update public.organization_brands
   set email_sender_address = 'noreply@mail.portal.example.com',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
 where organization_id = 'e2000000-0000-4000-8000-00000000000a';
select is(
  (select sender_address from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  'noreply@mail.portal.example.com',
  'WL-S1-18: a subdomain of a verified domain is proved by it');

update public.organization_brands
   set email_sender_address = 'boss@gmail.com',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
 where organization_id = 'e2000000-0000-4000-8000-00000000000a';
select is(
  (select count(*)::int from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-18: an address on a domain the Organization has not proved is never used as From');

insert into public.brand_custom_domains (organization_id, hostname, created_by)
values ('e2000000-0000-4000-8000-00000000000a', 'pending.example.com',
        'e1000000-0000-4000-8000-000000000001');
update public.organization_brands
   set email_sender_address = 'desk@pending.example.com',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
 where organization_id = 'e2000000-0000-4000-8000-00000000000a';
select is(
  (select count(*)::int from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-18: an address on a domain that is claimed but not yet proved is never used as From');

update public.organization_brands
   set email_sender_address = 'desk@portal.example.com',
       updated_by = 'e1000000-0000-4000-8000-000000000001'
 where organization_id = 'e2000000-0000-4000-8000-00000000000a';

select lives_ok(
  $$select * from app.disable_brand_domain((select id from wl_ids where name = 'portal.example.com'))$$,
  'WL-S1-09: the owner disables a domain');

select is(
  (select count(*)::int from app.verified_email_sender('e2000000-0000-4000-8000-00000000000a')),
  0,
  'WL-S1-18: and the address on it is no longer used as From');

select is(
  (select count(*)::int from app.resolve_brand_by_host('portal.example.com')),
  0,
  'WL-S1-09: and it stops resolving');

select throws_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=00000000000000000000000000000000'])$$,
  'RZW01', null,
  'WL-S1-09: a disabled domain is switched back on by proving it again, not by a click');

select lives_ok(
  $$select * from app.verify_brand_domain(
      (select id from wl_ids where name = 'portal.example.com'),
      array['ranza-verify=' || (select token from wl_ids where name = 'portal.example.com')])$$,
  'WL-S1-09: with the token it verifies again');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'branding.domain_disabled'
      and subject_id = (select id from wl_ids where name = 'portal.example.com')),
  1,
  'WL-S1-09: disabling is recorded');
set local role ranza_app;

select throws_ok(
  $$delete from public.brand_custom_domains$$, '42501', null,
  'WL-S1-19: a domain is never deleted by the application role');

select throws_ok(
  $$delete from public.property_brand_overrides$$, '42501', null,
  'WL-S1-19: nor an override');

select ok(
  not has_function_privilege('ranza_worker', 'app.verify_brand_domain(uuid, text[])', 'execute')
  and not has_function_privilege('ranza_worker', 'app.disable_brand_domain(uuid)', 'execute')
  and has_function_privilege('ranza_worker', 'app.verified_email_sender(uuid)', 'execute'),
  'WL-S1-19: the worker may ask who mail goes out as, and neither verifies nor disables a domain');

-- ---------------------------------------------------------------------------
-- A default language (WL-S2-01, WL-S2-02)
-- ---------------------------------------------------------------------------

select is(
  (select default_locale from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000a', 'en', 'Guests are mostly English speakers')),
  'en',
  'WL-S2-01: the owner sets the Organization''s default language');

reset role;
select is(
  (select default_locale from public.organizations where id = 'e2000000-0000-4000-8000-00000000000a'),
  'en',
  'WL-S2-01: and it is what the Organization row now says');
select is(
  (select context ->> 'from' || '>' || (context ->> 'to') from audit.records
    where action = 'configuration.default_locale_changed'
      and organization_id = 'e2000000-0000-4000-8000-00000000000a'),
  'tr>en',
  'WL-S2-01: with what it was and what it became, who did it and why');
set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select is(
  (select changed from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000a', 'en', 'Same again')),
  false,
  'WL-S2-01: saying the same thing again changes nothing');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'configuration.default_locale_changed'
      and organization_id = 'e2000000-0000-4000-8000-00000000000a'),
  1,
  'WL-S2-01: and records nothing');
set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select throws_ok(
  $$select * from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000a', 'fr', 'French')$$,
  '22023', null,
  'WL-S2-02: a language outside Turkish, English and Arabic is refused');

select throws_ok(
  $$update public.organizations set default_locale = 'ar'
     where id = 'e2000000-0000-4000-8000-00000000000a'$$,
  '42501', null,
  'WL-S2-02: the column cannot be written without the command, which records it');

select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$select * from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000a', 'ar', 'Desk wants Arabic')$$,
  '42501', null,
  'WL-S2-02: a front desk member cannot set it');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000a', 'ar', 'Manager at one Property')$$,
  '42501', null,
  'WL-S2-02: nor a manager who reaches one Property, a language governing all of them');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select throws_ok(
  $$select * from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000a', 'ar', 'Another Organization')$$,
  '42501', null,
  'WL-S2-02: nor the owner of another Organization');

select app.set_request_context('e1000000-0000-4000-8000-000000000007');
select throws_ok(
  $$select * from app.set_organization_default_locale(
      'e2000000-0000-4000-8000-00000000000c', 'ar', 'Suspended')$$,
  '42501', null,
  'WL-S2-02: nor the owner of an Organization whose Subscription is suspended');

-- ---------------------------------------------------------------------------
-- Switching a capability at a Property (WL-S2-03, WL-S2-04)
-- ---------------------------------------------------------------------------

select app.set_request_context('e1000000-0000-4000-8000-000000000002');

select is(
  (select enabled from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'billing_folios', 'finance', true,
      'The front office starts billing')),
  true,
  'WL-S2-03: a manager switches on a capability of a module the Organization holds');

reset role;
select is(
  (select enabled from public.property_capabilities
    where property_id = 'e3000000-0000-4000-8000-0000000000a1' and capability_key = 'finance'),
  true,
  'WL-S2-03: and the Property''s capability row says so');
select is(
  (select context ->> 'moduleKey' || '/' || (context ->> 'capabilityKey') || ':' ||
          (context ->> 'from') || '>' || (context ->> 'to')
     from audit.records where action = 'configuration.capability_changed'
      and subject_id = 'e3000000-0000-4000-8000-0000000000a1'),
  'billing_folios/finance:false>true',
  'WL-S2-03: recorded with the module, the capability and both states');
set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000002');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'maintenance', 'maintenance', true,
      'Try maintenance')$$,
  'RZW03', null,
  'WL-S2-03: a module whose Entitlement was revoked cannot be switched on by the Organization');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'housekeeping', 'housekeeping', true,
      'Try housekeeping')$$,
  'RZW03', null,
  'WL-S2-03: nor one it never held');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'human_resources', 'staff_administration', true,
      'Try human resources')$$,
  'RZW03', null,
  'WL-S2-03: nor a capability that two modules share, under the module it did not buy');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'front_office', 'finance', true,
      'Pair a bought module with another module''s capability')$$,
  'RZW02', null,
  'WL-S2-03: an entitled module named beside the capability of one that is not is refused: the pair is the catalogue''s, not the caller''s');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'platform_core', 'maintenance', true,
      'Pair platform core with maintenance')$$,
  'RZW02', null,
  'WL-S2-03: the module every Subscription holds does not lend its entitlement to another''s capability');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'front_office', 'invented', true,
      'Invent a capability')$$,
  'RZW02', null,
  'WL-S2-03: a capability the catalogue does not hold is refused');

select is(
  (select count(*)::int from public.property_capabilities
    where property_id = 'e3000000-0000-4000-8000-0000000000a1'
      and capability_key in ('maintenance', 'housekeeping', 'invented')),
  0,
  'WL-S2-03: and none of the refused attempts left a capability behind');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'platform_core', 'configuration', false,
      'Switch configuration off')$$,
  'RZW04', null,
  'WL-S2-04: the capability that switches capabilities cannot be switched off from the Workspace');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'platform_core', 'today', false,
      'Switch today off')$$,
  'RZW04', null,
  'WL-S2-04: nor the first destination');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'billing_folios', 'finance', false, 'x')$$,
  '23514', null,
  'WL-S2-03: a change needs a reason the audit record accepts');

select is(
  (select enabled from public.property_capabilities
    where property_id = 'e3000000-0000-4000-8000-0000000000a1' and capability_key = 'finance'),
  true,
  'WL-S2-03: and a refused reason leaves the switch where it was');

select is(
  (select changed from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'billing_folios', 'finance', true,
      'Still on')),
  false,
  'WL-S2-03: switching on what is on changes nothing');

select is(
  (select enabled from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'billing_folios', 'finance', false,
      'The front office stops billing')),
  false,
  'WL-S2-03: and it switches off again');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a2', 'billing_folios', 'finance', true,
      'Manager of A One at A Two')$$,
  '42501', null,
  'WL-S2-04: a manager reaches the Property they are assigned to and no other');

select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'billing_folios', 'finance', true,
      'Desk switches billing')$$,
  '42501', null,
  'WL-S2-04: a front desk member switches nothing');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000a1', 'billing_folios', 'finance', true,
      'Another Organization')$$,
  '42501', null,
  'WL-S2-04: another Organization''s owner switches nothing here');

select app.set_request_context('e1000000-0000-4000-8000-000000000007');
select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000c1', 'platform_core', 'integrations', true,
      'Suspended')$$,
  '42501', null,
  'WL-S2-04: nor does the owner of a suspended Subscription');

select throws_ok(
  $$select * from app.set_property_capability_enabled(
      'e3000000-0000-4000-8000-0000000000ff', 'platform_core', 'integrations', true,
      'No such Property')$$,
  '42501', null,
  'WL-S2-04: a Property that does not exist is the same answer as one that is not yours');

select throws_ok(
  $$insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
    values ('e3000000-0000-4000-8000-0000000000c1', 'e2000000-0000-4000-8000-00000000000c', 'maintenance', true)$$,
  '42501', null,
  'WL-S2-04: nobody writes a capability row but through the command');

select ok(
  not exists (
    select 1
      from (select distinct m[1] as module_key, m[2] as capability_key
              from pg_proc p
              join pg_namespace n on n.oid = p.pronamespace
              cross join lateral regexp_matches(
                     regexp_replace(p.prosrc, '--[^\n]*', '', 'g'),
                     'can_use_capability[a-z_]*\(\s*[a-z_.]+\s*,\s*''([a-z_]+)''\s*,\s*''([a-z_.]+)''',
                     'g') as m
             where n.nspname = 'app') as gated
     where not exists (select 1 from public.capability_catalogue catalogue
                        where catalogue.module_key = gated.module_key
                          and catalogue.capability_key = gated.capability_key)),
  'WL-S2-05: every (module, capability) pair a database function gates on is in the catalogue');

select is(
  (select count(*)::int from public.capability_catalogue
    where capability_key = 'staff_administration'),
  2,
  'WL-S2-05: and the catalogue knows the capability two modules share under both');

-- ---------------------------------------------------------------------------
-- Settings at a scope (WL-S2-06 to WL-S2-12)
-- ---------------------------------------------------------------------------

select app.set_request_context('e1000000-0000-4000-8000-000000000001');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1', 'reservations.hold_hours'),
  '24'::jsonb,
  'WL-S2-06: a setting nobody has set is the system default');

select is(
  (select changed from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '48'::jsonb, 'Longer holds across the group')),
  true,
  'WL-S2-07: the owner sets a value for the whole Organization');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a2', 'reservations.hold_hours'),
  '48'::jsonb,
  'WL-S2-06: every Property of it reads that value');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select is(
  (select changed from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a1', null,
      'reservations.hold_hours', '12'::jsonb, 'A One holds for half a day')),
  true,
  'WL-S2-07: a manager sets a value for the Property they are assigned to');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1', 'reservations.hold_hours'),
  '12'::jsonb,
  'WL-S2-06: the Property''s value wins over the Organization''s');

select app.set_request_context('e1000000-0000-4000-8000-000000000001');
select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a2', 'reservations.hold_hours'),
  '48'::jsonb,
  'WL-S2-06: and only at that Property');

select lives_ok(
  $$select * from app.set_feature_configuration(
      'department', null, 'e3000000-0000-4000-8000-0000000000a1', 'housekeeping',
      'housekeeping.turnaround_minutes', '30'::jsonb, 'Housekeeping turns rooms faster')$$,
  'WL-S2-07: a value may be held by a department of a Property');

select lives_ok(
  $$select * from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a1', null,
      'housekeeping.turnaround_minutes', '60'::jsonb, 'The Property''s turnaround')$$,
  'WL-S2-07: beside the Property''s own');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1',
    'housekeeping.turnaround_minutes', 'housekeeping'),
  '30'::jsonb,
  'WL-S2-06: the department''s value wins over the Property''s');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1',
    'housekeeping.turnaround_minutes', 'laundry'),
  '60'::jsonb,
  'WL-S2-06: another department falls through to the Property''s');

select lives_ok(
  $$select * from app.set_feature_configuration(
      'outlet', null, 'e3000000-0000-4000-8000-0000000000a1', 'rooftop-bar',
      'receipts.footer_note', '"Thank you for dining with us"'::jsonb, 'The bar''s own footer')$$,
  'WL-S2-07: and by an outlet');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1',
    'receipts.footer_note', null, 'rooftop-bar'),
  '"Thank you for dining with us"'::jsonb,
  'WL-S2-06: the outlet''s value is the most specific');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1',
    'receipts.footer_note', null, 'lobby-shop'),
  '""'::jsonb,
  'WL-S2-06: another outlet ends in the system default');

select is(
  (select changed from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a1', null,
      'reservations.hold_hours', null, 'Back to the group''s hold')),
  true,
  'WL-S2-08: an empty value hands the setting back to the scope above');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1', 'reservations.hold_hours'),
  '48'::jsonb,
  'WL-S2-08: which is then the Organization''s');

select is(
  (select changed from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '48'::jsonb, 'Same again')),
  false,
  'WL-S2-08: setting what is already set changes nothing');

select is(
  (select changed from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a2', null,
      'portal.show_balance', null, 'Nothing to inherit')),
  false,
  'WL-S2-08: nor does resetting what was never set');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '500'::jsonb, 'Too long')$$,
  'RZW06', null,
  'WL-S2-09: an integer outside its registered range is refused');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '"twelve"'::jsonb, 'Words')$$,
  'RZW06', null,
  'WL-S2-09: nor a string where a number is registered');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '12.5'::jsonb, 'Fraction')$$,
  'RZW06', null,
  'WL-S2-09: nor a fraction where a whole number is');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'front_desk.default_arrival_time', '"25:00"'::jsonb, 'Late')$$,
  'RZW06', null,
  'WL-S2-09: a time that is not a time of day is refused');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'portal.show_balance', '"yes"'::jsonb, 'Yes')$$,
  'RZW06', null,
  'WL-S2-09: nor text where a switch is');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'receipts.footer_note', '"<script>alert(1)</script>"'::jsonb, 'Markup')$$,
  'RZW06', null,
  'WL-S2-09: nor text with markup in it');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'receipts.footer_note', to_jsonb(repeat('x', 201)), 'Long')$$,
  'RZW06', null,
  'WL-S2-09: nor text past its registered length');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'billing.invented_setting', 'true'::jsonb, 'Invented')$$,
  'RZW02', null,
  'WL-S2-10: a setting that is not registered cannot be stored');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'department', null, 'e3000000-0000-4000-8000-0000000000a1', 'housekeeping',
      'reservations.hold_hours', '10'::jsonb, 'Wrong scope')$$,
  'RZW05', null,
  'WL-S2-10: nor held at a scope its registration does not allow');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a',
      'e3000000-0000-4000-8000-0000000000a1', null,
      'reservations.hold_hours', '10'::jsonb, 'Shape')$$,
  '22023', null,
  'WL-S2-10: an Organization-wide value names no Property');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'department', null, 'e3000000-0000-4000-8000-0000000000a1', 'Housekeeping Dept',
      'housekeeping.turnaround_minutes', '30'::jsonb, 'Key shape')$$,
  '22023', null,
  'WL-S2-10: a department is named by a short lower-case key');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'galaxy', null, 'e3000000-0000-4000-8000-0000000000a1', null,
      'reservations.hold_hours', '10'::jsonb, 'Scope')$$,
  '22023', null,
  'WL-S2-10: and a scope is one of the four');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '30'::jsonb, 'Manager at one Property sets the group')$$,
  '42501', null,
  'WL-S2-11: a value for the whole Organization needs reach to the whole Organization');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a2', null,
      'reservations.hold_hours', '30'::jsonb, 'Manager at another Property')$$,
  '42501', null,
  'WL-S2-11: nor for a Property they do not reach');

select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select throws_ok(
  $$select * from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a1', null,
      'reservations.hold_hours', '30'::jsonb, 'Desk')$$,
  '42501', null,
  'WL-S2-11: a front desk member sets no value');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select throws_ok(
  $$select * from app.set_feature_configuration(
      'property', null, 'e3000000-0000-4000-8000-0000000000a1', null,
      'reservations.hold_hours', '30'::jsonb, 'Another Organization')$$,
  '42501', null,
  'WL-S2-11: nor does another Organization''s owner, whatever Property they name');

select throws_ok(
  $$select * from app.set_feature_configuration(
      'organization', 'e2000000-0000-4000-8000-00000000000a', null, null,
      'reservations.hold_hours', '30'::jsonb, 'Another Organization')$$,
  '42501', null,
  'WL-S2-11: nor the Organization');

select is(
  (select count(*)::int from public.feature_configurations),
  0,
  'WL-S2-12: and they read none of its values');

select is(
  app.resolve_feature_configuration('e3000000-0000-4000-8000-0000000000a1', 'reservations.hold_hours'),
  '24'::jsonb,
  'WL-S2-12: the resolver gives them the system default, and no hint of the real value');

select throws_ok(
  $$insert into public.feature_configurations
      (organization_id, scope_type, config_key, value_json, updated_by)
    values ('e2000000-0000-4000-8000-00000000000b', 'organization', 'reservations.hold_hours',
            '10'::jsonb, 'e1000000-0000-4000-8000-000000000004')$$,
  '42501', null,
  'WL-S2-12: a value is written only by the command, which validates it');

select app.set_request_context('e1000000-0000-4000-8000-000000000001');
select throws_ok(
  $$delete from public.feature_configurations$$, '42501', null,
  'WL-S2-12: and never deleted');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'configuration.setting_changed'
      and organization_id = 'e2000000-0000-4000-8000-00000000000a'),
  6,
  'WL-S2-13: every change of a setting was recorded once, and the unchanged ones were not');
select ok(
  not exists (select 1 from audit.records
               where action = 'configuration.setting_changed'
                 and (context ? 'reason' or reason is null)),
  'WL-S2-13: each with its reason, and none holding the reason in the payload');
set local role ranza_app;

select throws_ok(
  $$insert into public.feature_configurations
      (organization_id, scope_type, property_id, scope_key, config_key, value_json, updated_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'organization',
            'e3000000-0000-4000-8000-0000000000a1', null, 'portal.show_balance',
            'true'::jsonb, 'e1000000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'WL-S2-12: the table''s shape check is a second line, behind the missing grant');

reset role;
select throws_ok(
  $$insert into public.feature_configurations
      (organization_id, scope_type, property_id, scope_key, config_key, value_json, updated_by)
    values ('e2000000-0000-4000-8000-00000000000a', 'organization',
            'e3000000-0000-4000-8000-0000000000a1', null, 'portal.show_balance',
            'true'::jsonb, 'e1000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'WL-S2-10: an Organization-wide row cannot carry a Property, whoever writes it');
set local role ranza_app;

-- ---------------------------------------------------------------------------
-- Saved views (WL-S3-*)
-- ---------------------------------------------------------------------------

select app.set_request_context('e1000000-0000-4000-8000-000000000002');

select lives_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name, filters_json)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'reservations', 'Arrivals this week',
            '{"status":"confirmed","range":"week","unpaid":true,"adults":2}'::jsonb)$$,
  'WL-S3-01: a person saves a view of a list screen');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000003', 'reservations', 'In somebody else''s name')$$,
  '42501', null,
  'WL-S3-01: but not in somebody else''s name');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a2',
            'e1000000-0000-4000-8000-000000000002', 'reservations', 'A Property they do not reach')$$,
  '42501', null,
  'WL-S3-01: nor at a Property they do not reach');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'billing-secrets', 'No such screen')$$,
  '23514', null,
  'WL-S3-02: a screen that offers no views is refused');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name, filters_json)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'guests', 'Nested',
            '{"query":{"sql":"drop table guests"}}'::jsonb)$$,
  '23514', null,
  'WL-S3-02: a filter that is not a flat scalar is refused');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name, filters_json)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'guests', 'Too long',
            jsonb_build_object('note', repeat('x', 201)))$$,
  '23514', null,
  'WL-S3-02: nor a filter value past two hundred characters');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name, filters_json)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'guests', 'Too many',
            (select jsonb_object_agg('k' || n, n) from generate_series(1, 21) as n))$$,
  '23514', null,
  'WL-S3-02: nor more than twenty filters');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'guests', '<img src=x>')$$,
  '23514', null,
  'WL-S3-02: nor a name with markup');

select throws_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'reservations', 'Arrivals this week')$$,
  '23505', null,
  'WL-S3-03: a person''s two views of one screen at one Property are not called the same');

reset role;
insert into wl_ids (name, id)
select 'view:' || name, id from public.workspace_saved_views;
set local role ranza_app;
select app.set_request_context('e1000000-0000-4000-8000-000000000002');

select is(
  (select count(*)::int from public.workspace_saved_views),
  1,
  'WL-S3-04: the author reads their own view');

select app.set_request_context('e1000000-0000-4000-8000-000000000003');
select is(
  (select count(*)::int from public.workspace_saved_views),
  0,
  'WL-S3-04: a colleague does not read it while it is private');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select lives_ok(
  $$update public.workspace_saved_views set is_shared = true, updated_at = now()
     where name = 'Arrivals this week'$$,
  'WL-S3-05: the author shares it');

select app.set_request_context('e1000000-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.workspace_saved_views),
  1,
  'WL-S3-05: a colleague who reaches the Property reads it');

select is(
  pg_temp.rows_changed($$update public.workspace_saved_views set name = 'Hijacked'
     where name = 'Arrivals this week'$$),
  0,
  'WL-S3-05: but changes nothing about it');

select is(
  pg_temp.rows_changed($$update public.workspace_saved_views set archived_at = now()
     where name = 'Arrivals this week'$$),
  0,
  'WL-S3-05: nor archives it');

select app.set_request_context('e1000000-0000-4000-8000-000000000006');
select is(
  (select count(*)::int from public.workspace_saved_views),
  0,
  'WL-S3-06: a colleague who does not reach that Property does not read it');

select app.set_request_context('e1000000-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.workspace_saved_views),
  0,
  'WL-S3-06: nor does another Organization''s owner');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select throws_ok(
  $$update public.workspace_saved_views set user_id = 'e1000000-0000-4000-8000-000000000001'$$,
  '42501', null,
  'WL-S3-07: a view cannot be handed to somebody else');

select throws_ok(
  $$update public.workspace_saved_views set property_id = 'e3000000-0000-4000-8000-0000000000a2'$$,
  '42501', null,
  'WL-S3-07: nor moved to another Property');

select throws_ok(
  $$delete from public.workspace_saved_views$$, '42501', null,
  'WL-S3-08: a view is never deleted');

select lives_ok(
  $$update public.workspace_saved_views set archived_at = now(), updated_at = now()
     where name = 'Arrivals this week'$$,
  'WL-S3-08: the author archives it');

select is(
  (select count(*)::int from public.workspace_saved_views where is_shared and archived_at is not null),
  1,
  'WL-S3-08: and it is kept');

select app.set_request_context('e1000000-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.workspace_saved_views),
  0,
  'WL-S3-08: but the colleague no longer reads a shared view that was archived');

select app.set_request_context('e1000000-0000-4000-8000-000000000002');
select lives_ok(
  $$insert into public.workspace_saved_views
      (organization_id, property_id, user_id, screen_segment, name)
    values ('e2000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-0000000000a1',
            'e1000000-0000-4000-8000-000000000002', 'reservations', 'Arrivals this week')$$,
  'WL-S3-03: an archived view''s name is free again');

-- ---------------------------------------------------------------------------
-- What the application role holds on the new tables (WL-S1-19)
-- ---------------------------------------------------------------------------

reset role;
select is(
  (select count(*)::int
     from pg_class c cross join lateral aclexplode(c.relacl) a
    where c.relname in ('brand_custom_domains', 'property_brand_overrides',
                        'feature_configurations', 'feature_configuration_keys',
                        'capability_catalogue', 'workspace_saved_views')
      and c.relnamespace = 'public'::regnamespace
      and a.grantee in ('ranza_app'::regrole, 'ranza_worker'::regrole, 0)
      and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE')),
  0,
  'WL-S1-19: no table-level write grant on any of them, to the application role, the worker or PUBLIC');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'brand_custom_domains'
       and grantee = 'ranza_app' and privilege_type = 'INSERT'$$,
  array['organization_id', 'property_id', 'hostname', 'created_by'],
  'WL-S1-08: a claim is written with four columns, and never its status or token');

select is(
  (select count(*)::int from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'brand_custom_domains'
      and grantee = 'ranza_app' and privilege_type = 'UPDATE'),
  0,
  'WL-S1-08: and updated with none');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'workspace_saved_views'
       and grantee = 'ranza_app' and privilege_type = 'UPDATE'$$,
  array['name', 'filters_json', 'is_shared', 'archived_at', 'updated_at'],
  'WL-S3-07: a saved view''s owner, Property and screen are never updated');

select is(
  (select count(*)::int from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'feature_configurations'
      and grantee = 'ranza_app' and privilege_type in ('INSERT', 'UPDATE')),
  0,
  'WL-S2-12: a setting is given no write column at all');

select * from finish();
rollback;
