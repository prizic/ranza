-- The Turkey Regional Capability Pack: KBS, GIB fiscal documents and KVKK
-- (ADR 0083, TR-*). "A Property outside Turkey cannot reach a row of it, and a
-- fiscal record is never rewritten."
--
-- Every assertion carries the id of the edge-case row it proves
-- (docs/features/turkey-pack/edge-cases.csv). Written after the migrations
-- 20260916023500 to 20260916023700, and then each boundary named below was
-- broken, in a rolled-back copy of this file, to see it go red. The line
-- marked SABOTAGE-POINT is where a break is applied: after the fixtures and
-- before the first thing the application role does. The runs are recorded in
-- the ADR.
--
--   a  the turkey_pack capability check removed from tr_kbs_save_settings
--        TR-S4-02: a Property without the capability saves no KBS configuration
--   b  the compliance.kbs check removed from tr_kbs_record_dispatch
--        TR-S4-01: the front desk reports nothing
--   c  tr_kbs_dispatches_guard_trg dropped
--        TR-S1-12: a report is never rewritten or deleted
--   d  the idempotency lookup removed from tr_kbs_record_dispatch
--        TR-S1-09: the same key is the same report
--   e  the masking removed from tr_kbs_record_dispatch (the number stored whole)
--        TR-S1-08: the ledger holds no full identity number
--   f  tr_gib_documents_guard_trg dropped
--        TR-S2-08: a fiscal document is never changed or deleted
--   g  the totals check removed from tr_gib_issue_document
--        TR-S2-05: a document's totals are the Folio's
--   h  tr_gib_series_guard_trg dropped
--        TR-S2-11: a series counts forward by one and keeps its issuer
--   i  tr_gib_documents_one_live_per_folio_idx dropped
--        TR-S2-04: one live fiscal document per Folio
--   j  the legal-hold branch removed from tr_kvkk_resolve_request
--        TR-S3-04: a Guest under a legal hold is not erased
--   k  the anonymize_guest call replaced by a bare update in tr_kvkk_resolve_request
--        TR-S3-05: one erasure truth
--   l  compliance.gib relaxed to compliance.view in tr_gib_documents_read
--        TR-S2-14: a document is read by compliance.gib, not by compliance.view
--   m  the organization clause removed from tr_kvkk_requests_read
--        TR-S3-08: another Organization reads no request
--
-- Results (red counts, against the lane database): a 8, b 1, c 4, d aborts the
-- suite at TR-S1-09 on the unique key, which is the second defence, e 3, f 8,
-- g 9, h 4, i 4, j aborts at TR-S3-04 because anonymize_guest refuses a legal
-- hold itself, k 7, l 1, m none.
--
-- m is the finding: the organization clause of the request policy is
-- subsumed by has_organization_permission, which is asked about the row's own
-- Organization. The two never diverge, so the clause is untested and stays so
-- that a change to that helper cannot widen the read unseen. Opening the whole
-- policy (using (true)) goes red on TR-S3-08.
begin;
select plan(167);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('c7a00001-0000-4000-8000-000000000001', 'tr-manager@example.test'),
  ('c7a00001-0000-4000-8000-000000000002', 'tr-desk@example.test'),
  ('c7a00001-0000-4000-8000-000000000003', 'tr-kbs-desk@example.test'),
  ('c7a00001-0000-4000-8000-000000000004', 'tr-viewer@example.test'),
  ('c7a00001-0000-4000-8000-000000000005', 'tr-other-manager@example.test'),
  ('c7a00001-0000-4000-8000-000000000006', 'tr-unentitled-manager@example.test'),
  ('c7a00001-0000-4000-8000-000000000007', 'tr-scoped-manager@example.test'),
  ('c7a00001-0000-4000-8000-000000000008', 'tr-gib-clerk@example.test');

insert into public.organizations (id, name, status) values
  ('c7aa0000-0000-4000-8000-000000000001', 'Turkey Organization', 'active'),
  ('c7aa0000-0000-4000-8000-000000000002', 'Other Turkey Organization', 'active'),
  ('c7aa0000-0000-4000-8000-000000000003', 'Unentitled Organization', 'active');

insert into public.subscriptions (organization_id, status) values
  ('c7aa0000-0000-4000-8000-000000000001', 'active'),
  ('c7aa0000-0000-4000-8000-000000000002', 'active'),
  ('c7aa0000-0000-4000-8000-000000000003', 'active');

-- Organization three holds the capability on its Property but never bought the
-- entitlement: gate two alone is what keeps it out.
insert into public.entitlements (organization_id, module_key, status) values
  ('c7aa0000-0000-4000-8000-000000000001', 'turkey_pack', 'active'),
  ('c7aa0000-0000-4000-8000-000000000001', 'front_office', 'active'),
  ('c7aa0000-0000-4000-8000-000000000001', 'billing_folios', 'active'),
  ('c7aa0000-0000-4000-8000-000000000002', 'turkey_pack', 'active'),
  ('c7aa0000-0000-4000-8000-000000000003', 'front_office', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'Galata Hotel', 'TRY'),
  ('c7bb0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'Kadikoy Hotel', 'EUR'),
  ('c7bb0000-0000-4000-8000-000000000003', 'c7aa0000-0000-4000-8000-000000000001', 'Berlin Hotel', 'TRY'),
  ('c7bb0000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000002', 'Other Hotel', 'TRY'),
  ('c7bb0000-0000-4000-8000-000000000005', 'c7aa0000-0000-4000-8000-000000000003', 'Unentitled Hotel', 'TRY');

-- Berlin Hotel is the Organization's Property outside Turkey: it has everything
-- but the pack.
insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'turkey_pack', true),
  ('c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'front_desk', true),
  ('c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'finance', true),
  ('c7bb0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'turkey_pack', true),
  ('c7bb0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'front_desk', true),
  ('c7bb0000-0000-4000-8000-000000000003', 'c7aa0000-0000-4000-8000-000000000001', 'front_desk', true),
  ('c7bb0000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000002', 'turkey_pack', true),
  ('c7bb0000-0000-4000-8000-000000000005', 'c7aa0000-0000-4000-8000-000000000003', 'turkey_pack', true);

insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
  ('c7aa0000-0000-4000-8000-000000000001', 'kbs_desk', 'c7aa0000-0000-4000-8000-000000000001', 'KBS desk',
   array['compliance.kbs']),
  ('c7aa0000-0000-4000-8000-000000000001', 'compliance_viewer', 'c7aa0000-0000-4000-8000-000000000001', 'Compliance viewer',
   array['compliance.view']),
  ('c7aa0000-0000-4000-8000-000000000001', 'gib_clerk', 'c7aa0000-0000-4000-8000-000000000001', 'GIB clerk',
   array['compliance.gib']);

insert into public.organization_memberships (organization_id, user_id, role, role_scope_id, access_scope) values
  ('c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000001', 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000002', 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000003', 'kbs_desk', 'c7aa0000-0000-4000-8000-000000000001', 'organization_wide'),
  ('c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000004', 'compliance_viewer', 'c7aa0000-0000-4000-8000-000000000001', 'organization_wide'),
  ('c7aa0000-0000-4000-8000-000000000002', 'c7a00001-0000-4000-8000-000000000005', 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c7aa0000-0000-4000-8000-000000000003', 'c7a00001-0000-4000-8000-000000000006', 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000007', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000008', 'gib_clerk', 'c7aa0000-0000-4000-8000-000000000001', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('c7bb0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'c7a00001-0000-4000-8000-000000000007');

insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('c7cc0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'R101', 'room', 2),
  ('c7cc0000-0000-4000-8000-000000000002', 'c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'R102', 'room', 2),
  ('c7cc0000-0000-4000-8000-000000000003', 'c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'R103', 'room', 2),
  ('c7cc0000-0000-4000-8000-000000000004', 'c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'R104', 'room', 2),
  ('c7cc0000-0000-4000-8000-000000000005', 'c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'R105', 'room', 2),
  ('c7cc0000-0000-4000-8000-000000000006', 'c7bb0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'K201', 'room', 2);

insert into public.guests (id, organization_id, full_name, legal_hold, legal_hold_reason) values
  ('c7dd0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'Ayse Yilmaz', false, null),
  ('c7dd0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'John Peter Smith', false, null),
  ('c7dd0000-0000-4000-8000-000000000003', 'c7aa0000-0000-4000-8000-000000000001', 'Belgesiz Misafir', false, null),
  ('c7dd0000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000001', 'Mehmet Demir', false, null),
  ('c7dd0000-0000-4000-8000-000000000005', 'c7aa0000-0000-4000-8000-000000000001', 'Silinecek Kisi', false, null),
  ('c7dd0000-0000-4000-8000-000000000006', 'c7aa0000-0000-4000-8000-000000000001', 'Tutulan Kisi', true, 'Tax audit in progress'),
  ('c7dd0000-0000-4000-8000-000000000007', 'c7aa0000-0000-4000-8000-000000000001', 'Acik Folyolu', false, null),
  ('c7dd0000-0000-4000-8000-000000000008', 'c7aa0000-0000-4000-8000-000000000001', 'Euro Misafir', false, null),
  ('c7dd0000-0000-4000-8000-000000000009', 'c7aa0000-0000-4000-8000-000000000002', 'Other Organization Guest', false, null);

insert into public.guest_particulars
  (guest_id, organization_id, date_of_birth, nationality, document_type, document_number) values
  ('c7dd0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', '1990-04-12', 'TR', 'tc_kimlik', '10000000146'),
  ('c7dd0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', '1985-11-02', 'GB', 'passport', 'U1234567'),
  ('c7dd0000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000001', '1979-01-30', 'TR', 'tc_kimlik', '11111111110'),
  ('c7dd0000-0000-4000-8000-000000000005', 'c7aa0000-0000-4000-8000-000000000001', '1995-06-06', 'TR', 'tc_kimlik', '10000000146');

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on) values
  ('c7ee0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000001', 'c7dd0000-0000-4000-8000-000000000001', 'guest', 'checked_in', app.property_today('c7bb0000-0000-4000-8000-000000000001'), app.property_today('c7bb0000-0000-4000-8000-000000000001') + 3),
  ('c7ee0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000002', 'c7dd0000-0000-4000-8000-000000000002', 'guest', 'checked_in', app.property_today('c7bb0000-0000-4000-8000-000000000001'), app.property_today('c7bb0000-0000-4000-8000-000000000001') + 2),
  ('c7ee0000-0000-4000-8000-000000000003', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000003', 'c7dd0000-0000-4000-8000-000000000003', 'guest', 'checked_in', app.property_today('c7bb0000-0000-4000-8000-000000000001'), app.property_today('c7bb0000-0000-4000-8000-000000000001') + 2),
  ('c7ee0000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000004', 'c7dd0000-0000-4000-8000-000000000004', 'guest', 'checked_out', app.property_today('c7bb0000-0000-4000-8000-000000000001') - 4, app.property_today('c7bb0000-0000-4000-8000-000000000001') - 1),
  ('c7ee0000-0000-4000-8000-000000000005', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000005', 'c7dd0000-0000-4000-8000-000000000007', 'guest', 'checked_out', app.property_today('c7bb0000-0000-4000-8000-000000000001') - 4, app.property_today('c7bb0000-0000-4000-8000-000000000001') - 1),
  ('c7ee0000-0000-4000-8000-000000000006', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000002', 'c7cc0000-0000-4000-8000-000000000006', 'c7dd0000-0000-4000-8000-000000000008', 'guest', 'checked_in', app.property_today('c7bb0000-0000-4000-8000-000000000002'), app.property_today('c7bb0000-0000-4000-8000-000000000002') + 2);

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id, user_id, stay_type, status, starts_on, ends_on) values
  ('c7ff0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000001', 'c7ee0000-0000-4000-8000-000000000001', null, 'guest', 'in_house', app.property_today('c7bb0000-0000-4000-8000-000000000001'), app.property_today('c7bb0000-0000-4000-8000-000000000001') + 3),
  ('c7ff0000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000002', 'c7ee0000-0000-4000-8000-000000000002', null, 'guest', 'in_house', app.property_today('c7bb0000-0000-4000-8000-000000000001'), app.property_today('c7bb0000-0000-4000-8000-000000000001') + 2),
  ('c7ff0000-0000-4000-8000-000000000003', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000003', 'c7ee0000-0000-4000-8000-000000000003', null, 'guest', 'in_house', app.property_today('c7bb0000-0000-4000-8000-000000000001'), app.property_today('c7bb0000-0000-4000-8000-000000000001') + 2),
  ('c7ff0000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000004', 'c7ee0000-0000-4000-8000-000000000004', null, 'guest', 'departed', app.property_today('c7bb0000-0000-4000-8000-000000000001') - 4, app.property_today('c7bb0000-0000-4000-8000-000000000001') - 1),
  ('c7ff0000-0000-4000-8000-000000000005', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7cc0000-0000-4000-8000-000000000005', 'c7ee0000-0000-4000-8000-000000000005', null, 'guest', 'departed', app.property_today('c7bb0000-0000-4000-8000-000000000001') - 4, app.property_today('c7bb0000-0000-4000-8000-000000000001') - 1),
  ('c7ff0000-0000-4000-8000-000000000006', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000002', 'c7cc0000-0000-4000-8000-000000000006', 'c7ee0000-0000-4000-8000-000000000006', null, 'guest', 'in_house', app.property_today('c7bb0000-0000-4000-8000-000000000002'), app.property_today('c7bb0000-0000-4000-8000-000000000002') + 2);

insert into public.folios (id, organization_id, property_id, stay_id, currency, status) values
  ('c7f10000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7ff0000-0000-4000-8000-000000000001', 'TRY', 'open'),
  ('c7f10000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7ff0000-0000-4000-8000-000000000002', 'TRY', 'open'),
  ('c7f10000-0000-4000-8000-000000000003', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7ff0000-0000-4000-8000-000000000005', 'TRY', 'open'),
  ('c7f10000-0000-4000-8000-000000000004', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000002', 'c7ff0000-0000-4000-8000-000000000006', 'EUR', 'open');

insert into public.property_tax_rules
  (id, organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category) values
  ('c7a10000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'KDV10', 'KDV 10%', 'vat', 1000, false, 'all'),
  ('c7a10000-0000-4000-8000-000000000002', 'c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'KONAKLAMA2', 'Konaklama Vergisi 2%', 'accommodation_tax', 200, false, 'all');

-- SABOTAGE-POINT

-- ---------------------------------------------------------------------------
-- 1. The two pure helpers
-- ---------------------------------------------------------------------------

select ok(
  app.is_vkn('1234567890') and app.is_vkn('0010010010')
  and not app.is_vkn('1234567891') and not app.is_vkn('123456789')
  and not app.is_vkn('12345678901') and not app.is_vkn('123456789A')
  and not app.is_vkn(null),
  'TR-S2-15: a tax number is ten digits whose last is derived from the first nine');

select is(
  app.tr_mask_identity('10000000146') || ' ' || app.tr_mask_identity('U1234567')
  || ' ' || app.tr_mask_identity('123') || ' ' || coalesce(app.tr_mask_identity(null), 'null'),
  '*******0146 ****4567 *** null',
  'TR-S1-01: an identity number is shown as stars and its last four, and a short one as stars only');

-- ---------------------------------------------------------------------------
-- 2. Permissions: who holds what, and what the front desk does not
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(key order by key) from public.staff_permissions where module_key = 'turkey_pack'),
  array['compliance.gib', 'compliance.kbs', 'compliance.kvkk', 'compliance.view'],
  'TR-S4-08: the pack has four permissions of its own');

select is(
  (select array_agg(perm.permission order by perm.permission)
     from public.staff_roles r cross join lateral unnest(r.permissions) as perm(permission)
    where r.organization_id is null and r.key = 'manager' and perm.permission like 'compliance.%'),
  array['compliance.gib', 'compliance.kbs', 'compliance.kvkk', 'compliance.view'],
  'TR-S4-08: the manager holds all four');

select is(
  (select count(*)::int
     from public.staff_roles r cross join lateral unnest(r.permissions) as perm(permission)
    where r.organization_id is null and r.key in ('front_desk', 'housekeeping', 'finance')
      and perm.permission like 'compliance.%'),
  0,
  'TR-S4-08: and the front desk, housekeeping and finance hold none, so no shipped role gains a page');

-- ---------------------------------------------------------------------------
-- 3. No write grant, and no write without the function
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c7a00001-0000-4000-8000-000000000001');

select throws_ok(
  $$insert into public.tr_kbs_settings (property_id, organization_id, facility_code, facility_type, endpoint_mode)
    values ('c7bb0000-0000-4000-8000-000000000001', 'c7aa0000-0000-4000-8000-000000000001', 'X', 'hotel', 'xml_export')$$,
  '42501', null,
  'TR-S4-07: even the manager inserts no KBS settings by hand');

select throws_ok(
  $$insert into public.tr_gib_series (organization_id, property_id, fiscal_year, document_kind, series_prefix, issuer_vkn, issuer_title, issuer_tax_office)
    values ('c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 2026, 'e_arsiv', 'RNZ', '1234567890', 'X', 'X')$$,
  '42501', null,
  'TR-S4-07: nor a document series');

select throws_ok(
  $$update public.tr_gib_documents set status = 'cancelled'$$,
  '42501', null,
  'TR-S4-07: nor a fiscal document');

select throws_ok(
  $$insert into public.tr_kvkk_requests (organization_id, guest_id, request_type, received_on, due_on, opened_by)
    values ('c7aa0000-0000-4000-8000-000000000001', 'c7dd0000-0000-4000-8000-000000000001', 'access', current_date, current_date + 30, 'c7a00001-0000-4000-8000-000000000001')$$,
  '42501', null,
  'TR-S4-07: nor a KVKK request');

-- ---------------------------------------------------------------------------
-- 4. The gates: capability, entitlement, reach, permission, Organization
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', 'KBS-GALATA-01', 'hotel', 'xml_export', false)$$,
  'TR-S1-03: a manager saves a Property''s KBS configuration, off to begin with');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000003', 'KBS-BERLIN', 'hotel', 'xml_export', true)$$,
  '42501', null,
  'TR-S4-02: a Property without the turkey_pack capability saves nothing');

select is_empty(
  $$select * from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000001') where false$$,
  'TR-S4-02: (the queue of a Property with the pack is readable)');

select throws_ok(
  $$select * from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000003')$$,
  '42501', null,
  'TR-S4-02: and the queue of one without it is not');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000004', 'KBS-OTHER', 'hotel', 'xml_export', true)$$,
  '42501', null,
  'TR-S4-04: another Organization''s Property is not reachable');

select app.set_request_context('c7a00001-0000-4000-8000-000000000006');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000005', 'KBS-UNENTITLED', 'hotel', 'xml_export', true)$$,
  '42501', null,
  'TR-S4-03: an Organization that never bought the entitlement is refused even with the capability on its Property');

select app.set_request_context('c7a00001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', 'KBS-DESK', 'hotel', 'xml_export', true)$$,
  '42501', null,
  'TR-S4-01: the front desk, holding no compliance permission, configures nothing');

select throws_ok(
  $$select * from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000001')$$,
  '42501', null,
  'TR-S4-01: and reads no queue');

select is_empty(
  $$select * from public.tr_kbs_settings$$,
  'TR-S4-01: and reads no settings');

select throws_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'check_in',
      repeat('a', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-front-desk')$$,
  '42501', null,
  'TR-S4-01: and reports nothing to the authorities');

select app.set_request_context('c7a00001-0000-4000-8000-000000000007');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', 'KBS-SCOPED', 'hotel', 'xml_export', true)$$,
  '42501', null,
  'TR-S4-05: a manager assigned to one Property cannot configure another');

select lives_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000002', 'KBS-KADIKOY', 'hostel', 'sandbox_http', false)$$,
  'TR-S4-05: and can configure their own');

select is(
  (select count(*)::int from public.tr_kbs_settings),
  1,
  'TR-S4-05: and read only their own Property''s settings');

select app.set_request_context('c7a00001-0000-4000-8000-000000000004');

select is(
  (select count(*)::int from public.tr_kbs_settings),
  2,
  'TR-S4-06: compliance.view reads the settings');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', 'KBS-VIEW', 'hotel', 'xml_export', true)$$,
  '42501', null,
  'TR-S4-06: and changes none');

select app.set_request_context('c7a00001-0000-4000-8000-000000000005');

select is_empty(
  $$select * from public.tr_kbs_settings$$,
  'TR-S4-04: another Organization''s manager reads none of them');

-- ---------------------------------------------------------------------------
-- 5. KBS: configuration, the queue, the identity read and the ledger
-- ---------------------------------------------------------------------------

select app.set_request_context('c7a00001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', '  ', 'hotel', 'xml_export', true)$$,
  'RZK01', null,
  'TR-S1-04: a facility code is required');

select throws_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', 'KBS-GALATA-01', 'palace', 'xml_export', true)$$,
  'RZK01', null,
  'TR-S1-04: and a facility type that is not one of the four is refused');

select throws_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'check_in', repeat('a', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-before-enabled')$$,
  'RZK04', null,
  'TR-S1-06: nothing is recorded while KBS is off at the Property');

select lives_ok(
  $$select app.tr_kbs_save_settings('c7bb0000-0000-4000-8000-000000000001', 'KBS-GALATA-01', 'hotel', 'xml_export', true)$$,
  'TR-S1-03: and turned on');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'kbs_settings.saved'
      and subject_id = 'c7bb0000-0000-4000-8000-000000000001'),
  2,
  'TR-S1-03: each save is an audit record');
set local role ranza_app;

reset role;
select is(
  (select count(*)::int from outbox.events
    where event_type = 'tr_kbs.settings_saved'
      and payload ->> 'propertyId' = 'c7bb0000-0000-4000-8000-000000000001'),
  2,
  'TR-S1-03: and an outbox event');
set local role ranza_app;

select results_eq(
  $$select out_event_kind, out_guest_name, out_document_type, out_document_masked, out_identity_valid
      from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000001')
     where out_stay_id in ('c7ff0000-0000-4000-8000-000000000001', 'c7ff0000-0000-4000-8000-000000000002', 'c7ff0000-0000-4000-8000-000000000003')
     order by out_guest_name$$,
  $$values ('check_in'::text, 'Ayse Yilmaz'::text, 'tc_kimlik'::text, '*******0146'::text, true),
           ('check_in', 'Belgesiz Misafir', null, null, false),
           ('check_in', 'John Peter Smith', 'passport', '****4567', true)$$,
  'TR-S1-05: the queue lists each in-house Guest with the identity described and never shown, and one with none as unreportable');

select is(
  (select count(*)::int from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000001') where out_event_kind = 'check_out'),
  0,
  'TR-S1-14: no check-out is owed for a Stay that was never reported in');

select throws_ok(
  $$select * from app.tr_kbs_identity_for_stay('c7ff0000-0000-4000-8000-000000000003')$$,
  'RZK02', null,
  'TR-S1-10: a Guest with no identity document cannot be reported');

select results_eq(
  $$select out_full_name, out_document_type, out_document_number, out_nationality, out_unit_name
      from app.tr_kbs_identity_for_stay('c7ff0000-0000-4000-8000-000000000001')$$,
  $$values ('Ayse Yilmaz'::text, 'tc_kimlik'::text, '10000000146'::text, 'TR'::text, 'R101'::text)$$,
  'TR-S1-07: the full number is read once, for building the report');

reset role;
select is(
  (select count(*)::int from audit.records
    where organization_id = 'c7aa0000-0000-4000-8000-000000000001' and action = 'kbs_identity.revealed' and context::text !~ '1000000'),
  1,
  'TR-S1-07: and the reading is recorded, with the kind of document and never the number');
set local role ranza_app;

select lives_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'check_in',
      repeat('a', 64), '<?xml version="1.0" encoding="UTF-8"?><KbsBildirim><KimlikNo>*******0146</KimlikNo></KbsBildirim>', 'kbs-key-stay-one-in')$$,
  'TR-S1-08: a report is recorded, pending');

select is(
  (select document_number_masked || ' ' || status || ' ' || attempt_count::text
     from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'),
  '*******0146 pending 0',
  'TR-S1-08: with the identity number masked');

select is(
  (select count(*)::int from public.tr_kbs_dispatches as d
    where row_to_json(d)::text like '%10000000146%'),
  0,
  'TR-S1-08: and the full number nowhere in the row');

reset role;
select is(
  (select count(*)::int from audit.records
    where organization_id = 'c7aa0000-0000-4000-8000-000000000001' and action in ('kbs_dispatch.recorded', 'kbs_identity.revealed') and context::text like '%10000000146%'),
  0,
  'TR-S1-08: nor in an audit record');
set local role ranza_app;

select is(
  (select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'check_in',
      repeat('a', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-stay-one-in')),
  (select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'),
  'TR-S1-09: the same key answers with the report it wrote');

select is(
  (select count(*)::int from public.tr_kbs_dispatches where stay_id = 'c7ff0000-0000-4000-8000-000000000001'),
  1,
  'TR-S1-09: and writes no second one');

select throws_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000002', 'check_in',
      repeat('b', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-stay-one-in')$$,
  'RZK05', null,
  'TR-S1-09: a key used for another report is refused');

select throws_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000003', 'check_in',
      repeat('c', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-no-document')$$,
  'RZK02', null,
  'TR-S1-10: a report of a Guest with no identity document is refused');

select throws_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'check_out',
      repeat('d', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-early-out')$$,
  'RZK06', null,
  'TR-S1-13: a check-out is not reported for a Guest still in house');

select throws_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'check_in',
      'NOT-A-HASH', '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-bad-hash')$$,
  'RZK03', null,
  'TR-S1-13: a report names the hash of its payload');

select lives_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000002', 'check_in',
      repeat('e', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-stay-two-in')$$,
  'TR-S1-13: a passport holder is reported too');

select is(
  (select count(*)::int from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000001')
    where out_stay_id in ('c7ff0000-0000-4000-8000-000000000001', 'c7ff0000-0000-4000-8000-000000000002')),
  0,
  'TR-S1-14: a reported check-in leaves the queue');

-- A departed Stay that was reported in is owed its check-out.
reset role;
insert into public.tr_kbs_dispatches
  (organization_id, property_id, stay_id, guest_id, event_kind, document_type,
   document_number_masked, payload_sha256, payload_xml, idempotency_key, created_by)
values
  ('c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001',
   'c7ff0000-0000-4000-8000-000000000004', 'c7dd0000-0000-4000-8000-000000000004',
   'check_in', 'tc_kimlik', '*******1110', repeat('f', 64),
   '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-departed-in', 'c7a00001-0000-4000-8000-000000000001');
set local role ranza_app;
select app.set_request_context('c7a00001-0000-4000-8000-000000000001');

select results_eq(
  $$select out_event_kind, out_guest_name
      from app.tr_kbs_queue('c7bb0000-0000-4000-8000-000000000001')
     where out_stay_id = 'c7ff0000-0000-4000-8000-000000000004'$$,
  $$values ('check_out'::text, 'Mehmet Demir'::text)$$,
  'TR-S1-14: a departed Guest reported in is owed a check-out');

select lives_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000004', 'check_out',
      repeat('1', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-departed-out')$$,
  'TR-S1-14: and records it');

select lives_ok(
  $$select app.tr_kbs_record_dispatch('c7ff0000-0000-4000-8000-000000000001', 'room_change',
      repeat('2', 64), '<?xml version="1.0"?><KbsBildirim/>', 'kbs-key-room-change')$$,
  'TR-S1-13: a room change is reported for a Guest in house');

-- The ledger moves along one path.
select lives_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'), 'submitted')$$,
  'TR-S1-11: a pending report is submitted');

select is(
  (select attempt_count::text || ' ' || (submitted_at is not null)::text
     from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'),
  '1 true',
  'TR-S1-11: counting the try and dating it');

select throws_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'), 'acknowledged')$$,
  'RZK03', null,
  'TR-S1-11: an acknowledgement carries the reference it was given');

select lives_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'), 'acknowledged', 'KBS-REF-0001')$$,
  'TR-S1-11: and then it is acknowledged');

select throws_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'), 'pending')$$,
  'RZK07', null,
  'TR-S1-11: an acknowledged report does not go back');

select throws_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-two-in'), 'failed')$$,
  'RZK03', null,
  'TR-S1-11: a failure says why');

select lives_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-two-in'), 'failed', null, 'connection timed out')$$,
  'TR-S1-11: and is recorded');

select lives_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-two-in'), 'pending')$$,
  'TR-S1-11: a failed report goes back to pending to be tried again');

select is(
  (select status || ' ' || attempt_count::text || ' ' || coalesce(error_message, 'none')
     from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-two-in'),
  'pending 1 none',
  'TR-S1-11: keeping the count of what was tried');

select app.set_request_context('c7a00001-0000-4000-8000-000000000003');

select lives_ok(
  $$select app.tr_kbs_mark_dispatch((select id from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-two-in'), 'submitted')$$,
  'TR-S4-01: a Staff Member holding only compliance.kbs works the ledger');

select throws_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000001', 2026, 'e_arsiv', 'RNZ', '1234567890', 'Galata Otelcilik AS', 'Beyoglu')$$,
  '42501', null,
  'TR-S4-01: and issues no fiscal series');

-- The owner's own hand cannot rewrite the ledger either.
reset role;

select throws_ok(
  $$update public.tr_kbs_dispatches set payload_xml = '<?xml version="1.0"?><X/>' where idempotency_key = 'kbs-key-stay-one-in'$$,
  '55000', null,
  'TR-S1-12: what a report said is never rewritten, even by the table owner');

select throws_ok(
  $$update public.tr_kbs_dispatches set document_number_masked = '*******9999' where idempotency_key = 'kbs-key-stay-one-in'$$,
  '55000', null,
  'TR-S1-12: nor who it was about');

select throws_ok(
  $$update public.tr_kbs_dispatches set status = 'pending' where idempotency_key = 'kbs-key-stay-one-in'$$,
  '55000', null,
  'TR-S1-12: nor an acknowledged report moved back');

select throws_ok(
  $$delete from public.tr_kbs_dispatches where idempotency_key = 'kbs-key-stay-one-in'$$,
  '55000', null,
  'TR-S1-12: and a report is never deleted');

select throws_ok(
  $$truncate public.tr_kbs_dispatches$$,
  '55000', null,
  'TR-S1-12: nor the ledger emptied');

-- ---------------------------------------------------------------------------
-- 6. GIB: series, the Folio as an invoice, issue, cancel
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c7a00001-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000001', extract(year from now() at time zone 'Europe/Istanbul')::int, 'e_arsiv', 'rnz', '1234567890', 'Galata Otelcilik AS', 'Beyoglu VD')$$,
  'TR-S2-01: a manager opens a series, its prefix upper-cased');

select is(
  (select series_prefix || ' ' || last_sequence::text from public.tr_gib_series limit 1),
  'RNZ 0',
  'TR-S2-01: counting from nothing');

select throws_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000001', 2026, 'e_arsiv', 'RNZ', '1234567891', 'Galata Otelcilik AS', 'Beyoglu VD')$$,
  'RZF01', null,
  'TR-S2-01: an issuer tax number that fails its checksum is refused');

select throws_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000001', 2026, 'e_arsiv', 'AB', '1234567890', 'Galata Otelcilik AS', 'Beyoglu VD')$$,
  'RZF01', null,
  'TR-S2-01: and so is a prefix of two characters');

select lives_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000001', extract(year from now() at time zone 'Europe/Istanbul')::int, 'e_fatura', 'FTR', '1234567890', 'Galata Otelcilik AS', 'Beyoglu VD')$$,
  'TR-S2-01: an e-Fatura series is a series of its own');

select lives_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000002', extract(year from now() at time zone 'Europe/Istanbul')::int, 'e_arsiv', 'KDK', '1234567890', 'Kadikoy Otelcilik AS', 'Kadikoy VD')$$,
  'TR-S2-01: and so is another Property''s');

-- Post the Folio's lines. 100000 of room with 10% KDV, 5000 of breakfast with
-- 10% KDV, 20000 with the 2% accommodation tax, a discount, a payment and a
-- charge that is posted and reversed.
select lives_ok(
  $$select app.post_taxed_charge('c7f10000-0000-4000-8000-000000000001', 'Room, 3 nights', 100000, 'c7a10000-0000-4000-8000-000000000001', null, 'tr-post-room'),
           app.post_taxed_charge('c7f10000-0000-4000-8000-000000000001', 'Breakfast', 5000, 'c7a10000-0000-4000-8000-000000000001', null, 'tr-post-breakfast'),
           app.post_taxed_charge('c7f10000-0000-4000-8000-000000000001', 'Accommodation', 20000, 'c7a10000-0000-4000-8000-000000000002', null, 'tr-post-city'),
           app.post_taxed_charge('c7f10000-0000-4000-8000-000000000001', 'Posted by mistake', 7000, 'c7a10000-0000-4000-8000-000000000001', null, 'tr-post-mistake')$$,
  'TR-S2-02: a Folio is charged with taxed lines');

select lives_ok(
  $$insert into public.folio_lines (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    select l.organization_id, l.property_id, l.folio_id, 'reversal', 'Undo ' || l.line_type, -l.amount_minor, l.id
      from public.folio_lines as l
     where l.parent_line_id = (select id from public.folio_lines where description = 'Posted by mistake' and line_type = 'charge')$$,
  'TR-S2-02: one is reversed, its tax first');

select lives_ok(
  $$insert into public.folio_lines (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    select organization_id, property_id, folio_id, 'reversal', 'Reversal', -amount_minor, id
      from public.folio_lines where description = 'Posted by mistake' and line_type = 'charge'$$,
  'TR-S2-02: and then the charge');

select lives_ok(
  $$select app.post_folio_adjustment('c7f10000-0000-4000-8000-000000000001', 'discount', 2000, 'Loyalty discount', null, 'tr-post-discount')$$,
  'TR-S2-02: a discount is taken');

select lives_ok(
  $$insert into public.folio_lines (organization_id, property_id, folio_id, line_type, description, amount_minor, payment_method)
    values ('c7aa0000-0000-4000-8000-000000000001', 'c7bb0000-0000-4000-8000-000000000001', 'c7f10000-0000-4000-8000-000000000001', 'payment', 'Cash', -50000, 'cash')$$,
  'TR-S2-02: and a payment is made');

select results_eq(
  $$select out_subtotal_minor, out_tax_minor, out_currency, out_guest_name
      from app.tr_gib_folio_header('c7f10000-0000-4000-8000-000000000001')$$,
  $$values (123000::bigint, 10900::bigint, 'TRY'::text, 'Ayse Yilmaz'::text)$$,
  'TR-S2-02: an invoice bills the charges less the discount, with their tax, and neither a payment nor what was reversed');

select results_eq(
  $$select out_row_kind, out_amount_minor, coalesce(out_tax_code, '')
      from app.tr_gib_folio_lines('c7f10000-0000-4000-8000-000000000001')
     order by out_row_kind, out_amount_minor$$,
  $$values ('allowance'::text, -2000::bigint, ''::text),
           ('charge', 5000, ''), ('charge', 20000, ''), ('charge', 100000, ''),
           ('tax', 400, 'KONAKLAMA2'), ('tax', 500, 'KDV10'), ('tax', 10000, 'KDV10')$$,
  'TR-S2-02: line by line, with the tax on each');

select is(
  (select out_currency from app.tr_gib_folio_header('c7f10000-0000-4000-8000-000000000004')),
  'EUR',
  'TR-S2-12: a Folio in euros is read for an invoice as euros, so the refusal to issue it is the function''s own');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001', current_date + 40, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-wrong-date')$$,
  'RZF04', null,
  'TR-S2-07: a document is dated today at the Property');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'KDK'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-wrong-series')$$,
  'RZF02', null,
  'TR-S2-07: a Folio is numbered from its own Property''s series');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 130000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-wrong-total')$$,
  'RZF06', null,
  'TR-S2-05: a document whose totals are not the Folio''s is refused');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000147', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-bad-tckn')$$,
  'RZF09', null,
  'TR-S2-06: a buyer''s T.C. kimlik number that fails its checksum is refused');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'FTR'),
      'Galata Gida AS', null, 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-no-vkn')$$,
  'RZF09', null,
  'TR-S2-06: an e-Fatura needs the buyer''s company tax number');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>RNZ2026000000001</ID></Invoice>', 'tr-issue-no-placeholder')$$,
  'RZF01', null,
  'TR-S2-03: the XML names its number by the placeholder, which the database fills');

select app.set_request_context('c7a00001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-front-desk')$$,
  '42501', null,
  'TR-S4-01: the front desk issues no fiscal document');

select app.set_request_context('c7a00001-0000-4000-8000-000000000008');

select lives_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000001',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>', 'tr-issue-first')$$,
  'TR-S2-03: a Staff Member holding compliance.gib issues the Folio''s document');

select is(
  (select document_number from public.tr_gib_documents where idempotency_key = 'tr-issue-first'),
  'RNZ' || extract(year from now() at time zone 'Europe/Istanbul')::int::text || '000000001',
  'TR-S2-03: its number is the prefix, the year and nine digits');

select is(
  (select char_length(document_number) from public.tr_gib_documents where idempotency_key = 'tr-issue-first'),
  16,
  'TR-S2-03: sixteen characters');

select is(
  (select ubl_tr_xml from public.tr_gib_documents where idempotency_key = 'tr-issue-first'),
  '<Invoice><ID>RNZ' || extract(year from now() at time zone 'Europe/Istanbul')::int::text || '000000001</ID><UUID>c7e70000-0000-4000-8000-000000000001</UUID></Invoice>',
  'TR-S2-03: the database filled the number into the XML');

select is(
  (select xml_sha256 = encode(sha256(convert_to(ubl_tr_xml, 'UTF8')), 'hex')
     from public.tr_gib_documents where idempotency_key = 'tr-issue-first'),
  true,
  'TR-S2-03: and hashed what it stored');

select results_eq(
  $$select subtotal_minor, tax_minor, total_minor, status, buyer_tax_id
      from public.tr_gib_documents where idempotency_key = 'tr-issue-first'$$,
  $$values (123000::bigint, 10900::bigint, 133900::bigint, 'issued'::text, '10000000146'::text)$$,
  'TR-S2-03: its amounts are the Folio''s, in minor units');

select is(
  (select count(*)::int from public.tr_gib_document_events e
     join public.tr_gib_documents d on d.id = e.document_id
    where d.idempotency_key = 'tr-issue-first' and e.event_kind = 'issued'),
  1,
  'TR-S2-03: the issue is an event');

reset role;
select is(
  (select count(*)::int from audit.records
    where organization_id = 'c7aa0000-0000-4000-8000-000000000001' and action = 'gib_document.issued' and context ->> 'totalMinor' = '133900')
  + (select count(*)::int from outbox.events
      where organization_id = 'c7aa0000-0000-4000-8000-000000000001' and event_type = 'tr_gib.document_issued' and payload ->> 'totalMinor' = '133900'),
  2,
  'TR-S2-03: an audit record and an outbox event');
set local role ranza_app;

select is(
  (select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000002',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000002</UUID></Invoice>', 'tr-issue-first')),
  (select id from public.tr_gib_documents where idempotency_key = 'tr-issue-first'),
  'TR-S2-10: the same key answers with the document it wrote, and takes no number');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000002',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Someone', null, null,
      'c7e70000-0000-4000-8000-000000000003',
      (now() at time zone 'Europe/Istanbul')::date, 1, 0,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000003</UUID></Invoice>', 'tr-issue-first')$$,
  'RZF05', null,
  'TR-S2-10: a key used for another Folio is refused');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Ayse Yilmaz', '10000000146', 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000004',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000004</UUID></Invoice>', 'tr-issue-twice')$$,
  'RZF10', null,
  'TR-S2-04: a Folio holds one live fiscal document');

select is(
  (select last_sequence from public.tr_gib_series where series_prefix = 'RNZ'),
  1,
  'TR-S2-04: and the refusal did not spend a number');

select throws_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000004',
      (select id from public.tr_gib_series where series_prefix = 'KDK'),
      'Euro Misafir', null, null,
      'c7e70000-0000-4000-8000-000000000005',
      (now() at time zone 'Europe/Istanbul')::date, 1, 0,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000005</UUID></Invoice>', 'tr-issue-euro')$$,
  'RZF08', null,
  'TR-S2-12: a Folio in euros is not issued a Turkish fiscal document');

-- Cancel, and the number stays.
select throws_ok(
  $$select app.tr_gib_cancel_document((select id from public.tr_gib_documents where idempotency_key = 'tr-issue-first'), 'x')$$,
  'RZF01', null,
  'TR-S2-09: a cancellation says why');

select lives_ok(
  $$select app.tr_gib_record_submission((select id from public.tr_gib_documents where idempotency_key = 'tr-issue-first'), 'submitted', 'GIB-PORTAL-77')$$,
  'TR-S2-13: a document is recorded as sent to GIB');

select lives_ok(
  $$select app.tr_gib_cancel_document((select id from public.tr_gib_documents where idempotency_key = 'tr-issue-first'), 'Guest asked for the company name on the invoice')$$,
  'TR-S2-09: and cancelled, with the reason');

select results_eq(
  $$select status, cancel_reason, document_number, total_minor
      from public.tr_gib_documents where idempotency_key = 'tr-issue-first'$$,
  $$values ('cancelled'::text, 'Guest asked for the company name on the invoice'::text,
            'RNZ' || extract(year from now() at time zone 'Europe/Istanbul')::int::text || '000000001', 133900::bigint)$$,
  'TR-S2-09: a cancelled document keeps its number and its amounts');

select is(
  (select string_agg(event_kind, ',' order by created_at, event_kind)
     from public.tr_gib_document_events e join public.tr_gib_documents d on d.id = e.document_id
    where d.idempotency_key = 'tr-issue-first'),
  'cancelled,issued,submitted',
  'TR-S2-09: with its three events beside it');

select throws_ok(
  $$select app.tr_gib_cancel_document((select id from public.tr_gib_documents where idempotency_key = 'tr-issue-first'), 'Cancelled twice over')$$,
  'RZF11', null,
  'TR-S2-09: it is cancelled once');

select throws_ok(
  $$select app.tr_gib_record_submission((select id from public.tr_gib_documents where idempotency_key = 'tr-issue-first'), 'accepted')$$,
  'RZF11', null,
  'TR-S2-13: and a cancelled document is not accepted afterwards');

select lives_ok(
  $$select app.tr_gib_issue_document('c7f10000-0000-4000-8000-000000000001',
      (select id from public.tr_gib_series where series_prefix = 'RNZ'),
      'Galata Gida AS', null, 'Beyoglu',
      'c7e70000-0000-4000-8000-000000000006',
      (now() at time zone 'Europe/Istanbul')::date, 123000, 10900,
      '<Invoice><ID>@@DOCUMENT_NUMBER@@</ID><UUID>c7e70000-0000-4000-8000-000000000006</UUID></Invoice>', 'tr-issue-second')$$,
  'TR-S2-04: once cancelled, the Folio is issued another');

select is(
  (select right(document_number, 9) from public.tr_gib_documents where idempotency_key = 'tr-issue-second'),
  '000000002',
  'TR-S2-04: which takes the next number: the cancelled one is not reused and nothing is skipped');

select is(
  (select count(*)::int from public.tr_gib_documents),
  2,
  'TR-S2-04: and both are on the record');

-- Read gates for the fiscal record.
select app.set_request_context('c7a00001-0000-4000-8000-000000000004');

select is(
  (select count(*)::int from public.tr_gib_series),
  3,
  'TR-S2-14: compliance.view reads the series');

select is_empty(
  $$select * from public.tr_gib_documents$$,
  'TR-S2-14: but not a document, which carries a buyer''s tax number: that is compliance.gib');

select app.set_request_context('c7a00001-0000-4000-8000-000000000005');

select is_empty(
  $$select * from public.tr_gib_documents union all select id, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null from public.tr_gib_series where false$$,
  'TR-S2-14: another Organization reads no document');

select is_empty(
  $$select * from public.tr_gib_series$$,
  'TR-S2-14: nor a series');

-- The fiscal record, by the owner's own hand.
reset role;

select throws_ok(
  $$update public.tr_gib_documents set total_minor = 1, subtotal_minor = 1, tax_minor = 0 where idempotency_key = 'tr-issue-second'$$,
  '55000', null,
  'TR-S2-08: a document''s amounts are never changed, even by the table owner');

select throws_ok(
  $$update public.tr_gib_documents set ubl_tr_xml = '<Invoice/>' where idempotency_key = 'tr-issue-second'$$,
  '55000', null,
  'TR-S2-08: nor its XML');

select throws_ok(
  $$update public.tr_gib_documents set document_number = 'RNZ2026000000099' where idempotency_key = 'tr-issue-second'$$,
  '55000', null,
  'TR-S2-08: nor its number');

select throws_ok(
  $$update public.tr_gib_documents set ettn = 'c7e70000-0000-4000-8000-0000000000ff' where idempotency_key = 'tr-issue-second'$$,
  '55000', null,
  'TR-S2-08: nor its ETTN');

select throws_ok(
  $$update public.tr_gib_documents set buyer_name = 'Someone Else' where idempotency_key = 'tr-issue-second'$$,
  '55000', null,
  'TR-S2-08: nor its buyer');

select throws_ok(
  $$update public.tr_gib_documents set status = 'issued', cancelled_at = null, cancel_reason = null where idempotency_key = 'tr-issue-first'$$,
  '55000', null,
  'TR-S2-08: a cancelled document is not revived');

select throws_ok(
  $$delete from public.tr_gib_documents where idempotency_key = 'tr-issue-second'$$,
  '55000', null,
  'TR-S2-08: a document is never deleted');

select throws_ok(
  $$truncate public.tr_gib_documents cascade$$,
  '55000', null,
  'TR-S2-08: nor the table emptied');

select throws_ok(
  $$delete from public.tr_gib_document_events$$,
  '55000', null,
  'TR-S2-08: nor its history');

-- Gap-free: a number is the one the series has just counted.
select throws_ok(
  $$insert into public.tr_gib_documents
      (organization_id, property_id, series_id, folio_id, document_kind, sequence_number,
       document_number, ettn, buyer_name, currency, subtotal_minor, tax_minor, total_minor,
       ubl_tr_xml, xml_sha256, idempotency_key, issued_by)
    select organization_id, property_id, id, 'c7f10000-0000-4000-8000-000000000002', 'e_arsiv', 9,
           series_prefix || fiscal_year::text || '000000009', 'c7e70000-0000-4000-8000-0000000000aa',
           'Skipped', 'TRY', 100, 0, 100, '<Invoice/>',
           encode(sha256(convert_to('<Invoice/>', 'UTF8')), 'hex'), 'tr-skip-ahead',
           'c7a00001-0000-4000-8000-000000000001'
      from public.tr_gib_series where series_prefix = 'RNZ'$$,
  '55000', null,
  'TR-S2-13: a number that skips ahead of the series is refused, by the owner too');

select throws_ok(
  $$update public.tr_gib_series set last_sequence = 10 where series_prefix = 'RNZ'$$,
  '55000', null,
  'TR-S2-11: a series counts forward by one');

select throws_ok(
  $$update public.tr_gib_series set last_sequence = 0 where series_prefix = 'RNZ'$$,
  '55000', null,
  'TR-S2-11: and does not rewind');

select throws_ok(
  $$update public.tr_gib_series set issuer_title = 'Another Company' where series_prefix = 'RNZ'$$,
  '55000', null,
  'TR-S2-11: a series that has numbered a document keeps its issuer');

set local role ranza_app;
select app.set_request_context('c7a00001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.tr_gib_configure_series('c7bb0000-0000-4000-8000-000000000001', extract(year from now() at time zone 'Europe/Istanbul')::int, 'e_arsiv', 'RNZ', '0010010010', 'Galata Otelcilik AS', 'Beyoglu VD')$$,
  'RZF03', null,
  'TR-S2-11: and the function says so too');

-- ---------------------------------------------------------------------------
-- 7. KVKK: retention and the register of requests
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select app.tr_kvkk_set_retention('c7aa0000-0000-4000-8000-000000000001', 'guest_identity', 3650, 'KVKK article 7 and the Tourism Facilities regulation')$$,
  'TR-S3-01: a manager sets how long identities are kept');

select lives_ok(
  $$select app.tr_kvkk_set_retention('c7aa0000-0000-4000-8000-000000000001', 'guest_identity', 1825, 'Revised after review')$$,
  'TR-S3-01: and revises it');

select results_eq(
  $$select retention_days, legal_basis from public.tr_kvkk_retention_policies where record_category = 'guest_identity'$$,
  $$values (1825, 'Revised after review'::text)$$,
  'TR-S3-01: one row per category, the latest word on it');

select throws_ok(
  $$select app.tr_kvkk_set_retention('c7aa0000-0000-4000-8000-000000000001', 'guest_identity', 0, 'Zero days')$$,
  'RZV01', null,
  'TR-S3-01: a period is a positive number of days');

select throws_ok(
  $$select app.tr_kvkk_set_retention('c7aa0000-0000-4000-8000-000000000001', 'browsing_history', 30, 'Not a category')$$,
  'RZV01', null,
  'TR-S3-01: and a category is one of the six');

select app.set_request_context('c7a00001-0000-4000-8000-000000000004');

select is(
  (select count(*)::int from public.tr_kvkk_retention_policies),
  1,
  'TR-S3-01: compliance.view reads the schedule');

select throws_ok(
  $$select app.tr_kvkk_set_retention('c7aa0000-0000-4000-8000-000000000001', 'hr_records', 3650, 'Not mine to set')$$,
  '42501', null,
  'TR-S3-08: and cannot set it');

select app.set_request_context('c7a00001-0000-4000-8000-000000000001');

select lives_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000001', 'access', current_date - 5, 'Asked at the desk')$$,
  'TR-S3-02: an access request is registered');

select is(
  (select due_on - received_on from public.tr_kvkk_requests where request_type = 'access'),
  30,
  'TR-S3-02: with the statutory thirty days');

select throws_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000001', 'access', current_date + 10, null)$$,
  'RZV01', null,
  'TR-S3-02: received tomorrow is not received');

select throws_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000001', 'complaint', current_date, null)$$,
  'RZV01', null,
  'TR-S3-02: and a request is one of the five of article 11');

select throws_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000009', 'access', current_date, null)$$,
  '42501', null,
  'TR-S3-08: another Organization''s Guest is not registered against');

select lives_ok(
  $$select app.tr_kvkk_resolve_request((select id from public.tr_kvkk_requests where request_type = 'access'), 'in_review')$$,
  'TR-S3-03: a request is taken into review');

select throws_ok(
  $$select app.tr_kvkk_resolve_request((select id from public.tr_kvkk_requests where request_type = 'access'), 'fulfilled', null)$$,
  'RZV01', null,
  'TR-S3-03: an answer carries a note');

select is(
  (select app.tr_kvkk_resolve_request((select id from public.tr_kvkk_requests where request_type = 'access'), 'fulfilled', 'Copy of the record handed over')),
  'fulfilled',
  'TR-S3-03: and fulfils it');

select throws_ok(
  $$select app.tr_kvkk_resolve_request((select id from public.tr_kvkk_requests where request_type = 'access'), 'in_review')$$,
  'RZV03', null,
  'TR-S3-03: an answered request is answered');

select throws_ok(
  $$select app.tr_kvkk_resolve_request((select id from public.tr_kvkk_requests where request_type = 'access'), 'rejected', 'Changed our mind')$$,
  'RZV03', null,
  'TR-S3-03: whatever is asked of it');

-- Erasure shares the one erasure.
select lives_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000006', 'erasure', current_date - 2, 'Wants everything gone')$$,
  'TR-S3-04: an erasure of a Guest under a legal hold is registered');

select is(
  (select app.tr_kvkk_resolve_request(
     (select id from public.tr_kvkk_requests where guest_id = 'c7dd0000-0000-4000-8000-000000000006'),
     'fulfilled', 'Cannot be erased: a tax audit holds the record')),
  'rejected_legal_hold',
  'TR-S3-04: fulfilling it closes it as rejected_legal_hold');

select is(
  (select anonymized_at is null from public.guests where id = 'c7dd0000-0000-4000-8000-000000000006'),
  true,
  'TR-S3-04: and the Guest is not erased');

select lives_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000005', 'erasure', current_date - 1, null)$$,
  'TR-S3-05: an erasure of a Guest nobody owes anything is registered');

select is(
  (select app.tr_kvkk_resolve_request(
     (select id from public.tr_kvkk_requests where guest_id = 'c7dd0000-0000-4000-8000-000000000005'),
     'fulfilled', 'Erased on request')),
  'fulfilled',
  'TR-S3-05: and fulfilled');

select is(
  (select full_name from public.guests where id = 'c7dd0000-0000-4000-8000-000000000005'),
  'Anonymized Guest #c7dd0000',
  'TR-S3-05: by the same function Guest 360 calls: the Guest is anonymized');

select is(
  (select linked_anonymization_at = (select anonymized_at from public.guests where id = 'c7dd0000-0000-4000-8000-000000000005')
     from public.tr_kvkk_requests where guest_id = 'c7dd0000-0000-4000-8000-000000000005'),
  true,
  'TR-S3-05: and the request names the moment');

reset role;
select is(
  (select count(*)::int from audit.records
    where action = 'guest.anonymized' and subject_id = 'c7dd0000-0000-4000-8000-000000000005'),
  1,
  'TR-S3-05: the erasure is the one audit record anonymize_guest writes');
set local role ranza_app;

select lives_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000007', 'erasure', current_date, null)$$,
  'TR-S3-06: an erasure of a Guest with an open Folio is registered');

select throws_ok(
  $$select app.tr_kvkk_resolve_request(
      (select id from public.tr_kvkk_requests where guest_id = 'c7dd0000-0000-4000-8000-000000000007'),
      'fulfilled', 'Erase')$$,
  'RZG05', null,
  'TR-S3-06: is refused as Guest 360 refuses it');

select is(
  (select status from public.tr_kvkk_requests where guest_id = 'c7dd0000-0000-4000-8000-000000000007'),
  'open',
  'TR-S3-06: and the request stays open, the answer still owed');

select throws_ok(
  $$select app.tr_kvkk_resolve_request(
      (select id from public.tr_kvkk_requests where guest_id = 'c7dd0000-0000-4000-8000-000000000007'),
      'rejected', 'No reason')$$,
  'RZV04', null,
  'TR-S3-07: only a legal hold is grounds to refuse a request');

select throws_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000005', 'access', current_date, null)$$,
  'RZV02', null,
  'TR-S3-02: nobody registers a request against an erased Guest');

select app.set_request_context('c7a00001-0000-4000-8000-000000000002');

select throws_ok(
  $$select app.tr_kvkk_open_request('c7dd0000-0000-4000-8000-000000000001', 'access', current_date, null)$$,
  '42501', null,
  'TR-S3-08: the front desk registers no request');

select app.set_request_context('c7a00001-0000-4000-8000-000000000005');

select is_empty(
  $$select * from public.tr_kvkk_requests$$,
  'TR-S3-08: another Organization reads none');

select is_empty(
  $$select * from public.tr_kvkk_retention_policies$$,
  'TR-S3-08: nor the schedule');

select throws_ok(
  $$select app.tr_kvkk_resolve_request((select id from public.tr_kvkk_requests limit 1), 'in_review')$$,
  '42501', null,
  'TR-S3-08: nor answers one');

reset role;

select throws_ok(
  $$update public.tr_kvkk_requests set request_type = 'access' where guest_id = 'c7dd0000-0000-4000-8000-000000000007'$$,
  '55000', null,
  'TR-S3-09: what was asked is never rewritten, even by the table owner');

select throws_ok(
  $$update public.tr_kvkk_requests set status = 'open', closed_at = null, closed_by = null, resolution_note = null where guest_id = 'c7dd0000-0000-4000-8000-000000000005'$$,
  '55000', null,
  'TR-S3-09: an answered request is not reopened');

select throws_ok(
  $$delete from public.tr_kvkk_requests$$,
  '55000', null,
  'TR-S3-09: and a request is never deleted');

select is(
  (select count(*)::int from public.tr_kbs_dispatches as d
    where row_to_json(d)::text like '%10000000146%' or row_to_json(d)::text like '%11111111110%'),
  0,
  'TR-S3-10: the KBS ledger holds no full identity number, so erasing a Guest leaves nothing in it to erase');

select finish();
rollback;
