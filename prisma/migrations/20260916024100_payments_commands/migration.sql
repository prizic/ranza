-- Payments: the commands that write what 20260916024000 made (blueprint 5.9,
-- ADR 0084).
--
-- Two kinds of caller, and they never share a function.
--
--   A Staff Member, through ranza_app, sets a gateway up, collects a payment
--   for a Folio, cancels an attempt. Every such command begins with the acting
--   user and asks the five gates of blueprint 3.5 through app.payments_reaches()
--   before it reads anything else. Not found, out of reach and not permitted
--   are one answer (42501).
--
--   A provider, through the worker role, tells us what happened. There is no
--   user. The caller is a worker transaction scoped to one Organization
--   (app.set_worker_context), and every function below checks that scope
--   against the gateway it is asked about before it reads or writes. They are
--   executable by ranza_worker and by nobody else, so a Staff session cannot
--   mint a Folio payment by calling them.
--
-- Whether a delivery is genuine is the application's to decide: it verifies the
-- provider's signature with the gateway's webhook secret, which it reads
-- through payment_gateway_webhook_material() and decrypts with the host's key,
-- and then says so in p_signature_verified. A delivery that says it did not
-- verify is logged and does nothing.
--
-- Every command writes its audit record in the same transaction, and a record
-- it could not write is a change that did not happen. What a record carries:
-- ids, the provider, counts and the names of the things that changed. Never a
-- key, a secret, a label somebody typed, an amount's payer, or the provider's
-- own words.

-- ---------------------------------------------------------------------------
-- The record every command leaves
-- ---------------------------------------------------------------------------

-- Invoker, and executable by nobody but the definers that call it. The actor is
-- an argument because a provider's delivery has no acting user: it is recorded
-- as the Staff Member who started the payment or set the gateway up, and the
-- context says the cause was a delivery.
create function app.payments_record(
  p_organization_id uuid,
  p_action text,
  p_subject_type text,
  p_subject_id uuid,
  p_property_id uuid,
  p_actor_id uuid,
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
    (organization_id, actor_id, action, subject_type, subject_id, location_id, context)
  values
    (p_organization_id, p_actor_id, p_action, p_subject_type, p_subject_id,
     p_property_id, coalesce(p_context, '{}'::jsonb));

  if p_event_type is not null then
    insert into outbox.events (organization_id, event_type, payload)
    values (p_organization_id, p_event_type, coalesce(p_event_payload, '{}'::jsonb));
  end if;
end;
$$;

revoke execute on function app.payments_record(uuid, text, text, uuid, uuid, uuid, jsonb, text, jsonb)
  from public, ranza_app, ranza_worker, ranza_auth;

-- ---------------------------------------------------------------------------
-- A gateway is set up, and its secrets rotated
-- ---------------------------------------------------------------------------

-- The secrets arrive as ciphertext the application encrypted with the host's
-- key. Both or neither: a half-rotated gateway signs with one key and verifies
-- with another. Left out, the stored ones are kept, so changing a label does
-- not ask for the keys again.
create function app.configure_payment_gateway(
  p_property_id uuid,
  p_provider text,
  p_mode text,
  p_display_label text,
  p_public_key text,
  p_merchant_id text,
  p_secret_key_encrypted text,
  p_webhook_secret_encrypted text,
  p_key_version integer,
  p_enabled boolean
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  property_organization uuid;
  gateway_id uuid;
  secrets_changed boolean := p_secret_key_encrypted is not null;
begin
  select property.organization_id into property_organization
    from public.properties as property
   where property.id = p_property_id;

  if acting is null
     or property_organization is null
     or not app.payments_reaches(property_organization, p_property_id, 'payments.manage') then
    raise exception 'that gateway cannot be configured'
      using errcode = '42501';
  end if;

  if (p_secret_key_encrypted is null) <> (p_webhook_secret_encrypted is null) then
    raise exception 'a gateway''s secret key and webhook secret are set together'
      using errcode = 'RZP01';
  end if;

  begin
    select config.id into gateway_id
      from public.payment_gateway_configs as config
     where config.organization_id = property_organization
       and config.property_id = p_property_id
       and config.provider = p_provider
       for update;

    if gateway_id is null then
      insert into public.payment_gateway_configs
        (organization_id, property_id, provider, mode, display_label,
         public_key, merchant_id, enabled, updated_by)
      values
        (property_organization, p_property_id, p_provider, coalesce(p_mode, 'sandbox'),
         pg_catalog.btrim(coalesce(p_display_label, '')),
         nullif(pg_catalog.btrim(coalesce(p_public_key, '')), ''),
         nullif(pg_catalog.btrim(coalesce(p_merchant_id, '')), ''),
         false, acting)
      returning id into gateway_id;
    else
      update public.payment_gateway_configs
         set mode = coalesce(p_mode, mode),
             display_label = pg_catalog.btrim(coalesce(p_display_label, '')),
             public_key = nullif(pg_catalog.btrim(coalesce(p_public_key, '')), ''),
             merchant_id = nullif(pg_catalog.btrim(coalesce(p_merchant_id, '')), ''),
             updated_by = acting,
             updated_at = pg_catalog.now()
       where id = gateway_id;
    end if;

    if secrets_changed then
      insert into public.payment_gateway_secrets
        (config_id, secret_key_encrypted, webhook_secret_encrypted, key_version)
      values
        (gateway_id, p_secret_key_encrypted, p_webhook_secret_encrypted,
         coalesce(p_key_version, 1))
      on conflict (config_id) do update
         set secret_key_encrypted = excluded.secret_key_encrypted,
             webhook_secret_encrypted = excluded.webhook_secret_encrypted,
             key_version = excluded.key_version,
             updated_at = pg_catalog.now();

      update public.payment_gateway_configs
         set secrets_updated_at = pg_catalog.now()
       where id = gateway_id;
    end if;

    update public.payment_gateway_configs
       set enabled = coalesce(p_enabled, false)
     where id = gateway_id
       and enabled is distinct from coalesce(p_enabled, false);
  exception
    when check_violation then
      -- Includes the one that refuses a gateway switched on with no secrets,
      -- and a secret that is not ciphertext.
      raise exception 'a value of that gateway is outside its bounds, or it has no secrets to be switched on with'
        using errcode = 'RZP01';
  end;

  perform app.payments_record(
    property_organization, 'payments.gateway_configured', 'payment_gateway_config',
    gateway_id, p_property_id, acting,
    pg_catalog.jsonb_build_object(
      'provider', p_provider,
      'mode', coalesce(p_mode, 'sandbox'),
      'enabled', coalesce(p_enabled, false),
      'secretsChanged', secrets_changed),
    'payments.gateway_configured',
    pg_catalog.jsonb_build_object('gatewayId', gateway_id, 'propertyId', p_property_id));

  return gateway_id;
end;
$$;

comment on function app.configure_payment_gateway(uuid, text, text, text, text, text, text, text, integer, boolean) is
  'Sets up or changes a payment gateway at a Property for a caller holding payments.manage. The secrets arrive as ciphertext, both or neither. The audit record names the provider and whether the secrets changed, never a key (ADR 0084).';

revoke execute on function app.configure_payment_gateway(uuid, text, text, text, text, text, text, text, integer, boolean) from public;
grant execute on function app.configure_payment_gateway(uuid, text, text, text, text, text, text, text, integer, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- What the server needs to call the provider on a Staff Member's behalf
-- ---------------------------------------------------------------------------

-- Ciphertext only. The host's key, which is not in the database, is what turns
-- it into a key the provider accepts. Asked once per charge, by somebody who
-- may collect a payment at that Property, for a gateway that is switched on.
create function app.payment_gateway_credentials(p_config_id uuid)
returns table (
  out_provider text,
  out_mode text,
  out_public_key text,
  out_merchant_id text,
  out_secret_key_encrypted text,
  out_key_version integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  config record;
begin
  select c.* into config
    from public.payment_gateway_configs as c
   where c.id = p_config_id;

  if acting is null
     or not found
     or not app.payments_reaches(config.organization_id, config.property_id, 'payments.charge') then
    raise exception 'those credentials cannot be read'
      using errcode = '42501';
  end if;

  if not config.enabled then
    raise exception 'that gateway is not switched on'
      using errcode = 'RZP02';
  end if;

  return query
    select config.provider, config.mode, config.public_key, config.merchant_id,
           secret.secret_key_encrypted, secret.key_version
      from public.payment_gateway_secrets as secret
     where secret.config_id = config.id;
end;
$$;

comment on function app.payment_gateway_credentials(uuid) is
  'The gateway''s ciphertext for a caller holding payments.charge at its Property, while it is switched on. The only way the application role reaches a secret, and only encrypted (ADR 0084).';

revoke execute on function app.payment_gateway_credentials(uuid) from public;
grant execute on function app.payment_gateway_credentials(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- A payment intent: collecting online for a Folio
-- ---------------------------------------------------------------------------

create function app.create_payment_intent(
  p_folio_id uuid,
  p_gateway_config_id uuid,
  p_amount_minor bigint,
  p_idempotency_key text
)
returns table (out_intent_id uuid, out_status text, out_created boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target record;
  config record;
  existing record;
  intent_id uuid;
begin
  select folio.id, folio.organization_id, folio.property_id, folio.currency,
         folio.status as folio_status, stay.reservation_id, stay.status as stay_status
    into target
    from public.folios as folio
    join public.stays as stay on stay.id = folio.stay_id
   where folio.id = p_folio_id;

  if acting is null
     or not found
     or not app.payments_reaches(target.organization_id, target.property_id, 'payments.charge') then
    raise exception 'that payment cannot be collected'
      using errcode = '42501';
  end if;

  -- A retried request is the intent it already made, and only if it is the
  -- same request: a key reused for something else is a mistake worth refusing.
  select i.* into existing
    from public.payment_intents as i
   where i.organization_id = target.organization_id
     and i.idempotency_key = p_idempotency_key;
  if found then
    if existing.folio_id <> p_folio_id
       or existing.gateway_config_id <> p_gateway_config_id
       or existing.amount_minor <> p_amount_minor then
      raise exception 'that idempotency key was used for a different payment'
        using errcode = 'RZP01';
    end if;
    return query select existing.id, existing.status, false;
    return;
  end if;

  if target.folio_status <> 'open' or target.stay_status = 'cancelled' then
    raise exception 'that Folio cannot take an online payment'
      using errcode = 'RZP04';
  end if;

  select c.* into config
    from public.payment_gateway_configs as c
   where c.id = p_gateway_config_id
     and c.property_id = target.property_id
     and c.organization_id = target.organization_id;
  if not found or not config.enabled then
    raise exception 'that gateway is not set up or not switched on at this Property'
      using errcode = 'RZP02';
  end if;

  begin
    insert into public.payment_intents
      (organization_id, property_id, folio_id, reservation_id, gateway_config_id,
       provider, amount_minor, currency, idempotency_key, created_by)
    values
      (target.organization_id, target.property_id, p_folio_id, target.reservation_id,
       p_gateway_config_id, config.provider, p_amount_minor, target.currency,
       p_idempotency_key, acting)
    returning id into intent_id;
  exception
    when check_violation then
      raise exception 'that amount or key is outside its bounds'
        using errcode = 'RZP01';
  end;

  perform app.payments_record(
    target.organization_id, 'payments.intent_created', 'payment_intent', intent_id,
    target.property_id, acting,
    pg_catalog.jsonb_build_object(
      'provider', config.provider, 'folioId', p_folio_id,
      'amountMinor', p_amount_minor, 'currency', target.currency),
    'payments.intent_created',
    pg_catalog.jsonb_build_object('intentId', intent_id, 'folioId', p_folio_id));

  return query select intent_id, 'created'::text, true;
end;
$$;

comment on function app.create_payment_intent(uuid, uuid, bigint, text) is
  'Starts collecting a payment online for an open Folio, for a caller holding payments.charge at its Property. One intent per idempotency key. Records nothing on the Folio: that happens when the provider says it was paid (ADR 0084).';

revoke execute on function app.create_payment_intent(uuid, uuid, bigint, text) from public;
grant execute on function app.create_payment_intent(uuid, uuid, bigint, text) to ranza_app;

-- The provider answered: here is its id and where the Guest pays.
create function app.record_payment_intent_checkout(
  p_intent_id uuid,
  p_external_intent_id text,
  p_checkout_url text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target record;
begin
  select i.* into target from public.payment_intents as i where i.id = p_intent_id for update;

  if acting is null
     or not found
     or not app.payments_reaches(target.organization_id, target.property_id, 'payments.charge') then
    raise exception 'that payment cannot be updated'
      using errcode = '42501';
  end if;

  -- A delivery may have beaten this call: the intent is already beyond waiting,
  -- and that is not an error, only nothing left to record but the id.
  update public.payment_intents
     set external_intent_id = coalesce(external_intent_id, p_external_intent_id),
         checkout_url = coalesce(checkout_url, p_checkout_url),
         status = case when status = 'created' then 'pending_capture' else status end,
         updated_at = pg_catalog.now()
   where id = p_intent_id;

  perform app.payments_record(
    target.organization_id, 'payments.intent_checkout_opened', 'payment_intent', p_intent_id,
    target.property_id, acting,
    pg_catalog.jsonb_build_object('provider', target.provider),
    null, null);
end;
$$;

comment on function app.record_payment_intent_checkout(uuid, text, text) is
  'Records the provider''s id and the hosted checkout address for an intent, and moves it to pending_capture, for a caller holding payments.charge (ADR 0084).';

revoke execute on function app.record_payment_intent_checkout(uuid, text, text) from public;
grant execute on function app.record_payment_intent_checkout(uuid, text, text) to ranza_app;

-- The provider could not be reached, or refused.
create function app.fail_payment_intent(
  p_intent_id uuid,
  p_failure_code text,
  p_failure_message text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target record;
begin
  select i.* into target from public.payment_intents as i where i.id = p_intent_id for update;

  if acting is null
     or not found
     or not app.payments_reaches(target.organization_id, target.property_id, 'payments.charge') then
    raise exception 'that payment cannot be updated'
      using errcode = '42501';
  end if;

  if target.status not in ('created', 'pending_capture') then
    raise exception 'only a payment still waiting can fail'
      using errcode = 'RZP03';
  end if;

  update public.payment_intents
     set status = 'failed',
         failure_code = pg_catalog.left(nullif(pg_catalog.btrim(coalesce(p_failure_code, '')), ''), 80),
         failure_message = pg_catalog.left(nullif(pg_catalog.btrim(coalesce(p_failure_message, '')), ''), 300),
         updated_at = pg_catalog.now()
   where id = p_intent_id;

  perform app.payments_record(
    target.organization_id, 'payments.intent_failed', 'payment_intent', p_intent_id,
    target.property_id, acting,
    pg_catalog.jsonb_build_object(
      'provider', target.provider,
      'code', pg_catalog.left(nullif(pg_catalog.btrim(coalesce(p_failure_code, '')), ''), 80),
      'source', 'request'),
    'payments.intent_failed',
    pg_catalog.jsonb_build_object('intentId', p_intent_id));
end;
$$;

comment on function app.fail_payment_intent(uuid, text, text) is
  'Marks an intent whose provider call failed, for a caller holding payments.charge. The code is recorded in the audit log; the provider''s words only on the intent (ADR 0084).';

revoke execute on function app.fail_payment_intent(uuid, text, text) from public;
grant execute on function app.fail_payment_intent(uuid, text, text) to ranza_app;

create function app.cancel_payment_intent(p_intent_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  target record;
begin
  select i.* into target from public.payment_intents as i where i.id = p_intent_id for update;

  if acting is null
     or not found
     or not app.payments_reaches(target.organization_id, target.property_id, 'payments.charge') then
    raise exception 'that payment cannot be cancelled'
      using errcode = '42501';
  end if;

  if target.status not in ('created', 'pending_capture') then
    raise exception 'only a payment still waiting can be cancelled'
      using errcode = 'RZP03';
  end if;

  update public.payment_intents
     set status = 'cancelled', updated_at = pg_catalog.now()
   where id = p_intent_id;

  perform app.payments_record(
    target.organization_id, 'payments.intent_cancelled', 'payment_intent', p_intent_id,
    target.property_id, acting,
    pg_catalog.jsonb_build_object('provider', target.provider),
    'payments.intent_cancelled',
    pg_catalog.jsonb_build_object('intentId', p_intent_id));
end;
$$;

comment on function app.cancel_payment_intent(uuid) is
  'Withdraws a payment still waiting for the Guest, for a caller holding payments.charge. Money that already moved is a refund, not a cancellation (ADR 0084).';

revoke execute on function app.cancel_payment_intent(uuid) from public;
grant execute on function app.cancel_payment_intent(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- The provider's side: a worker transaction scoped to one Organization
-- ---------------------------------------------------------------------------

-- Which Organization a gateway belongs to, so the delivery can be handled in
-- that Organization's worker context. An id and nothing else, as
-- properties_due_for_close() is: the one cross-Organization read a webhook
-- needs, because the URL names a gateway and nothing names its Organization.
create function app.payment_webhook_organization(p_config_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select config.organization_id
    from public.payment_gateway_configs as config
   where config.id = p_config_id;
$$;

comment on function app.payment_webhook_organization(uuid) is
  'The Organization a payment gateway belongs to, for the worker role to scope a delivery by. An id and nothing else (ADR 0084).';

revoke execute on function app.payment_webhook_organization(uuid) from public, ranza_app, ranza_auth;
grant execute on function app.payment_webhook_organization(uuid) to ranza_worker;

-- What verifying a delivery needs: the provider, the webhook secret's
-- ciphertext and, for a provider whose notification carries no amount, the key
-- to ask it what was paid (iyzico). Scoped: a worker transaction for one Organization reads the
-- gateways of that Organization and no other.
create function app.payment_gateway_webhook_material(p_config_id uuid)
returns table (
  out_provider text,
  out_mode text,
  out_property_id uuid,
  out_public_key text,
  out_merchant_id text,
  out_secret_key_encrypted text,
  out_webhook_secret_encrypted text,
  out_key_version integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  scoped uuid := app.worker_organization_id();
  config record;
begin
  select c.* into config
    from public.payment_gateway_configs as c
   where c.id = p_config_id;

  if scoped is null or not found or config.organization_id <> scoped then
    raise exception 'that gateway is not in this worker''s scope'
      using errcode = '42501';
  end if;

  return query
    select config.provider, config.mode, config.property_id,
           config.public_key, config.merchant_id,
           secret.secret_key_encrypted, secret.webhook_secret_encrypted, secret.key_version
      from public.payment_gateway_secrets as secret
     where secret.config_id = config.id;
end;
$$;

comment on function app.payment_gateway_webhook_material(uuid) is
  'The ciphertext of a gateway''s webhook secret and secret key, in the worker''s Organization, so a delivery''s signature can be verified and, for iyzico, the amount confirmed with the provider. Executable by the worker role alone (ADR 0084).';

revoke execute on function app.payment_gateway_webhook_material(uuid) from public, ranza_app, ranza_auth;
grant execute on function app.payment_gateway_webhook_material(uuid) to ranza_worker;

-- A delivery has been verified, or has not. Say what it means.
--
-- p_outcome is the provider's event in our words, decided by the adapter:
-- succeeded, failed, cancelled or refunded. p_intent_id is the id we put in the
-- provider's metadata when we created the payment, and p_external_intent_id the
-- provider's own; either finds the intent, ours first, because a delivery may
-- arrive before the provider's id was recorded.
--
-- Exactly one Folio payment results from any number of deliveries, in any
-- order, on any number of connections:
--   - the event is inserted first, and the unique index makes a second insert
--     wait for the first to commit and then find it, so a replay is recognised;
--   - the intent is locked, so two different events for one intent (a provider
--     sends payment_intent.succeeded and charge.succeeded both) take turns, and
--     the second finds it already succeeded;
--   - the Folio line carries an idempotency key made from the intent, so a
--     defect in either of those still cannot post it twice.
-- A refusal on the way (a closed Folio, a mismatched amount) is recorded as the
-- delivery's outcome and never raised, because raising would roll back the log
-- of what the provider told us.
create function app.reconcile_payment_webhook(
  p_config_id uuid,
  p_external_event_id text,
  p_event_type text,
  p_intent_id uuid,
  p_external_intent_id text,
  p_outcome text,
  p_amount_minor bigint,
  p_currency text,
  p_payload_sha256 text,
  p_signature_verified boolean
)
returns table (out_status text, out_payment_intent_id uuid, out_folio_line_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  scoped uuid := app.worker_organization_id();
  config record;
  intent record;
  event_id uuid;
  duplicate record;
  line_id uuid;
  problem text;
  refunded_minor bigint;
  settled_status text;
begin
  select c.* into config
    from public.payment_gateway_configs as c
   where c.id = p_config_id;

  if scoped is null or not found or config.organization_id <> scoped then
    raise exception 'that gateway is not in this worker''s scope'
      using errcode = '42501';
  end if;

  if p_outcome not in ('succeeded', 'failed', 'cancelled', 'refunded')
     or p_external_event_id is null
     or pg_catalog.char_length(p_external_event_id) not between 1 and 200
     or p_event_type is null
     or pg_catalog.char_length(p_event_type) not between 1 and 120
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'that delivery is outside its bounds'
      using errcode = 'RZP01';
  end if;

  -- Not genuine: logged so somebody can see it was tried, and nothing else.
  if not coalesce(p_signature_verified, false) then
    insert into public.payment_webhook_events
      (organization_id, property_id, gateway_config_id, provider, external_event_id,
       event_type, payload_sha256, signature_verified, reconciliation_status,
       error_message, processed_at)
    values
      (config.organization_id, config.property_id, config.id, config.provider,
       p_external_event_id, p_event_type, p_payload_sha256, false, 'failed',
       'signature_invalid', pg_catalog.now())
    returning id into event_id;

    perform app.payments_record(
      config.organization_id, 'payments.webhook_rejected', 'payment_webhook_event',
      event_id, config.property_id, config.updated_by,
      pg_catalog.jsonb_build_object('provider', config.provider, 'source', 'gateway_webhook'),
      null, null);

    return query select 'failed'::text, null::uuid, null::uuid;
    return;
  end if;

  insert into public.payment_webhook_events
    (organization_id, property_id, gateway_config_id, provider, external_event_id,
     event_type, payload_sha256, signature_verified)
  values
    (config.organization_id, config.property_id, config.id, config.provider,
     p_external_event_id, p_event_type, p_payload_sha256, true)
  on conflict (gateway_config_id, external_event_id) where signature_verified
    do nothing
  returning id into event_id;

  if event_id is null then
    update public.payment_webhook_events as seen
       set duplicate_count = seen.duplicate_count + 1
     where seen.gateway_config_id = config.id
       and seen.external_event_id = p_external_event_id
       and seen.signature_verified
    returning seen.payment_intent_id, seen.folio_line_id into duplicate;

    return query select 'duplicate_ignored'::text, duplicate.payment_intent_id, duplicate.folio_line_id;
    return;
  end if;

  select i.* into intent
    from public.payment_intents as i
   where i.gateway_config_id = config.id
     and ((p_intent_id is not null and i.id = p_intent_id)
          or (p_external_intent_id is not null and i.external_intent_id = p_external_intent_id))
   order by (i.id = p_intent_id) desc
   limit 1
   for update;

  if not found then
    update public.payment_webhook_events
       set reconciliation_status = 'unmatched',
           error_message = 'no_such_intent',
           processed_at = pg_catalog.now()
     where id = event_id;

    perform app.payments_record(
      config.organization_id, 'payments.webhook_unmatched', 'payment_webhook_event',
      event_id, config.property_id, config.updated_by,
      pg_catalog.jsonb_build_object('provider', config.provider, 'source', 'gateway_webhook'),
      null, null);

    return query select 'unmatched'::text, null::uuid, null::uuid;
    return;
  end if;

  -- The money was asked for in one amount and one currency.
  if p_outcome in ('succeeded', 'refunded')
     and (p_amount_minor is null
          or p_amount_minor <= 0
          or p_currency is null
          or pg_catalog.upper(p_currency) <> intent.currency::text
          or (p_outcome = 'succeeded' and p_amount_minor <> intent.amount_minor)
          or (p_outcome = 'refunded' and p_amount_minor > intent.amount_minor)) then
    problem := 'amount_or_currency_mismatch';
  elsif p_outcome = 'succeeded' and intent.status in ('failed', 'cancelled') then
    problem := 'intent_not_open';
  elsif p_outcome = 'refunded' and not (intent.status = 'succeeded' and intent.reconciled_folio_line_id is not null) then
    problem := case when intent.status = 'refunded' then null else 'nothing_to_refund' end;
  end if;

  if problem is not null then
    update public.payment_webhook_events
       set payment_intent_id = intent.id,
           reconciliation_status = 'failed',
           error_message = problem,
           processed_at = pg_catalog.now()
     where id = event_id;

    perform app.payments_record(
      config.organization_id, 'payments.webhook_failed', 'payment_intent', intent.id,
      config.property_id, intent.created_by,
      pg_catalog.jsonb_build_object(
        'provider', config.provider, 'reason', problem, 'source', 'gateway_webhook'),
      'payments.webhook_failed',
      pg_catalog.jsonb_build_object('intentId', intent.id, 'reason', problem));

    return query select 'failed'::text, intent.id, null::uuid;
    return;
  end if;

  -- Nothing left to do: the intent is already where this event would put it.
  if (p_outcome = 'succeeded' and intent.status in ('succeeded', 'refunded'))
     or (p_outcome = 'refunded' and intent.status = 'refunded')
     or (p_outcome in ('failed', 'cancelled') and intent.status not in ('created', 'pending_capture')) then
    update public.payment_webhook_events
       set payment_intent_id = intent.id,
           folio_line_id = intent.reconciled_folio_line_id,
           reconciliation_status = 'duplicate_ignored',
           processed_at = pg_catalog.now()
     where id = event_id;

    return query select 'duplicate_ignored'::text, intent.id, intent.reconciled_folio_line_id;
    return;
  end if;

  if p_outcome = 'succeeded' then
    -- The one place money becomes a Folio line. A sub-block so a Folio that
    -- cannot take it (closed since, the Stay withdrawn) leaves the intent
    -- succeeded, which it is, and the delivery failed, which it also is, for
    -- a person to settle by hand.
    begin
      insert into public.folio_lines
        (organization_id, property_id, folio_id, line_type, description,
         amount_minor, payment_method, idempotency_key)
      values
        (intent.organization_id, intent.property_id, intent.folio_id, 'payment',
         pg_catalog.left('Online payment (' || config.provider || ')', 200),
         -intent.amount_minor, 'card', 'pi:' || intent.id::text)
      returning id into line_id;
    exception
      when others then
        problem := pg_catalog.left(sqlstate || ' ' || sqlerrm, 300);
    end;

    update public.payment_intents
       set status = 'succeeded',
           reconciled_folio_line_id = line_id,
           updated_at = pg_catalog.now()
     where id = intent.id;

    update public.payment_webhook_events
       set payment_intent_id = intent.id,
           folio_line_id = line_id,
           reconciliation_status = case when line_id is null then 'failed' else 'reconciled' end,
           error_message = problem,
           processed_at = pg_catalog.now()
     where id = event_id;

    perform app.payments_record(
      config.organization_id,
      case when line_id is null then 'payments.intent_unposted' else 'payments.intent_reconciled' end,
      'payment_intent', intent.id, config.property_id, intent.created_by,
      pg_catalog.jsonb_build_object(
        'provider', config.provider, 'folioId', intent.folio_id,
        'amountMinor', intent.amount_minor, 'currency', intent.currency,
        'source', 'gateway_webhook'),
      case when line_id is null then 'payments.intent_unposted' else 'payments.intent_succeeded' end,
      pg_catalog.jsonb_build_object(
        'intentId', intent.id, 'folioId', intent.folio_id, 'lineId', line_id));

    return query select case when line_id is null then 'failed' else 'reconciled' end,
                        intent.id, line_id;
    return;
  end if;

  if p_outcome = 'refunded' then
    refunded_minor := p_amount_minor;
    begin
      insert into public.folio_lines
        (organization_id, property_id, folio_id, line_type, description,
         amount_minor, payment_method, idempotency_key)
      values
        (intent.organization_id, intent.property_id, intent.folio_id, 'refund',
         pg_catalog.left('Online refund (' || config.provider || ')', 200),
         refunded_minor, 'card', 'refund:' || p_external_event_id)
      returning id into line_id;
    exception
      when others then
        problem := pg_catalog.left(sqlstate || ' ' || sqlerrm, 300);
    end;

    if line_id is not null then
      update public.payment_intents
         set status = 'refunded', updated_at = pg_catalog.now()
       where id = intent.id;
    end if;

    update public.payment_webhook_events
       set payment_intent_id = intent.id,
           folio_line_id = line_id,
           reconciliation_status = case when line_id is null then 'failed' else 'reconciled' end,
           error_message = problem,
           processed_at = pg_catalog.now()
     where id = event_id;

    perform app.payments_record(
      config.organization_id,
      case when line_id is null then 'payments.refund_unposted' else 'payments.intent_refunded' end,
      'payment_intent', intent.id, config.property_id, intent.created_by,
      pg_catalog.jsonb_build_object(
        'provider', config.provider, 'folioId', intent.folio_id,
        'amountMinor', refunded_minor, 'currency', intent.currency,
        'source', 'gateway_webhook'),
      case when line_id is null then 'payments.refund_unposted' else 'payments.intent_refunded' end,
      pg_catalog.jsonb_build_object(
        'intentId', intent.id, 'folioId', intent.folio_id, 'lineId', line_id));

    return query select case when line_id is null then 'failed' else 'reconciled' end,
                        intent.id, line_id;
    return;
  end if;

  -- failed or cancelled, while it was still waiting.
  settled_status := case p_outcome when 'cancelled' then 'cancelled' else 'failed' end;
  update public.payment_intents
     set status = settled_status,
         failure_code = case when settled_status = 'failed'
                             then pg_catalog.left(p_event_type, 80) else failure_code end,
         updated_at = pg_catalog.now()
   where id = intent.id;

  update public.payment_webhook_events
     set payment_intent_id = intent.id,
         reconciliation_status = 'reconciled',
         processed_at = pg_catalog.now()
   where id = event_id;

  perform app.payments_record(
    config.organization_id,
    case settled_status when 'cancelled' then 'payments.intent_cancelled' else 'payments.intent_failed' end,
    'payment_intent', intent.id, config.property_id, intent.created_by,
    pg_catalog.jsonb_build_object('provider', config.provider, 'source', 'gateway_webhook'),
    case settled_status when 'cancelled' then 'payments.intent_cancelled' else 'payments.intent_failed' end,
    pg_catalog.jsonb_build_object('intentId', intent.id));

  return query select 'reconciled'::text, intent.id, null::uuid;
end;
$$;

comment on function app.reconcile_payment_webhook(uuid, text, text, uuid, text, text, bigint, text, text, boolean) is
  'Applies a provider''s delivery to a payment intent and, when it says the money arrived, posts it to the Folio exactly once however often and however concurrently it is replayed. Executable by the worker role alone, scoped to the gateway''s Organization (ADR 0084).';

revoke execute on function app.reconcile_payment_webhook(uuid, text, text, uuid, text, text, bigint, text, text, boolean) from public, ranza_app, ranza_auth;
grant execute on function app.reconcile_payment_webhook(uuid, text, text, uuid, text, text, bigint, text, text, boolean) to ranza_worker;
