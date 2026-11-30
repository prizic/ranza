import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import {
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import {
  FilesInputError,
  MAX_OBJECT_BYTES,
  ObjectNotFoundError,
  type ObjectStore,
  type PutObject,
  type ReadExpectation,
} from "./contracts";
import { assertDigest, assertWithinLimit } from "./integrity";
import { assertKey } from "./key";

/**
 * Objects on a local disk, for a laptop and for a single machine that has
 * nothing better. One directory is the whole store, and a key can never leave it.
 *
 * What keeps it in: the key's own rule (no `..`, no absolute path), then the
 * canonical path of the target compared with the canonical path of the root
 * WITH a trailing separator — so `/data/files-evil` is not "inside"
 * `/data/files` — and the real path of the parent compared the same way, so a
 * symlink planted under the root cannot lead out of it.
 *
 * What keeps a half-written file from being served: a write goes to a
 * temporary name in the same directory, is flushed to disk, and is then
 * renamed over the target. A rename within one directory is atomic, so a reader
 * sees the old object or the new one and never a part of either.
 */
export function createLocalDiskObjectStore(options: {
  rootDirectory: string;
  /** A label recorded with each row. Defaults to the directory's own name. */
  label?: string;
}): ObjectStore {
  const configuredRoot = path.resolve(options.rootDirectory);
  const label = options.label ?? (path.basename(configuredRoot) || "files");

  let realRoot: Promise<string> | undefined;
  function root(): Promise<string> {
    realRoot ??= mkdir(configuredRoot, { recursive: true, mode: 0o700 }).then(
      () => realpath(configuredRoot),
    );
    return realRoot;
  }

  const inside = (base: string, candidate: string): boolean =>
    candidate.startsWith(base.endsWith(path.sep) ? base : base + path.sep);

  /** The absolute path of a key, proved to be under the root. */
  async function locate(key: string): Promise<string> {
    assertKey(key);
    const base = await root();
    const target = path.resolve(base, ...key.split("/"));
    if (!inside(base, target)) {
      throw new FilesInputError("an object key leaves the store's directory");
    }
    return target;
  }

  /** Proves a real path, symlinks followed, is under the root. */
  async function assertReallyInside(real: string): Promise<void> {
    const base = await root();
    if (real !== base && !inside(base, real)) {
      throw new FilesInputError("an object key leaves the store's directory");
    }
  }

  /**
   * The real path of an object that exists, or null when there is none. A
   * symlink at the key itself is followed here, so one pointing out of the
   * root is refused rather than read.
   */
  async function existing(target: string): Promise<string | null> {
    try {
      const real = await realpath(target);
      await assertReallyInside(real);
      return real;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  return {
    driver: "local",
    bucket: label,

    async put(object: PutObject) {
      if (object.body.byteLength > MAX_OBJECT_BYTES) {
        throw new RangeError("an object is larger than any store accepts");
      }
      assertDigest(object.body, object.sha256);
      const target = await locate(object.key);
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await assertReallyInside(await realpath(path.dirname(target)));

      const temporary = `${target}.${randomBytes(8).toString("hex")}.partial`;
      const handle = await open(
        temporary,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
        0o600,
      );
      try {
        await handle.writeFile(object.body);
        await handle.sync();
      } finally {
        await handle.close();
      }
      try {
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    },

    async get(key: string, expected: ReadExpectation) {
      const real = await existing(await locate(key));
      if (real === null) throw new ObjectNotFoundError(`no object at ${key}`);
      assertWithinLimit((await stat(real)).size, expected);
      const bytes = new Uint8Array(await readFile(real));
      assertWithinLimit(bytes.byteLength, expected);
      assertDigest(bytes, expected.sha256);
      return bytes;
    },

    async head(key: string) {
      const real = await existing(await locate(key));
      return real === null ? null : { sizeBytes: (await stat(real)).size };
    },

    async delete(key: string) {
      const target = await locate(key);
      await rm(target, { force: true });
    },
  };
}
