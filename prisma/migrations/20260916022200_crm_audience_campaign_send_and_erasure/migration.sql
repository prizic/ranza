-- CRM: who a segment reaches, sending a campaign, and what erasure now reaches
-- (blueprint 5.12, ADR 0080).
--
-- The rule this migration exists to make impossible to forget is KVKK's: a
-- Guest is written to for marketing only when they agreed, on that channel, and
-- have not been erased. It is one function (app.crm_decide), asked by the
-- preview the staff member reads and by the send, so the number a person is
-- shown before pressing Send and the Guests the send writes to cannot be two
-- answers.
--
-- Sending is one transaction: the ledger row for every Guest the campaign
-- considered and the message in the notification queue for every Guest who may
-- be written to. A message exists only because a ledger row says dispatched, and
-- a ledger row says dispatched only for a Guest the rule admitted, so there is
-- no path from "did not agree" to "was written to".

-- ---------------------------------------------------------------------------
-- The rule
-- ---------------------------------------------------------------------------

-- One word per Guest, in the order the reasons are weighed. An erased Guest is
-- first: whatever the consent log says about them, they are not a person the
-- Organization writes to any more. Not agreeing comes before having no address,
-- so a Guest who did not agree is never counted as one the Organization failed
-- to reach.
create function app.crm_decide(
  p_is_anonymized boolean,
  p_has_consent boolean,
  p_has_address boolean
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when p_is_anonymized then 'skipped_anonymized'
           when not coalesce(p_has_consent, false) then 'skipped_no_consent'
           when not coalesce(p_has_address, false) then 'failed'
           else 'dispatched'
         end;
$$;

comment on function app.crm_decide(boolean, boolean, boolean) is
  'The one rule for whether a Guest is written to: erased, did not agree, has nowhere to be written, or dispatched, in that order (KVKK, ADR 0080).';

revoke execute on function app.crm_decide(boolean, boolean, boolean) from public;
grant execute on function app.crm_decide(boolean, boolean, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- Who a segment matches
-- ---------------------------------------------------------------------------

-- The evaluator. Deterministic: the same criteria over the same rows give the
-- same Guests, in any caller's hands, because it counts stays whatever the
-- caller may read (a Guest is the Organization's, not a Property's) and the
-- callers that ask it have already asked whether they may. Not executable by
-- anybody: the definers below call it.
--
-- A Guest merged into another is not a person any more and is not here. An
-- erased Guest is, so that the ledger can say they were skipped. A criterion
-- left out is not a filter; one the evaluator does not know cannot reach here,
-- because crm_segments will not store it.
--
-- hasEmailConsent is the whole of what a campaign obeys on email: the latest
-- row of the log is a grant AND the profile flag is set (see
-- app.record_guest_marketing_consent for why both).
create function app.crm_audience(
  p_organization_id uuid,
  p_property_id uuid,
  p_criteria jsonb,
  p_channel text
)
returns table (
  guest_id uuid,
  full_name text,
  is_anonymized boolean,
  stay_count integer,
  last_stay_on date,
  email_consent boolean,
  sms_consent boolean,
  channel_consent boolean,
  channel_address text
)
language sql
stable
set search_path = ''
as $$
  select scoped.id,
         scoped.full_name,
         scoped.anonymized_at is not null,
         metrics.stay_count,
         metrics.last_stay_on,
         consent.email_consent,
         consent.sms_consent,
         case p_channel when 'email' then consent.email_consent else consent.sms_consent end,
         case p_channel when 'email' then scoped.email else scoped.phone end
    from public.guests as scoped
   cross join lateral (
     select count(*)::integer as stay_count,
            max(stay.starts_on) as last_stay_on
       from public.stays as stay
       join public.reservations as booking on booking.id = stay.reservation_id
      where booking.guest_id = scoped.id
        and stay.status in ('in_house', 'departed')
        and (p_property_id is null or stay.property_id = p_property_id)
        and (not (p_criteria ? 'guestType')
             or stay.stay_type = p_criteria ->> 'guestType')
   ) as metrics
   cross join lateral (
     select app.crm_latest_consent(scoped.id, 'email') and scoped.marketing_consent as email_consent,
            app.crm_latest_consent(scoped.id, 'sms') as sms_consent
   ) as consent
   where scoped.organization_id = p_organization_id
     and scoped.merged_into_guest_id is null
     and (p_property_id is null
          or exists (select 1
                       from public.reservations as there
                      where there.guest_id = scoped.id
                        and there.property_id = p_property_id))
     and metrics.stay_count >= coalesce((p_criteria ->> 'minStays')::integer, 0)
     and (not (p_criteria ? 'lastStayWithinDays')
          or metrics.last_stay_on
               >= (pg_catalog.now() at time zone 'utc')::date
                  - (p_criteria ->> 'lastStayWithinDays')::integer)
     and (not (p_criteria ? 'accountType')
          or exists (select 1
                       from public.crm_account_guests as link
                       join public.crm_accounts as account on account.id = link.account_id
                       join public.guests as linked on linked.id = link.guest_id
                      where coalesce(linked.merged_into_guest_id, linked.id) = scoped.id
                        and account.status = 'active'
                        and account.account_type = p_criteria ->> 'accountType'))
     and (not (p_criteria ? 'hasEmailConsent')
          or consent.email_consent = (p_criteria ->> 'hasEmailConsent')::boolean)
     and (not (p_criteria ? 'hasSmsConsent')
          or consent.sms_consent = (p_criteria ->> 'hasSmsConsent')::boolean);
$$;

comment on function app.crm_audience(uuid, uuid, jsonb, text) is
  'The Guests a segment''s criteria match, with what each agreed to and where they could be written. Executable by nobody: the preview and the send ask it after asking their caller (ADR 0080).';

revoke execute on function app.crm_audience(uuid, uuid, jsonb, text)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- Preview
-- ---------------------------------------------------------------------------

-- Counts per outcome and a few names of each, for the staff member deciding
-- whether to send. out_total is the whole bucket; the rows are the first
-- p_sample of it by name. Reading, not writing.
create function app.preview_crm_audience(
  p_organization_id uuid,
  p_property_id uuid,
  p_criteria jsonb,
  p_channel text,
  p_sample integer
)
returns table (
  out_bucket text,
  out_total integer,
  out_guest_id uuid,
  out_full_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.current_user_id() is null
     or not app.crm_reaches(p_organization_id, p_property_id, 'crm.view') then
    raise exception 'that audience cannot be previewed'
      using errcode = '42501';
  end if;

  if p_channel not in ('email', 'sms')
     or not app.crm_segment_criteria_are_valid(coalesce(p_criteria, '{}'::jsonb))
     or p_sample is null or p_sample not between 1 and 200 then
    raise exception 'that audience is outside its bounds'
      using errcode = 'RZC01';
  end if;

  return query
    with decided as (
      select audience.guest_id,
             audience.full_name,
             app.crm_decide(
               audience.is_anonymized,
               audience.channel_consent,
               audience.channel_address is not null) as bucket
        from app.crm_audience(
               p_organization_id, p_property_id,
               coalesce(p_criteria, '{}'::jsonb), p_channel) as audience
    ), ranked as (
      select decided.*,
             pg_catalog.count(*) over (partition by decided.bucket)::integer as bucket_total,
             pg_catalog.row_number() over (
               partition by decided.bucket
               order by decided.full_name, decided.guest_id) as place_in_bucket
        from decided
    )
    select ranked.bucket, ranked.bucket_total, ranked.guest_id, ranked.full_name
      from ranked
     where ranked.place_in_bucket <= p_sample
     order by ranked.bucket, ranked.place_in_bucket;
end;
$$;

comment on function app.preview_crm_audience(uuid, uuid, jsonb, text, integer) is
  'Counts and sample names of the Guests a segment reaches, by what the send would do with each: dispatched, skipped without consent, skipped as erased, or failed for want of an address. For a caller holding crm.view (ADR 0080).';

revoke execute on function app.preview_crm_audience(uuid, uuid, jsonb, text, integer) from public;
grant execute on function app.preview_crm_audience(uuid, uuid, jsonb, text, integer) to ranza_app;

-- ---------------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------------

create function app.send_crm_campaign(p_campaign_id uuid)
returns table (
  out_dispatched integer,
  out_skipped_no_consent integer,
  out_skipped_anonymized integer,
  out_failed integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  campaign public.crm_campaigns%rowtype;
  acting uuid := app.current_user_id();
  organization_locale text;
  criteria jsonb := '{}'::jsonb;
  chosen_subject text;
  chosen_body text;
  footer text;
  counts record;
begin
  select found_campaign.* into campaign
    from public.crm_campaigns as found_campaign
   where found_campaign.id = p_campaign_id
     for update;

  if not found
     or acting is null
     or not app.crm_reaches(campaign.organization_id, campaign.property_id, 'crm.send_campaigns') then
    raise exception 'that campaign cannot be sent'
      using errcode = '42501';
  end if;

  if campaign.status <> 'draft' then
    raise exception 'only a draft campaign is sent, and only once'
      using errcode = 'RZC04';
  end if;

  select organization.default_locale into organization_locale
    from public.organizations as organization
   where organization.id = campaign.organization_id;

  chosen_subject := case organization_locale
    when 'tr' then campaign.subject_tr
    when 'ar' then campaign.subject_ar
    else campaign.subject_en end;
  chosen_body := case organization_locale
    when 'tr' then campaign.body_tr
    when 'ar' then campaign.body_ar
    else campaign.body_en end;

  if chosen_body is null
     or (campaign.channel = 'email' and chosen_subject is null) then
    raise exception 'the campaign has no words in the language it would be sent in'
      using errcode = 'RZC05';
  end if;

  if campaign.segment_id is not null then
    select segment.criteria_json into criteria
      from public.crm_segments as segment
     where segment.id = campaign.segment_id
       and segment.archived_at is null;
    if not found then
      raise exception 'that campaign names a segment that is archived'
        using errcode = 'RZC01';
    end if;
  end if;

  footer := case organization_locale
    when 'tr' then 'Bu iletiyi bizden haber almayı kabul ettiğiniz için alıyorsunuz. Vazgeçmek için tesisimize bildirmeniz yeterli; geri çekme talebiniz kayda alınır.'
    when 'ar' then 'تصلك هذه الرسالة لأنك وافقت على تلقي أخبارنا. لإيقافها أبلغ المنشأة وسنسجّل سحب موافقتك.'
    else 'You are receiving this because you agreed to hear from us. To stop, tell the property and your withdrawal will be recorded.' end;

  -- Every Guest the segment reached gets a ledger row; only a dispatched one
  -- gets a message, and the message is taken from the ledger row just written,
  -- so there is no Guest in the queue the ledger does not name. The messages
  -- CTE is not read by the final select and is executed to completion anyway.
  with decided as (
    select audience.guest_id,
           audience.channel_address,
           app.crm_decide(
             audience.is_anonymized,
             audience.channel_consent,
             audience.channel_address is not null) as status
      from app.crm_audience(
             campaign.organization_id, campaign.property_id, criteria,
             campaign.channel) as audience
  ), ledger as (
    insert into public.crm_campaign_recipients
      (organization_id, campaign_id, guest_id, status, reason, idempotency_key)
    select campaign.organization_id, campaign.id, decided.guest_id, decided.status,
           case when decided.status = 'failed' then 'no_address' end,
           'crm_campaign:' || campaign.id::text || ':' || decided.guest_id::text
      from decided
    on conflict (campaign_id, guest_id) do nothing
    returning guest_id, status, idempotency_key
  ), queued as (
    insert into notifications.messages
      (organization_id, channel, recipient, locale, template_key, subject,
       body_text, body_html, idempotency_key)
    select campaign.organization_id, campaign.channel,
           pg_catalog.btrim(decided.channel_address), organization_locale,
           'crm_campaign',
           case when campaign.channel = 'email' then chosen_subject else '' end,
           chosen_body || E'\n\n' || footer, null, ledger.idempotency_key
      from ledger
      join decided on decided.guest_id = ledger.guest_id
     where ledger.status = 'dispatched'
    on conflict (organization_id, idempotency_key) do nothing
    returning 1
  )
  select pg_catalog.count(*) filter (where ledger.status = 'dispatched')::integer as dispatched,
         pg_catalog.count(*) filter (where ledger.status = 'skipped_no_consent')::integer as skipped_no_consent,
         pg_catalog.count(*) filter (where ledger.status = 'skipped_anonymized')::integer as skipped_anonymized,
         pg_catalog.count(*) filter (where ledger.status = 'failed')::integer as failed
    into counts
    from ledger;

  update public.crm_campaigns as target
     set status = 'sent',
         sent_by = acting,
         sent_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where target.id = campaign.id;

  perform app.crm_record(
    campaign.organization_id, 'crm.campaign_sent', 'crm_campaign', campaign.id,
    null,
    pg_catalog.jsonb_build_object(
      'channel', campaign.channel,
      'dispatched', counts.dispatched,
      'skippedNoConsent', counts.skipped_no_consent,
      'skippedAnonymized', counts.skipped_anonymized,
      'failed', counts.failed),
    'crm.campaign_dispatched',
    pg_catalog.jsonb_build_object(
      'campaignId', campaign.id,
      'channel', campaign.channel,
      'dispatched', counts.dispatched,
      'skippedNoConsent', counts.skipped_no_consent,
      'skippedAnonymized', counts.skipped_anonymized,
      'failed', counts.failed));

  return query
    select counts.dispatched, counts.skipped_no_consent,
           counts.skipped_anonymized, counts.failed;
end;
$$;

comment on function app.send_crm_campaign(uuid) is
  'Sends a draft campaign, once, for a caller holding crm.send_campaigns: one ledger row for every Guest the segment reached and a queued message only for a Guest who agreed on that channel and has not been erased. The words go in the Organization''s language. The audit record and the event carry counts, never an address or a word (KVKK, ADR 0080).';

revoke execute on function app.send_crm_campaign(uuid) from public;
grant execute on function app.send_crm_campaign(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Delivery
-- ---------------------------------------------------------------------------

-- What the ledger decided, and what became of the messages it queued. The
-- notification queue's own read wants integrations.view, which is not what
-- reading a campaign should take; this answers counts only, from the same two
-- tables, to somebody who may read the campaign.
create function app.crm_campaign_delivery(p_campaign_id uuid)
returns table (
  out_source text,
  out_status text,
  out_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  campaign public.crm_campaigns%rowtype;
begin
  select found_campaign.* into campaign
    from public.crm_campaigns as found_campaign
   where found_campaign.id = p_campaign_id;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(campaign.organization_id, campaign.property_id, 'crm.view') then
    raise exception 'that campaign cannot be read'
      using errcode = '42501';
  end if;

  return query
    select 'ledger'::text, recipient.status, pg_catalog.count(*)::integer
      from public.crm_campaign_recipients as recipient
     where recipient.campaign_id = campaign.id
     group by recipient.status
    union all
    select 'delivery'::text, message.status, pg_catalog.count(*)::integer
      from public.crm_campaign_recipients as recipient
      join notifications.messages as message
        on message.organization_id = recipient.organization_id
       and message.idempotency_key = recipient.idempotency_key
     where recipient.campaign_id = campaign.id
     group by message.status;
end;
$$;

comment on function app.crm_campaign_delivery(uuid) is
  'Counts of what a campaign decided for each Guest and of what became of the messages it queued, for a caller holding crm.view (ADR 0080).';

revoke execute on function app.crm_campaign_delivery(uuid) from public;
grant execute on function app.crm_campaign_delivery(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- What an account is worth
-- ---------------------------------------------------------------------------

-- Stays, nights and what was billed, per currency, for the Guests an account
-- stands for and the group bookings linked to it, each stay counted once. A
-- Guest merged into another is followed to the survivor, whose booking holds
-- the stays now. Money is read only by a caller who may read Folios; for
-- anyone else the amount is not computed. Billed is charges, discounts and
-- credits net of their reversals, and never tax, payments or refunds.
create function app.crm_account_production(p_account_id uuid)
returns table (
  out_currency text,
  out_stays integer,
  out_room_nights integer,
  out_billed_minor bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  account public.crm_accounts%rowtype;
  may_read_money boolean;
begin
  select found_account.* into account
    from public.crm_accounts as found_account
   where found_account.id = p_account_id;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(account.organization_id, null, 'crm.view') then
    raise exception 'that account cannot be read'
      using errcode = '42501';
  end if;

  may_read_money := app.has_organization_permission(
    account.organization_id, 'finance.manage_folio');

  return query
    with stays_of_account as (
      select distinct stay.id, stay.property_id, stay.status, stay.starts_on, stay.ends_on
        from public.stays as stay
        join public.reservations as booking on booking.id = stay.reservation_id
       where stay.status in ('in_house', 'departed')
         and stay.organization_id = account.organization_id
         and (booking.guest_id in (
                select coalesce(linked.merged_into_guest_id, linked.id)
                  from public.crm_account_guests as link
                  join public.guests as linked on linked.id = link.guest_id
                 where link.account_id = account.id)
              or booking.booking_group_id in (
                select grouped.booking_group_id
                  from public.crm_account_booking_groups as grouped
                 where grouped.account_id = account.id))
    ), billed as (
      select folio.stay_id,
             pg_catalog.sum(line.amount_minor) as amount_minor
        from public.folios as folio
        join public.folio_lines as line on line.folio_id = folio.id
        left join public.folio_lines as original on original.id = line.reverses_line_id
       where folio.stay_id in (select id from stays_of_account)
         and (line.line_type in ('charge', 'discount', 'credit')
              or (line.line_type = 'reversal'
                  and original.line_type in ('charge', 'discount', 'credit')))
       group by folio.stay_id
    )
    select pg_catalog.btrim(property.currency::text),
           pg_catalog.count(*)::integer,
           pg_catalog.sum(greatest(0,
             (case when stay.status = 'departed'
                   then coalesce(stay.ends_on, stay.starts_on)
                   else app.property_today(stay.property_id) end)
             - stay.starts_on))::integer,
           case when may_read_money
                then coalesce(pg_catalog.sum(billed.amount_minor), 0)::bigint
           end
      from stays_of_account as stay
      join public.properties as property on property.id = stay.property_id
      left join billed on billed.stay_id = stay.id
     group by pg_catalog.btrim(property.currency::text)
     order by pg_catalog.btrim(property.currency::text);
end;
$$;

comment on function app.crm_account_production(uuid) is
  'Stays, room nights and what was billed, per currency, for an account''s Guests and group bookings, each stay once, for a caller holding crm.view. The amount is not computed for a caller who may not read Folios (ADR 0080).';

revoke execute on function app.crm_account_production(uuid) from public;
grant execute on function app.crm_account_production(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Erasure reaches what CRM holds
-- ---------------------------------------------------------------------------

-- app.anonymize_guest (20260916017500), replaced and not edited: it learns the
-- three places CRM keeps words about a person. A grant of consent is withdrawn
-- first, while the Guest may still take a row; once they are erased the words
-- other people wrote about them are replaced, and the rating, the counts and
-- the ledger stay, so no average or total moves when somebody is forgotten.
-- The triggers on those tables let that replacement through only for a Guest
-- whose anonymized_at is set, so it follows the update of the Guest.
create or replace function app.anonymize_guest(p_guest_id uuid, p_reason text)
returns table (out_organization_id uuid, out_notes_erased integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.guests%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  erased integer;
  had_particulars boolean;
  withdrawn integer;
  kept_login boolean;
  crm_erased integer;
  withdrawn_channel text;
begin
  select guest.* into target
    from public.guests as guest
   where guest.id = p_guest_id
     for update;

  if not found
     or app.current_user_id() is null
     or target.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              target.organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              target.organization_id, 'guests.privacy_manage') then
    raise exception 'that Guest cannot be anonymized'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZG01';
  end if;

  if target.anonymized_at is not null
     or target.merged_into_guest_id is not null then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZG02';
  end if;

  if target.legal_hold then
    raise exception 'a legal hold keeps that Guest''s record'
      using errcode = 'RZG04';
  end if;

  if exists (
       select 1
         from public.reservations as booking
        where booking.guest_id = target.id
          and booking.status in ('requested', 'confirmed', 'checked_in'))
     or exists (
       select 1
         from public.stays as stay
         join public.reservations as booking on booking.id = stay.reservation_id
        where booking.guest_id = target.id
          and stay.status in ('reserved', 'in_house'))
     or exists (
       select 1
         from public.folios as folio
         join public.stays as stay on stay.id = folio.stay_id
         join public.reservations as booking on booking.id = stay.reservation_id
        where booking.guest_id = target.id
          and folio.status = 'open') then
    raise exception 'that Guest has a booking, a stay or an open Folio'
      using errcode = 'RZG05';
  end if;

  select exists (select 1 from public.guest_particulars as p
                  where p.guest_id = target.id)
    into had_particulars;
  delete from public.guest_particulars as particulars
   where particulars.guest_id = target.id;

  update public.guest_notes as note
     set body = '[removed under KVKK]'
   where note.guest_id = target.id
     and note.body <> '[removed under KVKK]';
  get diagnostics erased = row_count;

  update public.reservations as booking
     set notes = null
   where booking.guest_id = target.id
     and booking.notes is not null;

  update public.guest_portal_invitations as invitation
     set status = 'revoked',
         revoked_by = app.current_user_id(),
         revoked_at = pg_catalog.now()
   where invitation.guest_id = target.id
     and invitation.status = 'pending';
  get diagnostics withdrawn = row_count;

  select exists (select 1 from public.guest_portal_invitations as invitation
                  where invitation.guest_id = target.id
                    and invitation.status = 'accepted')
    into kept_login;

  for withdrawn_channel in
    select channel.name
      from (values ('email'), ('sms')) as channel (name)
     where app.crm_latest_consent(target.id, channel.name)
  loop
    insert into public.guest_marketing_consents
      (organization_id, guest_id, channel, granted, source, recorded_by, recorded_at)
    values
      (target.organization_id, target.id, withdrawn_channel, false,
       'erased_under_kvkk', app.current_user_id(), pg_catalog.clock_timestamp());
  end loop;

  update public.guests as guest
     set full_name = 'Anonymized Guest #' || pg_catalog.left(guest.id::text, 8),
         email = null,
         phone = null,
         gender = null,
         preferences_json = null,
         accessibility_notes = null,
         marketing_consent = false,
         anonymized_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where guest.id = target.id;

  update public.crm_interactions as interaction
     set summary = '[removed under KVKK]'
   where interaction.guest_id = target.id
     and interaction.summary <> '[removed under KVKK]';
  get diagnostics crm_erased = row_count;

  update public.crm_feedback as feedback
     set comment = case when feedback.comment is null then null else '[removed under KVKK]' end,
         response = case when feedback.response is null then null else '[removed under KVKK]' end
   where feedback.guest_id = target.id
     and ((feedback.comment is not null and feedback.comment <> '[removed under KVKK]')
          or (feedback.response is not null and feedback.response <> '[removed under KVKK]'));

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    target.organization_id, app.current_user_id(), 'guest.anonymized',
    'guest', target.id, explanation,
    pg_catalog.jsonb_build_object(
      'notesErased', erased,
      'particularsErased', had_particulars,
      'invitationsWithdrawn', withdrawn,
      'portalLoginRemains', kept_login,
      'interactionsErased', crm_erased)
  );

  return query select target.organization_id, erased;
end;
$$;

comment on function app.anonymize_guest(uuid, text) is
  'Erases what identifies a Guest under KVKK for a caller holding guests.privacy_manage, refusing a legal hold, a booking to come or in progress, a stay in house and an open Folio, and never touching money, history or the audit log. Marketing consent is withdrawn and the words CRM kept about the Guest are replaced (ADR 0071, ADR 0080).';

revoke execute on function app.anonymize_guest(uuid, text) from public;
grant execute on function app.anonymize_guest(uuid, text) to ranza_app;
