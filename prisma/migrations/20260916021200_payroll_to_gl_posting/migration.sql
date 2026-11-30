-- An approved payroll run is posted to the general ledger (blueprint 5.10,
-- 5.11, ADR 0078).
--
-- Hand-written. 20260916021000 to 20260916021400 belong to the accounting
-- completeness lane.
--
-- 20260916010800 made an approved run final and emits `payroll.approved` when
-- it is approved. Nothing consumed it: payroll was paid and never booked. This
-- is the consumer's one database act, written like app.post_folio_line_to_ledger()
-- (ADR 0027, ADR 0042) and for the same reasons:
--
--   * It is the worker's alone. It names worker_organization_id() before
--     anything else and EXECUTE is granted to ranza_worker and nobody else.
--   * It derives every amount from rows nothing can rewrite: the run (final once
--     approved) and its payslips (final once written). The event's payload is
--     only a pointer. A forged `payroll.approved` event can at worst name a real,
--     approved run of the worker's own Organization, and posting that run early
--     is the entry it owes anyway.
--   * It is idempotent on ('payroll_run', run id): a redelivery, or a rival
--     worker, gets the entry that exists.
--   * It is loud. Every refusal is a raise the dispatcher records and retries;
--     a quiet return would mark the event delivered with the books a run short.
--
-- The entry, per run, in the run's currency:
--
--   Dr 5100 Salaries and Wages Expense                      gross pay
--     Cr 2100 Salaries Payable                              net pay
--     Cr 2110 Statutory Payroll Taxes and Social Security
--             Payable                                       gross less net
--
-- gross less net is the three withholdings the payslip itself is constrained to
-- (social security, tax and stamp duty), so the entry balances by the payslip's
-- own check constraint, not by this function's arithmetic. A line of zero is not
-- written (a ledger line is positive), and a run that pays nothing posts
-- nothing and says so.
--
-- It is dated on the last day of the period the run pays, not the day it was
-- approved: the expense belongs to the month worked. A period approved after
-- its month closed lands, through the period lock, on the first open day and
-- keeps the date it asked for (20260916021000), so approving payroll never
-- fails for a month the books have already shut.

create function app.post_payroll_run_to_ledger(p_payroll_run_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  run record;
  payslip_count bigint;
  gross bigint;
  net bigint;
  withheld bigint;
  expense_account uuid;
  net_account uuid;
  withheld_account uuid;
  entry_id uuid;
begin
  if acting_organization is null then
    raise exception 'posting payroll to the ledger requires a worker context'
      using errcode = '42501';
  end if;

  select r.id, r.organization_id, r.period, r.status, r.currency,
         r.total_gross_minor, r.total_net_minor
    into run
    from public.hr_payroll_runs as r
   where r.id = p_payroll_run_id;

  if not found then
    raise exception 'there is no payroll run %', p_payroll_run_id
      using errcode = 'P0002';
  end if;

  if run.organization_id <> acting_organization then
    raise exception 'that payroll run belongs to another Organization'
      using errcode = '42501';
  end if;

  if run.status <> 'approved' then
    raise exception 'payroll run % is %, and only an approved run is posted', run.id, run.status
      using errcode = '55000';
  end if;

  select count(*), coalesce(sum(payslip.gross_pay_minor), 0),
         coalesce(sum(payslip.net_pay_minor), 0)
    into payslip_count, gross, net
    from public.hr_payslips as payslip
   where payslip.payroll_run_id = run.id
     and payslip.organization_id = acting_organization;

  if gross <> run.total_gross_minor or net <> run.total_net_minor then
    raise exception 'payroll run % totals disagree with its payslips', run.id
      using errcode = '23514';
  end if;

  withheld := gross - net;
  if withheld < 0 then
    raise exception 'payroll run % pays out more than it costs', run.id
      using errcode = '23514';
  end if;

  if gross = 0 then
    return null;
  end if;

  perform finance.ensure_default_accounts(acting_organization);
  expense_account := finance.account_id_by_code(acting_organization, '5100', 'expense');
  net_account := finance.account_id_by_code(acting_organization, '2100', 'liability');
  withheld_account := finance.account_id_by_code(acting_organization, '2110', 'liability');

  if expense_account is null or net_account is null or withheld_account is null then
    raise exception 'a payroll account is missing or inactive for this Organization'
      using errcode = '22023';
  end if;

  insert into finance.journal_entries
    (organization_id, entry_date, currency, description, source_type, source_id)
  values (
    acting_organization,
    (to_date(run.period || '-01', 'YYYY-MM-DD') + interval '1 month' - interval '1 day')::date,
    run.currency,
    'Payroll ' || run.period,
    'payroll_run',
    run.id
  )
  on conflict (organization_id, source_type, source_id) do nothing
  returning id into entry_id;

  if entry_id is null then
    select entry.id into entry_id
      from finance.journal_entries as entry
     where entry.organization_id = acting_organization
       and entry.source_type = 'payroll_run'
       and entry.source_id = run.id;
    return entry_id;
  end if;

  insert into finance.journal_lines
    (organization_id, journal_entry_id, account_id, direction, amount_minor,
     description, line_number)
  select acting_organization, entry_id, posting.account_id, posting.direction,
         posting.amount_minor, posting.description, posting.line_number
    from (values
      (expense_account, 'debit',  gross,    'Gross pay',                          1),
      (net_account,     'credit', net,      'Net pay owed to staff',              2),
      (withheld_account,'credit', withheld, 'Withheld taxes and social security', 3)
    ) as posting (account_id, direction, amount_minor, description, line_number)
   where posting.amount_minor > 0;

  return entry_id;
end;
$$;

comment on function app.post_payroll_run_to_ledger(uuid) is
  'Posts the journal entry an approved payroll run owes (Dr wages expense for the gross, Cr salaries payable for the net, Cr statutory payable for the withholdings), derived from the run and its payslips and never from the event. Idempotent on the run. The worker alone may execute it (ADR 0027, ADR 0078).';

revoke execute on function app.post_payroll_run_to_ledger(uuid)
  from public, ranza_app, ranza_auth;
grant execute on function app.post_payroll_run_to_ledger(uuid) to ranza_worker;
