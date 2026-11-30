-- Security deposits and cashier shifts (RANZ-98, RANZ-89, ADR 0072).
--
-- Hand-written SQL beyond the two tables, which schema.prisma also models.
--
-- A security deposit is money held, not money earned: a liability the Property
-- owes back. So it is not a Folio line. It is its own append-only record of
-- four events, and the amount held is derived from them and never stored, for
-- the reason a Folio's balance is (ADR 0015). Only one of the four touches the
-- Folio: applying the deposit to what the Guest owes, which is a payment line
-- whose method is `deposit`.
--
-- A cashier shift is a drawer: counted in with a float, counted out, and the
-- difference between what the system says should be there and what is there is
-- recorded, never absorbed.

-- ---------------------------------------------------------------------------
-- Security deposit events
-- ---------------------------------------------------------------------------

create table public.security_deposit_events (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  stay_id uuid not null,
  folio_id uuid not null,
  event_type text not null,
  amount_minor bigint not null,
  currency char(3) not null,
  payment_method text,
  reason text,
  idempotency_key text,
  -- The settlement line when a deposit is applied to the Folio; null otherwise.
  folio_line_id uuid,
  recorded_by uuid,
  recorded_at timestamptz(6) not null default current_timestamp,
  constraint security_deposit_events_pkey primary key (id),
  constraint security_deposit_events_type_check
    check (event_type in ('captured', 'deducted', 'refunded', 'applied_to_folio')),
  constraint security_deposit_events_amount_check
    check (amount_minor > 0 and amount_minor <= 1000000000000),
  constraint security_deposit_events_currency_check check (currency ~ '^[A-Z]{3}$'),
  -- Cash moves when a deposit is taken or handed back; it does not when it is
  -- kept for damage or set against the bill.
  constraint security_deposit_events_method_check
    check (
      (event_type in ('captured', 'refunded')
        and payment_method in ('cash', 'card', 'bank_transfer', 'other'))
      or (event_type in ('deducted', 'applied_to_folio') and payment_method is null)
    ),
  constraint security_deposit_events_reason_check
    check (reason is null or char_length(btrim(reason)) between 1 and 180),
  -- Keeping somebody's money needs a stated reason.
  constraint security_deposit_events_deduction_reason
    check (event_type <> 'deducted' or reason is not null),
  constraint security_deposit_events_applied_has_a_line
    check ((event_type = 'applied_to_folio') = (folio_line_id is not null)),
  constraint security_deposit_events_idempotency_check
    check (idempotency_key is null or char_length(idempotency_key) between 8 and 120),
  constraint security_deposit_events_folio_fkey
    foreign key (folio_id, property_id, organization_id)
    references public.folios (id, property_id, organization_id) on delete restrict,
  constraint security_deposit_events_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id) on delete restrict,
  constraint security_deposit_events_line_fkey
    foreign key (folio_line_id, folio_id)
    references public.folio_lines (id, folio_id) on delete restrict
);

create index security_deposit_events_stay_idx
  on public.security_deposit_events (stay_id, recorded_at);
create unique index security_deposit_events_idempotency_key
  on public.security_deposit_events (stay_id, idempotency_key)
  where idempotency_key is not null;
create unique index security_deposit_events_line_key
  on public.security_deposit_events (folio_line_id)
  where folio_line_id is not null;

comment on table public.security_deposit_events is
  'What happened to the deposit a Guest left: captured, deducted for damage, refunded, or applied to their Folio. Append-only; the amount held is captured minus the other three and is never stored (ADR 0072).';

-- The held amount can never go below zero, whoever writes and however: a
-- trigger fires for the migration role too, which a policy does not.
create function public.security_deposit_stays_within_what_is_held()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  held bigint;
  folio_stay uuid;
begin
  select f.stay_id into folio_stay from public.folios as f where f.id = new.folio_id;
  if folio_stay is distinct from new.stay_id then
    raise exception 'that Folio does not belong to that Stay'
      using errcode = 'RZT05';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(4, pg_catalog.hashtext(new.stay_id::text));

  select coalesce(sum(case when e.event_type = 'captured' then e.amount_minor
                           else -e.amount_minor end), 0)::bigint
    into held
    from public.security_deposit_events as e
   where e.stay_id = new.stay_id;

  if new.event_type <> 'captured' and new.amount_minor > held then
    raise exception 'only % of that deposit is held', held
      using errcode = 'RZT03';
  end if;

  if exists (
       select 1 from public.security_deposit_events as e
        where e.stay_id = new.stay_id and e.currency <> new.currency) then
    raise exception 'a Stay''s deposit is held in one currency'
      using errcode = 'RZT05';
  end if;

  return new;
end;
$$;

create trigger security_deposit_events_within_held
  before insert on public.security_deposit_events
  for each row
  execute function public.security_deposit_stays_within_what_is_held();

create function public.security_deposit_events_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'public.security_deposit_events is append-only: record a further event'
    using errcode = '42501';
end;
$$;

create trigger security_deposit_events_append_only
  before update or delete on public.security_deposit_events
  for each statement
  execute function public.security_deposit_events_forbid_rewrite();

create function public.notify_security_deposit_event_recorded()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Applying a deposit is a payment line, which reaches the ledger as one.
  if new.event_type = 'applied_to_folio' then
    return new;
  end if;
  insert into outbox.events (organization_id, event_type, payload)
  values (
    new.organization_id,
    'deposit.event_recorded',
    jsonb_build_object(
      'depositEventId', new.id,
      'organizationId', new.organization_id,
      'propertyId', new.property_id,
      'stayId', new.stay_id,
      'eventType', new.event_type,
      'amountMinor', new.amount_minor,
      'currency', new.currency
    )
  );
  return new;
end;
$$;

create trigger security_deposit_events_notify
  after insert on public.security_deposit_events
  for each row
  execute function public.notify_security_deposit_event_recorded();

alter table public.security_deposit_events enable row level security;
alter table public.security_deposit_events force row level security;

create policy security_deposit_events_read_accessible_property
  on public.security_deposit_events for select
  using (property_id in (select app.accessible_property_ids()));
-- No insert policy and no insert grant: events come from app.record_deposit_event.

grant select on public.security_deposit_events to ranza_app;

create function app.record_deposit_event(
  p_stay_id uuid,
  p_event_type text,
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
  stay record;
  folio record;
  explanation text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
  needed text;
  line_id uuid;
  event_id uuid;
  existing uuid;
begin
  select s.id, s.organization_id, s.property_id, s.status into stay
    from public.stays as s where s.id = p_stay_id;

  needed := case p_event_type
              when 'captured' then 'finance.post_payment'
              when 'refunded' then 'finance.reverse_payment'
              when 'deducted' then 'finance.manage_folio'
              when 'applied_to_folio' then 'finance.manage_folio'
            end;

  if not found
     or needed is null
     or app.current_user_id() is null
     or not app.can_use_capability(stay.property_id, 'billing_folios', 'finance')
     or not app.has_organization_permission(stay.organization_id, needed) then
    raise exception 'that deposit event cannot be recorded'
      using errcode = '42501';
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 1000000000000 then
    raise exception 'a deposit amount is a positive whole number of minor units'
      using errcode = 'RZT01';
  end if;
  if stay.status = 'cancelled' then
    raise exception 'a cancelled Stay holds no deposit'
      using errcode = 'RZT05';
  end if;
  if explanation is not null and pg_catalog.char_length(explanation) > 180 then
    raise exception 'a reason is at most 180 characters'
      using errcode = 'RZT01';
  end if;
  if p_event_type = 'deducted' and (explanation is null or pg_catalog.char_length(explanation) < 3) then
    raise exception 'keeping part of a deposit needs a reason'
      using errcode = 'RZT01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(p_stay_id::text));

  if p_idempotency_key is not null then
    select e.id into existing
      from public.security_deposit_events as e
     where e.stay_id = p_stay_id and e.idempotency_key = p_idempotency_key;
    if found then
      return existing;
    end if;
  end if;

  select f.id, f.currency, f.status into folio
    from public.folios as f
   where f.stay_id = p_stay_id and f.is_primary;
  if not found then
    raise exception 'that Stay has no Folio'
      using errcode = 'RZT05';
  end if;

  if p_event_type = 'applied_to_folio' then
    if folio.status <> 'open' then
      raise exception 'a deposit is applied to an open Folio'
        using errcode = 'RZT05';
    end if;
    -- Applying more than the Folio owes would turn a deposit into a credit
    -- balance; hand the rest back instead.
    if p_amount_minor > (select coalesce(sum(l.amount_minor), 0)
                           from public.folio_lines as l where l.folio_id = folio.id) then
      raise exception 'a deposit cannot be applied beyond what the Folio owes'
        using errcode = 'RZT03';
    end if;
  end if;

  if p_event_type = 'applied_to_folio' then
    -- Checked against what is held before the line exists, so a refusal leaves
    -- nothing behind (the trigger would refuse the event anyway).
    if p_amount_minor > (select coalesce(sum(case when e.event_type = 'captured'
                                                  then e.amount_minor else -e.amount_minor end), 0)
                           from public.security_deposit_events as e where e.stay_id = p_stay_id) then
      raise exception 'that much of the deposit is not held'
        using errcode = 'RZT03';
    end if;
    insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description, amount_minor,
       payment_method, idempotency_key)
    values
      (stay.organization_id, stay.property_id, folio.id, 'payment',
       pg_catalog.left('Security deposit applied' || coalesce(': ' || explanation, ''), 200),
       -p_amount_minor, 'deposit', p_idempotency_key)
    returning id into line_id;
  end if;

  insert into public.security_deposit_events
    (organization_id, property_id, stay_id, folio_id, event_type, amount_minor, currency,
     payment_method, reason, idempotency_key, folio_line_id, recorded_by)
  values
    (stay.organization_id, stay.property_id, p_stay_id, folio.id, p_event_type, p_amount_minor,
     folio.currency, p_payment_method, explanation, p_idempotency_key, line_id,
     app.current_user_id())
  returning id into event_id;

  return event_id;
end;
$$;

comment on function app.record_deposit_event(uuid, text, bigint, text, text, text) is
  'Records one deposit event on a Stay. captured needs finance.post_payment, refunded finance.reverse_payment, deducted and applied_to_folio finance.manage_folio, each behind the five gates. Nothing leaves a deposit that is not held; applying it posts a payment line with method deposit on the primary Folio.';

revoke execute on function app.record_deposit_event(uuid, text, bigint, text, text, text) from public;
grant execute on function app.record_deposit_event(uuid, text, bigint, text, text, text) to ranza_app;

-- The deposit reaches the ledger by the same route a Folio line does: the
-- worker is told an event happened and the function reads the row itself.
create function app.post_deposit_event_to_ledger(target_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  event_organization uuid;
  event_kind text;
  deposit_id text;
  posted record;
  debit_code text;
  credit_code text;
  debit_account uuid;
  credit_account uuid;
  entry_id uuid;
begin
  if acting_organization is null then
    raise exception 'posting to the ledger requires a worker context'
      using errcode = '42501';
  end if;

  select event.organization_id, event.event_type, event.payload ->> 'depositEventId'
    into event_organization, event_kind, deposit_id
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
  if event_kind <> 'deposit.event_recorded' or deposit_id is null then
    raise exception 'event % is not a deposit event', target_event_id
      using errcode = '22023';
  end if;

  select e.id, e.event_type, e.amount_minor, e.payment_method, e.recorded_at,
         e.currency::text as currency, e.reason,
         property.timezone, property.business_date_cutoff
    into posted
    from public.security_deposit_events as e
    join public.properties as property on property.id = e.property_id
   where e.id = deposit_id::uuid and e.organization_id = acting_organization;
  if not found then
    raise exception 'event % names a deposit event this Organization does not have', target_event_id
      using errcode = 'P0002';
  end if;

  -- Money in against the liability; the liability against income when it is
  -- kept; the liability against money out when it is handed back.
  case posted.event_type
    when 'captured' then
      debit_code := case posted.payment_method
                      when 'card' then '1020' when 'bank_transfer' then '1010' else '1000' end;
      credit_code := '2300';
    when 'deducted' then
      debit_code := '2300';
      credit_code := '4100';
    when 'refunded' then
      debit_code := '2300';
      credit_code := case posted.payment_method
                       when 'card' then '1020' when 'bank_transfer' then '1010' else '1000' end;
    else
      raise exception 'a % deposit event has no ledger posting', posted.event_type
        using errcode = '22023';
  end case;

  perform finance.ensure_default_accounts(acting_organization);

  select a.id into debit_account from finance.accounts as a
   where a.organization_id = acting_organization and a.code = debit_code and a.is_active;
  select a.id into credit_account from finance.accounts as a
   where a.organization_id = acting_organization and a.code = credit_code and a.is_active;
  if debit_account is null or credit_account is null then
    raise exception 'account % or % is missing or inactive for this Organization',
      debit_code, credit_code
      using errcode = '22023';
  end if;

  insert into finance.journal_entries
    (organization_id, entry_date, currency, description, source_type, source_id)
  values (
    acting_organization,
    app.business_date(posted.recorded_at, posted.timezone, posted.business_date_cutoff),
    posted.currency,
    'Security deposit ' || replace(posted.event_type, '_', ' '),
    'deposit_event',
    posted.id
  )
  on conflict (organization_id, source_type, source_id) do nothing
  returning id into entry_id;

  if entry_id is null then
    select entry.id into entry_id from finance.journal_entries as entry
     where entry.organization_id = acting_organization
       and entry.source_type = 'deposit_event' and entry.source_id = posted.id;
    return entry_id;
  end if;

  insert into finance.journal_lines
    (organization_id, journal_entry_id, account_id, direction, amount_minor, description, line_number)
  values
    (acting_organization, entry_id, debit_account, 'debit', posted.amount_minor,
     'Security deposit ' || replace(posted.event_type, '_', ' '), 1),
    (acting_organization, entry_id, credit_account, 'credit', posted.amount_minor,
     'Security deposit ' || replace(posted.event_type, '_', ' '), 2);

  return entry_id;
end;
$$;

comment on function app.post_deposit_event_to_ledger(uuid) is
  'Posts the journal entry a security deposit event owes, read from the event row and never from the payload. ranza_worker alone may execute it.';

revoke execute on function app.post_deposit_event_to_ledger(uuid)
  from public, ranza_app, ranza_auth;
grant execute on function app.post_deposit_event_to_ledger(uuid) to ranza_worker;

-- ---------------------------------------------------------------------------
-- Cashier shifts
-- ---------------------------------------------------------------------------

create table public.cashier_shifts (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  cashier_user_id uuid not null,
  currency char(3) not null,
  status text not null default 'open',
  opened_at timestamptz(6) not null default current_timestamp,
  opening_float_minor bigint not null,
  closed_at timestamptz(6),
  expected_cash_minor bigint,
  counted_cash_minor bigint,
  variance_minor bigint,
  close_note text,
  closed_by uuid,
  constraint cashier_shifts_pkey primary key (id),
  constraint cashier_shifts_status_check check (status in ('open', 'closed')),
  constraint cashier_shifts_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint cashier_shifts_float_check
    check (opening_float_minor >= 0 and opening_float_minor <= 1000000000000),
  constraint cashier_shifts_counted_check
    check (counted_cash_minor is null or (counted_cash_minor >= 0 and counted_cash_minor <= 1000000000000)),
  constraint cashier_shifts_note_check
    check (close_note is null or char_length(btrim(close_note)) between 1 and 500),
  -- A shift is either entirely open or entirely closed: the close writes every
  -- figure at once, so none can be present without the rest.
  constraint cashier_shifts_close_is_whole
    check (
      (status = 'open'
        and closed_at is null and expected_cash_minor is null and counted_cash_minor is null
        and variance_minor is null and closed_by is null)
      or (status = 'closed'
        and closed_at is not null and expected_cash_minor is not null
        and counted_cash_minor is not null and variance_minor is not null and closed_by is not null
        and variance_minor = counted_cash_minor - expected_cash_minor)
    ),
  constraint cashier_shifts_variance_is_explained
    check (variance_minor is null or variance_minor = 0 or close_note is not null),
  constraint cashier_shifts_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict
);

create unique index cashier_shifts_id_property_id_organization_id_key
  on public.cashier_shifts (id, property_id, organization_id);

-- One drawer open per cashier, per Property, per currency.
create unique index cashier_shifts_one_open_key
  on public.cashier_shifts (property_id, cashier_user_id, currency)
  where status = 'open';

create index cashier_shifts_property_opened_idx
  on public.cashier_shifts (property_id, opened_at desc);

comment on index public.cashier_shifts_one_open_key is
  'At most one open shift per cashier, Property and currency: a drawer is counted by one person at a time.';

comment on table public.cashier_shifts is
  'A cashier''s drawer from float to count. Written only by app.open_cashier_shift and app.close_cashier_shift; a closed shift is never rewritten.';

create function public.cashier_shifts_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or old.status = 'closed' then
    raise exception 'a cashier shift is never deleted and a closed one is never changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger cashier_shifts_never_rewritten
  before update or delete on public.cashier_shifts
  for each row
  execute function public.cashier_shifts_forbid_rewrite();

alter table public.cashier_shifts enable row level security;
alter table public.cashier_shifts force row level security;

-- A cashier reads their own drawer; whoever may close Folios reads them all.
create policy cashier_shifts_read_own_or_manager
  on public.cashier_shifts for select
  using (
    property_id in (select app.accessible_property_ids())
    and (cashier_user_id = app.current_user_id()
         or app.has_organization_permission(organization_id, 'finance.close_folio'))
  );

grant select on public.cashier_shifts to ranza_app;

create function app.open_cashier_shift(p_property_id uuid, p_opening_float_minor bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  property record;
  actor uuid := app.current_user_id();
  opened uuid;
begin
  select p.id, p.organization_id, p.currency into property
    from public.properties as p where p.id = p_property_id;

  if not found
     or actor is null
     or not app.can_use_capability(property.id, 'billing_folios', 'finance')
     or not app.has_organization_permission(property.organization_id, 'finance.post_payment') then
    raise exception 'a shift cannot be opened there'
      using errcode = '42501';
  end if;

  if p_opening_float_minor is null or p_opening_float_minor < 0
     or p_opening_float_minor > 1000000000000 then
    raise exception 'an opening float is a whole number of minor units, zero or more'
      using errcode = 'RZT01';
  end if;

  begin
    insert into public.cashier_shifts
      (organization_id, property_id, cashier_user_id, currency, opening_float_minor)
    values
      (property.organization_id, property.id, actor, property.currency, p_opening_float_minor)
    returning id into opened;
  exception when unique_violation then
    raise exception 'you already have a shift open at this Property'
      using errcode = 'RZT08';
  end;

  return opened;
end;
$$;

comment on function app.open_cashier_shift(uuid, bigint) is
  'Opens the caller''s cashier shift at a Property with a counted float. One open shift per cashier, Property and currency. Needs finance.post_payment and the five gates.';

revoke execute on function app.open_cashier_shift(uuid, bigint) from public;
grant execute on function app.open_cashier_shift(uuid, bigint) to ranza_app;

-- What the drawer should hold now: the float, plus cash in, minus cash out,
-- by this cashier since the shift opened. Cash out is a refund or the reversal
-- of a payment; the reversal of a refund puts it back. One expression covers
-- all four, because a cash payment, a cash refund and the reversal of either
-- each move cash by minus their own signed amount.
create function app.cashier_expected_cash(p_shift_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select shift.opening_float_minor
         + coalesce((
             select sum(-line.amount_minor)::bigint
               from public.folio_lines as line
               join public.folios as folio on folio.id = line.folio_id
               left join public.folio_lines as original on original.id = line.reverses_line_id
              where line.property_id = shift.property_id
                and line.posted_by = shift.cashier_user_id
                and line.posted_at >= shift.opened_at
                and line.posted_at <= coalesce(shift.closed_at, now())
                and folio.currency = shift.currency
                and (line.payment_method = 'cash'
                     or (line.line_type = 'reversal' and original.payment_method = 'cash'))
           ), 0)
         + coalesce((
             select sum(case when e.event_type = 'captured' then e.amount_minor
                             else -e.amount_minor end)::bigint
               from public.security_deposit_events as e
              where e.property_id = shift.property_id
                and e.recorded_by = shift.cashier_user_id
                and e.recorded_at >= shift.opened_at
                and e.recorded_at <= coalesce(shift.closed_at, now())
                and e.currency = shift.currency
                and e.payment_method = 'cash'
           ), 0)
    from public.cashier_shifts as shift
   where shift.id = p_shift_id;
$$;

comment on function app.cashier_expected_cash(uuid) is
  'Float plus cash payments and deposits taken, minus cash refunds and reversed cash payments, by the shift''s cashier since it opened. Runs as the caller, so a reader sees only shifts and lines their own policies show.';

grant execute on function app.cashier_expected_cash(uuid) to ranza_app;

create function app.close_cashier_shift(
  p_shift_id uuid,
  p_counted_cash_minor bigint,
  p_note text
)
returns table (
  out_expected_cash_minor bigint,
  out_counted_cash_minor bigint,
  out_variance_minor bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  shift record;
  actor uuid := app.current_user_id();
  note text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  expected bigint;
  variance bigint;
  current_status text;
begin
  select s.* into shift from public.cashier_shifts as s where s.id = p_shift_id;

  -- A cashier closes their own drawer; a manager may close any.
  if not found
     or actor is null
     or not app.can_use_capability(shift.property_id, 'billing_folios', 'finance')
     or not (
       (shift.cashier_user_id = actor
        and app.has_organization_permission(shift.organization_id, 'finance.post_payment'))
       or app.has_organization_permission(shift.organization_id, 'finance.close_folio')
     ) then
    raise exception 'that shift cannot be closed'
      using errcode = '42501';
  end if;

  if p_counted_cash_minor is null or p_counted_cash_minor < 0
     or p_counted_cash_minor > 1000000000000 then
    raise exception 'counted cash is a whole number of minor units, zero or more'
      using errcode = 'RZT01';
  end if;
  if note is not null and pg_catalog.char_length(note) > 500 then
    raise exception 'a note is at most 500 characters'
      using errcode = 'RZT01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(5, pg_catalog.hashtext(p_shift_id::text));

  select s.status into current_status from public.cashier_shifts as s where s.id = p_shift_id;
  if current_status <> 'open' then
    raise exception 'that shift is already closed'
      using errcode = 'RZT08';
  end if;

  expected := app.cashier_expected_cash(p_shift_id);
  variance := p_counted_cash_minor - expected;

  if variance <> 0 and (note is null or pg_catalog.char_length(note) < 3) then
    raise exception 'a drawer that is out by % needs a note saying why', variance
      using errcode = 'RZT01';
  end if;

  update public.cashier_shifts as s
     set status = 'closed',
         closed_at = now(),
         expected_cash_minor = expected,
         counted_cash_minor = p_counted_cash_minor,
         variance_minor = variance,
         close_note = note,
         closed_by = actor
   where s.id = p_shift_id and s.status = 'open';

  return query select expected, p_counted_cash_minor, variance;
end;
$$;

comment on function app.close_cashier_shift(uuid, bigint, text) is
  'Closes a shift: records what the system expected, what was counted and the difference, which must be explained when it is not zero. The cashier closes their own; finance.close_folio closes any. Five gates.';

revoke execute on function app.close_cashier_shift(uuid, bigint, text) from public;
grant execute on function app.close_cashier_shift(uuid, bigint, text) to ranza_app;
