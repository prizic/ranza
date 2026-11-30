/**
 * Asks whether a public form was filled in by a person, when the host has
 * configured a provider to ask (ADR 0082).
 *
 * The database's buckets are the floor and need no provider; this is a second
 * layer a host may add. It is an interface so the module never learns which
 * provider, and so a test can supply one.
 */
export interface TurnstileVerifier {
  /** True when the token is a person's. Never throws: a failure is a refusal. */
  verify(token: string | null, remoteIp: string | null): Promise<boolean>;
}

const SITE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const DEFAULT_TIMEOUT_MS = 3_000;

export interface TurnstileOptions {
  secret: string;
  /** Longer than the provider takes, shorter than a person will wait. */
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Told when the provider could not be reached, so the host can report it. */
  onUnreachable?: (error: unknown) => void;
}

/**
 * Cloudflare Turnstile's server-side check, with a timeout.
 *
 * Fails closed: a provider that cannot be reached refuses the form, because a
 * check that passes when it cannot run is not one. The host is told through
 * `onUnreachable` so an outage is a report and not a mystery.
 */
export function createTurnstileVerifier(
  options: TurnstileOptions,
): TurnstileVerifier {
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    async verify(token, remoteIp) {
      if (!token) return false;
      const body = new URLSearchParams({
        secret: options.secret,
        response: token,
      });
      if (remoteIp) body.set("remoteip", remoteIp);
      try {
        const response = await fetchImpl(SITE_VERIFY, {
          method: "POST",
          body,
          signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
        });
        if (!response.ok) {
          options.onUnreachable?.(
            new Error(`the verifier answered ${response.status}`),
          );
          return false;
        }
        const answer = (await response.json()) as { success?: unknown };
        return answer.success === true;
      } catch (error: unknown) {
        options.onUnreachable?.(error);
        return false;
      }
    },
  };
}
