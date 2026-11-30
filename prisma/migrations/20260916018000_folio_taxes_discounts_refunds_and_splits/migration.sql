-- Folio financial completeness: taxes, a charge catalogue, discounts, credits,
-- refunds, split folios and receipts (blueprint 5.9, ADR 0072).
--
-- Hand-written; Prisma models the tables and columns (schema.prisma carries
-- them), everything else here is SQL it cannot express.
--
-- ON THE NUMBER. 018000 to 018400 belong to this lane.
--
-- Four decisions this file makes, recorded in
-- docs/adr/0072-folio-taxes-deposits-splits-cashier-shifts-and-guided-onboarding.md:
--
--   1. The balance is still exactly sum(amount_minor) (ADR 0015). Nine line
--      types now exist, and each has one sign: charge and tax and refund and
--      transfer_in are positive; payment, discount, credit and transfer_out are
--      negative; a reversal is the opposite sign of the line it cancels.
--   2. Only `charge`, `payment` and `reversal` can be inserted by a Staff
--      Member's own connection. Every other type is written by a function that
--      checks its caller, because each carries a rule a policy cannot hold: a
--      refund is bounded by what was paid, a discount by what is owed, a
--      transfer is two lines or none. The insert policy keeps its `else false`.
--   3. Tax is an integer computed once, at posting, and written as its own
--      line pointing at the charge it taxes. Rates are basis points. Changing
--      a rate later restates nothing: the amount is on the line.
--   4. A Stay may hold several Folios, exactly one of them primary. Every
--      lookup of "the Stay's Folio" that already existed now names the primary
--      one, so a second Folio can never duplicate a row or take a payment meant
--      for the Guest.

-- ---------------------------------------------------------------------------
-- Split Folios
-- ---------------------------------------------------------------------------

alter table public.folios
  add column folio_label text not null default 'Primary',
  add column billing_party_name text,
  add column billing_tax_id text,
  add column is_primary boolean not null default true;

alter table public.folios
  add constraint folios_label_check
    check (char_length(btrim(folio_label)) between 1 and 60),
  add constraint folios_billing_party_check
    check (billing_party_name is null or char_length(btrim(billing_party_name)) between 1 and 200),
  add constraint folios_billing_tax_id_check
    check (billing_tax_id is null or char_length(btrim(billing_tax_id)) between 1 and 40),
  -- A secondary Folio exists to bill somebody, so it names who.
  add constraint folios_secondary_names_a_party
    check (is_primary or billing_party_name is not null);

-- The single-Folio-per-Stay index becomes single-PRIMARY-Folio-per-Stay.
drop index public.folios_stay_id_property_id_organization_id_key;

create unique index folios_stay_id_property_id_organization_id_key
  on public.folios (stay_id, property_id, organization_id)
  where is_primary;

-- Scoped like the primary-Folio index, so a Folio aimed at another
-- Organization's Stay is refused by the composite foreign key and not first by
-- an index that never needed to see it.
create unique index folios_stay_label_key
  on public.folios (stay_id, property_id, organization_id, lower(btrim(folio_label)));

comment on index public.folios_stay_id_property_id_organization_id_key is
  'One PRIMARY Folio per Stay. Split Folios (blueprint 5.9) are secondary: they carry is_primary = false and are never what check-out, room nights, instalments or the Resident Portal mean by "the Stay''s Folio".';

comment on column public.folios.is_primary is
  'True for the Folio opened with the Stay. Every existing lookup of the Stay''s Folio filters on it; a secondary Folio (company billing, incidentals) is opened by app.open_split_folio().';

-- ---------------------------------------------------------------------------
-- Property tax rules
-- ---------------------------------------------------------------------------

create table public.property_tax_rules (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  name text not null,
  tax_type text not null,
  rate_bps integer not null,
  is_inclusive boolean not null default false,
  applies_to_category text not null default 'all',
  is_active boolean not null default true,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,
  constraint property_tax_rules_pkey primary key (id),
  constraint property_tax_rules_code_check check (code ~ '^[A-Z0-9_]{2,32}$'),
  constraint property_tax_rules_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint property_tax_rules_type_check
    check (tax_type in ('vat', 'accommodation_tax', 'city_tax', 'other')),
  -- Basis points: 10% is 1000. An integer, never a fraction somebody scales.
  constraint property_tax_rules_rate_check check (rate_bps >= 0 and rate_bps <= 10000),
  constraint property_tax_rules_category_check
    check (applies_to_category in ('room', 'incidental', 'all')),
  constraint property_tax_rules_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict
);

create unique index property_tax_rules_id_property_id_organization_id_key
  on public.property_tax_rules (id, property_id, organization_id);
create unique index property_tax_rules_property_code_key
  on public.property_tax_rules (property_id, code);

comment on table public.property_tax_rules is
  'A tax a Property charges, as basis points. A rule is deactivated, never deleted: the lines it produced keep pointing at it.';

alter table public.property_tax_rules enable row level security;
alter table public.property_tax_rules force row level security;

create policy property_tax_rules_read_accessible_property
  on public.property_tax_rules for select
  using (property_id in (select app.accessible_property_ids()));

create policy property_tax_rules_insert_configuration
  on public.property_tax_rules for insert
  with check (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  );

create policy property_tax_rules_update_configuration
  on public.property_tax_rules for update
  using (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  )
  with check (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  );

grant select on public.property_tax_rules to ranza_app;
grant insert (organization_id, property_id, code, name, tax_type, rate_bps,
              is_inclusive, applies_to_category)
  on public.property_tax_rules to ranza_app;
grant update (name, tax_type, rate_bps, is_inclusive, applies_to_category,
              is_active, updated_at)
  on public.property_tax_rules to ranza_app;

-- ---------------------------------------------------------------------------
-- Property charge catalogue (RANZ-80)
-- ---------------------------------------------------------------------------

create table public.property_charge_items (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  code text not null,
  name text not null,
  category text not null,
  default_amount_minor bigint not null,
  currency char(3) not null,
  tax_rule_id uuid,
  is_active boolean not null default true,
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,
  constraint property_charge_items_pkey primary key (id),
  constraint property_charge_items_code_check check (code ~ '^[A-Z0-9_]{2,32}$'),
  constraint property_charge_items_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint property_charge_items_category_check
    check (category in ('minibar', 'laundry', 'parking', 'extra_bed', 'key_card', 'dining', 'other')),
  constraint property_charge_items_amount_check
    check (default_amount_minor > 0 and default_amount_minor <= 1000000000000),
  constraint property_charge_items_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint property_charge_items_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict,
  constraint property_charge_items_tax_rule_fkey
    foreign key (tax_rule_id, property_id, organization_id)
    references public.property_tax_rules (id, property_id, organization_id) on delete restrict
);

create unique index property_charge_items_id_property_id_organization_id_key
  on public.property_charge_items (id, property_id, organization_id);
create unique index property_charge_items_property_code_key
  on public.property_charge_items (property_id, code);

comment on table public.property_charge_items is
  'What a Property sells at the desk, with a default price and tax rule, so an incidental is one click and not a typed description (RANZ-80).';

-- The currency is the Property's, never the caller's: a catalogue priced in a
-- currency the Folios do not hold would post a number in the wrong unit.
create function public.charge_item_is_priced_in_the_propertys_currency()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  select property.currency into new.currency
    from public.properties as property
   where property.id = new.property_id
     and property.organization_id = new.organization_id;
  if new.currency is null then
    raise exception 'that Property is not reachable'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger property_charge_items_currency
  before insert on public.property_charge_items
  for each row
  execute function public.charge_item_is_priced_in_the_propertys_currency();

alter table public.property_charge_items enable row level security;
alter table public.property_charge_items force row level security;

create policy property_charge_items_read_accessible_property
  on public.property_charge_items for select
  using (property_id in (select app.accessible_property_ids()));

create policy property_charge_items_insert_configuration
  on public.property_charge_items for insert
  with check (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  );

create policy property_charge_items_update_configuration
  on public.property_charge_items for update
  using (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  )
  with check (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and app.has_organization_permission(organization_id, 'configuration.manage')
  );

grant select on public.property_charge_items to ranza_app;
grant insert (organization_id, property_id, code, name, category,
              default_amount_minor, currency, tax_rule_id)
  on public.property_charge_items to ranza_app;
grant update (name, category, default_amount_minor, tax_rule_id, is_active, updated_at)
  on public.property_charge_items to ranza_app;

-- ---------------------------------------------------------------------------
-- The line grows: nine types, a parent, a tax rule, a key, an actor
-- ---------------------------------------------------------------------------

alter table public.folio_lines
  add column charge_category text,
  add column tax_rule_id uuid,
  -- The line this one hangs off: a tax line's charge, a discount's charge, the
  -- charge a transfer_out moves. Same Folio, by the composite foreign key.
  add column parent_line_id uuid,
  add column idempotency_key text,
  -- Who posted it, stamped by a trigger from the request context and never
  -- supplied. Null for what the system posts (room nights, instalments).
  add column posted_by uuid,
  -- Shared by the two halves of one transfer.
  add column transfer_pair_id uuid;

alter table public.folio_lines
  drop constraint folio_lines_type_check,
  drop constraint folio_lines_source_check;

alter table public.folio_lines
  add constraint folio_lines_source_check
    check (source is null or (source in ('room_night', 'instalment') and line_type = 'charge')),
  add constraint folio_lines_type_check
    check (
      (line_type = 'charge' and amount_minor > 0 and reverses_line_id is null and payment_method is null)
      or (line_type = 'payment' and amount_minor < 0 and reverses_line_id is null and payment_method is not null)
      or (line_type = 'reversal' and amount_minor <> 0 and reverses_line_id is not null and payment_method is null)
      or (line_type = 'tax' and amount_minor > 0 and reverses_line_id is null and payment_method is null
          and parent_line_id is not null and tax_rule_id is not null)
      or (line_type in ('discount', 'credit') and amount_minor < 0 and reverses_line_id is null
          and payment_method is null)
      or (line_type = 'refund' and amount_minor > 0 and reverses_line_id is null
          and payment_method is not null)
      or (line_type = 'transfer_out' and amount_minor < 0 and reverses_line_id is null
          and payment_method is null and parent_line_id is not null and transfer_pair_id is not null)
      or (line_type = 'transfer_in' and amount_minor > 0 and reverses_line_id is null
          and payment_method is null and transfer_pair_id is not null)
    ),
  add constraint folio_lines_payment_method_check_v2
    check (payment_method is null or payment_method in ('cash', 'card', 'bank_transfer', 'other', 'deposit')),
  add constraint folio_lines_charge_category_check
    check (charge_category is null
           or charge_category in ('room', 'minibar', 'laundry', 'parking', 'extra_bed', 'key_card', 'dining', 'other')),
  add constraint folio_lines_idempotency_key_check
    check (idempotency_key is null or char_length(idempotency_key) between 8 and 120),
  -- Only a payment may be settled out of a security deposit.
  add constraint folio_lines_deposit_is_a_payment
    check (payment_method is distinct from 'deposit' or line_type in ('payment', 'reversal')),
  add constraint folio_lines_parent_fkey
    foreign key (parent_line_id, folio_id)
    references public.folio_lines (id, folio_id) on delete restrict,
  add constraint folio_lines_tax_rule_fkey
    foreign key (tax_rule_id, property_id, organization_id)
    references public.property_tax_rules (id, property_id, organization_id) on delete restrict;

alter table public.folio_lines drop constraint folio_lines_payment_method_check;
alter table public.folio_lines
  rename constraint folio_lines_payment_method_check_v2 to folio_lines_payment_method_check;

-- A payment or a refund or a charge posted twice by a retry is one line.
create unique index folio_lines_idempotency_key
  on public.folio_lines (folio_id, idempotency_key)
  where idempotency_key is not null;

create index folio_lines_parent_idx
  on public.folio_lines (parent_line_id)
  where parent_line_id is not null;

create index folio_lines_transfer_pair_idx
  on public.folio_lines (transfer_pair_id)
  where transfer_pair_id is not null;

comment on column public.folio_lines.parent_line_id is
  'The line this one hangs off, on the same Folio: the charge a tax line taxes, the charge a discount reduces, the line a transfer_out moves.';
comment on column public.folio_lines.posted_by is
  'The Staff Member whose request posted the line, stamped by trigger from app.current_user_id(). Null for what the system posts. What a cashier shift sums.';
comment on column public.folio_lines.idempotency_key is
  'Supplied by the caller so a retried payment, refund or taxed charge is one line, not two.';

-- The actor is the request context, not an argument.
create function public.folio_line_is_stamped_with_its_actor()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.posted_by := app.current_user_id();
  return new;
end;
$$;

create trigger folio_lines_stamped
  before insert on public.folio_lines
  for each row
  execute function public.folio_line_is_stamped_with_its_actor();

-- Correcting a line keeps its dependants honest. A charge cannot be reversed
-- while a tax or discount line still hangs off it, or the tax would stay on the
-- bill for a charge that is gone: reverse the dependants, then the charge. A
-- charge whose money has been moved to another Folio is corrected by reversing
-- the transfer first (app.reverse_folio_transfer).
create function public.folio_line_reversal_leaves_no_orphan()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.reverses_line_id is null then
    return new;
  end if;

  if exists (
    select 1
      from public.folio_lines as child
     where child.parent_line_id = new.reverses_line_id
       and child.line_type in ('tax', 'discount', 'credit')
       and not exists (
         select 1 from public.folio_lines as undone
          where undone.reverses_line_id = child.id
       )
  ) then
    raise exception 'reverse the tax and discount lines of that line first'
      using errcode = 'RZT07';
  end if;

  if exists (
    select 1
      from public.folio_lines as moved
     where moved.parent_line_id = new.reverses_line_id
       and moved.line_type = 'transfer_out'
       and not exists (
         select 1 from public.folio_lines as undone
          where undone.reverses_line_id = moved.id
       )
  ) then
    raise exception 'that line has been transferred to another Folio; reverse the transfer first'
      using errcode = 'RZT07';
  end if;

  return new;
end;
$$;

create trigger folio_lines_reversal_leaves_no_orphan
  before insert on public.folio_lines
  for each row
  execute function public.folio_line_reversal_leaves_no_orphan();

-- A transfer is reversed as a pair and a deposit settlement is undone by the
-- deposit, so a Staff Member's own connection may not reverse either of those
-- lines. A definer, because the policy below cannot read the Folio's lines
-- without asking its own policies: that recursion is refused by Postgres. It
-- answers one yes or no about a line and writes nothing.
create function app.line_is_corrected_elsewhere(p_line_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.folio_lines as original
     where original.id = p_line_id
       and (original.line_type in ('transfer_out', 'transfer_in')
            or original.payment_method = 'deposit')
  );
$$;

revoke execute on function app.line_is_corrected_elsewhere(uuid) from public;
grant execute on function app.line_is_corrected_elsewhere(uuid) to ranza_app;

-- The insert policy keeps its `else false`: refund, discount, credit, tax and
-- transfer lines come only from the functions below. It also refuses, to a Staff
-- Member's own connection, the two reversals whose other half lives elsewhere.
drop policy folio_lines_insert_finance on public.folio_lines;
create policy folio_lines_insert_finance
  on public.folio_lines for insert
  with check (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and payment_method is distinct from 'deposit'
    and case line_type
          when 'payment' then app.has_organization_permission(organization_id, 'finance.post_payment')
          when 'charge' then app.has_organization_permission(organization_id, 'finance.post_charge')
          when 'reversal' then
            (app.has_organization_permission(organization_id, 'finance.reverse_charge')
             or app.has_organization_permission(organization_id, 'finance.reverse_payment'))
            and not app.line_is_corrected_elsewhere(reverses_line_id)
          else false
        end
  );

comment on policy folio_lines_insert_finance on public.folio_lines is
  'A Staff Member inserts a charge (finance.post_charge), a payment (finance.post_payment) or a reversal (finance.reverse_charge or finance.reverse_payment), behind the gates can_use_capability carries (ADR 0012). Every other line type, a deposit settlement and the reversal of a transfer come only from app functions that check their caller (ADR 0072).';

-- ---------------------------------------------------------------------------
-- Receipts
-- ---------------------------------------------------------------------------

create table public.property_receipt_counters (
  organization_id uuid not null,
  property_id uuid not null,
  sequence_year integer not null,
  last_number integer not null default 0,
  constraint property_receipt_counters_pkey primary key (property_id, sequence_year),
  constraint property_receipt_counters_number_check check (last_number >= 0),
  constraint property_receipt_counters_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict
);

alter table public.property_receipt_counters enable row level security;
alter table public.property_receipt_counters force row level security;
-- No policy and no grant: the counter moves only inside app.issue_folio_receipt.

create table public.folio_receipts (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  folio_id uuid not null,
  receipt_number text not null,
  sequence_year integer not null,
  sequence_number integer not null,
  -- The newest line the receipt covers. Issuing again with nothing new posted
  -- returns the same receipt, so a refresh never burns a number.
  last_line_id uuid not null,
  balance_minor bigint not null,
  issued_by uuid,
  issued_at timestamptz(6) not null default current_timestamp,
  constraint folio_receipts_pkey primary key (id),
  constraint folio_receipts_folio_fkey
    foreign key (folio_id, property_id, organization_id)
    references public.folios (id, property_id, organization_id) on delete restrict,
  constraint folio_receipts_last_line_fkey
    foreign key (last_line_id, folio_id)
    references public.folio_lines (id, folio_id) on delete restrict
);

create unique index folio_receipts_number_key
  on public.folio_receipts (property_id, receipt_number);
create unique index folio_receipts_sequence_key
  on public.folio_receipts (property_id, sequence_year, sequence_number);
create unique index folio_receipts_folio_line_key
  on public.folio_receipts (folio_id, last_line_id);

create function public.folio_receipts_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'public.folio_receipts is append-only: issue a new receipt'
    using errcode = '42501';
end;
$$;

create trigger folio_receipts_append_only
  before update or delete on public.folio_receipts
  for each statement
  execute function public.folio_receipts_forbid_rewrite();

alter table public.folio_receipts enable row level security;
alter table public.folio_receipts force row level security;

create policy folio_receipts_read_accessible_property
  on public.folio_receipts for select
  using (property_id in (select app.accessible_property_ids()));

grant select on public.folio_receipts to ranza_app;

comment on table public.folio_receipts is
  'An issued, numbered statement of a Folio. Numbers are monotonic per Property and year with no gaps (property_receipt_counters). Written only by app.issue_folio_receipt().';

-- ---------------------------------------------------------------------------
-- The ledger knows every line type
-- ---------------------------------------------------------------------------

create or replace function finance.ensure_default_accounts(p_organization_id uuid)
returns void
language plpgsql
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
    (p_organization_id, '2200', 'Tax Payable', 'liability', 'credit'),
    (p_organization_id, '2300', 'Guest Deposits Held', 'liability', 'credit'),
    (p_organization_id, '4000', 'Accommodation Revenue', 'revenue', 'credit'),
    (p_organization_id, '4100', 'Other Revenue', 'revenue', 'credit'),
    (p_organization_id, '4900', 'Discounts and Allowances', 'revenue', 'debit')
  on conflict (organization_id, code) do nothing;
end;
$$;

-- The accounts a line of this kind moves, in the direction of the line itself:
-- what a positive-amount line debits and credits, or a negative one credits and
-- debits. One place, so a reversal is exactly the swap of what it cancels.
create function app.ledger_codes_for_line(
  p_line_type text,
  p_payment_method text,
  p_source text,
  out debit_code text,
  out credit_code text
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  cash_code text := case p_payment_method
                      when 'card' then '1020'
                      when 'bank_transfer' then '1010'
                      when 'deposit' then '2300'
                      else '1000'
                    end;
begin
  case p_line_type
    when 'charge' then
      debit_code := '1200';
      credit_code := case when p_source in ('room_night', 'instalment') then '4000' else '4100' end;
    when 'tax' then
      debit_code := '1200';
      credit_code := '2200';
    when 'discount', 'credit' then
      debit_code := '4900';
      credit_code := '1200';
    when 'payment' then
      debit_code := cash_code;
      credit_code := '1200';
    when 'refund' then
      debit_code := '1200';
      credit_code := cash_code;
    when 'transfer_in' then
      debit_code := '1200';
      credit_code := '1250';
    when 'transfer_out' then
      debit_code := '1250';
      credit_code := '1200';
    else
      raise exception 'a % line has no ledger posting', p_line_type
        using errcode = '22023';
  end case;
end;
$$;

create or replace function app.post_folio_line_to_ledger(target_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  event_organization uuid;
  event_kind text;
  event_line text;
  posted record;
  reversed record;
  debit_code text;
  credit_code text;
  debit_account uuid;
  credit_account uuid;
  magnitude bigint;
  entry_id uuid;
begin
  if acting_organization is null then
    raise exception 'posting to the ledger requires a worker context'
      using errcode = '42501';
  end if;

  select event.organization_id, event.event_type, event.payload ->> 'lineId'
    into event_organization, event_kind, event_line
    from outbox.events as event
   where event.id = target_event_id;

  if not found then
    raise exception 'there is no outbox event %', target_event_id
      using errcode = 'P0002';
  end if;

  if event_organization <> acting_organization then
    raise exception 'that event belongs to another Organization'
      using errcode = '42501';
  end if;

  if event_kind <> 'folio.line_posted' then
    raise exception 'event % is a %, and only folio.line_posted is posted to the ledger',
      target_event_id, event_kind
      using errcode = '22023';
  end if;

  if event_line is null then
    raise exception 'folio.line_posted event % names no lineId to post', target_event_id
      using errcode = '22023';
  end if;

  select line.id, line.folio_id, line.line_type, line.description,
         line.amount_minor, line.payment_method, line.reverses_line_id,
         line.source, line.posted_at, line.business_date,
         folio.currency::text as currency,
         property.timezone, property.business_date_cutoff
    into posted
    from public.folio_lines as line
    join public.folios as folio on folio.id = line.folio_id
    join public.properties as property on property.id = line.property_id
   where line.id = event_line::uuid
     and line.organization_id = acting_organization;

  if not found then
    raise exception 'event % names Folio line %, which this Organization does not have',
      target_event_id, event_line
      using errcode = 'P0002';
  end if;

  magnitude := abs(posted.amount_minor);

  if posted.line_type = 'reversal' then
    select original.line_type, original.payment_method, original.source
      into reversed
      from public.folio_lines as original
     where original.id = posted.reverses_line_id
       and original.folio_id = posted.folio_id;

    if reversed.line_type is null then
      raise exception 'Folio line % reverses a line that is not on its Folio', posted.id
        using errcode = '22023';
    end if;

    -- The reversal is the swap of what the reversed line posted.
    select codes.credit_code, codes.debit_code
      into debit_code, credit_code
      from app.ledger_codes_for_line(
             reversed.line_type, reversed.payment_method, reversed.source) as codes;
  else
    select codes.debit_code, codes.credit_code
      into debit_code, credit_code
      from app.ledger_codes_for_line(
             posted.line_type, posted.payment_method, posted.source) as codes;
  end if;

  perform finance.ensure_default_accounts(acting_organization);

  select account.id into debit_account
    from finance.accounts as account
   where account.organization_id = acting_organization
     and account.code = debit_code
     and account.is_active;

  select account.id into credit_account
    from finance.accounts as account
   where account.organization_id = acting_organization
     and account.code = credit_code
     and account.is_active;

  if debit_account is null or credit_account is null then
    raise exception 'account % or % is missing or inactive for this Organization',
      debit_code, credit_code
      using errcode = '22023';
  end if;

  insert into finance.journal_entries
    (organization_id, entry_date, currency, description, source_type, source_id)
  values (
    acting_organization,
    coalesce(
      posted.business_date,
      app.business_date(posted.posted_at, posted.timezone, posted.business_date_cutoff)
    ),
    posted.currency,
    btrim(posted.description),
    'folio_line',
    posted.id
  )
  on conflict (organization_id, source_type, source_id) do nothing
  returning id into entry_id;

  if entry_id is null then
    select entry.id into entry_id
      from finance.journal_entries as entry
     where entry.organization_id = acting_organization
       and entry.source_type = 'folio_line'
       and entry.source_id = posted.id;
    return entry_id;
  end if;

  insert into finance.journal_lines
    (organization_id, journal_entry_id, account_id, direction, amount_minor,
     description, line_number)
  values
    (acting_organization, entry_id, debit_account, 'debit', magnitude,
     btrim(posted.description), 1),
    (acting_organization, entry_id, credit_account, 'credit', magnitude,
     btrim(posted.description), 2);

  return entry_id;
end;
$$;

comment on function app.post_folio_line_to_ledger(uuid) is
  'Posts the journal entry a Folio line owes, derived from folio_lines and never from the event payload, for all nine line types and their reversals (ADR 0072). The only way the ledger is written; ranza_worker alone may execute it (ADR 0027, ADR 0042).';

-- ---------------------------------------------------------------------------
-- Tax arithmetic: one rule, in one place
-- ---------------------------------------------------------------------------

-- Integer half-up, no floats. Exclusive: the amount is the net and the tax is
-- added on top. Inclusive: the amount is the gross, the tax is extracted from
-- it and the net is what is left, so net + tax is always exactly the amount.
--   exclusive tax = round_half_up(net * bps / 10000)
--   inclusive tax = round_half_up(gross * bps / (10000 + bps))
-- Both written as (2 * numerator + denominator) / (2 * denominator), which is
-- half-up for a positive numerator with no fractional intermediate.
create function app.tax_split(
  p_amount_minor bigint,
  p_rate_bps integer,
  p_is_inclusive boolean,
  out net_minor bigint,
  out tax_minor bigint
)
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000 then
    raise exception 'a taxable amount is a positive whole number of minor units'
      using errcode = '23514';
  end if;
  if p_rate_bps is null or p_rate_bps < 0 or p_rate_bps > 10000 then
    raise exception 'a tax rate is between 0 and 10000 basis points'
      using errcode = '23514';
  end if;

  if p_is_inclusive then
    tax_minor := (2 * p_amount_minor * p_rate_bps + (10000 + p_rate_bps))
                 / (2 * (10000 + p_rate_bps));
    net_minor := p_amount_minor - tax_minor;
  else
    tax_minor := (2 * p_amount_minor * p_rate_bps + 10000) / 20000;
    net_minor := p_amount_minor;
  end if;
end;
$$;

comment on function app.tax_split(bigint, integer, boolean) is
  'The one tax rule: integer half-up on basis points; net + tax equals the entered amount when inclusive and net equals it when exclusive.';

-- ---------------------------------------------------------------------------
-- Posting a taxed charge: the charge and its tax, or neither
-- ---------------------------------------------------------------------------

create function app.post_taxed_charge(
  p_folio_id uuid,
  p_description text,
  p_amount_minor bigint,
  p_tax_rule_id uuid,
  p_charge_item_id uuid,
  p_idempotency_key text
)
returns table (
  out_charge_line_id uuid,
  out_tax_line_id uuid,
  out_net_minor bigint,
  out_tax_minor bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  target record;
  item record;
  rule record;
  wording text := pg_catalog.btrim(coalesce(p_description, ''));
  amount bigint := p_amount_minor;
  rule_id uuid := p_tax_rule_id;
  category text := 'other';
  net bigint;
  tax bigint;
  charge_id uuid;
  tax_id uuid;
  existing uuid;
begin
  select f.id, f.organization_id, f.property_id, f.stay_id, f.status
    into target
    from public.folios as f
   where f.id = p_folio_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(target.organization_id, 'finance.post_charge') then
    raise exception 'that Folio cannot take a charge'
      using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(target.stay_id::text));

  if p_idempotency_key is not null then
    select line.id into existing
      from public.folio_lines as line
     where line.folio_id = p_folio_id
       and line.idempotency_key = p_idempotency_key;
    if found then
      return query
        select line.id,
               (select tax.id from public.folio_lines as tax
                 where tax.parent_line_id = line.id and tax.line_type = 'tax'
                 order by tax.posted_at, tax.id limit 1),
               line.amount_minor,
               coalesce((select sum(tax.amount_minor)::bigint from public.folio_lines as tax
                          where tax.parent_line_id = line.id and tax.line_type = 'tax'), 0)
          from public.folio_lines as line
         where line.id = existing;
      return;
    end if;
  end if;

  if p_charge_item_id is not null then
    select i.* into item
      from public.property_charge_items as i
     where i.id = p_charge_item_id
       and i.property_id = target.property_id
       and i.organization_id = target.organization_id;
    if not found or not item.is_active then
      raise exception 'that catalogue item is not available at this Property'
        using errcode = 'RZT04';
    end if;
    if wording = '' then wording := item.name; end if;
    if amount is null then amount := item.default_amount_minor; end if;
    if rule_id is null then rule_id := item.tax_rule_id; end if;
    category := item.category;
  end if;

  if pg_catalog.char_length(wording) not between 1 and 200 then
    raise exception 'a description must be between 1 and 200 characters'
      using errcode = 'RZT01';
  end if;
  if amount is null or amount <= 0 or amount > 1000000000000 then
    raise exception 'a charge is a positive whole number of minor units'
      using errcode = 'RZT01';
  end if;

  if rule_id is not null then
    select r.* into rule
      from public.property_tax_rules as r
     where r.id = rule_id
       and r.property_id = target.property_id
       and r.organization_id = target.organization_id;
    if not found or not rule.is_active then
      raise exception 'that tax rule is not available at this Property'
        using errcode = 'RZT04';
    end if;
    if rule.applies_to_category <> 'all' and rule.applies_to_category <> 'incidental' then
      raise exception 'that tax rule applies to room charges, not to an incidental'
        using errcode = 'RZT04';
    end if;
    select s.net_minor, s.tax_minor into net, tax
      from app.tax_split(amount, rule.rate_bps, rule.is_inclusive) as s;
  else
    net := amount;
    tax := 0;
  end if;

  if net <= 0 then
    raise exception 'the amount leaves nothing to charge once the tax is taken out'
      using errcode = 'RZT01';
  end if;

  insert into public.folio_lines
    (organization_id, property_id, folio_id, line_type, description, amount_minor,
     charge_category, idempotency_key)
  values
    (target.organization_id, target.property_id, p_folio_id, 'charge', wording,
     net, category, p_idempotency_key)
  returning id into charge_id;

  if tax > 0 then
    insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor,
       parent_line_id, tax_rule_id, charge_category)
    values
      (target.organization_id, target.property_id, p_folio_id, 'tax',
       pg_catalog.left(rule.name || ' on ' || wording, 200), tax,
       charge_id, rule.id, category)
    returning id into tax_id;
  end if;

  return query select charge_id, tax_id, net, tax;
end;
$$;

comment on function app.post_taxed_charge(uuid, text, bigint, uuid, uuid, text) is
  'Posts a charge and, when a tax rule applies, its tax line, in one transaction. Needs finance.post_charge and the five gates. Inclusive rules take the entered amount as gross; exclusive ones add tax on top (app.tax_split).';

revoke execute on function app.post_taxed_charge(uuid, text, bigint, uuid, uuid, text) from public;
grant execute on function app.post_taxed_charge(uuid, text, bigint, uuid, uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- A discount or a credit: taking money off what is owed
-- ---------------------------------------------------------------------------

create function app.post_folio_adjustment(
  p_folio_id uuid,
  p_kind text,
  p_amount_minor bigint,
  p_reason text,
  p_parent_line_id uuid,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target record;
  parent record;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  owed bigint;
  already bigint;
  posted_id uuid;
  existing uuid;
begin
  select f.id, f.organization_id, f.property_id, f.stay_id
    into target
    from public.folios as f
   where f.id = p_folio_id;

  -- Taking money off a bill is as sensitive as reversing a charge, so it asks
  -- the same permission (ADR 0041).
  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(target.organization_id, 'finance.reverse_charge') then
    raise exception 'that Folio cannot take an adjustment'
      using errcode = '42501';
  end if;

  if p_kind not in ('discount', 'credit') then
    raise exception 'an adjustment is a discount or a credit'
      using errcode = 'RZT01';
  end if;
  if pg_catalog.char_length(explanation) not between 3 and 180 then
    raise exception 'a reason must be between 3 and 180 characters'
      using errcode = 'RZT01';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000 then
    raise exception 'an adjustment is a positive whole number of minor units'
      using errcode = 'RZT01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(target.stay_id::text));

  if p_idempotency_key is not null then
    select line.id into existing
      from public.folio_lines as line
     where line.folio_id = p_folio_id and line.idempotency_key = p_idempotency_key;
    if found then
      return existing;
    end if;
  end if;

  select coalesce(sum(line.amount_minor), 0)::bigint into owed
    from public.folio_lines as line
   where line.folio_id = p_folio_id;

  -- An adjustment reduces what is owed; it does not mint a credit balance. A
  -- Guest who is owed money is repaid by a refund, which has its own bound.
  if p_amount_minor > owed then
    raise exception 'an adjustment cannot exceed what the Folio owes'
      using errcode = 'RZT03';
  end if;

  if p_parent_line_id is not null then
    select l.id, l.line_type, l.amount_minor into parent
      from public.folio_lines as l
     where l.id = p_parent_line_id and l.folio_id = p_folio_id;
    if not found or parent.line_type <> 'charge'
       or exists (select 1 from public.folio_lines as undone
                   where undone.reverses_line_id = parent.id) then
      raise exception 'an adjustment can hang only off a charge that has not been reversed'
        using errcode = 'RZT05';
    end if;
    select coalesce(sum(-d.amount_minor), 0)::bigint into already
      from public.folio_lines as d
     where d.parent_line_id = parent.id
       and d.line_type in ('discount', 'credit')
       and not exists (select 1 from public.folio_lines as undone
                        where undone.reverses_line_id = d.id);
    if already + p_amount_minor > parent.amount_minor then
      raise exception 'adjustments cannot exceed the charge they reduce'
        using errcode = 'RZT03';
    end if;
  end if;

  insert into public.folio_lines
    (organization_id, property_id, folio_id, line_type, description, amount_minor,
     parent_line_id, idempotency_key)
  values
    (target.organization_id, target.property_id, p_folio_id, p_kind,
     pg_catalog.left(initcap(p_kind) || ': ' || explanation, 200),
     -p_amount_minor, p_parent_line_id, p_idempotency_key)
  returning id into posted_id;

  return posted_id;
end;
$$;

comment on function app.post_folio_adjustment(uuid, text, bigint, text, uuid, text) is
  'Posts a discount or a credit, which only ever reduces what a Folio owes: never beyond the balance, and never beyond the charge it hangs off. Needs finance.reverse_charge and the five gates.';

revoke execute on function app.post_folio_adjustment(uuid, text, bigint, text, uuid, text) from public;
grant execute on function app.post_folio_adjustment(uuid, text, bigint, text, uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- A refund: money back to the Guest, never more than was paid
-- ---------------------------------------------------------------------------

create function app.refund_payment(
  p_folio_id uuid,
  p_amount_minor bigint,
  p_payment_method text,
  p_reason text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target record;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  paid bigint;
  refunded bigint;
  credit_held bigint;
  posted_id uuid;
  existing uuid;
begin
  select f.id, f.organization_id, f.property_id, f.stay_id
    into target
    from public.folios as f
   where f.id = p_folio_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(target.organization_id, 'finance.reverse_payment') then
    raise exception 'that Folio cannot take a refund'
      using errcode = '42501';
  end if;

  if p_payment_method not in ('cash', 'card', 'bank_transfer', 'other') then
    raise exception 'a refund is paid back by cash, card, bank_transfer or other'
      using errcode = 'RZT01';
  end if;
  if pg_catalog.char_length(explanation) not between 3 and 180 then
    raise exception 'a reason must be between 3 and 180 characters'
      using errcode = 'RZT01';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000 then
    raise exception 'a refund is a positive whole number of minor units'
      using errcode = 'RZT01';
  end if;

  -- The Stay's lock first: two refunds taken at once would each read the same
  -- "paid" and both fit under it.
  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(target.stay_id::text));

  if p_idempotency_key is not null then
    select line.id into existing
      from public.folio_lines as line
     where line.folio_id = p_folio_id and line.idempotency_key = p_idempotency_key;
    if found then
      return existing;
    end if;
  end if;

  -- Paid, net of payments that were reversed; refunded, net of refunds that were.
  select coalesce(sum(-line.amount_minor) filter (where line.line_type = 'payment'), 0)
         + coalesce(sum(-line.amount_minor) filter (
             where line.line_type = 'reversal' and original.line_type = 'payment'), 0),
         coalesce(sum(line.amount_minor) filter (where line.line_type = 'refund'), 0)
         + coalesce(sum(line.amount_minor) filter (
             where line.line_type = 'reversal' and original.line_type = 'refund'), 0),
         coalesce(-sum(line.amount_minor), 0)
    into paid, refunded, credit_held
    from public.folio_lines as line
    left join public.folio_lines as original on original.id = line.reverses_line_id
   where line.folio_id = p_folio_id;

  if p_amount_minor > paid - refunded then
    raise exception 'a refund cannot exceed what was paid and not yet refunded'
      using errcode = 'RZT03';
  end if;
  if p_amount_minor > credit_held then
    raise exception 'a refund returns a credit the Folio holds; it cannot leave the Guest owing'
      using errcode = 'RZT03';
  end if;

  insert into public.folio_lines
    (organization_id, property_id, folio_id, line_type, description, amount_minor,
     payment_method, idempotency_key)
  values
    (target.organization_id, target.property_id, p_folio_id, 'refund',
     pg_catalog.left('Refund: ' || explanation, 200), p_amount_minor,
     p_payment_method, p_idempotency_key)
  returning id into posted_id;

  return posted_id;
end;
$$;

comment on function app.refund_payment(uuid, bigint, text, text, text) is
  'Posts a refund bounded twice: by what was paid and not yet refunded, and by the credit the Folio holds, so a refund moves the balance toward zero and never past it. Needs finance.reverse_payment and the five gates.';

revoke execute on function app.refund_payment(uuid, bigint, text, text, text) from public;
grant execute on function app.refund_payment(uuid, bigint, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Opening a split Folio, and moving a charge between a Stay's Folios
-- ---------------------------------------------------------------------------

create function app.open_split_folio(
  p_stay_id uuid,
  p_label text,
  p_billing_party_name text,
  p_billing_tax_id text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  stay record;
  primary_folio record;
  label text := pg_catalog.btrim(coalesce(p_label, ''));
  party text := pg_catalog.btrim(coalesce(p_billing_party_name, ''));
  tax_id text := nullif(pg_catalog.btrim(coalesce(p_billing_tax_id, '')), '');
  opened uuid;
begin
  select s.id, s.organization_id, s.property_id, s.status into stay
    from public.stays as s where s.id = p_stay_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(stay.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(stay.organization_id, 'finance.manage_folio') then
    raise exception 'a Folio cannot be split for that Stay'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(label) not between 1 and 60
     or pg_catalog.char_length(party) not between 1 and 200
     or (tax_id is not null and pg_catalog.char_length(tax_id) > 40) then
    raise exception 'a split Folio needs a label (1-60) and the party it bills (1-200)'
      using errcode = 'RZT01';
  end if;

  if stay.status = 'cancelled' then
    raise exception 'a cancelled Stay takes no further Folio'
      using errcode = 'RZT05';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(p_stay_id::text));

  select f.id, f.currency into primary_folio
    from public.folios as f
   where f.stay_id = p_stay_id and f.is_primary;
  if not found then
    raise exception 'that Stay has no primary Folio to split'
      using errcode = 'RZT05';
  end if;

  insert into public.folios
    (organization_id, property_id, stay_id, currency, folio_label,
     billing_party_name, billing_tax_id, is_primary)
  values
    (stay.organization_id, stay.property_id, p_stay_id, primary_folio.currency,
     label, party, tax_id, false)
  returning id into opened;

  return opened;
end;
$$;

comment on function app.open_split_folio(uuid, text, text, text) is
  'Opens a secondary Folio on a Stay (company billing, incidentals) in the primary Folio''s currency. Needs finance.manage_folio and the five gates; a label is unique per Stay.';

revoke execute on function app.open_split_folio(uuid, text, text, text) from public;
grant execute on function app.open_split_folio(uuid, text, text, text) to ranza_app;

create function app.transfer_folio_charge(
  p_source_folio_id uuid,
  p_target_folio_id uuid,
  p_line_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  source record;
  target record;
  moved record;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  dependants bigint;
  amount bigint;
  pair uuid := gen_random_uuid();
begin
  select f.id, f.organization_id, f.property_id, f.stay_id, f.currency, f.status
    into source from public.folios as f where f.id = p_source_folio_id;
  select f.id, f.organization_id, f.property_id, f.stay_id, f.currency, f.status
    into target from public.folios as f where f.id = p_target_folio_id;

  if source.id is null or target.id is null
     or app.current_user_id() is null
     or not app.can_use_capability(source.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(source.organization_id, 'finance.manage_folio') then
    raise exception 'a charge cannot be transferred between those Folios'
      using errcode = '42501';
  end if;

  -- The same Stay, the same Property, the same currency, two different open
  -- Folios. Money moves between a Stay's bills and nowhere else.
  if source.id = target.id
     or source.stay_id <> target.stay_id
     or source.property_id <> target.property_id
     or source.organization_id <> target.organization_id
     or source.currency <> target.currency then
    raise exception 'a transfer moves a charge between two Folios of one Stay, in one currency'
      using errcode = 'RZT05';
  end if;
  if source.status <> 'open' or target.status <> 'open' then
    raise exception 'both Folios must be open'
      using errcode = 'RZT05';
  end if;
  if pg_catalog.char_length(explanation) not between 3 and 140 then
    raise exception 'a reason must be between 3 and 140 characters'
      using errcode = 'RZT01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(source.stay_id::text));

  select l.id, l.line_type, l.amount_minor, l.description into moved
    from public.folio_lines as l
   where l.id = p_line_id and l.folio_id = p_source_folio_id;

  if not found or moved.line_type not in ('charge', 'transfer_in') then
    raise exception 'only a charge, or a charge moved here, can be transferred'
      using errcode = 'RZT05';
  end if;

  if exists (select 1 from public.folio_lines as undone where undone.reverses_line_id = moved.id)
     or exists (
       select 1 from public.folio_lines as gone
        where gone.parent_line_id = moved.id and gone.line_type = 'transfer_out'
          and not exists (select 1 from public.folio_lines as u where u.reverses_line_id = gone.id)) then
    raise exception 'that line was already reversed or transferred'
      using errcode = 'RZT06';
  end if;

  -- The tax and discounts on a charge travel with it, so the target Folio is
  -- billed what the Guest would have been.
  select coalesce(sum(child.amount_minor), 0)::bigint into dependants
    from public.folio_lines as child
   where child.parent_line_id = moved.id
     and child.line_type in ('tax', 'discount', 'credit')
     and not exists (select 1 from public.folio_lines as u where u.reverses_line_id = child.id);

  amount := moved.amount_minor + dependants;
  if amount <= 0 then
    raise exception 'there is nothing left to transfer on that line'
      using errcode = 'RZT06';
  end if;

  insert into public.folio_lines
    (organization_id, property_id, folio_id, line_type, description, amount_minor,
     parent_line_id, transfer_pair_id)
  values
    (source.organization_id, source.property_id, p_source_folio_id, 'transfer_out',
     pg_catalog.left('Transferred out: ' || explanation, 200), -amount, moved.id, pair),
    (target.organization_id, target.property_id, p_target_folio_id, 'transfer_in',
     pg_catalog.left(moved.description || ' (transferred)', 200), amount, null, pair);

  return pair;
end;
$$;

comment on function app.transfer_folio_charge(uuid, uuid, uuid, text) is
  'Moves a charge, with its tax and discounts, from one Folio of a Stay to another as a transfer_out and a transfer_in in one statement. Same Stay, same currency, both open. Needs finance.manage_folio and the five gates.';

revoke execute on function app.transfer_folio_charge(uuid, uuid, uuid, text) from public;
grant execute on function app.transfer_folio_charge(uuid, uuid, uuid, text) to ranza_app;

create function app.reverse_folio_transfer(p_transfer_pair_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  out_line record;
  in_line record;
begin
  select l.id, l.organization_id, l.property_id, l.folio_id, l.amount_minor
    into out_line
    from public.folio_lines as l
   where l.transfer_pair_id = p_transfer_pair_id and l.line_type = 'transfer_out';
  select l.id, l.organization_id, l.property_id, l.folio_id, l.amount_minor
    into in_line
    from public.folio_lines as l
   where l.transfer_pair_id = p_transfer_pair_id and l.line_type = 'transfer_in';

  if out_line.id is null or in_line.id is null
     or app.current_user_id() is null
     or not app.can_use_capability(out_line.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(out_line.organization_id, 'finance.manage_folio') then
    raise exception 'that transfer cannot be reversed'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 140 then
    raise exception 'a reason must be between 3 and 140 characters'
      using errcode = 'RZT01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    1, pg_catalog.hashtext((select f.stay_id::text from public.folios as f where f.id = out_line.folio_id)));

  if exists (select 1 from public.folio_lines as u where u.reverses_line_id in (out_line.id, in_line.id)) then
    raise exception 'that transfer was already reversed'
      using errcode = 'RZT06';
  end if;

  -- What was moved in must still be there to move back out.
  if exists (
       select 1 from public.folio_lines as gone
        where gone.parent_line_id = in_line.id and gone.line_type = 'transfer_out'
          and not exists (select 1 from public.folio_lines as u where u.reverses_line_id = gone.id))
     or exists (select 1 from public.folio_lines as u where u.reverses_line_id = in_line.id) then
    raise exception 'the transferred charge has since moved on or been reversed'
      using errcode = 'RZT06';
  end if;

  insert into public.folio_lines
    (organization_id, property_id, folio_id, line_type, description, amount_minor,
     reverses_line_id)
  values
    (out_line.organization_id, out_line.property_id, out_line.folio_id, 'reversal',
     pg_catalog.left('Transfer reversed: ' || explanation, 200), -out_line.amount_minor, out_line.id),
    (in_line.organization_id, in_line.property_id, in_line.folio_id, 'reversal',
     pg_catalog.left('Transfer reversed: ' || explanation, 200), -in_line.amount_minor, in_line.id);

  return p_transfer_pair_id;
end;
$$;

comment on function app.reverse_folio_transfer(uuid, text) is
  'Reverses both halves of a transfer together, or neither. Needs finance.manage_folio and the five gates.';

revoke execute on function app.reverse_folio_transfer(uuid, text) from public;
grant execute on function app.reverse_folio_transfer(uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Issuing a numbered receipt
-- ---------------------------------------------------------------------------

create function app.issue_folio_receipt(p_folio_id uuid)
returns table (
  out_receipt_id uuid,
  out_receipt_number text,
  out_issued_at timestamptz,
  out_balance_minor bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  target record;
  newest uuid;
  balance bigint;
  year integer;
  next_number integer;
  existing record;
  issued record;
begin
  select f.id, f.organization_id, f.property_id, f.stay_id into target
    from public.folios as f where f.id = p_folio_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'billing_folios', 'finance')
     or not (app.has_organization_permission(target.organization_id, 'finance.post_payment')
             or app.has_organization_permission(target.organization_id, 'finance.manage_folio')) then
    raise exception 'that Folio''s receipt cannot be issued'
      using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(target.stay_id::text));

  select l.id into newest
    from public.folio_lines as l
   where l.folio_id = p_folio_id
   order by l.posted_at desc, l.id desc
   limit 1;
  if newest is null then
    raise exception 'a Folio with no lines has nothing to receipt'
      using errcode = 'RZT05';
  end if;

  select r.id, r.receipt_number, r.issued_at, r.balance_minor into existing
    from public.folio_receipts as r
   where r.folio_id = p_folio_id and r.last_line_id = newest;
  if found then
    return query select existing.id, existing.receipt_number, existing.issued_at, existing.balance_minor;
    return;
  end if;

  select coalesce(sum(l.amount_minor), 0)::bigint into balance
    from public.folio_lines as l where l.folio_id = p_folio_id;

  year := extract(year from app.property_today(target.property_id))::integer;

  insert into public.property_receipt_counters
    (organization_id, property_id, sequence_year, last_number)
  values (target.organization_id, target.property_id, year, 1)
  on conflict (property_id, sequence_year)
    do update set last_number = public.property_receipt_counters.last_number + 1
  returning last_number into next_number;

  insert into public.folio_receipts
    (organization_id, property_id, folio_id, receipt_number, sequence_year,
     sequence_number, last_line_id, balance_minor, issued_by)
  values
    (target.organization_id, target.property_id, p_folio_id,
     'R-' || year::text || '-' || pg_catalog.lpad(next_number::text, 6, '0'),
     year, next_number, newest, balance, app.current_user_id())
  returning id, receipt_number, issued_at, balance_minor into issued;

  return query select issued.id, issued.receipt_number, issued.issued_at, issued.balance_minor;
end;
$$;

comment on function app.issue_folio_receipt(uuid) is
  'Issues the next receipt number for a Folio''s Property and year, or returns the receipt already issued for the Folio as it stands. Needs finance.post_payment or finance.manage_folio and the five gates.';

revoke execute on function app.issue_folio_receipt(uuid) from public;
grant execute on function app.issue_folio_receipt(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- "The Stay's Folio" now means the primary one
-- ---------------------------------------------------------------------------

-- Patched in place, from each function's own current definition, rather than
-- re-declared here: other migrations replace these functions too, and a copy in
-- this file would silently undo them. Every replacement is asserted to have
-- happened, so a definition that has changed shape fails the migration instead
-- of leaving a lookup that can return a secondary Folio.
do $$
declare
  patch record;
  definition text;
  patched text;
begin
  for patch in
    select * from (values
      ('app.room_nights_due(uuid,date,date,uuid)',
       E'left join public.folios as folio\n      on folio.stay_id = stay.id',
       E'left join public.folios as folio\n      on folio.stay_id = stay.id and folio.is_primary'),
      ('app.instalments_ready(uuid)',
       E'join public.folios as folio\n      on folio.stay_id = stay.id',
       E'join public.folios as folio\n      on folio.stay_id = stay.id and folio.is_primary'),
      ('app.payment_plan_standing(uuid,uuid)',
       'join public.folios as folio on folio.stay_id = stay.id',
       'join public.folios as folio on folio.stay_id = stay.id and folio.is_primary'),
      ('app.resident_folio_balances()',
       E'join public.folios as folio\n      on folio.stay_id = stay.id',
       E'join public.folios as folio\n      on folio.stay_id = stay.id and folio.is_primary'),
      ('app.reverse_check_out(uuid,text)',
       'where f.stay_id = p_stay_id',
       'where f.stay_id = p_stay_id and f.is_primary')
    ) as t (signature, before, after)
  loop
    definition := pg_get_functiondef(patch.signature::regprocedure);
    patched := replace(definition, patch.before, patch.after);
    if patched = definition then
      raise exception 'could not find the Stay-to-Folio lookup to patch in %', patch.signature;
    end if;
    execute patched;
  end loop;

  -- The webhook source reads the Stay's Folio twice, for check-in and check-out.
  definition := pg_get_functiondef('app.webhook_event_source(uuid,text,jsonb)'::regprocedure);
  patched := replace(definition,
    'on folio.stay_id = stay.id and folio.organization_id = stay.organization_id',
    'on folio.stay_id = stay.id and folio.is_primary and folio.organization_id = stay.organization_id');
  if patched = definition then
    raise exception 'could not find the Stay-to-Folio lookups to patch in app.webhook_event_source';
  end if;
  execute patched;
end;
$$;

-- The postable trigger only knew a reversal of a charge or a payment. Patched in
-- place for the same reason as above: it carries the Stay lock and the
-- withdrawn-Stay check, which belong to other migrations.
do $$
declare
  definition text := pg_get_functiondef('public.folio_line_is_postable()'::regprocedure);
  patched text := definition;
begin
  patched := replace(patched,
    'and original.line_type in (''charge'', ''payment'')',
    'and original.line_type <> ''reversal''');
  patched := replace(patched,
    'if target_line_type = ''payment'' and not app.has_organization_permission(new.organization_id, ''finance.reverse_payment'') then',
    'if target_line_type in (''payment'', ''refund'') and not app.has_organization_permission(new.organization_id, ''finance.reverse_payment'') then');
  patched := replace(patched,
    'elsif target_line_type = ''charge'' and not app.has_organization_permission(new.organization_id, ''finance.reverse_charge'') then',
    'elsif target_line_type in (''charge'', ''tax'', ''discount'', ''credit'') and not app.has_organization_permission(new.organization_id, ''finance.reverse_charge'') then');
  if position('original.line_type <> ''reversal''' in patched) = 0
     or position('(''payment'', ''refund'')' in patched) = 0
     or position('(''charge'', ''tax'', ''discount'', ''credit'')' in patched) = 0 then
    raise exception 'could not patch public.folio_line_is_postable() for the new line types';
  end if;
  execute patched;
end;
$$;
