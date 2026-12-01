import { createHash, randomBytes } from "node:crypto";

/**
 * Keys for the public API (ADR 0085).
 *
 * A key is `rk_live_` and 43 characters of base64url, 32 random bytes. The
 * database keeps only its SHA-256 and the first twelve characters, which are
 * enough for a person to tell two keys apart and tell nothing to somebody who
 * has them. The raw key exists once, in the answer to the command that made it.
 */

/** What a key may be allowed to do; the database refuses any other word. */
export const API_KEY_SCOPES = [
  "properties:read",
  "availability:read",
  "reservations:read",
  "reservations:write",
  "folios:read",
  "resources:read",
] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_PREFIX = "rk_live_";
const KEY_PATTERN = /^rk_live_[A-Za-z0-9_-]{43}$/;
const DISPLAY_PREFIX_LENGTH = 12;

export function isApiKeyScope(value: string): value is ApiKeyScope {
  return (API_KEY_SCOPES as readonly string[]).includes(value);
}

export interface GeneratedApiKey {
  /** Shown once and never stored. */
  readonly rawKey: string;
  readonly keyPrefix: string;
  readonly keyHash: string;
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function generateApiKey(): GeneratedApiKey {
  const rawKey = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, DISPLAY_PREFIX_LENGTH),
    keyHash: hashApiKey(rawKey),
  };
}

/**
 * The key in an `Authorization: Bearer` header, or null when the header is not
 * one or the key is not shaped like ours. Checking the shape here spares the
 * database a lookup for a string that cannot be a key.
 */
export function bearerKeyOf(header: string | null): string | null {
  if (header === null) return null;
  const match = /^Bearer ([^\s]+)$/.exec(header.trim());
  const candidate = match?.[1];
  return candidate !== undefined && KEY_PATTERN.test(candidate)
    ? candidate
    : null;
}
