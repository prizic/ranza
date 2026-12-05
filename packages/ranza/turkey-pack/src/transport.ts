/**
 * How a report or a document leaves for an authority.
 *
 * An interface the host supplies and a client that implements it over HTTP,
 * with a timeout, retries and a circuit breaker, all of it given what it needs:
 * `fetch`, the clock and the sleep are parameters, so this module never reaches
 * for the environment and a test needs no network (ADR 0006, ADR 0083).
 *
 * The endpoint's contract is not known to this module: the real KBS and GIB
 * services publish theirs to enrolled facilities and integrators. What is
 * fixed here is the shape of an exchange (an XML body, an idempotency key, a
 * reference back) and what a failure means.
 */

export interface TransportRequest {
  readonly path: string;
  readonly body: string;
  readonly idempotencyKey: string;
}

export type TransportResult =
  | { readonly outcome: "accepted"; readonly reference: string }
  | { readonly outcome: "rejected"; readonly message: string }
  | { readonly outcome: "unavailable"; readonly message: string };

export interface HttpTransport {
  post(request: TransportRequest): Promise<TransportResult>;
}

export interface HttpTransportConfig {
  readonly baseUrl: string;
  readonly token?: string;
  readonly fetch: typeof fetch;
  readonly timeoutMs?: number;
  /** Tries after the first, for a network failure or a 5xx. */
  readonly retries?: number;
  /** Consecutive failed exchanges that open the breaker. */
  readonly breakerThreshold?: number;
  readonly breakerCooldownMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  /** First backoff ceiling; it doubles on every retry up to `maxBackoffMs`. */
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  /** A number in [0, 1). Injected so a test is deterministic; `Math.random` otherwise. */
  readonly random?: () => number;
}

/**
 * How long to wait before the next try: a random point between nothing and the
 * retry's ceiling (full jitter), so exchanges that failed together do not come
 * back together.
 */
export function fullJitterBackoffMs(
  retry: number,
  baseBackoffMs: number,
  maxBackoffMs: number,
  random: () => number,
): number {
  return Math.floor(
    random() * Math.min(maxBackoffMs, baseBackoffMs * 2 ** retry),
  );
}

const unavailable = (message: string): TransportResult => ({
  outcome: "unavailable",
  message,
});

export function createHttpTransport(
  config: HttpTransportConfig,
): HttpTransport {
  const timeoutMs = config.timeoutMs ?? 10_000;
  const retries = config.retries ?? 2;
  const threshold = config.breakerThreshold ?? 5;
  const cooldownMs = config.breakerCooldownMs ?? 60_000;
  const now = config.now ?? Date.now;
  const sleep =
    config.sleep ??
    ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const baseBackoffMs = config.baseBackoffMs ?? 250;
  const maxBackoffMs = config.maxBackoffMs ?? 10_000;
  const random = config.random ?? Math.random;
  let failures = 0;
  let openedAt: number | null = null;

  async function attempt(request: TransportRequest): Promise<TransportResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await config.fetch(
        new URL(request.path, config.baseUrl).toString(),
        {
          method: "POST",
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "idempotency-key": request.idempotencyKey,
            ...(config.token
              ? { authorization: `Bearer ${config.token}` }
              : {}),
          },
          body: request.body,
          signal: controller.signal,
        },
      );
      if (response.status >= 500) return unavailable(`HTTP ${response.status}`);
      const text = await response.text();
      if (response.status >= 400) {
        return {
          outcome: "rejected",
          message: `HTTP ${response.status}: ${text.slice(0, 300)}`,
        };
      }
      let reference = "";
      try {
        const parsed: unknown = JSON.parse(text);
        if (
          typeof parsed === "object" &&
          parsed !== null &&
          "reference" in parsed
        ) {
          reference = String((parsed as { reference: unknown }).reference);
        }
      } catch {
        reference = text.trim().slice(0, 120);
      }
      return reference === ""
        ? unavailable("the service accepted the exchange without a reference")
        : { outcome: "accepted", reference };
    } catch (error: unknown) {
      return unavailable(
        error instanceof Error && error.name === "AbortError"
          ? `no answer within ${timeoutMs} ms`
          : "the service could not be reached",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async post(request) {
      if (openedAt !== null) {
        if (now() - openedAt < cooldownMs) {
          return unavailable(
            "the service has failed repeatedly; not tried again yet",
          );
        }
        openedAt = null;
        failures = 0;
      }
      let result = await attempt(request);
      for (
        let retry = 0;
        retry < retries && result.outcome === "unavailable";
        retry += 1
      ) {
        await sleep(
          fullJitterBackoffMs(retry, baseBackoffMs, maxBackoffMs, random),
        );
        result = await attempt(request);
      }
      if (result.outcome === "unavailable") {
        failures += 1;
        if (failures >= threshold) openedAt = now();
      } else {
        failures = 0;
      }
      return result;
    },
  };
}
