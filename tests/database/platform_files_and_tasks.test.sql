-- Stored files, the photographs on a work order, and the tasks and handover
-- notes Staff Members leave each other (ADR 0074, FL-S1-*, TK-S1-*).
--
-- Files first. A file is a row that says where the bytes are, how large they
-- are and what their SHA-256 is; the database holds what it can see of that
-- claim and nothing about what the bytes are. Four things pull against each
-- other and each has its own section:
--
--   the record    bounded by constraints, stamped by triggers, never removed,
--                 and an object's identity never rewritten
--   reach         a request reads and writes the files of its own Organization
--                 at the places it reaches; a Resident reads one purpose
--   the worker    holds no grant on either table and reaches both through five
--                 functions that name its worker context first
--   the links     an export, a logo and a work order point at a file, and each
--                 link proves what a foreign key cannot (a key may not span the
--                 files schema: Prisma cannot introspect it, ADR 0074)
--
-- Every assertion here was checked by breaking the thing it asserts and seeing
-- it go red. The record of each break is the SABOTAGE block at the end of this
-- file, with the altered object printed before the result was believed.
--
-- `now()` is frozen for the length of this transaction. An expired file is one
-- whose retention ended a day ago, not one that expires during the run.
begin;
select plan(153);

-- ---------------------------------------------------------------------------
-- Fixture: two Organizations, four Properties, and the people who reach them
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 'fl-owner@example.test'),
  ('f1000000-0000-4000-8000-000000000002', 'fl-scoped@example.test'),
  ('f1000000-0000-4000-8000-000000000003', 'fl-nothing@example.test'),
  ('f1000000-0000-4000-8000-000000000004', 'fl-owner-b@example.test'),
  ('f1000000-0000-4000-8000-000000000005', 'fl-resident@example.test'),
  ('f1000000-0000-4000-8000-000000000006', 'fl-departed@example.test'),
  ('f1000000-0000-4000-8000-000000000007', 'fl-desk-p2@example.test');

insert into public.organizations (id, name, status) values
  ('f2000000-0000-4000-8000-000000000001', 'Files Organization A', 'active'),
  ('f2000000-0000-4000-8000-000000000002', 'Files Organization B', 'active');

insert into public.properties (id, organization_id, name) values
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'Files P1'),
  ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'Files P2'),
  ('f3000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000002', 'Files PB'),
  ('f3000000-0000-4000-8000-000000000004', 'f2000000-0000-4000-8000-000000000001', 'Files P4 without maintenance');

insert into public.subscriptions (organization_id, status) values
  ('f2000000-0000-4000-8000-000000000001', 'active'),
  ('f2000000-0000-4000-8000-000000000002', 'active');

insert into public.entitlements (organization_id, module_key) values
  ('f2000000-0000-4000-8000-000000000001', 'platform_core'),
  ('f2000000-0000-4000-8000-000000000001', 'front_office'),
  ('f2000000-0000-4000-8000-000000000001', 'maintenance'),
  ('f2000000-0000-4000-8000-000000000002', 'platform_core'),
  ('f2000000-0000-4000-8000-000000000002', 'front_office'),
  ('f2000000-0000-4000-8000-000000000002', 'maintenance');

insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'maintenance', true),
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'portal_stay_overview', true),
  ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'maintenance', true),
  ('f3000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000002', 'maintenance', true),
  ('f3000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000002', 'portal_stay_overview', true),
  ('f3000000-0000-4000-8000-000000000004', 'f2000000-0000-4000-8000-000000000001', 'front_desk', true);

-- A role that holds no permission at all, so reach and permission can be told
-- apart: the Staff Member below reaches the whole Organization and may do
-- nothing in it.
insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
  ('f2000000-0000-4000-8000-000000000001', 'fl_nothing',
   'f2000000-0000-4000-8000-000000000001', 'Nothing', array[]::text[]);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000003', 'fl_nothing', 'f2000000-0000-4000-8000-000000000001', 'organization_wide'),
  ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000004', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000007', 'front_desk', '00000000-0000-0000-0000-000000000000', 'assigned_properties');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002'),
  ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000007');

insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'FL-101', 'room', 2),
  ('f4000000-0000-4000-8000-000000000002', 'f3000000-0000-4000-8000-000000000004', 'f2000000-0000-4000-8000-000000000001', 'FL-401', 'room', 2),
  ('f4000000-0000-4000-8000-000000000003', 'f3000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000002', 'FL-B01', 'room', 2);

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, user_id, stay_type, status, starts_on, ends_on, departed_at) values
  ('f5000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f4000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000005', 'resident', 'in_house', date '2026-09-01', null, null),
  ('f5000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f4000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000006', 'guest', 'departed', date '2026-08-01', date '2026-08-04', timestamptz '2026-08-04 10:00+00');

-- The stored files, laid down by the owner so the assertions have ids to name.
-- The key says what the file is, so a failing assertion reads without a lookup.
insert into files.objects
  (id, organization_id, scope_id, purpose, storage_driver, bucket, object_key,
   filename, content_type, size_bytes, sha256, retention_until)
values
  ('f6000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance_attachment', 'memory', 'test', 'a/p1-photo', 'p1-photo.png', 'image/png', 1000, repeat('a', 64), null),
  ('f6000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002', 'maintenance_attachment', 'memory', 'test', 'a/p2-photo', 'p2-photo.png', 'image/png', 1000, repeat('b', 64), null),
  ('f6000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000001', null, 'data_export', 'memory', 'test', 'a/export', 'export.csv', 'text/csv', 2000, repeat('c', 64), null),
  ('f6000000-0000-4000-8000-000000000004', 'f2000000-0000-4000-8000-000000000001', null, 'brand_logo', 'memory', 'test', 'a/logo', 'logo.png', 'image/png', 3000, repeat('d', 64), null),
  ('f6000000-0000-4000-8000-000000000005', 'f2000000-0000-4000-8000-000000000002', null, 'brand_logo', 'memory', 'test', 'b/logo', 'logo.png', 'image/png', 3000, repeat('e', 64), null),
  ('f6000000-0000-4000-8000-000000000006', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'a/expired', 'expired.csv', 'text/csv', 500, repeat('1', 64), now() - interval '1 day'),
  ('f6000000-0000-4000-8000-000000000007', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'a/p1-wrong-purpose', 'wrong.png', 'image/png', 1000, repeat('2', 64), null),
  ('f6000000-0000-4000-8000-000000000008', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance_attachment', 'memory', 'test', 'a/p1-html', 'page.html', 'text/html', 1000, repeat('3', 64), null),
  ('f6000000-0000-4000-8000-000000000009', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance_attachment', 'memory', 'test', 'a/p1-huge', 'huge.png', 'image/png', 10485761, repeat('4', 64), null),
  ('f6000000-0000-4000-8000-00000000000a', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance_attachment', 'memory', 'test', 'a/p1-limit', 'limit.png', 'image/png', 10485760, repeat('5', 64), null),
  ('f6000000-0000-4000-8000-00000000000b', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance_attachment', 'memory', 'test', 'a/p1-pdf', 'manual.pdf', 'application/pdf', 5000, repeat('6', 64), null),
  ('f6000000-0000-4000-8000-00000000000c', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000004', 'maintenance_attachment', 'memory', 'test', 'a/p4-photo', 'p4.png', 'image/png', 1000, repeat('7', 64), null),
  ('f6000000-0000-4000-8000-00000000000d', 'f2000000-0000-4000-8000-000000000002', 'f3000000-0000-4000-8000-000000000003', 'maintenance_attachment', 'memory', 'test', 'b/pb-photo', 'pb.png', 'image/png', 1000, repeat('8', 64), null);

-- Work orders, written the way the application writes them: with an acting
-- user, so the reporter is stamped by the trigger and nobody supplies it.
select app.set_request_context('f1000000-0000-4000-8000-000000000001');
insert into public.maintenance_requests (id, organization_id, property_id, accommodation_unit_id, title, priority) values
  ('f7000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f4000000-0000-4000-8000-000000000001', 'The shower drain is blocked', 'urgent'),
  ('f7000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000004', 'f4000000-0000-4000-8000-000000000002', 'A work order at a Property without maintenance', 'urgent');
select app.set_request_context('f1000000-0000-4000-8000-000000000004');
insert into public.maintenance_requests (id, organization_id, property_id, accommodation_unit_id, title, priority) values
  ('f7000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000002', 'f3000000-0000-4000-8000-000000000003', 'f4000000-0000-4000-8000-000000000003', 'Another Organization''s work order', 'urgent');
select app.set_request_context(null);

-- ---------------------------------------------------------------------------
-- The record: what the table holds whoever writes it (the owner included)
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/zero', 'z.csv', 'text/csv', 0, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-01: an empty file is not stored');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/big', 'z.csv', 'text/csv', 52428801, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-01: nor one over 50 MiB, whatever a host says it may hold');

select lives_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/edge', 'z.csv', 'text/csv', 52428800, repeat('a', 64))$$,
  'FL-S1-01: but exactly 50 MiB is');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/short', 'z.csv', 'text/csv', 10, repeat('a', 63))$$,
  '23514', NULL,
  'FL-S1-02: a hash is 64 hex characters');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/upper', 'z.csv', 'text/csv', 10, repeat('A', 64))$$,
  '23514', NULL,
  'FL-S1-02: in lower case, so two spellings of one hash cannot both be stored');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'a/../b', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-03: a key never climbs out of its folder');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', '/etc/passwd', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-03: nor starts at the root, where a local store would write it');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/name', 'a/b.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-04: a file name has no separator, so it is a name and not a path');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/ctl', E'a\nb.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-04: nor a control character, which a header would have to be taught to refuse');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'ftp', 'test', 'k/driver', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-05: a driver is one this deployment can have: s3, local or memory');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'a/export', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23505', NULL,
  'FL-S1-06: one bucket and key is one file, so a second upload cannot overwrite the first');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'k/type', 'z.csv', 'TEXT/CSV', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-07: a content type is a lower-case type and subtype');

select throws_ok(
  $$insert into files.objects (organization_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'Data Export', 'memory', 'test', 'k/purpose', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '23514', NULL,
  'FL-S1-07: and a purpose is a lower-case token, so a host cannot invent one that groups badly');

select throws_ok(
  $$delete from files.objects where id = 'f6000000-0000-4000-8000-000000000001'$$,
  '42501', NULL,
  'FL-S1-08: a file row is never deleted, even by the owner: it is the proof the bytes existed');

select throws_ok(
  $$truncate files.objects cascade$$,
  '42501', NULL,
  'FL-S1-08: nor truncated');

select throws_ok(
  $$update files.objects set sha256 = repeat('f', 64) where id = 'f6000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-09: what a stored file is is never rewritten: not its hash');

select throws_ok(
  $$update files.objects set uploaded_by = 'f1000000-0000-4000-8000-000000000004' where id = 'f6000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-09: nor who put it there');

select lives_ok(
  $$update files.objects set deleted_at = now() where id = 'f6000000-0000-4000-8000-000000000007'$$,
  'FL-S1-09: only the removal of its bytes is recorded afterwards');

select throws_ok(
  $$update files.objects set deleted_at = null where id = 'f6000000-0000-4000-8000-000000000007'$$,
  '23514', NULL,
  'FL-S1-09: and a file that has been removed stays removed');

-- The row above is kept for the attachment assertions below: a deleted file is
-- not an attachment, so it is the case a removed file would make.
select throws_ok(
  $$update files.access_logs set action = 'download'$$,
  '42501', NULL,
  'FL-S1-10: the access log is never rewritten, even by the owner');

select throws_ok(
  $$delete from files.access_logs$$,
  '42501', NULL,
  'FL-S1-10: nor deleted from');

select throws_ok(
  $$truncate files.access_logs$$,
  '42501', NULL,
  'FL-S1-10: nor truncated');

select throws_ok(
  $$insert into files.access_logs (organization_id, object_id, action)
    values ('f2000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000001', 'download')$$,
  '23503', NULL,
  'FL-S1-11: an access entry names an object of its own Organization, or the key refuses it');

select throws_ok(
  $$insert into files.access_logs (organization_id, object_id, action)
    values ('f2000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'share')$$,
  '23514', NULL,
  'FL-S1-11: and says what was done, from the three things that are');

-- ---------------------------------------------------------------------------
-- Writing a record as a request
-- ---------------------------------------------------------------------------

set local role ranza_app;

select throws_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', null, 'data_export', 'memory', 'test', 'r/none', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '42501', NULL,
  'FL-S1-12: without a request context nothing is stored: a null acting user denies rather than widens');

select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$insert into files.objects (id, organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f6000000-0000-4000-8000-0000000000e1', 'f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'r/owner-p1', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  'FL-S1-12: an Owner of the Organization stores a file at a Property it reaches');

select results_eq(
  $$select uploaded_by from files.objects where id = 'f6000000-0000-4000-8000-0000000000e1'$$,
  $$values ('f1000000-0000-4000-8000-000000000001'::uuid)$$,
  'FL-S1-13: the row names who stored it, and the database wrote that');

select throws_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256, uploaded_by)
    values ('f2000000-0000-4000-8000-000000000001', null, 'data_export', 'memory', 'test', 'r/forged', 'z.csv', 'text/csv', 10, repeat('a', 64), 'f1000000-0000-4000-8000-000000000004')$$,
  '42501', NULL,
  'FL-S1-13: nobody names another person as the uploader: the column is not granted');

select lives_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', null, 'data_export', 'memory', 'test', 'r/owner-org', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  'FL-S1-14: a file for the whole Organization needs reach over the whole of it, which the Owner has');

select throws_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000002', null, 'data_export', 'memory', 'test', 'r/other-org', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '42501', NULL,
  'FL-S1-15: no file is stored into an Organization the Staff Member does not belong to');

select app.set_request_context('f1000000-0000-4000-8000-000000000002');

select lives_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'data_export', 'memory', 'test', 'r/scoped-p1', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  'FL-S1-16: a Staff Member assigned to one Property stores a file there');

select throws_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002', 'data_export', 'memory', 'test', 'r/scoped-p2', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '42501', NULL,
  'FL-S1-16: and not at one they are not assigned to');

select throws_ok(
  $$insert into files.objects (organization_id, scope_id, purpose, storage_driver, bucket, object_key, filename, content_type, size_bytes, sha256)
    values ('f2000000-0000-4000-8000-000000000001', null, 'data_export', 'memory', 'test', 'r/scoped-org', 'z.csv', 'text/csv', 10, repeat('a', 64))$$,
  '42501', NULL,
  'FL-S1-16: nor one for the whole Organization, which only reach over the whole of it allows');

select throws_ok(
  $$update files.objects set filename = 'renamed.png' where id = 'f6000000-0000-4000-8000-000000000001'$$,
  '42501', NULL,
  'FL-S1-17: a request may record that bytes were removed and change nothing else: one column is granted');

-- ---------------------------------------------------------------------------
-- Reading a record
-- ---------------------------------------------------------------------------

select set_eq(
  $$select id::text from files.objects where id::text like 'f6000000-0000-4000-8000-0000000000%' and organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  $$values ('f6000000-0000-4000-8000-000000000001'), ('f6000000-0000-4000-8000-000000000003'), ('f6000000-0000-4000-8000-000000000004'),
           ('f6000000-0000-4000-8000-000000000006'), ('f6000000-0000-4000-8000-000000000007'), ('f6000000-0000-4000-8000-000000000008'),
           ('f6000000-0000-4000-8000-000000000009'), ('f6000000-0000-4000-8000-00000000000a'), ('f6000000-0000-4000-8000-00000000000b'),
           ('f6000000-0000-4000-8000-0000000000e1')$$,
  'FL-S1-18: a Staff Member assigned to P1 reads the files at P1 and the Organization''s own, and not P2''s or P4''s');

select app.set_request_context('f1000000-0000-4000-8000-000000000007');

select set_eq(
  $$select id::text from files.objects where id::text like 'f6000000-0000-4000-8000-0000000000%'$$,
  $$values ('f6000000-0000-4000-8000-000000000002'), ('f6000000-0000-4000-8000-000000000003'), ('f6000000-0000-4000-8000-000000000004')$$,
  'FL-S1-18: one assigned to P2 reads P2''s files and the Organization''s, and not P1''s');

select app.set_request_context('f1000000-0000-4000-8000-000000000004');

select is(
  (select count(*) from files.objects where organization_id = 'f2000000-0000-4000-8000-000000000001'),
  0::bigint,
  'FL-S1-19: another Organization''s Owner reads none of the first one''s files');

select app.set_request_context('f1000000-0000-4000-8000-000000000005');

select set_eq(
  $$select id::text from files.objects$$,
  $$values ('f6000000-0000-4000-8000-000000000004')$$,
  'FL-S1-20: a Resident reads the record of their Organization''s logo and no other file');

select app.set_request_context('f1000000-0000-4000-8000-000000000006');

select is(
  (select count(*) from files.objects),
  0::bigint,
  'FL-S1-20: a Resident whose Stay has ended reads nothing');

select app.set_request_context(null);

select is(
  (select count(*) from files.objects),
  0::bigint,
  'FL-S1-12: and without a context nothing is read at all');

select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select results_eq(
  $$with moved as (
      update files.objects set deleted_at = now()
       where id = 'f6000000-0000-4000-8000-000000000005' returning 1)
    select count(*) from moved$$,
  $$values (0::bigint)$$,
  'FL-S1-21: a file of another Organization cannot be marked removed, even by an Owner elsewhere');

select results_eq(
  $$with moved as (
      update files.objects set deleted_at = now()
       where id = 'f6000000-0000-4000-8000-00000000000a' returning 1)
    select count(*) from moved$$,
  $$values (1::bigint)$$,
  'FL-S1-21: one in the Organization''s own reach can');

-- ---------------------------------------------------------------------------
-- The access log
-- ---------------------------------------------------------------------------

select lives_ok(
  $$insert into files.access_logs (organization_id, object_id, action)
    values ('f2000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'download')$$,
  'FL-S1-22: a download is recorded by the person who made it');

select results_eq(
  $$select actor_user_id from files.access_logs where object_id = 'f6000000-0000-4000-8000-000000000001' and action = 'download'$$,
  $$values ('f1000000-0000-4000-8000-000000000001'::uuid)$$,
  'FL-S1-22: and the database names them');

select throws_ok(
  $$insert into files.access_logs (organization_id, object_id, action, actor_user_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'download', 'f1000000-0000-4000-8000-000000000004')$$,
  '42501', NULL,
  'FL-S1-22: nobody records a download in somebody else''s name: the column is not granted');

select throws_ok(
  $$insert into files.access_logs (organization_id, object_id, action)
    values ('f2000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000005', 'download')$$,
  '42501', NULL,
  'FL-S1-23: nor in an Organization they are not in');

select throws_ok(
  $$insert into files.access_logs (organization_id, object_id, action)
    values ('f2000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000005', 'download')$$,
  '42501', NULL,
  'FL-S1-23: and one cannot log a download of a file in another Organization by claiming it is in its own');

select is(
  (select count(*) from files.access_logs where object_id = 'f6000000-0000-4000-8000-000000000001'),
  1::bigint,
  'FL-S1-24: the Owner reads the log: it is held back for audit.read');

select app.set_request_context('f1000000-0000-4000-8000-000000000003');

select is(
  (select count(*) from files.access_logs),
  0::bigint,
  'FL-S1-24: a Staff Member who reaches everything and holds no permission reads none of it');

select app.set_request_context('f1000000-0000-4000-8000-000000000004');

select is(
  (select count(*) from files.access_logs),
  0::bigint,
  'FL-S1-24: nor does another Organization''s Owner');

-- ---------------------------------------------------------------------------
-- The worker holds no grant and reaches files through five functions
-- ---------------------------------------------------------------------------

set local role none;
select app.set_request_context(null);
set local role ranza_worker;

select throws_ok(
  $$select count(*) from files.objects$$,
  '42501', NULL,
  'FL-S1-25: the worker has no grant on the table');

select throws_ok(
  $$select count(*) from files.access_logs$$,
  '42501', NULL,
  'FL-S1-25: nor on the log');

select throws_ok(
  $$select * from files.expired_object_location('f6000000-0000-4000-8000-000000000006')$$,
  '42501', NULL,
  'FL-S1-26: asking where a file is, with no worker context, is refused');

select throws_ok(
  $$select files.mark_object_deleted('f6000000-0000-4000-8000-000000000006')$$,
  '42501', NULL,
  'FL-S1-26: so is marking one removed');

select throws_ok(
  $$select files.worker_register_object(gen_random_uuid(), null, 'data_export', 'memory', 'test', 'w/none', 'z.csv', 'text/csv', 10, repeat('a', 64), null)$$,
  '42501', NULL,
  'FL-S1-26: so is registering one');

select throws_ok(
  $$select * from files.worker_object_location('f6000000-0000-4000-8000-000000000003')$$,
  '42501', NULL,
  'FL-S1-26: and reading where a live one is');

select results_eq(
  $$select object_id from files.list_expired_objects(200) where object_id::text like 'f6000000-0000-4000-8000-0000000000%'$$,
  $$values ('f6000000-0000-4000-8000-000000000006'::uuid)$$,
  'FL-S1-27: the sweep lists what is due and nothing else: not a kept file, not one already removed');

select set_eq(
  $$select returned.name::text
      from pg_proc as p, unnest(p.proargnames, p.proargmodes) as returned(name, mode)
     where p.pronamespace = 'files'::regnamespace
       and p.proname = 'list_expired_objects'
       and returned.mode = 't'$$,
  $$values ('object_id'), ('organization_id')$$,
  'FL-S1-27: and returns ids only, so listing across Organizations reveals no name or key');

select app.set_worker_context('f2000000-0000-4000-8000-000000000002', 'files.test');

select is(
  (select count(*) from files.expired_object_location('f6000000-0000-4000-8000-000000000006')),
  0::bigint,
  'FL-S1-28: a worker in one Organization is told nothing of another''s file');

select is(
  files.mark_object_deleted('f6000000-0000-4000-8000-000000000006'),
  false,
  'FL-S1-28: and cannot mark it removed');

select app.set_worker_context('f2000000-0000-4000-8000-000000000001', 'files.test');

select results_eq(
  $$select storage_driver, bucket, object_key from files.expired_object_location('f6000000-0000-4000-8000-000000000006')$$,
  $$values ('memory', 'test', 'a/expired')$$,
  'FL-S1-29: in its own Organization it is told where an expired file is');

select is(
  (select count(*) from files.expired_object_location('f6000000-0000-4000-8000-000000000003')),
  0::bigint,
  'FL-S1-29: and not where a kept one is: removal is for what is due');

select is(
  files.mark_object_deleted('f6000000-0000-4000-8000-000000000006'),
  true,
  'FL-S1-30: it marks the expired file removed');

select is(
  files.mark_object_deleted('f6000000-0000-4000-8000-000000000006'),
  false,
  'FL-S1-30: once, so two replicas sweeping at the same moment record one removal');

select lives_ok(
  $$select files.worker_register_object('f6000000-0000-4000-8000-0000000000e2', null, 'data_export', 'memory', 'test', 'w/registered', 'made.csv', 'text/csv', 10, repeat('a', 64), now() + interval '7 days')$$,
  'FL-S1-31: a job registers a file it stored, in the Organization it is working for');

select is(
  (select count(*) from files.worker_object_location('f6000000-0000-4000-8000-0000000000e2')),
  1::bigint,
  'FL-S1-31: and can read it back by id');

select set_eq(
  $$select p.proname::text from pg_proc as p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as acl
      left join pg_roles as r on r.oid = acl.grantee
     where p.pronamespace = 'files'::regnamespace
       and p.proname in ('list_expired_objects', 'expired_object_location', 'mark_object_deleted',
                         'worker_register_object', 'worker_object_location')
       and acl.privilege_type = 'EXECUTE'
       and coalesce(r.rolname, 'PUBLIC') = 'ranza_worker'$$,
  $$values ('list_expired_objects'), ('expired_object_location'), ('mark_object_deleted'),
           ('worker_register_object'), ('worker_object_location')$$,
  'FL-S1-32: the worker is granted execute on each of the five');

select is(
  (select count(*) from pg_proc as p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as acl
     left join pg_roles as r on r.oid = acl.grantee
    where p.pronamespace = 'files'::regnamespace
      and p.proname in ('list_expired_objects', 'expired_object_location', 'mark_object_deleted',
                        'worker_register_object', 'worker_object_location')
      and acl.privilege_type = 'EXECUTE'
      and coalesce(r.rolname, 'PUBLIC') in ('PUBLIC', 'ranza_app', 'ranza_auth')),
  0::bigint,
  'FL-S1-32: and nobody else is, public included, so a request cannot reach what the worker does');

set local role none;

select is(
  (select count(*) from files.access_logs where action = 'delete' and object_id = 'f6000000-0000-4000-8000-000000000006'),
  1::bigint,
  'FL-S1-30: the removal is in the log, written by the function and not by the caller');

select is(
  (select count(*) from files.access_logs where action = 'upload' and object_id = 'f6000000-0000-4000-8000-0000000000e2'),
  1::bigint,
  'FL-S1-31: and so is the upload of the file the job registered');

-- ---------------------------------------------------------------------------
-- A photograph on a work order
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id, caption)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'The drain, before')$$,
  'FL-S1-33: a photograph is attached to a work order at the Property it was stored for');

select results_eq(
  $$select uploaded_by from public.maintenance_attachments where file_object_id = 'f6000000-0000-4000-8000-000000000001'$$,
  $$values ('f1000000-0000-4000-8000-000000000001'::uuid)$$,
  'FL-S1-34: the attachment names who attached it, and the database wrote that');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id, uploaded_by)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-00000000000b', 'f1000000-0000-4000-8000-000000000004')$$,
  '42501', NULL,
  'FL-S1-34: and nobody names another person: the column is not granted');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001')$$,
  '23505', NULL,
  'FL-S1-35: one file is one attachment, so a file is never shared between work orders');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000002')$$,
  '23514', NULL,
  'FL-S1-36: a file stored for another Property is not attached here');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000003')$$,
  '23514', NULL,
  'FL-S1-36: nor one stored for the whole Organization');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000007')$$,
  '23514', NULL,
  'FL-S1-37: nor one that was stored for something else, or has been removed');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000008')$$,
  '23514', NULL,
  'FL-S1-38: a page is not a photograph: only JPEG, PNG, WebP and PDF are attached');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000009')$$,
  '23514', NULL,
  'FL-S1-39: and none is over 10 MB');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-00000000000a')$$,
  '23514', NULL,
  'FL-S1-39: a file that was marked removed is no longer one to attach, whatever its size');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000004', 'f7000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-00000000000c')$$,
  '42501', NULL,
  'FL-S1-40: nor is one attached at a Property where maintenance is not switched on');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-00000000000b')$$,
  '23503', NULL,
  'FL-S1-41: a work order of another Organization is not named by the key, so a file cannot be attached across');

select app.set_request_context('f1000000-0000-4000-8000-000000000003');

select throws_ok(
  $$insert into public.maintenance_attachments (organization_id, property_id, maintenance_request_id, file_object_id)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-00000000000b')$$,
  '42501', NULL,
  'FL-S1-42: a Staff Member who reaches the Property and holds neither maintenance permission attaches nothing');

select is(
  (select count(*) from public.maintenance_attachments),
  0::bigint,
  'FL-S1-42: and sees none of the attachments there');

select app.set_request_context('f1000000-0000-4000-8000-000000000007');

select is(
  (select count(*) from public.maintenance_attachments),
  0::bigint,
  'FL-S1-43: one assigned to another Property of the Organization sees none of them either');

select app.set_request_context('f1000000-0000-4000-8000-000000000004');

select is(
  (select count(*) from public.maintenance_attachments),
  0::bigint,
  'FL-S1-43: nor does another Organization''s Owner');

select app.set_request_context('f1000000-0000-4000-8000-000000000005');

select is(
  (select count(*) from public.maintenance_attachments),
  0::bigint,
  'FL-S1-44: a Resident reads no attachment, though they read their Organization''s logo record');

select app.set_request_context('f1000000-0000-4000-8000-000000000002');

select is(
  (select count(*) from public.maintenance_attachments),
  1::bigint,
  'FL-S1-45: a manager assigned to the Property reads what is attached there');

select throws_ok(
  $$update public.maintenance_attachments set caption = 'changed'$$,
  '42501', NULL,
  'FL-S1-46: an attachment is never changed: the column is not granted');

set local role none;

select throws_ok(
  $$update public.maintenance_attachments set caption = 'changed'$$,
  '42501', NULL,
  'FL-S1-46: not even by the owner: it is the record that a photograph was taken');

select throws_ok(
  $$delete from public.maintenance_attachments$$,
  '42501', NULL,
  'FL-S1-46: nor deleted');

select throws_ok(
  $$truncate public.maintenance_attachments$$,
  '42501', NULL,
  'FL-S1-46: nor truncated');

select is(
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'maintenance_attachments'
      and (coalesce(qual, '') ~ 'resident' or coalesce(with_check, '') ~ 'resident')),
  0::bigint,
  'FL-S1-44: no policy on attachments admits a Resident, so the answer above is not a coincidence of fixtures');

-- ---------------------------------------------------------------------------
-- A brand logo in the store
-- ---------------------------------------------------------------------------

insert into public.organization_brands (organization_id, updated_by) values
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$insert into public.organization_brand_logos
      (organization_id, file_object_id, content_type, content_hash, size_bytes, width, height, updated_by)
    values ('f2000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000004', 'image/png', repeat('d', 64), 3000, 400, 200,
            'f1000000-0000-4000-8000-000000000001')$$,
  'FL-S1-47: a logo whose bytes are in the store carries that file''s own hash, size and type');

select throws_ok(
  $$update public.organization_brand_logos set content_hash = repeat('9', 64) where organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-47: and cannot say anything else about them afterwards: the row cannot claim a hash the object does not have');

select throws_ok(
  $$update public.organization_brand_logos set size_bytes = 3001 where organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-47: nor a size');

select throws_ok(
  $$update public.organization_brand_logos set file_object_id = 'f6000000-0000-4000-8000-000000000001', content_hash = repeat('a', 64), size_bytes = 1000 where organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-48: a logo is a file stored for that purpose, so a photograph of a work order is not one however well its hash, size and type match');

select throws_ok(
  $$update public.organization_brand_logos set file_object_id = 'f6000000-0000-4000-8000-000000000005', content_hash = repeat('e', 64) where organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-49: nor another Organization''s logo');

select throws_ok(
  $$update public.organization_brand_logos set content = '\x89504e47'::bytea where organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-50: a logo is in one place: the store or the row, never both');

-- ---------------------------------------------------------------------------
-- An export in the store
-- ---------------------------------------------------------------------------

insert into public.data_exports (id, organization_id, requester_id, requester_name, resource_types, format) values
  ('f8000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'Owner', array['rooms_beds'], 'csv'),
  ('f8000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'Owner', array['rooms_beds'], 'csv');

select throws_ok(
  $$update public.data_exports set file_object_id = 'f6000000-0000-4000-8000-000000000003' where id = 'f8000000-0000-4000-8000-000000000001'$$,
  '23514', NULL,
  'FL-S1-51: an export that is not ready holds no file, in the store or in the row');

set local role ranza_worker;
select app.set_worker_context('f2000000-0000-4000-8000-000000000001', 'files.test');

select throws_ok(
  $$select app.complete_data_export_stored('f8000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000003', '{}'::jsonb)$$,
  '55000', NULL,
  'FL-S1-53: an export is completed only once it is being processed');

select lives_ok(
  $$select * from app.claim_data_export('f8000000-0000-4000-8000-000000000001')$$,
  'FL-S1-53: the worker claims it first, which is the only way into processing');

select lives_ok(
  $$select * from app.claim_data_export('f8000000-0000-4000-8000-000000000002')$$,
  'FL-S1-53: and the second export is claimed the same way, to be the one the constraints below are tried on');

select throws_ok(
  $$select app.complete_data_export_stored('f8000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000004', '{}'::jsonb)$$,
  '55000', NULL,
  'FL-S1-54: with a file stored as an export, and not a logo');

select throws_ok(
  $$select app.complete_data_export_stored('f8000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000005', '{}'::jsonb)$$,
  '55000', NULL,
  'FL-S1-54: nor another Organization''s file');

select lives_ok(
  $$select app.complete_data_export_stored('f8000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000003', '{"rooms_beds": 3}'::jsonb)$$,
  'FL-S1-55: it is completed with a file stored for it in its own Organization');

select set_config('app.worker_organization_id', '', true);

select throws_ok(
  $$select app.complete_data_export_stored('f8000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000003', '{}'::jsonb)$$,
  '42501', NULL,
  'FL-S1-56: without a worker context nothing is completed');

set local role none;

select throws_ok(
  $$update public.data_exports set status = 'ready', completed_at = now(), expires_at = now() + interval '7 days', file_name = 'x.csv', file_size_bytes = 1, record_counts = '{}'::jsonb
     where id = 'f8000000-0000-4000-8000-000000000002'$$,
  '23514', NULL,
  'FL-S1-51: and a ready one holds one, or it is not ready');

select throws_ok(
  $$update public.data_exports set status = 'ready', completed_at = now(), expires_at = now() + interval '7 days', file_name = 'x.csv', file_size_bytes = 3, record_counts = '{}'::jsonb,
            file_content = 'a,b', file_object_id = 'f6000000-0000-4000-8000-000000000003'
     where id = 'f8000000-0000-4000-8000-000000000002'$$,
  '23514', NULL,
  'FL-S1-52: and never holds two, which would leave a download to choose between them');

set local role ranza_app;
select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select results_eq(
  $$select file_name, format, file_object_id, resource_types from app.read_data_export_stored_file('f8000000-0000-4000-8000-000000000001')$$,
  $$values ('export.csv', 'csv', 'f6000000-0000-4000-8000-000000000003'::uuid, array['rooms_beds'])$$,
  'FL-S1-57: the requester is told which stored file is theirs, under the name the file was registered with');

select results_eq(
  $$select file_content is null from app.read_data_export_file('f8000000-0000-4000-8000-000000000001')$$,
  $$values (true)$$,
  'FL-S1-57: and the older reader returns the row with no content, which is how the host knows to fetch it');

select app.set_request_context('f1000000-0000-4000-8000-000000000004');

select is(
  (select count(*) from app.read_data_export_stored_file('f8000000-0000-4000-8000-000000000001')),
  0::bigint,
  'FL-S1-58: another Organization''s Owner is told nothing of it');

select app.set_request_context('f1000000-0000-4000-8000-000000000003');

select is(
  (select count(*) from app.read_data_export_stored_file('f8000000-0000-4000-8000-000000000001')),
  0::bigint,
  'FL-S1-58: nor is a Staff Member who reaches the Organization and may not export from it');

select app.set_request_context(null);

select is(
  (select count(*) from app.read_data_export_stored_file('f8000000-0000-4000-8000-000000000001')),
  0::bigint,
  'FL-S1-58: nor anyone without a context');


-- ---------------------------------------------------------------------------
-- Tasks (TK-S1-*): what the database holds whoever the application is
-- ---------------------------------------------------------------------------
-- The module's suite proves the commands and the screens; this proves the
-- parts that are the database's to say: who wrote a thing, what no request may
-- change, what nobody may remove, and what a place's reach admits.

set local role none;
select app.set_request_context(null);

insert into public.users (id, email) values
  ('f1000000-0000-4000-8000-000000000008', 'tk-departed@example.test');
insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000008', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties');
insert into public.property_assignments (id, property_id, organization_id, user_id) values
  ('f9000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000008');

set local role ranza_app;
select app.set_request_context('f1000000-0000-4000-8000-000000000001');

insert into tasks.items (organization_id, scope_id, department_key, title, assignee_user_id) values
  ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance', 'Replace the corridor light', 'f1000000-0000-4000-8000-000000000008'),
  ('f2000000-0000-4000-8000-000000000001', null, 'management', 'A task for the whole Organization', null),
  ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002', 'housekeeping', 'A task at the other Property', null);

select app.set_request_context('f1000000-0000-4000-8000-000000000002');

select throws_ok(
  $$insert into tasks.items (organization_id, scope_id, department_key, title, created_by)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance', 'Named as someone else', 'f1000000-0000-4000-8000-000000000004')$$,
  '42501', NULL,
  'TK-S1-04: an insert cannot name its creator or start anywhere but open: not the creator');

select throws_ok(
  $$insert into tasks.items (organization_id, scope_id, department_key, title, status)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance', 'Born done', 'done')$$,
  '42501', NULL,
  'TK-S1-04: an insert cannot name its creator or start anywhere but open: not the status');

select throws_ok(
  $$insert into tasks.items (organization_id, scope_id, department_key, title, completed_by)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance', 'Completed by a colleague', 'f1000000-0000-4000-8000-000000000004')$$,
  '42501', NULL,
  'TK-S1-04: an insert cannot name its creator or start anywhere but open: nor who completed it');

select lives_ok(
  $$insert into tasks.items (organization_id, scope_id, department_key, title)
    values ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001', 'maintenance', 'Raised by the manager')$$,
  'TK-S1-04: an insert cannot name its creator or start anywhere but open: and an ordinary insert is the acting user''s');

select results_eq(
  $$select created_by, status from tasks.items where title = 'Raised by the manager'$$,
  $$values ('f1000000-0000-4000-8000-000000000002'::uuid, 'open')$$,
  'TK-S1-04: the creator is the acting user and the task starts open, whatever the request said');

select set_eq(
  $$select title from tasks.items where organization_id = 'f2000000-0000-4000-8000-000000000001'$$,
  $$values ('Replace the corridor light'), ('Raised by the manager')$$,
  'TK-S1-08: a task with no scope is read only by whoever reaches the whole Organization: a manager assigned to P1 reads P1''s tasks only');

select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select is(
  (select count(*) from tasks.items where id = (select id from tasks.items where title = 'A task for the whole Organization')),
  1::bigint,
  'TK-S1-08: a task with no scope is read only by whoever reaches the whole Organization: the Owner reads it');

select app.set_request_context('f1000000-0000-4000-8000-000000000004');

select is(
  (select count(*) from tasks.items),
  0::bigint,
  'TK-S1-07: another Organization''s Owner reads none of this Organization''s tasks');

select throws_ok(
  $$insert into tasks.items (organization_id, scope_id, department_key, title)
    values ('f2000000-0000-4000-8000-000000000001', null, 'general', 'Into somebody else''s Organization')$$,
  '42501', NULL,
  'TK-S1-07: nor writes one');

select app.set_request_context('f1000000-0000-4000-8000-000000000003');

select is(
  (select count(*) from tasks.items),
  0::bigint,
  'TK-S1-05: a Staff Member who reaches everything and holds no tasks permission reads none');

select throws_ok(
  $$insert into tasks.items (organization_id, scope_id, department_key, title)
    values ('f2000000-0000-4000-8000-000000000001', null, 'general', 'Without the permission')$$,
  '42501', NULL,
  'TK-S1-05: and raises none');

select app.set_request_context('f1000000-0000-4000-8000-000000000002');

select throws_ok(
  $$update tasks.items set department_key = 'finance' where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  '42501', NULL,
  'TK-S1-18: where a task belongs, its department, creator and source are in no update grant: department');

select throws_ok(
  $$update tasks.items set scope_id = 'f3000000-0000-4000-8000-000000000002' where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  '42501', NULL,
  'TK-S1-18: where a task belongs, its department, creator and source are in no update grant: place');

select throws_ok(
  $$update tasks.items set created_by = 'f1000000-0000-4000-8000-000000000004' where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  '42501', NULL,
  'TK-S1-18: where a task belongs, its department, creator and source are in no update grant: creator');

select throws_ok(
  $$update tasks.items set source_type = 'maintenance_request', source_id = gen_random_uuid() where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  '42501', NULL,
  'TK-S1-18: where a task belongs, its department, creator and source are in no update grant: source');

select throws_ok(
  $$update tasks.items set status_reason = 'a reason with no status to explain' where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  '23514', NULL,
  'TK-S1-18: and a reason changes only with a status that needs one');

select lives_ok(
  $$insert into tasks.comments (organization_id, task_id, body)
    values ('f2000000-0000-4000-8000-000000000001', (select id from tasks.items where title = 'Replace the corridor light'), 'The part is on order')$$,
  'TK-S1-25: a comment is written by whoever works the task');

select results_eq(
  $$select author_user_id from tasks.comments where task_id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  $$values ('f1000000-0000-4000-8000-000000000002'::uuid)$$,
  'TK-S1-25: and the database says who');

select throws_ok(
  $$insert into tasks.comments (organization_id, task_id, body, author_user_id)
    values ('f2000000-0000-4000-8000-000000000001', (select id from tasks.items where title = 'Replace the corridor light'), 'In another''s name', 'f1000000-0000-4000-8000-000000000004')$$,
  '42501', NULL,
  'TK-S1-25: nobody writes a comment in somebody else''s name: the column is not granted');

select throws_ok(
  $$update tasks.comments set body = 'rewritten'$$,
  '42501', NULL,
  'TK-S1-26: a comment cannot be updated or deleted: by a request');

select throws_ok(
  $$delete from tasks.comments$$,
  '42501', NULL,
  'TK-S1-26: a comment cannot be updated or deleted: nor deleted');

select throws_ok(
  $$delete from tasks.items where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  '42501', NULL,
  'TK-S1-35: no task, comment or handover can be deleted by the application role: a task');

select lives_ok(
  $$insert into tasks.shift_handovers (organization_id, scope_id, department_key, shift_label, shift_date, summary, open_task_ids)
    select 'f2000000-0000-4000-8000-000000000001'::uuid, 'f3000000-0000-4000-8000-000000000001'::uuid, 'maintenance', 'night', current_date, 'The corridor light is waiting for a part', array[id]
      from tasks.items where title = 'Replace the corridor light'$$,
  'TK-S1-29: a handover is written by a Staff Member who holds tasks.handover');

select throws_ok(
  $$update tasks.shift_handovers set summary = 'rewritten'$$,
  '42501', NULL,
  'TK-S1-35: no task, comment or handover can be deleted by the application role: the words of a handover are in no update grant');

select throws_ok(
  $$delete from tasks.shift_handovers$$,
  '42501', NULL,
  'TK-S1-35: no task, comment or handover can be deleted by the application role: nor is a handover');

select throws_ok(
  $$update tasks.shift_handovers set acknowledged_by = 'f1000000-0000-4000-8000-000000000002'$$,
  '23514', NULL,
  'TK-S1-33: the author cannot acknowledge their own note');

select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$update tasks.shift_handovers set acknowledged_by = 'f1000000-0000-4000-8000-000000000004' where id = (select id from tasks.shift_handovers where summary like 'The corridor light%')$$,
  'TK-S1-32: somebody other than the author acknowledges it, and the database writes who: even naming another person');

select results_eq(
  $$select acknowledged_by from tasks.shift_handovers where id = (select id from tasks.shift_handovers where summary like 'The corridor light%')$$,
  $$values ('f1000000-0000-4000-8000-000000000001'::uuid)$$,
  'TK-S1-32: the acknowledger is the acting user, not the one the request named');

select throws_ok(
  $$update tasks.shift_handovers set acknowledged_at = now() where id = (select id from tasks.shift_handovers where summary like 'The corridor light%')$$,
  '55000', NULL,
  'TK-S1-32: and a note is acknowledged once');

select app.set_request_context('f1000000-0000-4000-8000-000000000007');

select is(
  (select count(*) from tasks.shift_handovers),
  0::bigint,
  'TK-S1-06: a Staff Member who does not reach the Property reads none of its handovers');

-- The assignee loses reach after the task was assigned.
set local role none;
update public.property_assignments
   set status = 'revoked', revoked_at = now()
 where id = 'f9000000-0000-4000-8000-000000000001';
set local role ranza_app;
select app.set_request_context('f1000000-0000-4000-8000-000000000008');

select is(
  (select count(*) from tasks.items),
  0::bigint,
  'TK-S1-10: a task stays with an assignee who has since lost reach of the Property: who then reads none of it');

select app.set_request_context('f1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$update tasks.items set priority = 'high' where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  'TK-S1-10: a task stays with an assignee who has since lost reach of the Property: and the task is still worked, because reach is asked when somebody is assigned and not afterwards');

select results_eq(
  $$select assignee_user_id from tasks.items where id = (select id from tasks.items where title = 'Replace the corridor light')$$,
  $$values ('f1000000-0000-4000-8000-000000000008'::uuid)$$,
  'TK-S1-10: and is still theirs');

select throws_ok(
  $$update tasks.items set assignee_user_id = 'f1000000-0000-4000-8000-000000000008' where id = (select id from tasks.items where title = 'A task at the other Property')$$,
  '23514', NULL,
  'TK-S1-09: but somebody who does not reach the place is not assigned to it');

set local role none;

select throws_ok(
  $$update tasks.comments set body = 'rewritten'$$,
  '42501', NULL,
  'TK-S1-26: a comment cannot be updated or deleted: not even by the owner role');

select throws_ok(
  $$truncate tasks.comments cascade$$,
  '42501', NULL,
  'TK-S1-26: a comment cannot be updated or deleted: nor truncated');

select throws_ok(
  $$delete from tasks.items$$,
  '42501', NULL,
  'TK-S1-35: no task, comment or handover can be deleted by the application role: nor by the owner role');

select throws_ok(
  $$update tasks.shift_handovers set summary = 'rewritten'$$,
  '23514', NULL,
  'TK-S1-35: no task, comment or handover can be deleted by the application role: what a note said is never rewritten, even by the owner role');

select is(
  (select count(*) from pg_class as c
     join pg_namespace as n on n.oid = c.relnamespace
     cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) as acl
     join pg_roles as r on r.oid = acl.grantee
    where n.nspname = 'tasks' and c.relkind = 'r'
      and r.rolname in ('ranza_worker', 'ranza_auth')),
  0::bigint,
  'TK-S1-07: the worker and the sign-in role hold no privilege on the tasks tables');

select * from finish();
rollback;
