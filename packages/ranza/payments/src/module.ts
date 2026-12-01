import { withOrganizationContext } from "@ranza/db";

import {
  PaymentRefusedError,
  type GatewayConfigRow,
  type GatewayMode,
  type GatewayProvider,
  type PaymentIntentRow,
  type WebhookEventRow,
} from "./contracts";
import type { GatewayCredentials, PaymentGateway } from "./gateway";
import type { PaymentsDeps, PaymentsTransaction } from "./ports";
import { refusal } from "./refusals";

export interface GatewayInput {
  provider: GatewayProvider;
  mode: GatewayMode;
  displayLabel: string;
  /** iyzico's API key, or Stripe's publishable key. */
  publicKey: string | null;
  merchantId: string | null;
  /** Plain text, only on the call that sets or rotates it; null keeps what is stored. */
  secretKey: string | null;
  webhookSecret: string | null;
  enabled: boolean;
}

export interface CollectInput {
  folioId: string;
  gatewayConfigId: string;
  /** Whole minor units, as text so a large amount is not rounded. */
  amountMinor: string;
  idempotencyKey: string;
  successUrl: string;
  cancelUrl: string;
  description: string;
  locale: "tr" | "en" | "ar";
}

export interface CollectResult {
  intentId: string;
  checkoutUrl: string;
  /** False when this was a retry of a request that already made its intent. */
  created: boolean;
}

/**
 * Online payment gateways (blueprint 5.9, ADR 0084).
 *
 * A payment intent is moving money and a Folio line is recording it, and this
 * module only ever does the first: the single place an intent becomes a Folio
 * line is `app.reconcile_payment_webhook`, reached by a verified delivery. A
 * Staff Member who "collects online" gets a link, not a payment.
 *
 * Every write is one `app.*` command that asks all five gates itself. Secrets
 * are encrypted here, with the host's key, before they reach the database, and
 * come back only as ciphertext, only to the person who may collect.
 */
export function createPaymentsModule(deps: PaymentsDeps) {
  const inContext = <T>(
    userId: string,
    work: (tx: PaymentsTransaction) => Promise<T>,
  ): Promise<T> => withOrganizationContext(deps.db, { userId }, work);

  async function command<T>(
    userId: string,
    work: (tx: PaymentsTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await inContext(userId, work);
    } catch (error) {
      throw refusal(error);
    }
  }

  const gatewayFor = (provider: GatewayProvider): PaymentGateway => {
    const found = deps.gateways.find(
      (gateway) => gateway.provider === provider,
    );
    if (!found) throw new PaymentRefusedError("provider_unavailable");
    return found;
  };

  async function listGateways(
    userId: string,
    propertyId: string,
  ): Promise<GatewayConfigRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<GatewayConfigRow[]>`
        select config.id,
               config.property_id    as "propertyId",
               config.provider,
               config.mode,
               config.display_label  as "displayLabel",
               config.public_key     as "publicKey",
               config.merchant_id    as "merchantId",
               config.enabled,
               (config.secrets_updated_at is not null) as "secretsStored",
               to_char(config.secrets_updated_at at time zone 'UTC',
                       'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "secretsUpdatedAt"
          from public.payment_gateway_configs as config
         where config.property_id = ${propertyId}::uuid
         order by config.provider`,
    );
  }

  async function configureGateway(
    userId: string,
    propertyId: string,
    input: GatewayInput,
  ): Promise<string> {
    if ((input.secretKey === null) !== (input.webhookSecret === null)) {
      throw new PaymentRefusedError("out_of_bounds");
    }
    const secret =
      input.secretKey === null ? null : deps.cipher.encrypt(input.secretKey);
    const webhook =
      input.webhookSecret === null
        ? null
        : deps.cipher.encrypt(input.webhookSecret);
    const version = secret === null ? null : deps.cipher.currentVersion;
    return command(userId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        select app.configure_payment_gateway(
          ${propertyId}::uuid, ${input.provider}, ${input.mode}, ${input.displayLabel},
          ${input.publicKey}, ${input.merchantId}, ${secret}, ${webhook},
          ${version}::int, ${input.enabled}) as id`;
      return (rows[0] as { id: string }).id;
    });
  }

  async function listIntents(
    userId: string,
    folioId: string,
  ): Promise<PaymentIntentRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<PaymentIntentRow[]>`
        select intent.id,
               intent.folio_id            as "folioId",
               intent.gateway_config_id   as "gatewayConfigId",
               intent.provider,
               intent.amount_minor::text  as "amountMinor",
               btrim(intent.currency)     as currency,
               intent.status,
               intent.checkout_url        as "checkoutUrl",
               intent.failure_code        as "failureCode",
               intent.reconciled_folio_line_id as "reconciledFolioLineId",
               to_char(intent.created_at at time zone 'UTC',
                       'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "createdAt"
          from public.payment_intents as intent
         where intent.folio_id = ${folioId}::uuid
         order by intent.created_at desc`,
    );
  }

  async function listWebhookEvents(
    userId: string,
    propertyId: string,
  ): Promise<WebhookEventRow[]> {
    return inContext(
      userId,
      (tx) => tx.$queryRaw<WebhookEventRow[]>`
        select event.id,
               event.provider,
               event.external_event_id     as "externalEventId",
               event.event_type            as "eventType",
               event.signature_verified    as "signatureVerified",
               event.reconciliation_status as "reconciliationStatus",
               event.error_message         as "errorMessage",
               event.duplicate_count       as "duplicateCount",
               event.payment_intent_id     as "paymentIntentId",
               event.folio_line_id         as "folioLineId",
               to_char(event.received_at at time zone 'UTC',
                       'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "receivedAt"
          from public.payment_webhook_events as event
         where event.property_id = ${propertyId}::uuid
         order by event.received_at desc
         limit 50`,
    );
  }

  /**
   * Starts an online payment: the intent first, then the provider's page, then
   * the link recorded on the intent. A provider that fails leaves the intent
   * failed with a code and no message of the provider's, and says so to the
   * caller; a retry of the same request finds the same intent.
   */
  async function collect(
    userId: string,
    input: CollectInput,
  ): Promise<CollectResult> {
    const made = await command(userId, async (tx) => {
      const made = await tx.$queryRaw<
        { id: string; status: string; created: boolean }[]
      >`
        select made.out_intent_id as id, made.out_status as status,
               made.out_created as created
          from app.create_payment_intent(
                 ${input.folioId}::uuid, ${input.gatewayConfigId}::uuid,
                 ${input.amountMinor}::bigint, ${input.idempotencyKey}) as made`;
      const created = made[0] as (typeof made)[number];
      // A second statement on purpose: a subselect in the one above runs on the
      // snapshot taken before the function inserted the intent, so a new
      // intent's row is invisible to it and its currency would come back null.
      const detail = await tx.$queryRaw<
        { url: string | null; currency: string }[]
      >`
        select i.checkout_url as url, btrim(i.currency) as currency
          from public.payment_intents as i
         where i.id = ${created.id}::uuid`;
      const row = { ...created, ...(detail[0] as (typeof detail)[number]) };
      const credentials = await tx.$queryRaw<
        {
          provider: GatewayProvider;
          mode: GatewayMode;
          publicKey: string | null;
          merchantId: string | null;
          secret: string;
        }[]
      >`
        select c.out_provider as provider, c.out_mode as mode,
               c.out_public_key as "publicKey", c.out_merchant_id as "merchantId",
               c.out_secret_key_encrypted as secret
          from app.payment_gateway_credentials(${input.gatewayConfigId}::uuid) as c`;
      return { intent: row, credentials: credentials[0] };
    });

    if (!made.intent.created && made.intent.url) {
      return {
        intentId: made.intent.id,
        checkoutUrl: made.intent.url,
        created: false,
      };
    }
    if (!made.credentials) throw new PaymentRefusedError("gateway_off");

    const credentials: GatewayCredentials = {
      mode: made.credentials.mode,
      publicKey: made.credentials.publicKey,
      merchantId: made.credentials.merchantId,
      secretKey: deps.cipher.decrypt(made.credentials.secret),
    };

    try {
      const checkout = await gatewayFor(
        made.credentials.provider,
      ).createCheckout(credentials, {
        intentId: made.intent.id,
        amountMinor: BigInt(input.amountMinor),
        currency: made.intent.currency,
        description: input.description,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
        locale: input.locale,
      });
      await command(
        userId,
        (tx) => tx.$executeRaw`
        select app.record_payment_intent_checkout(
          ${made.intent.id}::uuid, ${checkout.externalId}, ${checkout.url})`,
      );
      return {
        intentId: made.intent.id,
        checkoutUrl: checkout.url,
        created: made.intent.created,
      };
    } catch (error) {
      const code =
        error instanceof PaymentRefusedError ? error.reason : "provider_error";
      deps.report?.("payments.checkout_failed", {
        intentId: made.intent.id,
        provider: made.credentials.provider,
        code,
        cause: error instanceof Error ? error.message : String(error),
      });
      await command(
        userId,
        (tx) => tx.$executeRaw`
        select app.fail_payment_intent(${made.intent.id}::uuid, ${code}, null)`,
      );
      throw error instanceof PaymentRefusedError
        ? error
        : new PaymentRefusedError("provider_unavailable", { cause: error });
    }
  }

  async function cancelIntent(userId: string, intentId: string): Promise<void> {
    await command(
      userId,
      (tx) => tx.$executeRaw`
      select app.cancel_payment_intent(${intentId}::uuid)`,
    );
  }

  return {
    listGateways,
    configureGateway,
    listIntents,
    listWebhookEvents,
    collect,
    cancelIntent,
  };
}

export type PaymentsModule = ReturnType<typeof createPaymentsModule>;
