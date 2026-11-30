-- CRM: the commands that write what 20260916022000 made (blueprint 5.12,
-- ADR 0080).
--
-- Every command is a definer that asks, before it reads anything else, the
-- questions blueprint 3.5 asks: the caller is somebody, they belong to the
-- Organization, they reach what the row belongs to (the whole Organization for
-- an account, a consent or an interaction; one Property for a Property's
-- segment, campaign or feedback), the CRM module is bought and on there, and
-- they hold the permission. app.crm_reaches() is all five. Not found, out of
-- reach and not permitted are one answer (42501), so the refusal says nothing
-- about what exists.
--
-- Every command writes its audit record in the same transaction, and a record
-- it could not write is a change that did not happen. What a record carries:
-- ids, the names of the fields that changed, counts. Never a name, an address,
-- a telephone number, a tax number or a word somebody wrote, because the audit
-- table is append-only and could never forget them.
--
-- Each command that other parts of the product might want to react to also
-- publishes an outbox event, with the same rule: ids and facts only.

-- ---------------------------------------------------------------------------
-- The record every command leaves
-- ---------------------------------------------------------------------------

-- Invoker, and executable by nobody but the definers that call it (which run
-- as the table owner).
create function app.crm_record(
  p_organization_id uuid,
  p_action text,
  p_subject_type text,
  p_subject_id uuid,
  p_reason text,
  p_context jsonb,
  p_event_type text,
  p_event_payload jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (p_organization_id, app.current_user_id(), p_action, p_subject_type,
     p_subject_id, p_reason, coalesce(p_context, '{}'::jsonb));

  if p_event_type is not null then
    insert into outbox.events (organization_id, event_type, payload)
    values (p_organization_id, p_event_type, coalesce(p_event_payload, '{}'::jsonb));
  end if;
end;
$$;

revoke execute on function app.crm_record(uuid, text, text, uuid, text, jsonb, text, jsonb)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------

create function app.create_crm_account(
  p_organization_id uuid,
  p_account_type text,
  p_name text,
  p_tax_id text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_billing_address text,
  p_negotiated_discount_bps integer,
  p_credit_limit_minor bigint,
  p_currency text,
  p_notes text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  account_id uuid := pg_catalog.gen_random_uuid();
begin
  if acting is null
     or not app.crm_reaches(p_organization_id, null, 'crm.manage') then
    raise exception 'that account cannot be created'
      using errcode = '42501';
  end if;

  begin
    insert into public.crm_accounts
      (id, organization_id, account_type, name, tax_id, contact_name,
       contact_email, contact_phone, billing_address, negotiated_discount_bps,
       credit_limit_minor, currency, notes, created_by)
    values
      (account_id, p_organization_id, p_account_type,
       pg_catalog.btrim(coalesce(p_name, '')),
       nullif(pg_catalog.btrim(coalesce(p_tax_id, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_contact_name, '')), ''),
       pg_catalog.lower(nullif(pg_catalog.btrim(coalesce(p_contact_email, '')), '')),
       nullif(pg_catalog.btrim(coalesce(p_contact_phone, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_billing_address, '')), ''),
       coalesce(p_negotiated_discount_bps, 0),
       p_credit_limit_minor,
       pg_catalog.upper(nullif(pg_catalog.btrim(coalesce(p_currency, '')), '')),
       nullif(pg_catalog.btrim(coalesce(p_notes, '')), ''),
       acting);
  exception
    when unique_violation then
      raise exception 'that account name is already in use'
        using errcode = 'RZC03';
    when check_violation then
      raise exception 'a value of that account is outside its bounds'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    p_organization_id, 'crm.account_created', 'crm_account', account_id, null,
    pg_catalog.jsonb_build_object('accountType', p_account_type),
    'crm.account_created',
    pg_catalog.jsonb_build_object('accountId', account_id, 'accountType', p_account_type));

  return account_id;
end;
$$;

comment on function app.create_crm_account(uuid, text, text, text, text, text, text, text, integer, bigint, text, text) is
  'Opens a corporate account, agency, university or partner for a caller holding crm.manage with reach of the whole Organization. The audit record names the type and no word the caller wrote (ADR 0080).';

revoke execute on function app.create_crm_account(uuid, text, text, text, text, text, text, text, integer, bigint, text, text) from public;
grant execute on function app.create_crm_account(uuid, text, text, text, text, text, text, text, integer, bigint, text, text) to ranza_app;

-- The whole record, replaced: a field left empty is cleared, because the person
-- pressing Save saw it and emptied it.
create function app.update_crm_account(
  p_account_id uuid,
  p_account_type text,
  p_name text,
  p_tax_id text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_billing_address text,
  p_negotiated_discount_bps integer,
  p_credit_limit_minor bigint,
  p_currency text,
  p_status text,
  p_notes text
)
returns text[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  before_row public.crm_accounts%rowtype;
  after_row public.crm_accounts%rowtype;
  changed text[] := '{}';
begin
  select account.* into before_row
    from public.crm_accounts as account
   where account.id = p_account_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(before_row.organization_id, null, 'crm.manage') then
    raise exception 'that account cannot be changed'
      using errcode = '42501';
  end if;

  begin
    update public.crm_accounts as account
       set account_type = p_account_type,
           name = pg_catalog.btrim(coalesce(p_name, '')),
           tax_id = nullif(pg_catalog.btrim(coalesce(p_tax_id, '')), ''),
           contact_name = nullif(pg_catalog.btrim(coalesce(p_contact_name, '')), ''),
           contact_email = pg_catalog.lower(nullif(pg_catalog.btrim(coalesce(p_contact_email, '')), '')),
           contact_phone = nullif(pg_catalog.btrim(coalesce(p_contact_phone, '')), ''),
           billing_address = nullif(pg_catalog.btrim(coalesce(p_billing_address, '')), ''),
           negotiated_discount_bps = coalesce(p_negotiated_discount_bps, 0),
           credit_limit_minor = p_credit_limit_minor,
           currency = pg_catalog.upper(nullif(pg_catalog.btrim(coalesce(p_currency, '')), '')),
           status = p_status,
           notes = nullif(pg_catalog.btrim(coalesce(p_notes, '')), ''),
           updated_at = pg_catalog.now()
     where account.id = before_row.id
    returning account.* into after_row;
  exception
    when unique_violation then
      raise exception 'that account name is already in use'
        using errcode = 'RZC03';
    when check_violation then
      raise exception 'a value of that account is outside its bounds'
        using errcode = 'RZC01';
  end;

  if after_row.account_type is distinct from before_row.account_type then
    changed := pg_catalog.array_append(changed, 'account_type');
  end if;
  if after_row.name is distinct from before_row.name then
    changed := pg_catalog.array_append(changed, 'name');
  end if;
  if after_row.tax_id is distinct from before_row.tax_id then
    changed := pg_catalog.array_append(changed, 'tax_id');
  end if;
  if after_row.contact_name is distinct from before_row.contact_name then
    changed := pg_catalog.array_append(changed, 'contact_name');
  end if;
  if after_row.contact_email is distinct from before_row.contact_email then
    changed := pg_catalog.array_append(changed, 'contact_email');
  end if;
  if after_row.contact_phone is distinct from before_row.contact_phone then
    changed := pg_catalog.array_append(changed, 'contact_phone');
  end if;
  if after_row.billing_address is distinct from before_row.billing_address then
    changed := pg_catalog.array_append(changed, 'billing_address');
  end if;
  if after_row.negotiated_discount_bps is distinct from before_row.negotiated_discount_bps then
    changed := pg_catalog.array_append(changed, 'negotiated_discount_bps');
  end if;
  if after_row.credit_limit_minor is distinct from before_row.credit_limit_minor then
    changed := pg_catalog.array_append(changed, 'credit_limit_minor');
  end if;
  if after_row.currency is distinct from before_row.currency then
    changed := pg_catalog.array_append(changed, 'currency');
  end if;
  if after_row.status is distinct from before_row.status then
    changed := pg_catalog.array_append(changed, 'status');
  end if;
  if after_row.notes is distinct from before_row.notes then
    changed := pg_catalog.array_append(changed, 'notes');
  end if;

  if pg_catalog.cardinality(changed) > 0 then
    perform app.crm_record(
      before_row.organization_id, 'crm.account_updated', 'crm_account',
      before_row.id, null,
      pg_catalog.jsonb_build_object('changed', pg_catalog.to_jsonb(changed)),
      'crm.account_updated',
      pg_catalog.jsonb_build_object('accountId', before_row.id));
  end if;

  return changed;
end;
$$;

comment on function app.update_crm_account(uuid, text, text, text, text, text, text, text, integer, bigint, text, text, text) is
  'Replaces an account for a caller holding crm.manage with reach of the whole Organization, and records the names of the fields that changed, never their values (ADR 0080).';

revoke execute on function app.update_crm_account(uuid, text, text, text, text, text, text, text, integer, bigint, text, text, text) from public;
grant execute on function app.update_crm_account(uuid, text, text, text, text, text, text, text, integer, bigint, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Who an account stands for
-- ---------------------------------------------------------------------------

create function app.link_crm_account_guest(
  p_account_id uuid,
  p_guest_id uuid,
  p_role_label text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  account public.crm_accounts%rowtype;
  link_id uuid;
begin
  select found_account.* into account
    from public.crm_accounts as found_account
   where found_account.id = p_account_id;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(account.organization_id, null, 'crm.manage')
     or not exists (select 1 from public.guests as guest
                     where guest.id = p_guest_id
                       and guest.organization_id = account.organization_id) then
    raise exception 'that Guest cannot be linked to that account'
      using errcode = '42501';
  end if;

  if account.status = 'archived' then
    raise exception 'an archived account takes no new Guest'
      using errcode = 'RZC01';
  end if;

  begin
    insert into public.crm_account_guests
      (organization_id, account_id, guest_id, role_label, created_by)
    values
      (account.organization_id, account.id, p_guest_id,
       nullif(pg_catalog.btrim(coalesce(p_role_label, '')), ''),
       app.current_user_id())
    on conflict (account_id, guest_id)
      do update set role_label = excluded.role_label
    returning id into link_id;
  exception
    when check_violation then
      raise exception 'that role is outside its bounds'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    account.organization_id, 'crm.account_guest_linked', 'crm_account',
    account.id, null,
    pg_catalog.jsonb_build_object('guestId', p_guest_id), null, null);

  return link_id;
end;
$$;

comment on function app.link_crm_account_guest(uuid, uuid, text) is
  'Says that a Guest travels for an account, or changes the part they play, for a caller holding crm.manage. Linking again is not an error (ADR 0080).';

revoke execute on function app.link_crm_account_guest(uuid, uuid, text) from public;
grant execute on function app.link_crm_account_guest(uuid, uuid, text) to ranza_app;

create function app.unlink_crm_account_guest(
  p_account_id uuid,
  p_guest_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  account public.crm_accounts%rowtype;
  removed integer;
begin
  select found_account.* into account
    from public.crm_accounts as found_account
   where found_account.id = p_account_id;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(account.organization_id, null, 'crm.manage') then
    raise exception 'that Guest cannot be unlinked from that account'
      using errcode = '42501';
  end if;

  delete from public.crm_account_guests as link
   where link.account_id = account.id
     and link.guest_id = p_guest_id;
  get diagnostics removed = row_count;

  if removed = 0 then
    return false;
  end if;

  perform app.crm_record(
    account.organization_id, 'crm.account_guest_unlinked', 'crm_account',
    account.id, null,
    pg_catalog.jsonb_build_object('guestId', p_guest_id), null, null);
  return true;
end;
$$;

comment on function app.unlink_crm_account_guest(uuid, uuid) is
  'Ends the link between a Guest and an account for a caller holding crm.manage. The audit log keeps that it existed (ADR 0080).';

revoke execute on function app.unlink_crm_account_guest(uuid, uuid) from public;
grant execute on function app.unlink_crm_account_guest(uuid, uuid) to ranza_app;

create function app.link_crm_account_booking_group(
  p_account_id uuid,
  p_booking_group_id uuid
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  account public.crm_accounts%rowtype;
  booking_group public.booking_groups%rowtype;
  link_id uuid;
begin
  select found_account.* into account
    from public.crm_accounts as found_account
   where found_account.id = p_account_id;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(account.organization_id, null, 'crm.manage') then
    raise exception 'that group cannot be linked to that account'
      using errcode = '42501';
  end if;

  select found_group.* into booking_group
    from public.booking_groups as found_group
   where found_group.id = p_booking_group_id
     and found_group.organization_id = account.organization_id;

  if not found then
    raise exception 'that group cannot be linked to that account'
      using errcode = '42501';
  end if;

  if account.status = 'archived' then
    raise exception 'an archived account takes no new group'
      using errcode = 'RZC01';
  end if;

  insert into public.crm_account_booking_groups
    (organization_id, property_id, account_id, booking_group_id, created_by)
  values
    (account.organization_id, booking_group.property_id, account.id,
     booking_group.id, app.current_user_id())
  on conflict (booking_group_id)
    do update set account_id = excluded.account_id
  returning id into link_id;

  perform app.crm_record(
    account.organization_id, 'crm.account_group_linked', 'crm_account',
    account.id, null,
    pg_catalog.jsonb_build_object('bookingGroupId', booking_group.id), null, null);

  return link_id;
end;
$$;

comment on function app.link_crm_account_booking_group(uuid, uuid) is
  'Says which account a group booking is for, so what it earns rolls up to the account. A group belongs to one account; linking it again moves it (ADR 0080).';

revoke execute on function app.link_crm_account_booking_group(uuid, uuid) from public;
grant execute on function app.link_crm_account_booking_group(uuid, uuid) to ranza_app;

create function app.unlink_crm_account_booking_group(p_booking_group_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  link public.crm_account_booking_groups%rowtype;
begin
  select found_link.* into link
    from public.crm_account_booking_groups as found_link
   where found_link.booking_group_id = p_booking_group_id;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(link.organization_id, null, 'crm.manage') then
    raise exception 'that group cannot be unlinked'
      using errcode = '42501';
  end if;

  delete from public.crm_account_booking_groups as removed
   where removed.id = link.id;

  perform app.crm_record(
    link.organization_id, 'crm.account_group_unlinked', 'crm_account',
    link.account_id, null,
    pg_catalog.jsonb_build_object('bookingGroupId', link.booking_group_id), null, null);
  return true;
end;
$$;

comment on function app.unlink_crm_account_booking_group(uuid) is
  'Takes a group booking out of the account it was rolled up to, for a caller holding crm.manage (ADR 0080).';

revoke execute on function app.unlink_crm_account_booking_group(uuid) from public;
grant execute on function app.unlink_crm_account_booking_group(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Consent
-- ---------------------------------------------------------------------------

-- The only way a row of the consent log is written. For email it also keeps the
-- Guest profile's flag in step, so what Guest 360 shows and what a campaign
-- obeys do not drift. The campaign obeys both: it writes to a Guest only when
-- the log's latest row is a grant AND the profile flag is set, so the profile
-- can withdraw what the log granted and can never grant what the log did not.
create function app.record_guest_marketing_consent(
  p_guest_id uuid,
  p_channel text,
  p_granted boolean,
  p_source text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  guest public.guests%rowtype;
  consent_id uuid := pg_catalog.gen_random_uuid();
  wanted_source text := pg_catalog.btrim(coalesce(p_source, ''));
begin
  select found_guest.* into guest
    from public.guests as found_guest
   where found_guest.id = p_guest_id
     for update;

  if not found
     or app.current_user_id() is null
     or p_granted is null
     or not app.crm_reaches(guest.organization_id, null, 'crm.manage') then
    raise exception 'that consent cannot be recorded'
      using errcode = '42501';
  end if;

  if p_channel not in ('email', 'sms')
     or pg_catalog.char_length(wanted_source) not between 1 and 80 then
    raise exception 'the channel or the source is outside its bounds'
      using errcode = 'RZC01';
  end if;

  insert into public.guest_marketing_consents
    (id, organization_id, guest_id, channel, granted, source, recorded_by, recorded_at)
  values
    (consent_id, guest.organization_id, guest.id, p_channel, p_granted,
     wanted_source, app.current_user_id(), pg_catalog.clock_timestamp());

  if p_channel = 'email'
     and guest.marketing_consent is distinct from p_granted then
    update public.guests as profile
       set marketing_consent = p_granted,
           consent_recorded_at = pg_catalog.now(),
           updated_at = pg_catalog.now()
     where profile.id = guest.id;
  end if;

  perform app.crm_record(
    guest.organization_id, 'crm.consent_recorded', 'guest', guest.id, null,
    pg_catalog.jsonb_build_object('channel', p_channel, 'granted', p_granted),
    'crm.consent_recorded',
    pg_catalog.jsonb_build_object('guestId', guest.id, 'channel', p_channel, 'granted', p_granted));

  return consent_id;
end;
$$;

comment on function app.record_guest_marketing_consent(uuid, text, boolean, text) is
  'Appends what a Guest agreed to, or withdrew, on one channel and where it was said, for a caller holding crm.manage. A Guest who was erased or merged takes no new row (KVKK, ADR 0080).';

revoke execute on function app.record_guest_marketing_consent(uuid, text, boolean, text) from public;
grant execute on function app.record_guest_marketing_consent(uuid, text, boolean, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Segments
-- ---------------------------------------------------------------------------

create function app.create_crm_segment(
  p_organization_id uuid,
  p_property_id uuid,
  p_name text,
  p_description text,
  p_criteria jsonb
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  segment_id uuid := pg_catalog.gen_random_uuid();
begin
  if acting is null
     or not app.crm_reaches(p_organization_id, p_property_id, 'crm.manage') then
    raise exception 'that segment cannot be created'
      using errcode = '42501';
  end if;

  begin
    insert into public.crm_segments
      (id, organization_id, property_id, name, description, criteria_json, created_by)
    values
      (segment_id, p_organization_id, p_property_id,
       pg_catalog.btrim(coalesce(p_name, '')),
       nullif(pg_catalog.btrim(coalesce(p_description, '')), ''),
       coalesce(p_criteria, '{}'::jsonb), acting);
  exception
    when unique_violation then
      raise exception 'that segment name is already in use'
        using errcode = 'RZC03';
    when check_violation then
      raise exception 'that segment is outside its bounds or asks for a criterion the evaluator does not know'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    p_organization_id, 'crm.segment_created', 'crm_segment', segment_id, null,
    pg_catalog.jsonb_build_object(
      'criteria', (select pg_catalog.jsonb_agg(criterion.key order by criterion.key)
                     from pg_catalog.jsonb_object_keys(coalesce(p_criteria, '{}'::jsonb)) as criterion(key))),
    null, null);

  return segment_id;
end;
$$;

comment on function app.create_crm_segment(uuid, uuid, text, text, jsonb) is
  'Saves a question about Guests for a caller holding crm.manage, with reach of the Property it is for or of the whole Organization when it is for none. A criterion the evaluator does not know is refused. The audit record names the criteria, never their values (ADR 0080).';

revoke execute on function app.create_crm_segment(uuid, uuid, text, text, jsonb) from public;
grant execute on function app.create_crm_segment(uuid, uuid, text, text, jsonb) to ranza_app;

create function app.update_crm_segment(
  p_segment_id uuid,
  p_name text,
  p_description text,
  p_criteria jsonb,
  p_archived boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  segment public.crm_segments%rowtype;
begin
  select found_segment.* into segment
    from public.crm_segments as found_segment
   where found_segment.id = p_segment_id
     for update;

  if not found
     or app.current_user_id() is null
     or p_archived is null
     or not app.crm_reaches(segment.organization_id, segment.property_id, 'crm.manage') then
    raise exception 'that segment cannot be changed'
      using errcode = '42501';
  end if;

  begin
    update public.crm_segments as target
       set name = pg_catalog.btrim(coalesce(p_name, '')),
           description = nullif(pg_catalog.btrim(coalesce(p_description, '')), ''),
           criteria_json = coalesce(p_criteria, '{}'::jsonb),
           archived_at = case
             when p_archived then coalesce(target.archived_at, pg_catalog.now())
             else null end,
           updated_at = pg_catalog.now()
     where target.id = segment.id;
  exception
    when unique_violation then
      raise exception 'that segment name is already in use'
        using errcode = 'RZC03';
    when check_violation then
      raise exception 'that segment is outside its bounds or asks for a criterion the evaluator does not know'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    segment.organization_id, 'crm.segment_updated', 'crm_segment', segment.id,
    null,
    pg_catalog.jsonb_build_object('archived', p_archived), null, null);
end;
$$;

comment on function app.update_crm_segment(uuid, text, text, jsonb, boolean) is
  'Replaces a saved segment, or archives it, for a caller holding crm.manage with reach of what it belongs to (ADR 0080).';

revoke execute on function app.update_crm_segment(uuid, text, text, jsonb, boolean) from public;
grant execute on function app.update_crm_segment(uuid, text, text, jsonb, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- Campaigns
-- ---------------------------------------------------------------------------

create function app.create_crm_campaign(
  p_organization_id uuid,
  p_property_id uuid,
  p_segment_id uuid,
  p_name text,
  p_channel text,
  p_subject_tr text,
  p_subject_en text,
  p_subject_ar text,
  p_body_tr text,
  p_body_en text,
  p_body_ar text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  campaign_id uuid := pg_catalog.gen_random_uuid();
begin
  if acting is null
     or not app.crm_reaches(p_organization_id, p_property_id, 'crm.manage') then
    raise exception 'that campaign cannot be created'
      using errcode = '42501';
  end if;

  -- A campaign for one Property may not borrow another Property's segment.
  if p_segment_id is not null
     and not exists (select 1
                       from public.crm_segments as segment
                      where segment.id = p_segment_id
                        and segment.organization_id = p_organization_id
                        and segment.archived_at is null
                        and (segment.property_id is null
                             or segment.property_id is not distinct from p_property_id)) then
    raise exception 'that segment cannot be used by that campaign'
      using errcode = 'RZC01';
  end if;

  begin
    insert into public.crm_campaigns
      (id, organization_id, property_id, segment_id, name, channel,
       subject_tr, subject_en, subject_ar, body_tr, body_en, body_ar, created_by)
    values
      (campaign_id, p_organization_id, p_property_id, p_segment_id,
       pg_catalog.btrim(coalesce(p_name, '')), p_channel,
       nullif(pg_catalog.btrim(coalesce(p_subject_tr, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_subject_en, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_subject_ar, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_body_tr, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_body_en, '')), ''),
       nullif(pg_catalog.btrim(coalesce(p_body_ar, '')), ''),
       acting);
  exception
    when check_violation then
      raise exception 'that campaign is outside its bounds'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    p_organization_id, 'crm.campaign_created', 'crm_campaign', campaign_id, null,
    pg_catalog.jsonb_build_object('channel', p_channel), null, null);

  return campaign_id;
end;
$$;

comment on function app.create_crm_campaign(uuid, uuid, uuid, text, text, text, text, text, text, text, text) is
  'Drafts a campaign for a caller holding crm.manage, with reach of the Property it is for or of the whole Organization when it is for none. Nothing is sent by drafting (ADR 0080).';

revoke execute on function app.create_crm_campaign(uuid, uuid, uuid, text, text, text, text, text, text, text, text) from public;
grant execute on function app.create_crm_campaign(uuid, uuid, uuid, text, text, text, text, text, text, text, text) to ranza_app;

create function app.update_crm_campaign(
  p_campaign_id uuid,
  p_segment_id uuid,
  p_name text,
  p_channel text,
  p_subject_tr text,
  p_subject_en text,
  p_subject_ar text,
  p_body_tr text,
  p_body_en text,
  p_body_ar text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  campaign public.crm_campaigns%rowtype;
begin
  select found_campaign.* into campaign
    from public.crm_campaigns as found_campaign
   where found_campaign.id = p_campaign_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(campaign.organization_id, campaign.property_id, 'crm.manage') then
    raise exception 'that campaign cannot be changed'
      using errcode = '42501';
  end if;

  if campaign.status <> 'draft' then
    raise exception 'only a draft campaign is changed'
      using errcode = 'RZC04';
  end if;

  if p_segment_id is not null
     and not exists (select 1
                       from public.crm_segments as segment
                      where segment.id = p_segment_id
                        and segment.organization_id = campaign.organization_id
                        and segment.archived_at is null
                        and (segment.property_id is null
                             or segment.property_id is not distinct from campaign.property_id)) then
    raise exception 'that segment cannot be used by that campaign'
      using errcode = 'RZC01';
  end if;

  begin
    update public.crm_campaigns as target
       set segment_id = p_segment_id,
           name = pg_catalog.btrim(coalesce(p_name, '')),
           channel = p_channel,
           subject_tr = nullif(pg_catalog.btrim(coalesce(p_subject_tr, '')), ''),
           subject_en = nullif(pg_catalog.btrim(coalesce(p_subject_en, '')), ''),
           subject_ar = nullif(pg_catalog.btrim(coalesce(p_subject_ar, '')), ''),
           body_tr = nullif(pg_catalog.btrim(coalesce(p_body_tr, '')), ''),
           body_en = nullif(pg_catalog.btrim(coalesce(p_body_en, '')), ''),
           body_ar = nullif(pg_catalog.btrim(coalesce(p_body_ar, '')), ''),
           updated_at = pg_catalog.now()
     where target.id = campaign.id;
  exception
    when check_violation then
      raise exception 'that campaign is outside its bounds'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    campaign.organization_id, 'crm.campaign_updated', 'crm_campaign',
    campaign.id, null, '{}'::jsonb, null, null);
end;
$$;

comment on function app.update_crm_campaign(uuid, uuid, text, text, text, text, text, text, text, text) is
  'Replaces a draft campaign for a caller holding crm.manage. A campaign that was sent or cancelled is not changed (ADR 0080).';

revoke execute on function app.update_crm_campaign(uuid, uuid, text, text, text, text, text, text, text, text) from public;
grant execute on function app.update_crm_campaign(uuid, uuid, text, text, text, text, text, text, text, text) to ranza_app;

create function app.cancel_crm_campaign(p_campaign_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  campaign public.crm_campaigns%rowtype;
begin
  select found_campaign.* into campaign
    from public.crm_campaigns as found_campaign
   where found_campaign.id = p_campaign_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(campaign.organization_id, campaign.property_id, 'crm.manage') then
    raise exception 'that campaign cannot be cancelled'
      using errcode = '42501';
  end if;

  if campaign.status <> 'draft' then
    raise exception 'only a draft campaign is cancelled'
      using errcode = 'RZC04';
  end if;

  update public.crm_campaigns as target
     set status = 'cancelled',
         updated_at = pg_catalog.now()
   where target.id = campaign.id;

  perform app.crm_record(
    campaign.organization_id, 'crm.campaign_cancelled', 'crm_campaign',
    campaign.id, null, '{}'::jsonb, null, null);
end;
$$;

comment on function app.cancel_crm_campaign(uuid) is
  'Withdraws a draft campaign before it is sent, for a caller holding crm.manage (ADR 0080).';

revoke execute on function app.cancel_crm_campaign(uuid) from public;
grant execute on function app.cancel_crm_campaign(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Interactions
-- ---------------------------------------------------------------------------

create function app.record_crm_interaction(
  p_account_id uuid,
  p_guest_id uuid,
  p_kind text,
  p_summary text,
  p_occurred_at timestamptz
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  organization uuid;
  interaction_id uuid := pg_catalog.gen_random_uuid();
begin
  select coalesce(
           (select account.organization_id
              from public.crm_accounts as account
             where account.id = p_account_id),
           (select guest.organization_id
              from public.guests as guest
             where guest.id = p_guest_id))
    into organization;

  if acting is null
     or organization is null
     or not app.crm_reaches(organization, null, 'crm.manage')
     or (p_account_id is not null
         and not exists (select 1 from public.crm_accounts as account
                          where account.id = p_account_id
                            and account.organization_id = organization))
     or (p_guest_id is not null
         and not exists (select 1 from public.guests as guest
                          where guest.id = p_guest_id
                            and guest.organization_id = organization)) then
    raise exception 'that interaction cannot be recorded'
      using errcode = '42501';
  end if;

  begin
    insert into public.crm_interactions
      (id, organization_id, account_id, guest_id, kind, summary, occurred_at, recorded_by)
    values
      (interaction_id, organization, p_account_id, p_guest_id, p_kind,
       pg_catalog.btrim(coalesce(p_summary, '')),
       coalesce(p_occurred_at, pg_catalog.now()), acting);
  exception
    when check_violation then
      raise exception 'that interaction is outside its bounds'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    organization, 'crm.interaction_recorded', 'crm_interaction', interaction_id,
    null, pg_catalog.jsonb_build_object('kind', p_kind), null, null);

  return interaction_id;
end;
$$;

comment on function app.record_crm_interaction(uuid, uuid, text, text, timestamptz) is
  'Appends a call, email, meeting or contract conversation about an account or a Guest for a caller holding crm.manage. The audit record names the kind and never the words (ADR 0080).';

revoke execute on function app.record_crm_interaction(uuid, uuid, text, text, timestamptz) from public;
grant execute on function app.record_crm_interaction(uuid, uuid, text, text, timestamptz) to ranza_app;

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------

create function app.record_crm_feedback(
  p_property_id uuid,
  p_stay_id uuid,
  p_guest_id uuid,
  p_rating integer,
  p_category text,
  p_comment text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  property public.properties%rowtype;
  stay_guest uuid;
  about_guest uuid := p_guest_id;
  feedback_id uuid := pg_catalog.gen_random_uuid();
begin
  select found_property.* into property
    from public.properties as found_property
   where found_property.id = p_property_id;

  if not found
     or acting is null
     or not app.crm_reaches(property.organization_id, property.id, 'crm.manage') then
    raise exception 'that feedback cannot be recorded'
      using errcode = '42501';
  end if;

  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'a rating is between 1 and 5'
      using errcode = 'RZC01';
  end if;

  if p_stay_id is not null then
    select booking.guest_id into stay_guest
      from public.stays as stay
      left join public.reservations as booking on booking.id = stay.reservation_id
     where stay.id = p_stay_id
       and stay.property_id = property.id;
    if not found then
      raise exception 'that feedback cannot be recorded'
        using errcode = '42501';
    end if;
    if about_guest is not null and stay_guest is not null and about_guest <> stay_guest then
      raise exception 'that stay is not that Guest''s'
        using errcode = 'RZC01';
    end if;
    about_guest := coalesce(about_guest, stay_guest);
  end if;

  if about_guest is not null
     and not exists (select 1 from public.guests as guest
                      where guest.id = about_guest
                        and guest.organization_id = property.organization_id) then
    raise exception 'that feedback cannot be recorded'
      using errcode = '42501';
  end if;

  begin
    insert into public.crm_feedback
      (id, organization_id, property_id, stay_id, guest_id, rating, category,
       comment, recorded_by)
    values
      (feedback_id, property.organization_id, property.id, p_stay_id,
       about_guest, p_rating, p_category,
       nullif(pg_catalog.btrim(coalesce(p_comment, '')), ''), acting);
  exception
    when check_violation then
      raise exception 'that feedback is outside its bounds'
        using errcode = 'RZC01';
  end;

  perform app.crm_record(
    property.organization_id, 'crm.feedback_recorded', 'crm_feedback',
    feedback_id, null,
    pg_catalog.jsonb_build_object('rating', p_rating, 'category', p_category),
    'crm.feedback_recorded',
    pg_catalog.jsonb_build_object(
      'feedbackId', feedback_id, 'propertyId', property.id,
      'rating', p_rating, 'category', p_category));

  return feedback_id;
end;
$$;

comment on function app.record_crm_feedback(uuid, uuid, uuid, integer, text, text) is
  'Appends a rating and a comment about a stay or a Property for a caller holding crm.manage with reach of that Property. The Guest is the stay''s when none is named, and a stay that is not the Guest''s is refused (ADR 0080).';

revoke execute on function app.record_crm_feedback(uuid, uuid, uuid, integer, text, text) from public;
grant execute on function app.record_crm_feedback(uuid, uuid, uuid, integer, text, text) to ranza_app;

create function app.respond_to_crm_feedback(
  p_feedback_id uuid,
  p_response text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  feedback public.crm_feedback%rowtype;
  wanted text := pg_catalog.btrim(coalesce(p_response, ''));
begin
  select found_feedback.* into feedback
    from public.crm_feedback as found_feedback
   where found_feedback.id = p_feedback_id
     for update;

  if not found
     or app.current_user_id() is null
     or not app.crm_reaches(feedback.organization_id, feedback.property_id, 'crm.manage') then
    raise exception 'that feedback cannot be answered'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(wanted) not between 1 and 2000 then
    raise exception 'an answer must be between 1 and 2000 characters'
      using errcode = 'RZC01';
  end if;

  if feedback.response is not null then
    raise exception 'that feedback has been answered'
      using errcode = 'RZC07';
  end if;

  update public.crm_feedback as target
     set response = wanted,
         responded_by = app.current_user_id(),
         responded_at = pg_catalog.now()
   where target.id = feedback.id;

  perform app.crm_record(
    feedback.organization_id, 'crm.feedback_answered', 'crm_feedback',
    feedback.id, null, '{}'::jsonb, null, null);
end;
$$;

comment on function app.respond_to_crm_feedback(uuid, text) is
  'Writes staff''s one answer to a piece of feedback, once, for a caller holding crm.manage with reach of that Property (ADR 0080).';

revoke execute on function app.respond_to_crm_feedback(uuid, text) from public;
grant execute on function app.respond_to_crm_feedback(uuid, text) to ranza_app;
