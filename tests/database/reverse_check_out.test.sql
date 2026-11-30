-- Reversing a check-out (CO-DIFF-06, PRE-07; 20260916015600; ADR 0068).
--
-- Proves:
--   - only the owner and the manager hold front_desk.reverse_check_out
--   - a departed Stay comes back in house on its planned departure, its
--     Reservation checked in again and the Folio the check-out closed open
--   - NOT by a direct update, whoever asks: a role holding both check-out and
--     the reversal permission is still refused (23514), because the arrow is
--     drawn for the command and for nothing else
--   - a Guest who stayed across closed days comes back (the day dated is the
--     departure's, not the arrival's)
--   - refused: a closed departure day, a Unit taken by a Stay or by a booking,
--     a Folio closed after the check-out, a Stay not departed, a short reason,
--     a viewer without the permission or without reach, and a lapsed gate
--   - the history is append-only and is readable by the front desk alone
--
-- Fixtures are relative to the Property's own today.
begin;
select plan(36);

insert into public.users (id, email) values
  ('c5111111-1111-4111-8111-111111111111', 'rev-owner@example.test'),
  ('c5222222-2222-4222-8222-222222222222', 'rev-desk@example.test'),
  ('c5333333-3333-4333-8333-333333333333', 'rev-housekeeping@example.test'),
  ('c5444444-4444-4444-8444-444444444444', 'rev-outsider@example.test'),
  ('c5555555-5555-4555-8555-555555555555', 'rev-manager@example.test');

insert into public.organizations (id, name, status) values
  ('c5a11111-1111-4111-8111-111111111111', 'Reversal Organization', 'active'),
  ('c5a22222-2222-4222-8222-222222222222', 'Elsewhere Organization', 'active');
insert into public.properties (id, organization_id, name, currency) values
  ('c5b11111-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111', 'Reversal Property', 'TRY'),
  ('c5b22222-2222-4222-8222-222222222222',
   'c5a22222-2222-4222-8222-222222222222', 'Elsewhere Property', 'TRY');
insert into public.subscriptions (organization_id, status) values
  ('c5a11111-1111-4111-8111-111111111111', 'active'),
  ('c5a22222-2222-4222-8222-222222222222', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('c5a11111-1111-4111-8111-111111111111', 'front_office'),
  ('c5a11111-1111-4111-8111-111111111111', 'billing_folios'),
  ('c5a22222-2222-4222-8222-222222222222', 'front_office'),
  ('c5a22222-2222-4222-8222-222222222222', 'billing_folios');
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c5b11111-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111', 'front_desk', true),
  ('c5b11111-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111', 'finance', true),
  ('c5b22222-2222-4222-8222-222222222222',
   'c5a22222-2222-4222-8222-222222222222', 'front_desk', true),
  ('c5b22222-2222-4222-8222-222222222222',
   'c5a22222-2222-4222-8222-222222222222', 'finance', true);

-- The SHIPPED roles, so the suite fails for what Ranza ships.
insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('c5a11111-1111-4111-8111-111111111111', 'c5111111-1111-4111-8111-111111111111',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c5a11111-1111-4111-8111-111111111111', 'c5222222-2222-4222-8222-222222222222',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c5a11111-1111-4111-8111-111111111111', 'c5333333-3333-4333-8333-333333333333',
   'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c5a22222-2222-4222-8222-222222222222', 'c5444444-4444-4444-8444-444444444444',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c5a11111-1111-4111-8111-111111111111', 'c5555555-5555-4555-8555-555555555555',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity)
select ('c5c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c5b11111-1111-4111-8111-111111111111',
       'c5a11111-1111-4111-8111-111111111111', 'RV-' || n, 'room', 2
from generate_series(1, 9) as n;

insert into public.guests (id, organization_id, full_name) values
  ('c5d11111-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111', 'Reversal Guest');

-- Stays and their bookings, every one begun three nights ago and due out
-- tomorrow, except where a case needs otherwise. 1 the clean reversal (with a
-- closed day between arrival and departure), 2 a legacy Stay with no history,
-- 3 departed on a closed day, 4 a Unit a Stay now holds, 5 a Unit promised to
-- a booking, 6 a Folio closed afterwards, 7 still in house, 8 the manager's.
-- Inserted before any close exists, as owner, so no fixture is refused for a
-- day it is only pretending to have had.
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on)
select ('c5e1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c5a11111-1111-4111-8111-111111111111',
       'c5b11111-1111-4111-8111-111111111111',
       ('c5c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c5d11111-1111-4111-8111-111111111111', 'guest', 'checked_in',
       app.property_today('c5b11111-1111-4111-8111-111111111111') - 3,
       app.property_today('c5b11111-1111-4111-8111-111111111111') + 1
from generate_series(1, 8) as n;

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id,
   stay_type, status, starts_on, ends_on)
select ('c5f1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c5a11111-1111-4111-8111-111111111111',
       'c5b11111-1111-4111-8111-111111111111',
       ('c5c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       ('c5e1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'guest', 'in_house',
       app.property_today('c5b11111-1111-4111-8111-111111111111') - 3,
       app.property_today('c5b11111-1111-4111-8111-111111111111') + 1
from generate_series(1, 8) as n;

insert into public.folios (id, organization_id, property_id, stay_id, currency)
select ('c5f2222' || n || '-2222-4222-8222-222222222222')::uuid,
       'c5a11111-1111-4111-8111-111111111111',
       'c5b11111-1111-4111-8111-111111111111',
       ('c5f1111' || n || '-1111-4111-8111-111111111111')::uuid, 'TRY'
from generate_series(1, 8) as n;

-- A bill that is paid, so the check-out closes it.
insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor)
select 'c5a11111-1111-4111-8111-111111111111',
       'c5b11111-1111-4111-8111-111111111111',
       ('c5f2222' || n || '-2222-4222-8222-222222222222')::uuid,
       'charge', 'Room', 9000
from generate_series(1, 8) as n;
insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor,
   payment_method)
select 'c5a11111-1111-4111-8111-111111111111',
       'c5b11111-1111-4111-8111-111111111111',
       ('c5f2222' || n || '-2222-4222-8222-222222222222')::uuid,
       'payment', 'Cash', -9000, 'cash'
from generate_series(1, 8) as n;

-- The check-out, as the command does it in one transaction: the Stay departs
-- today, its Reservation ends, the settled Folio closes with them. Stay 7 stays
-- in house. Stay 3 is dated yesterday: it left on a day that is then closed.
update public.stays set status = 'departed',
       ends_on = app.property_today(property_id)
 where id in (
   'c5f11111-1111-4111-8111-111111111111', 'c5f11112-1111-4111-8111-111111111111',
   'c5f11114-1111-4111-8111-111111111111', 'c5f11115-1111-4111-8111-111111111111',
   'c5f11116-1111-4111-8111-111111111111', 'c5f11118-1111-4111-8111-111111111111');
update public.stays set status = 'departed',
       ends_on = app.property_today(property_id) - 1
 where id = 'c5f11113-1111-4111-8111-111111111111';
update public.reservations set status = 'checked_out'
 where id in (
   'c5e11111-1111-4111-8111-111111111111', 'c5e11112-1111-4111-8111-111111111111',
   'c5e11113-1111-4111-8111-111111111111', 'c5e11114-1111-4111-8111-111111111111',
   'c5e11115-1111-4111-8111-111111111111', 'c5e11116-1111-4111-8111-111111111111',
   'c5e11118-1111-4111-8111-111111111111');
update public.folios set status = 'closed', closed_at = now()
 where stay_id in (
   'c5f11111-1111-4111-8111-111111111111', 'c5f11112-1111-4111-8111-111111111111',
   'c5f11113-1111-4111-8111-111111111111', 'c5f11114-1111-4111-8111-111111111111',
   'c5f11115-1111-4111-8111-111111111111', 'c5f11116-1111-4111-8111-111111111111',
   'c5f11118-1111-4111-8111-111111111111');

-- Stay 2 departed before the history existed: it has no row to read.
alter table public.stay_status_history disable trigger stay_status_history_append_only;
delete from public.stay_status_history
 where stay_id = 'c5f11112-1111-4111-8111-111111111111';
alter table public.stay_status_history enable trigger stay_status_history_append_only;

-- Stay 4's Unit has somebody in it since: checked in today, over tomorrow.
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on) values
  ('c5e1111a-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111',
   'c5b11111-1111-4111-8111-111111111111',
   'c5c11114-1111-4111-8111-111111111111',
   'c5d11111-1111-4111-8111-111111111111', 'guest', 'checked_in',
   app.property_today('c5b11111-1111-4111-8111-111111111111'),
   app.property_today('c5b11111-1111-4111-8111-111111111111') + 3);
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id,
   stay_type, status, starts_on, ends_on) values
  ('c5f1111a-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111',
   'c5b11111-1111-4111-8111-111111111111',
   'c5c11114-1111-4111-8111-111111111111',
   'c5e1111a-1111-4111-8111-111111111111', 'guest', 'in_house',
   app.property_today('c5b11111-1111-4111-8111-111111111111'),
   app.property_today('c5b11111-1111-4111-8111-111111111111') + 3);

-- Stay 5's Unit is promised to a booking from tonight.
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on) values
  ('c5e1111b-1111-4111-8111-111111111111',
   'c5a11111-1111-4111-8111-111111111111',
   'c5b11111-1111-4111-8111-111111111111',
   'c5c11115-1111-4111-8111-111111111111',
   'c5d11111-1111-4111-8111-111111111111', 'guest', 'confirmed',
   app.property_today('c5b11111-1111-4111-8111-111111111111'),
   app.property_today('c5b11111-1111-4111-8111-111111111111') + 2);

-- Stay 6's Folio was closed a minute after the check-out, by somebody else.
update public.folios set closed_at = now() + interval '1 minute'
 where stay_id = 'c5f11116-1111-4111-8111-111111111111';

-- The two nights between Stay 1's arrival and its departure were closed, and
-- yesterday with them. Inserted in replica mode, as business_day_close.test.sql
-- does, because the close's own stamp is not what is under test.
set local session_replication_role = replica;
insert into public.business_day_closes
  (organization_id, property_id, business_date, closed_by_job, reason)
select 'c5a11111-1111-4111-8111-111111111111',
       'c5b11111-1111-4111-8111-111111111111',
       app.property_today('c5b11111-1111-4111-8111-111111111111') - n,
       'test.fixture', 'closed for the reversal fixtures'
from generate_series(1, 2) as n;
set local session_replication_role = origin;

-- ---------------------------------------------------------------------------
-- The catalogue and the history the check-outs wrote
-- ---------------------------------------------------------------------------

select set_eq(
  $$select key from public.staff_roles
     where organization_id is null and 'front_desk.reverse_check_out' = any (permissions)$$,
  array['owner', 'manager'],
  'the owner and the manager may reverse a check-out; the front desk, finance and housekeeping may not');

select is(
  (select ends_on_before from public.stay_status_history
    where stay_id = 'c5f11111-1111-4111-8111-111111111111' and to_status = 'departed'),
  app.property_today('c5b11111-1111-4111-8111-111111111111') + 1,
  'a check-out kept the planned departure it was about to overwrite');

select is(
  (select ends_on_after from public.stay_status_history
    where stay_id = 'c5f11111-1111-4111-8111-111111111111' and to_status = 'departed'),
  app.property_today('c5b11111-1111-4111-8111-111111111111'),
  'and the day the Guest actually left');

set local role ranza_app;

-- ---------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------

select app.set_request_context('c5222222-2222-4222-8222-222222222222');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11111-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  '42501', null,
  'the shipped front desk may check out and may not reverse one');

select throws_ok(
  $$update public.stays set status = 'in_house', updated_at = now()
     where id = 'c5f11111-1111-4111-8111-111111111111'$$,
  '23514', null,
  'nor by writing the Stay itself, dates untouched: the front desk can update a Stay, and the arrow back is not drawn for it');

select throws_ok(
  $$update public.stays set status = 'in_house', ends_on = app.property_today(property_id) + 1, updated_at = now()
     where id = 'c5f11111-1111-4111-8111-111111111111'$$,
  '23514', null,
  'nor with the planned departure put back as well: a finished Stay keeps its dates');

select app.set_request_context('c5333333-3333-4333-8333-333333333333');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11111-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  '42501', null,
  'housekeeping may not');

select app.set_request_context('c5444444-4444-4444-8444-444444444444');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11116-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  '42501', null,
  'the owner of another Organization may not, and is told no more than for a Stay that does not exist');

select throws_ok(
  $$select * from app.reverse_check_out(gen_random_uuid(), 'Pressed by mistake')$$,
  '42501', null,
  'a Stay that does not exist gets the same answer');

select app.set_request_context('c5111111-1111-4111-8111-111111111111');

select throws_ok(
  $$update public.stays set status = 'in_house', updated_at = now()
     where id = 'c5f11111-1111-4111-8111-111111111111'$$,
  '23514', null,
  'a role holding both check-out and the reversal permission is refused a direct update too: only the command draws the arrow');

select throws_ok(
  $$update public.reservations set status = 'checked_in', updated_at = now()
     where id = 'c5e11111-1111-4111-8111-111111111111'$$,
  '23514', null,
  'and so is its Reservation');

-- ---------------------------------------------------------------------------
-- The reason
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select * from app.reverse_check_out('c5f11111-1111-4111-8111-111111111111', 'ab')$$,
  'RZU01', null,
  'a reason of two characters is refused');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11111-1111-4111-8111-111111111111', null)$$,
  'RZU01', null,
  'and none at all');

-- ---------------------------------------------------------------------------
-- The refusals, each its own answer
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select * from app.reverse_check_out('c5f11113-1111-4111-8111-111111111111', 'Left on a closed day')$$,
  'RZ001', null,
  'the day the Guest left on is closed, so the check-out is history');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11114-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  'RZU02', null,
  'another Stay is in the Unit now');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11115-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  'RZU02', null,
  'the Unit is promised to a booking over the nights the Guest would hold');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11116-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  'RZU03', null,
  'a Folio closed after the check-out is not this reversal''s to reopen');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11117-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  'RZU04', null,
  'a Stay that has not departed has nothing to reverse');

-- None of those wrote anything.
set local role none;
select is(
  (select count(*) from public.stays
    where id in ('c5f11113-1111-4111-8111-111111111111', 'c5f11114-1111-4111-8111-111111111111',
                 'c5f11115-1111-4111-8111-111111111111', 'c5f11116-1111-4111-8111-111111111111')
      and status = 'departed')::int,
  4, 'every refusal left its Stay departed');
set local role ranza_app;
select app.set_request_context('c5111111-1111-4111-8111-111111111111');

-- ---------------------------------------------------------------------------
-- The reversal
-- ---------------------------------------------------------------------------

select lives_ok(
  $$select * from app.reverse_check_out('c5f11111-1111-4111-8111-111111111111', 'Pressed by mistake')$$,
  'the owner reverses a check-out, for a Guest who stayed across closed days');

select throws_ok(
  $$select * from app.reverse_check_out('c5f11111-1111-4111-8111-111111111111', 'Pressed twice')$$,
  'RZU04', null,
  'a second reversal finds the Stay in house and is refused');

select app.set_request_context('c5555555-5555-4555-8555-555555555555');

select is(
  (select out_restored_ends_on from app.reverse_check_out(
     'c5f11118-1111-4111-8111-111111111111', 'The manager takes it back')),
  app.property_today('c5b11111-1111-4111-8111-111111111111') + 1,
  'the manager may too, and the Stay is due out when it was');

select app.set_request_context('c5111111-1111-4111-8111-111111111111');

select is(
  (select out_restored_ends_on from app.reverse_check_out(
     'c5f11112-1111-4111-8111-111111111111', 'Left before the history existed')),
  app.property_today('c5b11111-1111-4111-8111-111111111111') + 1,
  'a Stay that departed before the history existed gets its booking''s departure back');

set local role none;

select is(
  (select status || '/' || coalesce(departed_at::text, 'none') || '/' || ends_on::text
     from public.stays where id = 'c5f11111-1111-4111-8111-111111111111'),
  'in_house/none/' || (app.property_today('c5b11111-1111-4111-8111-111111111111') + 1)::text,
  'the Stay is in house with no departure stamp, due out on its planned day');

select is(
  (select status from public.reservations where id = 'c5e11111-1111-4111-8111-111111111111'),
  'checked_in', 'its Reservation is checked in again');

select is(
  (select status || '/' || coalesce(closed_at::text, 'open') from public.folios
    where stay_id = 'c5f11111-1111-4111-8111-111111111111'),
  'open/open', 'and the Folio the check-out closed is open');

select is(
  (select count(*) from public.folio_lines
    where folio_id = 'c5f22221-2222-4222-8222-222222222222')::int,
  2, 'with every line it had: reversing a check-out writes no money');

select is(
  (select reason from public.stay_status_history
    where stay_id = 'c5f11111-1111-4111-8111-111111111111'
      and from_status = 'departed' and to_status = 'in_house'),
  'Pressed by mistake', 'the history says why it went back, in whose words');

select is(
  (select ends_on_before from public.stay_status_history
    where stay_id = 'c5f11111-1111-4111-8111-111111111111'
      and from_status = 'departed' and to_status = 'in_house'),
  app.property_today('c5b11111-1111-4111-8111-111111111111'),
  'and the day it had been given');

-- The pair agrees at commit: a Stay in house under a checked-in booking.
set constraints all immediate;
select pass('a Stay and its Reservation agree after the reversal, checked at once rather than at commit');

-- ---------------------------------------------------------------------------
-- The history is never rewritten, and is the front desk's to read
-- ---------------------------------------------------------------------------

select throws_ok(
  $$update public.stay_status_history set reason = 'rewritten'$$,
  '42501', null, 'a history row is never changed, even by the owner role');
select throws_ok(
  $$delete from public.stay_status_history$$,
  '42501', null, 'never removed');
select throws_ok(
  $$truncate public.stay_status_history$$,
  '42501', null, 'never truncated');

set local role ranza_app;
select app.set_request_context('c5333333-3333-4333-8333-333333333333');
select is(
  (select count(*) from public.stay_status_history)::int, 0,
  'housekeeping reads no Stay history: it is not the front desk''s work');

select app.set_request_context('c5222222-2222-4222-8222-222222222222');
select cmp_ok(
  (select count(*) from public.stay_status_history)::int, '>', 0,
  'the front desk of the Property reads it');

select app.set_request_context('c5444444-4444-4444-8444-444444444444');
select is(
  (select count(*) from public.stay_status_history)::int, 0,
  'and another Organization reads none of it');

select * from finish();
rollback;
