import { PaymentRefusedError, type DeliveryOutcome } from "./contracts";
import type { PaymentGateway, ParsedDelivery } from "./gateway";
import type { FetchLike } from "./resilience";
import { verifyStripeSignature } from "./signatures";

const API = "https://api.stripe.com";

interface StripeObject {
  id?: string;
  amount?: number;
  amount_received?: number;
  amount_total?: number;
  amount_refunded?: number;
  currency?: string;
  client_reference_id?: string | null;
  payment_status?: string;
  payment_intent?: string | null;
  metadata?: Record<string, string> | null;
}

interface StripeEvent {
  id?: string;
  type?: string;
  data?: { object?: StripeObject };
}

const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "CLP", "ISK"]);

/**
 * Stripe takes a Checkout Session for a hosted page and signs its webhooks.
 *
 * The intent's id travels as `client_reference_id` and in the metadata of the
 * PaymentIntent the session creates, which is how a delivery finds its intent.
 * The Idempotency-Key is the intent's id, so a retried call creates one session.
 */
export function createStripeGateway(deps: {
  fetch: FetchLike;
}): PaymentGateway {
  return {
    provider: "stripe",

    async createCheckout(credentials, request) {
      const currency = request.currency.toLowerCase();
      if (ZERO_DECIMAL.has(request.currency)) {
        throw new PaymentRefusedError("out_of_bounds");
      }
      const form = new URLSearchParams({
        mode: "payment",
        success_url: request.successUrl,
        cancel_url: request.cancelUrl,
        client_reference_id: request.intentId,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": currency,
        "line_items[0][price_data][unit_amount]":
          request.amountMinor.toString(),
        "line_items[0][price_data][product_data][name]": request.description,
        "metadata[ranza_intent_id]": request.intentId,
        "payment_intent_data[metadata][ranza_intent_id]": request.intentId,
        locale: request.locale === "tr" ? "tr" : "en",
      });
      const response = await deps.fetch(`${API}/v1/checkout/sessions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${credentials.secretKey}`,
          "content-type": "application/x-www-form-urlencoded",
          "idempotency-key": request.intentId,
        },
        body: form.toString(),
      });
      const text = await response.text();
      if (response.status !== 200) {
        throw new PaymentRefusedError("provider_refused", {
          cause: new Error(`stripe ${response.status}`),
        });
      }
      const session = JSON.parse(text) as { id?: string; url?: string };
      if (!session.id || !session.url) {
        throw new PaymentRefusedError("provider_refused");
      }
      return { externalId: session.id, url: session.url };
    },

    parseDelivery(rawBody) {
      let event: StripeEvent;
      try {
        event = JSON.parse(rawBody) as StripeEvent;
      } catch {
        return null;
      }
      const object = event.data?.object;
      if (!event.id || !event.type || !object) return null;
      const outcome = outcomeOf(event.type, object);
      if (outcome === undefined) return null;
      const intentId =
        object.client_reference_id ?? object.metadata?.ranza_intent_id ?? null;
      const amount = amountOf(event.type, object);
      return {
        eventId: event.id,
        eventType: event.type,
        outcome,
        intentId: isUuid(intentId) ? intentId : null,
        externalIntentId: event.type.startsWith("checkout.session")
          ? (object.id ?? null)
          : (object.payment_intent ?? object.id ?? null),
        amountMinor: amount === null ? null : BigInt(amount),
        currency: object.currency ? object.currency.toUpperCase() : null,
        confirmWith: null,
      } satisfies ParsedDelivery;
    },

    verifyDelivery({ rawBody, headers, webhookSecret, nowSeconds }) {
      return verifyStripeSignature({
        rawBody,
        header: headers.get("stripe-signature"),
        secret: webhookSecret,
        nowSeconds,
      });
    },

    // Stripe's notification carries the amount; nothing to ask.
    confirmPayment: () => Promise.resolve(null),
  };
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (value: string | null): value is string =>
  value !== null && UUID.test(value);

function outcomeOf(
  type: string,
  object: StripeObject,
): DeliveryOutcome | null | undefined {
  switch (type) {
    case "checkout.session.completed":
      // A delayed method completes the session before the money has moved.
      return object.payment_status === "paid" ? "succeeded" : null;
    case "checkout.session.async_payment_succeeded":
    case "payment_intent.succeeded":
      return "succeeded";
    case "checkout.session.async_payment_failed":
    case "payment_intent.payment_failed":
      return "failed";
    case "checkout.session.expired":
    case "payment_intent.canceled":
      return "cancelled";
    case "charge.refunded":
      return "refunded";
    default:
      return undefined;
  }
}

function amountOf(type: string, object: StripeObject): number | null {
  if (type === "charge.refunded") return object.amount_refunded ?? null;
  if (type.startsWith("checkout.session")) return object.amount_total ?? null;
  if (type === "payment_intent.succeeded") {
    return object.amount_received ?? object.amount ?? null;
  }
  return null;
}
