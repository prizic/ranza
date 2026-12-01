-- External payment gateways: Stripe and iyzico (blueprint 5.9, ADR 0084).
--
-- Hand-written. 20260916024000 to 20260916024400 belong to the payments and
-- distribution lane. This file is the tables, the rights and the rules the
-- tables hold on their own; 20260916024100 is the commands that write them.
--
-- Blueprint 5.9 separates RECORDING money from MOVING it. A Folio line is a
-- record that a payment happened. A payment intent is the act of asking an
-- external provider to move money, and it has a life of its own: it can be
-- created and never paid, paid and never posted, refused, cancelled. The two
-- are linked once, at reconciliation, and never merged.
--
-- Four rules shape every table here.
--
--   1. The runtime role holds SELECT and nothing else. Every write is a
--      definer in the next migration that asks the five gates of blueprint 3.5
--      itself (ADR 0012).
--   2. A gateway's secret and its webhook secret live in a table of their own
--      that the runtime role cannot read at all: no grant, no policy. They are
--      stored as AES-256-GCM ciphertext the application encrypts before it
--      sends them, and the key is the host's, so the database never holds both
--      halves. A column check refuses anything that is not that ciphertext, so
--      a plaintext key pasted into the wrong argument fails loudly instead of
--      being stored.
--   3. A webhook delivery is logged once. The log is append-only for every
--      role: a row is born `received` and moves once to its outcome.
--   4. Reach follows the Property. A gateway, an intent and a delivery all
--      belong to one Property, and are read by somebody who reaches it, holds
--      the permission, and whose Organization bought and switched on payments.
--
-- Refusals have codes of their own:
--   RZP01  a value is outside its bounds
--   RZP02  the gateway is not set up, or not switched on
--   RZP03  the intent is not in a state that allows that
--   RZP04  that Folio cannot take an online payment
--   RZP08  the row is history and is never changed or removed

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('payments.view', 'payments'),
       ('payments.manage', 'payments'),
       ('payments.charge', 'payments')
on conflict (key) do nothing;

-- Owner and Manager, appended and not assigned, so a role an Organization
-- edited keeps its other permissions. Not the front desk, which is offered only
-- the pages of its own work (role-pages): collecting online is a proposed
-- amendment (PG-S1-05) and not a quiet widening.
update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['payments.view', 'payments.manage', 'payments.charge']) as wanted
                   where not (wanted = any (permissions))),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager')
         and array['payments.view', 'payments.manage', 'payments.charge'] <@ permissions) <> 2 then
    raise exception 'the payments permissions did not reach the shipped owner and manager roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key in ('front_desk', 'housekeeping', 'finance')
                and permissions && array['payments.view', 'payments.manage', 'payments.charge']) then
    raise exception 'a payments permission reached a shipped role that must not hold it';
  end if;
end
$$;

-- Registered here, in the migration that first gates a function on the pair,
-- so the catalogue invariant (WL-S2-05) holds from the first commit.
insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('payments', 'payments', true)
on conflict (module_key, capability_key) do nothing;

-- ---------------------------------------------------------------------------
-- Helpers the tables and the commands share
-- ---------------------------------------------------------------------------

-- Gates 1 to 4 of blueprint 3.5 and the permission, for a row of payments at
-- one Property. Invoker on purpose: it only asks questions the caller's own
-- helpers answer, and a policy that calls it is the same thing as a policy that
-- spells the four out.
create function app.payments_reaches(
  p_organization_id uuid,
  p_property_id uuid,
  p_permission text
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.current_user_id() is not null
     and p_organization_id in (select app.accessible_organization_ids())
     and app.has_organization_permission(p_organization_id, p_permission)
     and app.can_use_capability(p_property_id, 'payments', 'payments');
$$;

comment on function app.payments_reaches(uuid, uuid, text) is
  'The commercial gates and a payments permission for a row at one Property. Used by every payments read policy and every payments command (ADR 0084).';

revoke execute on function app.payments_reaches(uuid, uuid, text) from public;
grant execute on function app.payments_reaches(uuid, uuid, text) to ranza_app;

-- A row that is history. Fires for every role, the owner included.
create function app.payments_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is history: it is never changed or removed', tg_table_name
    using errcode = 'RZP08';
end;
$$;

revoke execute on function app.payments_forbid_rewrite() from public;

-- A row that may be changed but never removed.
create function app.payments_forbid_removal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is kept for ever: it is retired, never removed', tg_table_name
    using errcode = 'RZP08';
end;
$$;

revoke execute on function app.payments_forbid_removal() from public;

-- ---------------------------------------------------------------------------
-- A gateway: one provider, set up for one Property
-- ---------------------------------------------------------------------------

create table public.payment_gateway_configs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  provider text not null,
  -- The provider's own test API or its live one. Never "the fake": which
  -- transport talks to the provider is the host's choice and not a setting a
  -- tenant can make (ADR 0084).
  mode text not null default 'sandbox',
  display_label text not null,
  -- What the provider hands out to be shown (a publishable key). Never secret.
  public_key text,
  merchant_id text,
  enabled boolean not null default false,
  -- When the secrets last changed, so a screen can say "stored, rotated on"
  -- without being able to read them. Null until they were first set.
  secrets_updated_at timestamptz,
  updated_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint payment_gateway_configs_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint payment_gateway_configs_provider_check
    check (provider in ('stripe', 'iyzico')),
  constraint payment_gateway_configs_mode_check
    check (mode in ('sandbox', 'live')),
  constraint payment_gateway_configs_label_check
    check (display_label = btrim(display_label) and char_length(display_label) between 1 and 80),
  constraint payment_gateway_configs_public_key_check
    check (public_key is null
           or (public_key = btrim(public_key) and char_length(public_key) between 1 and 200)),
  constraint payment_gateway_configs_merchant_id_check
    check (merchant_id is null
           or (merchant_id = btrim(merchant_id) and char_length(merchant_id) between 1 and 120)),
  -- A gateway is switched on only once it has something to authenticate with.
  constraint payment_gateway_configs_enabled_has_secrets
    check (not enabled or secrets_updated_at is not null)
);

comment on table public.payment_gateway_configs is
  'A payment provider (Stripe, iyzico) set up for a Property. Holds nothing secret. Written only through app.configure_payment_gateway; retired by switching off, never removed (ADR 0084).';

create unique index payment_gateway_configs_property_provider_key
  on public.payment_gateway_configs (organization_id, property_id, provider);
create unique index payment_gateway_configs_id_property_organization_key
  on public.payment_gateway_configs (id, property_id, organization_id);
create index payment_gateway_configs_property_idx
  on public.payment_gateway_configs (property_id);

create trigger payment_gateway_configs_are_kept
  before delete on public.payment_gateway_configs
  for each row execute function app.payments_forbid_removal();
create trigger payment_gateway_configs_are_kept_whole
  before truncate on public.payment_gateway_configs
  for each statement execute function app.payments_forbid_removal();

-- ---------------------------------------------------------------------------
-- The secrets: a table nobody but a definer reads
-- ---------------------------------------------------------------------------

create table public.payment_gateway_secrets (
  config_id uuid primary key,
  secret_key_encrypted text not null,
  webhook_secret_encrypted text not null,
  key_version integer not null default 1,
  updated_at timestamptz not null default now(),

  constraint payment_gateway_secrets_config_fkey
    foreign key (config_id) references public.payment_gateway_configs (id)
    on delete restrict on update no action,
  constraint payment_gateway_secrets_key_version_check
    check (key_version >= 1),
  -- v<key version>.<12-byte IV>.<ciphertext>.<16-byte tag>, all base64url. A
  -- plaintext key does not have this shape, so it cannot be stored by mistake.
  constraint payment_gateway_secrets_secret_is_ciphertext
    check (char_length(secret_key_encrypted) <= 4096
           and secret_key_encrypted ~ '^v[0-9]{1,4}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$'),
  constraint payment_gateway_secrets_webhook_is_ciphertext
    check (char_length(webhook_secret_encrypted) <= 4096
           and webhook_secret_encrypted ~ '^v[0-9]{1,4}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$')
);

comment on table public.payment_gateway_secrets is
  'AES-256-GCM ciphertext of a gateway''s API secret and webhook secret. No role but the owner reads it: the runtime role holds no grant and there is no policy. Reached only through the narrow definers of 20260916024100 (ADR 0084).';

create trigger payment_gateway_secrets_are_kept
  before delete on public.payment_gateway_secrets
  for each row execute function app.payments_forbid_removal();
create trigger payment_gateway_secrets_are_kept_whole
  before truncate on public.payment_gateway_secrets
  for each statement execute function app.payments_forbid_removal();

-- ---------------------------------------------------------------------------
-- A payment intent: asking a provider to move money
-- ---------------------------------------------------------------------------

create table public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  folio_id uuid not null,
  reservation_id uuid,
  gateway_config_id uuid not null,
  provider text not null,
  amount_minor bigint not null,
  currency char(3) not null,
  status text not null default 'created',
  -- The provider's own id for it, once the provider has answered.
  external_intent_id text,
  -- Where the Guest pays: a hosted page of the provider's.
  checkout_url text,
  -- A retried request is one intent, not two.
  idempotency_key text not null,
  -- The Folio line the money became, once the provider says it was paid. This
  -- is the only link between moving money and recording it.
  reconciled_folio_line_id uuid,
  failure_code text,
  failure_message text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint payment_intents_folio_fkey
    foreign key (folio_id, property_id, organization_id)
    references public.folios (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint payment_intents_reservation_fkey
    foreign key (reservation_id, property_id, organization_id)
    references public.reservations (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint payment_intents_gateway_fkey
    foreign key (gateway_config_id, property_id, organization_id)
    references public.payment_gateway_configs (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint payment_intents_reconciled_line_fkey
    foreign key (reconciled_folio_line_id)
    references public.folio_lines (id)
    on delete restrict on update no action,
  constraint payment_intents_provider_check
    check (provider in ('stripe', 'iyzico')),
  constraint payment_intents_amount_check
    check (amount_minor > 0 and amount_minor <= 1000000000000),
  constraint payment_intents_currency_check
    check (currency ~ '^[A-Z]{3}$'),
  constraint payment_intents_status_check
    check (status in ('created', 'pending_capture', 'succeeded', 'failed', 'cancelled', 'refunded')),
  constraint payment_intents_external_id_check
    check (external_intent_id is null
           or (external_intent_id = btrim(external_intent_id)
               and char_length(external_intent_id) between 1 and 200)),
  constraint payment_intents_checkout_url_check
    check (checkout_url is null
           or (checkout_url ~ '^https://[^[:space:]]+$' and char_length(checkout_url) <= 2000)),
  constraint payment_intents_idempotency_key_check
    check (char_length(idempotency_key) between 8 and 120),
  constraint payment_intents_failure_code_check
    check (failure_code is null or char_length(failure_code) between 1 and 80),
  constraint payment_intents_failure_message_check
    check (failure_message is null or char_length(failure_message) between 1 and 300),
  -- Money recorded means the provider said it was paid.
  constraint payment_intents_reconciled_is_succeeded
    check (reconciled_folio_line_id is null or status in ('succeeded', 'refunded'))
);

comment on table public.payment_intents is
  'An attempt to move money through an external provider for a Folio. Distinct from the Folio line that records it (blueprint 5.9): the two meet once, in reconciled_folio_line_id. Written only through the payments commands (ADR 0084).';

create unique index payment_intents_organization_idempotency_key
  on public.payment_intents (organization_id, idempotency_key);
create unique index payment_intents_provider_external_key
  on public.payment_intents (provider, external_intent_id)
  where external_intent_id is not null;
create unique index payment_intents_id_property_organization_key
  on public.payment_intents (id, property_id, organization_id);
create index payment_intents_folio_idx
  on public.payment_intents (folio_id, created_at desc);
create index payment_intents_property_status_idx
  on public.payment_intents (property_id, status, created_at desc);

create trigger payment_intents_are_kept
  before delete on public.payment_intents
  for each row execute function app.payments_forbid_removal();
create trigger payment_intents_are_kept_whole
  before truncate on public.payment_intents
  for each statement execute function app.payments_forbid_removal();

-- An intent moves forward and never back, and what it was asked to move is
-- fixed for ever. Fires for every role, because the writers are definers that
-- run as the owner.
create function app.payment_intent_keeps_its_course()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id is distinct from old.organization_id
     or new.property_id is distinct from old.property_id
     or new.folio_id is distinct from old.folio_id
     or new.reservation_id is distinct from old.reservation_id
     or new.gateway_config_id is distinct from old.gateway_config_id
     or new.provider is distinct from old.provider
     or new.amount_minor is distinct from old.amount_minor
     or new.currency is distinct from old.currency
     or new.idempotency_key is distinct from old.idempotency_key
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'what a payment intent was asked to move is never changed'
      using errcode = 'RZP08';
  end if;

  if new.status is distinct from old.status
     and not (
       (old.status = 'created' and new.status in ('pending_capture', 'succeeded', 'failed', 'cancelled'))
       or (old.status = 'pending_capture' and new.status in ('succeeded', 'failed', 'cancelled'))
       or (old.status = 'succeeded' and new.status = 'refunded')
     ) then
    raise exception 'a payment intent cannot go from % to %', old.status, new.status
      using errcode = 'RZP03';
  end if;

  -- The provider's id is set once.
  if old.external_intent_id is not null
     and new.external_intent_id is distinct from old.external_intent_id then
    raise exception 'the provider''s id for an intent is set once'
      using errcode = 'RZP08';
  end if;

  -- A Folio line, once linked, is the link.
  if old.reconciled_folio_line_id is not null
     and new.reconciled_folio_line_id is distinct from old.reconciled_folio_line_id then
    raise exception 'an intent is reconciled to one Folio line, once'
      using errcode = 'RZP08';
  end if;

  return new;
end;
$$;

revoke execute on function app.payment_intent_keeps_its_course() from public;

create trigger payment_intents_keep_their_course
  before update on public.payment_intents
  for each row execute function app.payment_intent_keeps_its_course();

-- ---------------------------------------------------------------------------
-- The webhook log: every delivery once, in the order it came
-- ---------------------------------------------------------------------------

create table public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  gateway_config_id uuid not null,
  provider text not null,
  external_event_id text not null,
  event_type text not null,
  payment_intent_id uuid,
  -- What the body said, as a hash. The body itself is never kept: it carries a
  -- Guest's card details' neighbours (last four, name) and there is no use for
  -- them here.
  payload_sha256 text not null,
  -- Whether the provider's signature checked out. A delivery that failed it is
  -- logged and does nothing.
  signature_verified boolean not null,
  reconciliation_status text not null default 'received',
  folio_line_id uuid,
  error_message text,
  -- How many times the provider sent this very event again after the first.
  duplicate_count integer not null default 0,
  received_at timestamptz not null default now(),
  processed_at timestamptz,

  constraint payment_webhook_events_gateway_fkey
    foreign key (gateway_config_id, property_id, organization_id)
    references public.payment_gateway_configs (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint payment_webhook_events_intent_fkey
    foreign key (payment_intent_id, property_id, organization_id)
    references public.payment_intents (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint payment_webhook_events_line_fkey
    foreign key (folio_line_id) references public.folio_lines (id)
    on delete restrict on update no action,
  constraint payment_webhook_events_provider_check
    check (provider in ('stripe', 'iyzico')),
  constraint payment_webhook_events_external_id_check
    check (char_length(external_event_id) between 1 and 200),
  constraint payment_webhook_events_type_check
    check (char_length(event_type) between 1 and 120),
  constraint payment_webhook_events_hash_check
    check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  constraint payment_webhook_events_status_check
    check (reconciliation_status in
           ('received', 'reconciled', 'duplicate_ignored', 'unmatched', 'failed')),
  constraint payment_webhook_events_error_check
    check (error_message is null or char_length(error_message) between 1 and 300),
  constraint payment_webhook_events_duplicates_check
    check (duplicate_count >= 0),
  -- A delivery whose signature failed did nothing, so it never reconciled.
  constraint payment_webhook_events_unverified_does_nothing
    check (signature_verified
           or (reconciliation_status = 'failed'
               and payment_intent_id is null and folio_line_id is null))
);

comment on table public.payment_webhook_events is
  'Every webhook delivery a provider made, once. Unique per gateway and event id among the deliveries whose signature verified, so a replay is recognised and never posts money twice (ADR 0084).';

-- Among the verified ones only: a forged delivery naming a real event's id
-- must not be able to take that id and leave the genuine one looking like a
-- duplicate. Per gateway and not per provider, so one Organization's signed
-- delivery cannot take an event id that another's provider will send later.
create unique index payment_webhook_events_config_event_key
  on public.payment_webhook_events (gateway_config_id, external_event_id)
  where signature_verified;
create index payment_webhook_events_property_received_idx
  on public.payment_webhook_events (property_id, received_at desc);
create index payment_webhook_events_intent_idx
  on public.payment_webhook_events (payment_intent_id)
  where payment_intent_id is not null;

-- A delivery is born `received` and moves once to its outcome. Counting a
-- replay is the only other change a row takes, and it only counts up.
create function app.payment_webhook_event_is_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a payment_webhook_events row is history: it is never removed'
      using errcode = 'RZP08';
  end if;

  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.property_id is distinct from old.property_id
     or new.gateway_config_id is distinct from old.gateway_config_id
     or new.provider is distinct from old.provider
     or new.external_event_id is distinct from old.external_event_id
     or new.event_type is distinct from old.event_type
     or new.payload_sha256 is distinct from old.payload_sha256
     or new.signature_verified is distinct from old.signature_verified
     or new.received_at is distinct from old.received_at then
    raise exception 'a payment_webhook_events row is history: what was received is never changed'
      using errcode = 'RZP08';
  end if;

  if new.duplicate_count < old.duplicate_count then
    raise exception 'the count of replays only goes up'
      using errcode = 'RZP08';
  end if;

  if (new.reconciliation_status is distinct from old.reconciliation_status
      or new.payment_intent_id is distinct from old.payment_intent_id
      or new.folio_line_id is distinct from old.folio_line_id
      or new.error_message is distinct from old.error_message
      or new.processed_at is distinct from old.processed_at)
     and old.reconciliation_status <> 'received' then
    raise exception 'a payment_webhook_events row has one outcome, once'
      using errcode = 'RZP08';
  end if;

  return new;
end;
$$;

revoke execute on function app.payment_webhook_event_is_history() from public;

create trigger payment_webhook_events_are_history
  before update or delete on public.payment_webhook_events
  for each row execute function app.payment_webhook_event_is_history();
create trigger payment_webhook_events_are_history_whole
  before truncate on public.payment_webhook_events
  for each statement execute function app.payments_forbid_rewrite();

-- ---------------------------------------------------------------------------
-- Row-level security: gate 5, and the rights
-- ---------------------------------------------------------------------------

alter table public.payment_gateway_configs enable row level security;
alter table public.payment_gateway_configs force row level security;
alter table public.payment_gateway_secrets enable row level security;
alter table public.payment_gateway_secrets force row level security;
alter table public.payment_intents enable row level security;
alter table public.payment_intents force row level security;
alter table public.payment_webhook_events enable row level security;
alter table public.payment_webhook_events force row level security;

create policy payment_gateway_configs_read
  on public.payment_gateway_configs for select
  using (app.payments_reaches(organization_id, property_id, 'payments.view'));

create policy payment_intents_read
  on public.payment_intents for select
  using (app.payments_reaches(organization_id, property_id, 'payments.view')
         or app.payments_reaches(organization_id, property_id, 'payments.charge'));

create policy payment_webhook_events_read
  on public.payment_webhook_events for select
  using (app.payments_reaches(organization_id, property_id, 'payments.view'));

-- payment_gateway_secrets has no policy and no grant: under FORCE row level
-- security an absent policy denies everyone but a role that bypasses it, and
-- the definers of the next migration are the only code that does.

revoke all on public.payment_gateway_configs from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.payment_gateway_secrets from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.payment_intents from public, ranza_app, ranza_worker, ranza_auth;
revoke all on public.payment_webhook_events from public, ranza_app, ranza_worker, ranza_auth;

grant select on public.payment_gateway_configs to ranza_app;
grant select on public.payment_intents to ranza_app;
grant select on public.payment_webhook_events to ranza_app;
