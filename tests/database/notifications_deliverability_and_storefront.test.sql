-- Storefront price guard and confirmation, the Resident and low-stock alerts,
-- and what keeps a notification from reaching the wrong person
-- (SF-DEF-02, SF-DEF-05, NT-DEF-01, NT-DEF-02, NT-DEF-06, NT-DEF-07, NT-DEF-08,
-- NT-DEF-13, INV-DEF-03, ADR 0087). Migrations 20260916025500 to 20260916025700.
--
-- Every assertion carries the id of the edge-case row it proves. The sabotages
-- that were run against it, and the assertions that went red, are recorded in
-- docs/features/notifications/sabotage.md.
--
-- Dates are relative to the Property's own today and never fixed. `now()` is
-- frozen for the length of the transaction, so a message is made old by writing
-- an older timestamp and never by waiting.
--
-- No test names the owner role: `set local role none` would return to whichever
-- role connected, and every role this suite takes on is named by what it is.
begin;
select plan(97);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

-- Organizations: A sells, houses and stocks; B is somebody else's.
-- Users: 01 owner of A, 02 front desk of A (holds no inventory.manage and no
-- integrations.manage), 03 owner of B, 04 manager of A with no Property assigned,
-- 05 manager of A assigned to the yurt.
insert into public.users (id, email) values
  ('6d100000-0000-4000-8000-000000000001', 'd6-owner-a@example.test'),
  ('6d100000-0000-4000-8000-000000000002', 'd6-desk-a@example.test'),
  ('6d100000-0000-4000-8000-000000000003', 'd6-owner-b@example.test'),
  ('6d100000-0000-4000-8000-000000000004', 'd6-manager-unassigned@example.test'),
  ('6d100000-0000-4000-8000-000000000005', 'd6-manager-assigned@example.test');

insert into public.organizations (id, name, status, default_locale) values
  ('6d200000-0000-4000-8000-00000000000a', 'D6 Org A', 'active', 'tr'),
  ('6d200000-0000-4000-8000-00000000000b', 'D6 Org B', 'active', 'en');

insert into public.subscriptions (organization_id, status) values
  ('6d200000-0000-4000-8000-00000000000a', 'active'),
  ('6d200000-0000-4000-8000-00000000000b', 'active');

insert into public.entitlements (organization_id, module_key, status) values
  ('6d200000-0000-4000-8000-00000000000a', 'platform_core', 'active'),
  ('6d200000-0000-4000-8000-00000000000a', 'front_office', 'active'),
  ('6d200000-0000-4000-8000-00000000000a', 'billing_folios', 'active'),
  ('6d200000-0000-4000-8000-00000000000a', 'inventory', 'active'),
  ('6d200000-0000-4000-8000-00000000000b', 'platform_core', 'active'),
  ('6d200000-0000-4000-8000-00000000000b', 'inventory', 'active');

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('6d200000-0000-4000-8000-00000000000a', '6d100000-0000-4000-8000-000000000001', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('6d200000-0000-4000-8000-00000000000a', '6d100000-0000-4000-8000-000000000002', 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('6d200000-0000-4000-8000-00000000000b', '6d100000-0000-4000-8000-000000000003', 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('6d200000-0000-4000-8000-00000000000a', '6d100000-0000-4000-8000-000000000004', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties'),
  ('6d200000-0000-4000-8000-00000000000a', '6d100000-0000-4000-8000-000000000005', 'manager', '00000000-0000-0000-0000-000000000000', 'assigned_properties');

-- P1 sells instantly, P3 takes requests, P2 is the yurt that houses Residents
-- and holds stock.
insert into public.properties (id, organization_id, name, currency, status, operating_model) values
  ('6d300000-0000-4000-8000-0000000000a1', '6d200000-0000-4000-8000-00000000000a', 'D6 Hotel', 'TRY', 'active', 'hotel'),
  ('6d300000-0000-4000-8000-0000000000a3', '6d200000-0000-4000-8000-00000000000a', 'D6 Requests', 'TRY', 'active', 'hotel'),
  ('6d300000-0000-4000-8000-0000000000a2', '6d200000-0000-4000-8000-00000000000a', 'D6 Yurt', 'TRY', 'active', 'dormitory'),
  ('6d300000-0000-4000-8000-0000000000b1', '6d200000-0000-4000-8000-00000000000b', 'D6 Other Yurt', 'TRY', 'active', 'dormitory');

insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('6d300000-0000-4000-8000-0000000000a1', '6d200000-0000-4000-8000-00000000000a', 'direct_booking', true),
  ('6d300000-0000-4000-8000-0000000000a3', '6d200000-0000-4000-8000-00000000000a', 'direct_booking', true),
  ('6d300000-0000-4000-8000-0000000000a2', '6d200000-0000-4000-8000-00000000000a', 'finance', true),
  ('6d300000-0000-4000-8000-0000000000a2', '6d200000-0000-4000-8000-00000000000a', 'inventory', true),
  ('6d300000-0000-4000-8000-0000000000b1', '6d200000-0000-4000-8000-00000000000b', 'inventory', true);

insert into public.property_assignments (property_id, organization_id, user_id, status) values
  ('6d300000-0000-4000-8000-0000000000a2', '6d200000-0000-4000-8000-00000000000a', '6d100000-0000-4000-8000-000000000005', 'active');

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity) values
  ('6d400000-0000-4000-8000-0000000000a1', '6d300000-0000-4000-8000-0000000000a1', '6d200000-0000-4000-8000-00000000000a', 'D6-101', 'room', 2),
  ('6d400000-0000-4000-8000-0000000000a3', '6d300000-0000-4000-8000-0000000000a3', '6d200000-0000-4000-8000-00000000000a', 'D6-301', 'room', 2),
  ('6d400000-0000-4000-8000-0000000000a2', '6d300000-0000-4000-8000-0000000000a2', '6d200000-0000-4000-8000-00000000000a', 'D6-Y1', 'room', 1);

insert into public.property_rates (organization_id, property_id, unit_type, amount_minor) values
  ('6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a1', 'room', 150000),
  ('6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a3', 'room', 150000);

insert into public.storefront_properties
  (property_id, organization_id, slug, is_published, headline_en, city, booking_mode, updated_by) values
  ('6d300000-0000-4000-8000-0000000000a1', '6d200000-0000-4000-8000-00000000000a', 'd6-hotel', true, 'Quiet rooms', 'Istanbul', 'instant_confirmed', '6d100000-0000-4000-8000-000000000001'),
  ('6d300000-0000-4000-8000-0000000000a3', '6d200000-0000-4000-8000-00000000000a', 'd6-requests', true, 'Ask us', 'Istanbul', 'request_only', '6d100000-0000-4000-8000-000000000001');

create temp table d6_day (today date);
insert into d6_day select app.property_today('6d300000-0000-4000-8000-0000000000a1');
grant select on d6_day to ranza_app;

-- A booking by a stranger, as the page makes it. Nights are offsets from today.
create function pg_temp.d6_book(
  slug text, unit uuid, a integer, b integer, who text, key text,
  expected bigint default null, locale text default null
)
returns table (outcome text, code text, replayed boolean, total bigint)
language plpgsql as $$
begin
  return query
    select r.outcome, r.confirmation_code, r.replayed, r.total_minor
      from app.storefront_create_direct_booking(
             slug, unit,
             (select today + a from d6_day), (select today + b from d6_day),
             1, 0, 'Test', 'Guest', who, '+90 555 111 2233', null,
             key, 'd6:' || key, expected, locale) as r;
end;
$$;
grant execute on function pg_temp.d6_book(text, uuid, integer, integer, text, text, bigint, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- SF-DEF-05: the price shown is the price charged, decided inside the booking
-- ---------------------------------------------------------------------------

set local role ranza_app;

select is(
  (select outcome || ':' || total::text
     from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 10, 12,
                          'match@example.test', 'd6-key-match-0000001', 300000)),
  'booked:300000',
  'SF-DEF-05: a booking whose quoted total is still the price is made');

select is(
  (select outcome from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 20, 22,
                          'stale@example.test', 'd6-key-stale-0000001', 299999)),
  'price_changed',
  'SF-DEF-05: a quoted total that is no longer the price is refused as price_changed');

reset role;
select is(
  (select count(*)::int from public.storefront_bookings where idempotency_key = 'd6-key-stale-0000001'),
  0,
  'SF-DEF-05: and nothing was written for it: no booking, so the key is still free');
select is(
  (select count(*)::int from public.guests where email = 'stale@example.test'),
  0,
  'SF-DEF-05: and no Guest was made of a person who was not sold the room');

-- The rate is edited after the page quoted it: the guest holds 300000 and the
-- price is now 160000 a night, so they are refused rather than charged 320000.
update public.property_rates
   set amount_minor = 160000
 where property_id = '6d300000-0000-4000-8000-0000000000a1' and unit_type = 'room';

set local role ranza_app;
select is(
  (select outcome from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 30, 32,
                          'race@example.test', 'd6-key-race-00000001', 300000)),
  'price_changed',
  'SF-DEF-05: a rate edited after the quote refuses the stale total instead of booking at the new one');
select is(
  (select outcome || ':' || total::text
     from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 30, 32,
                          'race@example.test', 'd6-key-race-00000001', 320000)),
  'booked:320000',
  'SF-DEF-05: and the same key books at the new total once the guest has seen it');

select is(
  (select outcome || ':' || replayed::text
     from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 10, 12,
                          'match@example.test', 'd6-key-match-0000001', 300000)),
  'booked:true',
  'SF-DEF-05: a repeat of a booking already made is answered with it, whatever the rate has done since');
select is(
  (select outcome || ':' || total::text
     from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 10, 12,
                          'match@example.test', 'd6-key-match-0000001', 1)),
  'booked:300000',
  'SF-DEF-05: even with a stale total on the repeat: the booking made is the answer');

select is(
  (select outcome from app.storefront_create_direct_booking(
     'd6-hotel', '6d400000-0000-4000-8000-0000000000a1',
     (select today + 40 from d6_day), (select today + 41 from d6_day),
     1, 0, 'Test', 'Guest', 'plain@example.test', null, null,
     'd6-key-plain-000001', 'd6:plain')),
  'booked',
  'SF-DEF-05: a call that names no quoted total still books, as every caller did before');

select throws_ok(
  $$select * from app.storefront_create_direct_booking(
     'd6-hotel', '6d400000-0000-4000-8000-0000000000a1',
     (select today + 50 from d6_day), (select today + 51 from d6_day),
     1, 0, 'Test', 'Guest', 'neg@example.test', null, null,
     'd6-key-negative-001', 'd6:neg', -1, null)$$,
  '22023', NULL,
  'SF-DEF-05: a negative quoted total is not a booking this form sends');

select throws_ok(
  $$select * from app.storefront_create_direct_booking(
     'd6-hotel', '6d400000-0000-4000-8000-0000000000a1',
     (select today + 50 from d6_day), (select today + 51 from d6_day),
     1, 0, 'Test', 'Guest', 'loc@example.test', null, null,
     'd6-key-locale-0001', 'd6:loc', null, 'fr')$$,
  '22023', NULL,
  'SF-DEF-02: a language the product does not speak is not a booking this form sends');

select * from pg_temp.d6_book('d6-requests', '6d400000-0000-4000-8000-0000000000a3', 10, 12,
                              'asks@example.test', 'd6-key-request-0001', 300000, 'ar');
select * from pg_temp.d6_book('d6-hotel', '6d400000-0000-4000-8000-0000000000a1', 60, 62,
                              'arabic@example.test', 'd6-key-arabic-00001', 320000, 'ar');
reset role;

select is(
  (select pg_get_function_identity_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname = 'storefront_create_direct_booking'),
  'p_slug text, p_unit_id uuid, p_starts_on date, p_ends_on date, p_adults integer, p_children integer, p_guest_first_name text, p_guest_last_name text, p_guest_email text, p_guest_phone text, p_notes text, p_idempotency_key text, p_rate_limit_key text, p_expected_total_minor bigint, p_locale text',
  'SF-DEF-05: there is one booking function and not an overload beside it, so no call is ambiguous');

select ok(
  has_function_privilege('ranza_app',
    'app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text, bigint, text)',
    'execute')
  and not has_function_privilege('ranza_worker',
    'app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text, bigint, text)',
    'execute')
  and not has_function_privilege('ranza_auth',
    'app.storefront_create_direct_booking(text, uuid, date, date, integer, integer, text, text, text, text, text, text, text, bigint, text)',
    'execute'),
  'SF-DEF-05: the replaced booking function is executable by the request role and nobody else');

-- ---------------------------------------------------------------------------
-- SF-DEF-02, NT-DEF-01: what the confirmation says, and to whom it may be said
-- ---------------------------------------------------------------------------

-- A booking made at the desk, with no storefront key: nobody is to be written to.
insert into public.guests (id, organization_id, full_name, email) values
  ('6d500000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', 'Desk Guest', 'desk-guest@example.test');
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on) values
  ('6d600000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a1',
   '6d400000-0000-4000-8000-0000000000a1', '6d500000-0000-4000-8000-000000000001', 'guest', 'confirmed',
   (select today + 100 from d6_day), (select today + 102 from d6_day));

create temp table d6_booking as
  select kept.reservation_id, kept.idempotency_key
    from public.storefront_bookings as kept
   where kept.idempotency_key in
     ('d6-key-match-0000001', 'd6-key-request-0001', 'd6-key-arabic-00001', 'd6-key-race-00000001');
grant select on d6_booking to ranza_worker;

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.confirmation');

select is(
  (select guest_name || '|' || guest_email || '|' || property_name || '|' || unit_name || '|' || nights::text
          || '|' || total_minor::text || '|' || currency || '|' || booking_mode
     from app.direct_booking_notification_details(
            (select reservation_id from d6_booking where idempotency_key = 'd6-key-match-0000001'))),
  'Test Guest|match@example.test|D6 Hotel|D6-101|2|300000|TRY|instant_confirmed',
  'NT-DEF-01: the confirmation of an instant booking says who, where, which room, how many nights and the exact total');

select is(
  (select booking_mode from app.direct_booking_notification_details(
     (select reservation_id from d6_booking where idempotency_key = 'd6-key-request-0001'))),
  'request_only',
  'NT-DEF-01: a booking that was only asked for is told as a request, not as a confirmation');

select is(
  (select locale from app.direct_booking_notification_details(
     (select reservation_id from d6_booking where idempotency_key = 'd6-key-arabic-00001'))),
  'ar',
  'SF-DEF-02: the confirmation is written in the language the guest booked in');

select is(
  (select locale from app.direct_booking_notification_details(
     (select reservation_id from d6_booking where idempotency_key = 'd6-key-match-0000001'))),
  'tr',
  'SF-DEF-02: and in the Organization''s own language when the page named none');

select is_empty(
  $$select * from app.direct_booking_notification_details('6d600000-0000-4000-8000-000000000001')$$,
  'SF-DEF-02: a booking made at the desk is not one the storefront made, so nobody is written to');

select is_empty(
  $$select * from app.direct_booking_notification_details('6d600000-0000-4000-8000-0000000000ff')$$,
  'SF-DEF-02: an id that names no booking is no row, not an error');

reset role;
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000b', 'd6.confirmation');
select is_empty(
  $$select * from app.direct_booking_notification_details(
      (select reservation_id from d6_booking where idempotency_key = 'd6-key-match-0000001'))$$,
  'SF-DEF-02: another Organization''s worker cannot read this booking''s guest, whatever an event claims');
reset role;

select set_config('app.worker_organization_id', '', true);
set local role ranza_worker;
select throws_ok(
  $$select * from app.direct_booking_notification_details('6d600000-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'SF-DEF-02: with no worker context there is nobody to answer');
reset role;

-- A guest who was anonymized, and a booking cancelled before the worker got to it.
update public.guests
   set anonymized_at = now(), email = null, phone = null, full_name = 'Anonymized'
 where email = 'arabic@example.test';
update public.reservations
   set status = 'cancelled'
 where id = (select reservation_id from d6_booking where idempotency_key = 'd6-key-request-0001');

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.confirmation');
select is_empty(
  $$select * from app.direct_booking_notification_details(
      (select reservation_id from d6_booking where idempotency_key = 'd6-key-arabic-00001'))$$,
  'SF-DEF-02: a guest who has been anonymized has no address and is written to by nobody');
select is_empty(
  $$select * from app.direct_booking_notification_details(
      (select reservation_id from d6_booking where idempotency_key = 'd6-key-request-0001'))$$,
  'SF-DEF-02: a booking cancelled before the worker got to it is told to nobody');
reset role;

-- The refusal of a desk booking has a second, narrower reason that would answer
-- the same: a desk booking holds no storefront key, and no price either. Neither
-- says the source filter that is written for it works, so it gets a state where
-- only that filter can decide: a priced reservation made some other way that
-- nevertheless carries a storefront key.
-- (The anonymized-guest filter has no such state: the database refuses an
-- anonymized guest that still holds an address, guests_anonymized_hold_nothing,
-- so the missing address binds and the filter is defence beside it.)
insert into public.guests (id, organization_id, full_name, email) values
  ('6d500000-0000-4000-8000-0000000000f1', '6d200000-0000-4000-8000-00000000000a', 'Phone Guest', 'phone-guest@example.test');
-- A price is taken when a booking is, from the rate book, for a Property the
-- caller reaches or the storefront names; here the storefront's own setting.
select set_config('app.storefront_booking_property', '6d300000-0000-4000-8000-0000000000a1', true);
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, booking_source, starts_on, ends_on) values
  ('6d600000-0000-4000-8000-0000000000f1', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a1',
   '6d400000-0000-4000-8000-0000000000a1', '6d500000-0000-4000-8000-0000000000f1', 'guest', 'confirmed', 'phone',
   (select today + 200 from d6_day), (select today + 202 from d6_day));
select set_config('app.storefront_booking_property', '', true);
select is(
  (select nightly_rate_minor is not null from public.reservations where id = '6d600000-0000-4000-8000-0000000000f1'),
  true,
  'SF-DEF-02: the fixture is priced, so only the source can keep it out');
insert into public.storefront_bookings (organization_id, idempotency_key, property_id, reservation_id, request_digest) values
  ('6d200000-0000-4000-8000-00000000000a', 'd6-key-forged-phone-01', '6d300000-0000-4000-8000-0000000000a1', '6d600000-0000-4000-8000-0000000000f1', 'd6');

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.confirmation');
select is_empty(
  $$select * from app.direct_booking_notification_details('6d600000-0000-4000-8000-0000000000f1')$$,
  'SF-DEF-02: a reservation that was not made on the storefront is not written to even when it carries a storefront key');
reset role;

select ok(
  has_function_privilege('ranza_worker', 'app.direct_booking_notification_details(uuid)', 'execute')
  and not has_function_privilege('ranza_app', 'app.direct_booking_notification_details(uuid)', 'execute')
  and not has_function_privilege('ranza_auth', 'app.direct_booking_notification_details(uuid)', 'execute')
  and not has_function_privilege('public', 'app.direct_booking_notification_details(uuid)', 'execute'),
  'SF-DEF-02: the confirmation details are executable by ranza_worker alone');

-- ---------------------------------------------------------------------------
-- NT-DEF-02: a Resident is told their instalment is overdue
-- ---------------------------------------------------------------------------

insert into public.guests (id, organization_id, full_name, email, phone) values
  ('6d500000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', 'D6 Resident', 'd6-resident@example.test', '+905551112233');

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on) values
  ('6d600000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6d400000-0000-4000-8000-0000000000a2', '6d500000-0000-4000-8000-000000000002', 'resident', 'confirmed',
   (select today - 60 from d6_day), (select today + 200 from d6_day));

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id, user_id,
   stay_type, status, starts_on, ends_on) values
  ('6d700000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6d400000-0000-4000-8000-0000000000a2', '6d600000-0000-4000-8000-000000000002', '6d100000-0000-4000-8000-000000000002',
   'resident', 'in_house', (select today - 60 from d6_day), (select today + 200 from d6_day));
update public.reservations set status = 'checked_in'
 where id = '6d600000-0000-4000-8000-000000000002';

insert into public.payment_plans (id, organization_id, property_id, reservation_id, currency, created_by) values
  ('6d800000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6d600000-0000-4000-8000-000000000002', 'TRY', '6d100000-0000-4000-8000-000000000001');

-- One a month and a half late, outside the window an alert is news in, and one
-- ten days late.
insert into public.plan_instalments
  (id, organization_id, property_id, plan_id, ordinal, amount_minor, due_on, revision) values
  ('6d900000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6d800000-0000-4000-8000-000000000001', 1, 50000, (select today - 45 from d6_day), 1),
  ('6d900000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6d800000-0000-4000-8000-000000000001', 2, 75000, (select today - 10 from d6_day), 1);

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.resident_overdue');

select is(
  (select array_agg(pending.subject_id order by pending.subject_id) from app.resident_overdue_alerts_pending() as pending),
  array['6d900000-0000-4000-8000-000000000002']::text[],
  'NT-DEF-02: the instalment ten days late is due an alert, and the one forty-five days late is not (it is the desk''s to chase)');

select is(
  (select pending.resident_name || '|' || pending.resident_email || '|' || pending.resident_phone
          || '|' || pending.amount_minor::text || '|' || pending.currency || '|' || pending.locale
     from app.resident_overdue_alerts_pending() as pending),
  'D6 Resident|d6-resident@example.test|+905551112233|75000|TRY|tr',
  'NT-DEF-02: it carries the Resident''s own address and number, the exact amount and the Organization''s language');

select is(
  (select count(*)::int from app.organizations_with_resident_overdue_alerts_due()
    where organization_id = '6d200000-0000-4000-8000-00000000000a'),
  1,
  'NT-DEF-02: the worker can ask which Organizations have somebody to write to');
reset role;

-- The gate: the Property stops keeping billing, and a Resident with no address.
update public.property_capabilities set enabled = false
 where property_id = '6d300000-0000-4000-8000-0000000000a2' and capability_key = 'finance';
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.resident_overdue');
select is_empty(
  $$select * from app.resident_overdue_alerts_pending()$$,
  'NT-DEF-02: a Property that does not keep billing writes to nobody about money');
reset role;
update public.property_capabilities set enabled = true
 where property_id = '6d300000-0000-4000-8000-0000000000a2' and capability_key = 'finance';

update public.guests set email = null, phone = null
 where id = '6d500000-0000-4000-8000-000000000002';
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.resident_overdue');
select is_empty(
  $$select * from app.resident_overdue_alerts_pending()$$,
  'NT-DEF-02: a Resident the desk holds no address for is not written to');
reset role;
update public.guests set email = 'd6-resident@example.test', phone = '+905551112233'
 where id = '6d500000-0000-4000-8000-000000000002';

-- Queueing one channel is the instalment spoken for: the key carries the
-- channel, so an sms has room beside the email, and the cause is decided once.
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.resident_overdue');
select ok(
  notifications.enqueue_for_worker(
    '6d200000-0000-4000-8000-00000000000a', 'email', 'd6-resident@example.test', 'tr',
    'overdue_instalment_alert', 's', 'b', null,
    'overdue_instalment:6d900000-0000-4000-8000-000000000002:email'),
  'NT-DEF-02: the alert is queued under the instalment''s own key, with the channel in it');
select is_empty(
  $$select * from app.resident_overdue_alerts_pending()$$,
  'NT-DEF-02: and an instalment that has been queued is not decided again on the next pass');
select ok(
  notifications.enqueue_for_worker(
    '6d200000-0000-4000-8000-00000000000a', 'sms', '+905551112233', 'tr',
    'overdue_instalment_alert', '', 'b', null,
    'overdue_instalment:6d900000-0000-4000-8000-000000000002:sms'),
  'NT-DEF-02: the sms for the same instalment is a message of its own, not swallowed by the email''s key');
reset role;

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000b', 'd6.resident_overdue');
select is_empty(
  $$select * from app.resident_overdue_alerts_pending()$$,
  'NT-DEF-02: another Organization''s worker is told of none of this Organization''s Residents');
reset role;
select set_config('app.worker_organization_id', '', true);
set local role ranza_worker;
select throws_ok(
  $$select * from app.resident_overdue_alerts_pending()$$,
  '42501', NULL,
  'NT-DEF-02: with no worker context there is nobody to answer');
reset role;

select ok(
  has_function_privilege('ranza_worker', 'app.resident_overdue_alerts_pending()', 'execute')
  and has_function_privilege('ranza_worker', 'app.organizations_with_resident_overdue_alerts_due()', 'execute')
  and not has_function_privilege('ranza_app', 'app.resident_overdue_alerts_pending()', 'execute')
  and not has_function_privilege('ranza_app', 'app.organizations_with_resident_overdue_alerts_due()', 'execute')
  and not has_function_privilege('ranza_auth', 'app.resident_overdue_alerts_pending()', 'execute')
  and not has_function_privilege('ranza_worker', 'app.resident_overdue_alert_candidates(uuid)', 'execute')
  and not has_function_privilege('ranza_app', 'app.resident_overdue_alert_candidates(uuid)', 'execute'),
  'NT-DEF-02: the two worker functions are the worker''s alone and the candidate list is nobody''s');

-- ---------------------------------------------------------------------------
-- INV-DEF-03: the people who reorder are told an item reached its reorder level
-- ---------------------------------------------------------------------------

insert into inventory.items
  (id, organization_id, sku, name, category, uom, reorder_level_milli, currency) values
  ('6da00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', 'D6-TOWEL', 'Bath towels', 'linen', 'piece', 10000, 'TRY'),
  ('6da00000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', 'D6-PEN', 'Pens', 'office', 'piece', 0, 'TRY');
insert into inventory.locations
  (id, organization_id, scope_id, code, name, location_type) values
  ('6db00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2', 'MAIN', 'Main store', 'main_store');

insert into inventory.movements
  (id, organization_id, scope_id, item_id, location_id, movement_type, delta_milli, currency, reason, recorded_by) values
  ('6dc00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6da00000-0000-4000-8000-000000000001', '6db00000-0000-4000-8000-000000000001', 'receipt', 20000, 'TRY', 'opening stock', '6d100000-0000-4000-8000-000000000001'),
  ('6dc00000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6da00000-0000-4000-8000-000000000001', '6db00000-0000-4000-8000-000000000001', 'issue', -12000, 'TRY', 'rooms restocked', '6d100000-0000-4000-8000-000000000001'),
  ('6dc00000-0000-4000-8000-000000000003', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6da00000-0000-4000-8000-000000000002', '6db00000-0000-4000-8000-000000000001', 'receipt', 5, 'TRY', 'a pen', '6d100000-0000-4000-8000-000000000001');

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.low_stock');

select is(
  (select string_agg(user_id::text, ',' order by user_id)
     from app.inventory_low_stock_alert_targets(
            '6d200000-0000-4000-8000-00000000000a', '6dc00000-0000-4000-8000-000000000002')),
  '6d100000-0000-4000-8000-000000000001,6d100000-0000-4000-8000-000000000005',
  'INV-DEF-03: the owner and the manager assigned to the Property are told; the desk, the unassigned manager and the other Organization are not');

select is(
  (select item_name || '|' || item_sku || '|' || location_name || '|' || property_name || '|' || on_hand_milli::text || '|' || reorder_level_milli::text
     from app.inventory_low_stock_alert_targets(
            '6d200000-0000-4000-8000-00000000000a', '6dc00000-0000-4000-8000-000000000002')
    limit 1),
  'Bath towels|D6-TOWEL|Main store|D6 Yurt|8000|10000',
  'INV-DEF-03: it names the item, where it is held and how low it is, read from the ledger');

select is_empty(
  $$select * from app.inventory_low_stock_alert_targets(
      '6d200000-0000-4000-8000-00000000000a', '6dc00000-0000-4000-8000-000000000003')$$,
  'INV-DEF-03: an item with no reorder level has nothing to be low against');

select is_empty(
  $$select * from app.inventory_low_stock_alert_targets(
      '6d200000-0000-4000-8000-00000000000a', '6dc00000-0000-4000-8000-0000000000ff')$$,
  'INV-DEF-03: a movement that does not exist tells nobody anything');

select throws_ok(
  $$select * from app.inventory_low_stock_alert_targets(
      '6d200000-0000-4000-8000-00000000000b', '6dc00000-0000-4000-8000-000000000002')$$,
  '42501', NULL,
  'INV-DEF-03: a worker scoped to one Organization cannot ask about another''s movement');
reset role;

-- Restocked since the event: the shelf is full, so nobody is written to.
insert into inventory.movements
  (id, organization_id, scope_id, item_id, location_id, movement_type, delta_milli, currency, reason, recorded_by) values
  ('6dc00000-0000-4000-8000-000000000004', '6d200000-0000-4000-8000-00000000000a', '6d300000-0000-4000-8000-0000000000a2',
   '6da00000-0000-4000-8000-000000000001', '6db00000-0000-4000-8000-000000000001', 'receipt', 5000, 'TRY', 'delivery', '6d100000-0000-4000-8000-000000000001');
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.low_stock');
select is_empty(
  $$select * from app.inventory_low_stock_alert_targets(
      '6d200000-0000-4000-8000-00000000000a', '6dc00000-0000-4000-8000-000000000002')$$,
  'INV-DEF-03: an item that has been restocked since the event is no longer low, and nobody is told');
reset role;
delete from public.property_capabilities
 where property_id = '6d300000-0000-4000-8000-0000000000a2' and capability_key = 'inventory';
update inventory.items set reorder_level_milli = 20000
 where id = '6da00000-0000-4000-8000-000000000001';
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.low_stock');
select is_empty(
  $$select * from app.inventory_low_stock_alert_targets(
      '6d200000-0000-4000-8000-00000000000a', '6dc00000-0000-4000-8000-000000000002')$$,
  'INV-DEF-03: a Property that does not keep inventory is told nothing about its shelves');
reset role;

select ok(
  has_function_privilege('ranza_worker', 'app.inventory_low_stock_alert_targets(uuid, uuid)', 'execute')
  and not has_function_privilege('ranza_app', 'app.inventory_low_stock_alert_targets(uuid, uuid)', 'execute')
  and not has_function_privilege('ranza_auth', 'app.inventory_low_stock_alert_targets(uuid, uuid)', 'execute')
  and not has_function_privilege('public', 'app.inventory_low_stock_alert_targets(uuid, uuid)', 'execute'),
  'INV-DEF-03: who to tell is the worker''s to ask and nobody else''s');

-- ---------------------------------------------------------------------------
-- NT-DEF-13: an address that bounced or complained is never written to again
-- ---------------------------------------------------------------------------

insert into notifications.messages
  (id, organization_id, channel, recipient, locale, template_key, subject, body_text,
   idempotency_key, status, sent_at, provider_message_id) values
  ('6dd00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', 'email',
   'Bounced@Example.test', 'en', 'booking_confirmation', 'Hello', 'Body', 'd6:sent-to-bounced',
   'sent', now(), 're_d6_bounce'),
  ('6dd00000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', 'email',
   'bounced@example.test', 'en', 'booking_confirmation', 'Hello', 'Body', 'd6:next-to-bounced',
   'queued', null, null),
  ('6dd00000-0000-4000-8000-000000000003', '6d200000-0000-4000-8000-00000000000a', 'email',
   'fine@example.test', 'en', 'booking_confirmation', 'Hello', 'Body', 'd6:next-to-fine',
   'queued', null, null),
  ('6dd00000-0000-4000-8000-000000000004', '6d200000-0000-4000-8000-00000000000b', 'email',
   'bounced@example.test', 'en', 'booking_confirmation', 'Hello', 'Body', 'd6:other-org-same-address',
   'queued', null, null);

set local role ranza_worker;
select is(
  notifications.record_suppression('re_d6_bounce', 'hard_bounce', 'evt_d6_1'),
  true,
  'NT-DEF-13: a hard bounce is recorded against the address the provider''s message went to');
select is(
  notifications.record_suppression('re_d6_bounce', 'spam_complaint', 'evt_d6_2'),
  false,
  'NT-DEF-13: a second report for the same address records nothing, and the first reason stands');
select is(
  notifications.record_suppression('re_d6_unknown', 'hard_bounce', 'evt_d6_3'),
  false,
  'NT-DEF-13: an event for a message that is not ours suppresses nothing');
select throws_ok(
  $$select notifications.record_suppression('re_d6_bounce', 'angry', 'evt_d6_4')$$,
  '22023', NULL,
  'NT-DEF-13: a reason the table does not hold is refused');
reset role;

select is(
  (select organization_id::text || '|' || channel || '|' || recipient_normalized || '|' || reason
     from notifications.suppressions
    where organization_id in ('6d200000-0000-4000-8000-00000000000a', '6d200000-0000-4000-8000-00000000000b')),
  '6d200000-0000-4000-8000-00000000000a|email|bounced@example.test|hard_bounce',
  'NT-DEF-13: the address is stored in one spelling, in the Organization the message belonged to, and no other');

set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.claim');
select is_empty(
  $$select * from notifications.claim_message('6dd00000-0000-4000-8000-000000000002')$$,
  'NT-DEF-13: a message to a suppressed address is not handed to a transport');
select is(
  (select count(*)::int from notifications.claim_message('6dd00000-0000-4000-8000-000000000003')),
  1,
  'NT-DEF-13: a message to anybody else is claimed as before');
reset role;

select is(
  (select status || '|' || attempts::text || '|' || (last_error like 'not sent: the recipient is suppressed (hard_bounce)%')::text
     from notifications.messages where id = '6dd00000-0000-4000-8000-000000000002'),
  'suppressed|0|true',
  'NT-DEF-13: the message says plainly that it was suppressed and why, and spent no attempt');
select is(
  (select count(*)::int from notifications.delivery_attempts
    where message_id = '6dd00000-0000-4000-8000-000000000002'),
  0,
  'NT-DEF-13: and nothing is recorded as an attempt, because nothing was attempted');
select is(
  (select status from notifications.messages where id = '6dd00000-0000-4000-8000-000000000004'),
  'queued',
  'NT-DEF-13: a suppression is one Organization''s: the same address is still written to by another');

select is_empty(
  $$select * from notifications.due_messages(50, array['email']) where message_id = '6dd00000-0000-4000-8000-000000000002'$$,
  'NT-DEF-13: a suppressed message is never due again');

select throws_ok(
  $$update notifications.suppressions set reason = 'unsubscribed'$$,
  '42501', NULL,
  'NT-DEF-13: a suppression is not rewritten, even by the owner');
select throws_ok(
  $$delete from notifications.suppressions$$,
  '42501', NULL,
  'NT-DEF-13: nor removed');

set local role ranza_app;
select app.set_request_context('6d100000-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from notifications.suppressions),
  1,
  'NT-DEF-06: Staff who manage the Organization''s integrations can see its suppressions');
select throws_ok(
  $$insert into notifications.suppressions (organization_id, channel, recipient_normalized, reason)
    values ('6d200000-0000-4000-8000-00000000000a', 'email', 'x@example.test', 'hard_bounce')$$,
  '42501', NULL,
  'NT-DEF-13: and a request cannot write one');
select app.set_request_context('6d100000-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from notifications.suppressions),
  0,
  'NT-DEF-06: Staff without the permission see none of them');
select app.set_request_context('6d100000-0000-4000-8000-000000000003');
select is(
  (select count(*)::int from notifications.suppressions),
  0,
  'NT-DEF-06: and another Organization''s owner sees none of this one''s');
reset role;

select ok(
  has_function_privilege('ranza_worker', 'notifications.record_suppression(text, text, text)', 'execute')
  and not has_function_privilege('ranza_app', 'notifications.record_suppression(text, text, text)', 'execute')
  and not has_function_privilege('ranza_auth', 'notifications.record_suppression(text, text, text)', 'execute')
  and not has_function_privilege('public', 'notifications.record_suppression(text, text, text)', 'execute'),
  'NT-DEF-13: only the worker records a suppression');

-- ---------------------------------------------------------------------------
-- NT-DEF-07: one Organization cannot exhaust everybody's sending
-- ---------------------------------------------------------------------------

-- Org B is the runaway: a ceiling of two an hour, two already sent, and sixty
-- more queued that were made before Org A's one message.
insert into notifications.org_rate_limits (organization_id, hourly_cap, daily_cap) values
  ('6d200000-0000-4000-8000-00000000000b', 2, 10);

insert into notifications.messages
  (organization_id, channel, recipient, locale, template_key, subject, body_text,
   idempotency_key, status, sent_at, created_at, next_attempt_at)
select '6d200000-0000-4000-8000-00000000000b', 'email', 'sent' || n || '@example.test', 'en', 'k',
       's', 'b', 'd6:sent-b-' || n, 'sent', now(), now() - interval '3 hours', now() - interval '3 hours'
  from generate_series(1, 2) as n;
insert into notifications.messages
  (organization_id, channel, recipient, locale, template_key, subject, body_text,
   idempotency_key, created_at, next_attempt_at)
select '6d200000-0000-4000-8000-00000000000b', 'email', 'queued' || n || '@example.test', 'en', 'k',
       's', 'b', 'd6:queued-b-' || n, now() - interval '2 hours', now() - interval '2 hours'
  from generate_series(1, 60) as n;
insert into notifications.messages
  (id, organization_id, channel, recipient, locale, template_key, subject, body_text,
   idempotency_key, created_at, next_attempt_at) values
  ('6dd00000-0000-4000-8000-0000000000a1', '6d200000-0000-4000-8000-00000000000a', 'email',
   'a-waits@example.test', 'en', 'k', 's', 'b', 'd6:a-waits', now() - interval '1 hour', now() - interval '1 hour');

select ok(
  (select bool_and(organization_id <> '6d200000-0000-4000-8000-00000000000b')
     from notifications.due_messages(50, array['email'])),
  'NT-DEF-07: an Organization at its hourly ceiling is offered nothing to the dispatcher');
select ok(
  exists (select 1 from notifications.due_messages(50, array['email'])
           where message_id = '6dd00000-0000-4000-8000-0000000000a1'),
  'NT-DEF-07: and its sixty queued messages, made first, do not push another Organization''s out of the batch');
select is(
  (select count(*)::int from notifications.messages
    where organization_id = '6d200000-0000-4000-8000-00000000000b' and status = 'queued' and attempts = 0),
  61,
  'NT-DEF-07: the capped Organization''s messages stay queued and spend no attempt');

-- The hour moves on: two sent more than an hour ago, and the day is not yet full.
update notifications.messages set sent_at = now() - interval '2 hours'
 where organization_id = '6d200000-0000-4000-8000-00000000000b' and status = 'sent';
select ok(
  exists (select 1 from notifications.due_messages(50, array['email'])
           where organization_id = '6d200000-0000-4000-8000-00000000000b'),
  'NT-DEF-07: when the hour has passed the Organization is offered again, without anybody asking');

-- The day: ten sent today is the whole day, whatever the hour says.
insert into notifications.messages
  (organization_id, channel, recipient, locale, template_key, subject, body_text,
   idempotency_key, status, sent_at, created_at, next_attempt_at)
select '6d200000-0000-4000-8000-00000000000b', 'email', 'day' || n || '@example.test', 'en', 'k',
       's', 'b', 'd6:day-b-' || n, 'sent', now() - interval '5 hours', now() - interval '5 hours', now() - interval '5 hours'
  from generate_series(1, 8) as n;
select ok(
  not exists (select 1 from notifications.due_messages(50, array['email'])
               where organization_id = '6d200000-0000-4000-8000-00000000000b'),
  'NT-DEF-07: a daily ceiling holds even when no single hour is full');

delete from notifications.org_rate_limits;
select ok(
  exists (select 1 from notifications.due_messages(50, array['email'])
           where organization_id = '6d200000-0000-4000-8000-00000000000b'),
  'NT-DEF-07: with no override the defaults apply, and ten in a day is nowhere near them');

select ok(
  not has_function_privilege('ranza_worker', 'notifications.capped_organizations()', 'execute')
  and not has_function_privilege('ranza_app', 'notifications.capped_organizations()', 'execute')
  and not has_table_privilege('ranza_app', 'notifications.org_rate_limits', 'select')
  and not has_table_privilege('ranza_worker', 'notifications.org_rate_limits', 'select'),
  'NT-DEF-07: the ceiling is nobody''s to read or raise but the owner''s');

-- ---------------------------------------------------------------------------
-- NT-DEF-06: a dead letter is put back by somebody who may, and the act is recorded
-- ---------------------------------------------------------------------------

insert into notifications.messages
  (id, organization_id, channel, recipient, locale, template_key, subject, body_text,
   idempotency_key, status, attempts, max_attempts, last_error) values
  ('6de00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', 'email',
   'dead@example.test', 'en', 'booking_confirmation', 's', 'b', 'd6:dead-1', 'dead_letter', 6, 6, 'the provider refused it'),
  ('6de00000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', 'email',
   'queued@example.test', 'en', 'booking_confirmation', 's', 'b', 'd6:dead-2', 'queued', 0, 6, null),
  ('6de00000-0000-4000-8000-000000000003', '6d200000-0000-4000-8000-00000000000a', 'email',
   'redacted@example.test', 'en', 'portal_invitation', 's', '[redacted]', 'd6:dead-3', 'dead_letter', 6, 6, 'gone'),
  ('6de00000-0000-4000-8000-000000000004', '6d200000-0000-4000-8000-00000000000a', 'email',
   'maxed@example.test', 'en', 'booking_confirmation', 's', 'b', 'd6:dead-4', 'dead_letter', 20, 20, 'gone'),
  ('6de00000-0000-4000-8000-000000000005', '6d200000-0000-4000-8000-00000000000b', 'email',
   'theirs@example.test', 'en', 'booking_confirmation', 's', 'b', 'd6:dead-5', 'dead_letter', 6, 6, 'gone');
update notifications.messages set body_redacted_at = now()
 where id = '6de00000-0000-4000-8000-000000000003';

set local role ranza_app;
select app.set_request_context('6d100000-0000-4000-8000-000000000001');

select is(
  notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000001'),
  'requeued',
  'NT-DEF-06: a manager of the integrations puts a dead letter back in the queue');
select is(
  notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000002'),
  'not_dead_letter',
  'NT-DEF-06: a message that has not given up has nothing to put back');
select is(
  notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000003'),
  'redacted',
  'NT-DEF-06: a message whose body was blanked is never resent as the word redacted');
select is(
  notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000004'),
  'exhausted',
  'NT-DEF-06: one that has spent the most attempts the table allows is refused');
select is(
  notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6dd00000-0000-4000-8000-000000000002'),
  'suppressed',
  'NT-DEF-06: a suppressed message is not a dead letter and is not retried');
select is(
  notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000005'),
  'not_found',
  'NT-DEF-06: another Organization''s message is not found, and its existence is not confirmed');

select app.set_request_context('6d100000-0000-4000-8000-000000000002');
select throws_ok(
  $$select notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'NT-DEF-06: Staff who do not manage the integrations cannot put anything back');
select app.set_request_context('6d100000-0000-4000-8000-000000000003');
select throws_ok(
  $$select notifications.retry_dead_letter('6d200000-0000-4000-8000-00000000000a', '6de00000-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'NT-DEF-06: nor can the owner of another Organization');
reset role;

select is(
  (select status || '|' || attempts::text || '|' || max_attempts::text
     from notifications.messages where id = '6de00000-0000-4000-8000-000000000001'),
  'queued|6|9',
  'NT-DEF-06: it is queued with three more attempts and the attempts already spent are not rewritten');
select is(
  (select count(*)::int from audit.records
    where action = 'notification.retried'
      and subject_id = '6de00000-0000-4000-8000-000000000001'
      and actor_id = '6d100000-0000-4000-8000-000000000001'
      and organization_id = '6d200000-0000-4000-8000-00000000000a'
      and context::text not like '%dead@example.test%'),
  1,
  'NT-DEF-06: who put it back is recorded, without the address');

-- The retry has to be sendable: the attempt number continues where it stopped
-- instead of colliding with the history.
insert into notifications.delivery_attempts
  (message_id, organization_id, attempt_number, outcome, provider_status, error_summary)
select '6de00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', n,
       'retryable', '503', 'down'
  from generate_series(1, 6) as n;
set local role ranza_worker;
select app.set_worker_context('6d200000-0000-4000-8000-00000000000a', 'd6.retry');
create temp table d6_lease as
  select attempt, lease_id
    from notifications.claim_message('6de00000-0000-4000-8000-000000000001');
select is(
  (select attempt from d6_lease),
  7,
  'NT-DEF-06: the retried message is claimed as attempt seven');
select is(
  notifications.record_attempt(
    '6de00000-0000-4000-8000-000000000001', (select lease_id from d6_lease),
    'sent', '202', 're_retried', null, 10, null),
  'sent',
  'NT-DEF-06: and its outcome is recorded, because the attempt number continues instead of colliding with the history');
reset role;
select is(
  (select count(*)::int from notifications.delivery_attempts
    where message_id = '6de00000-0000-4000-8000-000000000001' and attempt_number = 7),
  1,
  'NT-DEF-06: the seventh attempt is in the history beside the six that came before it');

select ok(
  has_function_privilege('ranza_app', 'notifications.retry_dead_letter(uuid, uuid)', 'execute')
  and not has_function_privilege('ranza_worker', 'notifications.retry_dead_letter(uuid, uuid)', 'execute')
  and not has_function_privilege('ranza_auth', 'notifications.retry_dead_letter(uuid, uuid)', 'execute')
  and not has_function_privilege('public', 'notifications.retry_dead_letter(uuid, uuid)', 'execute'),
  'NT-DEF-06: retrying is a request''s command, which only the request role holds');

set local role ranza_app;
select app.set_request_context('6d100000-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from notifications.messages where status = 'dead_letter'),
  2,
  'NT-DEF-06: the screen can list the dead letters of the Organization it manages, and not the one just put back');
select throws_ok(
  $$select body_text from notifications.messages limit 1$$,
  '42501', NULL,
  'NT-DEF-06: and still cannot read a body');
select is(
  (select count(*)::int from notifications.messages where body_redacted_at is not null),
  1,
  'NT-DEF-06: but can see which messages had theirs blanked');
reset role;

-- ---------------------------------------------------------------------------
-- NT-DEF-08: a body that carried a credential does not outlive the link
-- ---------------------------------------------------------------------------

insert into notifications.messages
  (id, organization_id, channel, recipient, locale, template_key, subject, body_text, body_html,
   idempotency_key, status, sent_at, created_at, next_attempt_at) values
  ('6df00000-0000-4000-8000-000000000001', '6d200000-0000-4000-8000-00000000000a', 'email', 'inv1@example.test', 'en',
   'portal_invitation', 's', 'open https://x.test/accept?token=secret', '<a href="https://x.test/accept?token=secret">x</a>',
   'd6:cred-old-sent', 'sent', now() - interval '40 days', now() - interval '40 days', now() - interval '40 days'),
  ('6df00000-0000-4000-8000-000000000002', '6d200000-0000-4000-8000-00000000000a', 'email', 'inv2@example.test', 'en',
   'staff_invitation', 's', 'open https://x.test/accept?token=fresh', null,
   'd6:cred-new-sent', 'sent', now() - interval '3 days', now() - interval '3 days', now() - interval '3 days'),
  ('6df00000-0000-4000-8000-000000000003', '6d200000-0000-4000-8000-00000000000a', 'email', 'conf@example.test', 'en',
   'booking_confirmation', 's', 'Your booking MN-1', null,
   'd6:cred-not-a-credential', 'sent', now() - interval '40 days', now() - interval '40 days', now() - interval '40 days'),
  ('6df00000-0000-4000-8000-000000000004', '6d200000-0000-4000-8000-00000000000a', 'email', 'inv4@example.test', 'en',
   'password_reset', 's', 'reset https://x.test/reset?token=stuck', null,
   'd6:cred-old-queued', 'queued', null, now() - interval '40 days', now() - interval '40 days'),
  ('6df00000-0000-4000-8000-000000000005', '6d200000-0000-4000-8000-00000000000a', 'email', 'inv5@example.test', 'en',
   'owner_invitation', 's', 'open https://x.test/accept?token=sending', null,
   'd6:cred-old-sent-owner', 'sent', now() - interval '35 days', now() - interval '35 days', now() - interval '35 days');

set local role ranza_worker;
select is(
  notifications.redact_expired_credentials(),
  3,
  'NT-DEF-08: three finished credential messages older than the link''s life are blanked');
reset role;

select is(
  (select body_text || '|' || coalesce(body_html, 'null') || '|' || (body_redacted_at is not null)::text
     from notifications.messages where id = '6df00000-0000-4000-8000-000000000001'),
  '[redacted]|null|true',
  'NT-DEF-08: the link is gone from both bodies and the row says when it went');
select is(
  (select recipient || '|' || status from notifications.messages where id = '6df00000-0000-4000-8000-000000000001'),
  'inv1@example.test|sent',
  'NT-DEF-08: and the message, its recipient and its outcome stay as evidence');
select is(
  (select body_text from notifications.messages where id = '6df00000-0000-4000-8000-000000000002'),
  'open https://x.test/accept?token=fresh',
  'NT-DEF-08: a link that is still alive is not touched');
select is(
  (select body_text from notifications.messages where id = '6df00000-0000-4000-8000-000000000003'),
  'Your booking MN-1',
  'NT-DEF-08: a message that never carried a credential is not touched, however old');
select is(
  (select status || '|' || body_text from notifications.messages where id = '6df00000-0000-4000-8000-000000000004'),
  'dead_letter|[redacted]',
  'NT-DEF-08: a reset that never left is given up on before its link is blanked, so the dispatcher can never send the word redacted');
select is(
  (select count(*)::int from notifications.messages
    where body_text = '[redacted]' and status in ('queued', 'failed', 'sending')),
  0,
  'NT-DEF-08: no message waiting to be sent has had its body blanked');

set local role ranza_worker;
select is(
  notifications.redact_expired_credentials(),
  0,
  'NT-DEF-08: a second sweep finds nothing left to do');
reset role;

select ok(
  has_function_privilege('ranza_worker', 'notifications.redact_expired_credentials()', 'execute')
  and not has_function_privilege('ranza_app', 'notifications.redact_expired_credentials()', 'execute')
  and not has_function_privilege('ranza_auth', 'notifications.redact_expired_credentials()', 'execute')
  and not has_function_privilege('public', 'notifications.redact_expired_credentials()', 'execute'),
  'NT-DEF-08: only the worker sweeps');

select throws_ok(
  $$delete from notifications.messages where id = '6df00000-0000-4000-8000-000000000001'$$,
  '42501', NULL,
  'NT-DEF-08: redaction blanks a body and removes nothing: a message is still never deleted');

select finish();
rollback;
