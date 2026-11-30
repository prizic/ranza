-- Reopening a closed business day (CD-DEF-02, RANZ-90; 20260916015700; ADR 0068).
--
-- Proves:
--   - only the owner and the manager hold front_desk.reopen_day
--   - the most recent closed day reopens, with a reason; the close row stays,
--     marked reopened, and the reopening is recorded with who and why
--   - refused: the shipped front desk, housekeeping, another Organization, a
--     Property that does not exist, a short reason, a day that is not closed,
--     a day that is not the latest, a day already reopened
--   - a close is rewritten by nothing but the command: any other update, a
--     delete and a truncate are refused, and so is any write to a reopening
--   - every reader sees only closes in effect: a reopened day takes bookings
--     again, and the worker leaves it open until a person closes it
--   - a reopened day closes again, as one close in effect and no more
--
-- Fixtures are relative to the Property's own today.
begin;
select plan(35);

insert into public.users (id, email) values
  ('c6111111-1111-4111-8111-111111111111', 'reo-owner@example.test'),
  ('c6222222-2222-4222-8222-222222222222', 'reo-desk@example.test'),
  ('c6333333-3333-4333-8333-333333333333', 'reo-housekeeping@example.test'),
  ('c6444444-4444-4444-8444-444444444444', 'reo-outsider@example.test'),
  ('c6555555-5555-4555-8555-555555555555', 'reo-manager@example.test');

insert into public.organizations (id, name, status) values
  ('c6a11111-1111-4111-8111-111111111111', 'Reopening Organization', 'active'),
  ('c6a22222-2222-4222-8222-222222222222', 'Elsewhere Organization', 'active');
insert into public.properties (id, organization_id, name, currency) values
  ('c6b11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'Reopening Property', 'TRY'),
  ('c6b22222-2222-4222-8222-222222222222',
   'c6a22222-2222-4222-8222-222222222222', 'Elsewhere Property', 'TRY');
insert into public.subscriptions (organization_id, status) values
  ('c6a11111-1111-4111-8111-111111111111', 'active'),
  ('c6a22222-2222-4222-8222-222222222222', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('c6a11111-1111-4111-8111-111111111111', 'front_office'),
  ('c6a11111-1111-4111-8111-111111111111', 'billing_folios'),
  ('c6a22222-2222-4222-8222-222222222222', 'front_office'),
  ('c6a22222-2222-4222-8222-222222222222', 'billing_folios');
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c6b11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'front_desk', true),
  ('c6b11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'finance', true),
  ('c6b22222-2222-4222-8222-222222222222',
   'c6a22222-2222-4222-8222-222222222222', 'front_desk', true),
  ('c6b22222-2222-4222-8222-222222222222',
   'c6a22222-2222-4222-8222-222222222222', 'finance', true);

-- The SHIPPED roles, so the suite fails for what Ranza ships.
insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('c6a11111-1111-4111-8111-111111111111', 'c6111111-1111-4111-8111-111111111111',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c6a11111-1111-4111-8111-111111111111', 'c6222222-2222-4222-8222-222222222222',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c6a11111-1111-4111-8111-111111111111', 'c6333333-3333-4333-8333-333333333333',
   'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c6a22222-2222-4222-8222-222222222222', 'c6444444-4444-4444-8444-444444444444',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c6a11111-1111-4111-8111-111111111111', 'c6555555-5555-4555-8555-555555555555',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.guests (id, organization_id, full_name) values
  ('c6d11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'Reopening Guest');
insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity)
values ('c6c11111-1111-4111-8111-111111111111',
        'c6b11111-1111-4111-8111-111111111111',
        'c6a11111-1111-4111-8111-111111111111', 'RO-1', 'room', 2);

-- A history of closes ending yesterday, made as the closes of an earlier week
-- are: with the stamp out of the way, because the stamp is what refuses a
-- history longer than the clock could have produced.
set local session_replication_role = replica;
insert into public.business_day_closes
  (organization_id, property_id, business_date, closed_by_job)
select 'c6a11111-1111-4111-8111-111111111111', 'c6b11111-1111-4111-8111-111111111111',
       app.property_today('c6b11111-1111-4111-8111-111111111111') - n, 'test.fixture'
from generate_series(1, 3) as n;
set local session_replication_role = origin;

-- ---------------------------------------------------------------------------
-- The catalogue
-- ---------------------------------------------------------------------------

select set_eq(
  $$select key from public.staff_roles
     where organization_id is null and 'front_desk.reopen_day' = any (permissions)$$,
  array['owner', 'manager'],
  'front_desk.reopen_day belongs to the owner and the manager; the shipped front desk does not hold it');

-- The close of three days ago, as the others will be read through below.
select is(
  (select count(*)::int from public.business_day_closes
    where property_id = 'c6b11111-1111-4111-8111-111111111111' and reopened_at is null),
  3, 'three days are closed in effect, the latest being yesterday');

-- Before a reopening, a booking cannot begin on a closed day.
select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on)
    select 'c6a11111-1111-4111-8111-111111111111', 'c6b11111-1111-4111-8111-111111111111',
           'c6c11111-1111-4111-8111-111111111111',
           'c6d11111-1111-4111-8111-111111111111', 'guest', 'confirmed',
           app.property_today('c6b11111-1111-4111-8111-111111111111') - 1,
           app.property_today('c6b11111-1111-4111-8111-111111111111') + 1$$,
  null, null,
  'a booking cannot begin on a closed day (before the reopening)');

set local role ranza_app;

-- ---------------------------------------------------------------------------
-- Who may not
-- ---------------------------------------------------------------------------

select app.set_request_context('c6222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1, 'wrong day closed')$$,
  '42501', null,
  'the shipped front desk may close a day and may not reopen one');

select app.set_request_context('c6333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1, 'wrong day closed')$$,
  '42501', null, 'housekeeping may not');

select app.set_request_context('c6444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1, 'wrong day closed')$$,
  '42501', null, 'nor the owner of another Organization');

select app.set_request_context('c6111111-1111-4111-8111-111111111111');
select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b99999-9999-4999-8999-999999999999', current_date - 1, 'wrong day closed')$$,
  '42501', null, 'nor a Property that does not exist, with the same answer');

-- ---------------------------------------------------------------------------
-- What it refuses of a day
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1, 'ab')$$,
  'RZB01', null, 'a reason of two characters is refused');

select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111'), 'today is not closed')$$,
  'RZB02', null, 'a day with no close is not reopened');

select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 2, 'an earlier day')$$,
  'RZB03', null, 'a day that is not the most recent is refused: closed days stay contiguous');

-- ---------------------------------------------------------------------------
-- The reopening
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1,
      'closed with a Guest still to be charged')$$,
  'the owner reopens the most recent closed day');

select is(
  (select max(business_date) from public.business_day_closes
    where property_id = 'c6b11111-1111-4111-8111-111111111111' and reopened_at is null),
  app.property_today('c6b11111-1111-4111-8111-111111111111') - 2,
  'the latest close in effect is now the day before');

select is(
  (select count(*)::int from public.business_day_closes
    where property_id = 'c6b11111-1111-4111-8111-111111111111'
      and business_date = app.property_today('c6b11111-1111-4111-8111-111111111111') - 1),
  1, 'and the reopened close is still there, not deleted');

select is(
  (select reason || '|' || (reopened_by = 'c6111111-1111-4111-8111-111111111111')::text
     from public.business_day_reopenings
    where property_id = 'c6b11111-1111-4111-8111-111111111111'),
  'closed with a Guest still to be charged|true',
  'the reopening says who and why');

select throws_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1, 'a second time over')$$,
  'RZB02', null, 'a day already reopened is not closed, so it is not reopened twice');

-- No request writes a close, whatever its holder may do with the command.
select throws_ok(
  $$update public.business_day_closes set reopened_at = now()
     where property_id = 'c6b11111-1111-4111-8111-111111111111'
       and reopened_at is null$$,
  '42501', null, 'a request cannot mark a close reopened by writing it: only the command does');

-- ---------------------------------------------------------------------------
-- Readers: a reopened day is open
-- ---------------------------------------------------------------------------

select lives_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on)
    select 'c6a11111-1111-4111-8111-111111111111', 'c6b11111-1111-4111-8111-111111111111',
           'c6c11111-1111-4111-8111-111111111111',
           'c6d11111-1111-4111-8111-111111111111', 'guest', 'confirmed',
           app.property_today('c6b11111-1111-4111-8111-111111111111') - 1,
           app.property_today('c6b11111-1111-4111-8111-111111111111') + 1$$,
  'a booking may begin on the reopened day');

-- ---------------------------------------------------------------------------
-- A close is rewritten by nothing but the command
-- ---------------------------------------------------------------------------

set local role none;

select throws_ok(
  $$update public.business_day_closes set reason = 'edited after the fact'
     where property_id = 'c6b11111-1111-4111-8111-111111111111'$$,
  '42501', null, 'a close is not edited, even by the owner of the table');

-- This session is the owner of the command, so the guard cannot tell it from
-- the command by who is running. What it can ask is whether the update is the
-- reopening and nothing else, and a reopening that also edits a close is not.
select throws_ok(
  $$update public.business_day_closes
       set reopened_at = now(), reason = 'edited as it was reopened'
     where property_id = 'c6b11111-1111-4111-8111-111111111111'
       and reopened_at is null$$,
  '42501', null, 'a close marked reopened is not edited in the same breath');

select throws_ok(
  $$update public.business_day_closes set reopened_at = null
     where property_id = 'c6b11111-1111-4111-8111-111111111111'
       and reopened_at is not null$$,
  '42501', null, 'a reopening is not taken back: reopened_at moves once');

select throws_ok(
  $$delete from public.business_day_closes
     where property_id = 'c6b11111-1111-4111-8111-111111111111'$$,
  '42501', null, 'a close is not deleted');

select throws_ok(
  $$truncate public.business_day_closes cascade$$,
  '42501', null, 'nor truncated');

select throws_ok(
  $$update public.business_day_reopenings set reason = 'rewritten'$$,
  '42501', null, 'a reopening is never rewritten');

select throws_ok(
  $$delete from public.business_day_reopenings$$,
  '42501', null, 'nor deleted');

select throws_ok(
  $$truncate public.business_day_reopenings cascade$$,
  '42501', null, 'nor truncated');

-- ---------------------------------------------------------------------------
-- The worker leaves a reopened day alone
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from app.properties_due_for_close()
    where property_id = 'c6b11111-1111-4111-8111-111111111111'),
  0,
  'the worker is not asked to close a day somebody reopened: a person opened it and a person closes it');

-- ---------------------------------------------------------------------------
-- Closing it again
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('c6111111-1111-4111-8111-111111111111');

-- The booking made while it was open is cancelled out of the way of the close.
set local role none;
update public.reservations set status = 'cancelled'
 where property_id = 'c6b11111-1111-4111-8111-111111111111';
set local role ranza_app;
select app.set_request_context('c6111111-1111-4111-8111-111111111111');

select lives_ok(
  $$insert into public.business_day_closes (organization_id, property_id, business_date)
    values ('c6a11111-1111-4111-8111-111111111111', 'c6b11111-1111-4111-8111-111111111111',
            app.property_today('c6b11111-1111-4111-8111-111111111111') - 1)$$,
  'the reopened day closes again, as the next close in line');

select is(
  (select count(*)::int from public.business_day_closes
    where property_id = 'c6b11111-1111-4111-8111-111111111111'
      and business_date = app.property_today('c6b11111-1111-4111-8111-111111111111') - 1),
  2, 'beside the first close, which stays');

select throws_ok(
  $$insert into public.business_day_closes (organization_id, property_id, business_date)
    values ('c6a11111-1111-4111-8111-111111111111', 'c6b11111-1111-4111-8111-111111111111',
            app.property_today('c6b11111-1111-4111-8111-111111111111') - 1)$$,
  '23505', null, 'and a second close in effect for the day is still refused');

select is(
  (select count(*)::int from public.business_day_closes
    where property_id = 'c6b11111-1111-4111-8111-111111111111'
      and business_date = app.property_today('c6b11111-1111-4111-8111-111111111111') - 1
      and reopened_at is null),
  1, 'one close in effect');

-- The manager may reopen it again; the reopening before is a different close.
select app.set_request_context('c6555555-5555-4555-8555-555555555555');
select lives_ok(
  $$select * from app.reopen_business_day(
      'c6b11111-1111-4111-8111-111111111111',
      app.property_today('c6b11111-1111-4111-8111-111111111111') - 1, 'closed again too early')$$,
  'the manager may reopen the day again');

-- ---------------------------------------------------------------------------
-- Who reads a reopening
-- ---------------------------------------------------------------------------

select ok(
  (select count(*) from public.business_day_reopenings) >= 2,
  'the front desk of the Property reads the reopenings');

select app.set_request_context('c6333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from public.business_day_reopenings),
  0, 'housekeeping reads none: a reason a day was reopened is not its to read');

select app.set_request_context('c6444444-4444-4444-8444-444444444444');
select is(
  (select count(*)::int from public.business_day_reopenings),
  0, 'and another Organization reads none of them');

select throws_ok(
  $$insert into public.business_day_reopenings
      (organization_id, property_id, close_id, business_date, reopened_by, reason)
    select organization_id, property_id, id, business_date,
           'c6444444-4444-4444-8444-444444444444', 'written by hand'
      from public.business_day_closes limit 1$$,
  '42501', null, 'a request writes no reopening of its own');

select * from finish();
rollback;
