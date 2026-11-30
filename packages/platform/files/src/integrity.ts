import { createHash } from "node:crypto";
import { ObjectIntegrityError, type ReadExpectation } from "./contracts";

const SHA256_HEX = /^[a-f0-9]{64}$/;

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function isSha256Hex(value: string): boolean {
  return SHA256_HEX.test(value);
}

/**
 * Whether bytes are the ones a hash names. Compared as hex strings of equal
 * length, so there is no early exit that depends on the first differing byte
 * mattering to an attacker: the hash is public, not a secret.
 */
export function assertDigest(bytes: Uint8Array, expected: string): void {
  if (!isSha256Hex(expected)) {
    throw new ObjectIntegrityError("the expected SHA-256 is not 64 hex digits");
  }
  if (sha256Hex(bytes) !== expected) {
    throw new ObjectIntegrityError(
      "the stored bytes do not match their SHA-256",
    );
  }
}

export function assertWithinLimit(
  sizeBytes: number,
  expected: ReadExpectation,
): void {
  if (sizeBytes > expected.maxBytes) {
    throw new ObjectIntegrityError(
      `the object is ${sizeBytes} bytes and ${expected.maxBytes} were expected at most`,
    );
  }
}
