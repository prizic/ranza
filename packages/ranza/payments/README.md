# @ranza/payments

Online payment gateways, Stripe and iyzico (blueprint 5.9, ADR 0084).

## What this module owns

The `payment_gateway_configs`, `payment_gateway_secrets`, `payment_intents` and `payment_webhook_events` tables, their constraints, row-level security policies and the security-definer functions that write them, in
[`prisma/migrations/20260916024000_payments_gateways_intents_and_webhooks`](../../../prisma/migrations/20260916024000_payments_gateways_intents_and_webhooks/migration.sql) and
[`…024100_payments_commands`](../../../prisma/migrations/20260916024100_payments_commands/migration.sql), which state the end state. The design is [`docs/features/payments-distribution/`](../../../docs/features/payments-distribution/edge-cases.csv) and [ADR 0084](../../../docs/adr/0084-payment-gateways-and-distribution-revenue.md).

## Invariant: moving money is not recording it

A **payment intent** is a request to a provider to move money; a **Folio line** is the Property's record that it arrived. Nothing a Staff Member does posts a Folio payment from an online gateway. The one place an intent becomes a Folio line is `app.reconcile_payment_webhook`, reached by a delivery whose signature verified, in a worker transaction scoped to the gateway's Organization. It inserts the event first (a partial unique index makes a replay wait and then find it), locks the intent, and posts with the key `pi:<intent id>`, so any number of deliveries, in any order, on any number of connections, post exactly one payment. A closed Folio, a different amount or currency, an intent already failed or an unknown intent is recorded as that delivery's outcome and never raised, because raising would roll back the record of what the provider said.

## Secrets

A Property pastes a provider's keys into Configuration; this module encrypts them with AES-256-GCM, under a key the host supplies, before they reach the database. `payment_gateway_secrets` is granted to nobody but its owner and its check constraint rejects anything that is not that ciphertext shape, so a plaintext key cannot be stored by mistake. The application role reads a secret only as ciphertext, through `app.payment_gateway_credentials`, for a caller holding `payments.charge` at that Property, while the gateway is switched on. The webhook secret is reached by the worker role alone. No audit record, event or log line carries a key, a secret, ciphertext or anything about the payer.

## Contract

```ts
import {
  createPaymentsModule,
  createPaymentWebhookHandler,
  createSecretCipher,
  createStripeGateway,
  createIyzicoGateway,
  createResilientFetch,
} from "@ranza/payments";

const fetch = createResilientFetch({ fetch: providerFetch, onFailure: report });
const gateways = [
  createStripeGateway({ fetch }),
  createIyzicoGateway({ fetch }),
];
const cipher = createSecretCipher(keys, currentVersion);

const payments = createPaymentsModule({ db, cipher, gateways, report });
await payments.configureGateway(userId, propertyId, input);
const { checkoutUrl } = await payments.collect(userId, {
  folioId,
  gatewayConfigId,
  amountMinor: "50000",
  idempotencyKey,
  successUrl,
  cancelUrl,
  description,
  locale: "tr",
});

const handle = createPaymentWebhookHandler({
  db: workerDb,
  cipher,
  gateways,
  report,
});
const { httpStatus } = await handle({ gatewayConfigId, rawBody, headers });
```

Amounts are whole minor units, carried as text so a large one is not rounded. Nothing here reads the environment: the keys, the transports and the clock are `deps`, so a test runs the whole module with none of them real. `createSandboxFetch()` answers the providers' two endpoints in memory, for a sandbox gateway on a machine with no keys.

## What a delivery is answered

A 2xx for anything that was recorded, whatever its outcome (a retry cannot improve it); a 400 for a body that is not a notification or whose signature does not verify (the attempt is recorded); a 404 for a gateway that does not exist or is not the worker's to see; a 5xx only when something of ours failed and a retry may succeed.

## Not built

A provider call that this module cannot make honestly is not stubbed as if it could: refunds _from_ Ranza (a refund is recorded when the provider reports it), saved cards, 3-D Secure outside the provider's hosted page, and multi-currency settlement are in the edge-case file as `deferred`.
