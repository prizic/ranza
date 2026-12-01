import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * A webhook signing secret, encrypted at rest (ADR 0085).
 *
 * The database holds `enc:v1:<iv>:<tag>:<ciphertext>`, each part base64url: an
 * AES-256-GCM envelope under the key named by `WEBHOOK_ENCRYPTION_KEY_V1`. The
 * version in the prefix is the version of the key and of the format together, so
 * a later `enc:v2:` can be read beside it while both keys are configured.
 *
 * A secret that does not start with the prefix is one stored before encryption
 * was configured (`whsec_...`). It is read as it is, so turning encryption on
 * breaks no endpoint; it is encrypted the next time a secret is written.
 *
 * The key reaches this module as a value its host passes in. Nothing here reads
 * the environment (CLAUDE.md: modules receive their dependencies).
 */

export const ENCRYPTED_SECRET_PREFIX = "enc:v1:";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type SecretUnreadableReason =
  | "no_key"
  | "malformed"
  | "authentication_failed";

/**
 * A stored secret that cannot be turned back into the one that signs. Carries
 * the reason as a code and nothing of the secret, the key or the ciphertext.
 */
export class SecretUnreadableError extends Error {
  readonly reason: SecretUnreadableReason;

  constructor(reason: SecretUnreadableReason) {
    super(`The stored signing secret cannot be read: ${reason}`);
    this.name = "SecretUnreadableError";
    this.reason = reason;
  }
}

/**
 * Turns a configured key into its 32 bytes: 64 hexadecimal characters, or
 * base64 or base64url that decodes to exactly 32 bytes. Anything else throws,
 * because a key of the wrong length that was accepted would encrypt with the
 * wrong strength, or not at all.
 */
export function decodeEncryptionKey(configured: string): Buffer {
  const text = configured.trim();
  const bytes = /^[0-9a-fA-F]{64}$/.test(text)
    ? Buffer.from(text, "hex")
    : /^[A-Za-z0-9+/]{43}=$|^[A-Za-z0-9_-]{43}$/.test(text)
      ? Buffer.from(text, "base64")
      : null;
  if (bytes === null || bytes.length !== KEY_BYTES) {
    throw new Error(
      "WEBHOOK_ENCRYPTION_KEY_V1 must be 32 bytes, as 64 hexadecimal characters or as base64",
    );
  }
  return bytes;
}

export function isEncryptedSecret(stored: string): boolean {
  return stored.startsWith(ENCRYPTED_SECRET_PREFIX);
}

function checkedKey(key: Buffer): Buffer {
  if (key.length !== KEY_BYTES) {
    throw new Error("An encryption key is 32 bytes");
  }
  return key;
}

export function encryptWebhookSecret(secret: string, key: Buffer): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", checkedKey(key), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return `${ENCRYPTED_SECRET_PREFIX}${[iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(":")}`;
}

/**
 * The secret that signs, from what the database holds.
 *
 * Throws `SecretUnreadableError` when an enveloped secret cannot be opened: no
 * key was given, the envelope is not one, or its authentication tag does not
 * match (the wrong key, or text that was changed). The caller must not sign with
 * what it was handed in that case.
 */
export function decryptWebhookSecret(
  stored: string,
  key: Buffer | undefined,
): string {
  if (!isEncryptedSecret(stored)) return stored;
  if (key === undefined) throw new SecretUnreadableError("no_key");

  const parts = stored.slice(ENCRYPTED_SECRET_PREFIX.length).split(":");
  if (parts.length !== 3) throw new SecretUnreadableError("malformed");
  const [iv, tag, ciphertext] = parts.map((part) =>
    Buffer.from(part, "base64url"),
  ) as [Buffer, Buffer, Buffer];
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new SecretUnreadableError("malformed");
  }

  try {
    const decipher = createDecipheriv("aes-256-gcm", checkedKey(key), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Node reports every authentication failure as the same error; what the
    // reader needs is that it failed and why it can be believed, not its text.
    throw new SecretUnreadableError("authentication_failed");
  }
}
