import {
  lookup as systemResolve,
  type LookupAddress,
  type LookupOptions,
} from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

/**
 * Reading a calendar feed a Staff Member typed the address of.
 *
 * The request is made from inside the network the Workspace lives in, so a
 * feed URL is a way to make the server open a connection of somebody else's
 * choosing. Without a guard, `https://169.254.169.254/latest/meta-data/` reads
 * the cloud's metadata service and a name that resolves to 10.0.0.5 reads
 * whatever lives there. So the address is checked twice, as the webhook
 * sender checks it (packages/ranza/integrations, ADR 0045): on the text, for a
 * literal or a local name, and on every address the name resolves to, inside
 * the `lookup` the socket connects through, because a name can answer
 * differently between a check and a connection.
 *
 * Copied rather than imported: a module may reach another only through its
 * public index, and the webhook guard is not part of the integrations
 * contract. The two lists are the same list; change both.
 *
 * Beyond where it may connect, a feed may not hold a request open (a deadline
 * per attempt), send more than a calendar's worth (a byte cap counted as it
 * arrives), or move the request somewhere else (redirects are answered, never
 * followed). A feed that fails for a moment is tried again after a jittered
 * wait, and a host that keeps failing is left alone for a while, so one dead
 * channel does not hold every sync pass up for the length of its retries.
 */

export const ICAL_FETCH_TIMEOUT_MS = 10_000;
export const ICAL_MAX_BODY_BYTES = 5 * 1024 * 1024;
export const ICAL_MAX_RETRIES = 2;
export const ICAL_BREAKER_FAILURE_THRESHOLD = 5;
export const ICAL_BREAKER_COOLDOWN_MS = 30_000;

const MAX_URL_LENGTH = 2000;
const BACKOFF_BASE_MS = 250;
const BACKOFF_CAP_MS = 4_000;

const NOT_PUBLIC = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  NOT_PUBLIC.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 96],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const) {
  NOT_PUBLIC.addSubnet(network, prefix, "ipv6");
}

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet("127.0.0.0", 8, "ipv4");
LOOPBACK.addAddress("::1", "ipv6");

const LOCAL_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
];

/** Why a feed was not read. `blocked` is the address; the rest are the feed. */
export type IcalFetchFailure =
  "blocked" | "timeout" | "too_large" | "circuit_open" | "network";

export class IcalFetchError extends Error {
  readonly reason: IcalFetchFailure;
  constructor(
    reason: IcalFetchFailure,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "IcalFetchError";
    this.reason = reason;
  }
}

/** Answers every address a name has. Only a test passes its own. */
export type IcalNameResolver = (
  hostname: string,
) => Promise<readonly LookupAddress[]>;

export interface SafeIcalFetchOptions {
  /**
   * Lets `http` to a loopback address through, so a test can serve a feed
   * from this machine. A production composition root never sets it.
   */
  readonly allowLoopbackHttp?: boolean;
  readonly timeoutMs?: number;
  readonly maxBodyBytes?: number;
  readonly maxRetries?: number;
  readonly breaker?: { failureThreshold?: number; cooldownMs?: number };
  readonly resolveName?: IcalNameResolver;
  readonly now?: () => number;
  readonly random?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** What the iCal adapter reads: a status and, already read, the body. */
export interface IcalFeedResponse {
  status: number;
  text(): Promise<string>;
}

function bare(hostname: string): string {
  return hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
}

function isLocalName(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    LOCAL_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  );
}

function isBlockedAddress(address: string, allowLoopback: boolean): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  const kind = family === 4 ? "ipv4" : "ipv6";
  if (allowLoopback && LOOPBACK.check(address, kind)) return false;
  return NOT_PUBLIC.check(address, kind);
}

/**
 * Whether the text is a feed this server may be asked to read: https, no user
 * information, and not a local name or a non-public address literal. What the
 * name resolves to is checked when the connection is made.
 */
export function isSafeFeedUrl(
  text: string,
  options: Pick<SafeIcalFetchOptions, "allowLoopbackHttp"> = {},
): boolean {
  return parseFeedUrl(text, options.allowLoopbackHttp === true) !== null;
}

function parseFeedUrl(text: string, allowLoopback: boolean): URL | null {
  if (text.length > MAX_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const hostname = bare(url.hostname);
  if (hostname === "") return null;
  if (url.username !== "" || url.password !== "") return null;

  const loopbackHttp =
    allowLoopback &&
    url.protocol === "http:" &&
    (hostname === "localhost" ||
      (isIP(hostname) !== 0 && !isBlockedAddress(hostname, true)));
  if (loopbackHttp) return url;

  if (url.protocol !== "https:") return null;
  if (isLocalName(hostname)) return null;
  if (isIP(hostname) !== 0 && isBlockedAddress(hostname, allowLoopback)) {
    return null;
  }
  return url;
}

const resolveBySystem: IcalNameResolver = (hostname) =>
  new Promise((resolve, reject) => {
    systemResolve(hostname, { all: true, verbatim: true }, (error, found) => {
      if (error) reject(error);
      else resolve(found);
    });
  });

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/**
 * The `lookup` the socket connects through: what is checked is what is
 * connected to. Every address must be public, because a name that answers one
 * public and one private address is a name somebody is being clever with.
 */
function guardedLookup(resolveName: IcalNameResolver, allowLoopback: boolean) {
  return (
    hostname: string,
    options: LookupOptions,
    callback: LookupCallback,
  ): void => {
    resolveName(hostname).then(
      (addresses) => {
        const [first] = addresses;
        if (
          first === undefined ||
          addresses.some(({ address }) =>
            isBlockedAddress(address, allowLoopback),
          )
        ) {
          callback(
            new IcalFetchError(
              "blocked",
              `${hostname} resolves to an address a feed may not be read from`,
            ),
            "",
          );
          return;
        }
        if (options.all) callback(null, [...addresses]);
        else callback(null, first.address, first.family);
      },
      (error: NodeJS.ErrnoException) => callback(error, ""),
    );
  };
}

interface BreakerState {
  failures: number;
  openedAt: number | null;
}

/**
 * A `fetch` for `createIcalFeedAdapter` that will only read a public feed.
 *
 * The circuit breaker is per host and lives as long as the function does: one
 * per composition root, which is one per process. A host that failed
 * `failureThreshold` calls in a row is refused without a request until
 * `cooldownMs` has passed, and then gets one call to prove itself. A refusal
 * of the address or a 4xx is the feed's configuration, not the host's health,
 * and never counts.
 */
export function createSafeIcalFetch(
  options: SafeIcalFetchOptions = {},
): (url: string) => Promise<IcalFeedResponse> {
  const allowLoopback = options.allowLoopbackHttp === true;
  const timeoutMs = options.timeoutMs ?? ICAL_FETCH_TIMEOUT_MS;
  const maxBodyBytes = options.maxBodyBytes ?? ICAL_MAX_BODY_BYTES;
  const maxRetries = options.maxRetries ?? ICAL_MAX_RETRIES;
  const failureThreshold =
    options.breaker?.failureThreshold ?? ICAL_BREAKER_FAILURE_THRESHOLD;
  const cooldownMs = options.breaker?.cooldownMs ?? ICAL_BREAKER_COOLDOWN_MS;
  const resolveName = options.resolveName ?? resolveBySystem;
  const now = options.now ?? Date.now;
  const random = options.random ?? Math.random;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const lookup = guardedLookup(resolveName, allowLoopback);
  const breakers = new Map<string, BreakerState>();

  function attempt(url: URL): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const send = url.protocol === "https:" ? httpsRequest : httpRequest;
      const request = send(url, {
        method: "GET",
        headers: { accept: "text/calendar, text/plain;q=0.5" },
        // A fresh socket per request: a kept-alive one was connected through
        // an earlier lookup, and the point is that every connection asks.
        agent: false,
        lookup,
      });
      // A deadline for the whole attempt, not an idle timer: a feed trickling
      // one byte a second never goes idle and never finishes either.
      const deadline = setTimeout(() => {
        fail(new IcalFetchError("timeout", `no feed within ${timeoutMs} ms`));
      }, timeoutMs);

      let settled = false;
      // Once a response has begun, destroying the request surfaces on it as a
      // plain "aborted"; the reason this code chose is what the caller gets.
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        request.destroy();
        reject(error);
      };
      request.on("error", fail);
      request.on("response", (response: IncomingMessage) => {
        const declared = Number(response.headers["content-length"]);
        if (Number.isFinite(declared) && declared > maxBodyBytes) {
          fail(tooLarge(maxBodyBytes));
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        response.on("data", (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBodyBytes) {
            fail(tooLarge(maxBodyBytes));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(deadline);
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
        response.on("error", fail);
      });
      request.end();
    });
  }

  function breakerFor(host: string): BreakerState {
    let state = breakers.get(host);
    if (!state) {
      state = { failures: 0, openedAt: null };
      breakers.set(host, state);
    }
    return state;
  }

  return async function safeIcalFetch(text: string) {
    const url = parseFeedUrl(text, allowLoopback);
    if (!url) {
      throw new IcalFetchError(
        "blocked",
        "the feed address is not a public https address",
      );
    }

    const breaker = breakerFor(url.host);
    if (breaker.openedAt !== null) {
      if (now() - breaker.openedAt < cooldownMs) {
        throw new IcalFetchError(
          "circuit_open",
          `${url.host} failed ${failureThreshold} times in a row; resting`,
        );
      }
      // Half open: this call is the trial, and one more failure re-opens it.
      breaker.failures = failureThreshold - 1;
      breaker.openedAt = null;
    }

    const failed = () => {
      breaker.failures += 1;
      if (breaker.failures >= failureThreshold) breaker.openedAt = now();
    };

    for (let retry = 0; ; retry += 1) {
      let outcome: { status: number; body: string };
      try {
        outcome = await attempt(url);
      } catch (error: unknown) {
        const failure = asFetchError(error);
        if (failure.reason === "blocked" || failure.reason === "too_large") {
          throw failure;
        }
        if (retry < maxRetries) {
          await sleep(backoff(retry, random));
          continue;
        }
        failed();
        throw failure;
      }

      if (isRetryableStatus(outcome.status)) {
        if (retry < maxRetries) {
          await sleep(backoff(retry, random));
          continue;
        }
        failed();
      } else if (outcome.status >= 200 && outcome.status < 300) {
        breaker.failures = 0;
      }
      const body = outcome.body;
      return { status: outcome.status, text: () => Promise.resolve(body) };
    }
  };
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Full jitter: anywhere between nothing and the capped exponential step. */
function backoff(retry: number, random: () => number): number {
  return Math.floor(
    random() * Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** retry),
  );
}

function tooLarge(limit: number): IcalFetchError {
  return new IcalFetchError(
    "too_large",
    `the feed is larger than ${limit} bytes`,
  );
}

function asFetchError(error: unknown): IcalFetchError {
  if (error instanceof IcalFetchError) return error;
  return new IcalFetchError(
    "network",
    error instanceof Error ? error.message : String(error),
    { cause: error },
  );
}
