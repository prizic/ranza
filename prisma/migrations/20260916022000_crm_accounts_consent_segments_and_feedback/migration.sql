-- CRM: corporate accounts, a consent log, segments, interactions and feedback
-- (blueprint 5.12, ADR 0080).
--
-- Hand-written. 20260916022000 to 20260916022400 belong to the CRM and
-- cross-module analytics lane. This file is the tables, the rights and the
-- rules the tables hold on their own; 20260916022100 is the commands that write
-- them and 20260916022200 the readers, the campaign send and the erasure.
--
-- Three rules shape every table here.
--
--   1. The runtime role holds SELECT and nothing else. Every write is a
--      definer in the next migration that asks the five gates of blueprint 3.5
--      itself, because a policy bounds rows and a CRM write is a decision about
--      more than one table (ADR 0012).
--   2. What is history is append-only for every role including the owner: the
--      consent log, the interactions, the feedback ratings, the campaign
--      recipient ledger. A correction is another row. The only rewrites a
--      trigger lets through are the two KVKK needs: a Guest who was erased has
--      the words about them replaced, and a staff response is written once.
--   3. Reach follows what a row belongs to. A row that belongs to a Property
--      (a Property's segment or campaign, the feedback a Guest left about a
--      stay) is read by somebody who reaches that Property. A row that belongs
--      to the Organization (an account, a consent, an interaction, an
--      Organization-wide segment or campaign) is read by somebody who reaches
--      all of it, as the ledger is: a manager assigned to one Property does
--      not see the negotiated rates of every other.
--
-- Refusals have codes of their own:
--   RZC01  a value is outside its bounds, or a criterion is not one the
--          evaluator knows
--   RZC03  that account name is already in use in this Organization
--   RZC04  the campaign is not a draft
--   RZC05  the campaign has no words for the language it would be sent in
--   RZC07  that feedback already has a response
--   RZC08  the row is history and is never changed or removed

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('crm.view', 'crm'),
       ('crm.manage', 'crm'),
       ('crm.send_campaigns', 'crm')
on conflict (key) do nothing;

-- Owner and Manager: the two shipped roles that run the commercial side. Not
-- the front desk, which is offered only the pages of its own work (role-pages),
-- so a front-desk reader of CRM is a proposed amendment (CR-S1-05) and not a
-- quiet widening. Appended rather than assigned, so a role an Organization
-- edited keeps its other permissions. A custom role is given them on purpose
-- (ADR 0026).
update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['crm.view', 'crm.manage', 'crm.send_campaigns']) as wanted
                   where not (wanted = any (permissions))),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

-- staff_roles is FORCE row level security and this migration brings no policy
-- for the statement above, so a migrating role that stopped bypassing it would
-- match nothing and say nothing. Asserted, as 20260916010600 does.
do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager')
         and array['crm.view', 'crm.manage', 'crm.send_campaigns'] <@ permissions) <> 2 then
    raise exception 'the CRM permissions did not reach the shipped owner and manager roles';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key in ('front_desk', 'housekeeping', 'finance')
                and permissions && array['crm.view', 'crm.manage', 'crm.send_campaigns']) then
    raise exception 'a CRM permission reached a shipped role that must not hold it';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Helpers the tables and the commands share
-- ---------------------------------------------------------------------------

-- Gates 1 to 4 of blueprint 3.5 and the permission, for a CRM row. Invoker on
-- purpose: it only asks questions the caller's own helpers answer, and a policy
-- that calls it is the same thing as a policy that spells the four out. A row
-- with no Property is the Organization's and wants reach of the whole of it.
create function app.crm_reaches(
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
     and case
           when p_property_id is null
             then app.has_organization_wide_reach(p_organization_id)
                  and app.can_use_capability_in_organization(p_organization_id, 'crm', 'crm')
           else app.can_use_capability(p_property_id, 'crm', 'crm')
         end;
$$;

comment on function app.crm_reaches(uuid, uuid, text) is
  'The commercial gates and a CRM permission for a row that belongs to an Organization (no Property: reach of all of it) or to a Property (reach of that one). Used by every CRM read policy and every CRM command (ADR 0080).';

revoke execute on function app.crm_reaches(uuid, uuid, text) from public;
grant execute on function app.crm_reaches(uuid, uuid, text) to ranza_app;

-- A row that is history. Fires for every role, the owner included.
create function app.crm_forbid_rewrite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is history: it is never changed or removed', tg_table_name
    using errcode = 'RZC08';
end;
$$;

revoke execute on function app.crm_forbid_rewrite() from public;

-- A row that may be changed but never removed.
create function app.crm_forbid_removal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'a % row is kept for ever: it is retired, never removed', tg_table_name
    using errcode = 'RZC08';
end;
$$;

revoke execute on function app.crm_forbid_removal() from public;

-- Whether a segment's criteria are ones the evaluator knows. A criterion it
-- does not know is refused when the segment is written and not ignored when it
-- is read, because a segment that silently drops a filter reaches more people
-- than its author meant to write to.
create function app.crm_segment_criteria_are_valid(p_criteria jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_criteria is not null
     and pg_catalog.jsonb_typeof(p_criteria) = 'object'
     and pg_catalog.octet_length(p_criteria::text) <= 4000
     and not exists (
       select 1
         from pg_catalog.jsonb_each(p_criteria) as criterion(key, value)
        where criterion.key not in (
                'guestType', 'minStays', 'accountType',
                'hasEmailConsent', 'hasSmsConsent', 'lastStayWithinDays')
           or (criterion.key = 'guestType'
               and not (pg_catalog.jsonb_typeof(criterion.value) = 'string'
                        and criterion.value #>> '{}' in ('guest', 'resident')))
           or (criterion.key = 'accountType'
               and not (pg_catalog.jsonb_typeof(criterion.value) = 'string'
                        and criterion.value #>> '{}' in
                            ('corporate', 'travel_agency', 'university', 'partner')))
           or (criterion.key in ('hasEmailConsent', 'hasSmsConsent')
               and pg_catalog.jsonb_typeof(criterion.value) <> 'boolean')
           or (criterion.key = 'minStays'
               and not (pg_catalog.jsonb_typeof(criterion.value) = 'number'
                        and (criterion.value #>> '{}') ~ '^[0-9]{1,4}$'))
           or (criterion.key = 'lastStayWithinDays'
               and not (pg_catalog.jsonb_typeof(criterion.value) = 'number'
                        and (criterion.value #>> '{}') ~ '^[1-9][0-9]{0,3}$'
                        and (criterion.value #>> '{}')::integer <= 3650)));
$$;

comment on function app.crm_segment_criteria_are_valid(jsonb) is
  'True when every key of a segment''s criteria is one the evaluator knows and its value has the right shape. A key it does not know makes the segment unwritable (ADR 0080).';

revoke execute on function app.crm_segment_criteria_are_valid(jsonb) from public;
grant execute on function app.crm_segment_criteria_are_valid(jsonb) to ranza_app;

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------

-- A company, an agency, a university or a partner the Organization does
-- business with. One per name, retired and never removed: a stay that was
-- billed through an account keeps naming it.
create table public.crm_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  account_type text not null,
  name text not null,
  tax_id text,
  contact_name text,
  contact_email text,
  contact_phone text,
  billing_address text,
  negotiated_discount_bps integer not null default 0,
  credit_limit_minor bigint,
  currency char(3),
  status text not null default 'active',
  notes text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint crm_accounts_organization_fkey
    foreign key (organization_id) references public.organizations (id)
    on delete restrict on update no action,
  constraint crm_accounts_type_check
    check (account_type in ('corporate', 'travel_agency', 'university', 'partner')),
  constraint crm_accounts_name_check
    check (name = btrim(name) and char_length(name) between 1 and 200),
  constraint crm_accounts_tax_id_check
    check (tax_id is null or (tax_id = btrim(tax_id) and char_length(tax_id) between 1 and 64)),
  constraint crm_accounts_contact_name_check
    check (contact_name is null
           or (contact_name = btrim(contact_name) and char_length(contact_name) between 1 and 200)),
  constraint crm_accounts_contact_email_check
    check (contact_email is null
           or (contact_email = lower(btrim(contact_email))
               and char_length(contact_email) between 3 and 320
               and contact_email like '%_@_%')),
  constraint crm_accounts_contact_phone_check
    check (contact_phone is null
           or (contact_phone = btrim(contact_phone) and char_length(contact_phone) between 3 and 40)),
  constraint crm_accounts_billing_address_check
    check (billing_address is null
           or (billing_address = btrim(billing_address) and char_length(billing_address) between 1 and 500)),
  constraint crm_accounts_discount_check
    check (negotiated_discount_bps between 0 and 10000),
  constraint crm_accounts_credit_limit_check
    check (credit_limit_minor is null
           or (credit_limit_minor >= 0 and credit_limit_minor <= 1000000000000000)),
  constraint crm_accounts_currency_check
    check (currency is null or currency ~ '^[A-Z]{3}$'),
  -- A limit is an amount, and an amount with no currency is not one.
  constraint crm_accounts_limit_has_a_currency
    check (credit_limit_minor is null or currency is not null),
  constraint crm_accounts_status_check
    check (status in ('active', 'suspended', 'archived')),
  constraint crm_accounts_notes_check
    check (notes is null or (notes = btrim(notes) and char_length(notes) between 1 and 2000))
);

comment on table public.crm_accounts is
  'A corporate customer, travel agency, university or partner (blueprint 5.12). Written only through app.create_crm_account and app.update_crm_account; retired, never removed (ADR 0080).';

create unique index crm_accounts_id_organization_key
  on public.crm_accounts (id, organization_id);
create unique index crm_accounts_organization_name_key
  on public.crm_accounts (organization_id, name);
create index crm_accounts_organization_status_idx
  on public.crm_accounts (organization_id, status);

create trigger crm_accounts_are_kept
  before delete on public.crm_accounts
  for each row execute function app.crm_forbid_removal();
create trigger crm_accounts_are_kept_whole
  before truncate on public.crm_accounts
  for each statement execute function app.crm_forbid_removal();

-- ---------------------------------------------------------------------------
-- Which Guests an account stands for, and which group bookings roll up to it
-- ---------------------------------------------------------------------------

create table public.crm_account_guests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  account_id uuid not null,
  guest_id uuid not null,
  role_label text,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  constraint crm_account_guests_account_fkey
    foreign key (account_id, organization_id)
    references public.crm_accounts (id, organization_id)
    on delete restrict on update no action,
  constraint crm_account_guests_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint crm_account_guests_role_label_check
    check (role_label is null
           or (role_label = btrim(role_label) and char_length(role_label) between 1 and 80))
);

comment on table public.crm_account_guests is
  'The Guests who travel for an account, with the part they play there. A link is a present fact: ending one removes the row and the audit log keeps that it existed (ADR 0080).';

create unique index crm_account_guests_account_guest_key
  on public.crm_account_guests (account_id, guest_id);
create index crm_account_guests_guest_idx
  on public.crm_account_guests (guest_id);
create index crm_account_guests_organization_idx
  on public.crm_account_guests (organization_id);

create trigger crm_account_guests_guest_is_not_retired
  before insert on public.crm_account_guests
  for each row execute function app.guest_is_not_retired();

-- A group booking belongs to at most one account, so that what it earns is
-- counted once. The Property rides along because a group is unique only
-- together with its Property.
create table public.crm_account_booking_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  account_id uuid not null,
  booking_group_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),

  constraint crm_account_booking_groups_account_fkey
    foreign key (account_id, organization_id)
    references public.crm_accounts (id, organization_id)
    on delete restrict on update no action,
  constraint crm_account_booking_groups_group_fkey
    foreign key (booking_group_id, property_id, organization_id)
    references public.booking_groups (id, property_id, organization_id)
    on delete restrict on update no action
);

comment on table public.crm_account_booking_groups is
  'Which account a group booking is for, so its room nights and revenue roll up to the account (ADR 0080).';

create unique index crm_account_booking_groups_group_key
  on public.crm_account_booking_groups (booking_group_id);
create index crm_account_booking_groups_account_idx
  on public.crm_account_booking_groups (account_id);

-- ---------------------------------------------------------------------------
-- Marketing consent: a log, never a flag
-- ---------------------------------------------------------------------------

-- KVKK asks a controller to show that a person agreed, when, and how. A flag
-- that is overwritten shows none of that and cannot show a withdrawal. The log
-- is append-only for every role including the owner; the row with the latest
-- recorded_at for a Guest and a channel is what they currently want, and no row
-- at all is "has not agreed". recorded_at is the wall clock and not the
-- transaction's, so two rows written in one transaction still have an order.
create table public.guest_marketing_consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  guest_id uuid not null,
  channel text not null,
  granted boolean not null,
  source text not null,
  recorded_by uuid,
  recorded_at timestamptz not null default now(),

  constraint guest_marketing_consents_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint guest_marketing_consents_channel_check
    check (channel in ('email', 'sms')),
  constraint guest_marketing_consents_source_check
    check (source = btrim(source) and char_length(source) between 1 and 80)
);

comment on table public.guest_marketing_consents is
  'Append-only log of what a Guest agreed to, per channel (KVKK). The latest row for a Guest and a channel decides; none means no consent. Written only through app.record_guest_marketing_consent (ADR 0080).';

create index guest_marketing_consents_latest_idx
  on public.guest_marketing_consents (guest_id, channel, recorded_at desc, id desc);
create index guest_marketing_consents_organization_idx
  on public.guest_marketing_consents (organization_id);

create trigger guest_marketing_consents_are_history
  before update or delete on public.guest_marketing_consents
  for each row execute function app.crm_forbid_rewrite();
create trigger guest_marketing_consents_are_history_whole
  before truncate on public.guest_marketing_consents
  for each statement execute function app.crm_forbid_rewrite();
create trigger guest_marketing_consents_guest_is_not_retired
  before insert on public.guest_marketing_consents
  for each row execute function app.guest_is_not_retired();

-- What a Guest wants on one channel now: true only when the latest row says so.
-- Invoker, and executable by the runtime role so a screen can ask it under the
-- reader's own policies.
create function app.crm_latest_consent(p_guest_id uuid, p_channel text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select consent.granted
       from public.guest_marketing_consents as consent
      where consent.guest_id = p_guest_id
        and consent.channel = p_channel
      order by consent.recorded_at desc, consent.id desc
      limit 1),
    false);
$$;

comment on function app.crm_latest_consent(uuid, text) is
  'Whether the latest consent row of a Guest on a channel is a grant. No row is false (KVKK, ADR 0080).';

revoke execute on function app.crm_latest_consent(uuid, text) from public;
grant execute on function app.crm_latest_consent(uuid, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Segments
-- ---------------------------------------------------------------------------

create table public.crm_segments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid,
  name text not null,
  description text,
  criteria_json jsonb not null default '{}'::jsonb,
  archived_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint crm_segments_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint crm_segments_organization_fkey
    foreign key (organization_id) references public.organizations (id)
    on delete restrict on update no action,
  constraint crm_segments_name_check
    check (name = btrim(name) and char_length(name) between 1 and 120),
  constraint crm_segments_description_check
    check (description is null
           or (description = btrim(description) and char_length(description) between 1 and 500)),
  constraint crm_segments_criteria_check
    check (app.crm_segment_criteria_are_valid(criteria_json))
);

comment on table public.crm_segments is
  'A saved question about Guests, as criteria the evaluator knows. What it matches is computed when asked and never stored, so a segment cannot go stale (ADR 0080).';

create unique index crm_segments_id_organization_key
  on public.crm_segments (id, organization_id);
create unique index crm_segments_organization_name_key
  on public.crm_segments (organization_id, name);

create trigger crm_segments_are_kept
  before delete on public.crm_segments
  for each row execute function app.crm_forbid_removal();
create trigger crm_segments_are_kept_whole
  before truncate on public.crm_segments
  for each statement execute function app.crm_forbid_removal();

-- ---------------------------------------------------------------------------
-- Campaigns and the ledger of who was written to
-- ---------------------------------------------------------------------------

create table public.crm_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid,
  segment_id uuid,
  name text not null,
  channel text not null,
  subject_tr text,
  subject_en text,
  subject_ar text,
  body_tr text,
  body_en text,
  body_ar text,
  status text not null default 'draft',
  created_by uuid not null,
  sent_by uuid,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint crm_campaigns_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint crm_campaigns_segment_fkey
    foreign key (segment_id, organization_id)
    references public.crm_segments (id, organization_id)
    on delete restrict on update no action,
  constraint crm_campaigns_organization_fkey
    foreign key (organization_id) references public.organizations (id)
    on delete restrict on update no action,
  constraint crm_campaigns_name_check
    check (name = btrim(name) and char_length(name) between 1 and 120),
  constraint crm_campaigns_channel_check
    check (channel in ('email', 'sms')),
  constraint crm_campaigns_status_check
    check (status in ('draft', 'queued', 'sent', 'cancelled')),
  constraint crm_campaigns_subject_check
    check ((subject_tr is null or (subject_tr = btrim(subject_tr) and char_length(subject_tr) between 1 and 200))
       and (subject_en is null or (subject_en = btrim(subject_en) and char_length(subject_en) between 1 and 200))
       and (subject_ar is null or (subject_ar = btrim(subject_ar) and char_length(subject_ar) between 1 and 200))),
  constraint crm_campaigns_body_check
    check ((body_tr is null or (body_tr = btrim(body_tr) and char_length(body_tr) between 1 and 5000))
       and (body_en is null or (body_en = btrim(body_en) and char_length(body_en) between 1 and 5000))
       and (body_ar is null or (body_ar = btrim(body_ar) and char_length(body_ar) between 1 and 5000))),
  -- A text message has no subject.
  constraint crm_campaigns_sms_has_no_subject
    check (channel <> 'sms' or (subject_tr is null and subject_en is null and subject_ar is null)),
  -- Sent says who sent it and when, and nothing else does.
  constraint crm_campaigns_sent_is_whole
    check ((status = 'sent') = (sent_at is not null and sent_by is not null)
           or status = 'queued')
);

comment on table public.crm_campaigns is
  'A message to a segment, in Turkish, English and Arabic. Editable while a draft; once sent or cancelled it is not changed, and it is never removed (ADR 0080).';

create unique index crm_campaigns_id_organization_key
  on public.crm_campaigns (id, organization_id);
create index crm_campaigns_organization_status_idx
  on public.crm_campaigns (organization_id, status, created_at desc);

create function app.crm_campaign_is_final_when_sent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a campaign is kept for ever'
      using errcode = 'RZC08';
  end if;
  if old.status in ('sent', 'cancelled') then
    raise exception 'a campaign that was sent or cancelled is not changed'
      using errcode = 'RZC04';
  end if;
  return new;
end;
$$;

revoke execute on function app.crm_campaign_is_final_when_sent() from public;

create trigger crm_campaigns_are_final
  before update or delete on public.crm_campaigns
  for each row execute function app.crm_campaign_is_final_when_sent();
create trigger crm_campaigns_are_kept_whole
  before truncate on public.crm_campaigns
  for each statement execute function app.crm_forbid_removal();

-- One row for every Guest the segment reached, written once, with the decision
-- made at send time. A Guest who was skipped is a row too: the proof that
-- somebody who had not agreed was not written to is the row that says so.
-- Holds no address and no words, because an append-only table could never
-- forget them; the message itself is in the notification queue, joined by
-- idempotency_key.
create table public.crm_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  campaign_id uuid not null,
  guest_id uuid not null,
  status text not null,
  reason text,
  idempotency_key text not null,
  decided_at timestamptz not null default now(),

  constraint crm_campaign_recipients_campaign_fkey
    foreign key (campaign_id, organization_id)
    references public.crm_campaigns (id, organization_id)
    on delete restrict on update no action,
  constraint crm_campaign_recipients_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint crm_campaign_recipients_status_check
    check (status in ('queued', 'skipped_no_consent', 'skipped_anonymized', 'dispatched', 'failed')),
  constraint crm_campaign_recipients_reason_check
    check (reason is null or reason ~ '^[a-z][a-z_]{2,39}$'),
  constraint crm_campaign_recipients_key_check
    check (idempotency_key = 'crm_campaign:' || campaign_id::text || ':' || guest_id::text)
);

comment on table public.crm_campaign_recipients is
  'Append-only send ledger: one row per Guest a campaign considered, with what was decided. Unique per campaign and Guest, so sending twice writes nothing twice (ADR 0080).';

create unique index crm_campaign_recipients_campaign_guest_key
  on public.crm_campaign_recipients (campaign_id, guest_id);
create index crm_campaign_recipients_guest_idx
  on public.crm_campaign_recipients (guest_id);

create trigger crm_campaign_recipients_are_history
  before update or delete on public.crm_campaign_recipients
  for each row execute function app.crm_forbid_rewrite();
create trigger crm_campaign_recipients_are_history_whole
  before truncate on public.crm_campaign_recipients
  for each statement execute function app.crm_forbid_rewrite();

-- ---------------------------------------------------------------------------
-- Interactions
-- ---------------------------------------------------------------------------

-- A call, an email, a meeting, a conversation about a contract: what was said
-- to an account or a Guest, kept in order. Append-only; the one rewrite is the
-- replacement of the words about a Guest who was erased under KVKK.
create table public.crm_interactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  account_id uuid,
  guest_id uuid,
  kind text not null,
  summary text not null,
  occurred_at timestamptz not null default now(),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),

  constraint crm_interactions_account_fkey
    foreign key (account_id, organization_id)
    references public.crm_accounts (id, organization_id)
    on delete restrict on update no action,
  constraint crm_interactions_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint crm_interactions_kind_check
    check (kind in ('call', 'email', 'meeting', 'contract', 'note')),
  constraint crm_interactions_summary_check
    check (summary = btrim(summary) and char_length(summary) between 1 and 2000),
  constraint crm_interactions_about_someone
    check (account_id is not null or guest_id is not null)
);

comment on table public.crm_interactions is
  'What was said to an account or a Guest, in order. Append-only; only the words about an erased Guest are replaced (KVKK, ADR 0080).';

create index crm_interactions_account_idx
  on public.crm_interactions (account_id, occurred_at desc)
  where account_id is not null;
create index crm_interactions_guest_idx
  on public.crm_interactions (guest_id, occurred_at desc)
  where guest_id is not null;
create index crm_interactions_organization_idx
  on public.crm_interactions (organization_id);

create function app.crm_interactions_are_history()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.guest_id is not null
     and new.summary = '[removed under KVKK]'
     and old.summary <> new.summary
     and (new.id, new.organization_id, new.account_id, new.guest_id, new.kind,
          new.occurred_at, new.recorded_by, new.created_at)
         is not distinct from
         (old.id, old.organization_id, old.account_id, old.guest_id, old.kind,
          old.occurred_at, old.recorded_by, old.created_at)
     and exists (select 1
                   from public.guests as guest
                  where guest.id = old.guest_id
                    and guest.anonymized_at is not null) then
    return new;
  end if;
  raise exception 'a crm_interactions row is history: it is never changed or removed'
    using errcode = 'RZC08';
end;
$$;

revoke execute on function app.crm_interactions_are_history() from public;

create trigger crm_interactions_are_history
  before update or delete on public.crm_interactions
  for each row execute function app.crm_interactions_are_history();
create trigger crm_interactions_are_history_whole
  before truncate on public.crm_interactions
  for each statement execute function app.crm_forbid_rewrite();
create trigger crm_interactions_guest_is_not_retired
  before insert on public.crm_interactions
  for each row execute function app.guest_is_not_retired();

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------

-- What a Guest thought, and what staff answered. The rating and the comment are
-- history; the answer is written once, by the same row, and is the only column
-- that may move from empty to filled. The words of an erased Guest are
-- replaced and the rating is kept, so an average does not move when a person
-- is forgotten.
create table public.crm_feedback (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  stay_id uuid,
  guest_id uuid,
  rating smallint not null,
  category text not null,
  comment text,
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  response text,
  responded_by uuid,
  responded_at timestamptz,

  constraint crm_feedback_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint crm_feedback_stay_fkey
    foreign key (stay_id, property_id, organization_id)
    references public.stays (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint crm_feedback_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint crm_feedback_rating_check
    check (rating between 1 and 5),
  constraint crm_feedback_category_check
    check (category in ('overall', 'cleanliness', 'service', 'value', 'facilities')),
  constraint crm_feedback_comment_check
    check (comment is null
           or (comment = btrim(comment) and char_length(comment) between 1 and 2000)),
  constraint crm_feedback_response_check
    check (response is null
           or (response = btrim(response) and char_length(response) between 1 and 2000)),
  constraint crm_feedback_response_is_whole
    check ((response is null) = (responded_at is null)
           and (response is null) = (responded_by is null))
);

comment on table public.crm_feedback is
  'A rating and a comment about a stay or a Property, and the one answer staff gave. Append-only apart from that answer and the erasure of an erased Guest''s words (ADR 0080).';

create unique index crm_feedback_id_organization_key
  on public.crm_feedback (id, organization_id);
create index crm_feedback_property_idx
  on public.crm_feedback (property_id, created_at desc);
create index crm_feedback_guest_idx
  on public.crm_feedback (guest_id)
  where guest_id is not null;
create index crm_feedback_stay_idx
  on public.crm_feedback (stay_id)
  where stay_id is not null;

create function app.crm_feedback_is_history()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  erased_comment text;
  erased_response text;
begin
  if tg_op = 'UPDATE' then
    -- The answer, once: nothing else about the row moves.
    if old.response is null
       and new.response is not null
       and (new.id, new.organization_id, new.property_id, new.stay_id, new.guest_id,
            new.rating, new.category, new.comment, new.recorded_by, new.created_at)
           is not distinct from
           (old.id, old.organization_id, old.property_id, old.stay_id, old.guest_id,
            old.rating, old.category, old.comment, old.recorded_by, old.created_at) then
      return new;
    end if;

    -- The words of an erased Guest are replaced; the rating stays.
    erased_comment := case when old.comment is null then null else '[removed under KVKK]' end;
    erased_response := case when old.response is null then null else '[removed under KVKK]' end;
    if old.guest_id is not null
       and new.comment is not distinct from erased_comment
       and new.response is not distinct from erased_response
       and (old.comment is not null or old.response is not null)
       and (new.id, new.organization_id, new.property_id, new.stay_id, new.guest_id,
            new.rating, new.category, new.recorded_by, new.created_at,
            new.responded_by, new.responded_at)
           is not distinct from
           (old.id, old.organization_id, old.property_id, old.stay_id, old.guest_id,
            old.rating, old.category, old.recorded_by, old.created_at,
            old.responded_by, old.responded_at)
       and exists (select 1
                     from public.guests as guest
                    where guest.id = old.guest_id
                      and guest.anonymized_at is not null) then
      return new;
    end if;
  end if;
  raise exception 'a crm_feedback row is history: only its answer is ever written, once'
    using errcode = 'RZC08';
end;
$$;

revoke execute on function app.crm_feedback_is_history() from public;

create trigger crm_feedback_is_history
  before update or delete on public.crm_feedback
  for each row execute function app.crm_feedback_is_history();
create trigger crm_feedback_is_history_whole
  before truncate on public.crm_feedback
  for each statement execute function app.crm_forbid_rewrite();
create trigger crm_feedback_guest_is_not_retired
  before insert on public.crm_feedback
  for each row execute function app.guest_is_not_retired();

-- ---------------------------------------------------------------------------
-- Reading: the gates, in the policy. Writing: nothing is granted
-- ---------------------------------------------------------------------------

alter table public.crm_accounts enable row level security;
alter table public.crm_accounts force row level security;
alter table public.crm_account_guests enable row level security;
alter table public.crm_account_guests force row level security;
alter table public.crm_account_booking_groups enable row level security;
alter table public.crm_account_booking_groups force row level security;
alter table public.guest_marketing_consents enable row level security;
alter table public.guest_marketing_consents force row level security;
alter table public.crm_segments enable row level security;
alter table public.crm_segments force row level security;
alter table public.crm_campaigns enable row level security;
alter table public.crm_campaigns force row level security;
alter table public.crm_campaign_recipients enable row level security;
alter table public.crm_campaign_recipients force row level security;
alter table public.crm_interactions enable row level security;
alter table public.crm_interactions force row level security;
alter table public.crm_feedback enable row level security;
alter table public.crm_feedback force row level security;

create policy crm_accounts_read_app on public.crm_accounts
  for select to ranza_app
  using (app.crm_reaches(organization_id, null, 'crm.view'));

create policy crm_account_guests_read_app on public.crm_account_guests
  for select to ranza_app
  using (app.crm_reaches(organization_id, null, 'crm.view'));

create policy crm_account_booking_groups_read_app on public.crm_account_booking_groups
  for select to ranza_app
  using (app.crm_reaches(organization_id, null, 'crm.view'));

create policy guest_marketing_consents_read_app on public.guest_marketing_consents
  for select to ranza_app
  using (app.crm_reaches(organization_id, null, 'crm.view'));

create policy crm_segments_read_app on public.crm_segments
  for select to ranza_app
  using (app.crm_reaches(organization_id, property_id, 'crm.view'));

create policy crm_campaigns_read_app on public.crm_campaigns
  for select to ranza_app
  using (app.crm_reaches(organization_id, property_id, 'crm.view'));

-- A recipient is read where its campaign is: the ledger has no Property of its
-- own to disagree with.
create policy crm_campaign_recipients_read_app on public.crm_campaign_recipients
  for select to ranza_app
  using (exists (
    select 1
      from public.crm_campaigns as campaign
     where campaign.id = crm_campaign_recipients.campaign_id
       and app.crm_reaches(campaign.organization_id, campaign.property_id, 'crm.view')));

create policy crm_interactions_read_app on public.crm_interactions
  for select to ranza_app
  using (app.crm_reaches(organization_id, null, 'crm.view'));

create policy crm_feedback_read_app on public.crm_feedback
  for select to ranza_app
  using (app.crm_reaches(organization_id, property_id, 'crm.view'));

grant select on
  public.crm_accounts, public.crm_account_guests, public.crm_account_booking_groups,
  public.guest_marketing_consents, public.crm_segments, public.crm_campaigns,
  public.crm_campaign_recipients, public.crm_interactions, public.crm_feedback
  to ranza_app;
