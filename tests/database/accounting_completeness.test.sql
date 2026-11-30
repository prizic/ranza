-- Accounting completeness: periods and the period lock, reversal pairing,
-- manual adjusting entries, the AR and AP subledgers, and payroll posted to the
-- ledger (blueprint 5.10, ADR 0078).
--
-- Proves:
--   - the permission finance.manage_accounting belongs to Owner and Finance and
--     to nobody else shipped (GL-S1-01)
--   - a period is created, closed and reopened only through definers that ask
--     the Organization, whole reach, the permission and the finance capability
--     (GL-S1-02 .. GL-S1-12)
--   - a closed period refuses a person's entry (RZA01) and moves the worker's
--     to the first open day while remembering the day it asked for
--     (GL-S2-01 .. GL-S2-05)
--   - a manual entry balances, names real accounts, and is a whole number of
--     minor units (GL-S3-01 .. GL-S3-11)
--   - a reversal is the exact mirror, single-use, dated in an open period, and
--     only for entries that have no document to disagree with
--     (GL-S4-01 .. GL-S4-12)
--
-- Every date is relative to the Organization's own today, never a fixed one.

begin;
select plan(73);

-- ---------------------------------------------------------------------------
-- Fixtures, written as the table owner
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('a1000001-0000-4000-8000-000000000001', 'gl-owner-a@example.test'),
  ('a1000001-0000-4000-8000-000000000002', 'gl-owner-b@example.test'),
  ('a1000001-0000-4000-8000-000000000003', 'gl-finance-a@example.test'),
  ('a1000001-0000-4000-8000-000000000004', 'gl-finance-assigned-a@example.test'),
  ('a1000001-0000-4000-8000-000000000005', 'gl-frontdesk-a@example.test'),
  ('a1000001-0000-4000-8000-000000000006', 'gl-reader-a@example.test'),
  ('a1000001-0000-4000-8000-000000000007', 'gl-manager-a@example.test');

insert into public.organizations (id, name, status) values
  ('a2000002-0000-4000-8000-000000000001', 'GL Org A', 'active'),
  ('a2000002-0000-4000-8000-000000000002', 'GL Org B', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('a4000004-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001', 'GL Property A', 'TRY'),
  ('a4000004-0000-4000-8000-000000000002', 'a2000002-0000-4000-8000-000000000002', 'GL Property B', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('a2000002-0000-4000-8000-000000000001', 'active'),
  ('a2000002-0000-4000-8000-000000000002', 'active');

insert into public.entitlements (organization_id, module_key) values
  ('a2000002-0000-4000-8000-000000000001', 'billing_folios'),
  ('a2000002-0000-4000-8000-000000000002', 'billing_folios');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('a4000004-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001', 'finance', true),
  ('a4000004-0000-4000-8000-000000000002', 'a2000002-0000-4000-8000-000000000002', 'finance', true);

-- A role an Organization wrote: it reads the ledger and keeps nothing of it.
insert into public.staff_roles
  (scope_id, key, organization_id, name, permissions) values
  ('a2000002-0000-4000-8000-000000000001', 'ledger_reader',
   'a2000002-0000-4000-8000-000000000001', 'Night auditor',
   array['finance.view_ledger']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('a2000002-0000-4000-8000-000000000001', 'a1000001-0000-4000-8000-000000000001',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('a2000002-0000-4000-8000-000000000002', 'a1000001-0000-4000-8000-000000000002',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('a2000002-0000-4000-8000-000000000001', 'a1000001-0000-4000-8000-000000000003',
   'finance', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('a2000002-0000-4000-8000-000000000001', 'a1000001-0000-4000-8000-000000000004',
   'finance', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('a2000002-0000-4000-8000-000000000001', 'a1000001-0000-4000-8000-000000000005',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('a2000002-0000-4000-8000-000000000001', 'a1000001-0000-4000-8000-000000000006',
   'ledger_reader', 'a2000002-0000-4000-8000-000000000001', 'organization_wide'),
  ('a2000002-0000-4000-8000-000000000001', 'a1000001-0000-4000-8000-000000000007',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('a4000004-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001',
   'a1000001-0000-4000-8000-000000000004');

select finance.ensure_default_accounts('a2000002-0000-4000-8000-000000000001');
select finance.ensure_default_accounts('a2000002-0000-4000-8000-000000000002');

create temp table gl_acct as
  select organization_id, code, id from finance.accounts;
grant select on gl_acct to ranza_app, ranza_worker;

-- The day it is for Organization A. Every period below is built from it.
create temp table gl_day as
  select app.hr_today('a2000002-0000-4000-8000-000000000001', null) as today;
grant select on gl_day to ranza_app, ranza_worker;

create temp table gl_ids (name text primary key, id uuid);
grant select, insert on gl_ids to ranza_app, ranza_worker;

-- One Folio line in a day that a period will close over, so the worker's late
-- posting is exercised through the real function and not only the trigger.
insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('a5000005-0000-4000-8000-000000000001', 'a4000004-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001', 'GL-101', 'room', 2);

insert into public.stays (id, property_id, organization_id, accommodation_unit_id, stay_type, status, starts_on, ends_on) values
  ('a6000006-0000-4000-8000-000000000001', 'a4000004-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001', 'a5000005-0000-4000-8000-000000000001', 'guest', 'in_house',
   (select today from gl_day), (select today from gl_day) + 3);

insert into public.folios (id, property_id, organization_id, stay_id, currency) values
  ('a7000007-0000-4000-8000-000000000001', 'a4000004-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001', 'a6000006-0000-4000-8000-000000000001', 'TRY');

insert into public.folio_lines
  (id, organization_id, property_id, folio_id, line_type, description, amount_minor, source, business_date)
values
  ('a8000008-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001',
   'a4000004-0000-4000-8000-000000000001', 'a7000007-0000-4000-8000-000000000001',
   'charge', 'GL late room night', 45000, 'room_night', (select today from gl_day) - 60);

create temp table gl_events as
  select id as event_id from outbox.events
   where (payload ->> 'lineId')::uuid = 'a8000008-0000-4000-8000-000000000001';
grant select on gl_events to ranza_worker;

-- ---------------------------------------------------------------------------
-- 1. The permission and who ships with it (GL-S1-01)
-- ---------------------------------------------------------------------------

select is(
  (select module_key from public.staff_permissions where key = 'finance.manage_accounting'),
  'billing_folios',
  'GL-S1-01: finance.manage_accounting is in the catalogue under billing_folios');

select set_eq(
  $$select key from public.staff_roles
     where organization_id is null and 'finance.manage_accounting' = any (permissions)$$,
  array['owner', 'finance'],
  'GL-S1-01: Owner and Finance hold finance.manage_accounting; Manager, Front desk and Housekeeping do not');

select set_eq(
  $$select code from finance.accounts
     where organization_id = 'a2000002-0000-4000-8000-000000000001'
       and code in ('2000', '2100', '2110', '3000', '5000', '5100')$$,
  array['2000', '2100', '2110', '3000', '5000', '5100'],
  'GL-S1-01: the chart holds the six accounts the new postings need');

-- ---------------------------------------------------------------------------
-- 2. Grants: a request reads periods and writes none (GL-S1-02)
-- ---------------------------------------------------------------------------

select is_empty(
  $$select table_name || ' ' || privilege_type
      from information_schema.table_privileges
     where table_schema = 'finance' and table_name = 'accounting_periods'
       and grantee in ('ranza_app', 'ranza_worker', 'PUBLIC')
       and privilege_type <> 'SELECT'
    union all
    select table_name || '.' || column_name || ' ' || privilege_type
      from information_schema.column_privileges
     where table_schema = 'finance' and table_name = 'accounting_periods'
       and grantee in ('ranza_app', 'ranza_worker', 'PUBLIC')
       and privilege_type <> 'SELECT'$$,
  'GL-S1-02: ranza_app holds SELECT on accounting_periods and nothing that writes, and the worker and PUBLIC hold nothing that writes');

select ok(
  not has_table_privilege('ranza_worker', 'finance.accounting_periods', 'SELECT'),
  'GL-S1-02: ranza_worker cannot read the periods; the lock is a definer trigger');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace in ('app'::regnamespace, 'finance'::regnamespace)
       and p.proname in ('reverse_journal_entry', 'post_manual_journal_entry',
                         'create_accounting_period', 'close_accounting_period',
                         'reopen_accounting_period')
       and (not p.prosecdef or not (p.proconfig @> array['search_path=""'])
            or exists (select 1 from aclexplode(p.proacl) acl
                        where acl.privilege_type = 'EXECUTE'
                          and acl.grantee not in (p.proowner, 'ranza_app'::regrole)))$$,
  'GL-S1-02: the five commands are definers with an empty search_path, executable by the owner and ranza_app alone');

select is_empty(
  $$select p.proname::text
      from pg_proc p
     where p.pronamespace = 'finance'::regnamespace
       and p.proname in ('caller_keeps_the_books', 'post_mirror_entry')
       and exists (select 1 from aclexplode(p.proacl) acl
                    where acl.privilege_type = 'EXECUTE'
                      and acl.grantee <> p.proowner)$$,
  'GL-S1-02: the two helpers are executable by nobody but their owner');

-- ---------------------------------------------------------------------------
-- 3. Creating a period (GL-S1-03 .. GL-S1-07)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

insert into gl_ids
select 'p1', app.create_accounting_period(
  'a2000002-0000-4000-8000-000000000001', 'GL-P1', 'First period',
  (select today from gl_day) - 80, (select today from gl_day) - 51);

insert into gl_ids
select 'p2', app.create_accounting_period(
  'a2000002-0000-4000-8000-000000000001', 'GL-P2', 'Second period',
  (select today from gl_day) - 50, (select today from gl_day) - 21);

insert into gl_ids
select 'p3', app.create_accounting_period(
  'a2000002-0000-4000-8000-000000000001', 'GL-P3', 'Current period',
  (select today from gl_day) - 20, (select today from gl_day) + 30);

select is(
  (select count(*)::int from finance.accounting_periods
    where organization_id = 'a2000002-0000-4000-8000-000000000001'),
  3,
  'GL-S1-03: an Owner creates periods and reads them back through the policy');

select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-X', 'Overlap',
      (select today from gl_day) - 30, (select today from gl_day) - 10)$$,
  'RZA02', NULL,
  'GL-S1-04: a period overlapping another of the Organization is refused');

select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-P1', 'Same code',
      (select today from gl_day) + 40, (select today from gl_day) + 50)$$,
  'RZA02', NULL,
  'GL-S1-04: a period code is used once per Organization');

select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-Y', 'Backwards',
      (select today from gl_day) + 60, (select today from gl_day) + 50)$$,
  'RZA02', NULL,
  'GL-S1-04: a period that ends before it starts is refused');

select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'bad code!', 'Bad code',
      (select today from gl_day) + 60, (select today from gl_day) + 70)$$,
  'RZA02', NULL,
  'GL-S1-04: a period code is short and made of letters, digits and . _ -');

select throws_ok(
  $$update finance.accounting_periods set status = 'closed'$$,
  '42501', NULL,
  'GL-S1-05: an Owner cannot update a period through the table; the command is the only way');

reset role;

select throws_ok(
  $$update finance.accounting_periods set ends_on = ends_on + 1$$,
  '42501', NULL,
  'GL-S1-05: not even the owner of the table moves a period''s dates');

select throws_ok(
  $$delete from finance.accounting_periods$$,
  '42501', NULL,
  'GL-S1-05: nor deletes a period');

-- Who may not (GL-S1-06): every refusal is one answer, 42501, whatever the reason.
set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000006');
select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-R', 'Reader',
      (select today from gl_day) + 60, (select today from gl_day) + 70)$$,
  '42501', NULL,
  'GL-S1-06: a Staff Member who reads the ledger and holds no accounting permission cannot create a period');

select app.set_request_context('a1000001-0000-4000-8000-000000000007');
select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-M', 'Manager',
      (select today from gl_day) + 60, (select today from gl_day) + 70)$$,
  '42501', NULL,
  'GL-S1-06: a Manager reads the books and does not close them');

select app.set_request_context('a1000001-0000-4000-8000-000000000005');
select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-F', 'Front desk',
      (select today from gl_day) + 60, (select today from gl_day) + 70)$$,
  '42501', NULL,
  'GL-S1-06: the front desk cannot create a period');

select app.set_request_context('a1000001-0000-4000-8000-000000000004');
select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-A', 'Assigned',
      (select today from gl_day) + 60, (select today from gl_day) + 70)$$,
  '42501', NULL,
  'GL-S1-06: Finance assigned to one Property does not reach the whole Organization and cannot create a period');

select app.set_request_context('a1000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.create_accounting_period('a2000002-0000-4000-8000-000000000001', 'GL-B', 'Another Organization',
      (select today from gl_day) + 60, (select today from gl_day) + 70)$$,
  '42501', NULL,
  'GL-S1-06: the Owner of another Organization cannot create a period in this one');

select is(
  (select count(*)::int from finance.accounting_periods),
  0,
  'GL-S1-07: and the other Organization''s Owner reads none of this one''s periods');

reset role;

-- ---------------------------------------------------------------------------
-- 4. Closing (GL-S1-08 .. GL-S1-10)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.close_accounting_period((select id from gl_ids where name = 'p3'))$$,
  'RZA05', NULL,
  'GL-S1-08: a period that has not ended cannot be closed');

reset role;
set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000007');
select throws_ok(
  $$select app.close_accounting_period((select id from gl_ids where name = 'p1'))$$,
  '42501', NULL,
  'GL-S1-09: a Manager cannot close a period');
select throws_ok(
  $$select app.close_accounting_period('00000000-0000-4000-8000-0000000000ff')$$,
  '42501', NULL,
  'GL-S1-09: a period that does not exist is refused as a period that may not be closed there');
reset role;

-- Something to count in the first period, written as the owner, before it closes.
insert into finance.journal_entries
  (id, organization_id, entry_date, currency, description, source_type, source_id)
values
  ('a9000009-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001',
   (select today from gl_day) - 70, 'TRY', 'GL seed entry in the first period',
   'manual_adjustment', 'a9000009-0000-4000-8000-0000000000a1');
insert into finance.journal_lines
  (organization_id, journal_entry_id, account_id, direction, amount_minor, line_number)
values
  ('a2000002-0000-4000-8000-000000000001', 'a9000009-0000-4000-8000-000000000001',
   (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'debit', 1250, 1),
  ('a2000002-0000-4000-8000-000000000001', 'a9000009-0000-4000-8000-000000000001',
   (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'credit', 1250, 2);

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000003');
select lives_ok(
  $$select app.close_accounting_period((select id from gl_ids where name = 'p1'), 'March is final')$$,
  'GL-S1-10: Finance closes a period that has ended');
reset role;

select is(
  (select close_snapshot from finance.accounting_periods where id = (select id from gl_ids where name = 'p1')),
  '[{"currency": "TRY", "entryCount": 1, "debitMinor": 1250, "creditMinor": 1250}]'::jsonb,
  'GL-S1-10: closing writes down, per currency, how many entries and the equal totals debited and credited');

select is(
  (select status || ' ' || closed_by::text || ' ' || close_note
     from finance.accounting_periods where id = (select id from gl_ids where name = 'p1')),
  'closed a1000001-0000-4000-8000-000000000003 March is final',
  'GL-S1-10: it records who closed it and the note');

select is(
  (select count(*)::int from audit.records
    where action = 'ledger.period_closed'
      and subject_id = (select id from gl_ids where name = 'p1')
      and actor_id = 'a1000001-0000-4000-8000-000000000003'),
  1,
  'GL-S1-10: and the audit log holds the close');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000003');
select throws_ok(
  $$select app.close_accounting_period((select id from gl_ids where name = 'p1'))$$,
  'RZA05', NULL,
  'GL-S1-08: closing a period twice is refused');
reset role;

-- ---------------------------------------------------------------------------
-- 5. The lock (GL-S2-01 .. GL-S2-05)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day) - 60, 'TRY', 'Late adjustment', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 100),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 100))),
  'RZA01', NULL,
  'GL-S2-01: a person cannot post an entry dated inside a closed period');

reset role;

select throws_ok(
  $$insert into finance.journal_entries
      (organization_id, entry_date, currency, description, source_type, source_id)
    values ('a2000002-0000-4000-8000-000000000001', (select today from gl_day) - 51,
            'TRY', 'On the last day of the closed period', 'manual_adjustment', gen_random_uuid())$$,
  'RZA01', NULL,
  'GL-S2-01: the period''s first and last days are inside it, and the owner of the table is refused as well');

select lives_ok(
  $$insert into finance.journal_entries
      (organization_id, entry_date, currency, description, source_type, source_id)
    values ('a2000002-0000-4000-8000-000000000001', (select today from gl_day) - 50,
            'TRY', 'On the first day of the open period after it', 'manual_adjustment', gen_random_uuid())$$,
  'GL-S2-02: the first day after a closed period is open');

select lives_ok(
  $$insert into finance.journal_entries
      (organization_id, entry_date, currency, description, source_type, source_id)
    values ('a2000002-0000-4000-8000-000000000001', date '2001-01-01',
            'TRY', 'Before any period exists', 'manual_adjustment', gen_random_uuid())$$,
  'GL-S2-02: a date no period covers is not locked');

select lives_ok(
  $$insert into finance.journal_entries
      (organization_id, entry_date, currency, description, source_type, source_id)
    values ('a2000002-0000-4000-8000-000000000002', (select today from gl_day) - 60,
            'TRY', 'Another Organization, same date', 'manual_adjustment', gen_random_uuid())$$,
  'GL-S2-02: the lock is the Organization''s own; another Organization''s period is not its concern');

-- The worker: through the real function, with a line dated in the closed period.
set local role ranza_worker;
select app.set_worker_context('a2000002-0000-4000-8000-000000000001', 'gl-test');
insert into gl_ids
select 'late_entry', app.post_folio_line_to_ledger((select event_id from gl_events));
reset role;

-- The worker's context is transaction-local and this suite is one transaction:
-- drop it, or every person below would be treated as the worker.
select set_config('app.worker_organization_id', '', true);

select is(
  (select entry_date from finance.journal_entries where id = (select id from gl_ids where name = 'late_entry')),
  (select today from gl_day) - 50,
  'GL-S2-03: a worker posting for a closed day is dated on the day after the closed span, not refused');

select is(
  (select redated_from from finance.journal_entries where id = (select id from gl_ids where name = 'late_entry')),
  (select today from gl_day) - 60,
  'GL-S2-03: and the entry keeps the date it asked for');

select is(
  (select count(*)::int from finance.journal_lines where journal_entry_id = (select id from gl_ids where name = 'late_entry')),
  2,
  'GL-S2-03: and it is the two balanced lines the Folio line owes');

select is(
  (select redated_from from finance.journal_entries where id = 'a9000009-0000-4000-8000-000000000001'),
  NULL::date,
  'GL-S2-04: an entry that was not moved carries no original date');

-- ---------------------------------------------------------------------------
-- 6. A manual adjusting entry (GL-S3-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'Unbalanced', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 1000),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 999))),
  'RZA07', NULL,
  'GL-S3-01: an entry whose debits and credits differ by one minor unit is refused');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'Fractional', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 10.5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 10.5))),
  'RZA02', NULL,
  'GL-S3-02: an amount that is not a whole number of minor units is refused, never rounded');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'Negative', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', -5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', -5))),
  'RZA02', NULL,
  'GL-S3-02: a negative amount is refused; direction says which side');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'One line', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 5))),
  'RZA02', NULL,
  'GL-S3-03: an entry has at least two lines');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'Foreign account', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000002'), 'direction', 'credit', 'amountMinor', 5))),
  'RZA02', NULL,
  'GL-S3-04: a line may not name another Organization''s account');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'no', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 5))),
  'RZA02', NULL,
  'GL-S3-05: an entry needs a memo of three characters at least');

select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'try', 'Lower case currency', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 5))),
  'RZA02', NULL,
  'GL-S3-06: a currency is three capital letters');

insert into gl_ids
select 'manual', app.post_manual_journal_entry(
  'a2000002-0000-4000-8000-000000000001', (select today from gl_day), 'TRY', 'Opening capital',
  jsonb_build_array(
    jsonb_build_object('accountId', (select id from gl_acct where code = '1010' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 500000, 'description', 'Bank'),
    jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 300000),
    jsonb_build_object('accountId', (select id from gl_acct where code = '2000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 200000)));

select is(
  (select count(*)::int from finance.journal_lines where journal_entry_id = (select id from gl_ids where name = 'manual')),
  3,
  'GL-S3-07: a balanced three-line entry posts');

select is(
  (select sum(amount_minor) filter (where direction = 'debit') = sum(amount_minor) filter (where direction = 'credit')
     from finance.journal_lines where journal_entry_id = (select id from gl_ids where name = 'manual')),
  true,
  'GL-S3-07: and its debits equal its credits to the minor unit');

select is(
  (select source_type || ' ' || created_by::text from finance.journal_entries where id = (select id from gl_ids where name = 'manual')),
  'manual_adjustment a1000001-0000-4000-8000-000000000001',
  'GL-S3-08: it is a manual adjustment and names who posted it');

reset role;

select is(
  (select reason from audit.records where action = 'ledger.manual_entry_posted'
     and subject_id = (select id from gl_ids where name = 'manual')),
  'Opening capital',
  'GL-S3-09: and the audit log holds who and why');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000007');
select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'Manager tries', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 5))),
  '42501', NULL,
  'GL-S3-10: a Manager cannot post an adjusting entry');

select app.set_request_context('a1000001-0000-4000-8000-000000000004');
select throws_ok(
  format($$select app.post_manual_journal_entry('a2000002-0000-4000-8000-000000000001',
      (select today from gl_day), 'TRY', 'Assigned finance tries', %L::jsonb)$$,
    jsonb_build_array(
      jsonb_build_object('accountId', (select id from gl_acct where code = '1000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'debit', 'amountMinor', 5),
      jsonb_build_object('accountId', (select id from gl_acct where code = '3000' and organization_id = 'a2000002-0000-4000-8000-000000000001'), 'direction', 'credit', 'amountMinor', 5))),
  '42501', NULL,
  'GL-S3-10: Finance without whole-Organization reach cannot post an adjusting entry');
reset role;

-- ---------------------------------------------------------------------------
-- 7. Reversal pairing (GL-S4-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'manual'), (select today from gl_day), '')$$,
  'RZA02', NULL,
  'GL-S4-01: a reversal needs a reason');

select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'manual'), (select today from gl_day) - 1, 'Dated before the entry')$$,
  'RZA02', NULL,
  'GL-S4-02: a reversal is dated on or after the entry it reverses');

select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'late_entry'), (select today from gl_day), 'Reverse a folio entry')$$,
  'RZA03', NULL,
  'GL-S4-03: an entry made from a Folio line is corrected on the Folio, not here');

select throws_ok(
  $$select app.reverse_journal_entry('a9000009-0000-4000-8000-000000000001', (select today from gl_day) - 65, 'Mirror dated inside the closed period')$$,
  'RZA01', NULL,
  'GL-S4-04: the mirror of an entry in a closed period is dated in an open one; a date inside the closed period is refused');

insert into gl_ids
select 'reversal', app.reverse_journal_entry(
  (select id from gl_ids where name = 'manual'), (select today from gl_day), 'Entered in error');

select is(
  (select count(*)::int from finance.journal_lines mirror
     join finance.journal_lines original
       on original.account_id = mirror.account_id
      and original.line_number = mirror.line_number
      and original.amount_minor = mirror.amount_minor
      and original.direction <> mirror.direction
    where mirror.journal_entry_id = (select id from gl_ids where name = 'reversal')
      and original.journal_entry_id = (select id from gl_ids where name = 'manual')),
  3,
  'GL-S4-05: the reversal is the exact mirror: same accounts, same amounts, every direction swapped');

select is(
  (select reverses_entry_id from finance.journal_entries where id = (select id from gl_ids where name = 'reversal')),
  (select id from gl_ids where name = 'manual'),
  'GL-S4-05: and it names the entry it reverses');

select is(
  (select sum(case direction when 'debit' then amount_minor else -amount_minor end)::int
     from finance.journal_lines
    where journal_entry_id in ((select id from gl_ids where name = 'manual'),
                               (select id from gl_ids where name = 'reversal'))),
  0,
  'GL-S4-05: the pair nets to nothing');

select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'manual'), (select today from gl_day), 'Twice')$$,
  'RZA04', NULL,
  'GL-S4-06: an entry is reversed at most once');

select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'reversal'), (select today from gl_day), 'Reverse the reversal')$$,
  'RZA03', NULL,
  'GL-S4-07: a reversal is never itself reversed');

reset role;

select throws_ok(
  $$insert into finance.journal_entries
      (organization_id, entry_date, currency, description, source_type, source_id, reverses_entry_id)
    values ('a2000002-0000-4000-8000-000000000001', (select today from gl_day), 'TRY',
            'A second mirror written around the command', 'journal_reversal', gen_random_uuid(),
            (select id from gl_ids where name = 'manual'))$$,
  '23505', NULL,
  'GL-S4-06: and the database holds it: a second entry naming the same original is refused by the unique index');

select is(
  (select reason from audit.records where action = 'ledger.entry_reversed'
     and subject_id = (select id from gl_ids where name = 'manual')),
  'Entered in error',
  'GL-S4-08: the reversal records who and why');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000006');
select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'manual'), (select today from gl_day), 'A reader tries')$$,
  '42501', NULL,
  'GL-S4-09: a Staff Member who only reads the ledger cannot reverse');

select app.set_request_context('a1000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'manual'), (select today from gl_day), 'Another Organization')$$,
  '42501', NULL,
  'GL-S4-09: nor can another Organization''s Owner, who is told the same thing as for an entry that does not exist');
reset role;

select throws_ok(
  $$update finance.journal_entries set description = 'Rewritten'$$,
  '42501', NULL,
  'GL-S4-10: a journal entry is still append-only for every role, the owner included');

select throws_ok(
  $$delete from finance.journal_lines$$,
  '42501', NULL,
  'GL-S4-10: and so is a journal line');

-- ---------------------------------------------------------------------------
-- 8. Reopening (GL-S1-11, GL-S1-12)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.reopen_accounting_period((select id from gl_ids where name = 'p1'), '  ')$$,
  'RZA02', NULL,
  'GL-S1-11: reopening a period needs a reason');

select throws_ok(
  $$select app.reopen_accounting_period((select id from gl_ids where name = 'p3'), 'It was never closed')$$,
  'RZA05', NULL,
  'GL-S1-11: a period that is open is not reopened');

select lives_ok(
  $$select app.reopen_accounting_period((select id from gl_ids where name = 'p1'), 'A supplier invoice arrived late')$$,
  'GL-S1-12: an Owner reopens a closed period with a reason');

reset role;

select is(
  (select status || ' ' || reopen_reason from finance.accounting_periods where id = (select id from gl_ids where name = 'p1')),
  'open A supplier invoice arrived late',
  'GL-S1-12: the period is open and says why');

select is(
  (select reason from audit.records where action = 'ledger.period_reopened'
     and subject_id = (select id from gl_ids where name = 'p1')),
  'A supplier invoice arrived late',
  'GL-S1-12: the audit log holds the reopen and its reason');

select lives_ok(
  $$insert into finance.journal_entries
      (organization_id, entry_date, currency, description, source_type, source_id)
    values ('a2000002-0000-4000-8000-000000000001', (select today from gl_day) - 60,
            'TRY', 'Posted into a reopened period', 'manual_adjustment', gen_random_uuid())$$,
  'GL-S2-05: once reopened, an entry dated inside it is accepted again');

select is(
  (select count(*)::int from finance.journal_entries where id = 'a9000009-0000-4000-8000-000000000001'),
  1,
  'GL-S1-12: and nothing that was posted was touched by closing or reopening');

select finish();
rollback;
