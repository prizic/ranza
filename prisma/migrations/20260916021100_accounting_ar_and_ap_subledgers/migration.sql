-- Receivables and payables subledgers (blueprint 5.10, ADR 0078).
--
-- Hand-written. 20260916021000 to 20260916021400 belong to the accounting
-- completeness lane.
--
-- The ledger records that money moved; it does not record who owes whom. An
-- invoice raised on a corporate customer, a bill from a supplier and the
-- payments against each are the two subledgers an accountant reconciles the
-- ledger to, and an aging report is read from them.
--
-- Three rules shape every table here.
--
--   1. Nothing is updated and nothing is deleted. A document is written once;
--      a payment against it is a row in an allocations table; cancelling one is
--      a row in a voids table. What a document currently IS (open, partially
--      paid, paid, voided) and what is still owed are derived from those rows by
--      a view, never stored, so no stored balance can disagree with the rows
--      that make it up.
--   2. Posting to the ledger is part of the same act. Booking a bill debits the
--      expense and credits Accounts Payable; paying it debits Accounts Payable
--      and credits the cash account the method settles into. An invoice and its
--      payment are the mirror. A void posts the exact mirror of the document's
--      entry (reverses_entry_id), so the subledger and the ledger are one fact
--      told twice and always reconcile: the subledger's open total per currency
--      equals the control account's balance.
--   3. Writing is a definer that asks the same four questions the ledger's
--      reads ask plus finance.manage_accounting (RLS stops a request writing at
--      all: ranza_app holds SELECT and nothing else).
--
-- Receivables are kept in their own control account, 1210 Trade Receivables,
-- and not in 1200 Accounts Receivable, which the Folio postings already use:
-- two populations in one account could not be reconciled to either subledger.

-- ---------------------------------------------------------------------------
-- The control account for receivables
-- ---------------------------------------------------------------------------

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
    (p_organization_id, '1210', 'Trade Receivables', 'asset', 'debit'),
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

select finance.ensure_default_accounts(organization.organization_id)
  from (select distinct account.organization_id from finance.accounts as account) as organization;

-- ---------------------------------------------------------------------------
-- Receivables
-- ---------------------------------------------------------------------------

create table finance.ar_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  invoice_number text not null check (char_length(btrim(invoice_number)) between 1 and 64),
  counterparty_name text not null check (char_length(btrim(counterparty_name)) between 1 and 200),
  counterparty_tax_id text check (counterparty_tax_id is null or char_length(btrim(counterparty_tax_id)) between 1 and 64),
  issue_date date not null,
  due_date date not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 1000000000000000),
  revenue_account_id uuid not null,
  description text check (description is null or char_length(btrim(description)) between 1 and 500),
  source_type text check (source_type is null or source_type ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$'),
  source_id uuid,
  journal_entry_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  check (due_date >= issue_date),
  check ((source_type is null) = (source_id is null)),

  unique (organization_id, invoice_number),
  unique (organization_id, id),

  foreign key (organization_id, revenue_account_id)
    references finance.accounts (organization_id, id) on delete restrict,
  foreign key (organization_id, journal_entry_id)
    references finance.journal_entries (organization_id, id) on delete restrict
);

create unique index ar_invoices_source_key
  on finance.ar_invoices (organization_id, source_type, source_id)
  where source_type is not null;

create index ar_invoices_due_idx on finance.ar_invoices (organization_id, currency, due_date);

create table finance.ar_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  invoice_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 1000000000000000),
  payment_date date not null,
  method text not null check (method in ('cash', 'bank_transfer', 'card')),
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 200),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  journal_entry_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  unique (organization_id, idempotency_key),
  unique (organization_id, id),

  foreign key (organization_id, invoice_id)
    references finance.ar_invoices (organization_id, id) on delete restrict,
  foreign key (organization_id, journal_entry_id)
    references finance.journal_entries (organization_id, id) on delete restrict
);

create index ar_allocations_invoice_idx on finance.ar_allocations (invoice_id);

create table finance.ar_invoice_voids (
  invoice_id uuid primary key,
  organization_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 2000),
  voided_by uuid not null,
  voided_at timestamptz not null default now(),
  journal_entry_id uuid not null,

  foreign key (organization_id, invoice_id)
    references finance.ar_invoices (organization_id, id) on delete restrict,
  foreign key (organization_id, journal_entry_id)
    references finance.journal_entries (organization_id, id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- Payables
-- ---------------------------------------------------------------------------

create table finance.ap_bills (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  bill_number text not null check (char_length(btrim(bill_number)) between 1 and 64),
  vendor_name text not null check (char_length(btrim(vendor_name)) between 1 and 200),
  vendor_tax_id text check (vendor_tax_id is null or char_length(btrim(vendor_tax_id)) between 1 and 64),
  bill_date date not null,
  due_date date not null,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 1000000000000000),
  expense_account_id uuid not null,
  description text check (description is null or char_length(btrim(description)) between 1 and 500),
  source_type text check (source_type is null or source_type ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$'),
  source_id uuid,
  journal_entry_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  check (due_date >= bill_date),
  check ((source_type is null) = (source_id is null)),

  unique (organization_id, id),

  foreign key (organization_id, expense_account_id)
    references finance.accounts (organization_id, id) on delete restrict,
  foreign key (organization_id, journal_entry_id)
    references finance.journal_entries (organization_id, id) on delete restrict
);

-- A supplier's number is theirs, so two suppliers may both send bill 1001.
create unique index ap_bills_vendor_number_key
  on finance.ap_bills (organization_id, lower(btrim(vendor_name)), bill_number);

create unique index ap_bills_source_key
  on finance.ap_bills (organization_id, source_type, source_id)
  where source_type is not null;

create index ap_bills_due_idx on finance.ap_bills (organization_id, currency, due_date);

create table finance.ap_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  bill_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 1000000000000000),
  payment_date date not null,
  method text not null check (method in ('cash', 'bank_transfer', 'card')),
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 200),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  journal_entry_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  unique (organization_id, idempotency_key),
  unique (organization_id, id),

  foreign key (organization_id, bill_id)
    references finance.ap_bills (organization_id, id) on delete restrict,
  foreign key (organization_id, journal_entry_id)
    references finance.journal_entries (organization_id, id) on delete restrict
);

create index ap_allocations_bill_idx on finance.ap_allocations (bill_id);

create table finance.ap_bill_voids (
  bill_id uuid primary key,
  organization_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 2000),
  voided_by uuid not null,
  voided_at timestamptz not null default now(),
  journal_entry_id uuid not null,

  foreign key (organization_id, bill_id)
    references finance.ap_bills (organization_id, id) on delete restrict,
  foreign key (organization_id, journal_entry_id)
    references finance.journal_entries (organization_id, id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- Append-only, for every role including the owner
-- ---------------------------------------------------------------------------

create trigger ar_invoices_append_only
  before update or delete on finance.ar_invoices
  for each row execute function finance.forbid_rewrite();
create trigger ar_allocations_append_only
  before update or delete on finance.ar_allocations
  for each row execute function finance.forbid_rewrite();
create trigger ar_invoice_voids_append_only
  before update or delete on finance.ar_invoice_voids
  for each row execute function finance.forbid_rewrite();
create trigger ap_bills_append_only
  before update or delete on finance.ap_bills
  for each row execute function finance.forbid_rewrite();
create trigger ap_allocations_append_only
  before update or delete on finance.ap_allocations
  for each row execute function finance.forbid_rewrite();
create trigger ap_bill_voids_append_only
  before update or delete on finance.ap_bill_voids
  for each row execute function finance.forbid_rewrite();

create trigger ar_invoices_no_truncate
  before truncate on finance.ar_invoices
  for each statement execute function finance.forbid_rewrite();
create trigger ar_allocations_no_truncate
  before truncate on finance.ar_allocations
  for each statement execute function finance.forbid_rewrite();
create trigger ar_invoice_voids_no_truncate
  before truncate on finance.ar_invoice_voids
  for each statement execute function finance.forbid_rewrite();
create trigger ap_bills_no_truncate
  before truncate on finance.ap_bills
  for each statement execute function finance.forbid_rewrite();
create trigger ap_allocations_no_truncate
  before truncate on finance.ap_allocations
  for each statement execute function finance.forbid_rewrite();
create trigger ap_bill_voids_no_truncate
  before truncate on finance.ap_bill_voids
  for each statement execute function finance.forbid_rewrite();

-- ---------------------------------------------------------------------------
-- Reading: the four conjuncts, in the policy
-- ---------------------------------------------------------------------------

alter table finance.ar_invoices enable row level security;
alter table finance.ar_invoices force row level security;
alter table finance.ar_allocations enable row level security;
alter table finance.ar_allocations force row level security;
alter table finance.ar_invoice_voids enable row level security;
alter table finance.ar_invoice_voids force row level security;
alter table finance.ap_bills enable row level security;
alter table finance.ap_bills force row level security;
alter table finance.ap_allocations enable row level security;
alter table finance.ap_allocations force row level security;
alter table finance.ap_bill_voids enable row level security;
alter table finance.ap_bill_voids force row level security;

create policy ar_invoices_read_app on finance.ar_invoices for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(organization_id, 'billing_folios', 'finance'));

create policy ar_allocations_read_app on finance.ar_allocations for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(organization_id, 'billing_folios', 'finance'));

create policy ar_invoice_voids_read_app on finance.ar_invoice_voids for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(organization_id, 'billing_folios', 'finance'));

create policy ap_bills_read_app on finance.ap_bills for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(organization_id, 'billing_folios', 'finance'));

create policy ap_allocations_read_app on finance.ap_allocations for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(organization_id, 'billing_folios', 'finance'));

create policy ap_bill_voids_read_app on finance.ap_bill_voids for select to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'finance.view_ledger')
    and app.can_use_capability_in_organization(organization_id, 'billing_folios', 'finance'));

grant select on
  finance.ar_invoices, finance.ar_allocations, finance.ar_invoice_voids,
  finance.ap_bills, finance.ap_allocations, finance.ap_bill_voids
  to ranza_app;

-- ---------------------------------------------------------------------------
-- What a document is now, derived
-- ---------------------------------------------------------------------------

-- security_invoker: the view is read with the caller's own policies, so it can
-- show nothing the tables would not. Money is summed in bigint minor units and
-- never leaves them.
create view finance.ar_invoice_standing
with (security_invoker = true) as
select invoice.id,
       invoice.organization_id,
       invoice.invoice_number,
       invoice.counterparty_name,
       invoice.counterparty_tax_id,
       invoice.issue_date,
       invoice.due_date,
       invoice.currency,
       invoice.amount_minor,
       invoice.description,
       invoice.source_type,
       invoice.source_id,
       invoice.journal_entry_id,
       invoice.created_at,
       coalesce(paid.amount_minor, 0)::bigint as paid_minor,
       case when void.invoice_id is null
            then invoice.amount_minor - coalesce(paid.amount_minor, 0)
            else 0 end::bigint as outstanding_minor,
       case when void.invoice_id is not null then 'voided'
            when coalesce(paid.amount_minor, 0) >= invoice.amount_minor then 'paid'
            when coalesce(paid.amount_minor, 0) > 0 then 'partially_paid'
            else 'open' end as status,
       void.voided_at
  from finance.ar_invoices as invoice
  left join (select allocation.invoice_id, sum(allocation.amount_minor) as amount_minor
               from finance.ar_allocations as allocation
              group by allocation.invoice_id) as paid on paid.invoice_id = invoice.id
  left join finance.ar_invoice_voids as void on void.invoice_id = invoice.id;

create view finance.ap_bill_standing
with (security_invoker = true) as
select bill.id,
       bill.organization_id,
       bill.bill_number,
       bill.vendor_name,
       bill.vendor_tax_id,
       bill.bill_date,
       bill.due_date,
       bill.currency,
       bill.amount_minor,
       bill.description,
       bill.source_type,
       bill.source_id,
       bill.journal_entry_id,
       bill.created_at,
       account.code as expense_account_code,
       coalesce(paid.amount_minor, 0)::bigint as paid_minor,
       case when void.bill_id is null
            then bill.amount_minor - coalesce(paid.amount_minor, 0)
            else 0 end::bigint as outstanding_minor,
       case when void.bill_id is not null then 'voided'
            when coalesce(paid.amount_minor, 0) >= bill.amount_minor then 'paid'
            when coalesce(paid.amount_minor, 0) > 0 then 'partially_paid'
            else 'open' end as status,
       void.voided_at
  from finance.ap_bills as bill
  join finance.accounts as account on account.id = bill.expense_account_id
  left join (select allocation.bill_id, sum(allocation.amount_minor) as amount_minor
               from finance.ap_allocations as allocation
              group by allocation.bill_id) as paid on paid.bill_id = bill.id
  left join finance.ap_bill_voids as void on void.bill_id = bill.id;

grant select on finance.ar_invoice_standing, finance.ap_bill_standing to ranza_app;

-- ---------------------------------------------------------------------------
-- Helpers the commands share. Executable by nobody but their owner.
-- ---------------------------------------------------------------------------

-- The cash account a payment method settles into, as the Folio's postings
-- map it, so a payment in either subledger lands where the same money from a
-- Folio would.
create function finance.settlement_account_code(p_method text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select case p_method
           when 'card' then '1020'
           when 'bank_transfer' then '1010'
           else '1000'
         end;
$$;

-- One entry of two lines: debit one account, credit another, the same amount.
-- The accounts are named by code and must be this Organization's and active.
create function finance.post_two_line_entry(
  p_organization_id uuid,
  p_entry_date date,
  p_currency text,
  p_description text,
  p_source_type text,
  p_source_id uuid,
  p_debit_account_id uuid,
  p_credit_account_id uuid,
  p_amount_minor bigint,
  p_actor uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  entry_id uuid;
begin
  insert into finance.journal_entries
    (organization_id, entry_date, currency, description, source_type, source_id, created_by)
  values
    (p_organization_id, p_entry_date, p_currency, left(btrim(p_description), 500),
     p_source_type, p_source_id, p_actor)
  returning id into entry_id;

  insert into finance.journal_lines
    (organization_id, journal_entry_id, account_id, direction, amount_minor, line_number)
  values
    (p_organization_id, entry_id, p_debit_account_id, 'debit', p_amount_minor, 1),
    (p_organization_id, entry_id, p_credit_account_id, 'credit', p_amount_minor, 2);

  return entry_id;
end;
$$;

create function finance.account_id_by_code(
  p_organization_id uuid,
  p_code text,
  p_type text default null
)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select account.id
    from finance.accounts as account
   where account.organization_id = p_organization_id
     and account.code = p_code
     and account.is_active
     and (p_type is null or account.type = p_type);
$$;

revoke execute on function finance.settlement_account_code(text)
  from public, ranza_app, ranza_worker, ranza_auth;
revoke execute on function finance.post_two_line_entry(uuid, date, text, text, text, uuid, uuid, uuid, bigint, uuid)
  from public, ranza_app, ranza_worker, ranza_auth;
revoke execute on function finance.account_id_by_code(uuid, text, text)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- Receivables: record an invoice, record a payment, void
-- ---------------------------------------------------------------------------

create function app.record_ar_invoice(
  p_organization_id uuid,
  p_invoice_number text,
  p_counterparty_name text,
  p_counterparty_tax_id text,
  p_issue_date date,
  p_due_date date,
  p_currency text,
  p_amount_minor bigint,
  p_revenue_account_code text default '4100',
  p_description text default null,
  p_source_type text default null,
  p_source_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice_id uuid := gen_random_uuid();
  number text := btrim(coalesce(p_invoice_number, ''));
  counterparty text := btrim(coalesce(p_counterparty_name, ''));
  revenue_id uuid;
  receivable_id uuid;
  entry_id uuid;
begin
  if p_organization_id is null
     or acting is null
     or not finance.caller_keeps_the_books(p_organization_id, 'finance.manage_accounting') then
    raise exception 'an invoice cannot be recorded there'
      using errcode = '42501';
  end if;

  if char_length(number) not between 1 and 64
     or char_length(counterparty) not between 1 and 200
     or p_issue_date is null or p_due_date is null or p_due_date < p_issue_date
     or p_currency is null or p_currency !~ '^[A-Z]{3}$'
     or p_amount_minor is null or p_amount_minor <= 0
     or p_amount_minor > 1000000000000000
     or (p_source_type is null) <> (p_source_id is null) then
    raise exception 'an invoice has a number, a counterparty, dates in order, a currency and a positive whole amount'
      using errcode = 'RZA02';
  end if;

  perform finance.ensure_default_accounts(p_organization_id);
  revenue_id := finance.account_id_by_code(p_organization_id, coalesce(p_revenue_account_code, '4100'), 'revenue');
  receivable_id := finance.account_id_by_code(p_organization_id, '1210', 'asset');

  if revenue_id is null or receivable_id is null then
    raise exception 'the revenue account is not one of this Organization''s active revenue accounts'
      using errcode = 'RZA02';
  end if;

  entry_id := finance.post_two_line_entry(
    p_organization_id, p_issue_date, p_currency,
    'Invoice ' || number || ' to ' || counterparty,
    'ar_invoice', invoice_id, receivable_id, revenue_id, p_amount_minor, acting);

  begin
    insert into finance.ar_invoices
      (id, organization_id, invoice_number, counterparty_name, counterparty_tax_id,
       issue_date, due_date, currency, amount_minor, revenue_account_id,
       description, source_type, source_id, journal_entry_id, created_by)
    values
      (invoice_id, p_organization_id, number, counterparty,
       nullif(btrim(p_counterparty_tax_id), ''), p_issue_date, p_due_date,
       p_currency, p_amount_minor, revenue_id, nullif(btrim(p_description), ''),
       p_source_type, p_source_id, entry_id, acting);
  exception when unique_violation then
    raise exception 'an invoice with that number or source already exists'
      using errcode = 'RZA04';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values
    (p_organization_id, acting, 'ar.invoice_recorded', 'ar_invoice', invoice_id,
     jsonb_build_object('invoiceNumber', number, 'currency', p_currency,
                        'amountMinor', p_amount_minor, 'journalEntryId', entry_id));

  return invoice_id;
end;
$$;

comment on function app.record_ar_invoice(uuid, text, text, text, date, date, text, bigint, text, text, text, uuid) is
  'Records a receivable and posts Dr Trade Receivables, Cr the revenue account, dated on the issue date. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.record_ar_invoice(uuid, text, text, text, date, date, text, bigint, text, text, text, uuid) from public;
grant execute on function app.record_ar_invoice(uuid, text, text, text, date, date, text, bigint, text, text, text, uuid) to ranza_app;

-- One payment against one invoice. The invoice row is locked first, so two
-- payments racing for the last of the balance are taken in turn and the second
-- sees what the first left; the sum is then compared to the amount, never to a
-- stored balance. The idempotency key makes a repeated click or a retried
-- request one payment: the same key with the same content returns the payment
-- that exists, and the same key with other content is refused (RZA04).
create function app.record_ar_payment(
  p_invoice_id uuid,
  p_amount_minor bigint,
  p_payment_date date,
  p_method text,
  p_reference text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice record;
  existing record;
  paid bigint;
  settlement_id uuid;
  receivable_id uuid;
  entry_id uuid;
  allocation_id uuid := gen_random_uuid();
begin
  select i.id, i.organization_id, i.invoice_number, i.counterparty_name, i.currency,
         i.amount_minor, i.issue_date
    into invoice
    from finance.ar_invoices as i
   where i.id = p_invoice_id
     for update;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(invoice.organization_id, 'finance.manage_accounting') then
    raise exception 'a payment cannot be recorded there'
      using errcode = '42501';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000000
     or p_payment_date is null or p_payment_date < invoice.issue_date
     or p_payment_date > app.hr_today(invoice.organization_id, null)
     or p_method is null or p_method not in ('cash', 'bank_transfer', 'card')
     or p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100
     or (p_reference is not null and char_length(btrim(p_reference)) > 200) then
    raise exception 'a payment is a positive whole amount, dated between the invoice and today, with a method and a key'
      using errcode = 'RZA02';
  end if;

  select a.id, a.invoice_id, a.amount_minor, a.payment_date, a.method
    into existing
    from finance.ar_allocations as a
   where a.organization_id = invoice.organization_id
     and a.idempotency_key = p_idempotency_key;

  if found then
    if existing.invoice_id = invoice.id
       and existing.amount_minor = p_amount_minor
       and existing.payment_date = p_payment_date
       and existing.method = p_method then
      return existing.id;
    end if;
    raise exception 'that key was used for a different payment'
      using errcode = 'RZA04';
  end if;

  if exists (select 1 from finance.ar_invoice_voids as v where v.invoice_id = invoice.id) then
    raise exception 'invoice % is void and takes no payment', invoice.invoice_number
      using errcode = 'RZA05';
  end if;

  select coalesce(sum(a.amount_minor), 0)
    into paid
    from finance.ar_allocations as a
   where a.invoice_id = invoice.id;

  if paid + p_amount_minor > invoice.amount_minor then
    raise exception 'that is more than the % still owed on invoice %',
      invoice.amount_minor - paid, invoice.invoice_number
      using errcode = 'RZA06';
  end if;

  perform finance.ensure_default_accounts(invoice.organization_id);
  settlement_id := finance.account_id_by_code(invoice.organization_id, finance.settlement_account_code(p_method), 'asset');
  receivable_id := finance.account_id_by_code(invoice.organization_id, '1210', 'asset');

  if settlement_id is null or receivable_id is null then
    raise exception 'the settlement account is missing or inactive'
      using errcode = 'RZA02';
  end if;

  entry_id := finance.post_two_line_entry(
    invoice.organization_id, p_payment_date, invoice.currency,
    'Payment on invoice ' || invoice.invoice_number,
    'ar_allocation', allocation_id, settlement_id, receivable_id, p_amount_minor, acting);

  insert into finance.ar_allocations
    (id, organization_id, invoice_id, amount_minor, payment_date, method,
     reference, idempotency_key, journal_entry_id, created_by)
  values
    (allocation_id, invoice.organization_id, invoice.id, p_amount_minor,
     p_payment_date, p_method, nullif(btrim(p_reference), ''), p_idempotency_key,
     entry_id, acting);

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values
    (invoice.organization_id, acting, 'ar.payment_recorded', 'ar_invoice', invoice.id,
     jsonb_build_object('allocationId', allocation_id, 'amountMinor', p_amount_minor,
                        'method', p_method, 'journalEntryId', entry_id));

  return allocation_id;
end;
$$;

comment on function app.record_ar_payment(uuid, bigint, date, text, text, text) is
  'Applies a payment to an invoice, locked first, never beyond what is owed, and posts Dr the cash account the method settles into, Cr Trade Receivables. A repeated key with the same content returns the payment that exists. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.record_ar_payment(uuid, bigint, date, text, text, text) from public;
grant execute on function app.record_ar_payment(uuid, bigint, date, text, text, text) to ranza_app;

-- A void posts the exact mirror of the invoice's entry, so it can only follow
-- an invoice that nothing has been paid against: a payment cannot be taken
-- back, and an invoice with one is closed by the money, not by a void.
create function app.void_ar_invoice(
  p_invoice_id uuid,
  p_void_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  invoice record;
  reason text := btrim(coalesce(p_reason, ''));
  mirror_id uuid;
begin
  select i.id, i.organization_id, i.invoice_number, i.issue_date, i.journal_entry_id
    into invoice
    from finance.ar_invoices as i
   where i.id = p_invoice_id
     for update;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(invoice.organization_id, 'finance.manage_accounting') then
    raise exception 'an invoice cannot be voided there'
      using errcode = '42501';
  end if;

  if char_length(reason) not between 3 and 2000
     or p_void_date is null or p_void_date < invoice.issue_date then
    raise exception 'a void states its reason and is dated on or after the invoice'
      using errcode = 'RZA02';
  end if;

  if exists (select 1 from finance.ar_invoice_voids as v where v.invoice_id = invoice.id) then
    raise exception 'invoice % is already void', invoice.invoice_number
      using errcode = 'RZA04';
  end if;

  if exists (select 1 from finance.ar_allocations as a where a.invoice_id = invoice.id) then
    raise exception 'invoice % has payments against it and cannot be voided', invoice.invoice_number
      using errcode = 'RZA05';
  end if;

  mirror_id := finance.post_mirror_entry(
    invoice.journal_entry_id, 'ar_invoice_void', invoice.id, p_void_date,
    'Void of invoice ' || invoice.invoice_number, acting);

  insert into finance.ar_invoice_voids
    (invoice_id, organization_id, reason, voided_by, journal_entry_id)
  values
    (invoice.id, invoice.organization_id, reason, acting, mirror_id);

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (invoice.organization_id, acting, 'ar.invoice_voided', 'ar_invoice', invoice.id,
     reason, jsonb_build_object('invoiceNumber', invoice.invoice_number,
                                'reversalEntryId', mirror_id));

  return mirror_id;
end;
$$;

comment on function app.void_ar_invoice(uuid, date, text) is
  'Voids an invoice nothing has been paid against by posting the exact mirror of its entry, with a reason. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.void_ar_invoice(uuid, date, text) from public;
grant execute on function app.void_ar_invoice(uuid, date, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Payables: book a bill, pay it, void it
-- ---------------------------------------------------------------------------

create function app.record_ap_bill(
  p_organization_id uuid,
  p_bill_number text,
  p_vendor_name text,
  p_vendor_tax_id text,
  p_bill_date date,
  p_due_date date,
  p_currency text,
  p_amount_minor bigint,
  p_expense_account_code text default '5000',
  p_description text default null,
  p_source_type text default null,
  p_source_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  bill_id uuid := gen_random_uuid();
  number text := btrim(coalesce(p_bill_number, ''));
  vendor text := btrim(coalesce(p_vendor_name, ''));
  expense_id uuid;
  payable_id uuid;
  entry_id uuid;
begin
  if p_organization_id is null
     or acting is null
     or not finance.caller_keeps_the_books(p_organization_id, 'finance.manage_accounting') then
    raise exception 'a bill cannot be recorded there'
      using errcode = '42501';
  end if;

  if char_length(number) not between 1 and 64
     or char_length(vendor) not between 1 and 200
     or p_bill_date is null or p_due_date is null or p_due_date < p_bill_date
     or p_currency is null or p_currency !~ '^[A-Z]{3}$'
     or p_amount_minor is null or p_amount_minor <= 0
     or p_amount_minor > 1000000000000000
     or (p_source_type is null) <> (p_source_id is null) then
    raise exception 'a bill has a number, a vendor, dates in order, a currency and a positive whole amount'
      using errcode = 'RZA02';
  end if;

  perform finance.ensure_default_accounts(p_organization_id);
  expense_id := finance.account_id_by_code(p_organization_id, coalesce(p_expense_account_code, '5000'), 'expense');
  payable_id := finance.account_id_by_code(p_organization_id, '2000', 'liability');

  if expense_id is null or payable_id is null then
    raise exception 'the expense account is not one of this Organization''s active expense accounts'
      using errcode = 'RZA02';
  end if;

  entry_id := finance.post_two_line_entry(
    p_organization_id, p_bill_date, p_currency,
    'Bill ' || number || ' from ' || vendor,
    'ap_bill', bill_id, expense_id, payable_id, p_amount_minor, acting);

  begin
    insert into finance.ap_bills
      (id, organization_id, bill_number, vendor_name, vendor_tax_id, bill_date,
       due_date, currency, amount_minor, expense_account_id, description,
       source_type, source_id, journal_entry_id, created_by)
    values
      (bill_id, p_organization_id, number, vendor,
       nullif(btrim(p_vendor_tax_id), ''), p_bill_date, p_due_date, p_currency,
       p_amount_minor, expense_id, nullif(btrim(p_description), ''),
       p_source_type, p_source_id, entry_id, acting);
  exception when unique_violation then
    raise exception 'that vendor already has a bill with that number, or the source is already booked'
      using errcode = 'RZA04';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values
    (p_organization_id, acting, 'ap.bill_recorded', 'ap_bill', bill_id,
     jsonb_build_object('billNumber', number, 'currency', p_currency,
                        'amountMinor', p_amount_minor, 'journalEntryId', entry_id));

  return bill_id;
end;
$$;

comment on function app.record_ap_bill(uuid, text, text, text, date, date, text, bigint, text, text, text, uuid) is
  'Books a supplier bill and posts Dr the expense account, Cr Accounts Payable, dated on the bill date. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.record_ap_bill(uuid, text, text, text, date, date, text, bigint, text, text, text, uuid) from public;
grant execute on function app.record_ap_bill(uuid, text, text, text, date, date, text, bigint, text, text, text, uuid) to ranza_app;

create function app.record_ap_payment(
  p_bill_id uuid,
  p_amount_minor bigint,
  p_payment_date date,
  p_method text,
  p_reference text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  bill record;
  existing record;
  paid bigint;
  settlement_id uuid;
  payable_id uuid;
  entry_id uuid;
  allocation_id uuid := gen_random_uuid();
begin
  select b.id, b.organization_id, b.bill_number, b.vendor_name, b.currency,
         b.amount_minor, b.bill_date
    into bill
    from finance.ap_bills as b
   where b.id = p_bill_id
     for update;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(bill.organization_id, 'finance.manage_accounting') then
    raise exception 'a payment cannot be recorded there'
      using errcode = '42501';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000000
     or p_payment_date is null or p_payment_date < bill.bill_date
     or p_payment_date > app.hr_today(bill.organization_id, null)
     or p_method is null or p_method not in ('cash', 'bank_transfer', 'card')
     or p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100
     or (p_reference is not null and char_length(btrim(p_reference)) > 200) then
    raise exception 'a payment is a positive whole amount, dated between the bill and today, with a method and a key'
      using errcode = 'RZA02';
  end if;

  select a.id, a.bill_id, a.amount_minor, a.payment_date, a.method
    into existing
    from finance.ap_allocations as a
   where a.organization_id = bill.organization_id
     and a.idempotency_key = p_idempotency_key;

  if found then
    if existing.bill_id = bill.id
       and existing.amount_minor = p_amount_minor
       and existing.payment_date = p_payment_date
       and existing.method = p_method then
      return existing.id;
    end if;
    raise exception 'that key was used for a different payment'
      using errcode = 'RZA04';
  end if;

  if exists (select 1 from finance.ap_bill_voids as v where v.bill_id = bill.id) then
    raise exception 'bill % is void and takes no payment', bill.bill_number
      using errcode = 'RZA05';
  end if;

  select coalesce(sum(a.amount_minor), 0)
    into paid
    from finance.ap_allocations as a
   where a.bill_id = bill.id;

  if paid + p_amount_minor > bill.amount_minor then
    raise exception 'that is more than the % still owed on bill %',
      bill.amount_minor - paid, bill.bill_number
      using errcode = 'RZA06';
  end if;

  perform finance.ensure_default_accounts(bill.organization_id);
  settlement_id := finance.account_id_by_code(bill.organization_id, finance.settlement_account_code(p_method), 'asset');
  payable_id := finance.account_id_by_code(bill.organization_id, '2000', 'liability');

  if settlement_id is null or payable_id is null then
    raise exception 'the settlement account is missing or inactive'
      using errcode = 'RZA02';
  end if;

  entry_id := finance.post_two_line_entry(
    bill.organization_id, p_payment_date, bill.currency,
    'Payment of bill ' || bill.bill_number,
    'ap_allocation', allocation_id, payable_id, settlement_id, p_amount_minor, acting);

  insert into finance.ap_allocations
    (id, organization_id, bill_id, amount_minor, payment_date, method,
     reference, idempotency_key, journal_entry_id, created_by)
  values
    (allocation_id, bill.organization_id, bill.id, p_amount_minor,
     p_payment_date, p_method, nullif(btrim(p_reference), ''), p_idempotency_key,
     entry_id, acting);

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values
    (bill.organization_id, acting, 'ap.payment_recorded', 'ap_bill', bill.id,
     jsonb_build_object('allocationId', allocation_id, 'amountMinor', p_amount_minor,
                        'method', p_method, 'journalEntryId', entry_id));

  return allocation_id;
end;
$$;

comment on function app.record_ap_payment(uuid, bigint, date, text, text, text) is
  'Pays a bill, locked first, never beyond what is owed, and posts Dr Accounts Payable, Cr the cash account the method settles into. A repeated key with the same content returns the payment that exists. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.record_ap_payment(uuid, bigint, date, text, text, text) from public;
grant execute on function app.record_ap_payment(uuid, bigint, date, text, text, text) to ranza_app;

create function app.void_ap_bill(
  p_bill_id uuid,
  p_void_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  bill record;
  reason text := btrim(coalesce(p_reason, ''));
  mirror_id uuid;
begin
  select b.id, b.organization_id, b.bill_number, b.bill_date, b.journal_entry_id
    into bill
    from finance.ap_bills as b
   where b.id = p_bill_id
     for update;

  if not found
     or acting is null
     or not finance.caller_keeps_the_books(bill.organization_id, 'finance.manage_accounting') then
    raise exception 'a bill cannot be voided there'
      using errcode = '42501';
  end if;

  if char_length(reason) not between 3 and 2000
     or p_void_date is null or p_void_date < bill.bill_date then
    raise exception 'a void states its reason and is dated on or after the bill'
      using errcode = 'RZA02';
  end if;

  if exists (select 1 from finance.ap_bill_voids as v where v.bill_id = bill.id) then
    raise exception 'bill % is already void', bill.bill_number
      using errcode = 'RZA04';
  end if;

  if exists (select 1 from finance.ap_allocations as a where a.bill_id = bill.id) then
    raise exception 'bill % has payments against it and cannot be voided', bill.bill_number
      using errcode = 'RZA05';
  end if;

  mirror_id := finance.post_mirror_entry(
    bill.journal_entry_id, 'ap_bill_void', bill.id, p_void_date,
    'Void of bill ' || bill.bill_number, acting);

  insert into finance.ap_bill_voids
    (bill_id, organization_id, reason, voided_by, journal_entry_id)
  values
    (bill.id, bill.organization_id, reason, acting, mirror_id);

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (bill.organization_id, acting, 'ap.bill_voided', 'ap_bill', bill.id,
     reason, jsonb_build_object('billNumber', bill.bill_number,
                                'reversalEntryId', mirror_id));

  return mirror_id;
end;
$$;

comment on function app.void_ap_bill(uuid, date, text) is
  'Voids a bill nothing has been paid by posting the exact mirror of its entry, with a reason. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.void_ap_bill(uuid, date, text) from public;
grant execute on function app.void_ap_bill(uuid, date, text) to ranza_app;
