import type {
  DeliveryOutcome,
  GatewayMode,
  GatewayProvider,
} from "./contracts";

/** Decrypted, held for the length of one call and never stored or logged. */
export interface GatewayCredentials {
  readonly mode: GatewayMode;
  readonly publicKey: string | null;
  readonly merchantId: string | null;
  readonly secretKey: string;
}

export interface CheckoutRequest {
  readonly intentId: string;
  readonly amountMinor: bigint;
  /** Upper-case ISO 4217. */
  readonly currency: string;
  readonly description: string;
  readonly successUrl: string;
  readonly cancelUrl: string;
  readonly locale: "tr" | "en" | "ar";
}

export interface Checkout {
  /** The provider's own id for what it made: a session, a token. */
  readonly externalId: string;
  readonly url: string;
}

/**
 * A provider's notification in Ranza's words, decided by the adapter. Nothing
 * is trusted until the signature has been verified; what is read here only
 * says which intent the notification claims to be about.
 */
export interface ParsedDelivery {
  readonly eventId: string;
  readonly eventType: string;
  readonly outcome: DeliveryOutcome | null;
  readonly intentId: string | null;
  readonly externalIntentId: string | null;
  readonly amountMinor: bigint | null;
  readonly currency: string | null;
  /** Set when the notification carries no amount and the provider must be asked. */
  readonly confirmWith: string | null;
}

export interface PaymentGateway {
  readonly provider: GatewayProvider;
  createCheckout(
    credentials: GatewayCredentials,
    request: CheckoutRequest,
  ): Promise<Checkout>;
  parseDelivery(rawBody: string): ParsedDelivery | null;
  verifyDelivery(input: {
    rawBody: string;
    headers: Headers;
    webhookSecret: string;
    secretKey: string;
    nowSeconds: number;
  }): boolean;
  /**
   * For a provider whose notification names no amount: what was actually paid,
   * asked of the provider with our own credentials. Null when it was not paid.
   */
  confirmPayment(
    credentials: GatewayCredentials,
    delivery: ParsedDelivery,
  ): Promise<{ amountMinor: bigint; currency: string } | null>;
}
