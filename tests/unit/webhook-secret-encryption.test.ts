import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  SecretUnreadableError,
  createWebhookKeyring,
  decodeEncryptionKey,
  decryptWebhookSecret,
  encryptWebhookSecret,
  isEncryptedSecret,
  isStaleSecret,
  keyringFromConfiguration,
  reencryptWebhookSecret,
  secretKeyVersion,
  singleKeyKeyring,
} from "../../packages/ranza/integrations/src";
import { generateSecret } from "../../packages/ranza/integrations/src/signing";
import {
  parseServerEnvironment,
  resolveWebhookEncryptionConfiguration,
} from "../../packages/config/src";

const ENCRYPTED_SECRET_PREFIX = "enc:v1:";
const RAW_KEY = randomBytes(32);
const KEY = singleKeyKeyring(RAW_KEY);
const OTHER_KEY = singleKeyKeyring(randomBytes(32));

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
    expect(reasonOf(() => decryptWebhookSecret(stored, OTHER_KEY))).toBe(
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
      decryptWebhookSecret(stored, OTHER_KEY);
    } catch (error) {
      const text = String((error as Error).message) + JSON.stringify(error);
      expect(text).not.toContain(secret);
      expect(text).not.toContain(stored.slice(ENCRYPTED_SECRET_PREFIX.length));
      return;
    }
    throw new Error("nothing was thrown");
  });

  it("refuses to encrypt or decrypt under a key that is not 32 bytes", () => {
    expect(() => singleKeyKeyring(Buffer.alloc(16))).toThrow();
    expect(() =>
      createWebhookKeyring(new Map([[1, Buffer.alloc(31)]]), 1),
    ).toThrow();
  });
});

describe("a webhook key rotation (ADR 0086, LY-DEF-05)", () => {
  const v1 = randomBytes(32);
  const v2 = randomBytes(32);
  const before = createWebhookKeyring(new Map([[1, v1]]), 1);
  const during = createWebhookKeyring(
    new Map([
      [1, v1],
      [2, v2],
    ]),
    1,
  );
  const after = createWebhookKeyring(
    new Map([
      [1, v1],
      [2, v2],
    ]),
    2,
  );
  const retired = createWebhookKeyring(new Map([[2, v2]]), 2);

  it("writes under the current version and says which in the envelope", () => {
    expect(
      encryptWebhookSecret("a".repeat(40), before).startsWith("enc:v1:"),
    ).toBe(true);
    expect(
      encryptWebhookSecret("a".repeat(40), after).startsWith("enc:v2:"),
    ).toBe(true);
    expect(secretKeyVersion(encryptWebhookSecret("x", after))).toBe(2);
    expect(secretKeyVersion("whsec_plain")).toBeNull();
  });

  it("opens a secret with the key its own envelope names, whichever is current", () => {
    const secret = generateSecret();
    const underV1 = encryptWebhookSecret(secret, before);
    const underV2 = encryptWebhookSecret(secret, after);
    for (const keyring of [during, after]) {
      expect(decryptWebhookSecret(underV1, keyring)).toBe(secret);
      expect(decryptWebhookSecret(underV2, keyring)).toBe(secret);
    }
  });

  it("is refused for a secret whose key was dropped from the keyring, never read as another's", () => {
    const stored = encryptWebhookSecret(generateSecret(), before);
    expect(reasonOf(() => decryptWebhookSecret(stored, retired))).toBe(
      "no_key",
    );
  });

  it("does not try the wrong version's key on an envelope: a version that holds another key fails", () => {
    const stored = encryptWebhookSecret(generateSecret(), before);
    const swapped = createWebhookKeyring(new Map([[1, v2]]), 1);
    expect(reasonOf(() => decryptWebhookSecret(stored, swapped))).toBe(
      "authentication_failed",
    );
  });

  it("calls a secret stale unless it is an envelope under the current key", () => {
    const secret = generateSecret();
    expect(isStaleSecret(encryptWebhookSecret(secret, before), after)).toBe(
      true,
    );
    expect(isStaleSecret(secret, after)).toBe(true);
    expect(isStaleSecret(encryptWebhookSecret(secret, after), after)).toBe(
      false,
    );
    expect(isStaleSecret(encryptWebhookSecret(secret, before), during)).toBe(
      false,
    );
  });

  it("rewrites a secret under the current key without changing what it signs with", () => {
    const secret = generateSecret();
    const rewritten = reencryptWebhookSecret(
      encryptWebhookSecret(secret, before),
      after,
    );
    expect(secretKeyVersion(rewritten)).toBe(2);
    expect(decryptWebhookSecret(rewritten, retired)).toBe(secret);
  });

  it("encrypts a secret that was stored in the clear", () => {
    const secret = generateSecret();
    const rewritten = reencryptWebhookSecret(secret, after);
    expect(isEncryptedSecret(rewritten)).toBe(true);
    expect(rewritten).not.toContain(secret);
    expect(decryptWebhookSecret(rewritten, after)).toBe(secret);
  });

  it("will not rewrite what it cannot open", () => {
    const stored = encryptWebhookSecret(generateSecret(), before);
    expect(reasonOf(() => reencryptWebhookSecret(stored, retired))).toBe(
      "no_key",
    );
  });

  it.each([
    ["version 0", new Map([[0, randomBytes(32)]]), 0],
    ["a current version with no key", new Map([[1, randomBytes(32)]]), 2],
    ["a key that is not 32 bytes", new Map([[1, Buffer.alloc(16)]]), 1],
  ])("refuses a keyring with %s", (_name, keys, current) => {
    expect(() => createWebhookKeyring(keys, current)).toThrow();
  });

  it("is built from the configuration, decoding each key and naming the current version", () => {
    const keyring = keyringFromConfiguration({
      keys: { 1: v1.toString("hex"), 2: v2.toString("base64") },
      currentVersion: 2,
    });
    expect(keyring?.currentVersion).toBe(2);
    expect([...(keyring?.keys.keys() ?? [])].sort()).toEqual([1, 2]);
    expect(
      keyringFromConfiguration({ keys: {}, currentVersion: null }),
    ).toBeUndefined();
    expect(() =>
      keyringFromConfiguration({ keys: { 1: "short" }, currentVersion: 1 }),
    ).toThrow(/32 bytes/);
  });
});

describe("the configured webhook key versions", () => {
  const hex = () => randomBytes(32).toString("hex");

  it("with only V1 set is a keyring of one, whose current version is 1", () => {
    const configured = resolveWebhookEncryptionConfiguration({
      WEBHOOK_ENCRYPTION_KEY_V1: hex(),
    });
    expect(Object.keys(configured.keys)).toEqual(["1"]);
    expect(configured.currentVersion).toBe(1);
  });

  it("with V1 and V2 uses the highest, unless _CURRENT says otherwise", () => {
    const env = {
      WEBHOOK_ENCRYPTION_KEY_V1: hex(),
      WEBHOOK_ENCRYPTION_KEY_V2: hex(),
    };
    expect(resolveWebhookEncryptionConfiguration(env).currentVersion).toBe(2);
    expect(
      resolveWebhookEncryptionConfiguration({
        ...env,
        WEBHOOK_ENCRYPTION_KEY_CURRENT: "1",
      }).currentVersion,
    ).toBe(1);
  });

  it("with nothing set, or only empty strings as a compose file passes them, has no key", () => {
    expect(resolveWebhookEncryptionConfiguration({})).toEqual({
      keys: {},
      currentVersion: null,
    });
    expect(
      resolveWebhookEncryptionConfiguration({
        WEBHOOK_ENCRYPTION_KEY_V1: "",
        WEBHOOK_ENCRYPTION_KEY_V2: "  ",
        WEBHOOK_ENCRYPTION_KEY_CURRENT: "",
      }),
    ).toEqual({ keys: {}, currentVersion: null });
  });

  it.each([
    [
      "a current version that is not set",
      { WEBHOOK_ENCRYPTION_KEY_CURRENT: "3" },
    ],
    [
      "a current version that is not a number",
      { WEBHOOK_ENCRYPTION_KEY_CURRENT: "two" },
    ],
    [
      "a key of the wrong length",
      { WEBHOOK_ENCRYPTION_KEY_V2: "ab".repeat(16) },
    ],
    [
      "version 0",
      { WEBHOOK_ENCRYPTION_KEY_V0: randomBytes(32).toString("hex") },
    ],
  ])(
    "refuses %s, so the process does not start with a half-rotated keyring",
    (_name, extra) => {
      expect(() =>
        resolveWebhookEncryptionConfiguration({
          WEBHOOK_ENCRYPTION_KEY_V1: hex(),
          ...extra,
        }),
      ).toThrow();
    },
  );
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
