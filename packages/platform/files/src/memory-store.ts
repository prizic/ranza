import {
  MAX_OBJECT_BYTES,
  ObjectNotFoundError,
  type ObjectStore,
  type PutObject,
  type ReadExpectation,
} from "./contracts";
import { assertDigest, assertWithinLimit } from "./integrity";
import { assertKey } from "./key";

/**
 * A store in a map, for tests. Behaves like the others where it matters: it
 * refuses a key that climbs, checks the hash on the way in and out, and copies
 * what it holds so a caller cannot edit a stored object through its own array.
 */
export function createMemoryObjectStore(label = "memory"): ObjectStore & {
  /** The keys held, for assertions. */
  keys(): string[];
  /** Overwrites bytes behind the store's back, to prove a read notices. */
  tamper(key: string, bytes: Uint8Array): void;
} {
  const objects = new Map<string, Uint8Array>();

  return {
    driver: "memory",
    bucket: label,
    async put(object: PutObject) {
      assertKey(object.key);
      if (object.body.byteLength > MAX_OBJECT_BYTES) {
        throw new RangeError("an object is larger than any store accepts");
      }
      assertDigest(object.body, object.sha256);
      objects.set(object.key, Uint8Array.from(object.body));
    },
    async get(key: string, expected: ReadExpectation) {
      assertKey(key);
      const stored = objects.get(key);
      if (!stored) throw new ObjectNotFoundError(`no object at ${key}`);
      assertWithinLimit(stored.byteLength, expected);
      assertDigest(stored, expected.sha256);
      return Uint8Array.from(stored);
    },
    async head(key: string) {
      assertKey(key);
      const stored = objects.get(key);
      return stored ? { sizeBytes: stored.byteLength } : null;
    },
    async delete(key: string) {
      assertKey(key);
      objects.delete(key);
    },
    keys: () => [...objects.keys()],
    tamper: (key, bytes) => {
      objects.set(key, Uint8Array.from(bytes));
    },
  };
}
