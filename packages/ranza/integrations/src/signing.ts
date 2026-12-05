import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Signing a delivery (ADR 0045).
 *
 * The signature is HMAC-SHA256, keyed by the endpoint's secret, over
 * `<timestamp>.<body>`: the timestamp is inside the signed text so that a
 * captured request cannot be replayed with a fresh timestamp header. A receiver
 * recomputes it from `X-Ranza-Timestamp` and the raw body it received, compares
 * in constant time, and rejects a timestamp it considers too old.
 */

export const SIGNATURE_HEADER = "X-Ranza-Signature";
export const TIMESTAMP_HEADER = "X-Ranza-Timestamp";

export function signDelivery(
  secret: string,
  timestamp: string,
  body: string,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return `sha256=${digest}`;
}

/**
 * The value of the signature header: one signature, or two separated by a
 * comma while a rotation's grace window is open (the current secret's first).
 * A receiver accepts a delivery when any of them verifies against the secret it
 * holds, so it can be given the new secret at its own pace.
 */
export function signatureHeader(
  secret: string,
  previousSecret: string | null,
  timestamp: string,
  body: string,
): string {
  const current = signDelivery(secret, timestamp, body);
  return previousSecret === null
    ? current
    : `${current},${signDelivery(previousSecret, timestamp, body)}`;
}

/** What a receiver does, here so the tests and the documentation share one implementation. */
export function verifyDelivery(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
): boolean {
  const expected = Buffer.from(signDelivery(secret, timestamp, body));
  return signature.split(",").some((candidate) => {
    const given = Buffer.from(candidate.trim());
    return expected.length === given.length && timingSafeEqual(expected, given);
  });
}

/** A new endpoint's secret: 32 random bytes, prefixed so a leaked one is recognisable. */
export function generateSecret(): string {
  return `whsec_${randomBytes(32).toString("base64url")}`;
}
