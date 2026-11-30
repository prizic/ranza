-- The Portal's self-service, and what Maintenance grew beside it (RANZ-97,
-- RANZ-112, PS-S1-*, PS-S2-*, PS-S3-*, ADR 0073 Proposed).
--
-- One claim runs through the first half, ADR 0009's: a Resident reaches what is
-- theirs through their own path, one function per thing they may do, and never
-- through a widening of a Staff policy. So every assertion about a Resident has
-- a twin about another Resident, another Organization, a Property without the
-- capability, and a Stay that is not current:
--
--   the path        each function proves the Stay is the caller's inside its
--                   own body, and only the runtime role may call it
--   the writes      a request, a fault, an acknowledgment and a leave request
--                   are written once, bounded, and only for the caller's Stay
--   the history     an acknowledgment, a leave request and an announcement are
--                   never rewritten or deleted
--   the staff side  publishing, configuring and deciding ask the five gates
--
-- Rows in docs/features/portal-self-service/edge-cases.csv are named beside the
-- assertion that proves them. Each break was applied inside a rolled-back
-- transaction, the altered object printed first, and the named assertions seen
-- red; see the commit message of the slice for the output.
begin;
select plan(200);

insert into public.users (id, email) values
  ('d9000001-0000-4000-8000-000000000001', 'ps-manager@example.test'),
  ('d9000002-0000-4000-8000-000000000001', 'ps-desk@example.test'),
  ('d9000003-0000-4000-8000-000000000001', 'ps-housekeeper@example.test'),
  ('d9000004-0000-4000-8000-000000000001', 'ps-other-manager@example.test'),
  ('d9100001-0000-4000-8000-000000000001', 'ps-resident-a@example.test'),
  ('d9100002-0000-4000-8000-000000000001', 'ps-resident-b@example.test'),
  ('d9100003-0000-4000-8000-000000000001', 'ps-resident-c@example.test'),
  ('d9100004-0000-4000-8000-000000000001', 'ps-resident-hotel@example.test'),
  ('d9100005-0000-4000-8000-000000000001', 'ps-resident-reserved@example.test'),
  ('d9100006-0000-4000-8000-000000000001', 'ps-resident-departed@example.test'),
  ('d9100007-0000-4000-8000-000000000001', 'ps-guest@example.test');

insert into public.organizations (id, name, status) values
  ('d9a00001-0000-4000-8000-000000000001', 'Portal Organization', 'active'),
  ('d9a00002-0000-4000-8000-000000000001', 'Other Portal Organization', 'active'),
  ('d9a00003-0000-4000-8000-000000000001', 'Unbilled Portal Organization', 'active');

insert into public.properties (id, organization_id, name, currency, status, operating_model) values
  ('d9b00001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'Portal Yurt', 'TRY', 'active', 'dormitory'),
  ('d9b00002-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'Portal Hotel', 'TRY', 'active', 'hotel'),
  ('d9b00003-0000-4000-8000-000000000001',
   'd9a00002-0000-4000-8000-000000000001', 'Other Portal Yurt', 'TRY', 'active', 'dormitory'),
  ('d9b00004-0000-4000-8000-000000000001',
   'd9a00003-0000-4000-8000-000000000001', 'Unbilled Portal Yurt', 'TRY', 'active', 'dormitory');

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('d9a00001-0000-4000-8000-000000000001', 'd9000001-0000-4000-8000-000000000001',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d9a00001-0000-4000-8000-000000000001', 'd9000002-0000-4000-8000-000000000001',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d9a00001-0000-4000-8000-000000000001', 'd9000003-0000-4000-8000-000000000001',
   'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d9a00002-0000-4000-8000-000000000001', 'd9000004-0000-4000-8000-000000000001',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.subscriptions (organization_id, status) values
  ('d9a00001-0000-4000-8000-000000000001', 'active'),
  ('d9a00002-0000-4000-8000-000000000001', 'active'),
  ('d9a00003-0000-4000-8000-000000000001', 'active');

-- The third Organization holds the front office and nothing else.
insert into public.entitlements (organization_id, module_key) values
  ('d9a00001-0000-4000-8000-000000000001', 'platform_core'),
  ('d9a00001-0000-4000-8000-000000000001', 'front_office'),
  ('d9a00001-0000-4000-8000-000000000001', 'guest_services'),
  ('d9a00001-0000-4000-8000-000000000001', 'maintenance'),
  ('d9a00001-0000-4000-8000-000000000001', 'billing_folios'),
  ('d9a00002-0000-4000-8000-000000000001', 'platform_core'),
  ('d9a00002-0000-4000-8000-000000000001', 'front_office'),
  ('d9a00002-0000-4000-8000-000000000001', 'guest_services'),
  ('d9a00002-0000-4000-8000-000000000001', 'maintenance'),
  ('d9a00002-0000-4000-8000-000000000001', 'billing_folios'),
  ('d9a00003-0000-4000-8000-000000000001', 'platform_core'),
  ('d9a00003-0000-4000-8000-000000000001', 'front_office');

-- The yurt has everything on. The hotel has the Portal and billing, and no
-- attendance, no guest experience and no maintenance. The other Organization's
-- yurt has everything on. The unbilled one has the Portal and nothing else.
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled)
select property.id, property.organization_id, capability.key, true
  from (values
    ('d9b00001-0000-4000-8000-000000000001'::uuid, 'd9a00001-0000-4000-8000-000000000001'::uuid),
    ('d9b00003-0000-4000-8000-000000000001', 'd9a00002-0000-4000-8000-000000000001')
  ) as property (id, organization_id)
 cross join (values ('portal_stay_overview'), ('guest_experience'),
                    ('maintenance'), ('attendance'), ('finance'),
                    ('front_desk')) as capability (key);

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('d9b00002-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'portal_stay_overview', true),
  ('d9b00002-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'finance', true),
  ('d9b00004-0000-4000-8000-000000000001',
   'd9a00003-0000-4000-8000-000000000001', 'portal_stay_overview', true);

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity)
select ('d9c000' || lpad(unit.n::text, 2, '0') || '-0000-4000-8000-000000000001')::uuid,
       unit.property_id, unit.organization_id, 'PS-' || unit.n, 'room', 1
  from (values
    (1, 'd9b00001-0000-4000-8000-000000000001'::uuid, 'd9a00001-0000-4000-8000-000000000001'::uuid),
    (2, 'd9b00001-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001'),
    (3, 'd9b00003-0000-4000-8000-000000000001', 'd9a00002-0000-4000-8000-000000000001'),
    (4, 'd9b00002-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001'),
    (5, 'd9b00001-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001'),
    (6, 'd9b00001-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001'),
    (7, 'd9b00001-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001'),
    (8, 'd9b00004-0000-4000-8000-000000000001', 'd9a00003-0000-4000-8000-000000000001')
  ) as unit (n, property_id, organization_id);

-- Stay one is Resident A, two is B, three is C (another Organization), four
-- lives in the hotel, five has not arrived, six has left, seven is a Guest, and
-- eight is a Resident of an Organization that holds no billing or services.
-- Dates are the Property's own today, never a fixed day.
insert into public.guests (id, organization_id, full_name) values
  ('d9e00001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'Portal Student A');

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on)
values
  ('d9f00001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9c00001-0000-4000-8000-000000000001', 'd9e00001-0000-4000-8000-000000000001',
   'resident', 'checked_in',
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 30,
   app.property_today('d9b00001-0000-4000-8000-000000000001') + 200);

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id,
   user_id, stay_type, status, starts_on, ends_on)
select stay.id, stay.organization_id, stay.property_id, stay.unit,
       stay.reservation_id, stay.user_id, stay.stay_type, stay.status,
       app.property_today(stay.property_id) + stay.starts_offset,
       case when stay.ends_offset is null then null
            else app.property_today(stay.property_id) + stay.ends_offset end
  from (values
    ('d9d00001-0000-4000-8000-000000000001'::uuid,
     'd9a00001-0000-4000-8000-000000000001'::uuid,
     'd9b00001-0000-4000-8000-000000000001'::uuid,
     'd9c00001-0000-4000-8000-000000000001'::uuid,
     'd9f00001-0000-4000-8000-000000000001'::uuid,
     'd9100001-0000-4000-8000-000000000001'::uuid, 'resident', 'in_house', -30, 200),
    ('d9d00002-0000-4000-8000-000000000001',
     'd9a00001-0000-4000-8000-000000000001',
     'd9b00001-0000-4000-8000-000000000001',
     'd9c00002-0000-4000-8000-000000000001', null,
     'd9100002-0000-4000-8000-000000000001', 'resident', 'in_house', -30, 200),
    ('d9d00003-0000-4000-8000-000000000001',
     'd9a00002-0000-4000-8000-000000000001',
     'd9b00003-0000-4000-8000-000000000001',
     'd9c00003-0000-4000-8000-000000000001', null,
     'd9100003-0000-4000-8000-000000000001', 'resident', 'in_house', -30, 200),
    ('d9d00004-0000-4000-8000-000000000001',
     'd9a00001-0000-4000-8000-000000000001',
     'd9b00002-0000-4000-8000-000000000001',
     'd9c00004-0000-4000-8000-000000000001', null,
     'd9100004-0000-4000-8000-000000000001', 'resident', 'in_house', -30, 200),
    ('d9d00005-0000-4000-8000-000000000001',
     'd9a00001-0000-4000-8000-000000000001',
     'd9b00001-0000-4000-8000-000000000001',
     'd9c00005-0000-4000-8000-000000000001', null,
     'd9100005-0000-4000-8000-000000000001', 'resident', 'reserved', 10, 200),
    ('d9d00007-0000-4000-8000-000000000001',
     'd9a00001-0000-4000-8000-000000000001',
     'd9b00001-0000-4000-8000-000000000001',
     'd9c00007-0000-4000-8000-000000000001', null,
     'd9100007-0000-4000-8000-000000000001', 'guest', 'in_house', -2, 5),
    ('d9d00008-0000-4000-8000-000000000001',
     'd9a00003-0000-4000-8000-000000000001',
     'd9b00004-0000-4000-8000-000000000001',
     'd9c00008-0000-4000-8000-000000000001', null,
     'd9100002-0000-4000-8000-000000000001', 'resident', 'in_house', -30, 200)
  ) as stay (id, organization_id, property_id, unit, reservation_id, user_id,
             stay_type, status, starts_offset, ends_offset);

-- The one who left: in house first, then departed.
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, user_id,
   stay_type, status, starts_on)
values
  ('d9d00006-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9c00006-0000-4000-8000-000000000001', 'd9100006-0000-4000-8000-000000000001',
   'resident', 'in_house',
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 40);
update public.stays
   set status = 'departed',
       ends_on = app.property_today('d9b00001-0000-4000-8000-000000000001') - 5
 where id = 'd9d00006-0000-4000-8000-000000000001';

-- Resident A's Folio: a night, an instalment charged, a payment, and a plan.
insert into public.folios (id, organization_id, property_id, stay_id, currency) values
  ('d9f10001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9d00001-0000-4000-8000-000000000001', 'TRY');

insert into public.payment_plans
  (id, organization_id, property_id, reservation_id, currency, created_by)
values
  ('d9f20001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9f00001-0000-4000-8000-000000000001', 'TRY',
   'd9000001-0000-4000-8000-000000000001');

insert into public.plan_instalments
  (id, organization_id, property_id, plan_id, ordinal, amount_minor, due_on, revision)
values
  ('d9f30001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9f20001-0000-4000-8000-000000000001', 1, 100000,
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 20, 1),
  ('d9f30002-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9f20001-0000-4000-8000-000000000001', 2, 100000,
   app.property_today('d9b00001-0000-4000-8000-000000000001') + 30, 1);

insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor,
   source, business_date, instalment_id, posted_at)
values
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9f10001-0000-4000-8000-000000000001', 'charge',
   'Instalment 1 of 2 (desk note: waived the late fee for her mother)', 100000,
   'instalment', app.property_today('d9b00001-0000-4000-8000-000000000001') - 20,
   'd9f30001-0000-4000-8000-000000000001', now() - interval '2 days');
insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor,
   payment_method, posted_at)
values
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9f10001-0000-4000-8000-000000000001', 'payment',
   'Bank transfer from her father, ref 8841', -40000, 'bank_transfer',
   now() - interval '1 day');

-- The stamp that says who published and when needs an acting Staff Member, and
-- these are written as the owner writes them, with the times set by hand.
alter table public.property_announcements disable trigger property_announcements_stamped;

-- A Folio with a line at the Organization that holds no billing: the Stay is
-- the Resident's and there is something to read, so what hides it is the gate.
insert into public.folios (id, organization_id, property_id, stay_id, currency) values
  ('d9f10008-0000-4000-8000-000000000001',
   'd9a00003-0000-4000-8000-000000000001', 'd9b00004-0000-4000-8000-000000000001',
   'd9d00008-0000-4000-8000-000000000001', 'TRY');
insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor)
values
  ('d9a00003-0000-4000-8000-000000000001', 'd9b00004-0000-4000-8000-000000000001',
   'd9f10008-0000-4000-8000-000000000001', 'charge', 'A night', 50000);

-- Notices at the yurt: an urgent one to be answered, an ordinary one that asks
-- for nothing, one that has ended, one that has not begun, and one at the
-- hotel. The other Organization has its own.
insert into public.property_announcements
  (id, organization_id, property_id, title, body, severity,
   requires_acknowledgment, expires_at, created_by)
values
  ('d9aa0001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Water off on Tuesday', 'The water is off from nine until noon.', 'urgent',
   true, null, 'd9000001-0000-4000-8000-000000000001'),
  ('d9aa0002-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Laundry hours', 'The laundry is open until ten.', 'info',
   false, null, 'd9000001-0000-4000-8000-000000000001'),
  ('d9aa0003-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00002-0000-4000-8000-000000000001',
   'Hotel pool closed', 'The pool is closed for cleaning.', 'important',
   true, null, 'd9000001-0000-4000-8000-000000000001'),
  ('d9aa0004-0000-4000-8000-000000000001',
   'd9a00002-0000-4000-8000-000000000001', 'd9b00003-0000-4000-8000-000000000001',
   'Other fire drill', 'A drill at seven.', 'important',
   true, null, 'd9000004-0000-4000-8000-000000000001');

-- An ended notice and one still to come are written as the owner writes them,
-- with the times the database would otherwise stamp.
insert into public.property_announcements
  (id, organization_id, property_id, title, body, severity,
   requires_acknowledgment, created_by)
values
  ('d9aa0005-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Ended notice', 'This one is over.', 'important', true,
   'd9000001-0000-4000-8000-000000000001'),
  ('d9aa0006-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Notice to come', 'This one has not begun.', 'important', true,
   'd9000001-0000-4000-8000-000000000001');
update public.property_announcements
   set published_at = now() - interval '3 days',
       expires_at = now() - interval '1 day'
 where id = 'd9aa0005-0000-4000-8000-000000000001';
update public.property_announcements
   set published_at = now() + interval '2 days'
 where id = 'd9aa0006-0000-4000-8000-000000000001';
alter table public.property_announcements enable trigger property_announcements_stamped;

insert into public.property_portal_info
  (property_id, organization_id, wifi_ssid, wifi_password, front_desk_phone,
   house_rules)
values
  ('d9b00001-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001',
   'PortalYurt', 'yurt-secret', '+90 212 000 0001', 'Quiet after eleven.'),
  ('d9b00002-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001',
   'PortalHotel', 'hotel-secret', '+90 212 000 0002', 'No smoking.'),
  ('d9b00003-0000-4000-8000-000000000001', 'd9a00002-0000-4000-8000-000000000001',
   'OtherYurt', 'other-secret', '+90 212 000 0003', 'Other rules.');

-- ---------------------------------------------------------------------------
-- The path
-- ---------------------------------------------------------------------------

select ok(
  has_function_privilege('ranza_app', 'app.resident_property_portal_info(uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_announcements(uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_acknowledge_announcement(uuid, uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_create_service_request(uuid, text, text, text)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_list_service_requests(uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_report_maintenance_fault(uuid, text, text, text)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_list_maintenance_requests(uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_request_leave(uuid, date, date, text)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_list_leave_requests(uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_withdraw_leave_request(uuid, uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_folio_statement(uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.resident_instalment_schedule(uuid)', 'execute'),
  'PS-S1-01: the runtime role runs every Resident function');

select ok(
  not has_function_privilege('ranza_auth', 'app.resident_folio_statement(uuid)', 'execute')
    and not has_function_privilege('ranza_worker', 'app.resident_folio_statement(uuid)', 'execute')
    and not has_function_privilege('ranza_auth', 'app.resident_request_leave(uuid, date, date, text)', 'execute')
    and not has_function_privilege('ranza_worker', 'app.resident_request_leave(uuid, date, date, text)', 'execute')
    and not has_function_privilege('ranza_auth', 'app.decide_leave_request(uuid, text, text)', 'execute')
    and not has_function_privilege('ranza_worker', 'app.decide_leave_request(uuid, text, text)', 'execute'),
  'PS-S1-02: neither the credential role nor the worker may act as a Resident or decide a request');

select ok(
  not has_function_privilege('ranza_app', 'app.resident_own_stay(uuid, boolean)', 'execute'),
  'PS-S1-03: the helper that says whose Stay it is cannot be called by a request');

select is(
  (select count(*)::int from pg_catalog.pg_proc as proc
     join pg_catalog.pg_namespace as space on space.oid = proc.pronamespace
    where space.nspname = 'app'
      and (proc.proname like 'resident\_%' or proc.proname = 'decide_leave_request')
      and (not proc.prosecdef
           or not (proc.proconfig @> array['search_path=""']))),
  0, 'PS-S1-04: every Resident function is a definer with an empty search path');

select is(
  (select proargnames::text from pg_catalog.pg_proc
    where oid = 'app.resident_folio_statement(uuid)'::regprocedure),
  '{target_stay_id,line_id,posted_at,business_date,kind,source,payment_method,instalment_number,instalments_total,reverses_line_id,amount_minor,running_balance_minor,currency,folio_status}',
  'PS-S1-05: the statement returns what the system knows of a line and never its description');

set local role ranza_app;

select is_empty(
  $$ select * from app.resident_property_portal_info('d9d00001-0000-4000-8000-000000000001') $$,
  'PS-S1-06: with no one signed in there is nothing to read of any Stay');

-- ---------------------------------------------------------------------------
-- Resident A: the Property's facts, and nobody else's
-- ---------------------------------------------------------------------------

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select results_eq(
  $$ select wifi_ssid, wifi_password, house_rules
       from app.resident_property_portal_info('d9d00001-0000-4000-8000-000000000001') $$,
  $$ values ('PortalYurt'::text, 'yurt-secret'::text, 'Quiet after eleven.'::text) $$,
  'PS-S1-07: a Resident reads the facts of the Property of their own Stay');

select is_empty(
  $$ select * from app.resident_property_portal_info('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S1-08: and nothing through another Resident''s Stay, though it is at the same Property');

select is_empty(
  $$ select * from app.resident_property_portal_info('d9d00003-0000-4000-8000-000000000001') $$,
  'PS-S1-08: nor through a Stay of another Organization');

select is_empty($$ select * from public.property_portal_info $$,
  'PS-S1-09: the table itself is not a Resident''s to read');
select is_empty($$ select * from public.property_announcements $$,
  'PS-S1-09: nor the announcements table');
select is_empty($$ select * from public.announcement_acknowledgments $$,
  'PS-S1-09: nor the acknowledgments');
select is_empty($$ select * from public.attendance_leave_requests $$,
  'PS-S1-09: nor the leave requests');

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------

select results_eq(
  $$ select title, severity, requires_acknowledgment, acknowledged_at is null
       from app.resident_announcements('d9d00001-0000-4000-8000-000000000001') $$,
  $$ values ('Water off on Tuesday'::text, 'urgent'::text, true, true),
            ('Laundry hours', 'info', false, true) $$,
  'PS-S1-10: a Resident reads the notices of their Property that have begun and not ended, the urgent one first, and none from the hotel, another Organization, the past or the future');

select is_empty(
  $$ select * from app.resident_announcements('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S1-11: and none through another Resident''s Stay');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00002-0000-4000-8000-000000000001',
       'd9aa0001-0000-4000-8000-000000000001') $$,
  'RZR01', null,
  'PS-S1-12: a Resident cannot answer a notice in the name of another Resident''s Stay');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00001-0000-4000-8000-000000000001',
       'd9aa0003-0000-4000-8000-000000000001') $$,
  'RZR02', null,
  'PS-S1-13: nor one at another Property');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00001-0000-4000-8000-000000000001',
       'd9aa0004-0000-4000-8000-000000000001') $$,
  'RZR02', null,
  'PS-S1-13: nor one of another Organization, which is answered like one that does not exist');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00001-0000-4000-8000-000000000001',
       'd9aa0002-0000-4000-8000-000000000001') $$,
  'RZR02', null,
  'PS-S1-14: nor a notice that asks for no answer');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00001-0000-4000-8000-000000000001',
       'd9aa0005-0000-4000-8000-000000000001') $$,
  'RZR02', null,
  'PS-S1-14: nor one that has ended');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00001-0000-4000-8000-000000000001',
       'd9aa0006-0000-4000-8000-000000000001') $$,
  'RZR02', null,
  'PS-S1-14: nor one that has not begun');

select isnt(
  app.resident_acknowledge_announcement(
    'd9d00001-0000-4000-8000-000000000001',
    'd9aa0001-0000-4000-8000-000000000001'),
  null, 'PS-S1-15: a Resident answers a notice and is told when');

select is(
  app.resident_acknowledge_announcement(
    'd9d00001-0000-4000-8000-000000000001',
    'd9aa0001-0000-4000-8000-000000000001'),
  (select acknowledged_at
     from app.resident_announcements('d9d00001-0000-4000-8000-000000000001')
    where title = 'Water off on Tuesday'),
  'PS-S1-16: answering again returns the first answer''s moment');

select throws_ok(
  $$ select app.resident_acknowledge_announcement(
       'd9d00005-0000-4000-8000-000000000001',
       'd9aa0001-0000-4000-8000-000000000001') $$,
  'RZR01', null,
  'PS-S1-12: a Resident of another Stay cannot answer, whoever they are signed in as');

select app.set_request_context('d9100002-0000-4000-8000-000000000001');

select is(
  (select acknowledged_at is null
     from app.resident_announcements('d9d00002-0000-4000-8000-000000000001')
    where title = 'Water off on Tuesday'),
  true, 'PS-S1-17: another Resident of the same Property has not answered because the first did');

-- ---------------------------------------------------------------------------
-- A service request
-- ---------------------------------------------------------------------------

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select results_eq(
  $$ select number from app.resident_create_service_request(
       'd9d00001-0000-4000-8000-000000000001', 'housekeeping',
       'More towels, please', 'Two bath towels for the room') $$,
  $$ values (1) $$,
  'PS-S1-18: an in-house Resident raises a service request and is told its number');

-- What was written is read as the owner reads it: a Resident reads a request
-- only through the function above.
set local role none;
select results_eq(
  $$ select source, stay_id::text, accommodation_unit_id::text, status,
            guest_id::text, reported_by_user_id::text
       from public.service_requests
      where title = 'More towels, please' $$,
  $$ values ('portal'::text, 'd9d00001-0000-4000-8000-000000000001'::text,
             'd9c00001-0000-4000-8000-000000000001'::text, 'new'::text,
             'd9e00001-0000-4000-8000-000000000001'::text,
             'd9100001-0000-4000-8000-000000000001'::text) $$,
  'PS-S1-19: it says it came from the Portal, names their own Stay, Unit and Guest, and who asked');
set local role ranza_app;
select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select throws_ok(
  $$ select * from app.resident_create_service_request(
       'd9d00002-0000-4000-8000-000000000001', 'other', 'Not mine to ask for', null) $$,
  'RZR01', null,
  'PS-S1-20: a Resident cannot raise a request in another Resident''s name');

select throws_ok(
  $$ select * from app.resident_create_service_request(
       'd9d00005-0000-4000-8000-000000000001', 'other', 'Not arrived', null) $$,
  'RZR01', null,
  'PS-S1-21: a Resident who has not arrived cannot ask for service in a room they are not in');

select app.set_request_context('d9100004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select * from app.resident_create_service_request(
       'd9d00004-0000-4000-8000-000000000001', 'other', 'No guest experience here', null) $$,
  'RZR01', null,
  'PS-S1-22: nor at a Property that does not keep Guest Experience');

select app.set_request_context('d9100006-0000-4000-8000-000000000001');
select throws_ok(
  $$ select * from app.resident_create_service_request(
       'd9d00006-0000-4000-8000-000000000001', 'other', 'Already left', null) $$,
  'RZR01', null,
  'PS-S1-21: nor one who has left');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select throws_ok(
  $$ select * from app.resident_create_service_request(
       'd9d00001-0000-4000-8000-000000000001', 'sauna', 'A made-up category', null) $$,
  '23514', null,
  'PS-S1-23: a category the table does not know is refused by the table');

select lives_ok(
  $$ select app.resident_create_service_request(
       'd9d00001-0000-4000-8000-000000000001', 'other', 'Request number ' || n, null)
       from generate_series(2, 10) as n $$,
  'PS-S1-24: up to ten stay open at once');

select throws_ok(
  $$ select * from app.resident_create_service_request(
       'd9d00001-0000-4000-8000-000000000001', 'other', 'One too many', null) $$,
  'RZR04', null,
  'PS-S1-24: the eleventh is refused so a Resident cannot bury the desk');

select is(
  (select count(*)::int
     from app.resident_list_service_requests('d9d00001-0000-4000-8000-000000000001')),
  10, 'PS-S1-25: a Resident reads their own requests');

select is_empty(
  $$ select * from app.resident_list_service_requests('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S1-26: and none through another Resident''s Stay');

select app.set_request_context('d9100002-0000-4000-8000-000000000001');
select is(
  (select count(*)::int
     from app.resident_list_service_requests('d9d00002-0000-4000-8000-000000000001')),
  0, 'PS-S1-26: another Resident of the same room-block sees none of the first Resident''s');

select is_empty(
  $$ select * from public.service_requests $$,
  'PS-S1-27: a Resident reads no service request through the table');

-- A Staff Member cannot pose as the Portal.
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.service_requests
       (organization_id, property_id, title, source, stay_id)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Forged from the Portal',
             'portal', 'd9d00001-0000-4000-8000-000000000001') $$,
  '42501', null,
  'PS-S1-28: a Staff Member cannot write that a request came from the Portal');

-- ---------------------------------------------------------------------------
-- A fault
-- ---------------------------------------------------------------------------

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select results_eq(
  $$ select number from app.resident_report_maintenance_fault(
       'd9d00001-0000-4000-8000-000000000001', 'The tap drips',
       'It has dripped since Monday', 'Bathroom, by the sink') $$,
  $$ values (1) $$,
  'PS-S1-29: an in-house Resident reports a fault and is told its number');

set local role none;
select results_eq(
  $$ select source_type, stay_id::text, accommodation_unit_id::text, status,
            kind, priority, details
       from public.maintenance_requests where title = 'The tap drips' $$,
  $$ values ('portal'::text, 'd9d00001-0000-4000-8000-000000000001'::text,
             'd9c00001-0000-4000-8000-000000000001'::text, 'new'::text,
             'fault'::text, 'this_week'::text,
             E'Bathroom, by the sink\nIt has dripped since Monday'::text) $$,
  'PS-S1-30: it says it came from the Portal, names their Stay and Unit, and keeps where in the room it is');
set local role ranza_app;
select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select throws_ok(
  $$ select * from app.resident_report_maintenance_fault(
       'd9d00002-0000-4000-8000-000000000001', 'Not my room', null, null) $$,
  'RZR01', null,
  'PS-S1-31: a Resident cannot report a fault in another Resident''s name');

select app.set_request_context('d9100004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select * from app.resident_report_maintenance_fault(
       'd9d00004-0000-4000-8000-000000000001', 'No maintenance here', null, null) $$,
  'RZR01', null,
  'PS-S1-32: nor at a Property that does not keep Maintenance');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select lives_ok(
  $$ select app.resident_report_maintenance_fault(
       'd9d00001-0000-4000-8000-000000000001', 'Fault number ' || n, null, null)
       from generate_series(2, 10) as n $$,
  'PS-S1-33: up to ten faults stay open at once');

select throws_ok(
  $$ select * from app.resident_report_maintenance_fault(
       'd9d00001-0000-4000-8000-000000000001', 'One fault too many', null, null) $$,
  'RZR04', null,
  'PS-S1-33: the eleventh is refused');

select is(
  (select count(*)::int
     from app.resident_list_maintenance_requests('d9d00001-0000-4000-8000-000000000001')),
  10, 'PS-S1-34: a Resident reads the faults they reported');

select is_empty(
  $$ select * from app.resident_list_maintenance_requests('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S1-35: and none through another Resident''s Stay');

select is(
  (select array_agg(proargnames::text) from pg_catalog.pg_proc
    where oid = 'app.resident_list_maintenance_requests(uuid)'::regprocedure),
  array['{target_stay_id,request_id,number,title,details,status,reported_at,status_changed_at}'],
  'PS-S1-36: what a technician wrote, who is assigned and what it cost are not returned');

select app.set_request_context('d9000001-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.maintenance_requests
       (organization_id, property_id, title, accommodation_unit_id, source_type)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Forged from the Portal',
             'd9c00001-0000-4000-8000-000000000001', 'portal') $$,
  '42501', null,
  'PS-S1-37: a Staff Member cannot write that a fault came from the Portal, a service request, housekeeping or the worker');

select lives_ok(
  $$ insert into public.maintenance_requests
       (organization_id, property_id, title, accommodation_unit_id)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Reported at the desk',
             'd9c00001-0000-4000-8000-000000000001') $$,
  'PS-S1-37: a report at the desk still works and is manual');

select is(
  (select source_type from public.maintenance_requests where title = 'Reported at the desk'),
  'manual', 'PS-S1-37: and says so');

-- ---------------------------------------------------------------------------
-- Leave: asked for by a Resident, decided by a Staff Member
-- ---------------------------------------------------------------------------

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select isnt(
  app.resident_request_leave(
    'd9d00001-0000-4000-8000-000000000001',
    app.property_today('d9b00001-0000-4000-8000-000000000001') + 2,
    app.property_today('d9b00001-0000-4000-8000-000000000001') + 3,
    'Family wedding in Ankara'),
  null, 'PS-S2-01: a Resident of a Property that keeps attendance asks for nights away');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 3,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 4,
       'Overlaps the first') $$,
  'RZR03', null,
  'PS-S2-02: nights already asked for are not asked for twice');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') - 1,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 5,
       'A night already gone') $$,
  'RZR03', null,
  'PS-S2-03: nor a night that has already passed');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 9,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 8,
       'Backwards') $$,
  'RZR03', null,
  'PS-S2-03: nor nights in the wrong order');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 20,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 60,
       'A whole term') $$,
  '23514', null,
  'PS-S2-04: nor more than thirty-one nights, which the table refuses');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 9,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 9, 'x') $$,
  '23514', null,
  'PS-S2-04: nor without a reason of at least two characters');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00002-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 2,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 3,
       'In another Resident''s name') $$,
  'RZR01', null,
  'PS-S2-05: a Resident cannot ask for leave in another Resident''s name');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00005-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 12,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 13,
       'Not their Stay') $$,
  'RZR01', null,
  'PS-S2-05: nor through a Stay that is another Resident''s, reserved or not');

select app.set_request_context('d9100004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00004-0000-4000-8000-000000000001',
       app.property_today('d9b00002-0000-4000-8000-000000000001') + 2,
       app.property_today('d9b00002-0000-4000-8000-000000000001') + 3,
       'The hotel keeps no roll call') $$,
  'RZR01', null,
  'PS-S2-06: a Property that does not keep attendance takes no leave request');

select app.set_request_context('d9100007-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00007-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 1,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 2,
       'A Guest is not called on') $$,
  'RZR01', null,
  'PS-S2-07: a Guest, as distinct from a Resident, takes no leave request');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

-- Who may name a request is the question below, so its id is carried in a
-- setting read by the owner: a subselect run as the person asking would be
-- empty for the wrong person and every refusal after it would be a refusal of
-- nothing.
set local role none;
select set_config('ps.first_request',
  (select id::text from public.attendance_leave_requests
    where organization_id = 'd9a00001-0000-4000-8000-000000000001'), true);
set local role ranza_app;
select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select results_eq(
  $$ select from_night - app.property_today('d9b00001-0000-4000-8000-000000000001'),
            to_night - app.property_today('d9b00001-0000-4000-8000-000000000001'),
            reason, status, decision_note
       from app.resident_list_leave_requests('d9d00001-0000-4000-8000-000000000001') $$,
  $$ values (2, 3, 'Family wedding in Ankara'::text, 'requested'::text, null::text) $$,
  'PS-S2-08: a Resident reads their own requests and how each stands');

select is_empty(
  $$ select * from app.resident_list_leave_requests('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S2-09: and none through another Resident''s Stay');

select throws_ok(
  $$ select app.resident_withdraw_leave_request(
       'd9d00002-0000-4000-8000-000000000001',
       current_setting('ps.first_request')::uuid) $$,
  'RZR01', null,
  'PS-S2-10: a Resident cannot withdraw a request through another Resident''s Stay');

-- The reason is the Resident's and a Staff Member's alone.
select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select is_empty($$ select * from public.attendance_leave_requests $$,
  'PS-S2-11: a housekeeper reads no leave request, and so no reason');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select is_empty($$ select * from public.attendance_leave_requests $$,
  'PS-S2-11: nor does another Organization''s manager');

select app.set_request_context('d9000002-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.attendance_leave_requests where status = 'requested'),
  1, 'PS-S2-12: the front desk, which grants leave, reads the request');

select throws_ok(
  $$ update public.attendance_leave_requests set status = 'approved' $$,
  '42501', null,
  'PS-S2-13: a Staff Member cannot write an approval that records no leave');

select throws_ok(
  $$ delete from public.attendance_leave_requests $$,
  '42501', null,
  'PS-S2-14: nor delete a request');

select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.decide_leave_request(
       current_setting('ps.first_request')::uuid, 'approved') $$,
  'RZR05', null,
  'PS-S2-15: a housekeeper, who has neither the permission nor sight of the request, cannot decide it');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.decide_leave_request(
       current_setting('ps.first_request')::uuid, 'approved') $$,
  'RZR05', null,
  'PS-S2-15: nor another Organization''s manager');

select app.set_request_context('d9000002-0000-4000-8000-000000000001');

select throws_ok(
  $$ select app.decide_leave_request(current_setting('ps.first_request')::uuid, 'maybe') $$,
  'RZR05', null,
  'PS-S2-16: a decision is an approval or a refusal and nothing else');

select isnt(
  app.decide_leave_request(
    current_setting('ps.first_request')::uuid, 'approved', 'Enjoy the wedding'),
  null, 'PS-S2-17: the front desk approves, and is told the leave it recorded');

select results_eq(
  $$ select request.status, request.decision_note,
            request.decided_by::text, leave.status, leave.granted_by::text,
            leave.from_night = request.from_night and leave.to_night = request.to_night,
            reason.reason
       from public.attendance_leave_requests as request
       join public.attendance_leaves as leave on leave.id = request.leave_id
       join public.attendance_leave_reasons as reason on reason.leave_id = leave.id $$,
  $$ values ('approved'::text, 'Enjoy the wedding'::text,
             'd9000002-0000-4000-8000-000000000001'::text, 'granted'::text,
             'd9000002-0000-4000-8000-000000000001'::text, true,
             'Family wedding in Ankara'::text) $$,
  'PS-S2-18: approving records the granted leave for those nights, with the Resident''s reason, granted by the Staff Member who decided');

select throws_ok(
  $$ select app.decide_leave_request(current_setting('ps.first_request')::uuid, 'declined') $$,
  'RZR05', null,
  'PS-S2-19: a request is decided once');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.resident_withdraw_leave_request(
       'd9d00001-0000-4000-8000-000000000001',
       (select request_id from app.resident_list_leave_requests('d9d00001-0000-4000-8000-000000000001') limit 1)) $$,
  'RZR05', null,
  'PS-S2-21: a decided request cannot be withdrawn');

select results_eq(
  $$ select status, decision_note
       from app.resident_list_leave_requests('d9d00001-0000-4000-8000-000000000001') $$,
  $$ values ('approved'::text, 'Enjoy the wedding'::text) $$,
  'PS-S2-22: the Resident reads the decision and what was written to them');

select throws_ok(
  $$ select app.resident_request_leave(
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 3,
       app.property_today('d9b00001-0000-4000-8000-000000000001') + 3,
       'On a night already granted') $$,
  'RZR03', null,
  'PS-S2-23: nights already granted are not asked for again');

-- A request, withdrawn, and one declined; and a leave granted by hand between
-- the asking and the deciding.
select isnt(
  app.resident_request_leave(
    'd9d00001-0000-4000-8000-000000000001',
    app.property_today('d9b00001-0000-4000-8000-000000000001') + 10,
    app.property_today('d9b00001-0000-4000-8000-000000000001') + 11,
    'A trip to the sea'),
  null, 'PS-S2-24: a Resident may ask again for other nights');

select lives_ok(
  $$ select app.resident_withdraw_leave_request(
       'd9d00001-0000-4000-8000-000000000001',
       (select request_id
          from app.resident_list_leave_requests('d9d00001-0000-4000-8000-000000000001')
         where status = 'requested')) $$,
  'PS-S2-25: a Resident withdraws a request that has not been decided');

select throws_ok(
  $$ update public.attendance_leave_requests set status = 'requested' $$,
  '42501', null,
  'PS-S2-26: a Resident has no grant on the table to write to');

select isnt(
  app.resident_request_leave(
    'd9d00001-0000-4000-8000-000000000001',
    app.property_today('d9b00001-0000-4000-8000-000000000001') + 20,
    app.property_today('d9b00001-0000-4000-8000-000000000001') + 21,
    'Exam in another city'),
  null, 'PS-S2-27: the same nights as a withdrawn request may be asked for again');

select app.set_request_context('d9000002-0000-4000-8000-000000000001');

select lives_ok(
  $$ insert into public.attendance_leaves
       (organization_id, property_id, stay_id, from_night, to_night)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             'd9d00001-0000-4000-8000-000000000001',
             app.property_today('d9b00001-0000-4000-8000-000000000001') + 20,
             app.property_today('d9b00001-0000-4000-8000-000000000001') + 20);
     insert into public.attendance_leave_reasons
       (leave_id, organization_id, property_id, reason)
     select id, organization_id, property_id, 'Granted by hand'
       from public.attendance_leaves
      where from_night = app.property_today('d9b00001-0000-4000-8000-000000000001') + 20 $$,
  'PS-S2-28: the desk grants leave by hand for a night that is also asked for');

select throws_ok(
  $$ select app.decide_leave_request(
       (select id from public.attendance_leave_requests where status = 'requested'),
       'approved') $$,
  'RZR05', null,
  'PS-S2-28: approving over nights already granted is refused as a decision and not as a crash');

select is(
  (select count(*)::int from public.attendance_leave_requests where status = 'requested'),
  1, 'PS-S2-28: and the request is still waiting for somebody to decline it');

select is(
  app.decide_leave_request(
    (select id from public.attendance_leave_requests where status = 'requested'),
    'declined', 'The desk already gave you that night'),
  null, 'PS-S2-29: a decline records no leave');

select results_eq(
  $$ select status, decision_note, leave_id is null
       from public.attendance_leave_requests where status = 'declined' $$,
  $$ values ('declined'::text, 'The desk already gave you that night'::text, true) $$,
  'PS-S2-29: and says so, with the note written to the Resident');

-- ---------------------------------------------------------------------------
-- The statement of an account
-- ---------------------------------------------------------------------------

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select results_eq(
  $$ select kind, source, payment_method, instalment_number, instalments_total,
            amount_minor, running_balance_minor, currency
       from app.resident_folio_statement('d9d00001-0000-4000-8000-000000000001') $$,
  $$ values ('charge'::text, 'instalment'::text, null::text, 1, 2, '100000'::text, '100000'::text, 'TRY'::text),
            ('payment', null, 'bank_transfer', null, null, '-40000', '60000', 'TRY') $$,
  'PS-S3-01: a Resident reads each line of their Folio with its running balance, and the instalment it was for');

select is_empty(
  $$ select * from app.resident_folio_statement('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S3-02: and nothing of another Resident''s Folio, though it is the same Property');

select is_empty(
  $$ select * from app.resident_folio_statement('d9d00001-0000-4000-8000-000000000002') $$,
  'PS-S3-02: nor of a Stay that does not exist');

select is_empty($$ select * from public.folio_lines $$,
  'PS-S3-03: the Folio is still not the Resident''s to read through the table');

select app.set_request_context('d9100003-0000-4000-8000-000000000001');
select is_empty(
  $$ select * from app.resident_folio_statement('d9d00001-0000-4000-8000-000000000001') $$,
  'PS-S3-02: another Organization''s Resident reads none of it');

select app.set_request_context('d9100002-0000-4000-8000-000000000001');
select is_empty(
  $$ select * from app.resident_folio_statement('d9d00008-0000-4000-8000-000000000001') $$,
  'PS-S3-04: an Organization that holds no billing has no statement to read, though the Stay is theirs');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');

select results_eq(
  $$ select instalment_number, instalments_total, amount_minor, paid_minor,
            outstanding_minor, state
       from app.resident_instalment_schedule('d9d00001-0000-4000-8000-000000000001') $$,
  $$ values (1, 2, '100000'::text, '40000'::text, '60000'::text, 'overdue'::text),
            (2, 2, '100000', '0', '100000', 'upcoming') $$,
  'PS-S3-05: a Resident reads the whole plan and where each instalment stands');

select is_empty(
  $$ select * from app.resident_instalment_schedule('d9d00002-0000-4000-8000-000000000001') $$,
  'PS-S3-06: and nothing of another Resident''s plan');

-- ---------------------------------------------------------------------------
-- The staff side of notices and facts
-- ---------------------------------------------------------------------------

select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.property_announcements
       (organization_id, property_id, title, body)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'A housekeeper''s notice', 'No.') $$,
  '42501', null,
  'PS-S1-38: a Staff Member without guest_services.manage_requests cannot publish a notice');

select throws_ok(
  $$ insert into public.property_portal_info (property_id, organization_id, wifi_ssid)
     values ('d9b00001-0000-4000-8000-000000000001',
             'd9a00001-0000-4000-8000-000000000001', 'Nope') $$,
  '42501', null,
  'PS-S1-39: nor change what a Property tells its Residents');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.property_announcements
       (organization_id, property_id, title, body)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'From another Organization', 'No.') $$,
  '42501', null,
  'PS-S1-38: nor a manager of another Organization');

select app.set_request_context('d9000001-0000-4000-8000-000000000001');

select lives_ok(
  $$ insert into public.property_announcements
       (organization_id, property_id, title, body, severity, requires_acknowledgment)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Fire drill at noon',
             'Please leave by the stairs.', 'urgent', true) $$,
  'PS-S1-40: a manager publishes a notice');

select results_eq(
  $$ select created_by::text, published_at <= now()
       from public.property_announcements where title = 'Fire drill at noon' $$,
  $$ values ('d9000001-0000-4000-8000-000000000001'::text, true) $$,
  'PS-S1-41: who published it and when are the database''s to say');

select throws_ok(
  $$ insert into public.property_announcements
       (organization_id, property_id, title, body, severity, requires_acknowledgment)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'An urgent notice nobody need read',
             'Body', 'urgent', false) $$,
  '23514', null,
  'PS-S1-42: an urgent notice is one that must be answered');

select throws_ok(
  $$ update public.property_announcements set body = 'Rewritten'
      where title = 'Fire drill at noon' $$,
  '42501', null,
  'PS-S1-43: what a notice says is never rewritten');

select lives_ok(
  $$ update public.property_announcements set expires_at = now() + interval '1 hour'
      where title = 'Fire drill at noon' $$,
  'PS-S1-44: a notice is ended early');

select throws_ok(
  $$ update public.property_announcements set expires_at = now() + interval '5 days'
      where title = 'Fire drill at noon' $$,
  '23514', null,
  'PS-S1-44: and never later than it was going to end');

select throws_ok(
  $$ delete from public.property_announcements where title = 'Fire drill at noon' $$,
  '42501', null,
  'PS-S1-45: a notice is never deleted');

select is(
  (select count(*)::int from public.announcement_acknowledgments
    where announcement_id = 'd9aa0001-0000-4000-8000-000000000001'),
  1, 'PS-S1-46: the manager reads who has answered a notice');

select throws_ok(
  $$ update public.announcement_acknowledgments set acknowledged_at = now() $$,
  '42501', null,
  'PS-S1-47: an acknowledgment is never rewritten');

select throws_ok(
  $$ delete from public.announcement_acknowledgments $$,
  '42501', null,
  'PS-S1-47: nor deleted, by a Staff Member');

select throws_ok(
  $$ insert into public.announcement_acknowledgments
       (organization_id, property_id, announcement_id, stay_id, resident_user_id)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             'd9aa0001-0000-4000-8000-000000000001',
             'd9d00002-0000-4000-8000-000000000001',
             'd9100002-0000-4000-8000-000000000001') $$,
  '42501', null,
  'PS-S1-48: a Staff Member cannot answer a notice for a Resident');

select throws_ok(
  $$ insert into public.property_portal_info
       (property_id, organization_id, wifi_ssid, wifi_password)
     values ('d9b00004-0000-4000-8000-000000000001',
             'd9a00003-0000-4000-8000-000000000001', 'X', 'Y') $$,
  '42501', null,
  'PS-S1-49: a manager cannot write the facts of a Property in an Organization that is not theirs');

select lives_ok(
  $$ update public.property_portal_info set wifi_password = 'rotated-secret'
      where property_id = 'd9b00001-0000-4000-8000-000000000001' $$,
  'PS-S1-49: a manager rotates the Wi-Fi password of their own Property');

select is(
  (select wifi_password from app.resident_property_portal_info(
     'd9d00001-0000-4000-8000-000000000001')),
  null, 'PS-S1-49: a manager who is not a Resident reads no Stay through the Resident path');

-- ---------------------------------------------------------------------------
-- Guardian alerts: who is told what, and by whom it is asked (RANZ-112)
-- ---------------------------------------------------------------------------

set local role none;

insert into public.guest_particulars
  (guest_id, organization_id, guardian_name, guardian_phone, guardian_email)
values
  ('d9e00001-0000-4000-8000-000000000001', 'd9a00001-0000-4000-8000-000000000001',
   'Mr Veli', '+905551112233', 'veli@example.test');

-- The roll call, as the desk calls it: absent two nights ago and excused by
-- leave, absent three nights ago and in by the second call, absent last night
-- with nothing to excuse it.
set local role ranza_app;
select app.set_request_context('d9000002-0000-4000-8000-000000000001');

insert into public.attendance_leaves
  (organization_id, property_id, stay_id, from_night, to_night)
values
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'd9d00001-0000-4000-8000-000000000001',
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 2,
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 2);
insert into public.attendance_leave_reasons
  (leave_id, organization_id, property_id, reason)
select id, organization_id, property_id, 'A night with her aunt'
  from public.attendance_leaves
 where from_night = app.property_today('d9b00001-0000-4000-8000-000000000001') - 2;

insert into public.attendance_marks
  (organization_id, property_id, stay_id, night, status)
select 'd9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
       'd9d00001-0000-4000-8000-000000000001',
       app.property_today('d9b00001-0000-4000-8000-000000000001') + mark.night_offset,
       mark.status
  from (values (-1, 'absent'), (-2, 'absent'), (-3, 'absent'), (-3, 'present'))
       as mark (night_offset, status);

select ok(
  has_function_privilege('ranza_worker', 'app.guardian_alerts_pending()', 'execute')
    and has_function_privilege('ranza_worker', 'app.organizations_with_guardian_alerts_due()', 'execute')
    and has_function_privilege('ranza_worker', 'notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text)', 'execute'),
  'PS-S4-01: the worker may ask what a guardian is to be told, and queue it');

select ok(
  not has_function_privilege('ranza_app', 'app.guardian_alerts_pending()', 'execute')
    and not has_function_privilege('ranza_app', 'app.organizations_with_guardian_alerts_due()', 'execute')
    and not has_function_privilege('ranza_app', 'notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text)', 'execute')
    and not has_function_privilege('ranza_auth', 'app.guardian_alerts_pending()', 'execute')
    and not has_function_privilege('ranza_app', 'app.guardian_alert_candidates(uuid)', 'execute')
    and not has_function_privilege('ranza_worker', 'app.guardian_alert_candidates(uuid)', 'execute'),
  'PS-S4-02: no request, no credential role, and not even the worker may read a guardian''s contact except through the two functions');

set local role ranza_worker;

select throws_ok(
  $$ select * from app.guardian_alerts_pending() $$,
  '42501', null,
  'PS-S4-03: with no Organization context the worker is told nothing');

select throws_ok(
  $$ select notifications.enqueue_for_worker(
       'd9a00001-0000-4000-8000-000000000001', 'email', 'veli@example.test', 'tr',
       'guardian_test', 'Subject', 'Body', null, 'test-key-1') $$,
  '42501', null,
  'PS-S4-03: nor may it queue anything');

select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'guardian-alerts-test');

select results_eq(
  $$ select kind, subject_id, resident_name, guardian_name, guardian_phone,
            guardian_email, amount_minor, currency, locale
       from app.guardian_alerts_pending() where kind = 'instalment_overdue' $$,
  $$ values ('instalment_overdue'::text, 'd9f30001-0000-4000-8000-000000000001'::text,
             'Portal Student A'::text, 'Mr Veli'::text, '+905551112233'::text,
             'veli@example.test'::text, 60000::bigint, 'TRY'::text, 'tr'::text) $$,
  'PS-S4-04: an instalment the standing calls overdue is due to the guardian, with what is still owed on it');

-- An instalment more than a month late is the desk's to chase: the first pass
-- after this ships must not write to every guardian about every old one.
set local role none;
set local session_replication_role = replica;
update public.plan_instalments
   set due_on = app.property_today('d9b00001-0000-4000-8000-000000000001') - 45
 where id = 'd9f30001-0000-4000-8000-000000000001';
set local session_replication_role = origin;
set local role ranza_worker;

select is_empty(
  $$ select 1 from app.guardian_alerts_pending() where kind = 'instalment_overdue' $$,
  'PS-S4-23: an instalment more than thirty days overdue is not written to the guardian about');

set local role none;
set local session_replication_role = replica;
update public.plan_instalments
   set due_on = app.property_today('d9b00001-0000-4000-8000-000000000001') - 20
 where id = 'd9f30001-0000-4000-8000-000000000001';
set local session_replication_role = origin;
set local role ranza_worker;

select is(
  (select count(*)::int from app.guardian_alerts_pending() where kind = 'instalment_overdue'),
  1,
  'PS-S4-23: and one twenty days overdue still is');

select results_eq(
  $$ select leave_status from app.guardian_alerts_pending()
      where kind = 'leave_decided' order by leave_status $$,
  $$ values ('approved'::text), ('declined') $$,
  'PS-S4-05: a leave decided either way is due to the guardian');

select results_eq(
  $$ select (night - app.property_today('d9b00001-0000-4000-8000-000000000001'))::int
       from app.guardian_alerts_pending() where kind = 'absence' $$,
  $$ values (-1) $$,
  'PS-S4-06: of three absent nights, only the one with no leave and no later answer present is due: one excused by leave and one answered present are not');

select is(
  (select count(*)::int from app.guardian_alerts_pending() where kind = 'instalment_overdue'
     and subject_id = 'd9f30002-0000-4000-8000-000000000001'),
  0, 'PS-S4-07: an instalment still to come is not due');

select is(
  (select count(*)::int from app.guardian_alerts_pending() where stay_id <> 'd9d00001-0000-4000-8000-000000000001'),
  0, 'PS-S4-08: and nothing for a Resident whose guardian has not been recorded');

select is(
  notifications.enqueue_for_worker(
    'd9a00001-0000-4000-8000-000000000001', 'email', 'veli@example.test', 'tr',
    'guardian_overdue_alert', 'Subject', 'Body', null,
    'guardian_overdue_v1:d9f30001-0000-4000-8000-000000000001:email'),
  true, 'PS-S4-09: the worker queues a message in its own Organization');

select is(
  notifications.enqueue_for_worker(
    'd9a00001-0000-4000-8000-000000000001', 'email', 'veli@example.test', 'tr',
    'guardian_overdue_alert', 'Subject', 'Body', null,
    'guardian_overdue_v1:d9f30001-0000-4000-8000-000000000001:email'),
  false, 'PS-S4-10: the same cause queued again is one message and says so');

select is(
  (select count(*)::int from app.guardian_alerts_pending() where kind = 'instalment_overdue'),
  0, 'PS-S4-11: once a message for an instalment exists, it is no longer due, on any channel');

select throws_ok(
  $$ select notifications.enqueue_for_worker(
       'd9a00002-0000-4000-8000-000000000001', 'email', 'veli@example.test', 'tr',
       'guardian_test', 'Subject', 'Body', null, 'test-key-2') $$,
  '42501', null,
  'PS-S4-12: the worker cannot queue into an Organization its transaction is not scoped to');

select app.set_worker_context('d9a00002-0000-4000-8000-000000000001', 'guardian-alerts-test');
select is(
  (select count(*)::int from app.guardian_alerts_pending()),
  0, 'PS-S4-13: a worker scoped to another Organization is told nothing of the first''s guardians');

select ok(
  (select count(*) from app.organizations_with_guardian_alerts_due()) = 1
    and (select organization_id from app.organizations_with_guardian_alerts_due())
        = 'd9a00001-0000-4000-8000-000000000001',
  'PS-S4-14: the worker learns which Organization has somebody to write to, and which only');

-- Turned off, then suspended.
set local role none;
update public.guest_particulars set guardian_alerts = false
 where guest_id = 'd9e00001-0000-4000-8000-000000000001';
set local role ranza_worker;
select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'guardian-alerts-test');
select is(
  (select count(*)::int from app.guardian_alerts_pending()),
  0, 'PS-S4-15: a guardian whose alerts are off is told nothing');

set local role none;
update public.guest_particulars set guardian_alerts = true
 where guest_id = 'd9e00001-0000-4000-8000-000000000001';
update public.guest_particulars set guardian_email = null, guardian_phone = null
 where guest_id = 'd9e00001-0000-4000-8000-000000000001';
set local role ranza_worker;
select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'guardian-alerts-test');
select is(
  (select count(*)::int from app.guardian_alerts_pending()),
  0, 'PS-S4-16: nor one with no email and no phone to tell');

set local role none;
update public.guest_particulars set guardian_email = 'veli@example.test'
 where guest_id = 'd9e00001-0000-4000-8000-000000000001';
set local role ranza_worker;
select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'guardian-alerts-test');
select cmp_ok(
  (select count(*)::int from app.guardian_alerts_pending()), '>', 0,
  'PS-S4-17: control: with the contact back, the guardian is due something');
set local role none;
update public.organizations set status = 'suspended'
 where id = 'd9a00001-0000-4000-8000-000000000001';
set local role ranza_worker;
select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'guardian-alerts-test');
select is(
  (select count(*)::int from app.guardian_alerts_pending()),
  0, 'PS-S4-17: nor anybody of an Organization that has been suspended');

set local role none;
update public.organizations set status = 'active'
 where id = 'd9a00001-0000-4000-8000-000000000001';

-- Recording the contact.
set local role ranza_app;
select app.set_request_context('d9000002-0000-4000-8000-000000000001');

select lives_ok(
  $$ select app.record_guardian_contact(
       'd9e00001-0000-4000-8000-000000000001', '  Veli.New@Example.Test ', false) $$,
  'PS-S4-18: the desk records the guardian''s email and turns alerts off');

select results_eq(
  $$ select guardian_email, guardian_alerts, guardian_phone
       from public.guest_particulars
      where guest_id = 'd9e00001-0000-4000-8000-000000000001' $$,
  $$ values ('veli.new@example.test'::text, false, null::text) $$,
  'PS-S4-19: it is kept in the form it will be written to');

select lives_ok(
  $$ select app.record_guardian_contact('d9e00001-0000-4000-8000-000000000001', null, true) $$,
  'PS-S4-20: turning alerts back on leaves the email as it was');

select is(
  (select guardian_email from public.guest_particulars
    where guest_id = 'd9e00001-0000-4000-8000-000000000001'),
  'veli.new@example.test', 'PS-S4-20: untouched');

select throws_ok(
  $$ select app.record_guardian_contact('d9e00001-0000-4000-8000-000000000001', 'not an address') $$,
  '23514', null,
  'PS-S4-21: something that is not an address is refused by the table');

select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.record_guardian_contact('d9e00001-0000-4000-8000-000000000001', 'x@example.test') $$,
  '42501', null,
  'PS-S4-22: a housekeeper, who does not take bookings, cannot record it');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.record_guardian_contact('d9e00001-0000-4000-8000-000000000001', 'x@example.test') $$,
  '42501', null,
  'PS-S4-22: nor another Organization''s manager');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.record_guardian_contact('d9e00001-0000-4000-8000-000000000001', 'x@example.test') $$,
  '42501', null,
  'PS-S4-22: nor the Resident, who could otherwise point their own guardian''s alerts anywhere');

-- ---------------------------------------------------------------------------
-- Maintenance: a service request or a room raised to a work order, vendors,
-- parts fitted, and the plan raising its own work (MT-DEF-12)
-- ---------------------------------------------------------------------------

set local role none;
-- Housekeeping runs at the yurt and at the hotel; only the yurt keeps maintenance,
-- so the hotel's refusal below is for that and nothing else.
insert into public.entitlements (organization_id, module_key) values
  ('d9a00001-0000-4000-8000-000000000001', 'housekeeping');
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('d9b00001-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'housekeeping', true),
  ('d9b00002-0000-4000-8000-000000000001',
   'd9a00001-0000-4000-8000-000000000001', 'housekeeping', true);
select set_config('ps.towels_request',
  (select id::text from public.service_requests
    where title = 'More towels, please'), true);

-- The desk asks the maintenance board for a work order from a Resident's request.
set local role ranza_app;
select app.set_request_context('d9000002-0000-4000-8000-000000000001');

select ok(
  has_function_privilege('ranza_app', 'app.escalate_service_request_to_maintenance(uuid, text, uuid)', 'execute')
    and has_function_privilege('ranza_app', 'app.report_room_issue_to_maintenance(uuid, text, text, text)', 'execute')
    and not has_function_privilege('ranza_worker', 'app.escalate_service_request_to_maintenance(uuid, text, uuid)', 'execute')
    and not has_function_privilege('ranza_auth', 'app.report_room_issue_to_maintenance(uuid, text, text, text)', 'execute'),
  'MT-S6-01: the desk may raise a request to a work order, the worker and the credential role may not');

select lives_ok(
  $$ select set_config('ps.work_order',
       app.escalate_service_request_to_maintenance(
         current_setting('ps.towels_request')::uuid, 'urgent')::text, true) $$,
  'MT-S6-02: the desk raises a Resident''s service request to a work order');

set local role none;
select results_eq(
  $$ select source_type, source_service_request_id::text, stay_id::text,
            accommodation_unit_id::text, priority, status, reported_by::text,
            kind, title
       from public.maintenance_requests
      where id = current_setting('ps.work_order')::uuid $$,
  $$ values ('guest_service'::text, current_setting('ps.towels_request'),
             'd9d00001-0000-4000-8000-000000000001'::text,
             'd9c00001-0000-4000-8000-000000000001'::text, 'urgent'::text,
             'new'::text, 'd9000002-0000-4000-8000-000000000001'::text,
             'fault'::text, 'More towels, please'::text) $$,
  'MT-S6-03: it names where it came from, the Stay, the room and who raised it');
set local role ranza_app;
select app.set_request_context('d9000002-0000-4000-8000-000000000001');

select throws_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid) $$,
  'RZM01', null,
  'MT-S6-04: the same request is raised once');

select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid) $$,
  '42501', null,
  'MT-S6-05: a housekeeper, who does not manage guest requests, cannot raise one');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid) $$,
  '42501', null,
  'MT-S6-05: nor another Organization''s manager');

select app.set_request_context('d9100001-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid) $$,
  '42501', null,
  'MT-S6-05: nor the Resident whose request it is');

-- A closed request, and one that names no room.
set local role none;
update public.maintenance_requests set status = 'cancelled', cancel_reason = 'Raised in error'
 where id = current_setting('ps.work_order')::uuid;
update public.service_requests set status = 'resolved', resolved_at = now()
 where id = current_setting('ps.towels_request')::uuid;
set local role ranza_app;
select app.set_request_context('d9000002-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid) $$,
  'RZM01', null,
  'MT-S6-06: a request that has been resolved is not raised');

set local role none;
update public.service_requests set status = 'in_progress', resolved_at = null
 where id = current_setting('ps.towels_request')::uuid;
update public.service_requests set accommodation_unit_id = null
 where id = current_setting('ps.towels_request')::uuid;
set local role ranza_app;
select app.set_request_context('d9000002-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid) $$,
  'RZM02', null,
  'MT-S6-07: a request with no room is raised only once the desk names one');

select lives_ok(
  $$ select app.escalate_service_request_to_maintenance(
       current_setting('ps.towels_request')::uuid, 'can_wait',
       'd9c00001-0000-4000-8000-000000000001') $$,
  'MT-S6-07: and a request whose first work order was cancelled can be raised again');

-- A room issue, raised by whoever turns the room.
select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select lives_ok(
  $$ select set_config('ps.room_issue',
       app.report_room_issue_to_maintenance(
         'd9c00005-0000-4000-8000-000000000001', '  Wardrobe door off its hinge ',
         null, 'can_wait')::text, true) $$,
  'MT-S6-08: a housekeeper raises what they found in a room');

set local role none;
select results_eq(
  $$ select source_type, accommodation_unit_id::text, title, reported_by::text,
            source_service_request_id is null
       from public.maintenance_requests
      where id = current_setting('ps.room_issue')::uuid $$,
  $$ values ('housekeeping'::text, 'd9c00005-0000-4000-8000-000000000001'::text,
             'Wardrobe door off its hinge'::text,
             'd9000003-0000-4000-8000-000000000001'::text, true) $$,
  'MT-S6-09: the work order says it came from housekeeping, trimmed, and who reported it');
set local role ranza_app;

select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.report_room_issue_to_maintenance(
       'd9c00004-0000-4000-8000-000000000001', 'Tap drips') $$,
  '42501', null,
  'MT-S6-10: a Property that does not keep maintenance takes no room issue');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select throws_ok(
  $$ select app.report_room_issue_to_maintenance(
       'd9c00005-0000-4000-8000-000000000001', 'Tap drips') $$,
  '42501', null,
  'MT-S6-10: nor from another Organization');

-- Who is told apart on the request role's grants.
select is(
  (select array_agg(column_name::text order by column_name)
     from information_schema.column_privileges
    where grantee = 'ranza_app' and table_name = 'maintenance_requests'
      and privilege_type = 'INSERT'
      and column_name in ('source_type', 'source_service_request_id',
                          'scheduled_due_date', 'vendor_id', 'reported_by')),
  null::text[],
  'MT-S6-11: no request role can write where a work order came from, its plan, its reporter or its vendor on the way in');

-- Vendors.
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
select lives_ok(
  $$ insert into public.maintenance_vendors
       (organization_id, property_id, name, trade, phone, email)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             '  Atlas Plumbing ', 'Plumbing', '+905550001122', ' Atlas@Example.Test ') $$,
  'MT-S6-12: a manager adds a vendor');

select results_eq(
  $$ select name, email, trade from public.maintenance_vendors $$,
  $$ values ('Atlas Plumbing'::text, 'atlas@example.test'::text, 'Plumbing'::text) $$,
  'MT-S6-12: kept trimmed, with the address in the form it will be written to');

select throws_ok(
  $$ insert into public.maintenance_vendors (organization_id, property_id, name)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Atlas Plumbing') $$,
  '23505', null,
  'MT-S6-13: a Property has one vendor of a name');

select throws_ok(
  $$ insert into public.maintenance_vendors (organization_id, property_id, name, email)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'No Address', 'nope') $$,
  '23514', null,
  'MT-S6-13: and an email that is not an address is refused');

select app.set_request_context('d9000002-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.maintenance_vendors (organization_id, property_id, name)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Desk Vendor') $$,
  '42501', null,
  'MT-S6-14: the desk, which does not manage maintenance, cannot add a vendor');

select is(
  (select count(*)::int from public.maintenance_vendors), 0,
  'MT-S6-14: nor read the list');

select app.set_request_context('d9000003-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.maintenance_vendors), 0,
  'MT-S6-14: nor can a housekeeper');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select lives_ok(
  $$ insert into public.maintenance_vendors (organization_id, property_id, name)
     values ('d9a00002-0000-4000-8000-000000000001',
             'd9b00003-0000-4000-8000-000000000001', 'Elsewhere Electrics') $$,
  'MT-S6-15: another Organization''s manager keeps their own vendors');
select is(
  (select count(*)::int from public.maintenance_vendors), 1,
  'MT-S6-15: and reads only theirs');

-- Picking a vendor on a work order.
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
select lives_ok(
  $$ update public.maintenance_requests
        set vendor_id = (select id from public.maintenance_vendors where name = 'Atlas Plumbing')
      where id = current_setting('ps.room_issue')::uuid $$,
  'MT-S6-16: the manager sends a work order to a vendor');
select results_eq(
  $$ select vendor, vendor_id is not null from public.maintenance_requests
      where id = current_setting('ps.room_issue')::uuid $$,
  $$ values ('Atlas Plumbing'::text, true) $$,
  'MT-S6-16: and the name the board shows follows the pick');

select lives_ok(
  $$ update public.maintenance_requests set vendor = 'Cousin Ali'
      where id = current_setting('ps.room_issue')::uuid $$,
  'MT-S6-17: a name typed instead is allowed');
select results_eq(
  $$ select vendor, vendor_id is null from public.maintenance_requests
      where id = current_setting('ps.room_issue')::uuid $$,
  $$ values ('Cousin Ali'::text, true) $$,
  'MT-S6-17: and lets go of the vendor that was picked');

set local role none;
select set_config('ps.foreign_vendor',
  (select id::text from public.maintenance_vendors where name = 'Elsewhere Electrics'), true);
set local role ranza_app;
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
select throws_ok(
  $$ update public.maintenance_requests
        set vendor_id = current_setting('ps.foreign_vendor')::uuid
      where id = current_setting('ps.room_issue')::uuid $$,
  '23503', null,
  'MT-S6-18: a vendor of another Property or Organization cannot be picked');

update public.maintenance_vendors set retired_at = clock_timestamp() - interval '9 years'
 where name = 'Atlas Plumbing';
select ok(
  (select retired_at > now() - interval '1 minute' from public.maintenance_vendors
    where name = 'Atlas Plumbing'),
  'MT-S6-19: a vendor is retired at the moment of retiring, whatever clock the caller sent');

-- Parts.
select lives_ok(
  $$ insert into public.maintenance_parts_used
       (organization_id, property_id, request_id, name, quantity, note)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             current_setting('ps.room_issue')::uuid, ' Door hinge ', 2, 'brass') $$,
  'MT-S6-20: a manager records a part fitted');
select results_eq(
  $$ select name, quantity, recorded_by::text from public.maintenance_parts_used $$,
  $$ values ('Door hinge'::text, 2, 'd9000001-0000-4000-8000-000000000001'::text) $$,
  'MT-S6-20: with the name trimmed and who recorded it stamped');

select throws_ok(
  $$ insert into public.maintenance_parts_used
       (organization_id, property_id, request_id, name, quantity)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             current_setting('ps.room_issue')::uuid, 'Screw', 0) $$,
  '23514', null,
  'MT-S6-21: a part is a quantity of at least one');

select app.set_request_context('d9000002-0000-4000-8000-000000000001');
select throws_ok(
  $$ insert into public.maintenance_parts_used
       (organization_id, property_id, request_id, name, quantity)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             current_setting('ps.room_issue')::uuid, 'Screw', 1) $$,
  '42501', null,
  'MT-S6-22: the desk cannot record a part');
select is(
  (select count(*)::int from public.maintenance_parts_used), 1,
  'MT-S6-22: but reads what was fitted');

select app.set_request_context('d9000004-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.maintenance_parts_used), 0,
  'MT-S6-22: and another Organization reads none');

select app.set_request_context('d9000001-0000-4000-8000-000000000001');
update public.maintenance_requests set status = 'cancelled', cancel_reason = 'Fixed by the guest'
 where id = current_setting('ps.room_issue')::uuid;
select throws_ok(
  $$ insert into public.maintenance_parts_used
       (organization_id, property_id, request_id, name, quantity)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001',
             current_setting('ps.room_issue')::uuid, 'Screw', 1) $$,
  'RZM03', null,
  'MT-S6-23: no part is recorded on a cancelled work order');

select throws_ok(
  $$ update public.maintenance_parts_used set quantity = 9 $$,
  '42501', null,
  'MT-S6-24: a part line is never edited');
select throws_ok(
  $$ delete from public.maintenance_parts_used $$,
  '42501', null,
  'MT-S6-24: nor deleted');

-- The owner holds every grant, so only the trigger refuses here.
set local role none;
select throws_ok(
  $$ update public.maintenance_parts_used set quantity = 9 $$,
  '42501', null,
  'MT-S6-24: a part line is never edited, by the owner either');
select throws_ok(
  $$ delete from public.maintenance_parts_used $$,
  '42501', null,
  'MT-S6-24: nor deleted, by the owner either');
select throws_ok(
  $$ delete from public.maintenance_vendors $$,
  '42501', null,
  'MT-S6-19: a vendor is never deleted, by the owner either');
set local role ranza_app;
select app.set_request_context('d9000001-0000-4000-8000-000000000001');

-- The plan raises its own work orders.
set local role none;
insert into public.maintenance_equipment
  (organization_id, property_id, name, category, accommodation_unit_id,
   service_interval_months, last_serviced_on)
values
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Boiler', 'heating', 'd9c00001-0000-4000-8000-000000000001', 6,
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 190),
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Fire panel', 'safety', 'd9c00001-0000-4000-8000-000000000001', 12,
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 20),
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Old kettle', 'kitchen', 'd9c00001-0000-4000-8000-000000000001', 1,
   app.property_today('d9b00001-0000-4000-8000-000000000001') - 100),
  ('d9a00001-0000-4000-8000-000000000001', 'd9b00001-0000-4000-8000-000000000001',
   'Unplanned lift', 'lift', 'd9c00001-0000-4000-8000-000000000001', null, null);
update public.maintenance_equipment set retired_at = now() where name = 'Old kettle';

select ok(
  has_function_privilege('ranza_worker', 'app.worker_generate_preventive_maintenance()', 'execute')
    and has_function_privilege('ranza_worker', 'app.organizations_with_preventive_maintenance_due()', 'execute')
    and not has_function_privilege('ranza_app', 'app.worker_generate_preventive_maintenance()', 'execute')
    and not has_function_privilege('ranza_app', 'app.organizations_with_preventive_maintenance_due()', 'execute')
    and not has_function_privilege('ranza_auth', 'app.worker_generate_preventive_maintenance()', 'execute')
    and not has_function_privilege('ranza_app', 'app.preventive_maintenance_candidates(uuid)', 'execute')
    and not has_function_privilege('ranza_worker', 'app.preventive_maintenance_candidates(uuid)', 'execute'),
  'MT-S6-30: only the worker plans maintenance, and only through its two functions');

-- The worker acts as nobody, and has no Organization until it is scoped to one:
-- the earlier assertions set both for the whole transaction, so clear them.
select set_config('app.user_id', '', true), set_config('app.worker_organization_id', '', true);
set local role ranza_worker;
select throws_ok(
  $$ select app.worker_generate_preventive_maintenance() $$,
  '42501', null,
  'MT-S6-31: with no Organization context the worker plans nothing');

select ok(
  (select count(*) from app.organizations_with_preventive_maintenance_due()) >= 1
    and exists (select 1 from app.organizations_with_preventive_maintenance_due()
                 where organization_id = 'd9a00001-0000-4000-8000-000000000001'),
  'MT-S6-32: the worker learns which Organization has a service to plan');

select app.set_worker_context('d9a00002-0000-4000-8000-000000000001', 'preventive-test');
select is(
  app.worker_generate_preventive_maintenance(), 0,
  'MT-S6-33: scoped to another Organization, it raises nothing of the first''s');

select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'preventive-test');
select is(
  app.worker_generate_preventive_maintenance(), 1,
  'MT-S6-34: it raises one work order, for the boiler alone: not the panel not yet due, not the retired kettle, not the item with no plan');

select is(
  app.worker_generate_preventive_maintenance(), 0,
  'MT-S6-35: and a second pass raises none');

set local role none;
select results_eq(
  $$ select request.source_type, request.kind, request.priority, request.status,
            request.reported_by is null, equipment.name,
            request.scheduled_due_date - app.property_today(request.property_id)
       from public.maintenance_requests as request
       join public.maintenance_equipment as equipment on equipment.id = request.equipment_id
      where request.source_type = 'preventive'
        and request.organization_id = 'd9a00001-0000-4000-8000-000000000001' $$,
  $$ select 'preventive'::text, 'service'::text, 'this_week'::text, 'new'::text,
            true, 'Boiler'::text,
            ((app.property_today('d9b00001-0000-4000-8000-000000000001') - 190
              + interval '6 months')::date
             - app.property_today('d9b00001-0000-4000-8000-000000000001')) $$,
  'MT-S6-36: it is a service work order with no reporter, whose due date is when the plan said');

-- A work order cancelled for the day the plan named is not raised again for it.
set local role ranza_app;
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
update public.maintenance_requests set status = 'cancelled', cancel_reason = 'Contractor on holiday'
 where source_type = 'preventive' and organization_id = 'd9a00001-0000-4000-8000-000000000001';
select set_config('app.user_id', '', true);
set local role ranza_worker;
select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'preventive-test');
select is(
  app.worker_generate_preventive_maintenance(), 0,
  'MT-S6-36: a plan''s work order that was cancelled is not raised again for the same due date');
set local role ranza_app;
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
update public.maintenance_requests set status = 'new', cancel_reason = null
 where source_type = 'preventive' and organization_id = 'd9a00001-0000-4000-8000-000000000001';

-- Finish the service: the plan moves on and nothing more is raised for now.
set local role ranza_app;
select app.set_request_context('d9000001-0000-4000-8000-000000000001');
update public.maintenance_requests
   set assignee_id = 'd9000001-0000-4000-8000-000000000001'
 where source_type = 'preventive' and organization_id = 'd9a00001-0000-4000-8000-000000000001';
update public.maintenance_requests set status = 'done'
 where source_type = 'preventive' and organization_id = 'd9a00001-0000-4000-8000-000000000001';
select set_config('app.user_id', '', true);
set local role ranza_worker;
select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'preventive-test');
select is(
  app.worker_generate_preventive_maintenance(), 0,
  'MT-S6-37: once the service is done the next one is half a year away and is not raised');

-- Nothing is due now, which is where the worker's own check and the work
-- order's reporter trigger part company: the trigger only speaks when there is
-- something to insert.
select set_config('app.worker_organization_id', '', true);
select throws_ok(
  $$ select app.worker_generate_preventive_maintenance() $$,
  '42501', null,
  'MT-S6-40: with nothing due, a worker that is scoped to no Organization is still refused and not told zero');

-- A reporter is only ever missing on work the plan raised.
set local role none;
select throws_ok(
  $$ update public.maintenance_requests set reported_by = null
      where source_type = 'guest_service' $$,
  '23514', null,
  'MT-S6-38: a work order a person raised always names who');

select app.set_worker_context('d9a00001-0000-4000-8000-000000000001', 'preventive-test');
select throws_ok(
  $$ insert into public.maintenance_requests
       (organization_id, property_id, title, accommodation_unit_id)
     values ('d9a00001-0000-4000-8000-000000000001',
             'd9b00001-0000-4000-8000-000000000001', 'Posing as the plan',
             'd9c00001-0000-4000-8000-000000000001') $$,
  '42501', null,
  'MT-S6-39: and nothing but the plan''s own work order is raised without a person, even inside the worker''s context');

-- The history is the table's own and not only a missing grant: the owner has
-- every grant, so only the trigger refuses.
set local role none;

select throws_ok(
  $$ update public.announcement_acknowledgments set acknowledged_at = now() $$,
  '42501', null,
  'PS-S1-47: an acknowledgment is never rewritten, by the owner either');
select throws_ok(
  $$ delete from public.announcement_acknowledgments $$,
  '42501', null,
  'PS-S1-47: nor deleted');
select throws_ok(
  $$ delete from public.property_announcements $$,
  '42501', null,
  'PS-S1-45: an announcement is never deleted, by the owner either');
select throws_ok(
  $$ delete from public.attendance_leave_requests $$,
  '42501', null,
  'PS-S2-14: a leave request is never deleted, by the owner either');
select throws_ok(
  $$ update public.attendance_leave_requests set reason = 'rewritten'
      where status = 'declined' $$,
  '42501', null,
  'PS-S2-14: and one that is decided is never changed again');

select * from finish();
rollback;
