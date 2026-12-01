import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { PaymentRefusedError } from "./contracts";

/**
 * AES-256-GCM for the keys a Property pastes in. The ciphertext is
 * `v<key version>.<iv>.<text>.<tag>`, base64url, which is exactly the shape the
 * secrets table's check constraint admits: a plaintext key cannot be stored
 * there by accident.
 *
 * The keys come from the host, never from this module (ADR 0006).
 */
export interface SecretCipher {
  readonly currentVersion: number;
  encrypt(plaintext: string): string;
  decrypt(ciphertext: string): string;
}

const IV_BYTES = 12;
const KEY_BYTES = 32;
const SHAPE =
  /^v(\d{1,4})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{22})$/;

export function createSecretCipher(
  keys: ReadonlyMap<number, Buffer>,
  currentVersion: number,
): SecretCipher {
  for (const [version, key] of keys) {
    if (key.length !== KEY_BYTES) {
      throw new Error(
        `Payment encryption key v${version} must be ${KEY_BYTES} bytes`,
      );
    }
  }
  if (!keys.has(currentVersion)) {
    throw new Error(`There is no payment encryption key v${currentVersion}`);
  }

  return {
    currentVersion,
    encrypt(plaintext) {
      const key = keys.get(currentVersion) as Buffer;
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const text = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
      ]);
      return [
        `v${currentVersion}`,
        iv.toString("base64url"),
        text.toString("base64url"),
        cipher.getAuthTag().toString("base64url"),
      ].join(".");
    },
    decrypt(ciphertext) {
      const match = SHAPE.exec(ciphertext);
      const key = match ? keys.get(Number(match[1])) : undefined;
      if (!match || !key) {
        throw new PaymentRefusedError("encryption_unavailable");
      }
      try {
        const decipher = createDecipheriv(
          "aes-256-gcm",
          key,
          Buffer.from(match[2] as string, "base64url"),
        );
        decipher.setAuthTag(Buffer.from(match[4] as string, "base64url"));
        return Buffer.concat([
          decipher.update(Buffer.from(match[3] as string, "base64url")),
          decipher.final(),
        ]).toString("utf8");
      } catch (error) {
        throw new PaymentRefusedError("encryption_unavailable", {
          cause: error,
        });
      }
    },
  };
}

/** A 64-character hex key, as a deployment stores it. */
export function parseEncryptionKey(hex: string): Buffer {
  const key = Buffer.from(hex.trim(), "hex");
  if (key.length !== KEY_BYTES) {
    throw new Error("A payment encryption key is 64 hexadecimal characters");
  }
  return key;
}
