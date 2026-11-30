-- CRM: accounts, consent, segments, campaigns, interactions and feedback
-- (blueprint 5.12, ADR 0080).
--
-- Proves:
--   - the three CRM permissions belong to Owner and Manager and to nobody else
--     shipped (CR-S1-01)
--   - ranza_app reads the nine CRM tables and writes none; every command is a
--     definer with an empty search_path (CR-S1-02, CR-S1-03)
--   - every command refuses a caller of another Organization, a caller without
--     the permission, a caller without whole-Organization reach for an
--     Organization row, and a Property the caller does not reach (CR-S2-*)
--   - the consent log, the interactions, the feedback and the recipient ledger
--     are history for every role including the owner; the only rewrites are the
--     erased Guest's words and a feedback's one answer (CR-S3-*)
--   - HARD KVKK RULE: a campaign writes to a Guest only when the latest consent
--     row of that channel is a grant, the profile has not withdrawn, and the
--     Guest has not been erased; every other Guest is a ledger row that says
--     why and has no message (CR-S4-*)
--   - the segment evaluator, the preview, and erasure reaching CRM
--     (CR-S5-*, CR-S6-*)
--
-- Every date is relative to a Property's own today, never a fixed one.

begin;
select plan(139);

-- ---------------------------------------------------------------------------
-- Fixtures, written as the table owner
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('c9000001-0000-4000-8000-000000000001', 'crm-owner-a@example.test'),
  ('c9000001-0000-4000-8000-000000000002', 'crm-owner-b@example.test'),
  ('c9000001-0000-4000-8000-000000000003', 'crm-manager-a@example.test'),
  ('c9000001-0000-4000-8000-000000000004', 'crm-frontdesk-a@example.test'),
  ('c9000001-0000-4000-8000-000000000005', 'crm-viewer-a@example.test'),
  ('c9000001-0000-4000-8000-000000000006', 'crm-nosend-a@example.test'),
  ('c9000001-0000-4000-8000-000000000007', 'crm-manager-assigned-a@example.test');

insert into public.organizations (id, name, status, default_locale) values
  ('c9000002-0000-4000-8000-000000000001', 'CRM Org A', 'active', 'en'),
  ('c9000002-0000-4000-8000-000000000002', 'CRM Org B', 'active', 'tr');

insert into public.properties (id, organization_id, name, currency) values
  ('c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'CRM Property A1', 'TRY'),
  ('c9000004-0000-4000-8000-000000000002', 'c9000002-0000-4000-8000-000000000001', 'CRM Property A2', 'TRY'),
  ('c9000004-0000-4000-8000-000000000003', 'c9000002-0000-4000-8000-000000000002', 'CRM Property B1', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('c9000002-0000-4000-8000-000000000001', 'active'),
  ('c9000002-0000-4000-8000-000000000002', 'active');

insert into public.entitlements (organization_id, module_key) values
  ('c9000002-0000-4000-8000-000000000001', 'crm'),
  ('c9000002-0000-4000-8000-000000000001', 'front_office'),
  ('c9000002-0000-4000-8000-000000000002', 'crm');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'crm', true),
  ('c9000004-0000-4000-8000-000000000002', 'c9000002-0000-4000-8000-000000000001', 'crm', true),
  ('c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'front_desk', true),
  ('c9000004-0000-4000-8000-000000000003', 'c9000002-0000-4000-8000-000000000002', 'crm', true);

-- Roles an Organization wrote: one that reads CRM and writes nothing, one that
-- manages it but may not send.
insert into public.staff_roles
  (scope_id, key, organization_id, name, permissions) values
  ('c9000002-0000-4000-8000-000000000001', 'crm_viewer',
   'c9000002-0000-4000-8000-000000000001', 'CRM reader',
   array['crm.view']),
  ('c9000002-0000-4000-8000-000000000001', 'crm_no_send',
   'c9000002-0000-4000-8000-000000000001', 'CRM without sending',
   array['crm.view', 'crm.manage']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('c9000002-0000-4000-8000-000000000001', 'c9000001-0000-4000-8000-000000000001',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c9000002-0000-4000-8000-000000000002', 'c9000001-0000-4000-8000-000000000002',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000001-0000-4000-8000-000000000003',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000001-0000-4000-8000-000000000004',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000001-0000-4000-8000-000000000005',
   'crm_viewer', 'c9000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000001-0000-4000-8000-000000000006',
   'crm_no_send', 'c9000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000001-0000-4000-8000-000000000007',
   'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000001-0000-4000-8000-000000000007');

create temp table crm_day as
  select app.property_today('c9000004-0000-4000-8000-000000000001') as today;
grant select on crm_day to ranza_app;

create temp table crm_ids (name text primary key, id uuid);
grant select, insert on crm_ids to ranza_app;

-- Guests. The comment says what each one is for.
insert into public.guests
  (id, organization_id, full_name, email, phone, marketing_consent) values
  -- agreed to email, has an address
  ('c9000003-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'Alice Agreed',    'alice@example.test', null, true),
  -- the profile flag is set but the log holds no row: has not agreed
  ('c9000003-0000-4000-8000-000000000002', 'c9000002-0000-4000-8000-000000000001', 'Bob Flag Only',   'bob@example.test',   null, true),
  -- agreed, then withdrew
  ('c9000003-0000-4000-8000-000000000003', 'c9000002-0000-4000-8000-000000000001', 'Carol Withdrew',  'carol@example.test', null, true),
  -- agreed to text messages only
  ('c9000003-0000-4000-8000-000000000004', 'c9000002-0000-4000-8000-000000000001', 'Dan Text Only',   null, '+90 532 000 00 04', false),
  -- agreed to email and left no address
  ('c9000003-0000-4000-8000-000000000005', 'c9000002-0000-4000-8000-000000000001', 'Eve No Address',  null, null, true),
  -- agreed, then was erased
  ('c9000003-0000-4000-8000-000000000006', 'c9000002-0000-4000-8000-000000000001', 'Fay To Erase',    'fay@example.test',   null, true),
  -- the log says granted, the profile has since withdrawn
  ('c9000003-0000-4000-8000-000000000008', 'c9000002-0000-4000-8000-000000000001', 'Gus Profile Off', 'gus@example.test',   null, false),
  -- travels for an account, never agreed to anything
  ('c9000003-0000-4000-8000-000000000009', 'c9000002-0000-4000-8000-000000000001', 'Hank Traveller',  'hank@example.test',  null, false),
  -- another Organization's Guest
  ('c9000003-0000-4000-8000-0000000000b1', 'c9000002-0000-4000-8000-000000000002', 'Bea Other Org',   'bea@example.test',   null, true);

-- A duplicate that was merged into Alice: not a person any more.
insert into public.guests
  (id, organization_id, full_name, email, marketing_consent, merged_into_guest_id) values
  ('c9000003-0000-4000-8000-000000000007', 'c9000002-0000-4000-8000-000000000001',
   'Alice Duplicate', null, false, 'c9000003-0000-4000-8000-000000000001');

-- The consent log, written as the owner of the table.
insert into public.guest_marketing_consents
  (organization_id, guest_id, channel, granted, source, recorded_at) values
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000001', 'email', true,  'front_desk_form', now() - interval '30 days'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000003', 'email', true,  'front_desk_form', now() - interval '30 days'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000003', 'email', false, 'guest_request',   now() - interval '10 days'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000004', 'sms',   true,  'front_desk_form', now() - interval '30 days'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000005', 'email', true,  'front_desk_form', now() - interval '30 days'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000006', 'email', true,  'front_desk_form', now() - interval '30 days'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000008', 'email', true,  'front_desk_form', now() - interval '30 days'),
  ('c9000002-0000-4000-8000-000000000002', 'c9000003-0000-4000-8000-0000000000b1', 'email', true,  'front_desk_form', now() - interval '30 days');

-- Fay is erased as a row, with a granted consent row still in the log: the
-- recipient must be skipped as erased, not as unconsenting, so the test cannot
-- pass for the wrong reason. The database will not let an erased row keep a
-- flag or an address (guests_anonymized_hold_nothing), so the log row is the
-- one thing left that says yes.
update public.guests
   set anonymized_at = now(), email = null, phone = null, gender = null,
       marketing_consent = false, full_name = 'Anonymized Guest #c9000003'
 where id = 'c9000003-0000-4000-8000-000000000006';

-- Stays: Alice has two departed stays, Hank one, and a group booking carries a
-- third for somebody else.
insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('c9000005-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'CRM-101', 'room', 2),
  ('c9000005-0000-4000-8000-000000000002', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'CRM-102', 'room', 2),
  ('c9000005-0000-4000-8000-000000000003', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'CRM-103', 'room', 2);

insert into public.booking_groups (id, organization_id, property_id, group_name, created_by) values
  ('c900000a-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000004-0000-4000-8000-000000000001', 'CRM Conference Group', 'c9000001-0000-4000-8000-000000000001');

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, booking_group_id,
   stay_type, status, starts_on, ends_on) values
  ('c9000008-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000001', null, 'guest', 'checked_out',
   (select today from crm_day) - 40, (select today from crm_day) - 37),
  ('c9000008-0000-4000-8000-000000000002', 'c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000001', 'c9000003-0000-4000-8000-000000000001', null, 'guest', 'checked_out',
   (select today from crm_day) - 20, (select today from crm_day) - 18),
  ('c9000008-0000-4000-8000-000000000003', 'c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000002', 'c9000003-0000-4000-8000-000000000009', null, 'guest', 'checked_out',
   (select today from crm_day) - 12, (select today from crm_day) - 9),
  ('c9000008-0000-4000-8000-000000000004', 'c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000003', 'c9000003-0000-4000-8000-000000000002', 'c900000a-0000-4000-8000-000000000001', 'guest', 'checked_out',
   (select today from crm_day) - 8, (select today from crm_day) - 4);

insert into public.stays
  (id, property_id, organization_id, accommodation_unit_id, reservation_id, stay_type, status, starts_on, ends_on) values
  ('c9000006-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000001', 'c9000008-0000-4000-8000-000000000001', 'guest', 'departed',
   (select today from crm_day) - 40, (select today from crm_day) - 37),
  ('c9000006-0000-4000-8000-000000000002', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000001', 'c9000008-0000-4000-8000-000000000002', 'guest', 'departed',
   (select today from crm_day) - 20, (select today from crm_day) - 18),
  ('c9000006-0000-4000-8000-000000000003', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000002', 'c9000008-0000-4000-8000-000000000003', 'guest', 'departed',
   (select today from crm_day) - 12, (select today from crm_day) - 9),
  ('c9000006-0000-4000-8000-000000000004', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000005-0000-4000-8000-000000000003', 'c9000008-0000-4000-8000-000000000004', 'guest', 'departed',
   (select today from crm_day) - 8, (select today from crm_day) - 4);

insert into public.folios (id, property_id, organization_id, stay_id, currency) values
  ('c9000007-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000006-0000-4000-8000-000000000001', 'TRY'),
  ('c9000007-0000-4000-8000-000000000004', 'c9000004-0000-4000-8000-000000000001', 'c9000002-0000-4000-8000-000000000001',
   'c9000006-0000-4000-8000-000000000004', 'TRY');

-- 100000 charged, 10000 discounted, and a payment that is not revenue.
insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor, payment_method) values
  ('c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000007-0000-4000-8000-000000000001', 'charge',   'CRM room', 100000, null),
  ('c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000007-0000-4000-8000-000000000001', 'discount', 'CRM discount', -10000, null),
  ('c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000007-0000-4000-8000-000000000001', 'payment',  'CRM payment', -90000, 'cash'),
  ('c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001', 'c9000007-0000-4000-8000-000000000004', 'charge',   'CRM group room', 50000, null);

-- ---------------------------------------------------------------------------
-- 1. The permissions and who ships with them (CR-S1-01)
-- ---------------------------------------------------------------------------

select set_eq(
  $$select key from public.staff_permissions where module_key = 'crm'$$,
  array['crm.view', 'crm.manage', 'crm.send_campaigns'],
  'CR-S1-01: the CRM permissions are in the catalogue under crm');

select set_eq(
  $$select key from public.staff_roles
     where organization_id is null and array['crm.view', 'crm.manage', 'crm.send_campaigns'] <@ permissions$$,
  array['owner', 'manager'],
  'CR-S1-01: Owner and Manager hold all three and no other shipped role holds any');

select is_empty(
  $$select key from public.staff_roles
     where organization_id is null and permissions && array['crm.view', 'crm.manage', 'crm.send_campaigns']
       and key not in ('owner', 'manager')$$,
  'CR-S1-01: the front desk, housekeeping and finance hold none of them');

-- ---------------------------------------------------------------------------
-- 2. What the runtime role may do to the tables, and the shape of the commands
-- ---------------------------------------------------------------------------

select is_empty(
  $$select table_name || ' ' || privilege_type
      from information_schema.table_privileges
     where table_schema = 'public'
       and table_name in ('crm_accounts', 'crm_account_guests', 'crm_account_booking_groups',
                          'guest_marketing_consents', 'crm_segments', 'crm_campaigns',
                          'crm_campaign_recipients', 'crm_interactions', 'crm_feedback')
       and grantee in ('ranza_app', 'ranza_worker', 'ranza_auth', 'PUBLIC')
       and privilege_type <> 'SELECT'
    union all
    select table_name || '.' || column_name || ' ' || privilege_type
      from information_schema.column_privileges
     where table_schema = 'public'
       and table_name in ('crm_accounts', 'crm_account_guests', 'crm_account_booking_groups',
                          'guest_marketing_consents', 'crm_segments', 'crm_campaigns',
                          'crm_campaign_recipients', 'crm_interactions', 'crm_feedback')
       and grantee in ('ranza_app', 'ranza_worker', 'ranza_auth', 'PUBLIC')
       and privilege_type <> 'SELECT'$$,
  'CR-S1-02: ranza_app holds SELECT on the nine CRM tables and nothing that writes; nor do the worker, the credential role and PUBLIC');

select is_empty(
  $$select c.relname::text from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relname in ('crm_accounts', 'crm_account_guests', 'crm_account_booking_groups',
                         'guest_marketing_consents', 'crm_segments', 'crm_campaigns',
                         'crm_campaign_recipients', 'crm_interactions', 'crm_feedback')
       and not (c.relrowsecurity and c.relforcerowsecurity)$$,
  'CR-S1-02: every CRM table has row level security enabled and forced');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace = 'app'::regnamespace
       and p.proname in ('create_crm_account', 'update_crm_account', 'link_crm_account_guest',
                         'unlink_crm_account_guest', 'link_crm_account_booking_group',
                         'unlink_crm_account_booking_group', 'record_guest_marketing_consent',
                         'create_crm_segment', 'update_crm_segment', 'create_crm_campaign',
                         'update_crm_campaign', 'cancel_crm_campaign', 'send_crm_campaign',
                         'record_crm_interaction', 'record_crm_feedback', 'respond_to_crm_feedback',
                         'preview_crm_audience', 'crm_campaign_delivery', 'crm_account_production')
       and (not p.prosecdef or not (p.proconfig @> array['search_path=""'])
            or exists (select 1 from aclexplode(p.proacl) acl
                        where acl.privilege_type = 'EXECUTE'
                          and acl.grantee not in (p.proowner, 'ranza_app'::regrole)))$$,
  'CR-S1-03: the nineteen CRM commands and readers are definers with an empty search_path, executable by the owner and ranza_app alone');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace = 'app'::regnamespace
       and p.proname in ('crm_audience', 'crm_record')
       and exists (select 1 from aclexplode(p.proacl) acl
                    where acl.privilege_type = 'EXECUTE'
                      and acl.grantee <> p.proowner)$$,
  'CR-S1-03: the evaluator and the audit helper are executable by nobody but their owner');

-- ---------------------------------------------------------------------------
-- 3. Accounts (CR-S2-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

insert into crm_ids
select 'acme', app.create_crm_account(
  'c9000002-0000-4000-8000-000000000001', 'corporate', '  Acme Holding  ', '1234567890',
  'Pat Contact', 'Pat@Acme.Example', '+90 212 000 00 00', 'Levent, Istanbul',
  1500, 25000000, 'try', 'Net 30');

select is(
  (select name || '|' || contact_email || '|' || currency || '|' || negotiated_discount_bps::text
     from public.crm_accounts where id = (select id from crm_ids where name = 'acme')),
  'Acme Holding|pat@acme.example|TRY|1500',
  'CR-S2-01: an Owner opens an account; the name is trimmed, the email lower-cased, the currency upper-cased');

select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Acme Holding',
      null, null, null, null, null, 0, null, null, null)$$,
  'RZC03', NULL,
  'CR-S2-02: an account name is used once per Organization');

select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Too Generous',
      null, null, null, null, null, 10001, null, null, null)$$,
  'RZC01', NULL,
  'CR-S2-03: a discount above 100 percent is refused');

select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Limit No Currency',
      null, null, null, null, null, 0, 1000, null, null)$$,
  'RZC01', NULL,
  'CR-S2-03: a credit limit with no currency is not an amount');

select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'airline', 'Wrong Kind',
      null, null, null, null, null, 0, null, null, null)$$,
  'RZC01', NULL,
  'CR-S2-03: an account is one of the four kinds');

insert into crm_ids
select 'agency', app.create_crm_account(
  'c9000002-0000-4000-8000-000000000001', 'travel_agency', 'Sunny Tours', null,
  null, null, null, null, 1000, null, null, null);

select is(
  (select cardinality(app.update_crm_account(
     (select id from crm_ids where name = 'agency'), 'travel_agency', 'Sunny Tours', null,
     'Lee Booker', null, null, null, 1200, null, null, 'active', null))),
  2,
  'CR-S2-04: updating an account reports the fields that changed');

reset role;

select is(
  (select context -> 'changed' from audit.records
    where action = 'crm.account_updated' and subject_id = (select id from crm_ids where name = 'agency')),
  '["contact_name", "negotiated_discount_bps"]'::jsonb,
  'CR-S2-04: and the audit record names those fields');

select is(
  (select count(*)::int from audit.records
    where subject_type = 'crm_account'
      and (context::text ilike '%Acme%' or context::text ilike '%Pat%' or context::text ilike '%1234567890%'
           or context::text ilike '%Lee Booker%')),
  0,
  'CR-S2-04: no audit record of an account holds a name, an address or a tax number');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'crm.account_created'
      and payload ->> 'accountId' = (select id::text from crm_ids where name = 'acme')),
  1,
  'CR-S2-04: opening an account publishes an event of ids and facts');

-- Who may not.
set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000004');
select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Front Desk Co',
      null, null, null, null, null, 0, null, null, null)$$,
  '42501', NULL,
  'CR-S2-05: the front desk, which holds no CRM permission, cannot open an account');
select is((select count(*)::int from public.crm_accounts), 0,
  'CR-S2-05: nor read one');

select app.set_request_context('c9000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Cross Org Co',
      null, null, null, null, null, 0, null, null, null)$$,
  '42501', NULL,
  'CR-S2-06: an Owner of another Organization cannot open an account in this one');
select throws_ok(
  $$select app.update_crm_account((select id from crm_ids where name = 'acme'), 'corporate', 'Hijacked',
      null, null, null, null, null, 0, null, null, 'active', null)$$,
  '42501', NULL,
  'CR-S2-06: nor change one of its accounts');
select is((select count(*)::int from public.crm_accounts), 0,
  'CR-S2-06: nor read them');

select app.set_request_context('c9000001-0000-4000-8000-000000000007');
select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Assigned Co',
      null, null, null, null, null, 0, null, null, null)$$,
  '42501', NULL,
  'CR-S2-07: a Manager assigned to one Property cannot open an Organization-wide account');
select is((select count(*)::int from public.crm_accounts), 0,
  'CR-S2-07: and does not read the Organization''s accounts');

select app.set_request_context('c9000001-0000-4000-8000-000000000005');
select is((select count(*)::int from public.crm_accounts), 2,
  'CR-S2-08: a role that holds crm.view reads the accounts');
select throws_ok(
  $$select app.create_crm_account('c9000002-0000-4000-8000-000000000001', 'corporate', 'Viewer Co',
      null, null, null, null, null, 0, null, null, null)$$,
  '42501', NULL,
  'CR-S2-08: and cannot write one without crm.manage');

select throws_ok(
  $$insert into public.crm_accounts (organization_id, account_type, name, created_by)
    values ('c9000002-0000-4000-8000-000000000001', 'corporate', 'Direct', 'c9000001-0000-4000-8000-000000000005')$$,
  '42501', NULL,
  'CR-S2-09: no role writes the table directly');

reset role;

-- ---------------------------------------------------------------------------
-- 4. Links (CR-S2-10 .. CR-S2-14)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.link_crm_account_guest((select id from crm_ids where name = 'acme'),
      'c9000003-0000-4000-8000-000000000001', 'Travel manager')$$,
  'CR-S2-10: an Owner links a Guest to an account with the part they play');
select lives_ok(
  $$select app.link_crm_account_guest((select id from crm_ids where name = 'acme'),
      'c9000003-0000-4000-8000-000000000009', null)$$,
  'CR-S2-10: and another');
select lives_ok(
  $$select app.link_crm_account_guest((select id from crm_ids where name = 'acme'),
      'c9000003-0000-4000-8000-000000000001', 'Chief of travel')$$,
  'CR-S2-10: linking again is not an error and changes the label');
select is(
  (select role_label from public.crm_account_guests
    where guest_id = 'c9000003-0000-4000-8000-000000000001'),
  'Chief of travel',
  'CR-S2-10: the second link replaced the label and added no row');

select throws_ok(
  $$select app.link_crm_account_guest((select id from crm_ids where name = 'acme'),
      'c9000003-0000-4000-8000-0000000000b1', null)$$,
  '42501', NULL,
  'CR-S2-11: a Guest of another Organization cannot be linked');

select throws_ok(
  $$select app.link_crm_account_guest((select id from crm_ids where name = 'acme'),
      'c9000003-0000-4000-8000-000000000006', null)$$,
  'RZG02', NULL,
  'CR-S2-11: nor can a Guest who was erased');

select lives_ok(
  $$select app.link_crm_account_booking_group((select id from crm_ids where name = 'acme'),
      'c900000a-0000-4000-8000-000000000001')$$,
  'CR-S2-12: a group booking is linked to an account');

select lives_ok(
  $$select app.link_crm_account_booking_group((select id from crm_ids where name = 'agency'),
      'c900000a-0000-4000-8000-000000000001')$$,
  'CR-S2-12: the same group booking is linked a second time, to another account');

select is(
  (select array_agg(account_id::text) from public.crm_account_booking_groups),
  array[(select id::text from crm_ids where name = 'agency')],
  'CR-S2-12: linking a group again moves it to the new account and does not duplicate it');

select is(
  (select app.unlink_crm_account_booking_group('c900000a-0000-4000-8000-000000000001')),
  true,
  'CR-S2-12: a group booking is unlinked');
select throws_ok(
  $$select app.unlink_crm_account_booking_group('c900000a-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'CR-S2-12: and unlinking a group that is not linked has the one answer an unreachable one has');
select lives_ok(
  $$select app.link_crm_account_booking_group((select id from crm_ids where name = 'acme'),
      'c900000a-0000-4000-8000-000000000001')$$,
  'CR-S2-12: and the group is linked to the first account again for the rest of the suite');

select is(
  (select app.unlink_crm_account_guest((select id from crm_ids where name = 'acme'),
     'c9000003-0000-4000-8000-000000000009')),
  true,
  'CR-S2-13: a Guest is unlinked');
select is(
  (select app.unlink_crm_account_guest((select id from crm_ids where name = 'acme'),
     'c9000003-0000-4000-8000-000000000009')),
  false,
  'CR-S2-13: unlinking what is not linked says so and writes nothing');

select lives_ok(
  $$select app.link_crm_account_guest((select id from crm_ids where name = 'acme'),
      'c9000003-0000-4000-8000-000000000009', null)$$,
  'CR-S2-13: and the Guest is linked again for the rest of the suite');

select is(
  (select count(*)::int from audit.records
    where action in ('crm.account_guest_linked', 'crm.account_guest_unlinked')),
  5,
  'CR-S2-14: every link and unlink is in the audit log');

reset role;

-- ---------------------------------------------------------------------------
-- 5. Consent: a log, never a flag (CR-S3-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000009', 'email', true, 'portal_form')$$,
  'CR-S3-01: an Owner records that a Guest agreed to email');

select is(
  (select app.crm_latest_consent('c9000003-0000-4000-8000-000000000009', 'email')),
  true,
  'CR-S3-01: the latest row decides');

select is(
  (select marketing_consent from public.guests where id = 'c9000003-0000-4000-8000-000000000009'),
  true,
  'CR-S3-02: recording an email consent keeps the Guest profile''s flag in step');

select lives_ok(
  $$select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000009', 'email', false, 'guest_request')$$,
  'CR-S3-03: a withdrawal is another row, in the same transaction as the grant');

select is(
  (select app.crm_latest_consent('c9000003-0000-4000-8000-000000000009', 'email')),
  false,
  'CR-S3-03: and the latest row, not the later id, decides: the Guest has withdrawn');

select is(
  (select count(*)::int from public.guest_marketing_consents
    where guest_id = 'c9000003-0000-4000-8000-000000000009'),
  2,
  'CR-S3-03: both rows are still there');

select throws_ok(
  $$select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000009', 'post', true, 'x')$$,
  'RZC01', NULL,
  'CR-S3-04: a channel is email or sms');

select throws_ok(
  $$select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000006', 'email', true, 'x')$$,
  'RZG02', NULL,
  'CR-S3-05: an erased Guest takes no new consent row');

select throws_ok(
  $$select app.record_guest_marketing_consent('c9000003-0000-4000-8000-0000000000b1', 'email', true, 'x')$$,
  '42501', NULL,
  'CR-S3-06: nor does a Guest of another Organization');

select app.set_request_context('c9000001-0000-4000-8000-000000000005');
select throws_ok(
  $$select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000009', 'sms', true, 'x')$$,
  '42501', NULL,
  'CR-S3-06: nor can a role that may only read CRM write a consent');

reset role;

select throws_ok(
  $$update public.guest_marketing_consents set granted = true$$,
  'RZC08', NULL,
  'CR-S3-07: even the owner of the table cannot rewrite the consent log');
select throws_ok(
  $$delete from public.guest_marketing_consents$$,
  'RZC08', NULL,
  'CR-S3-07: nor remove a row of it');
select throws_ok(
  $$truncate public.guest_marketing_consents$$,
  'RZC08', NULL,
  'CR-S3-07: nor empty it');

-- ---------------------------------------------------------------------------
-- 6. Segments and the evaluator (CR-S5-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

insert into crm_ids
select 'everyone', app.create_crm_segment(
  'c9000002-0000-4000-8000-000000000001', null, 'Everyone', 'The whole Organization', '{}'::jsonb);

insert into crm_ids
select 'repeat', app.create_crm_segment(
  'c9000002-0000-4000-8000-000000000001', null, 'Repeat guests', null,
  '{"minStays": 2, "lastStayWithinDays": 90}'::jsonb);

insert into crm_ids
select 'property_two', app.create_crm_segment(
  'c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000002', 'Property two guests', null,
  '{}'::jsonb);

select lives_ok(
  $$select app.update_crm_segment((select id from crm_ids where name = 'repeat'), 'Repeat guests', 'Two stays or more',
      '{"minStays": 2, "lastStayWithinDays": 90}'::jsonb, false)$$,
  'CR-S5-01: a segment is edited');

select is(
  (select description from public.crm_segments where id = (select id from crm_ids where name = 'repeat')),
  'Two stays or more',
  'CR-S5-01: and the edit is what is stored');

select throws_ok(
  $$select app.update_crm_segment((select id from crm_ids where name = 'repeat'), 'Repeat guests', null,
      '{"favouriteColour": "green"}'::jsonb, false)$$,
  'RZC01', NULL,
  'CR-S5-01: an edit is held to the same criteria as a new segment');

select throws_ok(
  $$select app.create_crm_segment('c9000002-0000-4000-8000-000000000001', null, 'Odd', null,
      '{"favouriteColour": "green"}'::jsonb)$$,
  'RZC01', NULL,
  'CR-S5-01: a criterion the evaluator does not know makes the segment unwritable');

select throws_ok(
  $$select app.create_crm_segment('c9000002-0000-4000-8000-000000000001', null, 'Odd', null,
      '{"minStays": "many"}'::jsonb)$$,
  'RZC01', NULL,
  'CR-S5-01: and so does a value of the wrong shape');

select throws_ok(
  $$select app.create_crm_segment('c9000002-0000-4000-8000-000000000001', null, 'Everyone', null, '{}'::jsonb)$$,
  'RZC03', NULL,
  'CR-S5-01: a segment name is used once per Organization');

select is(
  (select array_agg(out_bucket || ':' || out_total order by out_bucket)
     from (select distinct out_bucket, out_total
             from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
                    '{}'::jsonb, 'email', 5)) as buckets),
  array['dispatched:1', 'failed:1', 'skipped_anonymized:1', 'skipped_no_consent:5'],
  'CR-S5-02: the preview of everyone, on email, is one Guest who may be written to, one with no address, one erased and five who did not agree; the merged duplicate is nobody');

select is(
  (select array_agg(out_full_name) from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{}'::jsonb, 'email', 5) where out_bucket = 'dispatched'),
  array['Alice Agreed'],
  'CR-S5-02: and the one is the Guest whose latest row is a grant and whose profile agrees');

select is(
  (select count(*)::int from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{}'::jsonb, 'email', 2) where out_bucket = 'skipped_no_consent'),
  2,
  'CR-S5-03: the sample is capped and the total is not');

select is(
  (select array_agg(out_bucket || ':' || out_total order by out_bucket)
     from (select distinct out_bucket, out_total
             from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
                    '{}'::jsonb, 'sms', 5)) as buckets),
  array['dispatched:1', 'skipped_anonymized:1', 'skipped_no_consent:6'],
  'CR-S5-04: on text messages the Guest who agreed to text is the one, and email consent counts for nothing');

select is(
  (select array_agg(out_full_name) from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{"minStays": 2}'::jsonb, 'email', 5)),
  array['Alice Agreed'],
  'CR-S5-05: minStays 2 matches the Guest with two departed stays and nobody else');

select is(
  (select count(*)::int from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{"lastStayWithinDays": 15}'::jsonb, 'email', 50)),
  2,
  'CR-S5-05: a stay within the last 15 days matches Hank and the Guest of the group booking');

select is(
  (select array_agg(out_full_name order by out_full_name) from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{"accountType": "corporate"}'::jsonb, 'email', 50)),
  array['Alice Agreed', 'Hank Traveller'],
  'CR-S5-05: a corporate account''s Guests are the ones linked to it');

select is(
  (select count(*)::int from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{"accountType": "travel_agency"}'::jsonb, 'email', 50)),
  0,
  'CR-S5-05: and an agency with no Guest linked matches nobody');

select is(
  (select count(*)::int from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null,
     '{"hasEmailConsent": true}'::jsonb, 'email', 50)),
  2,
  'CR-S5-05: hasEmailConsent is the rule a campaign obeys on consent, the log and the profile, and ignores whether there is an address: Alice and Eve');

select is(
  (select count(*)::int from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001',
     'c9000004-0000-4000-8000-000000000002', '{}'::jsonb, 'email', 50)),
  0,
  'CR-S5-06: a segment for a Property with no booking there matches nobody');

select throws_ok(
  $$select * from app.preview_crm_audience('c9000002-0000-4000-8000-000000000002', null, '{}'::jsonb, 'email', 5)$$,
  '42501', NULL,
  'CR-S5-07: another Organization''s audience cannot be previewed');

select app.set_request_context('c9000001-0000-4000-8000-000000000007');
select throws_ok(
  $$select * from app.preview_crm_audience('c9000002-0000-4000-8000-000000000001', null, '{}'::jsonb, 'email', 5)$$,
  '42501', NULL,
  'CR-S5-07: nor an Organization-wide audience by a Manager who reaches one Property');
select is(
  (select count(*)::int from public.crm_segments), 0,
  'CR-S5-08: and that Manager does not see the Organization-wide segments');

reset role;

-- ---------------------------------------------------------------------------
-- 7. Campaigns and the hard KVKK rule (CR-S4-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

insert into crm_ids
select 'welcome', app.create_crm_campaign(
  'c9000002-0000-4000-8000-000000000001', null, (select id from crm_ids where name = 'everyone'),
  'Winter offer', 'email', 'Kış fırsatı', 'Winter offer', 'عرض الشتاء',
  'Kış için özel fiyat', 'A special price for winter', 'سعر خاص للشتاء');

insert into crm_ids
select 'text', app.create_crm_campaign(
  'c9000002-0000-4000-8000-000000000001', null, (select id from crm_ids where name = 'everyone'),
  'Winter text', 'sms', null, null, null, null, 'Winter price, ask at the desk', null);

insert into crm_ids
select 'no_words', app.create_crm_campaign(
  'c9000002-0000-4000-8000-000000000001', null, null,
  'Empty English', 'email', 'Sadece Türkçe', null, null, 'Sadece Türkçe', null, null);

select throws_ok(
  $$select app.create_crm_campaign('c9000002-0000-4000-8000-000000000001', null, null, 'Sms with subject', 'sms',
      'No subject on sms', null, null, 'Body', null, null)$$,
  'RZC01', NULL,
  'CR-S4-01: a text message has no subject');

select throws_ok(
  $$select app.create_crm_campaign('c9000002-0000-4000-8000-000000000001', 'c9000004-0000-4000-8000-000000000001',
      (select id from crm_ids where name = 'property_two'), 'Borrowed', 'email', 'S', 'S', 'S', 'B', 'B', 'B')$$,
  'RZC01', NULL,
  'CR-S4-01: a campaign for one Property cannot borrow another Property''s segment');

select lives_ok(
  $$select app.update_crm_campaign((select id from crm_ids where name = 'welcome'),
      (select id from crm_ids where name = 'everyone'), 'Winter offer', 'email',
      'Kış fırsatı', 'Winter offer', 'عرض الشتاء', 'Kış için özel fiyat', 'A special price for winter', 'سعر خاص للشتاء')$$,
  'CR-S4-02: a draft is edited');

select throws_ok(
  $$select app.send_crm_campaign((select id from crm_ids where name = 'no_words'))$$,
  'RZC05', NULL,
  'CR-S4-03: a campaign with no words in the Organization''s language is not sent');

select app.set_request_context('c9000001-0000-4000-8000-000000000006');
select throws_ok(
  $$select app.send_crm_campaign((select id from crm_ids where name = 'welcome'))$$,
  '42501', NULL,
  'CR-S4-04: a role that manages CRM but holds no crm.send_campaigns cannot send');

select app.set_request_context('c9000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.send_crm_campaign((select id from crm_ids where name = 'welcome'))$$,
  '42501', NULL,
  'CR-S4-04: nor can an Owner of another Organization');

select app.set_request_context('c9000001-0000-4000-8000-000000000001');

select is(
  (select array[out_dispatched, out_skipped_no_consent, out_skipped_anonymized, out_failed]
     from app.send_crm_campaign((select id from crm_ids where name = 'welcome'))),
  array[1, 5, 1, 1],
  'CR-S4-05: sending writes to the one Guest who agreed, skips five who did not and one who was erased, and fails one with no address');

reset role;

select is(
  (select status from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')
      and guest_id = 'c9000003-0000-4000-8000-000000000006'),
  'skipped_anonymized',
  'CR-S4-06: the erased Guest, who still has a granted row in the log, is skipped as erased and not as unconsenting');

select is(
  (select status from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')
      and guest_id = 'c9000003-0000-4000-8000-000000000002'),
  'skipped_no_consent',
  'CR-S4-07: a Guest with the profile flag set and no row in the log has not agreed');

select is(
  (select status from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')
      and guest_id = 'c9000003-0000-4000-8000-000000000003'),
  'skipped_no_consent',
  'CR-S4-07: a Guest who agreed and then withdrew has not agreed');

select is(
  (select status from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')
      and guest_id = 'c9000003-0000-4000-8000-000000000008'),
  'skipped_no_consent',
  'CR-S4-07: a Guest the log grants and the profile has withdrawn has not agreed');

select is(
  (select status || ':' || reason from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')
      and guest_id = 'c9000003-0000-4000-8000-000000000005'),
  'failed:no_address',
  'CR-S4-08: a Guest who agreed and left no address is a failure with its reason, not a skip');

select is(
  (select count(*)::int from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')),
  8,
  'CR-S4-09: every Guest the segment reached is a ledger row; the merged duplicate is not one');

select is(
  (select count(*)::int from notifications.messages
    where idempotency_key like 'crm_campaign:' || (select id::text from crm_ids where name = 'welcome') || ':%'),
  1,
  'CR-S4-10: exactly one message was queued, for exactly the one dispatched Guest');

select is(
  (select array_agg(recipient) from notifications.messages
    where idempotency_key = 'crm_campaign:' || (select id::text from crm_ids where name = 'welcome')
                            || ':c9000003-0000-4000-8000-000000000001'),
  array['alice@example.test'],
  'CR-S4-10: and it is addressed to the address that Guest gave');

select is(
  (select array_agg(subject || '|' || locale || '|' || template_key) from notifications.messages
    where idempotency_key like 'crm_campaign:' || (select id::text from crm_ids where name = 'welcome') || ':%'),
  array['Winter offer|en|crm_campaign'],
  'CR-S4-11: it is in the Organization''s language');

select is(
  (select count(*)::int from notifications.messages as message
    join public.crm_campaign_recipients as recipient
      on recipient.idempotency_key = message.idempotency_key
   where recipient.campaign_id = (select id from crm_ids where name = 'welcome')
     and recipient.status <> 'dispatched'),
  0,
  'CR-S4-12: no message exists for any ledger row that is not dispatched');

select is(
  (select count(*)::int from public.crm_campaign_recipients
    where campaign_id = (select id from crm_ids where name = 'welcome')
      and (idempotency_key like '%@%' or idempotency_key like '%example.test%')),
  0,
  'CR-S4-13: the ledger holds no address');

select is(
  (select status from public.crm_campaigns where id = (select id from crm_ids where name = 'welcome')),
  'sent',
  'CR-S4-14: the campaign is sent');

select is(
  (select context from audit.records
    where action = 'crm.campaign_sent' and subject_id = (select id from crm_ids where name = 'welcome')),
  '{"failed": 1, "channel": "email", "dispatched": 1, "skippedNoConsent": 5, "skippedAnonymized": 1}'::jsonb,
  'CR-S4-14: and the audit record holds counts and no address or word');

select is(
  (select payload from outbox.events
    where event_type = 'crm.campaign_dispatched'
      and payload ->> 'campaignId' = (select id::text from crm_ids where name = 'welcome')),
  (select context || jsonb_build_object('campaignId', (select id from crm_ids where name = 'welcome'))
     from audit.records
    where action = 'crm.campaign_sent' and subject_id = (select id from crm_ids where name = 'welcome')),
  'CR-S4-14: the event says the same, in ids and counts');

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.send_crm_campaign((select id from crm_ids where name = 'welcome'))$$,
  'RZC04', NULL,
  'CR-S4-15: a campaign is sent once');

select throws_ok(
  $$select app.update_crm_campaign((select id from crm_ids where name = 'welcome'), null, 'Changed', 'email',
      'S', 'S', 'S', 'B', 'B', 'B')$$,
  'RZC04', NULL,
  'CR-S4-15: and is not edited afterwards');

select throws_ok(
  $$select app.cancel_crm_campaign((select id from crm_ids where name = 'welcome'))$$,
  'RZC04', NULL,
  'CR-S4-15: nor cancelled');

select lives_ok(
  $$select app.cancel_crm_campaign((select id from crm_ids where name = 'no_words')) $$,
  'CR-S4-16: a draft is cancelled');

select is(
  (select array[out_dispatched, out_skipped_no_consent, out_skipped_anonymized, out_failed]
     from app.send_crm_campaign((select id from crm_ids where name = 'text'))),
  array[1, 6, 1, 0],
  'CR-S4-17: a text campaign writes to the one Guest who agreed to text');

select is(
  (select count(*)::int from app.crm_campaign_delivery((select id from crm_ids where name = 'welcome'))
    where out_source = 'ledger'),
  4,
  'CR-S4-18: the delivery read gives the ledger by outcome');

select is(
  (select out_count from app.crm_campaign_delivery((select id from crm_ids where name = 'welcome'))
    where out_source = 'delivery' and out_status = 'queued'),
  1,
  'CR-S4-18: and what became of the queued messages, without integrations.view');

reset role;

select is(
  (select recipient || '|' || coalesce(subject, '') from notifications.messages
    where idempotency_key = 'crm_campaign:' || (select id::text from crm_ids where name = 'text')
                            || ':c9000003-0000-4000-8000-000000000004'),
  '+90 532 000 00 04|',
  'CR-S4-17: to the number that Guest gave, with no subject');

select throws_ok(
  $$update public.crm_campaign_recipients set status = 'dispatched'$$,
  'RZC08', NULL,
  'CR-S4-19: the send ledger is history for every role');
select throws_ok(
  $$delete from public.crm_campaign_recipients$$,
  'RZC08', NULL,
  'CR-S4-19: and nobody removes a row of it');
select throws_ok(
  $$insert into public.crm_campaign_recipients (organization_id, campaign_id, guest_id, status, idempotency_key)
    values ('c9000002-0000-4000-8000-000000000001', (select id from crm_ids where name = 'welcome'),
            'c9000003-0000-4000-8000-000000000001', 'dispatched',
            'crm_campaign:' || (select id::text from crm_ids where name = 'welcome') || ':c9000003-0000-4000-8000-000000000001')$$,
  '23505', NULL,
  'CR-S4-20: a Guest is a recipient of a campaign once, however it is asked');
select throws_ok(
  $$delete from public.crm_campaigns$$,
  'RZC08', NULL,
  'CR-S4-21: a campaign is never removed');

-- ---------------------------------------------------------------------------
-- 8. Interactions (CR-S3-10 ..)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

insert into crm_ids
select 'call', app.record_crm_interaction(
  (select id from crm_ids where name = 'acme'), null, 'call', 'Agreed a 15 percent corporate rate', null);

insert into crm_ids
select 'guest_note', app.record_crm_interaction(
  null, 'c9000003-0000-4000-8000-000000000001', 'email', 'Asked about late checkout', now() - interval '2 days');

select throws_ok(
  $$select app.record_crm_interaction(null, null, 'call', 'About nobody', null)$$,
  '42501', NULL,
  'CR-S3-10: an interaction is about an account or a Guest');

select throws_ok(
  $$select app.record_crm_interaction((select id from crm_ids where name = 'acme'), null, 'telegram', 'x', null)$$,
  'RZC01', NULL,
  'CR-S3-10: a kind is one of five');

select is(
  (select count(*)::int from audit.records where action = 'crm.interaction_recorded' and context::text ilike '%corporate rate%'),
  0,
  'CR-S3-11: the audit record of an interaction names its kind and never its words');

reset role;

select throws_ok(
  $$update public.crm_interactions set summary = 'Rewritten' where id = (select id from crm_ids where name = 'call')$$,
  'RZC08', NULL,
  'CR-S3-12: an interaction is history for every role including the owner');
select throws_ok(
  $$update public.crm_interactions set summary = '[removed under KVKK]' where id = (select id from crm_ids where name = 'guest_note')$$,
  'RZC08', NULL,
  'CR-S3-12: and the erasure wording cannot be written about a Guest who has not been erased');
select throws_ok(
  $$delete from public.crm_interactions$$,
  'RZC08', NULL,
  'CR-S3-12: nor removed');

-- ---------------------------------------------------------------------------
-- 9. Feedback (CR-S7-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

insert into crm_ids
select 'feedback', app.record_crm_feedback(
  'c9000004-0000-4000-8000-000000000001', 'c9000006-0000-4000-8000-000000000001', null,
  4, 'service', 'Friendly desk, slow lift');

select is(
  (select guest_id::text from public.crm_feedback where id = (select id from crm_ids where name = 'feedback')),
  'c9000003-0000-4000-8000-000000000001',
  'CR-S7-01: feedback about a stay is about the stay''s Guest when none is named');

select throws_ok(
  $$select app.record_crm_feedback('c9000004-0000-4000-8000-000000000001', 'c9000006-0000-4000-8000-000000000001',
      'c9000003-0000-4000-8000-000000000009', 3, 'overall', null)$$,
  'RZC01', NULL,
  'CR-S7-02: a stay that is not the Guest''s is refused');

select throws_ok(
  $$select app.record_crm_feedback('c9000004-0000-4000-8000-000000000001', null, null, 6, 'overall', null)$$,
  'RZC01', NULL,
  'CR-S7-03: a rating is one to five');

select throws_ok(
  $$select app.record_crm_feedback('c9000004-0000-4000-8000-000000000001', null, null, 3, 'parking', null)$$,
  'RZC01', NULL,
  'CR-S7-03: and a category is one of five');

select throws_ok(
  $$select app.record_crm_feedback('c9000004-0000-4000-8000-000000000003', null, null, 3, 'overall', null)$$,
  '42501', NULL,
  'CR-S7-04: feedback is recorded at a Property the caller reaches and in their own Organization');

select lives_ok(
  $$select app.respond_to_crm_feedback((select id from crm_ids where name = 'feedback'), 'Thank you, the lift is fixed')$$,
  'CR-S7-05: staff answer once');

select throws_ok(
  $$select app.respond_to_crm_feedback((select id from crm_ids where name = 'feedback'), 'A second answer')$$,
  'RZC07', NULL,
  'CR-S7-05: and not twice');

select app.set_request_context('c9000001-0000-4000-8000-000000000007');
select is(
  (select count(*)::int from public.crm_feedback), 1,
  'CR-S7-06: a Manager assigned to the Property reads its feedback');
select throws_ok(
  $$select app.record_crm_feedback('c9000004-0000-4000-8000-000000000002', null, null, 5, 'overall', 'Fine')$$,
  '42501', NULL,
  'CR-S7-06: but cannot record at a Property they are not assigned to');

reset role;

select throws_ok(
  $$update public.crm_feedback set rating = 5$$,
  'RZC08', NULL,
  'CR-S7-07: a rating is history for every role including the owner');
select throws_ok(
  $$update public.crm_feedback set response = 'Edited' where response is not null$$,
  'RZC08', NULL,
  'CR-S7-07: and the answer, once written, is not edited');
select throws_ok(
  $$delete from public.crm_feedback$$,
  'RZC08', NULL,
  'CR-S7-07: nor is feedback removed');

-- ---------------------------------------------------------------------------
-- 10. Isolation between Organizations on every table (CR-S2-20)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000002');

select is(
  (select (select count(*) from public.crm_accounts)
        + (select count(*) from public.crm_account_guests)
        + (select count(*) from public.crm_account_booking_groups)
        + (select count(*) from public.guest_marketing_consents where organization_id = 'c9000002-0000-4000-8000-000000000001')
        + (select count(*) from public.crm_segments)
        + (select count(*) from public.crm_campaigns)
        + (select count(*) from public.crm_campaign_recipients)
        + (select count(*) from public.crm_interactions)
        + (select count(*) from public.crm_feedback)),
  0::bigint,
  'CR-S2-20: an Owner of another Organization reads nothing of this one in any of the nine tables');

select app.set_request_context('c9000001-0000-4000-8000-000000000001');
select is(
  (select (select count(*) from public.guest_marketing_consents where organization_id = 'c9000002-0000-4000-8000-000000000002')
        + (select count(*) from public.crm_accounts where organization_id = 'c9000002-0000-4000-8000-000000000002')),
  0::bigint,
  'CR-S2-20: and the reverse');

select app.set_request_context('c9000001-0000-4000-8000-000000000004');
select is(
  (select (select count(*) from public.crm_accounts)
        + (select count(*) from public.guest_marketing_consents)
        + (select count(*) from public.crm_segments)
        + (select count(*) from public.crm_campaigns)
        + (select count(*) from public.crm_feedback)),
  0::bigint,
  'CR-S2-20: the front desk, with no CRM permission, reads nothing');

reset role;

-- ---------------------------------------------------------------------------
-- 11. What an account is worth (CR-S8-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

select is(
  (select array[out_stays::bigint, out_room_nights::bigint, out_billed_minor]
     from app.crm_account_production((select id from crm_ids where name = 'acme'))),
  array[4, 12, 140000]::bigint[],
  'CR-S8-01: an account''s production is the stays of its Guests and of its group booking, each once, with what was billed net of discounts and not payments');

select app.set_request_context('c9000001-0000-4000-8000-000000000005');
select is(
  (select out_billed_minor from app.crm_account_production((select id from crm_ids where name = 'acme'))),
  null::bigint,
  'CR-S8-02: a role that may read CRM and not Folios is given no amount at all');
select is(
  (select out_stays from app.crm_account_production((select id from crm_ids where name = 'acme'))),
  4,
  'CR-S8-02: and still the stays');

select app.set_request_context('c9000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.crm_account_production((select id from crm_ids where name = 'acme'))$$,
  '42501', NULL,
  'CR-S8-03: another Organization''s Owner cannot read an account''s production');

reset role;

-- ---------------------------------------------------------------------------
-- 12. Erasure reaches CRM (CR-S6-*)
-- ---------------------------------------------------------------------------

-- Hank is erased: he has an interaction, feedback with words, and an email
-- consent that is currently withdrawn. Alice would be refused (a booking)
-- only if she had one to come; Hank is the one with nothing outstanding.
set local role ranza_app;
select app.set_request_context('c9000001-0000-4000-8000-000000000001');

select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000009', 'email', true, 'portal_form');
select app.record_guest_marketing_consent('c9000003-0000-4000-8000-000000000009', 'sms', true, 'portal_form');
select app.record_crm_interaction(null, 'c9000003-0000-4000-8000-000000000009', 'call', 'Asked for a quiet room', null);
select app.record_crm_feedback('c9000004-0000-4000-8000-000000000001', 'c9000006-0000-4000-8000-000000000003',
  null, 2, 'cleanliness', 'The towels were not clean');

select lives_ok(
  $$select * from app.anonymize_guest('c9000003-0000-4000-8000-000000000009', 'KVKK request from the Guest')$$,
  'CR-S6-01: a Guest is erased');

reset role;

select is(
  (select array_agg(channel || ':' || granted::text order by channel)
     from (select distinct on (channel) channel, granted
             from public.guest_marketing_consents
            where guest_id = 'c9000003-0000-4000-8000-000000000009'
            order by channel, recorded_at desc, id desc) as latest),
  array['email:false', 'sms:false'],
  'CR-S6-02: erasure appended a withdrawal for every channel that was granted');

select is(
  (select source from public.guest_marketing_consents
    where guest_id = 'c9000003-0000-4000-8000-000000000009'
    order by recorded_at desc, id desc limit 1),
  'erased_under_kvkk',
  'CR-S6-02: and says why');

select is(
  (select summary from public.crm_interactions where guest_id = 'c9000003-0000-4000-8000-000000000009'),
  '[removed under KVKK]',
  'CR-S6-03: the words of an interaction about the erased Guest are replaced');

select is(
  (select comment || '|' || rating::text from public.crm_feedback
    where guest_id = 'c9000003-0000-4000-8000-000000000009'),
  '[removed under KVKK]|2',
  'CR-S6-04: the comment of their feedback is replaced and its rating kept, so no average moves');

select is(
  (select count(*)::int from public.crm_interactions
    where id = (select id from crm_ids where name = 'guest_note') and summary = 'Asked about late checkout'),
  1,
  'CR-S6-05: another Guest''s words are not touched');

select is(
  (select count(*)::int from audit.records
    where action = 'guest.anonymized' and subject_id = 'c9000003-0000-4000-8000-000000000009'
      and context ->> 'interactionsErased' = '1'),
  1,
  'CR-S6-06: the audit record of the erasure says how many interactions were replaced and holds none of their words');

select * from finish();
rollback;
