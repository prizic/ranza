/**
 * What may never reach a log line.
 *
 * Redaction is by key name and by value shape, both, because neither alone
 * holds: a field called `note` can carry a pasted connection string, and a
 * field called `password` can be any type. Keys are compared after lower-casing
 * and dropping punctuation, so `x-api-key`, `apiKey` and `API_KEY` are one name.
 *
 * Strict by design. A count that happens to be called `tokenCount` is redacted
 * with the credentials: a log that loses a number is an inconvenience, and a
 * log that keeps a secret is an incident.
 */

export const REDACTED = "[REDACTED]";

const SENSITIVE_KEY_FRAGMENTS = [
  "password",
  "passwd",
  "passphrase",
  "token",
  "secret",
  "authorization",
  "cookie",
  "apikey",
  "privatekey",
  "documentnumber",
  "identitynumber",
  "passportnumber",
  "creditcard",
  "cardnumber",
  "cvv",
  "tckimlik",
] as const;

// Too short to match as a fragment: `ssn` sits inside `classname`.
const SENSITIVE_KEYS_EXACT = new Set(["ssn", "pin", "cvc", "otp"]);

const MAX_DEPTH = 8;
const MAX_STRING_LENGTH = 2_000;
const MAX_KEYS = 100;
const MAX_ITEMS = 100;

const URL_CREDENTIALS = /([a-z][a-z0-9+.-]*:\/\/[^\s/:@]+):[^\s/@]+@/gi;
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const EMAIL =
  /\b([A-Za-z0-9._%+-]+)@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;

export interface RedactionOptions {
  /**
   * Keep the local part of an email address and drop the domain
   * (`a@example.com` becomes `a@***`). On unless switched off.
   */
  maskEmails?: boolean;
}

export function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (SENSITIVE_KEYS_EXACT.has(normalized)) return true;
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) =>
    normalized.includes(fragment),
  );
}

export function scrubString(
  value: string,
  options: RedactionOptions = {},
): string {
  let scrubbed = value
    .replace(URL_CREDENTIALS, `$1:${REDACTED}@`)
    .replace(BEARER_TOKEN, `Bearer ${REDACTED}`);
  if (options.maskEmails !== false)
    scrubbed = scrubbed.replace(EMAIL, "$1@***");
  return scrubbed.length > MAX_STRING_LENGTH
    ? `${scrubbed.slice(0, MAX_STRING_LENGTH)}…[truncated]`
    : scrubbed;
}

export interface SerializedError {
  name: string;
  message: string;
  code?: string;
  stack?: string;
  cause?: unknown;
}

function serializeError(
  error: Error,
  options: RedactionOptions,
  ancestors: WeakSet<object>,
  depth: number,
): SerializedError {
  const serialized: SerializedError = {
    name: error.name,
    message: scrubString(error.message, options),
  };
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" || typeof code === "number") {
    serialized.code = String(code);
  }
  if (error.stack) serialized.stack = scrubString(error.stack, options);
  if (error.cause !== undefined) {
    serialized.cause = redact(error.cause, options, ancestors, depth + 1);
  }
  return serialized;
}

/**
 * A copy of `value` that is safe to serialize: sensitive keys replaced, strings
 * scrubbed, circular references and excessive depth cut off, and nothing that
 * `JSON.stringify` would throw on left in.
 */
export function redact(
  value: unknown,
  options: RedactionOptions = {},
  ancestors: WeakSet<object> = new WeakSet(),
  depth = 0,
): unknown {
  if (value === null || value === undefined) return value;
  switch (typeof value) {
    case "string":
      return scrubString(value, options);
    case "number":
      return Number.isFinite(value) ? value : String(value);
    case "boolean":
      return value;
    case "bigint":
      return value.toString();
    case "symbol":
      return value.toString();
    case "function":
      return "[Function]";
    default:
      break;
  }

  const objectValue = value as object;
  if (ancestors.has(objectValue)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[MaxDepth]";
  if (objectValue instanceof Date) {
    return Number.isNaN(objectValue.getTime())
      ? "Invalid Date"
      : objectValue.toISOString();
  }
  if (ArrayBuffer.isView(objectValue) || objectValue instanceof ArrayBuffer) {
    return `[Binary ${objectValue.byteLength} bytes]`;
  }

  ancestors.add(objectValue);
  try {
    if (objectValue instanceof Error) {
      return serializeError(objectValue, options, ancestors, depth);
    }
    if (Array.isArray(objectValue)) {
      const items = objectValue
        .slice(0, MAX_ITEMS)
        .map((item) => redact(item, options, ancestors, depth + 1));
      if (objectValue.length > MAX_ITEMS) {
        items.push(`[${objectValue.length - MAX_ITEMS} more]`);
      }
      return items;
    }
    if (objectValue instanceof Set) {
      return redact([...objectValue], options, ancestors, depth + 1);
    }
    if (objectValue instanceof Map) {
      return redact(
        Object.fromEntries(
          [...objectValue].map(([key, entry]) => [String(key), entry]),
        ),
        options,
        ancestors,
        depth + 1,
      );
    }

    const result: Record<string, unknown> = {};
    const entries = Object.entries(objectValue);
    for (const [key, entry] of entries.slice(0, MAX_KEYS)) {
      result[key] = isSensitiveKey(key)
        ? REDACTED
        : redact(entry, options, ancestors, depth + 1);
    }
    if (entries.length > MAX_KEYS) {
      result["[truncated]"] = `${entries.length - MAX_KEYS} more keys`;
    }
    return result;
  } finally {
    ancestors.delete(objectValue);
  }
}
