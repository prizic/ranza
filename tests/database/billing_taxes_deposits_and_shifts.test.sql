-- Billing completeness: taxes, discounts, refunds, split Folios, receipts,
-- security deposits, cashier shifts and the ledger that follows them
-- (TX-*, ADR 0072).
--
-- Every assertion was checked by breaking what it asserts; the red results are
-- recorded in docs/evidence/billing-taxes/sabotage.md.
--
-- Dates are the Property's own today, never a fixed day.
begin;
select plan(144);

insert into public.users (id, email) values
  ('d8000001-0000-4000-8000-000000000001', 'tx-manager@example.test'),
  ('d8000001-0000-4000-8000-000000000002', 'tx-desk@example.test'),
  ('d8000001-0000-4000-8000-000000000003', 'tx-poster@example.test'),
  ('d8000001-0000-4000-8000-000000000004', 'tx-other-manager@example.test'),
  ('d8000001-0000-4000-8000-000000000005', 'tx-desk-two@example.test');

insert into public.organizations (id, name, status) values
  ('d8a00000-0000-4000-8000-000000000001', 'Tax Organization', 'active'),
  ('d8a00000-0000-4000-8000-000000000002', 'Other Tax Organization', 'active');

insert into public.properties (id, organization_id, name, currency) values
  ('d8c00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'Tax Property', 'TRY'),
  ('d8c00000-0000-4000-8000-000000000002', 'd8a00000-0000-4000-8000-000000000002', 'Other Tax Property', 'TRY');

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity) values
  ('d8d00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'TX-101', 'room', 2),
  ('d8d00000-0000-4000-8000-000000000002', 'd8c00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'TX-102', 'room', 2),
  ('d8d00000-0000-4000-8000-000000000003', 'd8c00000-0000-4000-8000-000000000002', 'd8a00000-0000-4000-8000-000000000002', 'TX-201', 'room', 2);

insert into public.subscriptions (organization_id, status) values
  ('d8a00000-0000-4000-8000-000000000001', 'active'),
  ('d8a00000-0000-4000-8000-000000000002', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('d8a00000-0000-4000-8000-000000000001', 'billing_folios'),
  ('d8a00000-0000-4000-8000-000000000002', 'billing_folios');
insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('d8c00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'finance', true),
  ('d8c00000-0000-4000-8000-000000000002', 'd8a00000-0000-4000-8000-000000000002', 'finance', true);

-- Written after the migration, so it holds only what it names: somebody who
-- posts charges and nothing else.
insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
  ('d8a00000-0000-4000-8000-000000000001', 'charge_poster',
   'd8a00000-0000-4000-8000-000000000001', 'Charge poster', array['finance.post_charge']);

insert into public.organization_memberships (organization_id, user_id, role, role_scope_id, access_scope) values
  ('d8a00000-0000-4000-8000-000000000001', 'd8000001-0000-4000-8000-000000000003', 'charge_poster',
   'd8a00000-0000-4000-8000-000000000001', 'organization_wide');
insert into public.organization_memberships (organization_id, user_id, role, access_scope) values
  ('d8a00000-0000-4000-8000-000000000001', 'd8000001-0000-4000-8000-000000000001', 'manager', 'organization_wide'),
  ('d8a00000-0000-4000-8000-000000000001', 'd8000001-0000-4000-8000-000000000002', 'front_desk', 'organization_wide'),
  ('d8a00000-0000-4000-8000-000000000001', 'd8000001-0000-4000-8000-000000000005', 'front_desk', 'organization_wide'),
  ('d8a00000-0000-4000-8000-000000000002', 'd8000001-0000-4000-8000-000000000004', 'manager', 'organization_wide');

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, user_id, stay_type, status, starts_on, ends_on)
select s.id, s.org, s.prop, s.unit, null, 'guest', 'in_house',
       app.property_today(s.prop), app.property_today(s.prop) + 3
  from (values
    ('d8f00000-0000-4000-8000-000000000001'::uuid, 'd8a00000-0000-4000-8000-000000000001'::uuid, 'd8c00000-0000-4000-8000-000000000001'::uuid, 'd8d00000-0000-4000-8000-000000000001'::uuid),
    ('d8f00000-0000-4000-8000-000000000002'::uuid, 'd8a00000-0000-4000-8000-000000000001'::uuid, 'd8c00000-0000-4000-8000-000000000001'::uuid, 'd8d00000-0000-4000-8000-000000000002'::uuid),
    ('d8f00000-0000-4000-8000-000000000003'::uuid, 'd8a00000-0000-4000-8000-000000000002'::uuid, 'd8c00000-0000-4000-8000-000000000002'::uuid, 'd8d00000-0000-4000-8000-000000000003'::uuid)
  ) as s (id, org, prop, unit);

insert into public.folios (id, organization_id, property_id, stay_id, currency) values
  ('d8e00000-0000-4000-8000-000000000001', 'd8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'd8f00000-0000-4000-8000-000000000001', 'TRY'),
  ('d8e00000-0000-4000-8000-000000000002', 'd8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'd8f00000-0000-4000-8000-000000000002', 'TRY'),
  ('d8e00000-0000-4000-8000-000000000003', 'd8a00000-0000-4000-8000-000000000002', 'd8c00000-0000-4000-8000-000000000002', 'd8f00000-0000-4000-8000-000000000003', 'TRY');

-- ---------------------------------------------------------------------------
-- 1. The tax arithmetic is integer half-up, in one place
-- ---------------------------------------------------------------------------

select results_eq(
  $$select net_minor, tax_minor from app.tax_split(5, 1000, false)$$,
  $$values (5::bigint, 1::bigint)$$,
  'TX-S1-01: exclusive 10% of 0.05 is 0.005, which rounds half up to one minor unit');

select results_eq(
  $$select net_minor, tax_minor from app.tax_split(105, 1000, true)$$,
  $$values (95::bigint, 10::bigint)$$,
  'TX-S1-02: inclusive: 1.05 at 10% holds 0.10 of tax, and net plus tax is exactly the amount');

select results_eq(
  $$select net_minor, tax_minor from app.tax_split(10000, 0, false)$$,
  $$values (10000::bigint, 0::bigint)$$,
  'TX-S1-03: a zero rate charges no tax');

select results_eq(
  $$select net_minor, tax_minor from app.tax_split(100, 200, false)$$,
  $$values (100::bigint, 2::bigint)$$,
  'TX-S1-04: 2% of 1.00 is 0.02 exactly');

select throws_ok(
  $$select * from app.tax_split(0, 1000, false)$$, '23514', NULL,
  'TX-S1-05: a taxable amount is positive');
select throws_ok(
  $$select * from app.tax_split(100, 10001, false)$$, '23514', NULL,
  'TX-S1-06: a rate above 100% is refused');

select is(
  (select bool_and((t.net_minor + t.tax_minor) = g.amount)
     from generate_series(1, 5000) as g (amount)
    cross join lateral app.tax_split(g.amount, 1800, true) as t),
  true,
  'TX-S1-07: for every inclusive amount to 50.00 at 18%, net plus tax is exactly the amount');

-- ---------------------------------------------------------------------------
-- 2. Tax rules and the charge catalogue are configuration
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');

select lives_ok(
  $$insert into public.property_tax_rules
      (organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'KDV_10', 'KDV 10%', 'vat', 1000, false, 'all'),
           ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'KDV_10_INC', 'KDV 10% included', 'vat', 1000, true, 'all'),
           ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'ROOM_ONLY', 'Accommodation tax', 'accommodation_tax', 200, false, 'room')$$,
  'TX-S2-01: a Manager (configuration.manage) writes tax rules');

select throws_ok(
  $$insert into public.property_tax_rules
      (organization_id, property_id, code, name, tax_type, rate_bps)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'TOO_MUCH', 'Over a hundred percent', 'vat', 10001)$$,
  '23514', NULL,
  'TX-S2-02: a rate above 10000 basis points cannot be stored');

select throws_ok(
  $$insert into public.property_tax_rules
      (organization_id, property_id, code, name, tax_type, rate_bps)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'KDV_10', 'Duplicate code', 'vat', 1000)$$,
  '23505', NULL,
  'TX-S2-03: a code is unique per Property');

select lives_ok(
  $$insert into public.property_charge_items
      (organization_id, property_id, code, name, category, default_amount_minor, currency, tax_rule_id)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'MINIBAR_WATER', 'Water', 'minibar', 5000, 'USD',
            (select id from public.property_tax_rules where code = 'KDV_10'))$$,
  'TX-S2-04: a Manager adds a catalogue item');

select is(
  (select currency::text from public.property_charge_items where code = 'MINIBAR_WATER'),
  'TRY',
  'TX-S2-05: whatever currency the caller names, an item is priced in the Property''s own');

select throws_ok(
  $$insert into public.property_charge_items
      (organization_id, property_id, code, name, category, default_amount_minor, currency)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'FREE', 'Free thing', 'other', 0, 'TRY')$$,
  '23514', NULL,
  'TX-S2-06: a catalogue price is positive');

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select throws_ok(
  $$insert into public.property_tax_rules
      (organization_id, property_id, code, name, tax_type, rate_bps)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'DESK_RULE', 'Desk rule', 'vat', 500)$$,
  '42501', NULL,
  'TX-S2-07: the front desk does not hold configuration.manage, so cannot write a rule');

select is(
  (select count(*)::int from public.property_tax_rules),
  3,
  'TX-S2-08: but reads the Property''s rules');

select app.set_request_context('d8000001-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.property_tax_rules) + (select count(*)::int from public.property_charge_items),
  0,
  'TX-S2-09: another Organization''s Manager reads none of them');

-- ---------------------------------------------------------------------------
-- 3. A taxed charge is a charge and its tax, or neither
-- ---------------------------------------------------------------------------

select app.set_request_context('d8000001-0000-4000-8000-000000000003');

select lives_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Laundry', 10000,
      (select id from public.property_tax_rules where code = 'KDV_10'), null, 'tx-key-laundry-1')$$,
  'TX-S3-01: a role holding only finance.post_charge posts a charge with an exclusive tax rule');

select results_eq(
  $$select line_type, amount_minor from public.folio_lines
     where folio_id = 'd8e00000-0000-4000-8000-000000000001' order by line_type$$,
  $$values ('charge'::text, 10000::bigint), ('tax'::text, 1000::bigint)$$,
  'TX-S3-02: the net charge and its tax line, exclusive, are 100.00 and 10.00');

select is(
  (select tax.parent_line_id = charge.id
     from public.folio_lines as tax, public.folio_lines as charge
    where tax.line_type = 'tax' and charge.line_type = 'charge'
      and tax.folio_id = 'd8e00000-0000-4000-8000-000000000001' and charge.folio_id = tax.folio_id),
  true,
  'TX-S3-03: the tax line points at the charge it taxes');

select is(
  (select sum(amount_minor)::bigint from public.folio_lines where folio_id = 'd8e00000-0000-4000-8000-000000000001'),
  11000::bigint,
  'TX-S3-04: the balance is still exactly the sum of the lines');

select lives_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Laundry', 10000,
      (select id from public.property_tax_rules where code = 'KDV_10'), null, 'tx-key-laundry-1')$$,
  'TX-S3-05: the same idempotency key again is not an error');

select is(
  (select count(*)::int from public.folio_lines where folio_id = 'd8e00000-0000-4000-8000-000000000001'),
  2,
  'TX-S3-06: and posts nothing more: still two lines');

select results_eq(
  $$select out_net_minor, out_tax_minor from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Dinner', 11000,
      (select id from public.property_tax_rules where code = 'KDV_10_INC'), null, null)$$,
  $$values (10000::bigint, 1000::bigint)$$,
  'TX-S3-07: an inclusive rule takes 110.00 as the gross: 100.00 charge and 10.00 tax');

select results_eq(
  $$select out_net_minor, out_tax_minor from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', null, null, null,
      (select id from public.property_charge_items where code = 'MINIBAR_WATER'), null)$$,
  $$values (5000::bigint, 500::bigint)$$,
  'TX-S3-08: a catalogue item posts at its default price with its default tax, and its name for a description');

select throws_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Bad rule', 1000,
      (select id from public.property_tax_rules where code = 'ROOM_ONLY'), null, null)$$,
  'RZT04', NULL,
  'TX-S3-09: a rule that applies to rooms cannot tax an incidental');

select throws_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Free', 0, null, null, null)$$,
  'RZT01', NULL,
  'TX-S3-10: a charge is positive');

select throws_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000003', 'Not mine', 1000, null, null, null)$$,
  '42501', NULL,
  'TX-S3-11: a Folio of another Organization cannot be charged');

-- A rule from another Property of the same Organization does not apply here.
select throws_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Wrong rule', 1000,
      '00000000-0000-4000-8000-0000000000aa', null, null)$$,
  'RZT04', NULL,
  'TX-S3-12: a tax rule that does not exist at this Property is refused');

-- Direct inserts of the new types are not a Staff Member's to make.
select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor,
       parent_line_id, tax_rule_id)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'tax', 'Forged tax', 1,
            (select id from public.folio_lines where description = 'Laundry'),
            (select id from public.property_tax_rules where code = 'KDV_10'))$$,
  '42501', NULL,
  'TX-S3-13: a tax line cannot be inserted directly, even by one who may post charges');

select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, payment_method)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'refund', 'Forged refund', 500, 'cash')$$,
  '42501', NULL,
  'TX-S3-14: nor a refund');

select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'discount', 'Forged discount', -500)$$,
  '42501', NULL,
  'TX-S3-15: nor a discount');

select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, payment_method)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'payment', 'Pretend deposit', -500, 'deposit')$$,
  '42501', NULL,
  'TX-S3-16: nor a payment settled out of a deposit that does not exist');

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.post_taxed_charge(
      'd8e00000-0000-4000-8000-000000000001', 'Desk charge', 100, null, null, null)$$,
  '42501', NULL,
  'TX-S3-17: the front desk holds no finance.post_charge, so cannot post a taxed charge either');

-- ---------------------------------------------------------------------------
-- 4. A discount or a credit only reduces what is owed
-- ---------------------------------------------------------------------------

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.post_folio_adjustment('d8e00000-0000-4000-8000-000000000001', 'discount', 100, 'Desk goodwill', null, null)$$,
  '42501', NULL,
  'TX-S4-01: the front desk lacks finance.reverse_charge, so cannot take money off a bill');

select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$select app.post_folio_adjustment(
      'd8e00000-0000-4000-8000-000000000001', 'discount', 2000, 'Loyalty discount',
      (select id from public.folio_lines where description = 'Laundry'), 'tx-key-discount-1')$$,
  'TX-S4-02: a Manager discounts a charge');

select is(
  (select amount_minor from public.folio_lines where line_type = 'discount' and folio_id = 'd8e00000-0000-4000-8000-000000000001'),
  -2000::bigint,
  'TX-S4-03: a discount is stored negative');

select throws_ok(
  $$select app.post_folio_adjustment(
      'd8e00000-0000-4000-8000-000000000001', 'discount', 9000, 'Too much',
      (select id from public.folio_lines where description = 'Laundry'), null)$$,
  'RZT03', NULL,
  'TX-S4-04: discounts on one charge cannot together exceed it');

select throws_ok(
  $$select app.post_folio_adjustment('d8e00000-0000-4000-8000-000000000001', 'credit', 1000000, 'More than owed', null, null)$$,
  'RZT03', NULL,
  'TX-S4-05: a credit cannot exceed what the Folio owes');

select throws_ok(
  $$select app.post_folio_adjustment('d8e00000-0000-4000-8000-000000000001', 'credit', 100, 'ab', null, null)$$,
  'RZT01', NULL,
  'TX-S4-06: an adjustment needs a reason');

select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'reversal', 'Void the laundry', -10000,
            (select id from public.folio_lines where description = 'Laundry' and line_type = 'charge'))$$,
  'RZT07', NULL,
  'TX-S4-07: a charge cannot be reversed while its tax and discount still stand');

select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    select 'd8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
           'd8e00000-0000-4000-8000-000000000001', 'reversal', 'Undo ' || l.line_type, -l.amount_minor, l.id
      from public.folio_lines as l
     where l.folio_id = 'd8e00000-0000-4000-8000-000000000001'
       and l.parent_line_id = (select id from public.folio_lines where description = 'Laundry' and line_type = 'charge')$$,
  'TX-S4-08: the tax and the discount are reversed first');

select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'reversal', 'Void the laundry', -10000,
            (select id from public.folio_lines where description = 'Laundry' and line_type = 'charge'))$$,
  'TX-S4-09: and then the charge itself');

-- ---------------------------------------------------------------------------
-- 5. A refund is bounded by what was paid and by the credit held
-- ---------------------------------------------------------------------------

reset role;
-- Folio 2: a 40.00 charge, paid in cash, then the charge reversed: 40.00 held.
set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000002', 'charge', 'Extra bed', 4000)$$,
  'TX-S5-00: fixture, a charge');
select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, payment_method)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000002', 'payment', 'Cash for the bed', -4000, 'cash')$$,
  'TX-S5-00b: fixture, paid in cash');

select throws_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 1000, 'cash', 'Guest asks for money back', null)$$,
  'RZT03', NULL,
  'TX-S5-01: while the Folio is exactly settled there is no credit to return: a refund cannot leave the Guest owing');

select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000002', 'reversal', 'Bed not provided', -4000,
            (select id from public.folio_lines where description = 'Extra bed'))$$,
  'TX-S5-02: the charge is reversed, leaving 40.00 of credit');

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 1000, 'cash', 'Desk refund', null)$$,
  '42501', NULL,
  'TX-S5-03: the front desk lacks finance.reverse_payment, so cannot hand money back');

select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 4001, 'cash', 'One more than was paid', null)$$,
  'RZT03', NULL,
  'TX-S5-04: a refund cannot exceed what was paid');

select lives_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 4000, 'cash', 'Bed not provided, money returned', 'tx-key-refund-1')$$,
  'TX-S5-05: the whole payment is refunded');

select is(
  (select sum(amount_minor)::bigint from public.folio_lines where folio_id = 'd8e00000-0000-4000-8000-000000000002'),
  0::bigint,
  'TX-S5-06: a refund moves the balance toward zero and stops there');

select throws_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 1, 'cash', 'And one more', null)$$,
  'RZT03', NULL,
  'TX-S5-07: a payment already refunded cannot be refunded again');

select lives_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 4000, 'cash', 'Bed not provided, money returned', 'tx-key-refund-1')$$,
  'TX-S5-08: a retried refund with the same key is not an error');

select is(
  (select count(*)::int from public.folio_lines where folio_id = 'd8e00000-0000-4000-8000-000000000002' and line_type = 'refund'),
  1,
  'TX-S5-09: and is still one refund');

select throws_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000003', 100, 'cash', 'Not our Folio', null)$$,
  '42501', NULL,
  'TX-S5-10: a Folio of another Organization cannot be refunded');

-- The two refund caps agree for every line an application path can post, since
-- credit comes only from payments there. They diverge for a credit the migration
-- role writes straight in (a data fix): the Folio then holds credit nobody paid.
reset role;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000002', 'credit', 'Data fix, credit nobody paid', -2000)$$,
  'TX-S5-11: fixture, 20.00 of credit that was never paid, written by the migration role');
set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.refund_payment('d8e00000-0000-4000-8000-000000000002', 1000, 'cash', 'Not paid, so not refundable', null)$$,
  'RZT03', 'a refund cannot exceed what was paid and not yet refunded',
  'TX-S5-12: credit held does not make an unpaid amount refundable: the paid cap binds, not the credit cap');

-- Put the Folio back where the sections below expect it: nothing owed.
reset role;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000002', 'charge', 'Data fix, the credit taken back', 2000)$$,
  'TX-S5-13: fixture, the data fix is undone by an equal charge');
set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- 6. Split Folios: the second never takes the first one's place
-- ---------------------------------------------------------------------------

select app.set_request_context('d8000001-0000-4000-8000-000000000003');
select throws_ok(
  $$select app.open_split_folio('d8f00000-0000-4000-8000-000000000001', 'Company', 'ACME', null)$$,
  '42501', NULL,
  'TX-S6-01: finance.manage_folio is needed to split a Folio: a poster cannot');

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select lives_ok(
  $$select app.open_split_folio('d8f00000-0000-4000-8000-000000000001', 'Company Billing', 'ACME Ltd', 'TR1234567890')$$,
  'TX-S6-02: the front desk opens a company-billing Folio on an in-house Stay');

select throws_ok(
  $$select app.open_split_folio('d8f00000-0000-4000-8000-000000000001', 'company billing', 'ACME Ltd', null)$$,
  '23505', NULL,
  'TX-S6-03: a label is unique per Stay, whatever its case');

select throws_ok(
  $$select app.open_split_folio('d8f00000-0000-4000-8000-000000000001', 'No party', '', null)$$,
  'RZT01', NULL,
  'TX-S6-04: a secondary Folio says who it bills');

select throws_ok(
  $$select app.open_split_folio('d8f00000-0000-4000-8000-000000000003', 'Company', 'ACME', null)$$,
  '42501', NULL,
  'TX-S6-05: another Organization''s Stay cannot be split');

select is(
  (select count(*)::int from public.folios where stay_id = 'd8f00000-0000-4000-8000-000000000001'),
  2,
  'TX-S6-06: the Stay now has two Folios');

select is(
  (select count(*)::int from public.folios where stay_id = 'd8f00000-0000-4000-8000-000000000001' and is_primary),
  1,
  'TX-S6-07: exactly one of them primary');

reset role;
select throws_ok(
  $$insert into public.folios (organization_id, property_id, stay_id, currency)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8f00000-0000-4000-8000-000000000001', 'TRY')$$,
  '23505', NULL,
  'TX-S6-08: a second primary Folio on a Stay is refused, even to the migration role');

select throws_ok(
  $$update public.folios set is_primary = true where billing_party_name = 'ACME Ltd'$$,
  '23505', NULL,
  'TX-S6-09: and a secondary Folio cannot be promoted over the primary one');

-- Every lookup of "the Stay's Folio" that predates split Folios names the primary.
select is(
  (select count(*)::int
     from app.room_nights_due('d8c00000-0000-4000-8000-000000000001',
                              app.property_today('d8c00000-0000-4000-8000-000000000001'),
                              app.property_today('d8c00000-0000-4000-8000-000000000001') + 2,
                              'd8f00000-0000-4000-8000-000000000001')
    group by business_date order by 1 desc limit 1),
  1,
  'TX-S6-10: a Stay with two Folios still has one row per night in room_nights_due');

select ok(
  (select bool_and(pg_get_functiondef(p.oid) ~ 'is_primary')
     from pg_proc as p
    where p.oid in ('app.room_nights_due(uuid,date,date,uuid)'::regprocedure,
                    'app.instalments_ready(uuid)'::regprocedure,
                    'app.payment_plan_standing(uuid,uuid)'::regprocedure,
                    'app.resident_folio_balances()'::regprocedure,
                    'app.reverse_check_out(uuid,text)'::regprocedure,
                    'app.webhook_event_source(uuid,text,jsonb)'::regprocedure)),
  'TX-S6-11: every function that resolved a Stay''s Folio by stay_id now asks for the primary one');

-- A transfer: a charge with its tax, from the primary to the company Folio.
set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$select * from app.post_taxed_charge('d8e00000-0000-4000-8000-000000000001', 'Conference room', 20000,
      (select id from public.property_tax_rules where code = 'KDV_10'), null, null)$$,
  'TX-S6-12: fixture, a 200.00 charge with 20.00 tax');

select lives_ok(
  $$select app.transfer_folio_charge(
      'd8e00000-0000-4000-8000-000000000001',
      (select id from public.folios where billing_party_name = 'ACME Ltd'),
      (select id from public.folio_lines where description = 'Conference room' and line_type = 'charge'),
      'Company pays for the conference room')$$,
  'TX-S6-13: the charge moves to the company Folio');

select is(
  (select coalesce(sum(amount_minor), 0)::bigint from public.folio_lines
    where folio_id = (select id from public.folios where billing_party_name = 'ACME Ltd')),
  22000::bigint,
  'TX-S6-14: the company Folio owes the charge and its tax, 220.00');

select is(
  (select coalesce(sum(amount_minor), 0)::bigint from public.folio_lines
    where folio_id = 'd8e00000-0000-4000-8000-000000000001'
      and (description like 'Conference room%' or description like 'KDV 10%% on Conference room%'
           or line_type = 'transfer_out')),
  0::bigint,
  'TX-S6-14b: and the primary Folio is relieved of exactly that');

select throws_ok(
  $$select app.transfer_folio_charge(
      'd8e00000-0000-4000-8000-000000000001',
      (select id from public.folios where billing_party_name = 'ACME Ltd'),
      (select id from public.folio_lines where description = 'Conference room' and line_type = 'charge'),
      'Again')$$,
  'RZT06', NULL,
  'TX-S6-15: a charge already moved cannot be moved twice');

select throws_ok(
  $$select app.transfer_folio_charge(
      'd8e00000-0000-4000-8000-000000000001', 'd8e00000-0000-4000-8000-000000000002',
      (select id from public.folio_lines where description = 'Laundry' and line_type = 'charge'),
      'Wrong Stay')$$,
  'RZT05', NULL,
  'TX-S6-16: a transfer stays within one Stay');

select throws_ok(
  $$select app.transfer_folio_charge(
      'd8e00000-0000-4000-8000-000000000001', 'd8e00000-0000-4000-8000-000000000001',
      (select id from public.folio_lines where description = 'Dinner' and line_type = 'charge'), 'Same Folio')$$,
  'RZT05', NULL,
  'TX-S6-17: a Folio cannot transfer to itself');

select is(
  (select count(*)::int from public.folio_lines where line_type in ('transfer_out', 'transfer_in')),
  2,
  'TX-S6-18: the refused transfers wrote nothing: still exactly one pair');

select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    select organization_id, property_id, folio_id, 'reversal', 'Sneak', -amount_minor, id
      from public.folio_lines where line_type = 'transfer_out'$$,
  '42501', NULL,
  'TX-S6-19: half a transfer cannot be reversed from a Staff Member''s own connection');

select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, reverses_line_id)
    select organization_id, property_id, folio_id, 'reversal', 'Void moved charge', -amount_minor, id
      from public.folio_lines where description = 'Conference room' and line_type = 'charge'$$,
  'RZT07', NULL,
  'TX-S6-20: a charge that has been moved cannot be reversed where it was');

select lives_ok(
  $$select app.reverse_folio_transfer(
      (select transfer_pair_id from public.folio_lines where line_type = 'transfer_out'),
      'Moved by mistake')$$,
  'TX-S6-21: the transfer is reversed as a pair');

select is(
  (select coalesce(sum(amount_minor), 0)::bigint from public.folio_lines
    where folio_id = (select id from public.folios where billing_party_name = 'ACME Ltd')),
  0::bigint,
  'TX-S6-22: and the company Folio owes nothing again');

select throws_ok(
  $$select app.reverse_folio_transfer(
      (select transfer_pair_id from public.folio_lines where line_type = 'transfer_out'), 'Twice')$$,
  'RZT06', NULL,
  'TX-S6-23: a transfer is reversed once');

-- ---------------------------------------------------------------------------
-- 7. Receipts are numbered without gaps and a retry is not a new number
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select * from app.issue_folio_receipt('d8e00000-0000-4000-8000-000000000003')$$,
  '42501', NULL,
  'TX-S7-01: another Organization''s Folio cannot be receipted');

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select is(
  (select out_receipt_number from app.issue_folio_receipt('d8e00000-0000-4000-8000-000000000001')),
  'R-' || extract(year from app.property_today('d8c00000-0000-4000-8000-000000000001'))::int || '-000001',
  'TX-S7-02: the first receipt of the year is 000001');

select is(
  (select out_receipt_number from app.issue_folio_receipt('d8e00000-0000-4000-8000-000000000001')),
  'R-' || extract(year from app.property_today('d8c00000-0000-4000-8000-000000000001'))::int || '-000001',
  'TX-S7-03: asked again with nothing new posted, it is the same receipt');

select is(
  (select out_receipt_number from app.issue_folio_receipt('d8e00000-0000-4000-8000-000000000002')),
  'R-' || extract(year from app.property_today('d8c00000-0000-4000-8000-000000000001'))::int || '-000002',
  'TX-S7-04: another Folio at the Property takes the next number, with no gap');

reset role;
select throws_ok(
  $$update public.folio_receipts set receipt_number = 'R-0000-000000'$$,
  '42501', NULL,
  'TX-S7-05: an issued receipt is never rewritten, even by the migration role');

-- ---------------------------------------------------------------------------
-- 8. A security deposit cannot be overdrawn, and its history is never edited
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select lives_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'captured', 50000, 'cash', 'Damage deposit', 'tx-dep-1-capture')$$,
  'TX-S8-01: the front desk (finance.post_payment) takes a 500.00 deposit in cash');

select throws_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'deducted', 1000, null, null, null)$$,
  'RZT01', NULL,
  'TX-S8-02: keeping part of a deposit needs a reason');

select lives_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'deducted', 10000, null, 'Broken lamp', null)$$,
  'TX-S8-03: the desk (finance.manage_folio) deducts 100.00 for damage');

select throws_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'refunded', 50000, 'cash', 'Move-out', null)$$,
  '42501', NULL,
  'TX-S8-04: handing a deposit back needs finance.reverse_payment, which the desk lacks');

select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select throws_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'refunded', 50000, 'cash', 'Move-out', null)$$,
  'RZT03', NULL,
  'TX-S8-05: nor can more be refunded than is held: 400.00 is');

select lives_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'refunded', 25000, 'cash', 'Move-out part one', null)$$,
  'TX-S8-06: part is refunded');

select is(
  (select sum(case when event_type = 'captured' then amount_minor else -amount_minor end)::bigint
     from public.security_deposit_events where stay_id = 'd8f00000-0000-4000-8000-000000000002'),
  15000::bigint,
  'TX-S8-07: the held amount is captured minus the rest: 150.00');

select lives_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'captured', 50000, 'cash', 'Damage deposit', 'tx-dep-1-capture')$$,
  'TX-S8-08: a retried capture with the same key is not an error');

select is(
  (select count(*)::int from public.security_deposit_events
    where stay_id = 'd8f00000-0000-4000-8000-000000000002' and event_type = 'captured'),
  1,
  'TX-S8-09: and is still one capture');

-- Apply what is left to the Folio: first give the Folio something owed.
select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000002', 'charge', 'Cleaning fee', 8000)$$,
  'TX-S8-10: fixture, 80.00 owed on the Folio');

select throws_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'applied_to_folio', 9000, null, 'Set against the bill', null)$$,
  'RZT03', NULL,
  'TX-S8-11: a deposit cannot be applied beyond what the Folio owes');

select lives_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000002', 'applied_to_folio', 8000, null, 'Set against the bill', null)$$,
  'TX-S8-12: the deposit settles the 80.00');

select results_eq(
  $$select line_type, payment_method, amount_minor from public.folio_lines
     where description like 'Security deposit applied%'$$,
  $$values ('payment'::text, 'deposit'::text, -8000::bigint)$$,
  'TX-S8-13: as a payment line whose method is deposit');

select is(
  (select sum(amount_minor)::bigint from public.folio_lines where folio_id = 'd8e00000-0000-4000-8000-000000000002'),
  0::bigint,
  'TX-S8-14: the Folio balance is zero again');

select throws_ok(
  $$insert into public.security_deposit_events
      (organization_id, property_id, stay_id, folio_id, event_type, amount_minor, currency, payment_method)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8f00000-0000-4000-8000-000000000002', 'd8e00000-0000-4000-8000-000000000002',
            'captured', 1, 'TRY', 'cash')$$,
  '42501', NULL,
  'TX-S8-15: a deposit event cannot be inserted directly');

select throws_ok(
  $$select * from app.record_deposit_event('d8f00000-0000-4000-8000-000000000003', 'captured', 1000, 'cash', null, null)$$,
  '42501', NULL,
  'TX-S8-16: another Organization''s Stay holds no deposit of ours');

reset role;
select throws_ok(
  $$update public.security_deposit_events set amount_minor = 1$$,
  '42501', NULL,
  'TX-S8-17: a deposit event is never updated, even by the migration role');
select throws_ok(
  $$delete from public.security_deposit_events$$,
  '42501', NULL,
  'TX-S8-18: nor deleted');

select throws_ok(
  $$insert into public.security_deposit_events
      (organization_id, property_id, stay_id, folio_id, event_type, amount_minor, currency)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8f00000-0000-4000-8000-000000000002', 'd8e00000-0000-4000-8000-000000000002',
            'deducted', 7000, 'TRY')$$,
  '23514', NULL,
  'TX-S8-19: (control) the table''s own constraint wants a reason on a deduction');

select throws_ok(
  $$insert into public.security_deposit_events
      (organization_id, property_id, stay_id, folio_id, event_type, amount_minor, currency, reason)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8f00000-0000-4000-8000-000000000002', 'd8e00000-0000-4000-8000-000000000002',
            'deducted', 7001, 'TRY', 'Written straight in')$$,
  'RZT03', NULL,
  'TX-S8-20: and the trigger refuses an overdraw for any writer: 70.00 is held, 70.01 is not');

-- ---------------------------------------------------------------------------
-- 9. A cashier shift counts exactly what its cashier handled
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000005');

select throws_ok(
  $$select app.open_cashier_shift('d8c00000-0000-4000-8000-000000000001', -1)$$,
  'RZT01', NULL,
  'TX-S9-01: a float is zero or more');

select lives_ok(
  $$select app.open_cashier_shift('d8c00000-0000-4000-8000-000000000001', 10000)$$,
  'TX-S9-02: a cashier opens a shift with a 100.00 float');

select throws_ok(
  $$select app.open_cashier_shift('d8c00000-0000-4000-8000-000000000001', 0)$$,
  'RZT08', NULL,
  'TX-S9-03: and cannot open a second at the same Property');

select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'charge', 'Shift fixture charge', 30000)$$,
  'TX-S9-04: fixture, a charge posted by the Manager, not the cashier');
select app.set_request_context('d8000001-0000-4000-8000-000000000005');

select lives_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor, payment_method)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'payment', 'Cash 1', -12000, 'cash'),
           ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8e00000-0000-4000-8000-000000000001', 'payment', 'Card 1', -9000, 'card')$$,
  'TX-S9-05: the cashier takes 120.00 in cash and 90.00 by card');

select lives_ok(
  $$select app.record_deposit_event('d8f00000-0000-4000-8000-000000000001', 'captured', 20000, 'cash', null, null)$$,
  'TX-S9-06: and a 200.00 cash deposit');

select is(
  (select app.cashier_expected_cash((select id from public.cashier_shifts where status = 'open'))),
  10000 + 12000 + 20000::bigint,
  'TX-S9-07: the drawer should hold float + cash payments + cash deposits; the card payment is not cash');

select is(
  (select posted_by::text from public.folio_lines where description = 'Cash 1'),
  'd8000001-0000-4000-8000-000000000005',
  'TX-S9-08: the line records who posted it, stamped from the request and not from the caller');

select throws_ok(
  $$select * from app.close_cashier_shift((select id from public.cashier_shifts where status = 'open'), 41500, null)$$,
  'RZT01', NULL,
  'TX-S9-09: a drawer that is out needs a note saying why');

select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select throws_ok(
  $$select * from app.close_cashier_shift((select id from public.cashier_shifts), 42000, 'Not my drawer')$$,
  '42501', NULL,
  'TX-S9-10: another cashier cannot close somebody else''s shift (and cannot even see it)');

select app.set_request_context('d8000001-0000-4000-8000-000000000005');
select results_eq(
  $$select out_expected_cash_minor, out_counted_cash_minor, out_variance_minor
      from app.close_cashier_shift((select id from public.cashier_shifts where status = 'open'), 41500, 'Short 5.00, tip jar')$$,
  $$values (42000::bigint, 41500::bigint, -500::bigint)$$,
  'TX-S9-11: closing records expected, counted and the variance of minus 5.00');

select throws_ok(
  $$select * from app.close_cashier_shift((select id from public.cashier_shifts), 0, 'again')$$,
  'RZT08', NULL,
  'TX-S9-12: a shift closes once');

select lives_ok(
  $$select app.open_cashier_shift('d8c00000-0000-4000-8000-000000000001', 0)$$,
  'TX-S9-13: once closed, a new shift can open');

reset role;
select throws_ok(
  $$update public.cashier_shifts set variance_minor = 0 where status = 'closed'$$,
  '42501', NULL,
  'TX-S9-14: a closed shift is never rewritten, even by the migration role');

select throws_ok(
  $$insert into public.cashier_shifts
      (organization_id, property_id, cashier_user_id, currency, opening_float_minor)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001',
            'd8000001-0000-4000-8000-000000000005', 'TRY', 0)$$,
  '23505', NULL,
  'TX-S9-15: the unique index, not the function, is what keeps one drawer open per cashier');

set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.cashier_shifts), 2,
  'TX-S9-16: a Manager (finance.close_folio) reads every shift at the Property');
select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select is(
  (select count(*)::int from public.cashier_shifts), 0,
  'TX-S9-17: a different cashier reads none of them');
select app.set_request_context('d8000001-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.cashier_shifts), 0,
  'TX-S9-18: and another Organization''s Manager none');

-- ---------------------------------------------------------------------------
-- 10. The ledger knows every line type, and a reversal is the swap
-- ---------------------------------------------------------------------------

reset role;
select results_eq(
  $$select line_type, debit_code, credit_code from (values
      ('charge'), ('tax'), ('discount'), ('credit'), ('payment'), ('refund'),
      ('transfer_in'), ('transfer_out')) as t (line_type)
    cross join lateral app.ledger_codes_for_line(t.line_type, 'cash', null) as c
    order by line_type$$,
  $$values ('charge'::text, '1200'::text, '4100'::text),
           ('credit', '4900', '1200'),
           ('discount', '4900', '1200'),
           ('payment', '1000', '1200'),
           ('refund', '1200', '1000'),
           ('tax', '1200', '2200'),
           ('transfer_in', '1200', '1250'),
           ('transfer_out', '1250', '1200')$$,
  'TX-S10-01: each line type posts to its own accounts');

select results_eq(
  $$select debit_code, credit_code from app.ledger_codes_for_line('payment', 'deposit', null)$$,
  $$values ('2300'::text, '1200'::text)$$,
  'TX-S10-02: a payment settled from a deposit draws down the deposit liability');

select throws_ok(
  $$select * from app.ledger_codes_for_line('reversal', null, null)$$,
  '22023', NULL,
  'TX-S10-03: a reversal has no codes of its own: it swaps those of the line it cancels');

create temp table tx_events as
  select e.id as event_id, e.organization_id, e.payload ->> 'lineId' as line_id
    from outbox.events as e
   where e.event_type = 'folio.line_posted'
     and e.organization_id = 'd8a00000-0000-4000-8000-000000000001';
create temp table tx_deposit_events as
  select e.id as event_id, e.organization_id
    from outbox.events as e
   where e.event_type = 'deposit.event_recorded'
     and e.organization_id = 'd8a00000-0000-4000-8000-000000000001';
grant select on tx_events, tx_deposit_events to ranza_worker;

select ok((select count(*) from tx_events) >= 20,
  'TX-S10-04: every line, of every type, announced itself to the outbox');
select is(
  (select count(*)::int from tx_deposit_events), 4,
  'TX-S10-05: and so did each deposit event but the one applied to the Folio, which is a payment line');

set local role ranza_worker;
select app.set_worker_context('d8a00000-0000-4000-8000-000000000001', 'tx-ledger-test');

select lives_ok(
  $$select app.post_folio_line_to_ledger(event_id) from tx_events$$,
  'TX-S10-06: the worker posts all of them: charge, tax, discount, payment, refund, transfer and reversal');

select lives_ok(
  $$select app.post_deposit_event_to_ledger(event_id) from tx_deposit_events$$,
  'TX-S10-07: and the deposit events');

select lives_ok($$set constraints all immediate$$,
  'TX-S10-08: every entry balances');
set constraints all deferred;
reset role;

select is(
  (select count(*)::int from finance.journal_entries
    where organization_id = 'd8a00000-0000-4000-8000-000000000001'),
  (select count(*)::int from tx_events) + (select count(*)::int from tx_deposit_events),
  'TX-S10-09: one journal entry per line and per deposit event');

select is(
  (select coalesce(sum(case when direction = 'debit' then amount_minor else -amount_minor end), 0)::bigint
     from finance.journal_lines where organization_id = 'd8a00000-0000-4000-8000-000000000001'),
  0::bigint,
  'TX-S10-10: debits equal credits across the whole ledger');

select is(
  (select coalesce(sum(case when a.normal_balance = 'credit' then 1 else -1 end *
                       case when jl.direction = 'credit' then jl.amount_minor else -jl.amount_minor end), 0)::bigint
     from finance.journal_lines as jl join finance.accounts as a on a.id = jl.account_id
    where a.organization_id = 'd8a00000-0000-4000-8000-000000000001' and a.code = '2200'),
  (select coalesce(sum(amount_minor), 0)::bigint from public.folio_lines
    where organization_id = 'd8a00000-0000-4000-8000-000000000001' and line_type = 'tax')
  + (select coalesce(sum(l.amount_minor), 0)::bigint from public.folio_lines as l
       join public.folio_lines as o on o.id = l.reverses_line_id
      where l.line_type = 'reversal' and o.line_type = 'tax'
        and l.organization_id = 'd8a00000-0000-4000-8000-000000000001'),
  'TX-S10-11: Tax Payable holds exactly the tax posted, net of tax reversed');

select is(
  (select coalesce(sum(case when jl.direction = 'credit' then jl.amount_minor else -jl.amount_minor end), 0)::bigint
     from finance.journal_lines as jl join finance.accounts as a on a.id = jl.account_id
    where a.organization_id = 'd8a00000-0000-4000-8000-000000000001' and a.code = '2300'),
  (select coalesce(sum(case when event_type = 'captured' then amount_minor else -amount_minor end), 0)::bigint
     from public.security_deposit_events where organization_id = 'd8a00000-0000-4000-8000-000000000001'),
  'TX-S10-12: Guest Deposits Held holds exactly what the deposit events say is held');

select is(
  (select coalesce(sum(case when jl.direction = 'debit' then jl.amount_minor else -jl.amount_minor end), 0)::bigint
     from finance.journal_lines as jl join finance.accounts as a on a.id = jl.account_id
    where a.organization_id = 'd8a00000-0000-4000-8000-000000000001' and a.code = '1250'),
  0::bigint,
  'TX-S10-13: the transfer clearing account nets to zero: a transfer moves nothing out of the house');

select is(
  (select coalesce(sum(case when jl.direction = 'debit' then jl.amount_minor else -jl.amount_minor end), 0)::bigint
     from finance.journal_lines as jl join finance.accounts as a on a.id = jl.account_id
    where a.organization_id = 'd8a00000-0000-4000-8000-000000000001' and a.code = '1200'),
  (select coalesce(sum(amount_minor), 0)::bigint from public.folio_lines
    where organization_id = 'd8a00000-0000-4000-8000-000000000001'),
  'TX-S10-14: Accounts Receivable equals the sum of every Folio balance');

-- ---------------------------------------------------------------------------
-- 11. The onboarding checklist is signed off by its actor, and earned
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d8000001-0000-4000-8000-000000000002');
select throws_ok(
  $$insert into public.onboarding_checklist_items (organization_id, property_id, step_key)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'branding')$$,
  '42501', NULL,
  'TX-S11-01: the front desk (no configuration.manage) cannot write the checklist');

select app.set_request_context('d8000001-0000-4000-8000-000000000001');
select lives_ok(
  $$insert into public.onboarding_checklist_items (organization_id, property_id, step_key, status)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'branding', 'completed')$$,
  'TX-S11-02: a Manager signs a step off');

select is(
  (select completed_by::text from public.onboarding_checklist_items where step_key = 'branding'),
  'd8000001-0000-4000-8000-000000000001',
  'TX-S11-03: the sign-off names the actor from the request');

select throws_ok(
  $$insert into public.onboarding_checklist_items (organization_id, property_id, step_key, status)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'go_live_approved', 'completed')$$,
  'RZT09', NULL,
  'TX-S11-04: go-live cannot be approved while any other step is open');

select throws_ok(
  $$insert into public.onboarding_checklist_items (organization_id, property_id, step_key, status)
    values ('d8a00000-0000-4000-8000-000000000001', 'd8c00000-0000-4000-8000-000000000001', 'units_configured', 'blocked')$$,
  '23514', NULL,
  'TX-S11-05: a blocked step says what blocks it');

select app.set_request_context('d8000001-0000-4000-8000-000000000004');
select is(
  (select count(*)::int from public.onboarding_checklist_items), 0,
  'TX-S11-06: another Organization''s Manager reads none of it');

select * from finish();
rollback;
