import { PaymentRefusedError } from "./contracts";

export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) => Promise<{
  status: number;
  text(): Promise<string>;
}>;

export interface ResilienceOptions {
  readonly fetch: FetchLike;
  readonly timeoutMs?: number;
  /** Extra attempts after the first, for a network failure or a 5xx or 429. */
  readonly retries?: number;
  /** Consecutive failures that open the circuit. */
  readonly failureThreshold?: number;
  /** How long an open circuit refuses before one probe is let through. */
  readonly cooldownMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  /** First backoff ceiling; it doubles on every attempt up to `maxBackoffMs`. */
  readonly baseBackoffMs?: number;
  readonly maxBackoffMs?: number;
  /** A number in [0, 1). Injected so a test is deterministic; `Math.random` otherwise. */
  readonly random?: () => number;
  /** Told of every failed attempt, so the host can report it (never swallowed). */
  readonly onFailure?: (failure: {
    url: string;
    attempt: number;
    status: number | null;
    error?: unknown;
  }) => void;
}

/**
 * How long to wait before the next try: a random point between nothing and the
 * attempt's ceiling (full jitter). A fixed schedule would have every request
 * that failed together come back together, which is the load a provider that
 * is recovering is least able to take.
 */
export function fullJitterBackoffMs(
  attempt: number,
  baseBackoffMs: number,
  maxBackoffMs: number,
  random: () => number,
): number {
  return Math.floor(
    random() * Math.min(maxBackoffMs, baseBackoffMs * 2 ** attempt),
  );
}

/**
 * A provider call that cannot hang a request, cannot be hammered while the
 * provider is down, and tells the host when it fails.
 *
 * Only calls the caller says are safe to repeat are retried: a Stripe request
 * carries an Idempotency-Key and iyzico's checkout carries our intent's id as
 * its conversation id, so a repeat creates nothing a second time that matters.
 */
export function createResilientFetch(options: ResilienceOptions): FetchLike {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const retries = options.retries ?? 2;
  const threshold = options.failureThreshold ?? 5;
  const cooldownMs = options.cooldownMs ?? 30_000;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const baseBackoffMs = options.baseBackoffMs ?? 200;
  const maxBackoffMs = options.maxBackoffMs ?? 5_000;
  const random = options.random ?? Math.random;
  let consecutiveFailures = 0;
  let openedAt: number | null = null;

  return async (url, init) => {
    if (openedAt !== null && now() - openedAt < cooldownMs) {
      throw new PaymentRefusedError("provider_unavailable");
    }
    let last: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await options.fetch(url, {
          ...init,
          signal: controller.signal,
        });
        if (response.status >= 500 || response.status === 429) {
          options.onFailure?.({ url, attempt, status: response.status });
          last = new PaymentRefusedError("provider_unavailable");
        } else {
          consecutiveFailures = 0;
          openedAt = null;
          return response;
        }
      } catch (error) {
        options.onFailure?.({ url, attempt, status: null, error });
        last = new PaymentRefusedError("provider_unavailable", {
          cause: error,
        });
      } finally {
        clearTimeout(timer);
      }
      if (attempt < retries) {
        await sleep(
          fullJitterBackoffMs(attempt, baseBackoffMs, maxBackoffMs, random),
        );
      }
    }
    consecutiveFailures += 1;
    if (consecutiveFailures >= threshold) openedAt = now();
    throw last;
  };
}
