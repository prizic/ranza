-- Payroll deductions are an Organization's editable rules, not a function in
-- the module; a payslip keeps the rules it was computed from; and paying a
-- payslip is a record (ADR 0079, HP-S1-*).
--
-- Hand-written. 20260916021500 to 20260916021900 belong to the HR payroll
-- production lane.
--
--   1. Two permissions. `hr.manage_payroll` edits the deduction rules, records
--      what was paid and exports the bank and statutory files;
--      `hr.approve_payroll` is the stricter one that undoes an approved run
--      (20260916021600). Approving a month stays `hr.manage`, as ADR 0044 and
--      HR-DEF-08 left it: this lane does not take that away from anybody.
--   2. `hr_deduction_rules`: the social security, unemployment, income tax and
--      stamp rules of an Organization, by currency and by the day they apply
--      from. Seeded with Turkey's, for every Organization that exists and every
--      one that is made. THE SEEDED FIGURES ARE UNVERIFIED DEFAULTS (HR-S1-28):
--      nobody has checked them against the year's gazette, and they are rows an
--      accountant edits, not code a developer changes.
--   3. A payslip's snapshot: the line-by-line breakdown, what the employer
--      costs on top, and how the gross was earned (prorated, less unpaid
--      leave). A payslip is never recomputed, so a rule changed next month
--      cannot restate what this one paid.
--   4. `hr_payroll_payouts`: append-only. A payslip is paid by a record that
--      says how, when and by whom, and a failed attempt is a record too.
--
-- Rates are parts per million, not basis points. The stamp tax is 0.759%,
-- which is 75.9 basis points and cannot be held in a whole number of them
-- without being wrong by a seventh of its own size; 7,590 parts per million
-- holds it exactly. Every rate in the brief's basis points is the same figure
-- times a hundred.

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('hr.manage_payroll', 'human_resources'),
       ('hr.approve_payroll', 'human_resources')
on conflict (key) do nothing;

-- The owner holds both, and no other shipped role does: payroll is stricter than
-- general staff administration (blueprint 5.11), and a manager keeps what they
-- had, which is hr.view and hr.manage. Finance does not get them either, on
-- purpose: a manager hands out only roles within their own permissions
-- (SP-S1-*), so a Finance role holding what a manager does not would be a role
-- a manager could no longer invite. An Organization that wants a payroll
-- officer makes a role of its own.
update public.staff_roles
   set permissions = array_append(permissions, 'hr.manage_payroll'),
       updated_at = now()
 where organization_id is null
   and key = 'owner'
   and not ('hr.manage_payroll' = any (permissions));

update public.staff_roles
   set permissions = array_append(permissions, 'hr.approve_payroll'),
       updated_at = now()
 where organization_id is null
   and key = 'owner'
   and not ('hr.approve_payroll' = any (permissions));

-- ---------------------------------------------------------------------------
-- hr_deduction_rules
-- ---------------------------------------------------------------------------

create table public.hr_deduction_rules (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete restrict,
  country_code         char(2) not null,
  currency             char(3) not null,
  effective_from       date not null,
  effective_to         date,
  code                 text not null,
  label                text not null,
  rule_type            text not null,
  rate_ppm             integer,
  brackets_json        jsonb,
  flat_minor           bigint,
  ceiling_minor        bigint,
  base                 text not null default 'gross',
  reduces_taxable_base boolean not null default false,
  is_employer_cost     boolean not null default false,
  is_active            boolean not null default true,
  created_by           uuid references public.users (id) on delete restrict,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint hr_deduction_rules_id_org_key unique (id, organization_id),
  constraint hr_deduction_rules_code_check
    check (code in ('SGK_EMPLOYEE', 'UNEMPLOYMENT_EMPLOYEE', 'INCOME_TAX_BRACKET',
                    'STAMP_TAX', 'SGK_EMPLOYER', 'UNEMPLOYMENT_EMPLOYER')),
  constraint hr_deduction_rules_country_check check (country_code ~ '^[A-Z]{2}$'),
  constraint hr_deduction_rules_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint hr_deduction_rules_label_check
    check (char_length(btrim(label)) between 1 and 120),
  constraint hr_deduction_rules_dates_check
    check (effective_to is null or effective_to >= effective_from),
  constraint hr_deduction_rules_type_check
    check (rule_type in ('percentage_ppm', 'progressive_brackets', 'flat_minor')),
  constraint hr_deduction_rules_base_check check (base in ('gross', 'taxable')),
  constraint hr_deduction_rules_shape_check
    check (
      coalesce(case rule_type
        when 'percentage_ppm' then
          rate_ppm between 0 and 1000000
          and brackets_json is null and flat_minor is null
        when 'progressive_brackets' then
          rate_ppm is null and flat_minor is null
          and jsonb_typeof(brackets_json) = 'array'
          and jsonb_array_length(brackets_json) between 1 and 20
          and code = 'INCOME_TAX_BRACKET'
        when 'flat_minor' then
          flat_minor >= 0 and rate_ppm is null and brackets_json is null
      end, false)
    ),
  constraint hr_deduction_rules_ceiling_check
    check (ceiling_minor is null or ceiling_minor > 0),
  -- An employer's contribution is paid by the employer, on top of the pay, and
  -- is never taken from it; and the other way round.
  constraint hr_deduction_rules_employer_check
    check (is_employer_cost = (code in ('SGK_EMPLOYER', 'UNEMPLOYMENT_EMPLOYER'))),
  -- The tax base is what is left of the gross after the contributions that
  -- reduce it, so only an employee contribution may say so.
  constraint hr_deduction_rules_taxable_base_check
    check (not reduces_taxable_base
           or code in ('SGK_EMPLOYEE', 'UNEMPLOYMENT_EMPLOYEE')),
  -- One rule for a code, in a currency, on any day. Two would be two answers to
  -- "what was taken", and the payroll would have to guess which. A retired rule
  -- (`is_active` false) takes no part.
  constraint hr_deduction_rules_no_overlap
    exclude using gist (
      organization_id with =,
      currency with =,
      code with =,
      daterange(effective_from, effective_to, '[]') with &&
    ) where (is_active)
);

create index hr_deduction_rules_lookup_idx
  on public.hr_deduction_rules (organization_id, currency, effective_from);

comment on table public.hr_deduction_rules is
  'An Organization''s statutory deduction rules by currency and the day they apply from (ADR 0079). Rates are parts per million so 0.759% is exact. An edit is a new row from a date, never an overwrite of a rate; a payslip keeps the rules it was computed from.';
comment on column public.hr_deduction_rules.rate_ppm is
  'Parts per million of the base: 140000 is 14%. Not basis points, which cannot hold 0.759%.';
comment on column public.hr_deduction_rules.brackets_json is
  'Progressive income tax: [{"upToMinor": 19000000, "ratePpm": 150000}, ..., {"ratePpm": 400000}], in annual minor units, the last band open. Applied to the year to date, so a month is taxed at the rate its cumulative base reaches.';
comment on column public.hr_deduction_rules.ceiling_minor is
  'The most of the base the rule applies to, in minor units a month: the social security ceiling.';
comment on column public.hr_deduction_rules.base is
  'What the rate applies to: the earned gross, or the tax base (gross less the contributions that reduce it).';

-- A bracket list is a list of bands that climb and end open. The CHECK above
-- says it is a list; this says it is a tax table.
create function public.hr_deduction_rules_are_well_formed()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  band jsonb;
  band_position integer := 0;
  total integer;
  ceiling_so_far numeric := 0;
  upper_bound numeric;
  rate numeric;
begin
  if new.rule_type <> 'progressive_brackets' then
    return new;
  end if;

  total := jsonb_array_length(new.brackets_json);
  for band in select value from jsonb_array_elements(new.brackets_json) loop
    band_position := band_position + 1;
    if jsonb_typeof(band) <> 'object' or jsonb_typeof(band -> 'ratePpm') <> 'number' then
      raise exception 'every bracket names a rate in parts per million'
        using errcode = '23514';
    end if;
    rate := (band ->> 'ratePpm')::numeric;
    if rate < 0 or rate > 1000000 or rate <> trunc(rate) then
      raise exception 'a bracket rate is a whole number of parts per million, at most a million'
        using errcode = '23514';
    end if;

    if band_position < total then
      if jsonb_typeof(band -> 'upToMinor') <> 'number' then
        raise exception 'every bracket but the last names where it ends'
          using errcode = '23514';
      end if;
      upper_bound := (band ->> 'upToMinor')::numeric;
      if upper_bound <> trunc(upper_bound) or upper_bound <= ceiling_so_far then
        raise exception 'brackets climb: each ends after the one before, in whole minor units'
          using errcode = '23514';
      end if;
      ceiling_so_far := upper_bound;
    elsif band ? 'upToMinor' and jsonb_typeof(band -> 'upToMinor') <> 'null' then
      raise exception 'the last bracket is open: it names no end'
        using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

create trigger hr_deduction_rules_are_well_formed_trg
  before insert or update on public.hr_deduction_rules
  for each row
  execute function public.hr_deduction_rules_are_well_formed();

alter table public.hr_deduction_rules enable row level security;
alter table public.hr_deduction_rules force row level security;

-- A rule is read by whoever reads payroll: approving a month computes it, and a
-- manager who may approve must be able to read what it will take. It is the
-- whole Organization's, so it takes whole-Organization reach, as a run does.
create policy hr_deduction_rules_read
  on public.hr_deduction_rules for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and (app.has_organization_permission(organization_id, 'hr.view')
         or app.has_organization_permission(organization_id, 'hr.manage_payroll'))
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
  );

create policy hr_deduction_rules_insert
  on public.hr_deduction_rules for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'hr.manage_payroll')
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
    and created_by = app.current_user_id()
  );

-- An edit closes a rule at a date or retires it; the rate it held is not
-- rewritten. The column grant is what says so.
create policy hr_deduction_rules_update
  on public.hr_deduction_rules for update
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'hr.manage_payroll')
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
  )
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'hr.manage_payroll')
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
  );

revoke all on public.hr_deduction_rules from ranza_app;
grant select on public.hr_deduction_rules to ranza_app;
grant insert (id, organization_id, country_code, currency, effective_from,
              effective_to, code, label, rule_type, rate_ppm, brackets_json,
              flat_minor, ceiling_minor, base, reduces_taxable_base,
              is_employer_cost, is_active, created_by, created_at, updated_at)
  on public.hr_deduction_rules to ranza_app;
grant update (effective_to, is_active, updated_at)
  on public.hr_deduction_rules to ranza_app;

-- ---------------------------------------------------------------------------
-- Turkey's rules, as editable defaults
-- ---------------------------------------------------------------------------

-- UNVERIFIED (HR-S1-28). The structure is Turkey's: a 14% employee social
-- security contribution and a 1% unemployment contribution up to a monthly
-- ceiling, both of which reduce the income tax base; income tax in five annual
-- brackets at 15, 20, 27, 35 and 40%; stamp tax at 0.759% of the gross; and the
-- employer's 20.75% and 2% on top. The ceiling and the bracket limits are the
-- figures the owner's brief and the reference implementation gave, and nobody
-- has checked them against the year's gazette. The statutory minimum-wage
-- income tax exemption is not modelled. They are rows so that an accountant
-- changes them from a screen.
create function public.hr_seed_turkish_deduction_rules(target_organization_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.hr_deduction_rules
    (organization_id, country_code, currency, effective_from, code, label,
     rule_type, rate_ppm, brackets_json, ceiling_minor, base,
     reduces_taxable_base, is_employer_cost)
  values
    (target_organization_id, 'TR', 'TRY', date '2026-01-01', 'SGK_EMPLOYEE',
     'Social security (employee)', 'percentage_ppm', 140000, null, 24772500,
     'gross', true, false),
    (target_organization_id, 'TR', 'TRY', date '2026-01-01', 'UNEMPLOYMENT_EMPLOYEE',
     'Unemployment insurance (employee)', 'percentage_ppm', 10000, null, 24772500,
     'gross', true, false),
    (target_organization_id, 'TR', 'TRY', date '2026-01-01', 'INCOME_TAX_BRACKET',
     'Income tax', 'progressive_brackets', null,
     '[{"upToMinor": 19000000, "ratePpm": 150000},
       {"upToMinor": 40000000, "ratePpm": 200000},
       {"upToMinor": 150000000, "ratePpm": 270000},
       {"upToMinor": 530000000, "ratePpm": 350000},
       {"ratePpm": 400000}]'::jsonb,
     null, 'taxable', false, false),
    (target_organization_id, 'TR', 'TRY', date '2026-01-01', 'STAMP_TAX',
     'Stamp tax', 'percentage_ppm', 7590, null, null,
     'gross', false, false),
    (target_organization_id, 'TR', 'TRY', date '2026-01-01', 'SGK_EMPLOYER',
     'Social security (employer)', 'percentage_ppm', 207500, null, 24772500,
     'gross', false, true),
    (target_organization_id, 'TR', 'TRY', date '2026-01-01', 'UNEMPLOYMENT_EMPLOYER',
     'Unemployment insurance (employer)', 'percentage_ppm', 20000, null, 24772500,
     'gross', false, true)
  on conflict do nothing;
$$;

revoke execute on function public.hr_seed_turkish_deduction_rules(uuid) from public;

select public.hr_seed_turkish_deduction_rules(id) from public.organizations;

-- An Organization made later gets the same rows, in the same transaction, so a
-- payroll never meets an Organization with no rules and a refusal it cannot
-- explain.
create function public.hr_deduction_rules_for_a_new_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.hr_seed_turkish_deduction_rules(new.id);
  return new;
end;
$$;

revoke execute on function public.hr_deduction_rules_for_a_new_organization() from public;

create trigger hr_deduction_rules_for_a_new_organization_trg
  after insert on public.organizations
  for each row
  execute function public.hr_deduction_rules_for_a_new_organization();

-- ---------------------------------------------------------------------------
-- A payslip is a snapshot
-- ---------------------------------------------------------------------------

alter table public.hr_payslips
  add column full_gross_minor bigint,
  add column calendar_days smallint,
  add column employed_days smallint,
  add column unpaid_leave_days smallint,
  add column proration_deduction_minor bigint not null default 0,
  add column unpaid_leave_deduction_minor bigint not null default 0,
  add column employer_cost_minor bigint not null default 0,
  add column deduction_breakdown jsonb not null default '[]'::jsonb;

alter table public.hr_payslips
  add constraint hr_payslips_id_org_key unique (id, organization_id),
  add constraint hr_payslips_days_check
    check ((calendar_days is null) = (employed_days is null)
           and (calendar_days is null) = (unpaid_leave_days is null)
           and (calendar_days is null
                or (calendar_days between 28 and 31
                    and employed_days between 0 and calendar_days
                    and unpaid_leave_days between 0 and employed_days))),
  add constraint hr_payslips_breakdown_is_a_list
    check (jsonb_typeof(deduction_breakdown) = 'array');

comment on column public.hr_payslips.gross_pay_minor is
  'The gross EARNED in the period: the wage in force, less the part of the month the person was not employed and less approved unpaid leave. A payslip with no days recorded predates proration and was paid the whole wage.';
comment on column public.hr_payslips.full_gross_minor is
  'The wage for a whole month, before proration and unpaid leave. Null on a payslip from before they existed.';
comment on column public.hr_payslips.deduction_breakdown is
  'Every line that was taken or added, with the rule it came from, the base, the rate and the amount. Written once with the payslip: a rule edited later restates nothing.';
comment on column public.hr_payslips.employer_cost_minor is
  'What the employer pays on top of the gross (the employer''s social security and unemployment contributions). Not taken from the net.';

-- The columns of a payslip that are named by its breakdown add up to it. Only
-- when there is a breakdown: a payslip written before rules were rows has none
-- and is held to the one sum it always had, net = gross less deductions.
create function public.hr_payslips_breakdown_adds_up()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  social_security numeric;
  income_tax numeric;
  stamp numeric;
  employer numeric;
begin
  if jsonb_array_length(new.deduction_breakdown) = 0 then
    return new;
  end if;

  select coalesce(sum((line ->> 'amountMinor')::numeric)
                    filter (where line ->> 'code' in ('SGK_EMPLOYEE', 'UNEMPLOYMENT_EMPLOYEE')), 0),
         coalesce(sum((line ->> 'amountMinor')::numeric)
                    filter (where line ->> 'code' = 'INCOME_TAX_BRACKET'), 0),
         coalesce(sum((line ->> 'amountMinor')::numeric)
                    filter (where line ->> 'code' = 'STAMP_TAX'), 0),
         coalesce(sum((line ->> 'amountMinor')::numeric)
                    filter (where line ->> 'code' in ('SGK_EMPLOYER', 'UNEMPLOYMENT_EMPLOYER')), 0)
    into social_security, income_tax, stamp, employer
    from jsonb_array_elements(new.deduction_breakdown) as line;

  if new.social_security_deduction_minor <> social_security
     or new.tax_deduction_minor <> income_tax
     or new.stamp_duty_minor <> stamp
     or new.employer_cost_minor <> employer then
    raise exception 'a payslip''s deductions must equal the lines of its breakdown'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger hr_payslips_breakdown_adds_up_trg
  before insert on public.hr_payslips
  for each row
  execute function public.hr_payslips_breakdown_adds_up();

grant insert (full_gross_minor, calendar_days, employed_days, unpaid_leave_days,
              proration_deduction_minor, unpaid_leave_deduction_minor,
              employer_cost_minor, deduction_breakdown)
  on public.hr_payslips to ranza_app;

-- ---------------------------------------------------------------------------
-- hr_payroll_payouts: how a payslip was paid, as records
-- ---------------------------------------------------------------------------

create table public.hr_payroll_payouts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  payslip_id      uuid not null,
  status          text not null,
  payment_method  text not null,
  bank_reference  text,
  batch_reference text,
  amount_minor    bigint not null,
  currency        char(3) not null,
  paid_at         timestamptz,
  failure_reason  text,
  idempotency_key text not null,
  recorded_by     uuid not null references public.users (id) on delete restrict,
  created_at      timestamptz not null default now(),

  constraint hr_payroll_payouts_payslip_fkey
    foreign key (payslip_id, organization_id)
    references public.hr_payslips (id, organization_id) on delete restrict,
  constraint hr_payroll_payouts_status_check
    check (status in ('pending', 'paid', 'failed')),
  constraint hr_payroll_payouts_method_check
    check (payment_method in ('bank_transfer', 'cash', 'check')),
  constraint hr_payroll_payouts_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint hr_payroll_payouts_amount_check check (amount_minor > 0),
  constraint hr_payroll_payouts_paid_dated
    check ((status = 'paid') = (paid_at is not null)),
  constraint hr_payroll_payouts_failure_explained
    check ((status = 'failed') = (failure_reason is not null)),
  constraint hr_payroll_payouts_reference_check
    check (bank_reference is null or char_length(btrim(bank_reference)) between 1 and 140),
  constraint hr_payroll_payouts_key_check
    check (char_length(idempotency_key) between 8 and 120),
  constraint hr_payroll_payouts_key_unique unique (organization_id, idempotency_key)
);

-- A payslip is paid once. A failure and a retry are other rows; a second
-- payment of the same payslip is refused by the database, not by whoever
-- clicked second.
create unique index hr_payroll_payouts_paid_once_idx
  on public.hr_payroll_payouts (payslip_id) where status = 'paid';

create index hr_payroll_payouts_payslip_idx
  on public.hr_payroll_payouts (payslip_id, created_at desc);

comment on table public.hr_payroll_payouts is
  'Append-only: one row per attempt to pay a payslip, written only by app.record_payslip_payout() (20260916021600). The current state of a payslip is its newest row, by created_at, which the function stamps with the wall clock so two rows in one transaction still have an order. Nothing here moves money; it records that money was moved.';

create function public.hr_payroll_payouts_are_append_only()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'a payout record is never changed or deleted: record the next state as a new one'
    using errcode = '55000';
end;
$$;

create trigger hr_payroll_payouts_are_append_only_trg
  before update or delete on public.hr_payroll_payouts
  for each row
  execute function public.hr_payroll_payouts_are_append_only();

alter table public.hr_payroll_payouts enable row level security;
alter table public.hr_payroll_payouts force row level security;

create policy hr_payroll_payouts_read
  on public.hr_payroll_payouts for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and (app.has_organization_permission(organization_id, 'hr.manage_payroll')
         or app.has_organization_permission(organization_id, 'hr.approve_payroll'))
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
  );

revoke all on public.hr_payroll_payouts from ranza_app;
grant select on public.hr_payroll_payouts to ranza_app;
