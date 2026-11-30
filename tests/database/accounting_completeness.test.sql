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
select plan(166);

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
   where payload ->> 'lineId' = 'a8000008-0000-4000-8000-000000000001';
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
select lives_ok(
  $$select app.post_folio_line_to_ledger((select event_id from gl_events))$$,
  'GL-S2-03: a worker posting for a day in a closed period is accepted, not refused');
reset role;

insert into gl_ids
select 'late_entry', entry.id from finance.journal_entries as entry
 where entry.source_type = 'folio_line'
   and entry.source_id = 'a8000008-0000-4000-8000-000000000001';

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

-- ---------------------------------------------------------------------------
-- 9. Receivables (GL-S5-*)
-- ---------------------------------------------------------------------------

-- A second closed period, so an invoice can be dated inside one.
set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000003');
select app.close_accounting_period((select id from gl_ids where name = 'p2'), 'Closed for the subledger tests');
reset role;

select is_empty(
  $$select c.relname || ' ' || a.privilege_type
      from pg_class c cross join lateral aclexplode(c.relacl) a
     where c.relnamespace = 'finance'::regnamespace
       and c.relname in ('ar_invoices', 'ar_allocations', 'ar_invoice_voids',
                         'ap_bills', 'ap_allocations', 'ap_bill_voids',
                         'ar_invoice_standing', 'ap_bill_standing')
       and a.grantee in ('ranza_app'::regrole, 'ranza_worker'::regrole, 0)
       and not (a.grantee = 'ranza_app'::regrole and a.privilege_type = 'SELECT')$$,
  'GL-S5-01: ranza_app holds SELECT on the subledgers and their views and nothing else; the worker and PUBLIC hold nothing');

select is_empty(
  $$select c.relname from pg_class c
     where c.relnamespace = 'finance'::regnamespace
       and c.relname in ('ar_invoices', 'ar_allocations', 'ar_invoice_voids',
                         'ap_bills', 'ap_allocations', 'ap_bill_voids')
       and not (c.relrowsecurity and c.relforcerowsecurity)$$,
  'GL-S5-01: row-level security is enabled and forced on all six subledger tables');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

insert into gl_ids
select 'inv1', app.record_ar_invoice(
  'a2000002-0000-4000-8000-000000000001', 'INV-1001', 'Acme Corporate Travel', 'TR-123456',
  (select today from gl_day) - 15, (select today from gl_day) + 15, 'TRY', 100000);

select is(
  (select status || ' ' || paid_minor || ' ' || outstanding_minor from finance.ar_invoice_standing
    where id = (select id from gl_ids where name = 'inv1')),
  'open 0 100000',
  'GL-S5-02: a new invoice is open, nothing paid, the whole amount outstanding');

reset role;

select results_eq(
  $$select account.code || ' ' || line.direction || ' ' || line.amount_minor
      from finance.journal_lines line
      join finance.accounts account on account.id = line.account_id
      join finance.journal_entries entry on entry.id = line.journal_entry_id
     where entry.source_type = 'ar_invoice'
       and entry.source_id = (select id from gl_ids where name = 'inv1')
     order by line.line_number$$,
  $$values ('1210 debit 100000'), ('4100 credit 100000')$$,
  'GL-S5-02: booking an invoice debits Trade Receivables and credits the revenue account, in the same act');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.record_ar_invoice('a2000002-0000-4000-8000-000000000001', 'INV-1001', 'Another', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5)$$,
  'RZA04', NULL,
  'GL-S5-03: an invoice number is used once per Organization');

select throws_ok(
  $$select app.record_ar_invoice('a2000002-0000-4000-8000-000000000001', 'INV-1002', 'Zero', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 0)$$,
  'RZA02', NULL,
  'GL-S5-03: an invoice for nothing is refused');

select throws_ok(
  $$select app.record_ar_invoice('a2000002-0000-4000-8000-000000000001', 'INV-1003', 'Backwards', null,
      (select today from gl_day) - 5, (select today from gl_day) - 6, 'TRY', 5)$$,
  'RZA02', NULL,
  'GL-S5-03: an invoice falling due before it is issued is refused');

select throws_ok(
  $$select app.record_ar_invoice('a2000002-0000-4000-8000-000000000001', 'INV-1004', 'Wrong account', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5, '1000')$$,
  'RZA02', NULL,
  'GL-S5-03: the credit side of an invoice must be a revenue account');

select throws_ok(
  $$select app.record_ar_invoice('a2000002-0000-4000-8000-000000000001', 'INV-1005', 'In a closed period', null,
      (select today from gl_day) - 30, (select today from gl_day) - 5, 'TRY', 5)$$,
  'RZA01', NULL,
  'GL-S5-04: an invoice dated inside a closed period is refused, and nothing of it is left behind');

select is(
  (select count(*)::int from finance.ar_invoices where invoice_number in ('INV-1004', 'INV-1005')),
  0,
  'GL-S5-04: the refused invoices left no row');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 10, (select today from gl_day) - 1, 'cash', null, 'short')$$,
  'RZA02', NULL,
  'GL-S5-05: a payment carries an idempotency key of eight characters at least');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 10, (select today from gl_day) + 1, 'cash', null, 'key-future-1')$$,
  'RZA02', NULL,
  'GL-S5-05: a payment is not dated in the future');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 10, (select today from gl_day) - 16, 'cash', null, 'key-early-01')$$,
  'RZA02', NULL,
  'GL-S5-05: a payment is not dated before the invoice');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 10, (select today from gl_day) - 1, 'cheque', null, 'key-method-1')$$,
  'RZA02', NULL,
  'GL-S5-05: a payment method is cash, bank transfer or card');

insert into gl_ids
select 'pay1', app.record_ar_payment(
  (select id from gl_ids where name = 'inv1'), 40000, (select today from gl_day) - 1,
  'bank_transfer', 'Wire 8812', 'key-ar-pay-0001');

select is(
  (select status || ' ' || paid_minor || ' ' || outstanding_minor from finance.ar_invoice_standing
    where id = (select id from gl_ids where name = 'inv1')),
  'partially_paid 40000 60000',
  'GL-S5-06: a part payment makes the invoice partially paid with the rest outstanding, derived from the rows');

select lives_ok(
  $$insert into gl_ids select 'pay1_again', app.record_ar_payment(
      (select id from gl_ids where name = 'inv1'), 40000, (select today from gl_day) - 1,
      'bank_transfer', 'Wire 8812', 'key-ar-pay-0001')$$,
  'GL-S5-07: the same key with the same content is accepted again');

select is(
  (select id from gl_ids where name = 'pay1_again'),
  (select id from gl_ids where name = 'pay1'),
  'GL-S5-07: and it returns the payment that exists');

select is(
  (select count(*)::int from finance.ar_allocations where invoice_id = (select id from gl_ids where name = 'inv1')),
  1,
  'GL-S5-07: and no second payment was written');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 41000, (select today from gl_day) - 1,
      'bank_transfer', 'Wire 8812', 'key-ar-pay-0001')$$,
  'RZA04', NULL,
  'GL-S5-07: the same key with other content is refused');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 60001, (select today from gl_day) - 1,
      'cash', null, 'key-ar-over-001')$$,
  'RZA06', NULL,
  'GL-S5-08: a payment one minor unit over what is outstanding is refused');

select lives_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 60000, (select today from gl_day),
      'card', null, 'key-ar-final-01')$$,
  'GL-S5-08: the exact remainder is accepted');

select is(
  (select status || ' ' || outstanding_minor from finance.ar_invoice_standing
    where id = (select id from gl_ids where name = 'inv1')),
  'paid 0',
  'GL-S5-08: and the invoice is paid, with nothing outstanding');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 1, (select today from gl_day),
      'cash', null, 'key-ar-after-01')$$,
  'RZA06', NULL,
  'GL-S5-08: a paid invoice takes nothing more');

select throws_ok(
  $$select app.void_ar_invoice((select id from gl_ids where name = 'inv1'), (select today from gl_day), 'Void after payment')$$,
  'RZA05', NULL,
  'GL-S5-09: an invoice with payments against it cannot be voided');

reset role;

select results_eq(
  $$select account.code || ' ' || line.direction || ' ' || line.amount_minor
      from finance.journal_lines line
      join finance.accounts account on account.id = line.account_id
      join finance.journal_entries entry on entry.id = line.journal_entry_id
     where entry.id = (select journal_entry_id from finance.ar_allocations
                        where id = (select id from gl_ids where name = 'pay1'))
     order by line.line_number$$,
  $$values ('1010 debit 40000'), ('1210 credit 40000')$$,
  'GL-S5-06: a bank transfer debits the bank account and credits Trade Receivables');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

insert into gl_ids
select 'inv2', app.record_ar_invoice(
  'a2000002-0000-4000-8000-000000000001', 'INV-2001', 'Beta Agency', null,
  (select today from gl_day) - 10, (select today from gl_day) + 20, 'EUR', 25000, '4000', 'Group block');

insert into gl_ids
select 'void2', app.void_ar_invoice(
  (select id from gl_ids where name = 'inv2'), (select today from gl_day), 'Raised on the wrong customer');

select is(
  (select status || ' ' || outstanding_minor from finance.ar_invoice_standing
    where id = (select id from gl_ids where name = 'inv2')),
  'voided 0',
  'GL-S5-10: a voided invoice is voided with nothing outstanding');

select throws_ok(
  $$select app.void_ar_invoice((select id from gl_ids where name = 'inv2'), (select today from gl_day), 'Twice')$$,
  'RZA04', NULL,
  'GL-S5-10: an invoice is voided once');

select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv2'), 100, (select today from gl_day), 'cash', null, 'key-ar-void-001')$$,
  'RZA05', NULL,
  'GL-S5-10: a voided invoice takes no payment');

select throws_ok(
  $$select app.reverse_journal_entry((select journal_entry_id from finance.ar_invoices
      where id = (select id from gl_ids where name = 'inv2')), (select today from gl_day), 'Around the void')$$,
  'RZA03', NULL,
  'GL-S5-10: an invoice''s entry is corrected by voiding the invoice, never by reversing its entry');

reset role;

select is(
  (select entry.reverses_entry_id from finance.journal_entries entry
    where entry.id = (select id from gl_ids where name = 'void2')),
  (select journal_entry_id from finance.ar_invoices where id = (select id from gl_ids where name = 'inv2')),
  'GL-S5-10: the void is the mirror entry of the invoice''s, named by reverses_entry_id');

select is(
  (select sum(case line.direction when 'debit' then line.amount_minor else -line.amount_minor end)::int
     from finance.journal_lines line
    where line.journal_entry_id in ((select id from gl_ids where name = 'void2'),
                                    (select journal_entry_id from finance.ar_invoices where id = (select id from gl_ids where name = 'inv2')))),
  0,
  'GL-S5-10: the invoice and its void net to nothing');

select is(
  (select coalesce(sum(case line.direction when 'debit' then line.amount_minor else -line.amount_minor end), 0)::bigint
     from finance.journal_lines line
     join finance.journal_entries entry on entry.id = line.journal_entry_id
    where line.account_id = (select id from gl_acct where code = '1210' and organization_id = 'a2000002-0000-4000-8000-000000000001')
      and entry.currency = 'TRY'),
  (select coalesce(sum(outstanding_minor), 0)::bigint from finance.ar_invoice_standing
    where organization_id = 'a2000002-0000-4000-8000-000000000001' and currency = 'TRY'),
  'GL-S5-11: the receivables subledger''s outstanding equals the control account''s balance, in the currency asked');

select throws_ok(
  $$update finance.ar_invoices set amount_minor = amount_minor + 1$$,
  '42501', NULL,
  'GL-S5-12: an invoice is never updated, not even by the owner of the table');

select throws_ok(
  $$delete from finance.ar_allocations$$,
  '42501', NULL,
  'GL-S5-12: a payment is never deleted');

select throws_ok(
  $$truncate finance.ar_invoice_voids$$,
  '42501', NULL,
  'GL-S5-12: nor are the voids truncated');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');
select throws_ok(
  $$insert into finance.ar_invoices
      (organization_id, invoice_number, counterparty_name, issue_date, due_date, currency, amount_minor,
       revenue_account_id, journal_entry_id, created_by)
    values ('a2000002-0000-4000-8000-000000000001', 'FORGED', 'Forger', current_date, current_date, 'TRY', 1,
            (select id from gl_acct where code = '4100' and organization_id = 'a2000002-0000-4000-8000-000000000001'),
            (select id from gl_ids where name = 'manual'), 'a1000001-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'GL-S5-12: an Owner writing an invoice straight into the table is refused by the grant');

select app.set_request_context('a1000001-0000-4000-8000-000000000007');
select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 1, (select today from gl_day), 'cash', null, 'key-mgr-denied')$$,
  '42501', NULL,
  'GL-S5-13: a Manager cannot record a payment');

select app.set_request_context('a1000001-0000-4000-8000-000000000006');
select is(
  (select count(*)::int from finance.ar_invoices),
  2,
  'GL-S5-13: a Staff Member who reads the ledger sees the invoices (two) and may do nothing with them');
select throws_ok(
  $$select app.record_ar_invoice('a2000002-0000-4000-8000-000000000001', 'INV-READER', 'Reader', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5)$$,
  '42501', NULL,
  'GL-S5-13: but not record one');

select app.set_request_context('a1000001-0000-4000-8000-000000000005');
select is(
  (select count(*)::int from finance.ar_invoices) + (select count(*)::int from finance.ar_invoice_standing),
  0,
  'GL-S5-13: the front desk reads no invoice');

select app.set_request_context('a1000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.record_ar_payment((select id from gl_ids where name = 'inv1'), 1, (select today from gl_day), 'cash', null, 'key-other-org1')$$,
  '42501', NULL,
  'GL-S5-13: another Organization''s Owner cannot touch this one''s invoice, and is told what they would be for one that does not exist');
reset role;

-- ---------------------------------------------------------------------------
-- 10. Payables (GL-S6-*)
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

insert into gl_ids
select 'bill1', app.record_ap_bill(
  'a2000002-0000-4000-8000-000000000001', 'B-77', 'Linen Supplies Ltd', 'TR-998877',
  (select today from gl_day) - 12, (select today from gl_day) + 18, 'TRY', 80000, '5000', 'Bed linen');

select is(
  (select status || ' ' || outstanding_minor || ' ' || expense_account_code from finance.ap_bill_standing
    where id = (select id from gl_ids where name = 'bill1')),
  'open 80000 5000',
  'GL-S6-01: a booked bill is open, owes its whole amount and names its expense account');

reset role;

select results_eq(
  $$select account.code || ' ' || line.direction || ' ' || line.amount_minor
      from finance.journal_lines line
      join finance.accounts account on account.id = line.account_id
      join finance.journal_entries entry on entry.id = line.journal_entry_id
     where entry.source_type = 'ap_bill'
       and entry.source_id = (select id from gl_ids where name = 'bill1')
     order by line.line_number$$,
  $$values ('5000 debit 80000'), ('2000 credit 80000')$$,
  'GL-S6-01: booking a bill debits the expense and credits Accounts Payable');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');

select throws_ok(
  $$select app.record_ap_bill('a2000002-0000-4000-8000-000000000001', 'B-77', 'linen supplies ltd ', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5)$$,
  'RZA04', NULL,
  'GL-S6-02: a vendor''s bill number is used once, whatever its case and spacing');

select lives_ok(
  $$select app.record_ap_bill('a2000002-0000-4000-8000-000000000001', 'B-77', 'Another Supplier', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5)$$,
  'GL-S6-02: and another vendor may send the same number');

select throws_ok(
  $$select app.record_ap_bill('a2000002-0000-4000-8000-000000000001', 'B-78', 'Wrong account', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5, '4100')$$,
  'RZA02', NULL,
  'GL-S6-02: the debit side of a bill must be an expense account');

select throws_ok(
  $$select app.record_ap_bill('a2000002-0000-4000-8000-000000000001', 'B-79', 'In a closed period', null,
      (select today from gl_day) - 40, (select today from gl_day) - 5, 'TRY', 5)$$,
  'RZA01', NULL,
  'GL-S6-03: a bill dated inside a closed period is refused');

insert into gl_ids
select 'bpay1', app.record_ap_payment(
  (select id from gl_ids where name = 'bill1'), 30000, (select today from gl_day) - 2,
  'bank_transfer', 'EFT 1', 'key-ap-pay-0001');

select is(
  (select status || ' ' || paid_minor || ' ' || outstanding_minor from finance.ap_bill_standing
    where id = (select id from gl_ids where name = 'bill1')),
  'partially_paid 30000 50000',
  'GL-S6-04: a part payment leaves the bill partially paid');

select lives_ok(
  $$insert into gl_ids select 'bpay1_again', app.record_ap_payment((select id from gl_ids where name = 'bill1'), 30000, (select today from gl_day) - 2,
      'bank_transfer', 'EFT 1', 'key-ap-pay-0001')$$,
  'GL-S6-05: a repeated payment with the same key is accepted again');

select is(
  (select id from gl_ids where name = 'bpay1_again'),
  (select id from gl_ids where name = 'bpay1'),
  'GL-S6-05: and it returns the payment that exists');

select is(
  (select count(*)::int from finance.ap_allocations where bill_id = (select id from gl_ids where name = 'bill1')),
  1,
  'GL-S6-05: and no second payment was written');

select throws_ok(
  $$select app.record_ap_payment((select id from gl_ids where name = 'bill1'), 50001, (select today from gl_day),
      'cash', null, 'key-ap-over-001')$$,
  'RZA06', NULL,
  'GL-S6-06: a payment one minor unit over what is owed is refused');

select lives_ok(
  $$select app.record_ap_payment((select id from gl_ids where name = 'bill1'), 50000, (select today from gl_day),
      'card', null, 'key-ap-final-01')$$,
  'GL-S6-06: the exact remainder of a bill is accepted');

select is(
  (select status || ' ' || outstanding_minor from finance.ap_bill_standing
    where id = (select id from gl_ids where name = 'bill1')),
  'paid 0',
  'GL-S6-06: and the bill is paid');

select throws_ok(
  $$select app.void_ap_bill((select id from gl_ids where name = 'bill1'), (select today from gl_day), 'After payment')$$,
  'RZA05', NULL,
  'GL-S6-07: a bill with payments against it cannot be voided');

insert into gl_ids
select 'bill2', app.record_ap_bill(
  'a2000002-0000-4000-8000-000000000001', 'B-90', 'Detergent Co', null,
  (select today from gl_day) - 8, (select today from gl_day) + 22, 'TRY', 12000);

insert into gl_ids
select 'bvoid2', app.void_ap_bill(
  (select id from gl_ids where name = 'bill2'), (select today from gl_day), 'Duplicate of B-77');

select is(
  (select status || ' ' || outstanding_minor from finance.ap_bill_standing
    where id = (select id from gl_ids where name = 'bill2')),
  'voided 0',
  'GL-S6-07: an unpaid bill is voided by its mirror and owes nothing');

select throws_ok(
  $$select app.record_ap_payment((select id from gl_ids where name = 'bill2'), 100, (select today from gl_day), 'cash', null, 'key-ap-void-001')$$,
  'RZA05', NULL,
  'GL-S6-07: a voided bill takes no payment');

reset role;

select results_eq(
  $$select account.code || ' ' || line.direction || ' ' || line.amount_minor
      from finance.journal_lines line
      join finance.accounts account on account.id = line.account_id
      join finance.journal_entries entry on entry.id = line.journal_entry_id
     where entry.id = (select journal_entry_id from finance.ap_allocations
                        where id = (select id from gl_ids where name = 'bpay1'))
     order by line.line_number$$,
  $$values ('2000 debit 30000'), ('1010 credit 30000')$$,
  'GL-S6-04: paying a bill debits Accounts Payable and credits the bank account');

select is(
  (select coalesce(sum(case line.direction when 'credit' then line.amount_minor else -line.amount_minor end), 0)::bigint
     from finance.journal_lines line
     join finance.journal_entries entry on entry.id = line.journal_entry_id
    where line.account_id = (select id from gl_acct where code = '2000' and organization_id = 'a2000002-0000-4000-8000-000000000001')
      and entry.currency = 'TRY'),
  (select coalesce(sum(outstanding_minor), 0)::bigint from finance.ap_bill_standing
    where organization_id = 'a2000002-0000-4000-8000-000000000001' and currency = 'TRY'),
  'GL-S6-08: the payables subledger''s outstanding equals Accounts Payable''s balance, in the currency asked');

select throws_ok(
  $$update finance.ap_bills set amount_minor = 1$$,
  '42501', NULL,
  'GL-S6-09: a bill is never updated');

select throws_ok(
  $$delete from finance.ap_bill_voids$$,
  '42501', NULL,
  'GL-S6-09: and a void is never deleted');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000004');
select throws_ok(
  $$select app.record_ap_bill('a2000002-0000-4000-8000-000000000001', 'B-ASSIGNED', 'Assigned', null,
      (select today from gl_day) - 5, (select today from gl_day) + 5, 'TRY', 5)$$,
  '42501', NULL,
  'GL-S6-10: Finance assigned to one Property cannot book a bill');

select app.set_request_context('a1000001-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from finance.ap_bills) + (select count(*)::int from finance.ap_allocations),
  0,
  'GL-S6-10: another Organization''s Owner reads none of this one''s payables');
reset role;

-- ---------------------------------------------------------------------------
-- 11. Payroll posted to the ledger (GL-S7-*)
-- ---------------------------------------------------------------------------

insert into public.hr_employees
  (id, organization_id, property_id, first_name, last_name, department, position, gross_pay_minor, currency)
values
  ('a3000003-0000-4000-8000-000000000001', 'a2000002-0000-4000-8000-000000000001',
   'a4000004-0000-4000-8000-000000000001', 'Ada', 'Payroll', 'Kitchen', 'Cook', 1000000, 'TRY'),
  ('a3000003-0000-4000-8000-000000000002', 'a2000002-0000-4000-8000-000000000001',
   'a4000004-0000-4000-8000-000000000001', 'Bora', 'Payroll', 'Kitchen', 'Cook', 500000, 'TRY'),
  ('a3000003-0000-4000-8000-000000000003', 'a2000002-0000-4000-8000-000000000002',
   'a4000004-0000-4000-8000-000000000002', 'Other', 'Organization', 'Kitchen', 'Cook', 700000, 'TRY');

-- Three runs for Organization A, each a month that has ended, and one for B.
create temp table gl_payroll as
  select 'main'::text as name, 'a3100003-0000-4000-8000-000000000001'::uuid as run_id,
         to_char((select today from gl_day) - 40, 'YYYY-MM') as period
  union all select 'plain', 'a3100003-0000-4000-8000-000000000002',
         to_char((select today from gl_day) - 70, 'YYYY-MM')
  union all select 'empty', 'a3100003-0000-4000-8000-000000000003',
         to_char((select today from gl_day) - 100, 'YYYY-MM')
  union all select 'draft', 'a3100003-0000-4000-8000-000000000004',
         to_char((select today from gl_day) - 130, 'YYYY-MM');
grant select on gl_payroll to ranza_app, ranza_worker;

insert into public.hr_payroll_runs (id, organization_id, period, currency, total_gross_minor, total_net_minor)
select run_id, 'a2000002-0000-4000-8000-000000000001', period, 'TRY',
       case name when 'main' then 1500000 when 'plain' then 400000 when 'empty' then 0 else 100000 end,
       case name when 'main' then 1123615 when 'plain' then 400000 when 'empty' then 0 else 100000 end
  from gl_payroll;

insert into public.hr_payslips
  (organization_id, payroll_run_id, employee_id, gross_pay_minor,
   social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor, net_pay_minor)
values
  ('a2000002-0000-4000-8000-000000000001', 'a3100003-0000-4000-8000-000000000001',
   'a3000003-0000-4000-8000-000000000001', 1000000, 150000, 100000, 7590, 742410),
  ('a2000002-0000-4000-8000-000000000001', 'a3100003-0000-4000-8000-000000000001',
   'a3000003-0000-4000-8000-000000000002', 500000, 75000, 40000, 3795, 381205),
  ('a2000002-0000-4000-8000-000000000001', 'a3100003-0000-4000-8000-000000000002',
   'a3000003-0000-4000-8000-000000000001', 400000, 0, 0, 0, 400000),
  ('a2000002-0000-4000-8000-000000000001', 'a3100003-0000-4000-8000-000000000003',
   'a3000003-0000-4000-8000-000000000001', 0, 0, 0, 0, 0),
  ('a2000002-0000-4000-8000-000000000001', 'a3100003-0000-4000-8000-000000000004',
   'a3000003-0000-4000-8000-000000000001', 100000, 0, 0, 0, 100000);

-- Approved as the owner of the table: the lifecycle trigger still runs, and it
-- is what checks the totals and that the month has ended. The draft stays a draft.
update public.hr_payroll_runs
   set status = 'approved', approved_at = now(),
       approved_by = 'a1000001-0000-4000-8000-000000000001'
 where id in ('a3100003-0000-4000-8000-000000000001',
              'a3100003-0000-4000-8000-000000000002',
              'a3100003-0000-4000-8000-000000000003');

select is(
  (select count(*)::int from outbox.events
    where event_type = 'payroll.approved'
      and payload ->> 'payrollRunId' in (select run_id::text from gl_payroll)),
  3,
  'GL-S7-01: approving a run emits payroll.approved, once per run, which is what the worker consumes');

select set_eq(
  $$select coalesce(r.rolname, 'PUBLIC')
      from pg_proc p
      cross join lateral aclexplode(p.proacl) as acl
      left join pg_roles r on r.oid = acl.grantee
     where p.pronamespace = 'app'::regnamespace
       and p.proname = 'post_payroll_run_to_ledger'
       and acl.privilege_type = 'EXECUTE'
       and acl.grantee <> p.proowner$$,
  array['ranza_worker'],
  'GL-S7-02: only ranza_worker may execute app.post_payroll_run_to_ledger()');

select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p
    where p.pronamespace = 'app'::regnamespace and p.proname = 'post_payroll_run_to_ledger'),
  'GL-S7-02: app.post_payroll_run_to_ledger() is a security definer with an empty search_path');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'GL-S7-02: an Owner speaking through ranza_app cannot post payroll to the ledger');
reset role;

set local role ranza_worker;
select throws_ok(
  $$select app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'GL-S7-03: the worker without a context for an Organization is refused before anything is read');

select app.set_worker_context('a2000002-0000-4000-8000-000000000002', 'gl-test');
select throws_ok(
  $$select app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'GL-S7-03: the worker acting for another Organization cannot post this one''s run');

select app.set_worker_context('a2000002-0000-4000-8000-000000000001', 'gl-test');
select throws_ok(
  $$select app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-0000000000ff')$$,
  'P0002', NULL,
  'GL-S7-03: a run that does not exist is refused loudly, not delivered');

select throws_ok(
  $$select app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000004')$$,
  '55000', NULL,
  'GL-S7-04: a draft run is not posted: only an approved run is final');

select lives_ok(
  $$select app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000001'),
           app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000002')$$,
  'GL-S7-05: the worker posts an approved run');
reset role;

insert into gl_ids
select 'payroll_main', entry.id from finance.journal_entries as entry
 where entry.source_type = 'payroll_run' and entry.source_id = 'a3100003-0000-4000-8000-000000000001';
insert into gl_ids
select 'payroll_plain', entry.id from finance.journal_entries as entry
 where entry.source_type = 'payroll_run' and entry.source_id = 'a3100003-0000-4000-8000-000000000002';

select results_eq(
  $$select account.code || ' ' || line.direction || ' ' || line.amount_minor
      from finance.journal_lines line
      join finance.accounts account on account.id = line.account_id
     where line.journal_entry_id = (select id from gl_ids where name = 'payroll_main')
     order by line.line_number$$,
  $$values ('5100 debit 1500000'), ('2100 credit 1123615'), ('2110 credit 376385')$$,
  'GL-S7-05: gross to wages expense, net to salaries payable, the withholdings to the statutory account');

select is(
  (select sum(case direction when 'debit' then amount_minor else -amount_minor end)::int
     from finance.journal_lines where journal_entry_id = (select id from gl_ids where name = 'payroll_main')),
  0,
  'GL-S7-05: and the entry balances to the minor unit');

select is(
  (select source_type || ' ' || source_id::text || ' ' || currency from finance.journal_entries
    where id = (select id from gl_ids where name = 'payroll_main')),
  'payroll_run a3100003-0000-4000-8000-000000000001 TRY',
  'GL-S7-05: it is keyed on the run and in the run''s currency');

select results_eq(
  $$select account.code || ' ' || line.direction || ' ' || line.amount_minor
      from finance.journal_lines line
      join finance.accounts account on account.id = line.account_id
     where line.journal_entry_id = (select id from gl_ids where name = 'payroll_plain')
     order by line.line_number$$,
  $$values ('5100 debit 400000'), ('2100 credit 400000')$$,
  'GL-S7-06: a run with nothing withheld writes two lines, never a line of zero');

select is(
  (select entry_date from finance.journal_entries where id = (select id from gl_ids where name = 'payroll_main')),
  (select case when month_end between (select today from gl_day) - 50 and (select today from gl_day) - 21
               then (select today from gl_day) - 20 else month_end end
     from (select (to_date((select period from gl_payroll where name = 'main') || '-01', 'YYYY-MM-DD')
                   + interval '1 month' - interval '1 day')::date as month_end) m),
  'GL-S7-07: it is dated on the last day of the month it pays, or on the first open day when that month has closed');

select is(
  (select (redated_from is not null) =
          ((select (to_date(period || '-01', 'YYYY-MM-DD') + interval '1 month' - interval '1 day')::date
              from gl_payroll where name = 'main') between (select today from gl_day) - 50 and (select today from gl_day) - 21)
     from finance.journal_entries where id = (select id from gl_ids where name = 'payroll_main')),
  true,
  'GL-S7-07: and an entry that was moved remembers the day it asked for');

set local role ranza_worker;
select app.set_worker_context('a2000002-0000-4000-8000-000000000001', 'gl-test');
select lives_ok(
  $$insert into gl_ids select 'payroll_again', app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000001')$$,
  'GL-S7-08: the same run delivered again is accepted');

select is(
  (select id from gl_ids where name = 'payroll_again'),
  (select id from gl_ids where name = 'payroll_main'),
  'GL-S7-08: and posting it again returns the entry that exists');

select lives_ok(
  $$insert into gl_ids select 'payroll_empty', app.post_payroll_run_to_ledger('a3100003-0000-4000-8000-000000000003')$$,
  'GL-S7-09: a run that pays nothing is accepted');

select is(
  (select count(*)::int from gl_ids where name = 'payroll_empty' and id is null),
  1,
  'GL-S7-09: and posts nothing, saying so with no entry');
reset role;

select is(
  (select count(*)::int from finance.journal_entries
    where source_type = 'payroll_run' and source_id in (select run_id from gl_payroll)),
  2,
  'GL-S7-08: one entry per run, whatever the number of deliveries');

select set_config('app.worker_organization_id', '', true);

-- A payroll entry has no document to disagree with, so it may be reversed from
-- the ledger, once, by someone who keeps the books.
set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000001');
select lives_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'payroll_main'), (select today from gl_day), 'Run approved on the wrong month')$$,
  'GL-S7-10: a payroll entry is reversed from the ledger by someone who keeps the books');
select throws_ok(
  $$select app.reverse_journal_entry((select id from gl_ids where name = 'payroll_main'), (select today from gl_day), 'Twice')$$,
  'RZA04', NULL,
  'GL-S7-10: and only once');
reset role;

-- ---------------------------------------------------------------------------
-- 12. The chart of accounts opens for whoever keeps the books (GL-S10-*)
-- ---------------------------------------------------------------------------
-- An Organization's first act on the books can be an adjusting entry, before
-- anything has posted, so before any account exists to name.

insert into public.users (id, email) values
  ('a1000001-0000-4000-8000-000000000008', 'gl-owner-c@example.test');

insert into public.organizations (id, name, status) values
  ('a2000002-0000-4000-8000-000000000003', 'GL Org C', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('a4000004-0000-4000-8000-000000000003', 'a2000002-0000-4000-8000-000000000003', 'GL Property C', 'TRY');

insert into public.subscriptions (organization_id, status) values
  ('a2000002-0000-4000-8000-000000000003', 'active');

insert into public.entitlements (organization_id, module_key) values
  ('a2000002-0000-4000-8000-000000000003', 'billing_folios');

insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('a4000004-0000-4000-8000-000000000003', 'a2000002-0000-4000-8000-000000000003', 'finance', true);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('a2000002-0000-4000-8000-000000000003', 'a1000001-0000-4000-8000-000000000008',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide');

select is(
  (select count(*)::int from finance.accounts
    where organization_id = 'a2000002-0000-4000-8000-000000000003'),
  0,
  'GL-S10-01: the fixture Organization starts with no chart, as a new one does');

set local role ranza_app;
select app.set_request_context('a1000001-0000-4000-8000-000000000006');
select throws_ok(
  $$select app.open_chart_of_accounts('a2000002-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'GL-S10-02: a reader of the ledger cannot open a chart');

select app.set_request_context('a1000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.open_chart_of_accounts('a2000002-0000-4000-8000-000000000003')$$,
  '42501', NULL,
  'GL-S10-02: another Organization''s Owner cannot open this one''s chart');

select app.set_request_context('a1000001-0000-4000-8000-000000000008');
select lives_ok(
  $$select app.open_chart_of_accounts('a2000002-0000-4000-8000-000000000003')$$,
  'GL-S10-03: the Owner opens their own chart');
select is(
  (select count(*)::int from finance.accounts
    where organization_id = 'a2000002-0000-4000-8000-000000000003'),
  17,
  'GL-S10-03: and gets the seventeen accounts of the standard chart');
select lives_ok(
  $$select app.open_chart_of_accounts('a2000002-0000-4000-8000-000000000003')$$,
  'GL-S10-04: opening it again is allowed');
select is(
  (select count(*)::int from finance.accounts
    where organization_id = 'a2000002-0000-4000-8000-000000000003'),
  17,
  'GL-S10-04: and adds nothing');
reset role;

select finish();
rollback;
