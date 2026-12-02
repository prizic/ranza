-- A reversed payroll run reaches the general ledger (ADR 0079, ADR 0078,
-- HP-S1-85).
--
-- 20260916021200 posts an approved run: wages expense for the gross, salaries
-- payable for the net, statutory payable for the withholdings. 20260916021600
-- lets an approved run be reversed by a second run, of kind reversal, and emits
-- `payroll.reversed` for it. Nothing consumed that event, so the books kept the
-- reversed wages, and the adjustment that pays the month again then booked it a
-- second time: the month's expense and its liabilities stood at twice what was
-- owed.
--
-- This function is the consumer's one call. It posts no figures of its own: it
-- takes the entry the original run produced and has the finance module write its
-- exact mirror (finance.post_mirror_entry, the same one a person's reversal
-- uses), so a reversal here and a reversal there are one mechanism, an entry is
-- reversed at most once, and a mirror is never reversed. The mirror is named by
-- the reversal run, so the books say which run undid which.
--
--   * Idempotent on the reversal run: a redelivery returns the entry it made.
--   * Cooperative: if somebody already reversed the original entry by hand
--     (app.reverse_journal_entry), that mirror is the answer and a second is not
--     written, because the unique index would refuse it.
--   * Waits for the original: a reversal that is delivered before the run it
--     reverses has been posted raises, so the dispatcher retries instead of
--     losing the reversal. An original that owed nothing (zero gross) posted no
--     entry and has nothing to undo; the answer is null.
--   * Dated on the original's date, as the run was: the expense belongs to the
--     month worked, and the period lock moves a posting to a closed month onto
--     the first open day without changing the date it asked for.
--   * Worker only, and it asks which Organization first (ADR 0027).
--
-- 20260916021200 is not edited: it has been applied to a database.

create function app.post_payroll_reversal_to_ledger(p_reversal_run_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  reversal record;
  original record;
  original_entry record;
  existing_mirror uuid;
  mirror_id uuid;
begin
  if acting_organization is null then
    raise exception 'posting a payroll reversal to the ledger requires a worker context'
      using errcode = '42501';
  end if;

  select r.id, r.organization_id, r.period, r.status, r.run_kind, r.reverses_run_id
    into reversal
    from public.hr_payroll_runs as r
   where r.id = p_reversal_run_id;

  if not found then
    raise exception 'there is no payroll run %', p_reversal_run_id
      using errcode = 'P0002';
  end if;

  if reversal.organization_id <> acting_organization then
    raise exception 'that payroll run belongs to another Organization'
      using errcode = '42501';
  end if;

  if reversal.run_kind <> 'reversal' or reversal.status <> 'approved' then
    raise exception 'payroll run % is not an approved reversal', reversal.id
      using errcode = '55000';
  end if;

  select entry.id into mirror_id
    from finance.journal_entries as entry
   where entry.organization_id = acting_organization
     and entry.source_type = 'payroll_run'
     and entry.source_id = reversal.id;

  if mirror_id is not null then
    return mirror_id;
  end if;

  select r.id, r.total_gross_minor
    into original
    from public.hr_payroll_runs as r
   where r.id = reversal.reverses_run_id
     and r.organization_id = acting_organization;

  if original.total_gross_minor = 0 then
    return null;
  end if;

  select entry.id, entry.entry_date
    into original_entry
    from finance.journal_entries as entry
   where entry.organization_id = acting_organization
     and entry.source_type = 'payroll_run'
     and entry.source_id = original.id;

  if not found then
    raise exception 'payroll run % is not in the ledger yet, so its reversal cannot be posted', original.id
      using errcode = '55000';
  end if;

  select entry.id into existing_mirror
    from finance.journal_entries as entry
   where entry.organization_id = acting_organization
     and entry.reverses_entry_id = original_entry.id;

  if existing_mirror is not null then
    return existing_mirror;
  end if;

  return finance.post_mirror_entry(
    original_entry.id,
    'payroll_run',
    reversal.id,
    original_entry.entry_date,
    'Payroll ' || reversal.period || ' reversed',
    null
  );
end;
$$;

comment on function app.post_payroll_reversal_to_ledger(uuid) is
  'Posts the exact mirror of the entry an approved payroll run made, for the reversal run that undid it, derived from the runs and never from the event. Idempotent on the reversal; leaves an entry somebody already reversed by hand alone; raises until the original is in the ledger. The worker alone may execute it (ADR 0027, ADR 0078, ADR 0079).';

revoke execute on function app.post_payroll_reversal_to_ledger(uuid)
  from public, ranza_app, ranza_auth;
grant execute on function app.post_payroll_reversal_to_ledger(uuid) to ranza_worker;
