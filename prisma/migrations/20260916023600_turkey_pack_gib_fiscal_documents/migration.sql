-- Turkey Regional Capability Pack, part 2: GIB e-Arsiv and e-Fatura fiscal
-- documents, numbered without a gap (blueprint 10.1, ADR 0083, edge cases TR-*).
--
-- Hand-written. 20260916023500 to 20260916023900 belong to the Turkey pack lane.
--
--   1. tr_gib_series: the numbering of one kind of document at one Property in
--      one fiscal year, under a three-character prefix, with the issuer's tax
--      number, title and tax office. Its counter moves only inside
--      app.tr_gib_issue_document(), under a row lock, so two people issuing at
--      the same moment get two numbers and neither skips one.
--   2. tr_gib_documents: the fiscal record. Issued once, with the UBL-TR XML it
--      says, the hash of that XML and the number it holds, and never changed:
--      the one thing that moves is its status, and cancelling is a status and a
--      reason with an event beside it, not an edit and not a delete.
--   3. tr_gib_document_events: what happened to a document, append-only.
--   4. The functions: configure a series, read a Folio as an invoice, issue,
--      record that the document was sent or accepted, cancel.
--
-- A number is `PREFIX` + the four-digit year + nine digits: sixteen characters,
-- RNZ2026000000001. A cancelled document keeps its number; the next one gets
-- the next. The amounts come from the Folio, in the database: the caller says
-- what it computed and the function refuses a document whose totals are not the
-- Folio's (TR-S2-*).

-- ---------------------------------------------------------------------------
-- tr_gib_series
-- ---------------------------------------------------------------------------

create table public.tr_gib_series (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  property_id       uuid not null,
  fiscal_year       integer not null,
  document_kind     text not null,
  series_prefix     text not null,
  last_sequence     integer not null default 0,
  issuer_vkn        text not null,
  issuer_title      text not null,
  issuer_tax_office text not null,
  created_by        uuid references public.users (id) on delete restrict,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint tr_gib_series_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict,
  constraint tr_gib_series_id_scope_key unique (id, organization_id, property_id),
  constraint tr_gib_series_unique
    unique (organization_id, property_id, fiscal_year, document_kind, series_prefix),
  constraint tr_gib_series_year_check check (fiscal_year between 2000 and 2999),
  constraint tr_gib_series_kind_check
    check (document_kind in ('e_arsiv', 'e_fatura', 'e_mustahsil')),
  constraint tr_gib_series_prefix_check check (series_prefix ~ '^[A-Z0-9]{3}$'),
  constraint tr_gib_series_sequence_check
    check (last_sequence between 0 and 999999999),
  constraint tr_gib_series_vkn_check check (app.is_vkn(issuer_vkn)),
  constraint tr_gib_series_title_check
    check (char_length(btrim(issuer_title)) between 1 and 200),
  constraint tr_gib_series_tax_office_check
    check (char_length(btrim(issuer_tax_office)) between 1 and 120)
);

comment on table public.tr_gib_series is
  'The numbering of one kind of GIB document at a Property in a fiscal year, with its issuer. last_sequence moves only inside app.tr_gib_issue_document(), under this row''s lock (ADR 0083).';

-- A series' counter moves forward by one, and by nothing else. Not by a grant,
-- which names no column of it for ranza_app, but by the table itself, so the
-- owner cannot rewind it either.
create function public.tr_gib_series_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a document series is never deleted: its numbers are on fiscal documents'
      using errcode = '55000';
  end if;
  if new.organization_id <> old.organization_id
     or new.property_id <> old.property_id
     or new.fiscal_year <> old.fiscal_year
     or new.document_kind <> old.document_kind
     or new.series_prefix <> old.series_prefix then
    raise exception 'a document series keeps its Property, year, kind and prefix'
      using errcode = '55000';
  end if;
  if new.last_sequence <> old.last_sequence
     and new.last_sequence <> old.last_sequence + 1 then
    raise exception 'a document series counts forward by one'
      using errcode = '55000';
  end if;
  if old.last_sequence > 0
     and (new.issuer_vkn <> old.issuer_vkn
          or new.issuer_title <> old.issuer_title
          or new.issuer_tax_office <> old.issuer_tax_office) then
    raise exception 'a series that has numbered a document keeps its issuer'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger tr_gib_series_guard_trg
  before update or delete on public.tr_gib_series
  for each row
  execute function public.tr_gib_series_guard();

alter table public.tr_gib_series enable row level security;
alter table public.tr_gib_series force row level security;

create policy tr_gib_series_read
  on public.tr_gib_series for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.can_use_capability(property_id, 'turkey_pack', 'turkey_pack')
    and (app.has_organization_permission(organization_id, 'compliance.view')
         or app.has_organization_permission(organization_id, 'compliance.gib'))
  );

revoke all on public.tr_gib_series from ranza_app;
grant select on public.tr_gib_series to ranza_app;

-- ---------------------------------------------------------------------------
-- tr_gib_documents
-- ---------------------------------------------------------------------------

create table public.tr_gib_documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  property_id      uuid not null,
  series_id        uuid not null,
  folio_id         uuid not null,
  document_kind    text not null,
  sequence_number  integer not null,
  document_number  text not null,
  ettn             uuid not null,
  buyer_name       text not null,
  buyer_tax_id     text,
  buyer_tax_office text,
  currency         char(3) not null,
  subtotal_minor   bigint not null,
  tax_minor        bigint not null,
  total_minor      bigint not null,
  ubl_tr_xml       text not null,
  xml_sha256       text not null,
  status           text not null default 'issued',
  cancelled_at     timestamptz,
  cancel_reason    text,
  idempotency_key  text,
  issued_by        uuid not null references public.users (id) on delete restrict,
  issued_at        timestamptz not null default now(),

  constraint tr_gib_documents_series_fkey
    foreign key (series_id, organization_id, property_id)
    references public.tr_gib_series (id, organization_id, property_id) on delete restrict,
  constraint tr_gib_documents_folio_fkey
    foreign key (folio_id, property_id, organization_id)
    references public.folios (id, property_id, organization_id) on delete restrict,
  constraint tr_gib_documents_id_scope_key unique (id, organization_id, property_id),
  constraint tr_gib_documents_number_key unique (organization_id, document_number),
  constraint tr_gib_documents_ettn_key unique (ettn),
  constraint tr_gib_documents_sequence_key unique (series_id, sequence_number),
  constraint tr_gib_documents_kind_check
    check (document_kind in ('e_arsiv', 'e_fatura', 'e_mustahsil')),
  constraint tr_gib_documents_number_check
    check (document_number ~ '^[A-Z0-9]{3}[0-9]{13}$'),
  constraint tr_gib_documents_sequence_check
    check (sequence_number between 1 and 999999999),
  constraint tr_gib_documents_buyer_check
    check (char_length(btrim(buyer_name)) between 1 and 200),
  constraint tr_gib_documents_buyer_tax_id_check
    check (buyer_tax_id is null or app.is_vkn(buyer_tax_id) or app.is_tc_kimlik(buyer_tax_id)),
  constraint tr_gib_documents_currency_check check (currency ~ '^[A-Z]{3}$'),
  constraint tr_gib_documents_amounts_check
    check (subtotal_minor > 0 and tax_minor >= 0 and total_minor = subtotal_minor + tax_minor),
  constraint tr_gib_documents_sha_check check (xml_sha256 ~ '^[0-9a-f]{64}$'),
  constraint tr_gib_documents_status_check
    check (status in ('issued', 'submitted', 'accepted', 'cancelled')),
  constraint tr_gib_documents_cancelled_check
    check ((status = 'cancelled') = (cancelled_at is not null)
           and (status = 'cancelled') = (cancel_reason is not null)),
  constraint tr_gib_documents_key_check
    check (idempotency_key is null or char_length(idempotency_key) between 8 and 120)
);

-- One live fiscal document per Folio: issuing a second for the same bill is
-- double-billing the Guest. Cancel it first.
create unique index tr_gib_documents_one_live_per_folio_idx
  on public.tr_gib_documents (folio_id) where status <> 'cancelled';

create unique index tr_gib_documents_key_idx
  on public.tr_gib_documents (organization_id, idempotency_key)
  where idempotency_key is not null;

create index tr_gib_documents_property_idx
  on public.tr_gib_documents (property_id, issued_at desc);

comment on table public.tr_gib_documents is
  'The fiscal record: an e-Arsiv or e-Fatura document with the UBL-TR XML it says, its hash and its number. Never changed and never deleted; its status moves, and a cancellation keeps the number (ADR 0083). Written only by app.tr_gib_issue_document(), moved by app.tr_gib_record_submission() and app.tr_gib_cancel_document().';
comment on column public.tr_gib_documents.document_number is
  'PREFIX, the four-digit year and nine digits, sixteen characters: RNZ2026000000001. Allocated under the series row''s lock, so it has no gap and no repeat.';
comment on column public.tr_gib_documents.ubl_tr_xml is
  'The UBL-TR 1.2 invoice as issued, with the number filled in by the database. xml_sha256 is its SHA-256, taken by the database.';

-- Before a row exists: it is the next number of its series, spelt right, and its
-- XML is the one its hash says. After: nothing but its status moves.
create function public.tr_gib_documents_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  numbering public.tr_gib_series%rowtype;
begin
  if tg_op = 'INSERT' then
    select series.* into numbering
      from public.tr_gib_series as series
     where series.id = new.series_id;
    if not found
       or new.document_kind <> numbering.document_kind
       or new.sequence_number <> numbering.last_sequence
       or new.document_number <> numbering.series_prefix
                                 || pg_catalog.lpad(numbering.fiscal_year::text, 4, '0')
                                 || pg_catalog.lpad(new.sequence_number::text, 9, '0') then
      raise exception 'a fiscal document holds the number its series has just counted'
        using errcode = '55000';
    end if;
    if new.xml_sha256 <> pg_catalog.encode(
         pg_catalog.sha256(pg_catalog.convert_to(new.ubl_tr_xml, 'UTF8')), 'hex') then
      raise exception 'a fiscal document holds the hash of its own XML'
        using errcode = '55000';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'a fiscal document is never deleted: cancel it, and the number stays'
      using errcode = '55000';
  end if;

  if (pg_catalog.to_jsonb(new) - 'status' - 'cancelled_at' - 'cancel_reason')
     is distinct from
     (pg_catalog.to_jsonb(old) - 'status' - 'cancelled_at' - 'cancel_reason') then
    raise exception 'a fiscal document is never changed: its number, amounts, XML and parties are what was issued'
      using errcode = '55000';
  end if;

  if new.status <> old.status
     and not ((old.status = 'issued' and new.status in ('submitted', 'accepted', 'cancelled'))
              or (old.status = 'submitted' and new.status in ('accepted', 'cancelled'))
              or (old.status = 'accepted' and new.status = 'cancelled')) then
    raise exception 'a fiscal document does not go from % to %', old.status, new.status
      using errcode = '55000';
  end if;

  if old.status = 'cancelled'
     and (new.cancelled_at is distinct from old.cancelled_at
          or new.cancel_reason is distinct from old.cancel_reason) then
    raise exception 'a cancelled document stays cancelled, for the reason it was'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger tr_gib_documents_guard_trg
  before insert or update or delete on public.tr_gib_documents
  for each row
  execute function public.tr_gib_documents_guard();

create function public.tr_gib_never_truncated()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'fiscal records are never deleted'
    using errcode = '55000';
end;
$$;

create trigger tr_gib_documents_never_truncated_trg
  before truncate on public.tr_gib_documents
  for each statement
  execute function public.tr_gib_never_truncated();

create trigger tr_gib_series_never_truncated_trg
  before truncate on public.tr_gib_series
  for each statement
  execute function public.tr_gib_never_truncated();

alter table public.tr_gib_documents enable row level security;
alter table public.tr_gib_documents force row level security;

-- Readers of a fiscal document hold compliance.gib, not compliance.view: it
-- carries a buyer's tax number and name.
create policy tr_gib_documents_read
  on public.tr_gib_documents for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.can_use_capability(property_id, 'turkey_pack', 'turkey_pack')
    and app.has_organization_permission(organization_id, 'compliance.gib')
  );

revoke all on public.tr_gib_documents from ranza_app;
grant select on public.tr_gib_documents to ranza_app;

-- ---------------------------------------------------------------------------
-- tr_gib_document_events
-- ---------------------------------------------------------------------------

create table public.tr_gib_document_events (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  property_id        uuid not null,
  document_id        uuid not null,
  event_kind         text not null,
  reason             text,
  external_reference text,
  created_by         uuid not null references public.users (id) on delete restrict,
  created_at         timestamptz not null default now(),

  constraint tr_gib_document_events_document_fkey
    foreign key (document_id, organization_id, property_id)
    references public.tr_gib_documents (id, organization_id, property_id) on delete restrict,
  constraint tr_gib_document_events_kind_check
    check (event_kind in ('issued', 'submitted', 'accepted', 'cancelled')),
  constraint tr_gib_document_events_reason_check
    check ((event_kind = 'cancelled') = (reason is not null))
);

create index tr_gib_document_events_document_idx
  on public.tr_gib_document_events (document_id, created_at);

comment on table public.tr_gib_document_events is
  'What happened to a fiscal document: issued, sent, accepted, cancelled. Append-only (ADR 0083).';

create function public.tr_gib_document_events_append_only()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'a fiscal document''s history is never changed or deleted'
    using errcode = '55000';
end;
$$;

create trigger tr_gib_document_events_append_only_trg
  before update or delete on public.tr_gib_document_events
  for each row
  execute function public.tr_gib_document_events_append_only();

create trigger tr_gib_document_events_never_truncated_trg
  before truncate on public.tr_gib_document_events
  for each statement
  execute function public.tr_gib_never_truncated();

alter table public.tr_gib_document_events enable row level security;
alter table public.tr_gib_document_events force row level security;

create policy tr_gib_document_events_read
  on public.tr_gib_document_events for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.can_use_capability(property_id, 'turkey_pack', 'turkey_pack')
    and app.has_organization_permission(organization_id, 'compliance.gib')
  );

revoke all on public.tr_gib_document_events from ranza_app;
grant select on public.tr_gib_document_events to ranza_app;

-- ---------------------------------------------------------------------------
-- What a Folio bills, as an invoice
-- ---------------------------------------------------------------------------

-- The one definition of what an invoice of a Folio is made of, read by the
-- function that shows it and by the one that checks its totals, so the two
-- cannot disagree. Executable by nobody: the functions below call it.
--
-- A charge is a line, with the tax lines hung off it; a discount or a credit is
-- a line that takes money off; a payment is not part of what was billed. A
-- charge that was reversed is not billed, nor are the taxes on it, nor a
-- reversal. The Folio posts no tax on a discount, so the invoice does not
-- either: it says what the Folio says.
create function app.tr_gib_invoice_basis(p_folio_id uuid)
returns table (
  out_row_kind text,
  out_line_id uuid,
  out_parent_line_id uuid,
  out_description text,
  out_amount_minor bigint,
  out_tax_type text,
  out_tax_code text,
  out_tax_rate_bps integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select case when line.line_type = 'charge' then 'charge'
              when line.line_type = 'tax' then 'tax'
              else 'allowance' end,
         line.id,
         line.parent_line_id,
         line.description,
         line.amount_minor,
         rule.tax_type,
         rule.code,
         rule.rate_bps
    from public.folio_lines as line
    left join public.property_tax_rules as rule on rule.id = line.tax_rule_id
   where line.folio_id = p_folio_id
     and line.line_type in ('charge', 'tax', 'discount', 'credit')
     and not exists (
       select 1 from public.folio_lines as undone
        where undone.reverses_line_id = line.id)
     and (line.line_type <> 'tax'
          or exists (
            select 1 from public.folio_lines as parent
             where parent.id = line.parent_line_id
               and parent.line_type = 'charge'
               and not exists (
                 select 1 from public.folio_lines as parent_undone
                  where parent_undone.reverses_line_id = parent.id)))
   order by line.posted_at, line.id;
$$;

revoke execute on function app.tr_gib_invoice_basis(uuid) from public;
revoke execute on function app.tr_gib_invoice_basis(uuid) from ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_gib_folio_header and app.tr_gib_folio_lines: reading a Folio for an invoice
-- ---------------------------------------------------------------------------

create function app.tr_gib_folio_header(p_folio_id uuid)
returns table (
  out_folio_id uuid,
  out_property_id uuid,
  out_organization_id uuid,
  out_property_name text,
  out_currency text,
  out_folio_status text,
  out_billing_party_name text,
  out_billing_tax_id text,
  out_guest_name text,
  out_issue_date date,
  out_issue_time text,
  out_subtotal_minor bigint,
  out_tax_minor bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target record;
  local_now timestamp;
begin
  select folio.id, folio.organization_id, folio.property_id, folio.currency,
         folio.status, folio.billing_party_name, folio.billing_tax_id,
         folio.stay_id, property.name as property_name,
         property.timezone as property_timezone
    into target
    from public.folios as folio
    join public.properties as property on property.id = folio.property_id
   where folio.id = p_folio_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.gib') then
    raise exception 'that Folio cannot be read for an invoice'
      using errcode = '42501';
  end if;

  local_now := pg_catalog.timezone(target.property_timezone, pg_catalog.now());

  return query
  select target.id, target.property_id, target.organization_id,
         target.property_name, target.currency::text, target.status,
         target.billing_party_name, target.billing_tax_id,
         (select guest.full_name
            from public.stays as stay
            join public.reservations as booking on booking.id = stay.reservation_id
            join public.guests as guest on guest.id = booking.guest_id
           where stay.id = target.stay_id),
         local_now::date,
         pg_catalog.to_char(local_now, 'HH24:MI:SS'),
         (select coalesce(sum(basis.out_amount_minor)
                            filter (where basis.out_row_kind in ('charge', 'allowance')), 0)::bigint
            from app.tr_gib_invoice_basis(target.id) as basis),
         (select coalesce(sum(basis.out_amount_minor)
                            filter (where basis.out_row_kind = 'tax'), 0)::bigint
            from app.tr_gib_invoice_basis(target.id) as basis);
end;
$$;

comment on function app.tr_gib_folio_header(uuid) is
  'The facts an invoice of a Folio opens with: Property, currency, billing party, the Guest, the date and time at the Property, and what the Folio bills in all and in tax. Needs compliance.gib (ADR 0083).';

revoke execute on function app.tr_gib_folio_header(uuid) from public;
grant execute on function app.tr_gib_folio_header(uuid) to ranza_app;

create function app.tr_gib_folio_lines(p_folio_id uuid)
returns table (
  out_row_kind text,
  out_line_id uuid,
  out_parent_line_id uuid,
  out_description text,
  out_amount_minor bigint,
  out_tax_type text,
  out_tax_code text,
  out_tax_rate_bps integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.folios%rowtype;
begin
  select folio.* into target
    from public.folios as folio
   where folio.id = p_folio_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.gib') then
    raise exception 'that Folio cannot be read for an invoice'
      using errcode = '42501';
  end if;

  return query select * from app.tr_gib_invoice_basis(target.id);
end;
$$;

comment on function app.tr_gib_folio_lines(uuid) is
  'The lines and taxes an invoice of a Folio is made of: charges and the tax on each, less discounts and credits, never a payment and never what was reversed. Needs compliance.gib (ADR 0083).';

revoke execute on function app.tr_gib_folio_lines(uuid) from public;
grant execute on function app.tr_gib_folio_lines(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_gib_configure_series
-- ---------------------------------------------------------------------------

create function app.tr_gib_configure_series(
  p_property_id uuid,
  p_fiscal_year integer,
  p_document_kind text,
  p_series_prefix text,
  p_issuer_vkn text,
  p_issuer_title text,
  p_issuer_tax_office text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.properties%rowtype;
  existing public.tr_gib_series%rowtype;
  series_id uuid;
  prefix text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_series_prefix, '')));
  vkn text := pg_catalog.btrim(coalesce(p_issuer_vkn, ''));
  title text := pg_catalog.btrim(coalesce(p_issuer_title, ''));
  office text := pg_catalog.btrim(coalesce(p_issuer_tax_office, ''));
begin
  select property.* into target
    from public.properties as property
   where property.id = p_property_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.gib') then
    raise exception 'that series cannot be configured'
      using errcode = '42501';
  end if;

  if p_fiscal_year is null or p_fiscal_year not between 2000 and 2999
     or p_document_kind is null
     or p_document_kind not in ('e_arsiv', 'e_fatura', 'e_mustahsil')
     or prefix !~ '^[A-Z0-9]{3}$'
     or not app.is_vkn(vkn)
     or pg_catalog.char_length(title) not between 1 and 200
     or pg_catalog.char_length(office) not between 1 and 120 then
    raise exception 'a series names its year, its kind, a three-character prefix, a valid tax number, a title and a tax office'
      using errcode = 'RZF01';
  end if;

  select configured.* into existing
    from public.tr_gib_series as configured
   where configured.organization_id = target.organization_id
     and configured.property_id = target.id
     and configured.fiscal_year = p_fiscal_year
     and configured.document_kind = p_document_kind
     and configured.series_prefix = prefix
     for update;

  if found then
    if existing.last_sequence > 0
       and (existing.issuer_vkn <> vkn or existing.issuer_title <> title
            or existing.issuer_tax_office <> office) then
      raise exception 'a series that has numbered a document keeps its issuer: open a new series'
        using errcode = 'RZF03';
    end if;
    update public.tr_gib_series as configured
       set issuer_vkn = vkn,
           issuer_title = title,
           issuer_tax_office = office,
           updated_at = pg_catalog.now()
     where configured.id = existing.id;
    series_id := existing.id;
  else
    insert into public.tr_gib_series
      (organization_id, property_id, fiscal_year, document_kind, series_prefix,
       issuer_vkn, issuer_title, issuer_tax_office, created_by)
    values
      (target.organization_id, target.id, p_fiscal_year, p_document_kind, prefix,
       vkn, title, office, app.current_user_id())
    returning id into series_id;
  end if;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'gib_series.configured',
    'gib_series', series_id,
    pg_catalog.jsonb_build_object(
      'propertyId', target.id,
      'fiscalYear', p_fiscal_year,
      'documentKind', p_document_kind,
      'seriesPrefix', prefix)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_gib.series_configured',
    pg_catalog.jsonb_build_object(
      'seriesId', series_id,
      'propertyId', target.id)
  );

  return series_id;
end;
$$;

comment on function app.tr_gib_configure_series(uuid, integer, text, text, text, text, text) is
  'Opens a numbering series for a kind of GIB document at a Property in a year, or corrects the issuer of one that has numbered nothing. Needs compliance.gib (ADR 0083).';

revoke execute on function app.tr_gib_configure_series(uuid, integer, text, text, text, text, text) from public;
grant execute on function app.tr_gib_configure_series(uuid, integer, text, text, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_gib_issue_document
-- ---------------------------------------------------------------------------

-- The XML arrives with the placeholder where its number goes, because the
-- number does not exist until the row lock is held. The database fills it in
-- and takes the hash of what it stored.
create function app.tr_gib_issue_document(
  p_folio_id uuid,
  p_series_id uuid,
  p_buyer_name text,
  p_buyer_tax_id text,
  p_buyer_tax_office text,
  p_ettn uuid,
  p_issue_date date,
  p_subtotal_minor bigint,
  p_tax_minor bigint,
  p_ubl_template text,
  p_idempotency_key text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target record;
  numbering public.tr_gib_series%rowtype;
  earlier public.tr_gib_documents%rowtype;
  buyer text := pg_catalog.btrim(coalesce(p_buyer_name, ''));
  buyer_id text := nullif(pg_catalog.btrim(coalesce(p_buyer_tax_id, '')), '');
  office text := nullif(pg_catalog.btrim(coalesce(p_buyer_tax_office, '')), '');
  billed_subtotal bigint;
  billed_tax bigint;
  next_number integer;
  full_number text;
  finished_xml text;
  document_id uuid;
  placeholder text := '@@DOCUMENT_NUMBER@@';
begin
  select folio.id, folio.organization_id, folio.property_id, folio.currency,
         property.timezone as property_timezone
    into target
    from public.folios as folio
    join public.properties as property on property.id = folio.property_id
   where folio.id = p_folio_id;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.gib') then
    raise exception 'that fiscal document cannot be issued'
      using errcode = '42501';
  end if;

  if p_idempotency_key is null
     or pg_catalog.char_length(p_idempotency_key) not between 8 and 120
     or p_ettn is null
     or p_ubl_template is null
     or pg_catalog.char_length(p_ubl_template) > 500000 then
    raise exception 'a fiscal document carries an ETTN, its XML and an idempotency key of 8 to 120 characters'
      using errcode = 'RZF01';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(2, pg_catalog.hashtext(p_folio_id::text));

  -- The same key is the same request, once: it answers with what it wrote.
  select issued.* into earlier
    from public.tr_gib_documents as issued
   where issued.organization_id = target.organization_id
     and issued.idempotency_key = p_idempotency_key;
  if found then
    if earlier.folio_id <> p_folio_id then
      raise exception 'that idempotency key was used for a different document'
        using errcode = 'RZF05';
    end if;
    return earlier.id;
  end if;

  select configured.* into numbering
    from public.tr_gib_series as configured
   where configured.id = p_series_id
     and configured.organization_id = target.organization_id
     and configured.property_id = target.property_id
     for update;
  if not found then
    raise exception 'that series is not this Property''s'
      using errcode = 'RZF02';
  end if;
  if numbering.document_kind not in ('e_arsiv', 'e_fatura') then
    raise exception 'only e-Arsiv and e-Fatura documents are issued from a Folio'
      using errcode = 'RZF07';
  end if;

  if p_issue_date is distinct from
       pg_catalog.timezone(target.property_timezone, pg_catalog.now())::date
     or pg_catalog.date_part('year', p_issue_date)::integer <> numbering.fiscal_year then
    raise exception 'a document is dated today at the Property, in the year of its series'
      using errcode = 'RZF04';
  end if;

  if target.currency::text <> 'TRY' then
    raise exception 'fiscal documents are issued in Turkish lira'
      using errcode = 'RZF08';
  end if;

  if pg_catalog.char_length(buyer) not between 1 and 200
     or (buyer_id is not null and not (app.is_vkn(buyer_id) or app.is_tc_kimlik(buyer_id)))
     or (numbering.document_kind = 'e_fatura' and not app.is_vkn(coalesce(buyer_id, '')))
     or (office is not null and pg_catalog.char_length(office) > 120) then
    raise exception 'a buyer has a name, and a tax number that passes its checksum (a company tax number for an e-Fatura)'
      using errcode = 'RZF09';
  end if;

  select coalesce(sum(basis.out_amount_minor)
                    filter (where basis.out_row_kind in ('charge', 'allowance')), 0)::bigint,
         coalesce(sum(basis.out_amount_minor)
                    filter (where basis.out_row_kind = 'tax'), 0)::bigint
    into billed_subtotal, billed_tax
    from app.tr_gib_invoice_basis(target.id) as basis;

  if billed_subtotal <= 0
     or p_subtotal_minor is distinct from billed_subtotal
     or p_tax_minor is distinct from billed_tax then
    raise exception 'the document''s totals are not what the Folio bills'
      using errcode = 'RZF06';
  end if;

  if exists (select 1 from public.tr_gib_documents as live
              where live.folio_id = target.id and live.status <> 'cancelled') then
    raise exception 'that Folio already has a fiscal document: cancel it before issuing another'
      using errcode = 'RZF10';
  end if;

  if (pg_catalog.char_length(p_ubl_template)
        - pg_catalog.char_length(pg_catalog.replace(p_ubl_template, placeholder, '')))
       <> pg_catalog.char_length(placeholder)
     or pg_catalog.strpos(p_ubl_template, p_ettn::text) = 0 then
    raise exception 'the XML names its number once, by the placeholder, and carries the ETTN'
      using errcode = 'RZF01';
  end if;

  update public.tr_gib_series as counted
     set last_sequence = counted.last_sequence + 1,
         updated_at = pg_catalog.now()
   where counted.id = numbering.id
  returning counted.last_sequence into next_number;

  full_number := numbering.series_prefix
                 || pg_catalog.lpad(numbering.fiscal_year::text, 4, '0')
                 || pg_catalog.lpad(next_number::text, 9, '0');
  finished_xml := pg_catalog.replace(p_ubl_template, placeholder, full_number);

  insert into public.tr_gib_documents
    (organization_id, property_id, series_id, folio_id, document_kind,
     sequence_number, document_number, ettn, buyer_name, buyer_tax_id,
     buyer_tax_office, currency, subtotal_minor, tax_minor, total_minor,
     ubl_tr_xml, xml_sha256, status, idempotency_key, issued_by)
  values
    (target.organization_id, target.property_id, numbering.id, target.id,
     numbering.document_kind, next_number, full_number, p_ettn, buyer, buyer_id,
     office, target.currency, billed_subtotal, billed_tax,
     billed_subtotal + billed_tax, finished_xml,
     pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(finished_xml, 'UTF8')), 'hex'),
     'issued', p_idempotency_key, app.current_user_id())
  returning id into document_id;

  insert into public.tr_gib_document_events
    (organization_id, property_id, document_id, event_kind, created_by)
  values
    (target.organization_id, target.property_id, document_id, 'issued',
     app.current_user_id());

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'gib_document.issued',
    'gib_document', document_id,
    pg_catalog.jsonb_build_object(
      'documentNumber', full_number,
      'documentKind', numbering.document_kind,
      'folioId', target.id,
      'totalMinor', billed_subtotal + billed_tax,
      'currency', target.currency)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_gib.document_issued',
    pg_catalog.jsonb_build_object(
      'documentId', document_id,
      'propertyId', target.property_id,
      'documentNumber', full_number,
      'totalMinor', billed_subtotal + billed_tax)
  );

  return document_id;
end;
$$;

comment on function app.tr_gib_issue_document(uuid, uuid, text, text, text, uuid, date, bigint, bigint, text, text) is
  'Issues the next numbered GIB document for a Folio: takes the series'' row lock, counts forward by one, fills the number into the XML and hashes it, refusing totals that are not what the Folio bills, a second live document for one Folio and a buyer whose tax number fails its checksum. Needs compliance.gib (ADR 0083).';

revoke execute on function app.tr_gib_issue_document(uuid, uuid, text, text, text, uuid, date, bigint, bigint, text, text) from public;
grant execute on function app.tr_gib_issue_document(uuid, uuid, text, text, text, uuid, date, bigint, bigint, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_gib_record_submission
-- ---------------------------------------------------------------------------

create function app.tr_gib_record_submission(
  p_document_id uuid,
  p_status text,
  p_external_reference text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.tr_gib_documents%rowtype;
  reference text := nullif(pg_catalog.btrim(coalesce(p_external_reference, '')), '');
begin
  select issued.* into target
    from public.tr_gib_documents as issued
   where issued.id = p_document_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.gib') then
    raise exception 'that fiscal document cannot be moved'
      using errcode = '42501';
  end if;

  if p_status is null or p_status not in ('submitted', 'accepted')
     or (reference is not null and pg_catalog.char_length(reference) > 140) then
    raise exception 'a document is recorded as submitted or accepted'
      using errcode = 'RZF01';
  end if;
  if p_status = target.status then
    return;
  end if;
  if not ((target.status = 'issued' and p_status in ('submitted', 'accepted'))
          or (target.status = 'submitted' and p_status = 'accepted')) then
    raise exception 'a document that is % is not recorded as %', target.status, p_status
      using errcode = 'RZF11';
  end if;

  update public.tr_gib_documents as issued
     set status = p_status
   where issued.id = target.id;

  insert into public.tr_gib_document_events
    (organization_id, property_id, document_id, event_kind, external_reference,
     created_by)
  values
    (target.organization_id, target.property_id, target.id, p_status, reference,
     app.current_user_id());

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'gib_document.moved',
    'gib_document', target.id,
    pg_catalog.jsonb_build_object(
      'documentNumber', target.document_number,
      'from', target.status,
      'to', p_status)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_gib.document_moved',
    pg_catalog.jsonb_build_object(
      'documentId', target.id,
      'propertyId', target.property_id,
      'status', p_status)
  );
end;
$$;

comment on function app.tr_gib_record_submission(uuid, text, text) is
  'Records that an issued document was sent to GIB, or accepted by it, with the reference it gave. Needs compliance.gib (ADR 0083).';

revoke execute on function app.tr_gib_record_submission(uuid, text, text) from public;
grant execute on function app.tr_gib_record_submission(uuid, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_gib_cancel_document
-- ---------------------------------------------------------------------------

create function app.tr_gib_cancel_document(p_document_id uuid, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.tr_gib_documents%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
begin
  select issued.* into target
    from public.tr_gib_documents as issued
   where issued.id = p_document_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.can_use_capability(target.property_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.gib') then
    raise exception 'that fiscal document cannot be cancelled'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a cancellation says why, in 3 to 500 characters'
      using errcode = 'RZF01';
  end if;
  if target.status = 'cancelled' then
    raise exception 'that document is already cancelled'
      using errcode = 'RZF11';
  end if;

  update public.tr_gib_documents as issued
     set status = 'cancelled',
         cancelled_at = pg_catalog.now(),
         cancel_reason = explanation
   where issued.id = target.id;

  insert into public.tr_gib_document_events
    (organization_id, property_id, document_id, event_kind, reason, created_by)
  values
    (target.organization_id, target.property_id, target.id, 'cancelled',
     explanation, app.current_user_id());

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    target.organization_id, app.current_user_id(), 'gib_document.cancelled',
    'gib_document', target.id, explanation,
    pg_catalog.jsonb_build_object(
      'documentNumber', target.document_number,
      'wasStatus', target.status,
      'totalMinor', target.total_minor)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_gib.document_cancelled',
    pg_catalog.jsonb_build_object(
      'documentId', target.id,
      'propertyId', target.property_id,
      'documentNumber', target.document_number)
  );
end;
$$;

comment on function app.tr_gib_cancel_document(uuid, text) is
  'Cancels a fiscal document, with the reason, keeping its number and everything it said, and records the event. Needs compliance.gib (ADR 0083).';

revoke execute on function app.tr_gib_cancel_document(uuid, text) from public;
grant execute on function app.tr_gib_cancel_document(uuid, text) to ranza_app;
