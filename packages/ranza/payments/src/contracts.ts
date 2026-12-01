export const GATEWAY_PROVIDERS = ["stripe", "iyzico"] as const;
export type GatewayProvider = (typeof GATEWAY_PROVIDERS)[number];

export const GATEWAY_MODES = ["sandbox", "live"] as const;
export type GatewayMode = (typeof GATEWAY_MODES)[number];

export type PaymentIntentStatus =
  | "created"
  | "pending_capture"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "refunded";

/** What a gateway row says. Never a secret: those are not readable at all. */
export interface GatewayConfigRow {
  id: string;
  propertyId: string;
  provider: GatewayProvider;
  mode: GatewayMode;
  displayLabel: string;
  publicKey: string | null;
  merchantId: string | null;
  enabled: boolean;
  /** Whether secrets were ever stored; the secrets themselves never come back. */
  secretsStored: boolean;
  secretsUpdatedAt: string | null;
}

export interface PaymentIntentRow {
  id: string;
  folioId: string;
  gatewayConfigId: string;
  provider: GatewayProvider;
  /** Whole minor units, as text so a large amount is not rounded. */
  amountMinor: string;
  currency: string;
  status: PaymentIntentStatus;
  checkoutUrl: string | null;
  failureCode: string | null;
  reconciledFolioLineId: string | null;
  createdAt: string;
}

export type WebhookReconciliation =
  | "received"
  | "reconciled"
  | "duplicate_ignored"
  | "unmatched"
  | "failed";

export interface WebhookEventRow {
  id: string;
  provider: GatewayProvider;
  externalEventId: string;
  eventType: string;
  signatureVerified: boolean;
  reconciliationStatus: WebhookReconciliation;
  errorMessage: string | null;
  duplicateCount: number;
  paymentIntentId: string | null;
  folioLineId: string | null;
  receivedAt: string;
}

export type PaymentRefusal =
  | "not_permitted"
  | "out_of_bounds"
  | "gateway_off"
  | "intent_not_waiting"
  | "folio_closed"
  | "history"
  | "provider_unavailable"
  | "provider_refused"
  | "encryption_unavailable";

/** A refusal the person can act on; the cause is kept for the host to report. */
export class PaymentRefusedError extends Error {
  readonly reason: PaymentRefusal;
  constructor(reason: PaymentRefusal, options?: ErrorOptions) {
    super(reason, options);
    this.name = "PaymentRefusedError";
    this.reason = reason;
  }
}

/** The outcome of a provider's event, in Ranza's words. */
export type DeliveryOutcome = "succeeded" | "failed" | "cancelled" | "refunded";

/** What the endpoint answers the provider, and what it did. */
export interface WebhookResult {
  /** 2xx says "received, do not resend"; 4xx "never valid"; 5xx "try again". */
  httpStatus: 200 | 400 | 404 | 500;
  outcome:
    | "reconciled"
    | "duplicate_ignored"
    | "unmatched"
    | "failed"
    | "ignored"
    | "signature_invalid"
    | "unknown_gateway"
    | "error";
}
