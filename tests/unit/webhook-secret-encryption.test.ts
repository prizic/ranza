import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ENCRYPTED_SECRET_PREFIX,
  SecretUnreadableError,
  decodeEncryptionKey,
  decryptWebhookSecret,
  encryptWebhookSecret,
  isEncryptedSecret,
} from "../../packages/ranza/integrations/src";
import { generateSecret } from "../../packages/ranza/integrations/src/signing";
import { parseServerEnvironment } from "../../packages/config/src";

const KEY = randomBytes(32);

function reasonOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof SecretUnreadableError) return error.reason;
    throw error;
  }
  throw new Error("nothing was thrown");
}

describe("a webhook signing secret encrypted at rest (ADR 0085)", () => {
  it("opens to the secret it was made from", () => {
    const secret = generateSecret();
    const stored = encryptWebhookSecret(secret, KEY);
    expect(isEncryptedSecret(stored)).toBe(true);
    expect(decryptWebhookSecret(stored, KEY)).toBe(secret);
  });

  it("has the documented envelope and shows nothing of the secret", () => {
    const secret = generateSecret();
    const stored = encryptWebhookSecret(secret, KEY);
    expect(stored.startsWith(ENCRYPTED_SECRET_PREFIX)).toBe(true);
    expect(
      stored.slice(ENCRYPTED_SECRET_PREFIX.length).split(":"),
    ).toHaveLength(3);
    expect(stored).not.toContain(secret);
    expect(stored).not.toContain(secret.slice(6, 20));
  });

  it("fits the database's length floor for a stored secret", () => {
    expect(encryptWebhookSecret("x", KEY).length).toBeGreaterThanOrEqual(32);
  });

  it("makes a different envelope each time: the initialisation vector is fresh", () => {
    const secret = generateSecret();
    expect(encryptWebhookSecret(secret, KEY)).not.toBe(
      encryptWebhookSecret(secret, KEY),
    );
  });

  it("reads a secret stored before encryption was configured, with or without a key", () => {
    const legacy = generateSecret();
    expect(isEncryptedSecret(legacy)).toBe(false);
    expect(decryptWebhookSecret(legacy, undefined)).toBe(legacy);
    expect(decryptWebhookSecret(legacy, KEY)).toBe(legacy);
  });

  it("refuses an envelope when no key is configured, and never hands back the ciphertext", () => {
    const stored = encryptWebhookSecret(generateSecret(), KEY);
    expect(reasonOf(() => decryptWebhookSecret(stored, undefined))).toBe(
      "no_key",
    );
  });

  it("refuses the wrong key", () => {
    const stored = encryptWebhookSecret(generateSecret(), KEY);
    expect(reasonOf(() => decryptWebhookSecret(stored, randomBytes(32)))).toBe(
      "authentication_failed",
    );
  });

  it.each([
    ["the ciphertext", 2],
    ["the authentication tag", 1],
    ["the initialisation vector", 0],
  ])("fails cleanly when %s was altered", (_name, index) => {
    const stored = encryptWebhookSecret(generateSecret(), KEY);
    const parts = stored.slice(ENCRYPTED_SECRET_PREFIX.length).split(":");
    const bytes = Buffer.from(parts[index]!, "base64url");
    bytes[0] = bytes[0]! ^ 0xff;
    parts[index] = bytes.toString("base64url");
    const altered = `${ENCRYPTED_SECRET_PREFIX}${parts.join(":")}`;
    expect(reasonOf(() => decryptWebhookSecret(altered, KEY))).toBe(
      "authentication_failed",
    );
  });

  it.each([
    ["too few parts", `${ENCRYPTED_SECRET_PREFIX}AAAA:BBBB`],
    [
      "a tag of the wrong length",
      `${ENCRYPTED_SECRET_PREFIX}AAAAAAAAAAAAAAAA:BB:CC`,
    ],
    ["nothing after the prefix", ENCRYPTED_SECRET_PREFIX],
  ])("calls an envelope with %s malformed", (_name, stored) => {
    expect(reasonOf(() => decryptWebhookSecret(stored, KEY))).toBe("malformed");
  });

  it("carries no secret, key or ciphertext in the error it throws", () => {
    const secret = generateSecret();
    const stored = encryptWebhookSecret(secret, KEY);
    try {
      decryptWebhookSecret(stored, randomBytes(32));
    } catch (error) {
      const text = String((error as Error).message) + JSON.stringify(error);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(stored.slice(ENCRYPTED_SECRET_PREFIX.length));
      return;
    }
    throw new Error("nothing was thrown");
  });

  it("refuses to encrypt or decrypt under a key that is not 32 bytes", () => {
    expect(() => encryptWebhookSecret("x", Buffer.alloc(16))).toThrow();
    const stored = encryptWebhookSecret("x".repeat(40), KEY);
    expect(() => decryptWebhookSecret(stored, Buffer.alloc(31))).toThrow();
  });
});

describe("the configured encryption key", () => {
  const hex = randomBytes(32).toString("hex");
  const base64 = randomBytes(32).toString("base64");
  const base64url = randomBytes(32).toString("base64url");

  it.each([
    ["hexadecimal", hex],
    ["base64", base64],
    ["base64url", base64url],
  ])("is accepted as %s and decodes to 32 bytes", (_name, configured) => {
    expect(decodeEncryptionKey(configured)).toHaveLength(32);
    expect(
      parseServerEnvironment({ WEBHOOK_ENCRYPTION_KEY_V1: configured })
        .WEBHOOK_ENCRYPTION_KEY_V1,
    ).toBe(configured);
  });

  it.each([
    ["a short hexadecimal string", "ab".repeat(16)],
    ["a long hexadecimal string", "ab".repeat(33)],
    ["words", "not a key at all"],
    ["base64 of 16 bytes", randomBytes(16).toString("base64")],
    ["base64 of 33 bytes", randomBytes(33).toString("base64")],
  ])(
    "is refused as %s, by the host and by the environment schema",
    (_name, configured) => {
      expect(() => decodeEncryptionKey(configured)).toThrow(/32 bytes/);
      expect(() =>
        parseServerEnvironment({ WEBHOOK_ENCRYPTION_KEY_V1: configured }),
      ).toThrow();
    },
  );

  it("may be left out", () => {
    expect(
      parseServerEnvironment({}).WEBHOOK_ENCRYPTION_KEY_V1,
    ).toBeUndefined();
  });

  it.each([
    ["an empty string", ""],
    ["blank space", "   "],
  ])(
    "is not configured when it is %s, as a compose file passes an unset variable",
    (_name, configured) => {
      expect(
        parseServerEnvironment({ WEBHOOK_ENCRYPTION_KEY_V1: configured })
          .WEBHOOK_ENCRYPTION_KEY_V1,
      ).toBeUndefined();
    },
  );
});
