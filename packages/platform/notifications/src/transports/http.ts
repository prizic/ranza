import type { TransportOutcome } from "../contracts";

/**
 * What every HTTP transport shares: a bounded request, and the one place that
 * decides what a failure means.
 *
 * The timeout is part of the request and not an option left to the caller. A
 * provider that accepts the connection and never answers would otherwise hold a
 * worker's whole pass, and every message behind it, for as long as the socket
 * stays open.
 */
export const DEFAULT_TIMEOUT_MS = 10_000;

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export type HttpResult =
  | { kind: "response"; response: Response }
  | { kind: "failed"; outcome: TransportOutcome };

export async function boundedFetch(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<HttpResult> {
  try {
    const response = await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { kind: "response", response };
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    return {
      kind: "failed",
      outcome: {
        outcome: "retryable",
        providerStatus: timedOut ? "timeout" : "no_connection",
        summary: timedOut
          ? `the provider did not answer within ${timeoutMs} ms`
          : "the provider could not be reached",
      },
    };
  }
}

/** Seconds from a `Retry-After` header, when it is a number. */
export function retryAfterSeconds(response: Response): number | undefined {
  const raw = response.headers.get("retry-after");
  if (raw === null) return undefined;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(Math.ceil(seconds), 86_400)
    : undefined;
}

/**
 * A non-success HTTP status, as an outcome.
 *
 * Retryable: no answer in the 2xx range from the provider's side of the fence
 * (5xx), asked to slow down (429), or a request timeout (408). Credentials
 * refused (401, 403) is retryable too, and that is a choice: it is not this
 * message's fault, so it must not be dead-lettered by it. The attempts it burns
 * are bounded by the circuit breaker, which opens on the run of failures and
 * leaves the rest of the queue untouched until somebody fixes the key.
 *
 * Everything else is the message's own fault and trying again cannot help.
 */
export function failureFromStatus(response: Response): TransportOutcome {
  const status = response.status;
  const providerStatus = String(status);
  const retryable =
    status === 408 ||
    status === 429 ||
    status >= 500 ||
    status === 401 ||
    status === 403;
  if (!retryable) {
    return {
      outcome: "permanent",
      providerStatus,
      summary: `the provider refused the message (HTTP ${status})`,
    };
  }
  const advice = retryAfterSeconds(response);
  return {
    outcome: "retryable",
    providerStatus,
    summary:
      status === 401 || status === 403
        ? `the provider refused the credentials (HTTP ${status})`
        : `the provider could not take the message now (HTTP ${status})`,
    ...(advice === undefined ? {} : { retryAfterSeconds: advice }),
  };
}
