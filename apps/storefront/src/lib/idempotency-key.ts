/**
 * A key for one booking attempt: 32 hex characters from the browser's random
 * source. `crypto.randomUUID` is only defined on a secure origin, and a
 * storefront opened over plain http (a tablet at a front desk on the local
 * network) is not one; `getRandomValues` is defined on both.
 */
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}
