-- A payroll run is per currency, an approved run is corrected by a record and
-- never changed, a payslip is paid by a record, and a person clocks in and out
-- (ADR 0079, HP-S1-*).
--
-- Hand-written. 20260916021500 to 20260916021900 belong to the HR payroll
-- production lane.
--
--   1. One regular run per Organization, period and CURRENCY (HR-DEF-04). The
--      key was (Organization, period); it is now a partial unique index over
--      the regular runs, so a reversal and an adjustment of the same period
--      and currency can exist beside the run they correct.
--   2. `run_kind`: regular, reversal or adjustment. A reversal mirrors one
--      approved run with every amount negated, once (unique `reverses_run_id`),
--      and is written only by app.reverse_payroll_run(). An adjustment pays a
--      period again after its run was reversed, and takes the stricter
--      `hr.approve_payroll`. The run they correct is exactly as it was: the
--      lifecycle trigger of 20260916010800 still refuses every change to an
--      approved run, whoever asks (HR-DEF-10).
--   3. Amounts may be negative on a reversal and only there. A flag on the
--      payslip says so, and the CHECK ties the sign to the flag.
--   4. `payroll.reversed`: the outbox event of a reversal. The trigger that
--      emitted `payroll.approved` for any run now chooses by kind, so a
--      reversal is never announced as an approval.
--   5. app.record_payslip_payout(): the only way a row of hr_payroll_payouts
--      exists. Idempotent by key, refuses a second payment of one payslip, and
--      refuses to pay a reversed run.
--   6. hr_time_entries: a person clocks in and out, at most one entry open per
--      employee, and a manager approves within the Property they reach. A
--      person without hr.view clocks in through two definers that find their
--      own employee record, because the directory is not theirs to read.

-- ---------------------------------------------------------------------------
-- Payroll runs
-- ---------------------------------------------------------------------------

alter table public.hr_payroll_runs
  add column run_kind text not null default 'regular',
  add column reverses_run_id uuid,
  add column revises_run_id uuid,
  add column reason text;

alter table public.hr_payroll_runs
  add constraint hr_payroll_runs_kind_check
    check (run_kind in ('regular', 'reversal', 'adjustment')),
  add constraint hr_payroll_runs_reverses_fkey
    foreign key (reverses_run_id, organization_id)
    references public.hr_payroll_runs (id, organization_id) on delete restrict,
  add constraint hr_payroll_runs_revises_fkey
    foreign key (revises_run_id, organization_id)
    references public.hr_payroll_runs (id, organization_id) on delete restrict,
  add constraint hr_payroll_runs_kind_links
    check ((run_kind = 'reversal') = (reverses_run_id is not null)
           and (run_kind = 'adjustment') = (revises_run_id is not null)),
  -- A reversal says why, in words a person wrote. Nothing else carries one.
  add constraint hr_payroll_runs_reversal_explained
    check ((run_kind = 'reversal') = (reason is not null)
           and (reason is null or char_length(btrim(reason)) between 3 and 500)),
  -- A run is never its own correction.
  add constraint hr_payroll_runs_not_self_linked
    check (reverses_run_id is distinct from id and revises_run_id is distinct from id),
  -- Negative totals are for a reversal and only for one.
  drop constraint hr_payroll_runs_totals_check,
  add constraint hr_payroll_runs_totals_check
    check ((run_kind = 'reversal' and total_gross_minor <= 0 and total_net_minor <= 0)
           or (run_kind <> 'reversal' and total_gross_minor >= 0 and total_net_minor >= 0));

-- A run is reversed once; an adjustment follows one reversal once.
create unique index hr_payroll_runs_reversed_once_idx
  on public.hr_payroll_runs (reverses_run_id) where reverses_run_id is not null;
create unique index hr_payroll_runs_revised_once_idx
  on public.hr_payroll_runs (revises_run_id) where revises_run_id is not null;

-- One regular run for an Organization, a period and a currency. An Organization
-- with Properties in two currencies approves two runs for a month, and never
-- adds one to the other.
alter table public.hr_payroll_runs drop constraint hr_payroll_runs_org_period_key;
create unique index hr_payroll_runs_org_period_currency_key
  on public.hr_payroll_runs (organization_id, period, currency)
  where run_kind = 'regular';

comment on column public.hr_payroll_runs.run_kind is
  'regular: the month''s run. reversal: every amount of one approved run, negated, written by app.reverse_payroll_run(). adjustment: pays a period again after its run was reversed.';
comment on column public.hr_payroll_runs.reason is
  'Why a run was reversed, in the words of the person who did it. Never put in an event: it is free text.';

-- A reversal is made of the run it reverses, and an adjustment follows a
-- reversal; both ask a row the caller may not be able to read, so the trigger
-- is a definer (as hr_payslips_lifecycle is) and answers one question.
create function public.hr_payroll_run_correction_is_linked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  source public.hr_payroll_runs%rowtype;
begin
  if new.run_kind = 'reversal' then
    select run.* into source
      from public.hr_payroll_runs as run
     where run.id = new.reverses_run_id
       and run.organization_id = new.organization_id;
    if not found
       or source.status <> 'approved'
       or source.run_kind = 'reversal'
       or source.period <> new.period
       or source.currency <> new.currency then
      raise exception 'a reversal mirrors one approved run, of its own period and currency, that is not itself a reversal'
        using errcode = '23514';
    end if;
  elsif new.run_kind = 'adjustment' then
    select run.* into source
      from public.hr_payroll_runs as run
     where run.id = new.revises_run_id
       and run.organization_id = new.organization_id;
    if not found
       or source.run_kind = 'reversal'
       or source.period <> new.period
       or source.currency <> new.currency
       or not exists (
            select 1 from public.hr_payroll_runs as reversal
             where reversal.reverses_run_id = source.id
               and reversal.status = 'approved') then
      raise exception 'an adjustment follows the reversal of a run of its own period and currency'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger hr_payroll_run_correction_is_linked_trg
  before insert on public.hr_payroll_runs
  for each row
  execute function public.hr_payroll_run_correction_is_linked();

-- payroll.approved for what was approved, payroll.reversed for what undid it.
create or replace function public.hr_payroll_run_emit_outbox()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into outbox.events (organization_id, event_type, payload)
  values (
    new.organization_id,
    case when new.run_kind = 'reversal' then 'payroll.reversed' else 'payroll.approved' end,
    jsonb_build_object(
      'payrollRunId', new.id,
      'organizationId', new.organization_id,
      'period', new.period,
      'currency', new.currency,
      'runKind', new.run_kind,
      'reversesRunId', new.reverses_run_id,
      'revisesRunId', new.revises_run_id,
      'totalGrossMinor', new.total_gross_minor,
      'totalNetMinor', new.total_net_minor,
      'approvedAt', new.approved_at,
      'approvedBy', new.approved_by
    )
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payslips
-- ---------------------------------------------------------------------------

alter table public.hr_payslips
  add column is_reversal boolean not null default false,
  add column reverses_payslip_id uuid;

alter table public.hr_payslips
  add constraint hr_payslips_reverses_fkey
    foreign key (reverses_payslip_id, organization_id)
    references public.hr_payslips (id, organization_id) on delete restrict,
  add constraint hr_payslips_reversal_links
    check (is_reversal = (reverses_payslip_id is not null)),
  drop constraint hr_payslips_amounts_check,
  -- Every amount of a payslip is on one side of zero, and which side is the
  -- flag's. net = gross less deductions (20260916010800) holds either way.
  add constraint hr_payslips_amounts_check
    check ((not is_reversal
            and gross_pay_minor >= 0
            and social_security_deduction_minor >= 0
            and tax_deduction_minor >= 0
            and stamp_duty_minor >= 0
            and net_pay_minor >= 0
            and employer_cost_minor >= 0
            and proration_deduction_minor >= 0
            and unpaid_leave_deduction_minor >= 0)
           or (is_reversal
               and gross_pay_minor <= 0
               and social_security_deduction_minor <= 0
               and tax_deduction_minor <= 0
               and stamp_duty_minor <= 0
               and net_pay_minor <= 0
               and employer_cost_minor <= 0
               and proration_deduction_minor <= 0
               and unpaid_leave_deduction_minor <= 0)),
  -- How the gross was earned: the wage for a month, less the part of it that
  -- was not worked and less unpaid leave. Not asked of a reversal, which
  -- mirrors a payslip that was.
  add constraint hr_payslips_gross_is_earned
    check (is_reversal
           or full_gross_minor is null
           or gross_pay_minor = full_gross_minor
                                - proration_deduction_minor
                                - unpaid_leave_deduction_minor);

create unique index hr_payslips_reversed_once_idx
  on public.hr_payslips (reverses_payslip_id) where reverses_payslip_id is not null;

-- A reversal payslip is its original with every amount negated, and nothing
-- else: the same employee, the same lines, and lines that add up.
create function public.hr_payslips_reversal_mirrors_its_original()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  original public.hr_payslips%rowtype;
begin
  if not new.is_reversal then
    return new;
  end if;

  select payslip.* into original
    from public.hr_payslips as payslip
   where payslip.id = new.reverses_payslip_id
     and payslip.organization_id = new.organization_id;

  if not found
     or original.is_reversal
     or original.employee_id <> new.employee_id
     or new.gross_pay_minor <> -original.gross_pay_minor
     or new.social_security_deduction_minor <> -original.social_security_deduction_minor
     or new.tax_deduction_minor <> -original.tax_deduction_minor
     or new.stamp_duty_minor <> -original.stamp_duty_minor
     or new.net_pay_minor <> -original.net_pay_minor
     or new.employer_cost_minor <> -original.employer_cost_minor then
    raise exception 'a reversal payslip is its original with every amount negated'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger hr_payslips_reversal_mirrors_its_original_trg
  before insert on public.hr_payslips
  for each row
  execute function public.hr_payslips_reversal_mirrors_its_original();

grant insert (full_gross_minor, calendar_days, employed_days, unpaid_leave_days)
  on public.hr_payslips to ranza_app;

-- A run kind and what an adjustment revises are named by the application;
-- a reversal is not: it is written by the definer below.
grant insert (run_kind, revises_run_id) on public.hr_payroll_runs to ranza_app;

-- ---------------------------------------------------------------------------
-- Policies: who opens, approves and fills which run
-- ---------------------------------------------------------------------------

drop policy hr_payroll_runs_insert on public.hr_payroll_runs;
drop policy hr_payroll_runs_update on public.hr_payroll_runs;
drop policy hr_payslips_insert on public.hr_payslips;

-- A regular run is hr.manage's, as it was. An adjustment pays a period again
-- and is the stricter permission's. A reversal is neither's: it matches no row
-- here and only app.reverse_payroll_run() writes one.
create policy hr_payroll_runs_insert
  on public.hr_payroll_runs for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
    and case run_kind
          when 'regular'
            then app.has_organization_permission(organization_id, 'hr.manage')
          when 'adjustment'
            then app.has_organization_permission(organization_id, 'hr.approve_payroll')
          else false
        end
  );

create policy hr_payroll_runs_update
  on public.hr_payroll_runs for update
  to ranza_app
  using (
    status = 'draft'
    and organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
    and case run_kind
          when 'regular'
            then app.has_organization_permission(organization_id, 'hr.manage')
          when 'adjustment'
            then app.has_organization_permission(organization_id, 'hr.approve_payroll')
          else false
        end
  )
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
    and case run_kind
          when 'regular'
            then app.has_organization_permission(organization_id, 'hr.manage')
          when 'adjustment'
            then app.has_organization_permission(organization_id, 'hr.approve_payroll')
          else false
        end
    and (status <> 'approved' or approved_by = app.current_user_id())
  );

create policy hr_payslips_insert
  on public.hr_payslips for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and (app.has_organization_permission(organization_id, 'hr.manage')
         or app.has_organization_permission(organization_id, 'hr.approve_payroll'))
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
    and not is_reversal
  );

-- ---------------------------------------------------------------------------
-- app.reverse_payroll_run
-- ---------------------------------------------------------------------------

-- Writes a run, its payslips and a record in one statement of intent, so the
-- run it reverses is never touched and a half-written reversal cannot exist.
-- A definer because the payslips of a reversal are written into a run that is
-- opened already knowing what it mirrors, and because nothing the application
-- role holds may write a reversal at all.
create function app.reverse_payroll_run(p_run_id uuid, p_reason text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  original public.hr_payroll_runs%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  reversal_id uuid;
  paid_count bigint;
begin
  select run.* into original
    from public.hr_payroll_runs as run
   where run.id = p_run_id;

  if not found
     or app.current_user_id() is null
     or original.organization_id not in (select app.accessible_organization_ids())
     or not app.has_organization_wide_reach(original.organization_id)
     or not app.has_organization_permission(original.organization_id, 'hr.approve_payroll')
     or not app.can_use_capability_in_organization(
              original.organization_id, 'human_resources', 'staff_administration') then
    raise exception 'that payroll run cannot be reversed'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZH01';
  end if;

  -- The Organization's payroll lock, as approving takes it, so a reversal and an
  -- approval of the same Organization are one after the other.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('hr_payroll:' || original.organization_id::text, 0));

  -- Read again under the lock: another reversal may have won.
  select run.* into original
    from public.hr_payroll_runs as run
   where run.id = p_run_id
     for update;

  if original.status <> 'approved' or original.run_kind = 'reversal' then
    raise exception 'only an approved run that is not itself a reversal can be reversed'
      using errcode = 'RZH02';
  end if;
  if exists (select 1 from public.hr_payroll_runs as run where run.reverses_run_id = original.id) then
    raise exception 'that payroll run has already been reversed'
      using errcode = 'RZH03';
  end if;

  insert into public.hr_payroll_runs
    (organization_id, period, currency, total_gross_minor, total_net_minor,
     run_kind, reverses_run_id, reason)
  values
    (original.organization_id, original.period, original.currency,
     -original.total_gross_minor, -original.total_net_minor,
     'reversal', original.id, explanation)
  returning id into reversal_id;

  insert into public.hr_payslips
    (organization_id, payroll_run_id, employee_id, gross_pay_minor,
     social_security_deduction_minor, tax_deduction_minor, stamp_duty_minor,
     net_pay_minor, iban, full_gross_minor, calendar_days, employed_days,
     unpaid_leave_days, proration_deduction_minor, unpaid_leave_deduction_minor,
     employer_cost_minor, deduction_breakdown, is_reversal, reverses_payslip_id)
  select payslip.organization_id, reversal_id, payslip.employee_id,
         -payslip.gross_pay_minor, -payslip.social_security_deduction_minor,
         -payslip.tax_deduction_minor, -payslip.stamp_duty_minor,
         -payslip.net_pay_minor, payslip.iban, payslip.full_gross_minor,
         payslip.calendar_days, payslip.employed_days, payslip.unpaid_leave_days,
         -payslip.proration_deduction_minor, -payslip.unpaid_leave_deduction_minor,
         -payslip.employer_cost_minor,
         coalesce((select pg_catalog.jsonb_agg(
                            line || pg_catalog.jsonb_build_object(
                              'amountMinor', -((line ->> 'amountMinor')::bigint))
                            order by ordinality)
                     from pg_catalog.jsonb_array_elements(payslip.deduction_breakdown)
                            with ordinality as lines(line, ordinality)),
                  '[]'::jsonb),
         true, payslip.id
    from public.hr_payslips as payslip
   where payslip.payroll_run_id = original.id
     and not payslip.is_reversal;

  update public.hr_payroll_runs as run
     set status = 'approved',
         approved_at = pg_catalog.now(),
         approved_by = app.current_user_id(),
         updated_at = pg_catalog.now()
   where run.id = reversal_id;

  select pg_catalog.count(distinct payout.payslip_id) into paid_count
    from public.hr_payroll_payouts as payout
    join public.hr_payslips as payslip
      on payslip.id = payout.payslip_id
   where payslip.payroll_run_id = original.id
     and payout.status = 'paid';

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    original.organization_id, app.current_user_id(), 'payroll.reversed',
    'payroll_run', original.id, explanation,
    pg_catalog.jsonb_build_object(
      'reversalRunId', reversal_id,
      'period', original.period,
      'currency', original.currency,
      'totalGrossMinor', original.total_gross_minor,
      'totalNetMinor', original.total_net_minor,
      'payslipsAlreadyPaid', paid_count
    )
  );

  return reversal_id;
end;
$$;

comment on function app.reverse_payroll_run(uuid, text) is
  'Reverses one approved payroll run by writing a mirror run with every amount negated and a record of who and why, for a caller holding hr.approve_payroll across the Organization. The run it reverses is not touched.';

revoke execute on function app.reverse_payroll_run(uuid, text) from public;
grant execute on function app.reverse_payroll_run(uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.record_payslip_payout
-- ---------------------------------------------------------------------------

create function app.record_payslip_payout(
  p_payslip_id uuid,
  p_status text,
  p_payment_method text,
  p_idempotency_key text,
  p_bank_reference text default null,
  p_paid_at timestamptz default null,
  p_failure_reason text default null,
  p_batch_reference text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  slip public.hr_payslips%rowtype;
  run public.hr_payroll_runs%rowtype;
  earlier public.hr_payroll_payouts%rowtype;
  latest_status text;
  payout_id uuid;
  reference text := nullif(pg_catalog.btrim(coalesce(p_bank_reference, '')), '');
  failure text := nullif(pg_catalog.btrim(coalesce(p_failure_reason, '')), '');
  batch text := nullif(pg_catalog.btrim(coalesce(p_batch_reference, '')), '');
begin
  select payslip.* into slip
    from public.hr_payslips as payslip
   where payslip.id = p_payslip_id;

  if not found
     or app.current_user_id() is null
     or slip.organization_id not in (select app.accessible_organization_ids())
     or not app.has_organization_wide_reach(slip.organization_id)
     or not (app.has_organization_permission(slip.organization_id, 'hr.manage_payroll')
             or app.has_organization_permission(slip.organization_id, 'hr.approve_payroll'))
     or not app.can_use_capability_in_organization(
              slip.organization_id, 'human_resources', 'staff_administration') then
    raise exception 'that payout cannot be recorded'
      using errcode = '42501';
  end if;

  if p_idempotency_key is null
     or pg_catalog.char_length(p_idempotency_key) not between 8 and 120 then
    raise exception 'a payout carries an idempotency key of 8 to 120 characters'
      using errcode = 'RZH20';
  end if;
  if p_status not in ('pending', 'paid', 'failed')
     or p_payment_method not in ('bank_transfer', 'cash', 'check') then
    raise exception 'a payout is pending, paid or failed, by bank transfer, cash or check'
      using errcode = 'RZH21';
  end if;
  if (p_status = 'failed') <> (failure is not null) then
    raise exception 'a failed payout says why, and nothing else does'
      using errcode = 'RZH22';
  end if;

  -- The same key is the same request, once: it answers with what it wrote.
  select payout.* into earlier
    from public.hr_payroll_payouts as payout
   where payout.organization_id = slip.organization_id
     and payout.idempotency_key = p_idempotency_key;
  if found then
    if earlier.payslip_id <> slip.id
       or earlier.status <> p_status
       or earlier.payment_method <> p_payment_method then
      raise exception 'that idempotency key was used for a different payout'
        using errcode = 'RZH23';
    end if;
    return earlier.id;
  end if;

  select payroll.* into run
    from public.hr_payroll_runs as payroll
   where payroll.id = slip.payroll_run_id;

  if slip.is_reversal or run.run_kind = 'reversal' or slip.net_pay_minor <= 0 then
    raise exception 'only a payslip that owes the person money is paid'
      using errcode = 'RZH24';
  end if;
  if run.status <> 'approved' then
    raise exception 'a payslip is paid once its run is approved'
      using errcode = 'RZH24';
  end if;
  if exists (select 1 from public.hr_payroll_runs as reversal
              where reversal.reverses_run_id = run.id) then
    raise exception 'a reversed run is not paid'
      using errcode = 'RZH25';
  end if;

  select payout.status into latest_status
    from public.hr_payroll_payouts as payout
   where payout.payslip_id = slip.id
   order by payout.created_at desc, payout.id desc
   limit 1;

  if latest_status = 'paid' then
    raise exception 'that payslip has already been paid'
      using errcode = 'RZH26';
  end if;
  if (p_status = 'pending' and latest_status = 'pending')
     or (p_status = 'failed' and latest_status is distinct from 'pending') then
    raise exception 'a payout is pending once, and only a pending one fails'
      using errcode = 'RZH27';
  end if;
  if p_status = 'paid' and p_paid_at is not null
     and p_paid_at > pg_catalog.clock_timestamp() + interval '5 minutes' then
    raise exception 'a payment is dated when it happened, not ahead of it'
      using errcode = 'RZH28';
  end if;

  begin
    insert into public.hr_payroll_payouts
      (organization_id, payslip_id, status, payment_method, bank_reference,
       batch_reference, amount_minor, currency, paid_at, failure_reason,
       idempotency_key, recorded_by, created_at)
    values
      (slip.organization_id, slip.id, p_status, p_payment_method, reference,
       batch, slip.net_pay_minor, run.currency,
       case when p_status = 'paid' then coalesce(p_paid_at, pg_catalog.clock_timestamp()) end,
       failure, p_idempotency_key, app.current_user_id(),
       pg_catalog.clock_timestamp())
    returning id into payout_id;
  exception when unique_violation then
    -- Either the key was taken between the read and the write, which is the
    -- same request twice, or the payslip was paid between them.
    select payout.* into earlier
      from public.hr_payroll_payouts as payout
     where payout.organization_id = slip.organization_id
       and payout.idempotency_key = p_idempotency_key;
    if found and earlier.payslip_id = slip.id and earlier.status = p_status then
      return earlier.id;
    end if;
    raise exception 'that payslip has already been paid'
      using errcode = 'RZH26';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    slip.organization_id, app.current_user_id(),
    'payroll_payout.' || p_status, 'payslip', slip.id,
    pg_catalog.jsonb_build_object(
      'payoutId', payout_id,
      'method', p_payment_method,
      'amountMinor', slip.net_pay_minor,
      'currency', run.currency
    )
  );

  return payout_id;
end;
$$;

comment on function app.record_payslip_payout(uuid, text, text, text, text, timestamptz, text, text) is
  'Records an attempt to pay one payslip: pending, paid or failed, by bank transfer, cash or check. Idempotent by key; a payslip is paid once; a reversed run is not paid. For a caller holding hr.manage_payroll or hr.approve_payroll across the Organization. Moves no money.';

revoke execute on function app.record_payslip_payout(uuid, text, text, text, text, timestamptz, text, text) from public;
grant execute on function app.record_payslip_payout(uuid, text, text, text, text, timestamptz, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- hr_time_entries
-- ---------------------------------------------------------------------------

create table public.hr_time_entries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  property_id     uuid not null,
  employee_id     uuid not null,
  user_id         uuid references public.users (id) on delete set null,
  clock_in_at     timestamptz not null,
  clock_out_at    timestamptz,
  break_minutes   integer not null default 0,
  source          text not null default 'self',
  recorded_by     uuid not null references public.users (id) on delete restrict,
  approved_by     uuid references public.users (id) on delete restrict,
  approved_at     timestamptz,
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint hr_time_entries_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict,
  constraint hr_time_entries_employee_fkey
    foreign key (employee_id, organization_id)
    references public.hr_employees (id, organization_id) on delete restrict,
  constraint hr_time_entries_source_check check (source in ('self', 'manager')),
  constraint hr_time_entries_span_check
    check (clock_out_at is null or clock_out_at > clock_in_at),
  constraint hr_time_entries_break_check
    check (break_minutes >= 0
           and (clock_out_at is null
                or break_minutes <= extract(epoch from clock_out_at - clock_in_at) / 60)),
  constraint hr_time_entries_approval_check
    check ((approved_by is null) = (approved_at is null)
           and (approved_at is null or clock_out_at is not null)),
  constraint hr_time_entries_note_check
    check (note is null or char_length(btrim(note)) between 1 and 500)
);

-- At most one entry open per employee: two devices, a double click and a
-- retry are one clock-in and a refusal, from the database.
create unique index hr_time_entries_one_open_idx
  on public.hr_time_entries (employee_id) where clock_out_at is null;

create index hr_time_entries_property_day_idx
  on public.hr_time_entries (organization_id, property_id, clock_in_at desc);
create index hr_time_entries_user_idx
  on public.hr_time_entries (user_id, clock_in_at desc);

comment on table public.hr_time_entries is
  'Hours worked: a clock-in and, once the person leaves, a clock-out, with a break. A person clocks themselves in through app.hr_clock_in(); a manager may record or correct an entry within the Property they reach and approves it. An approved entry never changes.';

create function public.hr_time_entries_follow_their_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a time entry is never deleted: correct it, or record a note'
      using errcode = '55000';
  end if;

  if tg_op = 'INSERT' then
    if new.approved_at is not null then
      raise exception 'an entry is approved after it is recorded'
        using errcode = '55000';
    end if;
    return new;
  end if;

  if old.approved_at is not null then
    raise exception 'an approved time entry cannot be changed'
      using errcode = '55000';
  end if;
  if new.employee_id <> old.employee_id
     or new.property_id <> old.property_id
     or new.clock_in_at <> old.clock_in_at
     or new.source <> old.source then
    raise exception 'whose entry it is, where and when it began do not change'
      using errcode = '55000';
  end if;
  if old.clock_out_at is not null and new.clock_out_at is distinct from old.clock_out_at
     and new.approved_at is not null then
    raise exception 'an entry is corrected, then approved'
      using errcode = '55000';
  end if;
  -- Somebody does not approve their own hours.
  if new.approved_at is not null and new.approved_by = new.user_id then
    raise exception 'nobody approves their own hours'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger hr_time_entries_follow_their_rules_trg
  before insert or update or delete on public.hr_time_entries
  for each row
  execute function public.hr_time_entries_follow_their_rules();

alter table public.hr_time_entries enable row level security;
alter table public.hr_time_entries force row level security;

-- A person reads their own hours; a manager reads the hours of the Property
-- they reach.
create policy hr_time_entries_read_own
  on public.hr_time_entries for select
  to ranza_app
  using (
    user_id = app.current_user_id()
    and organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability_in_organization(
          organization_id, 'human_resources', 'staff_administration')
  );

create policy hr_time_entries_read_property
  on public.hr_time_entries for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_permission(organization_id, 'hr.view')
    and app.can_use_capability(
          property_id, 'human_resources', 'staff_administration')
  );

-- A manager records an entry for somebody still employed, as themselves.
create policy hr_time_entries_insert_manager
  on public.hr_time_entries for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_permission(organization_id, 'hr.manage')
    and app.can_use_capability(
          property_id, 'human_resources', 'staff_administration')
    and app.hr_employee_is_manageable(employee_id)
    and source = 'manager'
    and recorded_by = app.current_user_id()
  );

-- A manager corrects a closing time and a break, and approves, naming
-- themselves. The grant below is what keeps every other column out of reach.
create policy hr_time_entries_update_manager
  on public.hr_time_entries for update
  to ranza_app
  using (
    approved_at is null
    and organization_id in (select app.accessible_organization_ids())
    and app.has_organization_permission(organization_id, 'hr.manage')
    and app.can_use_capability(
          property_id, 'human_resources', 'staff_administration')
  )
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_permission(organization_id, 'hr.manage')
    and app.can_use_capability(
          property_id, 'human_resources', 'staff_administration')
    and (approved_by is null or approved_by = app.current_user_id())
  );

revoke all on public.hr_time_entries from ranza_app;
grant select on public.hr_time_entries to ranza_app;
grant insert (id, organization_id, property_id, employee_id, user_id, clock_in_at,
              clock_out_at, break_minutes, source, recorded_by, note, created_at,
              updated_at)
  on public.hr_time_entries to ranza_app;
grant update (clock_out_at, break_minutes, note, approved_by, approved_at, updated_at)
  on public.hr_time_entries to ranza_app;

-- ---------------------------------------------------------------------------
-- app.hr_clock_in / app.hr_clock_out
-- ---------------------------------------------------------------------------

-- A person clocks themselves in and out. The employee directory is not theirs
-- to read (it takes hr.view), so these two find the employee record that is
-- linked to their login, and write one entry for it, and nothing for anybody
-- else. The time is the database's wall clock, not the device's, and not the
-- transaction's: a clock that read the time its transaction began would give a
-- long request the minute it started.
create function app.hr_clock_in(p_organization_id uuid default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  employee public.hr_employees%rowtype;
  matches integer;
  entry_id uuid;
begin
  if app.current_user_id() is null then
    raise exception 'sign in to clock in'
      using errcode = '42501';
  end if;

  select pg_catalog.count(*) into matches
    from public.hr_employees as candidate
   where candidate.user_id = app.current_user_id()
     and candidate.status = 'active'
     and candidate.organization_id in (select app.accessible_organization_ids())
     and (p_organization_id is null or candidate.organization_id = p_organization_id);

  if matches = 0 then
    raise exception 'no employee record is linked to you'
      using errcode = '42501';
  end if;
  if matches > 1 then
    raise exception 'you are employed in more than one Organization: say which'
      using errcode = 'RZH30';
  end if;

  select candidate.* into employee
    from public.hr_employees as candidate
   where candidate.user_id = app.current_user_id()
     and candidate.status = 'active'
     and candidate.organization_id in (select app.accessible_organization_ids())
     and (p_organization_id is null or candidate.organization_id = p_organization_id);

  if employee.property_id is null then
    raise exception 'your employee record has no Property to clock in at'
      using errcode = 'RZH31';
  end if;
  if not app.can_use_capability(
           employee.property_id, 'human_resources', 'staff_administration') then
    raise exception 'the time clock is not available to you'
      using errcode = '42501';
  end if;

  begin
    insert into public.hr_time_entries
      (organization_id, property_id, employee_id, user_id, clock_in_at, source,
       recorded_by)
    values
      (employee.organization_id, employee.property_id, employee.id,
       app.current_user_id(), pg_catalog.clock_timestamp(), 'self', app.current_user_id())
    returning id into entry_id;
  exception when unique_violation then
    raise exception 'you are already clocked in'
      using errcode = 'RZH32';
  end;
  return entry_id;
end;
$$;

comment on function app.hr_clock_in(uuid) is
  'Opens one time entry for the employee record linked to the acting login, at the database''s own wall-clock time. One entry may be open per employee.';

revoke execute on function app.hr_clock_in(uuid) from public;
grant execute on function app.hr_clock_in(uuid) to ranza_app;

create function app.hr_clock_out(
  p_break_minutes integer default 0,
  p_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  entry public.hr_time_entries%rowtype;
  note_text text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
begin
  if app.current_user_id() is null then
    raise exception 'sign in to clock out'
      using errcode = '42501';
  end if;

  select open_entry.* into entry
    from public.hr_time_entries as open_entry
   where open_entry.user_id = app.current_user_id()
     and open_entry.clock_out_at is null
     and open_entry.source = 'self'
     and open_entry.organization_id in (select app.accessible_organization_ids())
   for update;

  if not found then
    raise exception 'you are not clocked in'
      using errcode = 'RZH33';
  end if;

  if p_break_minutes is null or p_break_minutes < 0
     or p_break_minutes > pg_catalog.floor(
          extract(epoch from pg_catalog.clock_timestamp() - entry.clock_in_at) / 60) then
    raise exception 'a break is no more than the time you were clocked in'
      using errcode = 'RZH34';
  end if;
  if note_text is not null and pg_catalog.char_length(note_text) > 500 then
    raise exception 'a note is at most 500 characters'
      using errcode = 'RZH35';
  end if;

  update public.hr_time_entries as closing
     set clock_out_at = pg_catalog.clock_timestamp(),
         break_minutes = p_break_minutes,
         note = coalesce(note_text, closing.note),
         updated_at = pg_catalog.clock_timestamp()
   where closing.id = entry.id;

  return entry.id;
end;
$$;

comment on function app.hr_clock_out(integer, text) is
  'Closes the acting login''s open time entry at the database''s own wall-clock time, with a break no longer than the entry.';

revoke execute on function app.hr_clock_out(integer, text) from public;
grant execute on function app.hr_clock_out(integer, text) to ranza_app;
