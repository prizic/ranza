import {
  FilesInputError,
  MAX_OBJECT_BYTES,
  ObjectNotFoundError,
  StoreRefusedError,
  StoreUnavailableError,
  type ObjectStore,
  type PutObject,
  type ReadExpectation,
} from "./contracts";
import { createCircuitBreaker, type CircuitBreaker } from "./circuit-breaker";
import { assertDigest, assertWithinLimit } from "./integrity";
import { assertKey } from "./key";
import { signRequest } from "./sigv4";

/**
 * Any S3-compatible object store: AWS S3, Cloudflare R2, MinIO, Supabase
 * Storage. Requests are signed with Signature Version 4 and sent with `fetch`;
 * there is no SDK, because what is needed here is four verbs and a signature.
 *
 * What it will not do:
 *   - wait longer than `timeoutMs` for any one attempt;
 *   - retry a refusal. A 4xx other than 408 and 429 is the store saying no, and
 *     asking again says it louder. Network errors, timeouts, 5xx, 408 and 429
 *     are retried with exponential backoff and full jitter;
 *   - keep asking a store that is failing: after `circuitFailureThreshold`
 *     failures in a row it is left alone for `circuitCooldownMs`;
 *   - accept bytes it was not promised: the SHA-256 is checked before a write
 *     leaves and after a read arrives, and a read is cut off at the size the
 *     caller said it would accept.
 */
export interface S3ObjectStoreOptions {
  /** `https://s3.eu-central-1.amazonaws.com`, a MinIO host, an R2 account endpoint. */
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
  /** `endpoint/bucket/key` instead of `bucket.endpoint/key`. MinIO and most self-hosted stores need it. */
  forcePathStyle?: boolean;
  /** Per attempt. Defaults to 10 000. */
  timeoutMs?: number;
  /** Attempts in all, the first included. Defaults to 3. */
  maxAttempts?: number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
  /** For tests. */
  fetch?: typeof fetch;
  now?: () => number;
  random?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

const BASE_DELAY_MS = 100;
const MAX_DELAY_MS = 2_000;
const EMPTY_SHA256 =
  "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

const RETRYABLE_STATUS = new Set([408, 429]);

function retryable(status: number): boolean {
  return status >= 500 || RETRYABLE_STATUS.has(status);
}

export function createS3ObjectStore(
  options: S3ObjectStoreOptions,
): ObjectStore & { circuit: CircuitBreaker } {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxAttempts = Math.max(options.maxAttempts ?? 3, 1);
  const send = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const circuit = createCircuitBreaker({
    failureThreshold: options.circuitFailureThreshold ?? 5,
    cooldownMs: options.circuitCooldownMs ?? 30_000,
    now,
  });

  const endpoint = new URL(options.endpoint);
  if (endpoint.protocol !== "https:" && endpoint.protocol !== "http:") {
    throw new FilesInputError("an S3 endpoint is an http or https URL");
  }

  function urlFor(key: string): URL {
    assertKey(key);
    const encodedKey = key
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    const url = new URL(endpoint.href);
    if (options.forcePathStyle) {
      url.pathname = `/${options.bucket}/${encodedKey}`;
    } else {
      url.hostname = `${options.bucket}.${endpoint.hostname}`;
      url.pathname = `/${encodedKey}`;
    }
    return url;
  }

  async function attempt(
    method: string,
    url: URL,
    body: Uint8Array | undefined,
    contentType: string | undefined,
    payloadSha256: string,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      "x-amz-content-sha256": payloadSha256,
    };
    if (contentType) headers["content-type"] = contentType;

    const signed = signRequest({
      method,
      url,
      headers,
      payloadSha256,
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      ...(options.sessionToken ? { sessionToken: options.sessionToken } : {}),
      region: options.region,
      service: "s3",
      now: new Date(now()),
    });

    // fetch derives `host` from the URL, which is the very host that was signed.
    const sendable = { ...signed.headers };
    delete sendable.host;
    return send(url, {
      method,
      headers: sendable,
      ...(body ? { body: Buffer.from(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  /**
   * One request, retried while it is worth retrying. Returns the first response
   * that is not a transient failure, and throws StoreUnavailableError when the
   * attempts run out or the circuit is open.
   */
  async function request(
    method: string,
    key: string,
    body: Uint8Array | undefined,
    contentType: string | undefined,
    payloadSha256: string,
  ): Promise<Response> {
    // Before the loop: a key that is wrong is the caller's mistake, and must not
    // be taken for a store that cannot be reached and retried.
    const url = urlFor(key);

    if (!circuit.allows()) {
      throw new StoreUnavailableError(
        "the object store has been failing and is being left alone for a moment",
      );
    }

    let last = "no attempt was made";
    for (let number = 1; number <= maxAttempts; number += 1) {
      try {
        const response = await attempt(
          method,
          url,
          body,
          contentType,
          payloadSha256,
        );
        if (!retryable(response.status)) {
          circuit.succeeded();
          return response;
        }
        last = `the store answered ${response.status}`;
        await response.body?.cancel();
      } catch (error) {
        last =
          error instanceof Error && error.name === "TimeoutError"
            ? `the store did not answer within ${timeoutMs} ms`
            : "the store could not be reached";
      }

      if (number < maxAttempts) {
        const ceiling = Math.min(
          MAX_DELAY_MS,
          BASE_DELAY_MS * 2 ** (number - 1),
        );
        await sleep(Math.floor(random() * ceiling));
      }
    }

    circuit.failed();
    throw new StoreUnavailableError(`${last}, after ${maxAttempts} attempts`);
  }

  async function refused(response: Response, doing: string): Promise<never> {
    await response.body?.cancel();
    throw new StoreRefusedError(
      response.status,
      `the object store refused ${doing} with ${response.status}`,
    );
  }

  /** Reads a body, stopping the moment it passes `limit` rather than after it. */
  async function readBounded(
    response: Response,
    limit: number,
  ): Promise<Uint8Array> {
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > limit) {
      await response.body?.cancel();
      assertWithinLimit(declared, { sha256: "", maxBytes: limit });
    }
    const reader = response.body?.getReader();
    if (!reader) return new Uint8Array();

    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        assertWithinLimit(total, { sha256: "", maxBytes: limit });
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  return {
    driver: "s3",
    bucket: options.bucket,
    circuit,

    async put(object: PutObject) {
      if (object.body.byteLength > MAX_OBJECT_BYTES) {
        throw new RangeError("an object is larger than any store accepts");
      }
      assertDigest(object.body, object.sha256);
      const response = await request(
        "PUT",
        object.key,
        object.body,
        object.contentType,
        object.sha256,
      );
      if (!response.ok) await refused(response, "a write");
      await response.body?.cancel();
    },

    async get(key: string, expected: ReadExpectation) {
      const response = await request(
        "GET",
        key,
        undefined,
        undefined,
        EMPTY_SHA256,
      );
      if (response.status === 404) {
        await response.body?.cancel();
        throw new ObjectNotFoundError(`no object at ${key}`);
      }
      if (!response.ok) await refused(response, "a read");
      const bytes = await readBounded(response, expected.maxBytes);
      assertDigest(bytes, expected.sha256);
      return bytes;
    },

    async head(key: string) {
      const response = await request(
        "HEAD",
        key,
        undefined,
        undefined,
        EMPTY_SHA256,
      );
      if (response.status === 404) return null;
      if (!response.ok) await refused(response, "a lookup");
      const length = Number(response.headers.get("content-length"));
      if (!Number.isFinite(length)) {
        throw new StoreRefusedError(
          response.status,
          "the object store did not say how large the object is",
        );
      }
      return { sizeBytes: length };
    },

    async delete(key: string) {
      const response = await request(
        "DELETE",
        key,
        undefined,
        undefined,
        EMPTY_SHA256,
      );
      if (response.status === 404 || response.ok) {
        await response.body?.cancel();
        return;
      }
      await refused(response, "a delete");
    },
  };
}
