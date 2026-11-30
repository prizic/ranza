-- Accounting periods, a controlled period close, reversal pairing and manual
-- adjusting entries (blueprint 5.10, ADR 0078).
--
-- Hand-written. 20260916021000 to 20260916021400 belong to the accounting
-- completeness lane.
--
-- 20260916010600 closed the books to every writer but one worker function. That
-- left an accountant with a ledger they can read and cannot correct: no way to
-- say "March is final", no way to undo an entry except by editing history, and
-- no way to post an adjustment. Three things are added, and each is the rule the
-- ledger already has applied to a place it had not reached.
--
--   1. A period is a span of dates an Organization closes. A closed period
--      refuses new entries dated inside it (RZA01). A posting the WORKER makes
--      for a date that has since closed is not refused: it is dated on the day
--      after the closed span and keeps the date it asked for, because a
--      refusal would leave a Folio line, a deposit or an approved payroll run
--      dead in the outbox and the books missing a fact that already happened.
--   2. Corrections are paired entries. An entry is reversed by a second entry
--      that swaps every line's direction and names the first through
--      reverses_entry_id; a unique index makes "reversed at most once" a fact
--      of the database. Nothing in the ledger is ever updated or deleted.
--   3. A person may post an adjusting entry, and may close and reopen a period,
--      only through definers that ask the same four questions the read policies
--      ask, plus the new permission, and that write the audit record in the
--      same transaction.
--
-- The refusals have their own SQLSTATEs, so that a screen can tell "no" from
-- "something broke" without reading a message:
--
--   RZA01  an entry dated inside a closed period
--   RZA02  an input the function will not take (a reason, a date, an amount,
--          a currency, a span that overlaps another period)
--   RZA03  an entry that cannot be reversed from the ledger
--   RZA04  already done: reversed, voided, or a repeated key with other content
--   RZA05  a period or document in the wrong state for this
--   RZA06  more than is outstanding
--   RZA07  an entry whose debits and credits differ

-- ---------------------------------------------------------------------------
-- The permission
-- ---------------------------------------------------------------------------

-- First, because staff_roles_permissions_are_known refuses a key the catalogue
-- does not hold (20260916002300). Under billing_folios for the reason
-- finance.view_ledger is: there is no accounting Entitlement yet.
insert into public.staff_permissions (key, module_key)
values ('finance.manage_accounting', 'billing_folios')
on conflict (key) do nothing;

-- Owner and Finance only. Not Manager: a manager reads the books
-- (finance.view_ledger) and runs the property, and closing a period or posting
-- an adjustment is the accountant's act. Appended, as 20260916010600 does, and
-- not given to a custom role: an Organization composes it in on purpose.
update public.staff_roles
   set permissions = array_append(permissions, 'finance.manage_accounting'),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'finance')
   and not ('finance.manage_accounting' = any (permissions));

do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'finance')
         and 'finance.manage_accounting' = any (permissions)) <> 2 then
    raise exception 'finance.manage_accounting did not reach the shipped owner and finance roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key not in ('owner', 'finance')
                and 'finance.manage_accounting' = any (permissions)) then
    raise exception 'finance.manage_accounting reached a shipped role that must not keep the books';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The chart of accounts the new postings need
-- ---------------------------------------------------------------------------

-- Based on the ten accounts 20260916018000 and 20260916018100 left, not on the
-- seed 20260916010300 wrote. Six are added:
--   2000 Accounts Payable                 what a bill owes a supplier
--   2100 Salaries Payable                 the net pay a payroll run owes staff
--   2110 Statutory Payroll Taxes and Social Security Payable
--                                         what a payroll run withheld
--   3000 Owner Equity                     opening balances and capital
--   5000 General Expenses                 the default home of a supplier bill
--   5100 Salaries and Wages Expense       the gross pay of a payroll run
create or replace function finance.ensure_default_accounts(p_organization_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into finance.accounts (organization_id, code, name, type, normal_balance)
  values
    (p_organization_id, '1000', 'Cash on Hand', 'asset', 'debit'),
    (p_organization_id, '1010', 'Bank Account', 'asset', 'debit'),
    (p_organization_id, '1020', 'Payment Card Clearing', 'asset', 'debit'),
    (p_organization_id, '1200', 'Accounts Receivable', 'asset', 'debit'),
    (p_organization_id, '1250', 'Folio Transfer Clearing', 'asset', 'debit'),
    (p_organization_id, '2000', 'Accounts Payable', 'liability', 'credit'),
    (p_organization_id, '2100', 'Salaries Payable', 'liability', 'credit'),
    (p_organization_id, '2110', 'Statutory Payroll Taxes and Social Security Payable', 'liability', 'credit'),
    (p_organization_id, '2200', 'Tax Payable', 'liability', 'credit'),
    (p_organization_id, '2300', 'Guest Deposits Held', 'liability', 'credit'),
    (p_organization_id, '3000', 'Owner Equity', 'equity', 'credit'),
    (p_organization_id, '4000', 'Accommodation Revenue', 'revenue', 'credit'),
    (p_organization_id, '4100', 'Other Revenue', 'revenue', 'credit'),
    (p_organization_id, '4900', 'Discounts and Allowances', 'revenue', 'debit'),
    (p_organization_id, '5000', 'General Expenses', 'expense', 'debit'),
    (p_organization_id, '5100', 'Salaries and Wages Expense', 'expense', 'debit')
  on conflict (organization_id, code) do nothing;
end;
$$;

-- Every Organization that already keeps books gets the new accounts now, so the
-- statements and the screens never meet a chart that lacks them. An
-- Organization with no ledger yet is seeded on its first posting, as before.
-- Run as the migrating role: the tables are FORCE row level security and that
-- role bypasses it, as 20260916010600 notes of staff_roles.
select finance.ensure_default_accounts(organization.organization_id)
  from (select distinct account.organization_id from finance.accounts as account) as organization;

-- ---------------------------------------------------------------------------
-- Accounting periods
-- ---------------------------------------------------------------------------

create table finance.accounting_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  code text not null check (code ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$'),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_at timestamptz,
  closed_by uuid,
  close_note text check (close_note is null or char_length(btrim(close_note)) between 1 and 1000),
  close_snapshot jsonb,
  reopened_at timestamptz,
  reopened_by uuid,
  reopen_reason text check (reopen_reason is null or char_length(btrim(reopen_reason)) between 3 and 2000),
  created_by uuid,
  created_at timestamptz not null default now(),

  check (ends_on >= starts_on),
  check (ends_on - starts_on <= 400),
  check (status = 'open' or (closed_at is not null and closed_by is not null and close_snapshot is not null)),
  check ((reopened_at is null) = (reopened_by is null) and (reopened_at is null) = (reopen_reason is null)),

  unique (organization_id, code),
  unique (organization_id, id),

  -- Two periods of one Organization never share a day. btree_gist is already
  -- installed for the leave calendar (20260916010500).
  constraint accounting_periods_do_not_overlap
    exclude using gist (
      organization_id with =,
      daterange(starts_on, ends_on, '[]') with &&
    )
);

create index accounting_periods_span_idx
  on finance.accounting_periods (organization_id, starts_on, ends_on);

comment on table finance.accounting_periods is
  'A span of dates an Organization closes. A closed period refuses new entries dated inside it. Rows are never deleted; a reopen is a status change with a reason, and the audit log holds every close and reopen.';

-- What may change on a period is its state, through the definers below. Its
-- code, its dates and its Organization are what every entry inside it was
-- judged against, so they never change; and a period is never deleted.
create function finance.accounting_period_is_kept()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'an accounting period is never deleted'
      using errcode = '42501';
  end if;

  if new.organization_id is distinct from old.organization_id
     or new.code is distinct from old.code
     or new.starts_on is distinct from old.starts_on
     or new.ends_on is distinct from old.ends_on
     or new.created_at is distinct from old.created_at then
    raise exception 'an accounting period keeps its code and its dates'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger accounting_periods_are_kept
  before update or delete on finance.accounting_periods
  for each row
  execute function finance.accounting_period_is_kept();

create trigger accounting_periods_no_truncate
  before truncate on finance.accounting_periods
  for each statement
  execute function finance.forbid_rewrite();

alter table finance.accounting_periods enable row level security;
alter table finance.accounting_periods force row level security;

-- The same four conjuncts the ledger is read under (20260916010600).
create policy periods_read_app
  on finance.accounting_periods for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(
          organization_id, 'billing_folios', 'finance')
  );

grant select on finance.accounting_periods to ranza_app;

-- ---------------------------------------------------------------------------
-- Journal entries: what a reversal names, and where a late posting was meant
-- ---------------------------------------------------------------------------

alter table finance.journal_entries
  add column reverses_entry_id uuid,
  add column redated_from date;

alter table finance.journal_entries
  add constraint journal_entries_reverses_fkey
    foreign key (organization_id, reverses_entry_id)
    references finance.journal_entries (organization_id, id)
    on delete restrict,
  add constraint journal_entries_reversal_is_another_entry
    check (reverses_entry_id is null or reverses_entry_id <> id),
  add constraint journal_entries_redating_moves_forward
    check (redated_from is null or redated_from < entry_date);

-- An entry is reversed at most once. A unique index, not a check in a function:
-- two people reversing at the same moment end with one reversal and one refusal
-- from Postgres, whichever the application noticed first.
create unique index journal_entries_reversed_once_key
  on finance.journal_entries (organization_id, reverses_entry_id)
  where reverses_entry_id is not null;

comment on column finance.journal_entries.reverses_entry_id is
  'The entry this one mirrors, line for line with every direction swapped. At most one entry reverses another.';
comment on column finance.journal_entries.redated_from is
  'The date a system posting asked for, when that day lay in a closed period and the entry was dated on the first day after the closed span instead.';

-- ---------------------------------------------------------------------------
-- The period lock
-- ---------------------------------------------------------------------------

-- BEFORE INSERT and not deferred: a deferred trigger runs at COMMIT as whoever
-- is current, which for a worker posting is ranza_worker and would fail on a
-- schema it cannot read (the lesson of 20260916010600). A definer, so the answer
-- does not depend on the caller's read of accounting_periods.
--
-- Two kinds of caller, and the difference is deliberate:
--   a person posting into a closed period is refused (RZA01), so they choose a
--   date in an open one;
--   the worker posting a fact that already happened is moved to the day after
--   the closed span, because the fact cannot be refused. The date it asked for
--   stays on the entry (redated_from) so nothing is hidden.
--
-- The open period the entry lands in is held FOR SHARE, so closing it (which
-- takes FOR UPDATE) waits for this posting and cannot slip in between the
-- check and the insert.
create function finance.journal_entry_respects_the_period_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  closed_through date;
  hops int := 0;
begin
  loop
    select period.ends_on
      into closed_through
      from finance.accounting_periods as period
     where period.organization_id = new.organization_id
       and period.status = 'closed'
       and new.entry_date between period.starts_on and period.ends_on
     limit 1;

    exit when not found;

    if app.worker_organization_id() is null then
      raise exception 'the period containing % is closed; post into an open period', new.entry_date
        using errcode = 'RZA01';
    end if;

    hops := hops + 1;
    if hops > 1000 then
      raise exception 'no open day follows %', new.entry_date
        using errcode = 'RZA01';
    end if;

    new.redated_from := coalesce(new.redated_from, new.entry_date);
    new.entry_date := closed_through + 1;
  end loop;

  perform 1
     from finance.accounting_periods as period
    where period.organization_id = new.organization_id
      and new.entry_date between period.starts_on and period.ends_on
      for share;

  return new;
end;
$$;

create trigger journal_entries_respect_the_period_lock
  before insert on finance.journal_entries
  for each row
  execute function finance.journal_entry_respects_the_period_lock();

-- ---------------------------------------------------------------------------
-- Helpers the commands below share. Neither is reachable by a request.
-- ---------------------------------------------------------------------------

-- The four questions a Staff Member must pass to keep the Organization's books:
-- the Organization is theirs, they reach all of it, they hold the permission,
-- and the finance capability is on. Asked inside a command rather than left to
-- a policy, because a definer bypasses the policies (ADR 0012). An invoker, so
-- it answers as the definer that calls it and for nobody else.
create function finance.caller_keeps_the_books(
  target_organization_id uuid,
  target_permission text
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app.current_user_id() is not null
     and target_organization_id in (select app.accessible_organization_ids())
     and app.has_organization_wide_reach(target_organization_id)
     and app.has_organization_permission(target_organization_id, target_permission)
     and app.can_use_capability_in_organization(
           target_organization_id, 'billing_folios', 'finance');
$$;

revoke execute on function finance.caller_keeps_the_books(uuid, text)
  from public, ranza_app, ranza_worker, ranza_auth;

-- The mirror of an entry: the same accounts and amounts with every direction
-- swapped, named by reverses_entry_id. Zero arithmetic on money; each line is
-- copied, so an entry that balanced balances again by construction, and the
-- deferred constraint on journal_lines says so at commit anyway.
create function finance.post_mirror_entry(
  p_original_entry_id uuid,
  p_source_type text,
  p_source_id uuid,
  p_entry_date date,
  p_description text,
  p_actor uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  original record;
  mirror_id uuid;
begin
  select entry.organization_id, entry.currency
    into original
    from finance.journal_entries as entry
   where entry.id = p_original_entry_id;

  if not found then
    raise exception 'there is no entry %', p_original_entry_id
      using errcode = 'P0002';
  end if;

  insert into finance.journal_entries
    (organization_id, entry_date, currency, description, source_type, source_id,
     created_by, reverses_entry_id)
  values
    (original.organization_id, p_entry_date, original.currency,
     left(btrim(p_description), 500), p_source_type, p_source_id, p_actor,
     p_original_entry_id)
  returning id into mirror_id;

  insert into finance.journal_lines
    (organization_id, journal_entry_id, account_id, direction, amount_minor,
     description, line_number)
  select line.organization_id, mirror_id, line.account_id,
         case line.direction when 'debit' then 'credit' else 'debit' end,
         line.amount_minor, line.description, line.line_number
    from finance.journal_lines as line
   where line.journal_entry_id = p_original_entry_id;

  return mirror_id;
end;
$$;

revoke execute on function finance.post_mirror_entry(uuid, text, uuid, date, text, uuid)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- Reversing an entry
-- ---------------------------------------------------------------------------

-- Only what has no other way back. A Folio line, a deposit, an invoice and a
-- bill each have their own correction (a reversal line, a refund, a void), and
-- reversing their entry here would leave the document saying one thing and the
-- books another. A manual adjustment and a payroll run have no document to
-- disagree with. A reversal is never itself reversed: re-instating is a new
-- adjusting entry, which leaves one visible act where a chain would hide two.
create function app.reverse_journal_entry(
  p_entry_id uuid,
  p_entry_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  original record;
  reason text := btrim(coalesce(p_reason, ''));
  total bigint;
  mirror_id uuid;
begin
  select entry.id, entry.organization_id, entry.entry_date, entry.entry_number,
         entry.description, entry.source_type, entry.reverses_entry_id,
         entry.currency
    into original
    from finance.journal_entries as entry
   where entry.id = p_entry_id;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(original.organization_id, 'finance.manage_accounting') then
    raise exception 'an entry cannot be reversed there'
      using errcode = '42501';
  end if;

  if char_length(reason) not between 3 and 2000 then
    raise exception 'a reversal states its reason, three characters at least'
      using errcode = 'RZA02';
  end if;

  if p_entry_date is null or p_entry_date < original.entry_date then
    raise exception 'a reversal is dated on or after the entry it reverses'
      using errcode = 'RZA02';
  end if;

  if original.reverses_entry_id is not null then
    raise exception 'a reversal is not reversed; post an adjusting entry instead'
      using errcode = 'RZA03';
  end if;

  if original.source_type not in ('manual_adjustment', 'payroll_run') then
    raise exception 'an entry from % is corrected where it was made, not in the ledger', original.source_type
      using errcode = 'RZA03';
  end if;

  select sum(line.amount_minor)
    into total
    from finance.journal_lines as line
   where line.journal_entry_id = original.id
     and line.direction = 'debit';

  begin
    mirror_id := finance.post_mirror_entry(
      original.id,
      'journal_reversal',
      original.id,
      p_entry_date,
      'Reversal of entry ' || original.entry_number || ': ' || original.description,
      acting
    );
  exception when unique_violation then
    raise exception 'that entry has already been reversed'
      using errcode = 'RZA04';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (original.organization_id, acting, 'ledger.entry_reversed', 'journal_entry',
     original.id, reason,
     jsonb_build_object(
       'reversalEntryId', mirror_id,
       'entryNumber', original.entry_number,
       'entryDate', p_entry_date,
       'currency', btrim(original.currency),
       'amountMinor', total));

  return mirror_id;
end;
$$;

comment on function app.reverse_journal_entry(uuid, date, text) is
  'Posts the exact mirror of a manual or payroll entry, dated in an open period, and records who and why. An entry is reversed at most once and a reversal is never reversed. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.reverse_journal_entry(uuid, date, text) from public;
grant execute on function app.reverse_journal_entry(uuid, date, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- A manual adjusting entry
-- ---------------------------------------------------------------------------

-- p_lines is an array of {accountId, direction, amountMinor, description?}. An
-- amount is a whole number of minor units written as a JSON number with no
-- fraction: 12.50 is refused rather than rounded, because rounding is a
-- decision about whose money it is.
create function app.post_manual_journal_entry(
  p_organization_id uuid,
  p_entry_date date,
  p_currency text,
  p_memo text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  memo text := btrim(coalesce(p_memo, ''));
  line_count int;
  invalid_lines int;
  unknown_accounts int;
  debit_total bigint;
  credit_total bigint;
  entry_id uuid;
begin
  if p_organization_id is null
     or acting is null
     or not finance.caller_keeps_the_books(p_organization_id, 'finance.manage_accounting') then
    raise exception 'an entry cannot be posted there'
      using errcode = '42501';
  end if;

  if char_length(memo) not between 3 and 500 then
    raise exception 'an adjusting entry carries a memo, three characters at least'
      using errcode = 'RZA02';
  end if;

  if p_entry_date is null then
    raise exception 'an adjusting entry is dated'
      using errcode = 'RZA02';
  end if;

  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'a currency is three capital letters'
      using errcode = 'RZA02';
  end if;

  if p_lines is null
     or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) not between 2 and 100 then
    raise exception 'an adjusting entry has between two and one hundred lines'
      using errcode = 'RZA02';
  end if;

  select count(*),
         count(*) filter (where not (
           jsonb_typeof(element) = 'object'
           and element ->> 'direction' in ('debit', 'credit')
           and jsonb_typeof(element -> 'amountMinor') = 'number'
           and (element ->> 'amountMinor') ~ '^[0-9]{1,15}$'
           and (element ->> 'accountId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           and (element ->> 'description' is null
                or char_length(element ->> 'description') <= 500)
         ))
    into line_count, invalid_lines
    from jsonb_array_elements(p_lines) as element;

  if invalid_lines > 0 then
    raise exception 'every line names an account, a direction and a whole positive amount of minor units'
      using errcode = 'RZA02';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_lines) as element
     where (element ->> 'amountMinor')::bigint = 0
  ) then
    raise exception 'a line moves something'
      using errcode = 'RZA02';
  end if;

  perform finance.ensure_default_accounts(p_organization_id);

  select count(*)
    into unknown_accounts
    from jsonb_array_elements(p_lines) as element
   where not exists (
     select 1 from finance.accounts as account
      where account.id = (element ->> 'accountId')::uuid
        and account.organization_id = p_organization_id
        and account.is_active
   );

  if unknown_accounts > 0 then
    raise exception 'a line names an account this Organization does not have, or one that is inactive'
      using errcode = 'RZA02';
  end if;

  select coalesce(sum((element ->> 'amountMinor')::bigint)
                    filter (where element ->> 'direction' = 'debit'), 0),
         coalesce(sum((element ->> 'amountMinor')::bigint)
                    filter (where element ->> 'direction' = 'credit'), 0)
    into debit_total, credit_total
    from jsonb_array_elements(p_lines) as element;

  if debit_total <> credit_total or debit_total = 0 then
    raise exception 'debits (%) and credits (%) must be equal and not zero', debit_total, credit_total
      using errcode = 'RZA07';
  end if;

  insert into finance.journal_entries
    (organization_id, entry_date, currency, description, source_type, source_id, created_by)
  values
    (p_organization_id, p_entry_date, p_currency, memo, 'manual_adjustment',
     gen_random_uuid(), acting)
  returning id into entry_id;

  insert into finance.journal_lines
    (organization_id, journal_entry_id, account_id, direction, amount_minor,
     description, line_number)
  select p_organization_id, entry_id, (element ->> 'accountId')::uuid,
         element ->> 'direction', (element ->> 'amountMinor')::bigint,
         nullif(btrim(element ->> 'description'), ''), ordinal::int
    from jsonb_array_elements(p_lines) with ordinality as lines (element, ordinal);

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (p_organization_id, acting, 'ledger.manual_entry_posted', 'journal_entry',
     entry_id, memo,
     jsonb_build_object(
       'entryDate', p_entry_date,
       'currency', p_currency,
       'lineCount', line_count,
       'amountMinor', debit_total));

  return entry_id;
end;
$$;

comment on function app.post_manual_journal_entry(uuid, date, text, text, jsonb) is
  'Posts a balanced adjusting entry from a list of lines, dated in an open period, with a memo, and records who. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.post_manual_journal_entry(uuid, date, text, text, jsonb) from public;
grant execute on function app.post_manual_journal_entry(uuid, date, text, text, jsonb) to ranza_app;

-- ---------------------------------------------------------------------------
-- Periods: create, close, reopen
-- ---------------------------------------------------------------------------

create function app.create_accounting_period(
  p_organization_id uuid,
  p_code text,
  p_name text,
  p_starts_on date,
  p_ends_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  period_id uuid;
begin
  if p_organization_id is null
     or acting is null
     or not finance.caller_keeps_the_books(p_organization_id, 'finance.manage_accounting') then
    raise exception 'a period cannot be created there'
      using errcode = '42501';
  end if;

  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on
     or p_ends_on - p_starts_on > 400 then
    raise exception 'a period runs from one day to a later or the same one, within a year or so'
      using errcode = 'RZA02';
  end if;

  if p_code is null or p_code !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$'
     or char_length(btrim(coalesce(p_name, ''))) not between 1 and 200 then
    raise exception 'a period has a short code and a name'
      using errcode = 'RZA02';
  end if;

  begin
    insert into finance.accounting_periods
      (organization_id, code, name, starts_on, ends_on, created_by)
    values
      (p_organization_id, p_code, btrim(p_name), p_starts_on, p_ends_on, acting)
    returning id into period_id;
  exception
    when exclusion_violation then
      raise exception 'that period overlaps another one'
        using errcode = 'RZA02';
    when unique_violation then
      raise exception 'a period with that code already exists'
        using errcode = 'RZA02';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values
    (p_organization_id, acting, 'ledger.period_created', 'accounting_period',
     period_id,
     jsonb_build_object('code', p_code, 'startsOn', p_starts_on, 'endsOn', p_ends_on));

  return period_id;
end;
$$;

comment on function app.create_accounting_period(uuid, text, text, date, date) is
  'Opens an accounting period over a span of dates no other period of the Organization covers. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.create_accounting_period(uuid, text, text, date, date) from public;
grant execute on function app.create_accounting_period(uuid, text, text, date, date) to ranza_app;

-- Closing locks the period against new entries and writes down what it held:
-- per currency, how many entries and the total debited and credited, which are
-- equal. The snapshot is what a later reader compares the period to if it is
-- reopened and posted into.
create function app.close_accounting_period(
  p_period_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  period record;
  note text := nullif(btrim(coalesce(p_note, '')), '');
  snapshot jsonb;
begin
  select p.id, p.organization_id, p.code, p.starts_on, p.ends_on, p.status
    into period
    from finance.accounting_periods as p
   where p.id = p_period_id
     for update;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(period.organization_id, 'finance.manage_accounting') then
    raise exception 'a period cannot be closed there'
      using errcode = '42501';
  end if;

  if period.status <> 'open' then
    raise exception 'period % is already closed', period.code
      using errcode = 'RZA05';
  end if;

  if period.ends_on >= app.hr_today(period.organization_id, null) then
    raise exception 'period % has not ended; it is closed once its last day has passed', period.code
      using errcode = 'RZA05';
  end if;

  if note is not null and char_length(note) > 1000 then
    raise exception 'a close note is a thousand characters at most'
      using errcode = 'RZA02';
  end if;

  select coalesce(jsonb_agg(totals order by totals ->> 'currency'), '[]'::jsonb)
    into snapshot
    from (
      select jsonb_build_object(
               'currency', btrim(entry.currency),
               'entryCount', count(distinct entry.id),
               'debitMinor', coalesce(sum(line.amount_minor)
                               filter (where line.direction = 'debit'), 0),
               'creditMinor', coalesce(sum(line.amount_minor)
                                filter (where line.direction = 'credit'), 0)
             ) as totals
        from finance.journal_entries as entry
        join finance.journal_lines as line on line.journal_entry_id = entry.id
       where entry.organization_id = period.organization_id
         and entry.entry_date between period.starts_on and period.ends_on
       group by entry.currency
    ) as per_currency;

  update finance.accounting_periods
     set status = 'closed',
         closed_at = now(),
         closed_by = acting,
         close_note = note,
         close_snapshot = snapshot
   where id = period.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (period.organization_id, acting, 'ledger.period_closed', 'accounting_period',
     period.id, note,
     jsonb_build_object('code', period.code, 'snapshot', snapshot));
end;
$$;

comment on function app.close_accounting_period(uuid, text) is
  'Closes an open period that has ended, records the totals it held per currency, and refuses new entries dated inside it. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.close_accounting_period(uuid, text) from public;
grant execute on function app.close_accounting_period(uuid, text) to ranza_app;

create function app.reopen_accounting_period(
  p_period_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  period record;
  reason text := btrim(coalesce(p_reason, ''));
begin
  select p.id, p.organization_id, p.code, p.status
    into period
    from finance.accounting_periods as p
   where p.id = p_period_id
     for update;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(period.organization_id, 'finance.manage_accounting') then
    raise exception 'a period cannot be reopened there'
      using errcode = '42501';
  end if;

  if char_length(reason) not between 3 and 2000 then
    raise exception 'reopening a period states why, three characters at least'
      using errcode = 'RZA02';
  end if;

  if period.status <> 'closed' then
    raise exception 'period % is not closed', period.code
      using errcode = 'RZA05';
  end if;

  update finance.accounting_periods
     set status = 'open',
         reopened_at = now(),
         reopened_by = acting,
         reopen_reason = reason
   where id = period.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (period.organization_id, acting, 'ledger.period_reopened', 'accounting_period',
     period.id, reason, jsonb_build_object('code', period.code));
end;
$$;

comment on function app.reopen_accounting_period(uuid, text) is
  'Reopens a closed period for a stated reason. Nothing posted is touched; the audit log keeps the close and the reopen. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.reopen_accounting_period(uuid, text) from public;
grant execute on function app.reopen_accounting_period(uuid, text) to ranza_app;
