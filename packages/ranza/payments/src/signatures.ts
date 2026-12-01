import { createHmac, timingSafeEqual } from "node:crypto";

const hmacHex = (secret: string, message: string): string =>
  createHmac("sha256", secret).update(message, "utf8").digest("hex");

function sameHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(given, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Stripe's default tolerance for a delivery's timestamp: five minutes. */
export const STRIPE_TOLERANCE_SECONDS = 300;

/**
 * Stripe: `Stripe-Signature: t=<unix>,v1=<hex>[,v1=<hex>]`, where each v1 is
 * HMAC-SHA256 of `<t>.<raw body>` under the endpoint secret. At least one v1
 * must match (a secret being rolled sends two), the comparison is constant
 * time, entries of any other scheme are ignored, and a timestamp outside the
 * tolerance is refused so a captured delivery cannot be replayed later.
 * https://docs.stripe.com/webhooks#verify-manually
 */
export function verifyStripeSignature(input: {
  rawBody: string;
  header: string | null;
  secret: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}): boolean {
  if (!input.header) return false;
  let timestamp: string | undefined;
  const candidates: string[] = [];
  for (const part of input.header.split(",")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === "t") timestamp = value;
    else if (key === "v1") candidates.push(value);
  }
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || candidates.length === 0) {
    return false;
  }
  const tolerance = input.toleranceSeconds ?? STRIPE_TOLERANCE_SECONDS;
  if (Math.abs(input.nowSeconds - Number(timestamp)) > tolerance) return false;
  const expected = hmacHex(input.secret, `${timestamp}.${input.rawBody}`);
  return candidates.some((given) => sameHex(expected, given));
}

/** A header Stripe would send, for tests and for the sandbox gateway. */
export function signStripePayload(
  rawBody: string,
  secret: string,
  timestampSeconds: number,
): string {
  return `t=${timestampSeconds},v1=${hmacHex(secret, `${timestampSeconds}.${rawBody}`)}`;
}

/**
 * iyzico: `X-IYZ-SIGNATURE-V3`, hex HMAC-SHA256, keyed with the secret key, of
 * the secret key followed by the event type, the payment id, the conversation
 * id and the status for a direct payment; for the hosted checkout form the
 * message is secret key, event type, iyziPaymentId, token, conversation id and
 * status. https://docs.iyzico.com/en/advanced/webhook
 */
export interface IyzicoNotification {
  iyziEventType?: string;
  paymentId?: string | number;
  iyziPaymentId?: string | number;
  token?: string;
  paymentConversationId?: string;
  status?: string;
}

export function iyzicoSignatureMessage(
  secretKey: string,
  body: IyzicoNotification,
): string {
  const parts =
    body.token === undefined
      ? [
          body.iyziEventType,
          body.paymentId,
          body.paymentConversationId,
          body.status,
        ]
      : [
          body.iyziEventType,
          body.iyziPaymentId,
          body.token,
          body.paymentConversationId,
          body.status,
        ];
  return secretKey + parts.map((part) => String(part ?? "")).join("");
}

export function verifyIyzicoSignature(input: {
  body: IyzicoNotification;
  header: string | null;
  secretKey: string;
}): boolean {
  if (!input.header) return false;
  const expected = hmacHex(
    input.secretKey,
    iyzicoSignatureMessage(input.secretKey, input.body),
  );
  return sameHex(expected, input.header.trim().toLowerCase());
}

export function signIyzicoNotification(
  body: IyzicoNotification,
  secretKey: string,
): string {
  return hmacHex(secretKey, iyzicoSignatureMessage(secretKey, body));
}

/** IYZWSv2: `base64("apiKey:<k>&randomKey:<r>&signature:<hmac(r+path+body)>")`. */
export function iyzicoAuthorization(input: {
  apiKey: string;
  secretKey: string;
  randomKey: string;
  path: string;
  body: string;
}): string {
  const signature = hmacHex(
    input.secretKey,
    input.randomKey + input.path + input.body,
  );
  const encoded = Buffer.from(
    `apiKey:${input.apiKey}&randomKey:${input.randomKey}&signature:${signature}`,
  ).toString("base64");
  return `IYZWSv2 ${encoded}`;
}
