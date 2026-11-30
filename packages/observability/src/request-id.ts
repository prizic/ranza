export const REQUEST_ID_HEADER = "x-request-id";

// Printable and short enough to be a correlation id, and nothing a log line or
// a response header could be split by: no whitespace, no control characters.
const SAFE_REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

/**
 * The correlation id for a request: the one a caller or an upstream proxy sent
 * when it is safe to repeat, otherwise a new UUID v4.
 *
 * A caller-supplied value is echoed into logs and response headers, so anything
 * that could forge a log line or split a header is replaced, not cleaned.
 */
export function resolveRequestId(
  headerValue: string | null | undefined,
  generate: () => string = () => globalThis.crypto.randomUUID(),
): string {
  const candidate = headerValue?.trim();
  return candidate && SAFE_REQUEST_ID.test(candidate) ? candidate : generate();
}
