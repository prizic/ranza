import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  API_KEY_PREFIX,
  API_KEY_SCOPES,
  bearerKeyOf,
  generateApiKey,
  hashApiKey,
  isApiKeyScope,
} from "../../packages/ranza/integrations/src";

const root = path.resolve(__dirname, "../..");

describe("API keys (ADR 0085)", () => {
  it("are rk_live_ and 43 characters of base64url, with a twelve-character prefix", () => {
    const key = generateApiKey();
    expect(key.rawKey).toMatch(/^rk_live_[A-Za-z0-9_-]{43}$/);
    expect(key.keyPrefix).toBe(key.rawKey.slice(0, 12));
    expect(key.keyPrefix).toMatch(/^rk_live_[A-Za-z0-9_-]{4}$/);
    expect(key.rawKey.startsWith(API_KEY_PREFIX)).toBe(true);
  });

  it("are stored as a SHA-256 in hex that the database's own check accepts, and never as the key", () => {
    const key = generateApiKey();
    expect(key.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(key.keyHash).toBe(hashApiKey(key.rawKey));
    expect(key.keyHash).not.toContain(key.rawKey);
    // The well-known SHA-256 of "abc", so the digest is the standard one and
    // not a look-alike.
    expect(hashApiKey("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("are never the same twice", () => {
    const keys = new Set(
      Array.from({ length: 200 }, () => generateApiKey().rawKey),
    );
    expect(keys.size).toBe(200);
  });

  it("are read from a Bearer header and from nothing else", () => {
    const { rawKey } = generateApiKey();
    expect(bearerKeyOf(`Bearer ${rawKey}`)).toBe(rawKey);
    expect(bearerKeyOf(`  Bearer ${rawKey}  `)).toBe(rawKey);
    expect(bearerKeyOf(null)).toBeNull();
    expect(bearerKeyOf("")).toBeNull();
    expect(bearerKeyOf(rawKey)).toBeNull();
    expect(bearerKeyOf(`bearer ${rawKey}`)).toBeNull();
    expect(bearerKeyOf(`Basic ${rawKey}`)).toBeNull();
    expect(bearerKeyOf(`Bearer ${rawKey} extra`)).toBeNull();
    expect(bearerKeyOf("Bearer rk_live_short")).toBeNull();
    expect(bearerKeyOf(`Bearer rk_test_${rawKey.slice(8)}`)).toBeNull();
    expect(bearerKeyOf(`Bearer ${rawKey}'; drop table`)).toBeNull();
  });

  it("hold scopes that are exactly the database's allowlist", () => {
    const sql = readFileSync(
      path.join(
        root,
        "prisma/migrations/20260916024800_public_api_keys/migration.sql",
      ),
      "utf8",
    );
    const inDatabase = [...sql.matchAll(/'([a-z]+:(?:read|write))'/g)].map(
      (match) => match[1]!,
    );
    expect(new Set(inDatabase)).toEqual(new Set(API_KEY_SCOPES));
  });

  it("recognise a scope only if it is one", () => {
    expect(isApiKeyScope("properties:read")).toBe(true);
    expect(isApiKeyScope("admin:everything")).toBe(false);
    expect(isApiKeyScope("")).toBe(false);
  });
});
