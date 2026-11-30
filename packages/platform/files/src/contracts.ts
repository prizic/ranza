/**
 * What the storage module promises, and the ways it says no.
 *
 * A store is an interface, and what is behind it (a bucket, a directory, a map)
 * is the host's choice. Everything else in this package is written against
 * these shapes and never against a vendor.
 */

/** The ceiling for anything a host may store: the database holds the same one. */
export const MAX_OBJECT_BYTES = 52_428_800;

export type StorageDriver = "s3" | "local" | "memory";

export const STORAGE_DRIVERS: readonly StorageDriver[] = [
  "s3",
  "local",
  "memory",
];

export interface PutObject {
  /** A path in the store: lower-case segments joined by `/`, never absolute, never climbing. */
  key: string;
  body: Uint8Array;
  contentType: string;
  /** Lower-case hex SHA-256 of `body`, computed by the caller and checked by the store. */
  sha256: string;
}

export interface ReadExpectation {
  /** What the bytes must hash to. A mismatch is an error, never a download. */
  sha256: string;
  /** The most bytes the caller will accept; a larger object is refused before it is read. */
  maxBytes: number;
}

export interface ObjectStore {
  readonly driver: StorageDriver;
  /** Where the objects live: a bucket name, or the label of a directory. Recorded with every row. */
  readonly bucket: string;
  put(object: PutObject): Promise<void>;
  get(key: string, expected: ReadExpectation): Promise<Uint8Array>;
  /** The size of an object, or null when there is none. */
  head(key: string): Promise<{ sizeBytes: number } | null>;
  /** Removes an object. Removing one that is not there is not an error. */
  delete(key: string): Promise<void>;
}

/** The caller asked for something this module will not do. Nothing was stored. */
export class FilesInputError extends Error {
  override readonly name = "FilesInputError";
}

/** Bigger than the caller, the purpose or the database allows. */
export class ObjectTooLargeError extends Error {
  override readonly name = "ObjectTooLargeError";
  constructor(
    readonly limitBytes: number,
    options?: ErrorOptions,
  ) {
    super(`an object is at most ${limitBytes} bytes`, options);
  }
}

/** The bytes are not the bytes that were promised (a hash or a size differs). */
export class ObjectIntegrityError extends Error {
  override readonly name = "ObjectIntegrityError";
}

/** There is no such object, or the acting user may not see that there is. */
export class ObjectNotFoundError extends Error {
  override readonly name = "ObjectNotFoundError";
}

/**
 * The store could not be reached, or has been failing and is being left alone.
 * Worth retrying later; nothing is known to be lost.
 */
export class StoreUnavailableError extends Error {
  override readonly name = "StoreUnavailableError";
}

/** The store answered and refused: credentials, a missing bucket, a bad request. Retrying will not help. */
export class StoreRefusedError extends Error {
  override readonly name = "StoreRefusedError";
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A stored row names a driver this process is not configured for. */
export class StoreMismatchError extends Error {
  override readonly name = "StoreMismatchError";
}
