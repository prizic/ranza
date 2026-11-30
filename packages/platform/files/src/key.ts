import { FilesInputError } from "./contracts";

/**
 * A key is a path inside a store, and a store may be a disk. So a key is a few
 * lower-case, digit, dash, underscore, dot segments joined by `/`: never
 * absolute, never a segment that climbs, never empty, never a backslash or a
 * control character. The same rule the database holds in its check.
 */
const SEGMENT = /^[a-z0-9][a-z0-9._-]*$/i;
export const MAX_KEY_LENGTH = 1024;

export function assertKey(key: string): void {
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new FilesInputError("an object key is between 1 and 1024 characters");
  }
  for (const segment of key.split("/")) {
    if (segment === "." || segment === ".." || !SEGMENT.test(segment)) {
      throw new FilesInputError(
        `an object key segment is not allowed: "${segment}"`,
      );
    }
  }
}
