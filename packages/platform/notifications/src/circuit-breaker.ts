/**
 * Stops a channel being hammered while its provider is down.
 *
 * Without it, an outage spends one attempt of every queued message on every
 * pass, and the messages are dead-lettered by the outage rather than by
 * anything wrong with them. With it, the first run of failures opens the
 * circuit, nothing is claimed on that channel for the cooldown, and the
 * attempts stay unspent.
 *
 *   closed     attempts flow. Consecutive failures are counted; a success
 *              resets the count.
 *   open       no attempts, until the cooldown has passed.
 *   half_open  the cooldown passed: exactly one probe is let through. Its
 *              success closes the circuit; its failure opens it again for
 *              another cooldown.
 *
 * In process, and so per worker replica. That is a deliberate limit: a shared
 * breaker needs a shared store, and the cost of the alternative is that N
 * replicas each spend `threshold` failures finding out what one would have.
 */
export type CircuitState = "closed" | "open" | "half_open";

export interface CircuitBreaker {
  /** Whether an attempt may be made now. In half-open, true once. */
  allows(): boolean;
  /** Gives back a half-open probe that was taken and never used. */
  cancelProbe(): void;
  recordSuccess(): void;
  recordFailure(): void;
  state(): CircuitState;
}

export interface CircuitBreakerOptions {
  failureThreshold: number;
  cooldownMs: number;
  now?: () => number;
}

export function createCircuitBreaker(
  options: CircuitBreakerOptions,
): CircuitBreaker {
  const now = options.now ?? Date.now;
  let failures = 0;
  let openedAt: number | null = null;
  let probing = false;

  function state(): CircuitState {
    if (openedAt === null) return "closed";
    return now() - openedAt >= options.cooldownMs ? "half_open" : "open";
  }

  return {
    state,
    allows() {
      const current = state();
      if (current === "closed") return true;
      if (current === "open") return false;
      if (probing) return false;
      probing = true;
      return true;
    },
    cancelProbe() {
      probing = false;
    },
    recordSuccess() {
      failures = 0;
      openedAt = null;
      probing = false;
    },
    recordFailure() {
      probing = false;
      failures += 1;
      if (openedAt !== null || failures >= options.failureThreshold) {
        openedAt = now();
      }
    },
  };
}
