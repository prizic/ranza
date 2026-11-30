-- Reinstating a cancelled or no-show booking (20260916015800; ADR 0068).
--
-- Proves:
--   - the front desk, the manager and the owner may; housekeeping, a viewer
--     with no reach, and a lapsed front-desk gate may not
--   - NOT by a direct update, whoever asks: the arrow out of `cancelled` and
--     `no_show` is drawn for the command and for nothing else (23514)
--   - a cancelled booking and a no-show come back `confirmed`, with the same
--     nights, Unit and price, and a revision that carries the reason
--   - the booking holds its nights again: the exclusion constraint refuses a
--     second booking over them
--   - refused, each with its own answer: a reason out of bounds (RZR01), a
--     booking that is not withdrawn (RZR02), one whose nights have all passed
--     (RZR03), a Unit promised or occupied since (RZR04), a Unit out of
--     service (RZR05)
--
-- Fixtures are relative to the Property's own today.
begin;
select plan(30);

insert into public.users (id, email) values
  ('c6111111-1111-4111-8111-111111111111', 'rein-owner@example.test'),
  ('c6222222-2222-4222-8222-222222222222', 'rein-desk@example.test'),
  ('c6333333-3333-4333-8333-333333333333', 'rein-housekeeping@example.test'),
  ('c6444444-4444-4444-8444-444444444444', 'rein-outsider@example.test'),
  ('c6555555-5555-4555-8555-555555555555', 'rein-manager@example.test');

insert into public.organizations (id, name, status) values
  ('c6a11111-1111-4111-8111-111111111111', 'Reinstate Organization', 'active'),
  ('c6a22222-2222-4222-8222-222222222222', 'Elsewhere Organization', 'active');
insert into public.properties (id, organization_id, name, currency) values
  ('c6b11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'Reinstate Property', 'TRY'),
  ('c6b22222-2222-4222-8222-222222222222',
   'c6a22222-2222-4222-8222-222222222222', 'Elsewhere Property', 'TRY');
insert into public.subscriptions (organization_id, status) values
  ('c6a11111-1111-4111-8111-111111111111', 'active'),
  ('c6a22222-2222-4222-8222-222222222222', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('c6a11111-1111-4111-8111-111111111111', 'front_office'),
  ('c6a22222-2222-4222-8222-222222222222', 'front_office');
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c6b11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'front_desk', true),
  ('c6b22222-2222-4222-8222-222222222222',
   'c6a22222-2222-4222-8222-222222222222', 'front_desk', true);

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

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity)
select ('c6c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c6b11111-1111-4111-8111-111111111111',
       'c6a11111-1111-4111-8111-111111111111', 'RI-' || n, 'room', 2
from generate_series(1, 9) as n;
update public.accommodation_units
   set status = 'blocked', status_reason = 'Plumbing fault'
 where id = 'c6c11117-1111-4111-8111-111111111111';

insert into public.guests (id, organization_id, full_name) values
  ('c6d11111-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111', 'Reinstate Guest');

-- One booking per case, each on a Unit of its own, nights from tomorrow for
-- two nights unless it says. 1 a cancellation to take back, 2 a no-show whose
-- first night was yesterday, 3 a Unit another booking has since taken, 4 a
-- Unit somebody is in, 5 every night passed, 6 not withdrawn, 7 a Unit out of
-- service, 8 the owner's, 9 held for the direct updates and the lapsed gate.
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on)
select ('c6e1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c6a11111-1111-4111-8111-111111111111',
       'c6b11111-1111-4111-8111-111111111111',
       ('c6c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c6d11111-1111-4111-8111-111111111111', 'guest',
       case n when 2 then 'no_show' when 6 then 'confirmed' else 'cancelled' end,
       app.property_today('c6b11111-1111-4111-8111-111111111111')
         + case n when 2 then -1 when 5 then -4 else 1 end,
       app.property_today('c6b11111-1111-4111-8111-111111111111')
         + case n when 2 then 2 when 5 then -1 else 3 end
from generate_series(1, 9) as n;

-- Taken at a price, which the insert's own trigger would otherwise set from the
-- Property's price list; a booking keeps the price it was taken at.
set local session_replication_role = replica;
update public.reservations set nightly_rate_minor = 12000, rate_currency = 'TRY'
 where property_id = 'c6b11111-1111-4111-8111-111111111111';
set local session_replication_role = origin;

-- Unit 3 has been sold again; Unit 4 has somebody in it.
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on) values
  ('c6e1111a-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111',
   'c6b11111-1111-4111-8111-111111111111',
   'c6c11113-1111-4111-8111-111111111111',
   'c6d11111-1111-4111-8111-111111111111', 'guest', 'confirmed',
   app.property_today('c6b11111-1111-4111-8111-111111111111') + 2,
   app.property_today('c6b11111-1111-4111-8111-111111111111') + 4);
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id,
   stay_type, status, starts_on, ends_on) values
  ('c6f1111a-1111-4111-8111-111111111111',
   'c6a11111-1111-4111-8111-111111111111',
   'c6b11111-1111-4111-8111-111111111111',
   'c6c11114-1111-4111-8111-111111111111',
   'guest', 'in_house',
   app.property_today('c6b11111-1111-4111-8111-111111111111') - 1,
   app.property_today('c6b11111-1111-4111-8111-111111111111') + 3);

set local role ranza_app;

-- ---------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------

select app.set_request_context('c6333333-3333-4333-8333-333333333333');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11111-1111-4111-8111-111111111111', 'Guest rang back')$$,
  '42501', null,
  'housekeeping may not');

select app.set_request_context('c6444444-4444-4444-8444-444444444444');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11111-1111-4111-8111-111111111111', 'Guest rang back')$$,
  '42501', null,
  'the owner of another Organization may not, and is told no more than for a booking that does not exist');

select throws_ok(
  $$select * from app.reinstate_reservation(gen_random_uuid(), 'Guest rang back')$$,
  '42501', null,
  'a booking that does not exist gets the same answer');

select app.set_request_context('c6222222-2222-4222-8222-222222222222');

select throws_ok(
  $$update public.reservations set status = 'confirmed', updated_at = now()
     where id = 'c6e11119-1111-4111-8111-111111111111'$$,
  '23514', null,
  'a front desk cannot take a cancellation back by writing the booking: the arrow is not drawn for it');

select app.set_request_context('c6111111-1111-4111-8111-111111111111');

select throws_ok(
  $$update public.reservations set status = 'confirmed', updated_at = now()
     where id = 'c6e11119-1111-4111-8111-111111111111'$$,
  '23514', null,
  'nor can the owner');

select throws_ok(
  $$update public.reservations set status = 'confirmed', updated_at = now()
     where id = 'c6e11112-1111-4111-8111-111111111111'$$,
  '23514', null,
  'nor take a no-show back');

-- ---------------------------------------------------------------------------
-- The reason, then each refusal with its own answer
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11111-1111-4111-8111-111111111111', 'ab')$$,
  'RZR01', null,
  'a reason of two characters is refused');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11111-1111-4111-8111-111111111111', null)$$,
  'RZR01', null,
  'and none at all');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11111-1111-4111-8111-111111111111', repeat('x', 501))$$,
  'RZR01', null,
  'and one longer than the revision''s note can hold');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11116-1111-4111-8111-111111111111', 'Guest rang back')$$,
  'RZR02', null,
  'a booking that is still confirmed has nothing to reinstate');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11115-1111-4111-8111-111111111111', 'Guest rang back')$$,
  'RZR03', null,
  'a booking whose every night has passed is refused');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11113-1111-4111-8111-111111111111', 'Guest rang back')$$,
  'RZR04', null,
  'a Unit another booking has taken over those nights is refused, and says whose it is');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11114-1111-4111-8111-111111111111', 'Guest rang back')$$,
  'RZR04', null,
  'so is a Unit somebody is staying in over them');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11117-1111-4111-8111-111111111111', 'Guest rang back')$$,
  'RZR05', null,
  'and a Unit that is out of service');

select is(
  (select count(*)::int from public.reservations
    where id in ('c6e11113-1111-4111-8111-111111111111',
                 'c6e11114-1111-4111-8111-111111111111',
                 'c6e11115-1111-4111-8111-111111111111',
                 'c6e11117-1111-4111-8111-111111111111')
      and status = 'cancelled'),
  4,
  'every refusal left its booking cancelled');

-- ---------------------------------------------------------------------------
-- What it does
-- ---------------------------------------------------------------------------

select app.set_request_context('c6222222-2222-4222-8222-222222222222');

select is(
  (select out_from_status from app.reinstate_reservation(
     'c6e11111-1111-4111-8111-111111111111', '  Guest rang back, the wrong row was cancelled  ')),
  'cancelled',
  'the front desk reinstates a cancellation, and is told what it was');

select is(
  (select status from public.reservations where id = 'c6e11111-1111-4111-8111-111111111111'),
  'confirmed',
  'the booking is confirmed again');

select is(
  (select (starts_on, ends_on, accommodation_unit_id, nightly_rate_minor, rate_currency)::text
     from public.reservations where id = 'c6e11111-1111-4111-8111-111111111111'),
  (app.property_today('c6b11111-1111-4111-8111-111111111111') + 1,
   app.property_today('c6b11111-1111-4111-8111-111111111111') + 3,
   'c6c11111-1111-4111-8111-111111111111'::uuid, 12000, 'TRY')::text,
  'on the same nights, in the same Unit, at the same price');

select is(
  (select (kind, note, business_date, changed_by, stay_id is null,
           from_starts_on = to_starts_on and from_ends_on = to_ends_on
             and from_unit_id = to_unit_id
             and from_rate_minor = to_rate_minor and from_rate_minor = 12000)::text
     from public.reservation_changes
    where reservation_id = 'c6e11111-1111-4111-8111-111111111111'),
  ('reinstated', 'Guest rang back, the wrong row was cancelled',
   app.property_today('c6b11111-1111-4111-8111-111111111111'),
   'c6222222-2222-4222-8222-222222222222'::uuid, true, true)::text,
  'a revision says who, when and why, and that it moved nothing');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11111-1111-4111-8111-111111111111', 'Guest rang back')$$,
  'RZR02', null,
  'a second press finds it confirmed and is refused, so two people make one reinstatement');

select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on)
    values ('c6a11111-1111-4111-8111-111111111111',
            'c6b11111-1111-4111-8111-111111111111',
            'c6c11111-1111-4111-8111-111111111111',
            'c6d11111-1111-4111-8111-111111111111', 'guest', 'confirmed',
            app.property_today('c6b11111-1111-4111-8111-111111111111') + 2,
            app.property_today('c6b11111-1111-4111-8111-111111111111') + 4)$$,
  '23P01', null,
  'it holds its nights again: a second booking over them is refused');

select app.set_request_context('c6555555-5555-4555-8555-555555555555');

select is(
  (select out_from_status from app.reinstate_reservation(
     'c6e11112-1111-4111-8111-111111111111', 'Guest arrived after midnight')),
  'no_show',
  'the manager takes a no-show back, a booking whose first night was yesterday');

select is(
  (select (status, starts_on)::text from public.reservations
    where id = 'c6e11112-1111-4111-8111-111111111111'),
  ('confirmed', app.property_today('c6b11111-1111-4111-8111-111111111111') - 1)::text,
  'still dated from yesterday, so it can be checked in today');

select app.set_request_context('c6111111-1111-4111-8111-111111111111');

select is(
  (select out_unit_id from app.reinstate_reservation(
     'c6e11118-1111-4111-8111-111111111111', 'Cancelled in error')),
  'c6c11118-1111-4111-8111-111111111111'::uuid,
  'the owner may, and is told which Unit the booking holds again');

select is(
  (select count(*)::int from public.reservation_changes
    where kind = 'reinstated'
      and reservation_id in ('c6e11111-1111-4111-8111-111111111111',
                             'c6e11112-1111-4111-8111-111111111111',
                             'c6e11118-1111-4111-8111-111111111111')),
  3,
  'each reinstatement left exactly one revision');

select is(
  (select count(*)::int from public.reservation_changes
    where kind = 'reinstated'
      and reservation_id in ('c6e11113-1111-4111-8111-111111111111',
                             'c6e11114-1111-4111-8111-111111111111',
                             'c6e11115-1111-4111-8111-111111111111',
                             'c6e11116-1111-4111-8111-111111111111',
                             'c6e11117-1111-4111-8111-111111111111')),
  0,
  'and a refusal left none');

-- ---------------------------------------------------------------------------
-- The revision cannot say nothing, and the gate can lapse
-- ---------------------------------------------------------------------------

reset role;

select throws_ok(
  $$insert into public.reservation_changes
      (organization_id, property_id, reservation_id, kind, business_date,
       from_starts_on, to_starts_on, from_unit_id, to_unit_id, changed_by)
    values ('c6a11111-1111-4111-8111-111111111111',
            'c6b11111-1111-4111-8111-111111111111',
            'c6e11119-1111-4111-8111-111111111111', 'reinstated',
            app.property_today('c6b11111-1111-4111-8111-111111111111'),
            app.property_today('c6b11111-1111-4111-8111-111111111111'),
            app.property_today('c6b11111-1111-4111-8111-111111111111'),
            'c6c11119-1111-4111-8111-111111111111',
            'c6c11119-1111-4111-8111-111111111111',
            'c6111111-1111-4111-8111-111111111111')$$,
  '23514', null,
  'a reinstatement with no reason is not a revision the table accepts');

select throws_ok(
  $$update public.reservation_changes set note = 'edited'
     where kind = 'reinstated'$$,
  null, null,
  'and the revisions are append-only');

update public.property_capabilities set enabled = false
 where property_id = 'c6b11111-1111-4111-8111-111111111111'
   and capability_key = 'front_desk';
set local role ranza_app;
select app.set_request_context('c6111111-1111-4111-8111-111111111111');

select throws_ok(
  $$select * from app.reinstate_reservation('c6e11119-1111-4111-8111-111111111111', 'Cancelled in error')$$,
  '42501', null,
  'a Property whose front desk is switched off cannot reinstate, even for its owner');

select is(
  (select status from public.reservations where id = 'c6e11119-1111-4111-8111-111111111111'),
  'cancelled',
  'and its booking stays as it was');

select * from finish();
rollback;
