-- HR and payroll, made production-complete (ADR 0079, HP-S1-*).
-- "An approved run is corrected by a record, and never changed."
--
-- Every assertion carries the test_name of the edge-case row it proves
-- (docs/features/hr-payroll-production/edge-cases.csv). Written after the
-- migrations 20260916021500 and 20260916021600, and then each boundary named
-- below was broken, in the same transaction, to see it go red. The point where
-- a break is applied is the line marked SABOTAGE-POINT: after the fixtures, and
-- before the first thing the application role does.
--
--   a  hr_deduction_rules_no_overlap dropped
--        HP-S1-07: a second active rule for one code, currency and day
--   b  the hr.manage_payroll clause removed from hr_deduction_rules_insert
--        HP-S1-06: hr.manage alone writes no rule
--   c  whole-Organization reach removed from hr_deduction_rules_read
--        HP-S1-04: reach to one Property reads no rule
--   d  hr.approve_payroll removed from app.reverse_payroll_run
--        HP-S1-12: hr.manage alone cannot reverse a run
--   e  hr_payroll_runs_reversed_once_idx dropped
--        HP-S1-14: a run is reversed once
--   f  hr_payroll_runs_lifecycle_trg dropped
--        HP-S1-18: an approved run still cannot be changed after its reversal
--   g  the run-kind case removed from hr_payroll_runs_insert (any kind allowed)
--        HP-S1-17: the application role writes no reversal run
--        HP-S1-19: hr.manage alone opens no adjustment
--   h  hr_payroll_runs_org_period_currency_key made currency-blind
--        HP-S1-20: a second regular run for the same period and currency
--   i  hr_payroll_payouts_paid_once_idx dropped
--        HP-S1-24: a payslip is paid once
--   j  hr_payroll_payouts_are_append_only_trg dropped
--        HP-S1-26: a payout record is never changed
--   k  the idempotency lookup removed from app.record_payslip_payout
--        HP-S1-23: the same key is the same payout
--   l  hr_time_entries_one_open_idx dropped
--        HP-S1-30: one entry open per employee
--   m  hr_time_entries_follow_their_rules_trg dropped
--        HP-S1-34: an approved entry never changes; nobody approves their own
--   n  hr_time_entries_read_own made to read every row
--        HP-S1-29: a person reads their own hours and nobody else's
begin;
select plan(103);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('a1111111-1111-4111-8111-111111111111', 'hp-owner@example.test'),
  ('a2222222-2222-4222-8222-222222222222', 'hp-manager@example.test'),
  ('a3333333-3333-4333-8333-333333333333', 'hp-payroll-clerk@example.test'),
  ('a4444444-4444-4444-8444-444444444444', 'hp-scoped@example.test'),
  ('a5555555-5555-4555-8555-555555555555', 'hp-nobody@example.test'),
  ('a6666666-6666-4666-8666-666666666666', 'hp-staff-one@example.test'),
  ('a7777777-7777-4777-8777-777777777777', 'hp-staff-two@example.test'),
  ('a8888888-8888-4888-8888-888888888888', 'hp-floater@example.test'),
  ('a9999999-9999-4999-8999-999999999999', 'hp-other-owner@example.test'),
  ('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'hp-property-manager@example.test'),
  ('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'hp-staff-four@example.test');

insert into public.organizations (id, name, status) values
  ('ab111111-1111-4111-8111-111111111111', 'Payroll Org', 'active'),
  ('ab222222-2222-4222-8222-222222222222', 'Other Payroll Org', 'active');

insert into public.subscriptions (organization_id, status) values
  ('ab111111-1111-4111-8111-111111111111', 'active'),
  ('ab222222-2222-4222-8222-222222222222', 'active');

insert into public.entitlements (organization_id, module_key, status) values
  ('ab111111-1111-4111-8111-111111111111', 'human_resources', 'active'),
  ('ab222222-2222-4222-8222-222222222222', 'human_resources', 'active');

insert into public.properties (id, organization_id, name) values
  ('ac111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'Galata Hotel'),
  ('ac222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111', 'Kadikoy Hotel'),
  ('ac333333-3333-4333-8333-333333333333', 'ab222222-2222-4222-8222-222222222222', 'Other Hotel'),
  ('ac444444-4444-4444-8444-444444444444', 'ab111111-1111-4111-8111-111111111111', 'Dormant Hotel');

-- The Dormant Hotel has no HR capability, which is what a lapsed gate looks like.
insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('ac111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'staff_administration', true),
  ('ac222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111', 'staff_administration', true),
  ('ac333333-3333-4333-8333-333333333333', 'ab222222-2222-4222-8222-222222222222', 'staff_administration', true);

insert into public.staff_roles (id, scope_id, organization_id, key, name, permissions) values
  ('ad111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'payroll_owner', 'Payroll owner',
   array['hr.view', 'hr.manage', 'hr.manage_payroll', 'hr.approve_payroll']),
  ('ad222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'hr_manager', 'HR manager',
   array['hr.view', 'hr.manage']),
  ('ad333333-3333-4333-8333-333333333333', 'ab111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'payroll_clerk', 'Payroll clerk',
   array['hr.view', 'hr.manage_payroll']),
  ('ad444444-4444-4444-8444-444444444444', 'ab111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'staff', 'Staff',
   array[]::text[]),
  ('ad555555-5555-4555-8555-555555555555', 'ab222222-2222-4222-8222-222222222222', 'ab222222-2222-4222-8222-222222222222', 'payroll_owner', 'Payroll owner',
   array['hr.view', 'hr.manage', 'hr.manage_payroll', 'hr.approve_payroll']);

insert into public.organization_memberships (organization_id, user_id, role, role_scope_id, access_scope, status) values
  ('ab111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111', 'payroll_owner', 'ab111111-1111-4111-8111-111111111111', 'organization_wide', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a2222222-2222-4222-8222-222222222222', 'hr_manager', 'ab111111-1111-4111-8111-111111111111', 'organization_wide', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a3333333-3333-4333-8333-333333333333', 'payroll_clerk', 'ab111111-1111-4111-8111-111111111111', 'organization_wide', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a4444444-4444-4444-8444-444444444444', 'payroll_owner', 'ab111111-1111-4111-8111-111111111111', 'assigned_properties', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a5555555-5555-4555-8555-555555555555', 'staff', 'ab111111-1111-4111-8111-111111111111', 'organization_wide', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a6666666-6666-4666-8666-666666666666', 'staff', 'ab111111-1111-4111-8111-111111111111', 'assigned_properties', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a7777777-7777-4777-8777-777777777777', 'staff', 'ab111111-1111-4111-8111-111111111111', 'assigned_properties', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'a8888888-8888-4888-8888-888888888888', 'staff', 'ab111111-1111-4111-8111-111111111111', 'organization_wide', 'active'),
  ('ab222222-2222-4222-8222-222222222222', 'a9999999-9999-4999-8999-999999999999', 'payroll_owner', 'ab222222-2222-4222-8222-222222222222', 'organization_wide', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'hr_manager', 'ab111111-1111-4111-8111-111111111111', 'assigned_properties', 'active'),
  ('ab111111-1111-4111-8111-111111111111', 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'staff', 'ab111111-1111-4111-8111-111111111111', 'assigned_properties', 'active');

insert into public.property_assignments (property_id, organization_id, user_id) values
  ('ac111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'a4444444-4444-4444-8444-444444444444'),
  ('ac111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'a6666666-6666-4666-8666-666666666666'),
  ('ac222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111', 'a7777777-7777-4777-8777-777777777777'),
  ('ac111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('ac444444-4444-4444-8444-444444444444', 'ab111111-1111-4111-8111-111111111111', 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2');

insert into public.hr_employees
  (id, organization_id, property_id, user_id, first_name, last_name, department, position, gross_pay_minor, currency)
values
  ('ae111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111', 'a6666666-6666-4666-8666-666666666666', 'Mert', 'Polat', 'Front desk', 'Agent', 3500000, 'TRY'),
  ('ae222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111', 'ac222222-2222-4222-8222-222222222222', 'a7777777-7777-4777-8777-777777777777', 'Selin', 'Kaya', 'Kitchen', 'Cook', 2800000, 'TRY'),
  ('ae333333-3333-4333-8333-333333333333', 'ab111111-1111-4111-8111-111111111111', null, 'a8888888-8888-4888-8888-888888888888', 'Deniz', 'Aksoy', 'Finance', 'Accountant', 4200000, 'TRY'),
  ('ae444444-4444-4444-8444-444444444444', 'ab111111-1111-4111-8111-111111111111', 'ac444444-4444-4444-8444-444444444444', 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Dora', 'Dormant', 'Housekeeping', 'Housekeeper', 2500000, 'TRY'),
  ('ae555555-5555-4555-8555-555555555555', 'ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111', null, 'Eva', 'Meyer', 'Sales', 'Rep', 300000, 'EUR'),
  ('ae666666-6666-4666-8666-666666666666', 'ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111', 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Pelin', 'Manager', 'Management', 'Duty manager', 5000000, 'TRY'),
  ('ae777777-7777-4777-8777-777777777777', 'ab222222-2222-4222-8222-222222222222', 'ac333333-3333-4333-8333-333333333333', null, 'Other', 'Person', 'Kitchen', 'Cook', 2000000, 'TRY');

-- Two approved runs for March: lira and euros. The first pays two people and
-- is the one that is paid, reversed and adjusted below; its payslip for Mert
-- carries the breakdown the rules produce for 3,500,000 (14% and 1% up to the
-- ceiling, 15% of what is left, 0.759% stamp, the employer's 20.75% and 2%).
insert into public.hr_payroll_runs (id, organization_id, period, currency, total_gross_minor, total_net_minor)
values
  ('b1111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111', '2026-03', 'TRY', 6300000, 4503933),
  ('b2222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111', '2026-03', 'EUR', 300000, 300000);

insert into public.hr_payslips
  (id, organization_id, payroll_run_id, employee_id, gross_pay_minor,
   social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor,
   net_pay_minor, employer_cost_minor, full_gross_minor, calendar_days,
   employed_days, unpaid_leave_days, deduction_breakdown)
values
  ('b3111111-1111-4111-8111-111111111111', 'ab111111-1111-4111-8111-111111111111',
   'b1111111-1111-4111-8111-111111111111', 'ae111111-1111-4111-8111-111111111111',
   3500000, 525000, 446250, 26565, 2502185, 796250, 3500000, 31, 31, 0,
   '[{"code":"SGK_EMPLOYEE","amountMinor":490000},
     {"code":"UNEMPLOYMENT_EMPLOYEE","amountMinor":35000},
     {"code":"INCOME_TAX_BRACKET","amountMinor":446250},
     {"code":"STAMP_TAX","amountMinor":26565},
     {"code":"SGK_EMPLOYER","amountMinor":726250},
     {"code":"UNEMPLOYMENT_EMPLOYER","amountMinor":70000}]'::jsonb),
  ('b3222222-2222-4222-8222-222222222222', 'ab111111-1111-4111-8111-111111111111',
   'b1111111-1111-4111-8111-111111111111', 'ae222222-2222-4222-8222-222222222222',
   2800000, 420000, 357000, 21252, 2001748, 0, 2800000, 31, 31, 0, '[]'::jsonb),
  ('b3333333-3333-4333-8333-333333333333', 'ab111111-1111-4111-8111-111111111111',
   'b2222222-2222-4222-8222-222222222222', 'ae555555-5555-4555-8555-555555555555',
   300000, 0, 0, 0, 300000, 0, 300000, 31, 31, 0, '[]'::jsonb);

update public.hr_payroll_runs
   set status = 'approved', approved_at = now(),
       approved_by = 'a1111111-1111-4111-8111-111111111111'
 where id in ('b1111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222');

-- SABOTAGE-POINT

-- ---------------------------------------------------------------------------
-- The deduction rules: an Organization's, editable, and by reach
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from public.hr_deduction_rules
    where organization_id = 'ab111111-1111-4111-8111-111111111111'
      and country_code = 'TR' and currency = 'TRY' and is_active),
  6,
  'HP-S1-01: an Organization is made with the six Turkish deduction rules, as rows'
);

select results_eq(
  $$select code, rate_ppm
      from public.hr_deduction_rules
     where organization_id = 'ab111111-1111-4111-8111-111111111111'
       and rule_type = 'percentage_ppm'
     order by code$$,
  $$values ('SGK_EMPLOYEE', 140000), ('SGK_EMPLOYER', 207500),
           ('STAMP_TAX', 7590), ('UNEMPLOYMENT_EMPLOYEE', 10000),
           ('UNEMPLOYMENT_EMPLOYER', 20000)$$,
  'HP-S1-01: and the stamp tax is 0.759% exactly, 7590 parts per million, not 76 basis points'
);

set local role ranza_app;
select app.set_request_context('a2222222-2222-4222-8222-222222222222');

select is(
  (select count(*)::int from public.hr_deduction_rules),
  6,
  'HP-S1-02: a manager with hr.view who reaches the Organization reads its six rules and no other Organization''s'
);

select app.set_request_context('a5555555-5555-4555-8555-555555555555');

select is_empty(
  $$select * from public.hr_deduction_rules$$,
  'HP-S1-03: a Staff Member without hr.view reads no rule'
);

select app.set_request_context('a4444444-4444-4444-8444-444444444444');

select is_empty(
  $$select * from public.hr_deduction_rules$$,
  'HP-S1-04: and nor does somebody holding every HR permission who reaches one Property, because the rules are the whole Organization''s'
);

select app.set_request_context('a9999999-9999-4999-8999-999999999999');

select is(
  (select count(*)::int from public.hr_deduction_rules
    where organization_id = 'ab111111-1111-4111-8111-111111111111'),
  0,
  'HP-S1-05: another Organization reads none of them'
);

select throws_matching(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, rate_ppm, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-01-01',
            'STAMP_TAX', 'Other', 'percentage_ppm', 1000,
            'a9999999-9999-4999-8999-999999999999')$$,
  'row-level security',
  'HP-S1-05: and writes none into another Organization'
);

select app.set_request_context('a2222222-2222-4222-8222-222222222222');

select throws_matching(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, rate_ppm, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-01-01',
            'STAMP_TAX', 'Stamp', 'percentage_ppm', 1000,
            'a2222222-2222-4222-8222-222222222222')$$,
  'row-level security',
  'HP-S1-06: hr.manage alone writes no rule: it takes hr.manage_payroll'
);

select app.set_request_context('a3333333-3333-4333-8333-333333333333');

select lives_ok(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, rate_ppm, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-01-01',
            'STAMP_TAX', 'Stamp', 'percentage_ppm', 1000,
            'a3333333-3333-4333-8333-333333333333')$$,
  'HP-S1-06: hr.manage_payroll writes a rule, naming itself'
);

select throws_matching(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, rate_ppm, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-06-01',
            'STAMP_TAX', 'Stamp again', 'percentage_ppm', 2000,
            'a3333333-3333-4333-8333-333333333333')$$,
  'hr_deduction_rules_no_overlap',
  'HP-S1-07: a second active rule for one code and currency on the same days is refused by the database'
);

select lives_ok(
  $$update public.hr_deduction_rules
       set effective_to = '2026-12-31', updated_at = now()
     where organization_id = 'ab111111-1111-4111-8111-111111111111'
       and currency = 'EUR' and code = 'STAMP_TAX'$$,
  'HP-S1-08: a rule is closed at a date, which is how an edit begins'
);

select throws_matching(
  $$update public.hr_deduction_rules set rate_ppm = 1
     where organization_id = 'ab111111-1111-4111-8111-111111111111'
       and currency = 'EUR' and code = 'STAMP_TAX'$$,
  'permission denied',
  'HP-S1-08: but its rate is never rewritten, because the grant does not name it'
);

select lives_ok(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, rate_ppm, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2027-01-01',
            'STAMP_TAX', 'Stamp from 2027', 'percentage_ppm', 2000,
            'a3333333-3333-4333-8333-333333333333')$$,
  'HP-S1-08: the edit is a new rule from the next date, beside the closed one'
);

select throws_matching(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, brackets_json, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-01-01',
            'INCOME_TAX_BRACKET', 'Tax', 'progressive_brackets',
            '[{"upToMinor": 500, "ratePpm": 100000}, {"upToMinor": 400, "ratePpm": 200000}, {"ratePpm": 300000}]'::jsonb,
            'a3333333-3333-4333-8333-333333333333')$$,
  'brackets climb',
  'HP-S1-09: brackets that do not climb are not a tax table'
);

select throws_matching(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, brackets_json, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-01-01',
            'INCOME_TAX_BRACKET', 'Tax', 'progressive_brackets',
            '[{"upToMinor": 500, "ratePpm": 100000}, {"upToMinor": 900, "ratePpm": 200000}]'::jsonb,
            'a3333333-3333-4333-8333-333333333333')$$,
  'the last bracket is open',
  'HP-S1-09: and a table whose last bracket has an end leaves the top of the pay with no rate'
);

select throws_matching(
  $$insert into public.hr_deduction_rules
      (organization_id, country_code, currency, effective_from, code, label,
       rule_type, created_by)
    values ('ab111111-1111-4111-8111-111111111111', 'DE', 'EUR', '2026-01-01',
            'SGK_EMPLOYEE', 'No rate', 'percentage_ppm',
            'a3333333-3333-4333-8333-333333333333')$$,
  'hr_deduction_rules_shape_check',
  'HP-S1-10: a percentage rule with no rate is refused'
);

-- ---------------------------------------------------------------------------
-- A payslip is a snapshot, and its lines add up to it
-- ---------------------------------------------------------------------------

set local role none;

insert into public.hr_payroll_runs (id, organization_id, period, currency)
values ('b4444444-4444-4444-8444-444444444444', 'ab111111-1111-4111-8111-111111111111', '2026-02', 'TRY');

select throws_matching(
  $$insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor,
       social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor,
       net_pay_minor, deduction_breakdown)
    values ('ab111111-1111-4111-8111-111111111111', 'b4444444-4444-4444-8444-444444444444',
            'ae111111-1111-4111-8111-111111111111', 1000, 100, 0, 0, 900,
            '[{"code":"SGK_EMPLOYEE","amountMinor":99}]'::jsonb)$$,
  'equal the lines of its breakdown',
  'HP-S1-11: a payslip whose deductions are not its breakdown''s lines is refused'
);

select lives_ok(
  $$insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor,
       social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor,
       net_pay_minor, deduction_breakdown)
    values ('ab111111-1111-4111-8111-111111111111', 'b4444444-4444-4444-8444-444444444444',
            'ae111111-1111-4111-8111-111111111111', 1000, 100, 0, 0, 900,
            '[{"code":"SGK_EMPLOYEE","amountMinor":100}]'::jsonb)$$,
  'HP-S1-11: and one whose lines are its columns is accepted'
);

select throws_matching(
  $$insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor,
       social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor,
       net_pay_minor, full_gross_minor, proration_deduction_minor,
       unpaid_leave_deduction_minor, calendar_days, employed_days, unpaid_leave_days)
    values ('ab111111-1111-4111-8111-111111111111', 'b4444444-4444-4444-8444-444444444444',
            'ae222222-2222-4222-8222-222222222222', 900, 0, 0, 0, 900, 1000, 50, 0, 30, 30, 0)$$,
  'hr_payslips_gross_is_earned',
  'HP-S1-11: a gross that is not the wage less proration and unpaid leave is refused'
);

-- ---------------------------------------------------------------------------
-- Paying a payslip: records, once
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a2222222-2222-4222-8222-222222222222');

select throws_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'paid', 'bank_transfer', 'payout-key-manager-0001', 'REF-1')$$,
  '42501', null,
  'HP-S1-22: hr.manage alone cannot record a payout'
);

select app.set_request_context('a4444444-4444-4444-8444-444444444444');

select throws_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'paid', 'bank_transfer', 'payout-key-scoped-0001', 'REF-1')$$,
  '42501', null,
  'HP-S1-22: nor can somebody holding the permission who reaches one Property'
);

select app.set_request_context('a9999999-9999-4999-8999-999999999999');

select throws_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'paid', 'bank_transfer', 'payout-key-other-00001', 'REF-1')$$,
  '42501', null,
  'HP-S1-22: nor another Organization''s payroll owner, who finds no such payslip'
);

select app.set_request_context('a3333333-3333-4333-8333-333333333333');

select lives_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'pending', 'bank_transfer', 'payout-key-pending-0001', null, null, null, 'BATCH-2026-03')$$,
  'HP-S1-23: hr.manage_payroll records a payout as pending, in a batch'
);

select lives_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'pending', 'bank_transfer', 'payout-key-pending-0001', null, null, null, 'BATCH-2026-03')$$,
  'HP-S1-23: and the same key again is the same request, which answers and writes nothing'
);

select is(
  (select count(*)::int from public.hr_payroll_payouts
    where payslip_id = 'b3111111-1111-4111-8111-111111111111'),
  1,
  'HP-S1-23: one row for it'
);

select throws_ok(
  $$select app.record_payslip_payout('b3222222-2222-4222-8222-222222222222',
      'pending', 'bank_transfer', 'payout-key-pending-0001')$$,
  'RZH23', null,
  'HP-S1-23: a key used for another payslip is refused, not answered with the first one''s row'
);

select throws_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'failed', 'bank_transfer', 'payout-key-failed-00001')$$,
  'RZH22', null,
  'HP-S1-25: a failed payout says why'
);

select lives_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'failed', 'bank_transfer', 'payout-key-failed-00001', null, null, 'IBAN rejected by the bank')$$,
  'HP-S1-25: a pending payout fails with its reason'
);

select throws_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'failed', 'bank_transfer', 'payout-key-failed-00002', null, null, 'twice')$$,
  'RZH27', null,
  'HP-S1-25: only a pending payout fails, so a failure is not recorded twice'
);

select lives_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'paid', 'bank_transfer', 'payout-key-paid-0000001', 'TR-REF-0001')$$,
  'HP-S1-25: after a failure the payslip is paid by a new attempt'
);

select throws_ok(
  $$select app.record_payslip_payout('b3111111-1111-4111-8111-111111111111',
      'paid', 'cash', 'payout-key-paid-0000002')$$,
  'RZH26', null,
  'HP-S1-24: a payslip that has been paid is not paid again, whoever clicks, with whatever key'
);

select throws_matching(
  $$insert into public.hr_payroll_payouts
      (organization_id, payslip_id, status, payment_method, amount_minor, currency,
       paid_at, idempotency_key, recorded_by)
    values ('ab111111-1111-4111-8111-111111111111', 'b3222222-2222-4222-8222-222222222222',
            'paid', 'cash', 2001748, 'TRY', now(), 'direct-insert-0001',
            'a3333333-3333-4333-8333-333333333333')$$,
  'permission denied',
  'HP-S1-27: the application role holds no insert on payouts: only the function writes one'
);

select is(
  (select amount_minor from public.hr_payroll_payouts
    where payslip_id = 'b3111111-1111-4111-8111-111111111111' and status = 'paid'),
  2502185::bigint,
  'HP-S1-27: a payout is for the payslip''s net, which the caller does not state'
);

select app.set_request_context('a2222222-2222-4222-8222-222222222222');

select is_empty(
  $$select * from public.hr_payroll_payouts$$,
  'HP-S1-22: hr.manage alone reads no payout'
);

set local role none;

select throws_matching(
  $$update public.hr_payroll_payouts set status = 'failed'$$,
  'never changed or deleted',
  'HP-S1-26: a payout record is never changed, even by the table owner'
);

select throws_matching(
  $$delete from public.hr_payroll_payouts$$,
  'never changed or deleted',
  'HP-S1-26: nor deleted'
);

-- The function refuses a second payment first, so the index is a guarantee
-- behind a narrower one. They diverge for two requests that both read the
-- payslip before either writes, which a function cannot stop and an index does,
-- and this writes the second row the way that race would.
select throws_matching(
  $$insert into public.hr_payroll_payouts
      (organization_id, payslip_id, status, payment_method, amount_minor, currency,
       paid_at, idempotency_key, recorded_by)
    values ('ab111111-1111-4111-8111-111111111111', 'b3111111-1111-4111-8111-111111111111',
            'paid', 'cash', 2502185, 'TRY', now(), 'a-racing-request-0001',
            'a3333333-3333-4333-8333-333333333333')$$,
  'hr_payroll_payouts_paid_once_idx',
  'HP-S1-24: the database refuses a second payment of one payslip when two requests race'
);

select is(
  (select count(*)::int from audit.records
    where organization_id = 'ab111111-1111-4111-8111-111111111111'
      and action like 'payroll_payout.%'),
  3,
  'HP-S1-23: a pending, a failed and a paid payout each left an audit record'
);

-- ---------------------------------------------------------------------------
-- Reversing an approved run
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('a2222222-2222-4222-8222-222222222222');

select throws_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', 'A mistake was found')$$,
  '42501', null,
  'HP-S1-12: hr.manage, which approves a month, cannot reverse it'
);

select app.set_request_context('a3333333-3333-4333-8333-333333333333');

select throws_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', 'A mistake was found')$$,
  '42501', null,
  'HP-S1-12: nor can hr.manage_payroll, which records payouts'
);

select app.set_request_context('a4444444-4444-4444-8444-444444444444');

select throws_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', 'A mistake was found')$$,
  '42501', null,
  'HP-S1-13: nor can hr.approve_payroll without reach to the whole Organization'
);

select app.set_request_context('a9999999-9999-4999-8999-999999999999');

select throws_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', 'A mistake was found')$$,
  '42501', null,
  'HP-S1-12: nor another Organization''s owner'
);

select app.set_request_context('a1111111-1111-4111-8111-111111111111');

select throws_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', '  x ')$$,
  'RZH01', null,
  'HP-S1-15: a reversal needs a reason of a few words'
);

select throws_ok(
  $$select app.reverse_payroll_run('b4444444-4444-4444-8444-444444444444', 'This one is still a draft')$$,
  'RZH02', null,
  'HP-S1-13: only an approved run is reversed'
);

select lives_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', 'Wrong wage for Mert in March')$$,
  'HP-S1-13: hr.approve_payroll across the Organization reverses an approved run'
);

select results_eq(
  $$select run_kind, status, total_gross_minor, total_net_minor, period, currency::text
      from public.hr_payroll_runs where reverses_run_id = 'b1111111-1111-4111-8111-111111111111'$$,
  $$values ('reversal', 'approved', -6300000::bigint, -4503933::bigint, '2026-03', 'TRY')$$,
  'HP-S1-13: the reversal is an approved run of the same period and currency with every total negated'
);

select results_eq(
  $$select p.gross_pay_minor, p.net_pay_minor, p.tax_deduction_minor, p.employer_cost_minor, p.is_reversal
      from public.hr_payslips p
      join public.hr_payroll_runs r on r.id = p.payroll_run_id
     where r.reverses_run_id = 'b1111111-1111-4111-8111-111111111111'
       and p.employee_id = 'ae111111-1111-4111-8111-111111111111'$$,
  $$values (-3500000::bigint, -2502185::bigint, -446250::bigint, -796250::bigint, true)$$,
  'HP-S1-13: its payslips are the originals with every amount, and the employer cost, negated'
);

select is(
  (select (line ->> 'amountMinor')::bigint
     from public.hr_payslips p
     join public.hr_payroll_runs r on r.id = p.payroll_run_id,
          jsonb_array_elements(p.deduction_breakdown) as line
    where r.reverses_run_id = 'b1111111-1111-4111-8111-111111111111'
      and p.employee_id = 'ae111111-1111-4111-8111-111111111111'
      and line ->> 'code' = 'STAMP_TAX'),
  -26565::bigint,
  'HP-S1-13: and so are the lines of its breakdown'
);

select results_eq(
  $$select status, total_gross_minor, total_net_minor, run_kind, reason is null
      from public.hr_payroll_runs where id = 'b1111111-1111-4111-8111-111111111111'$$,
  $$values ('approved', 6300000::bigint, 4503933::bigint, 'regular', true)$$,
  'HP-S1-13: the run that was reversed is exactly as it was'
);

select throws_ok(
  $$select app.reverse_payroll_run('b1111111-1111-4111-8111-111111111111', 'Reversing it a second time')$$,
  'RZH03', null,
  'HP-S1-14: a run is reversed once'
);

select throws_ok(
  $$select app.reverse_payroll_run(
      (select id from public.hr_payroll_runs where reverses_run_id = 'b1111111-1111-4111-8111-111111111111'),
      'Reversing the reversal')$$,
  'RZH02', null,
  'HP-S1-14: and a reversal is not itself reversed'
);

with attempt as (
  update public.hr_payroll_runs set status = 'draft'
   where id = 'b1111111-1111-4111-8111-111111111111' returning id
)
select is(
  (select count(*)::int from attempt),
  0,
  'HP-S1-18: the application role''s attempt to reopen the reversed run matches no row'
);

select throws_matching(
  $$insert into public.hr_payroll_runs
      (organization_id, period, currency, total_gross_minor, total_net_minor,
       run_kind, reverses_run_id, reason)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'EUR', -300000, -300000,
            'reversal', 'b2222222-2222-4222-8222-222222222222', 'Written directly')$$,
  'permission denied',
  'HP-S1-17: the application role names neither a reversal''s link nor its reason, so it writes no reversal'
);

select throws_matching(
  $$insert into public.hr_payroll_runs
      (organization_id, period, currency, total_gross_minor, total_net_minor, run_kind)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'EUR', 0, 0, 'reversal')$$,
  'a reversal mirrors',
  'HP-S1-17: nor a run of kind reversal at all, which names no run it reverses'
);

select throws_matching(
  $$insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor, net_pay_minor, is_reversal)
    values ('ab111111-1111-4111-8111-111111111111', 'b4444444-4444-4444-8444-444444444444',
            'ae222222-2222-4222-8222-222222222222', -100, -100, true)$$,
  'permission denied',
  'HP-S1-17: and no reversal payslip, because is_reversal is not in its grant'
);

-- A reversed run is not paid, and neither is a payslip of a reversal.
select app.set_request_context('a3333333-3333-4333-8333-333333333333');

select throws_ok(
  $$select app.record_payslip_payout('b3222222-2222-4222-8222-222222222222',
      'paid', 'cash', 'payout-key-reversed-0001')$$,
  'RZH25', null,
  'HP-S1-28: a payslip of a reversed run is not paid'
);

select throws_ok(
  $$select app.record_payslip_payout(
      (select p.id from public.hr_payslips p join public.hr_payroll_runs r on r.id = p.payroll_run_id
        where r.reverses_run_id = 'b1111111-1111-4111-8111-111111111111' limit 1),
      'paid', 'cash', 'payout-key-reversal-0001')$$,
  'RZH24', null,
  'HP-S1-28: and a payslip of a reversal, which owes nobody anything, is not paid'
);

-- ---------------------------------------------------------------------------
-- The events and the record
-- ---------------------------------------------------------------------------

set local role none;

select throws_matching(
  $$update public.hr_payroll_runs set total_gross_minor = 1
     where id = 'b1111111-1111-4111-8111-111111111111'$$,
  'cannot be changed',
  'HP-S1-18: the run that was reversed still cannot be changed, even by the table owner'
);

select throws_matching(
  $$update public.hr_payslips set tax_deduction_minor = 0
     where payroll_run_id = 'b1111111-1111-4111-8111-111111111111'$$,
  'cannot be changed',
  'HP-S1-18: nor can its payslips'
);

select throws_matching(
  $$insert into public.hr_payroll_runs
      (organization_id, period, currency, total_gross_minor, total_net_minor,
       run_kind, reverses_run_id, reason)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'TRY', -6300000, -4503933,
            'reversal', 'b1111111-1111-4111-8111-111111111111', 'A second reversal by hand')$$,
  'hr_payroll_runs_reversed_once_idx',
  'HP-S1-14: the database refuses a second reversal of one run, whoever writes it'
);

select is(
  (select count(*)::int from outbox.events
    where organization_id = 'ab111111-1111-4111-8111-111111111111'
      and event_type = 'payroll.reversed'
      and payload ->> 'reversesRunId' = 'b1111111-1111-4111-8111-111111111111'),
  1,
  'HP-S1-16: the reversal emitted payroll.reversed once'
);

select is(
  (select count(*)::int from outbox.events
    where organization_id = 'ab111111-1111-4111-8111-111111111111'
      and event_type = 'payroll.approved'
      and payload ->> 'runKind' = 'reversal'),
  0,
  'HP-S1-16: and was not announced as an approval'
);

select ok(
  not exists (
    select 1 from outbox.events
     where organization_id = 'ab111111-1111-4111-8111-111111111111'
       and payload::text like '%Wrong wage for Mert%'),
  'HP-S1-16: the free-text reason is in no event'
);

select results_eq(
  $$select action, reason, context ->> 'payslipsAlreadyPaid'
      from audit.records
     where organization_id = 'ab111111-1111-4111-8111-111111111111'
       and action = 'payroll.reversed'$$,
  $$values ('payroll.reversed', 'Wrong wage for Mert in March', '1')$$,
  'HP-S1-16: the reversal left an audit record with its reason, and how many payslips had already been paid'
);

-- ---------------------------------------------------------------------------
-- One regular run per period and currency; an adjustment after a reversal
-- ---------------------------------------------------------------------------

select throws_matching(
  $$insert into public.hr_payroll_runs (organization_id, period, currency)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'TRY')$$,
  'hr_payroll_runs_org_period_currency_key',
  'HP-S1-20: a second regular run for the same period and currency is refused'
);

select is(
  (select count(*)::int from public.hr_payroll_runs
    where organization_id = 'ab111111-1111-4111-8111-111111111111'
      and period = '2026-03' and run_kind = 'regular' and status = 'approved'),
  2,
  'HP-S1-20: while one for the same period in another currency is a run of its own'
);

select throws_matching(
  $$insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor, net_pay_minor)
    values ('ab111111-1111-4111-8111-111111111111', 'b4444444-4444-4444-8444-444444444444',
            'ae555555-5555-4555-8555-555555555555', 300000, 300000)$$,
  'one currency',
  'HP-S1-21: lira and euros are never added into one run'
);

set local role ranza_app;
select app.set_request_context('a2222222-2222-4222-8222-222222222222');

select throws_matching(
  $$insert into public.hr_payroll_runs
      (organization_id, period, currency, run_kind, revises_run_id)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'TRY', 'adjustment',
            'b1111111-1111-4111-8111-111111111111')$$,
  'row-level security',
  'HP-S1-19: hr.manage alone opens no adjustment: it takes hr.approve_payroll'
);

select app.set_request_context('a1111111-1111-4111-8111-111111111111');

select throws_matching(
  $$insert into public.hr_payroll_runs
      (organization_id, period, currency, run_kind, revises_run_id)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'EUR', 'adjustment',
            'b2222222-2222-4222-8222-222222222222')$$,
  'follows the reversal',
  'HP-S1-19: an adjustment follows a reversal, and the euro run was not reversed'
);

select lives_ok(
  $$insert into public.hr_payroll_runs
      (id, organization_id, period, currency, total_gross_minor, total_net_minor,
       run_kind, revises_run_id)
    values ('b5555555-5555-4555-8555-555555555555', 'ab111111-1111-4111-8111-111111111111',
            '2026-03', 'TRY', 3000000, 3000000, 'adjustment',
            'b1111111-1111-4111-8111-111111111111')$$,
  'HP-S1-19: hr.approve_payroll opens an adjustment of the reversed lira run'
);

select lives_ok(
  $$insert into public.hr_payslips
      (organization_id, payroll_run_id, employee_id, gross_pay_minor, net_pay_minor)
    values ('ab111111-1111-4111-8111-111111111111', 'b5555555-5555-4555-8555-555555555555',
            'ae111111-1111-4111-8111-111111111111', 3000000, 3000000)$$,
  'HP-S1-19: its payslips are written like any run''s'
);

select lives_ok(
  $$update public.hr_payroll_runs
       set status = 'approved', approved_at = now(),
           approved_by = 'a1111111-1111-4111-8111-111111111111'
     where id = 'b5555555-5555-4555-8555-555555555555'$$,
  'HP-S1-19: and it is approved by the person who holds the stricter permission'
);

select throws_matching(
  $$insert into public.hr_payroll_runs
      (organization_id, period, currency, run_kind, revises_run_id)
    values ('ab111111-1111-4111-8111-111111111111', '2026-03', 'TRY', 'adjustment',
            'b1111111-1111-4111-8111-111111111111')$$,
  'hr_payroll_runs_revised_once_idx',
  'HP-S1-19: a reversal is followed by one adjustment'
);

-- ---------------------------------------------------------------------------
-- The time clock
-- ---------------------------------------------------------------------------

select app.set_request_context('a5555555-5555-4555-8555-555555555555');

select throws_ok(
  $$select app.hr_clock_in()$$,
  '42501', null,
  'HP-S1-32: a login with no employee record linked to it cannot clock in'
);

select app.set_request_context('a8888888-8888-4888-8888-888888888888');

select throws_ok(
  $$select app.hr_clock_in()$$,
  'RZH31', null,
  'HP-S1-33: an employee with no Property has nowhere to clock in'
);

select app.set_request_context('aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2');

select throws_ok(
  $$select app.hr_clock_in()$$,
  '42501', null,
  'HP-S1-37: at a Property with HR switched off the clock is not available'
);

select app.set_request_context('a6666666-6666-4666-8666-666666666666');

select lives_ok(
  $$select app.hr_clock_in()$$,
  'HP-S1-29: an employee with no HR permission at all clocks in, as the person linked to their record'
);

select throws_ok(
  $$select app.hr_clock_in()$$,
  'RZH32', null,
  'HP-S1-30: and a second clock-in is refused while the first is open'
);

select results_eq(
  $$select source, clock_out_at is null, approved_at is null
      from public.hr_time_entries$$,
  $$values ('self', true, true)$$,
  'HP-S1-29: they read their own entry, open and unapproved'
);

select throws_matching(
  $$insert into public.hr_time_entries
      (organization_id, property_id, employee_id, user_id, clock_in_at, source, recorded_by)
    values ('ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111',
            'ae111111-1111-4111-8111-111111111111', 'a6666666-6666-4666-8666-666666666666',
            now() - interval '9 hours', 'self', 'a6666666-6666-4666-8666-666666666666')$$,
  'row-level security|permission denied',
  'HP-S1-36: nobody writes a self entry directly: it is the definer''s, at the database''s time'
);

select throws_ok(
  $$select app.hr_clock_out(100000)$$,
  'RZH34', null,
  'HP-S1-31: a break longer than the time clocked in is refused'
);

select lives_ok(
  $$select app.hr_clock_out(0, 'End of shift')$$,
  'HP-S1-31: clocking out closes the entry'
);

select throws_ok(
  $$select app.hr_clock_out()$$,
  'RZH33', null,
  'HP-S1-31: and with nothing open there is nothing to close'
);

select app.set_request_context('a7777777-7777-4777-8777-777777777777');

select is(
  (select count(*)::int from public.hr_time_entries),
  0,
  'HP-S1-29: a colleague reads none of it'
);

select lives_ok(
  $$select app.hr_clock_in()$$,
  'HP-S1-29: they clock in at their own Property'
);

select lives_ok(
  $$select app.hr_clock_out()$$,
  'HP-S1-29: and out'
);

-- The Property manager reaches the Galata Hotel and nothing else.
select app.set_request_context('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1');

select is(
  (select count(*)::int from public.hr_time_entries),
  1,
  'HP-S1-34: a manager reads the hours of the Property they reach, and not the other Property''s'
);

select throws_matching(
  $$update public.hr_time_entries set clock_in_at = clock_in_at - interval '1 hour'$$,
  'permission denied',
  'HP-S1-35: a manager corrects a closing time and a break, never when it began'
);

select lives_ok(
  $$update public.hr_time_entries
       set approved_by = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', approved_at = now(), updated_at = now()
     where user_id = 'a6666666-6666-4666-8666-666666666666'$$,
  'HP-S1-34: and approves it, naming themselves'
);

with attempt as (
  update public.hr_time_entries set break_minutes = 5
   where user_id = 'a6666666-6666-4666-8666-666666666666' and approved_at is not null
  returning id
)
select is(
  (select count(*)::int from attempt),
  0,
  'HP-S1-34: an approved entry is not updated by anybody the policy admits'
);

with attempt as (
  update public.hr_time_entries
     set approved_by = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', approved_at = now()
   where user_id = 'a7777777-7777-4777-8777-777777777777'
  returning id
)
select is(
  (select count(*)::int from attempt),
  0,
  'HP-S1-34: a manager approves nothing at a Property they do not reach'
);

-- The manager's own hours: they clock in and out, and cannot approve them.
select lives_ok(
  $$select app.hr_clock_in()$$,
  'HP-S1-34: the manager is an employee too, and clocks in'
);

select lives_ok(
  $$select app.hr_clock_out()$$,
  'HP-S1-34: and out'
);

select throws_matching(
  $$update public.hr_time_entries
       set approved_by = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', approved_at = now()
     where user_id = 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1'$$,
  'nobody approves their own hours',
  'HP-S1-34: nobody approves their own hours'
);

select lives_ok(
  $$insert into public.hr_time_entries
      (organization_id, property_id, employee_id, user_id, clock_in_at, clock_out_at,
       source, recorded_by, note)
    values ('ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111',
            'ae555555-5555-4555-8555-555555555555', null,
            now() - interval '2 days', now() - interval '2 days' + interval '8 hours',
            'manager', 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Forgot to clock in')$$,
  'HP-S1-36: a manager records the hours of somebody who forgot, as themselves'
);

select app.set_request_context('a6666666-6666-4666-8666-666666666666');

select lives_ok(
  $$select app.hr_clock_in()$$,
  'HP-S1-30: Mert opens an entry again the next day'
);

select app.set_request_context('aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1');

select throws_matching(
  $$insert into public.hr_time_entries
      (organization_id, property_id, employee_id, user_id, clock_in_at, source, recorded_by)
    values ('ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111',
            'ae111111-1111-4111-8111-111111111111', 'a6666666-6666-4666-8666-666666666666',
            now() - interval '1 hour', 'manager', 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1')$$,
  'hr_time_entries_one_open_idx',
  'HP-S1-30: at most one entry is open per employee, whoever opens it'
);

select app.set_request_context('a6666666-6666-4666-8666-666666666666');

select throws_matching(
  $$insert into public.hr_time_entries
      (organization_id, property_id, employee_id, user_id, clock_in_at, clock_out_at,
       source, recorded_by)
    values ('ab111111-1111-4111-8111-111111111111', 'ac111111-1111-4111-8111-111111111111',
            'ae111111-1111-4111-8111-111111111111', 'a6666666-6666-4666-8666-666666666666',
            now() - interval '3 days', now() - interval '3 days' + interval '8 hours',
            'manager', 'a6666666-6666-4666-8666-666666666666')$$,
  'row-level security',
  'HP-S1-36: and an employee with no HR permission records no hours for a manager''s source'
);

-- ---------------------------------------------------------------------------
-- The statutory export reads what a payroll reader may read
-- ---------------------------------------------------------------------------

select app.set_request_context('a3333333-3333-4333-8333-333333333333');

select is(
  (select count(*)::int from public.hr_payslips
    where payroll_run_id = 'b1111111-1111-4111-8111-111111111111'),
  2,
  'HP-S1-38: a payroll clerk reads the payslips of an approved run, whose lines are in the payslip'
);

select app.set_request_context('a5555555-5555-4555-8555-555555555555');

select is_empty(
  $$select * from public.hr_payslips$$,
  'HP-S1-38: a Staff Member with no HR permission reads no payslip, so the export has nothing to give them'
);

set local role none;

select throws_matching(
  $$update public.hr_time_entries set break_minutes = 5
     where user_id = 'a6666666-6666-4666-8666-666666666666' and approved_at is not null$$,
  'approved time entry cannot be changed',
  'HP-S1-34: an approved entry never changes, even for the table owner'
);

-- HP-S1-84: the six rules a new Organization is seeded with are configuration,
-- not history. They go with the Organization, so one with nothing else to keep
-- it can be removed; a run, a payslip or a payout still stops it (restrict).
insert into public.organizations (id, name, status)
values ('f0000000-0000-4000-8000-000000000084', 'HP-S1-84 throwaway', 'active');

select is(
  (select count(*)::int from public.hr_deduction_rules
    where organization_id = 'f0000000-0000-4000-8000-000000000084'),
  6,
  'HP-S1-84: a new Organization is seeded with its six rules'
);

select lives_ok(
  $$delete from public.organizations where id = 'f0000000-0000-4000-8000-000000000084'$$,
  'HP-S1-84: an Organization with nothing but its seeded rules can be removed, and the rules go with it'
);

select finish();
rollback;
