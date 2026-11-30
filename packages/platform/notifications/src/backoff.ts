/**
 * How long to wait before the next attempt.
 *
 * Exponential from thirty seconds, capped at six hours, with the whole delay
 * drawn at random between half and all of it. The jitter is not decoration:
 * when a provider recovers from an outage, every message that failed during it
 * is due within the same few seconds, and a schedule with no spread sends them
 * as one burst into a service that has just come back.
 *
 * `attempt` is the attempt that just failed, counted from one.
 */
const BASE_SECONDS = 30;
const CAP_SECONDS = 6 * 60 * 60;

export function retryDelaySeconds(
  attempt: number,
  random: () => number = Math.random,
): number {
  const exponent = Math.max(0, Math.min(attempt - 1, 20));
  const ceiling = Math.min(BASE_SECONDS * 2 ** exponent, CAP_SECONDS);
  return Math.max(1, Math.round(ceiling * (0.5 + random() * 0.5)));
}
