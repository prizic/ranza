import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * A webhook signing secret, encrypted at rest (ADR 0085, ADR 0086).
 *
 * The database holds `enc:v<n>:<iv>:<tag>:<ciphertext>`, each part base64url: an
 * AES-256-GCM envelope under key version `n` of the keyring the host
 * configures (`WEBHOOK_ENCRYPTION_KEY_V<n>`). New secrets are written under the
 * keyring's current version; a stored one is opened with the key its own prefix
 * names, so a key can be retired only after every secret that names it has been
 * rewritten (`app.reencrypt_webhook_secrets`). With one key configured as
 * `WEBHOOK_ENCRYPTION_KEY_V1` the keyring is `{1}` and the stored text is what
 * ADR 0085 first wrote.
 *
 * A secret that does not start with the prefix is one stored before encryption
 * was configured (`whsec_...`). It is read as it is, so turning encryption on
 * breaks no endpoint; it is encrypted the next time a secret is written, or
 * when the keyring is rotated.
 *
 * The keys reach this module as values its host passes in. Nothing here reads
 * the environment (CLAUDE.md: modules receive their dependencies).
 */

const ENVELOPE = /^enc:v(\d{1,4}):(.*)$/s;

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type SecretUnreadableReason =
  "no_key" | "malformed" | "authentication_failed";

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

/** The keys a deployment holds, by version, and the one new secrets are written under. */
export interface WebhookKeyring {
  readonly currentVersion: number;
  readonly keys: ReadonlyMap<number, Buffer>;
}

export function createWebhookKeyring(
  keys: ReadonlyMap<number, Buffer>,
  currentVersion: number,
): WebhookKeyring {
  for (const [version, key] of keys) {
    if (!Number.isInteger(version) || version < 1) {
      throw new Error("A webhook encryption key version is a positive integer");
    }
    checkedKey(key);
  }
  if (!keys.has(currentVersion)) {
    throw new Error(`There is no webhook encryption key v${currentVersion}`);
  }
  return { currentVersion, keys };
}

/**
 * The keyring a host's configuration describes, or undefined when it holds no
 * key. `configured` is what `resolveWebhookEncryptionConfiguration()` returns:
 * each key as written, which is decoded here, so a key of the wrong length stops
 * the process from starting rather than encrypting weakly.
 */
export function keyringFromConfiguration(configured: {
  readonly keys: Readonly<Record<number, string>>;
  readonly currentVersion: number | null;
}): WebhookKeyring | undefined {
  if (configured.currentVersion === null) return undefined;
  return createWebhookKeyring(
    new Map(
      Object.entries(configured.keys).map(([version, key]) => [
        Number(version),
        decodeEncryptionKey(key),
      ]),
    ),
    configured.currentVersion,
  );
}

/** The keyring of a deployment that has one key, as version 1. */
export function singleKeyKeyring(key: Buffer): WebhookKeyring {
  return createWebhookKeyring(new Map([[1, key]]), 1);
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
      "A WEBHOOK_ENCRYPTION_KEY must be 32 bytes, as 64 hexadecimal characters or as base64",
    );
  }
  return bytes;
}

/** The key version a stored secret names, or null for one that was never encrypted. */
export function secretKeyVersion(stored: string): number | null {
  const match = ENVELOPE.exec(stored);
  return match ? Number(match[1]) : null;
}

export function isEncryptedSecret(stored: string): boolean {
  return secretKeyVersion(stored) !== null;
}

function checkedKey(key: Buffer): Buffer {
  if (key.length !== KEY_BYTES) {
    throw new Error("An encryption key is 32 bytes");
  }
  return key;
}

export function encryptWebhookSecret(
  secret: string,
  keyring: WebhookKeyring,
): string {
  const key = keyring.keys.get(keyring.currentVersion) as Buffer;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", checkedKey(key), iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return `enc:v${keyring.currentVersion}:${[iv, cipher.getAuthTag(), ciphertext]
    .map((part) => part.toString("base64url"))
    .join(":")}`;
}

/**
 * The secret that signs, from what the database holds.
 *
 * Throws `SecretUnreadableError` when an enveloped secret cannot be opened: no
 * key was given for the version it names, the envelope is not one, or its
 * authentication tag does not match (the wrong key, or text that was changed).
 * The caller must not sign with what it was handed in that case.
 */
export function decryptWebhookSecret(
  stored: string,
  keyring: WebhookKeyring | undefined,
): string {
  const match = ENVELOPE.exec(stored);
  if (!match) return stored;
  const key = keyring?.keys.get(Number(match[1]));
  if (key === undefined) throw new SecretUnreadableError("no_key");

  const parts = (match[2] as string).split(":");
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

/** Whether a stored secret is anything but an envelope under the current key. */
export function isStaleSecret(
  stored: string,
  keyring: WebhookKeyring,
): boolean {
  return secretKeyVersion(stored) !== keyring.currentVersion;
}

/** The same secret, written under the keyring's current key. */
export function reencryptWebhookSecret(
  stored: string,
  keyring: WebhookKeyring,
): string {
  return encryptWebhookSecret(decryptWebhookSecret(stored, keyring), keyring);
}
