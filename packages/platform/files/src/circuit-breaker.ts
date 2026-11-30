/**
 * Stops asking a store that keeps failing, so a slow outage costs one refusal
 * per request and not one full timeout per request.
 *
 * Closed: calls go through, and consecutive failures are counted. Open: calls
 * are refused until the cooldown has passed. Half-open: after the cooldown one
 * call is allowed through; its success closes the circuit and its failure opens
 * it again for another cooldown. A request that the store answered with a
 * refusal (a 403, a 404) is a working store and counts as a success.
 */
export interface CircuitBreaker {
  /** False while the circuit is open. */
  allows(): boolean;
  succeeded(): void;
  failed(): void;
  state(): "closed" | "open" | "half_open";
}

export function createCircuitBreaker(options: {
  failureThreshold: number;
  cooldownMs: number;
  now: () => number;
}): CircuitBreaker {
  let consecutiveFailures = 0;
  let openedAt: number | null = null;
  let probing = false;

  function state(): "closed" | "open" | "half_open" {
    if (openedAt === null) return "closed";
    return options.now() - openedAt >= options.cooldownMs
      ? "half_open"
      : "open";
  }

  return {
    allows() {
      const current = state();
      if (current === "closed") return true;
      if (current === "open") return false;
      if (probing) return false;
      probing = true;
      return true;
    },
    succeeded() {
      consecutiveFailures = 0;
      openedAt = null;
      probing = false;
    },
    failed() {
      probing = false;
      consecutiveFailures += 1;
      if (
        consecutiveFailures >= options.failureThreshold ||
        openedAt !== null
      ) {
        openedAt = options.now();
      }
    },
    state,
  };
}
