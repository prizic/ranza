/**
 * The three auth controls a host may relax outside production, and the rule
 * that makes relaxing any of them in production impossible (ADR 0067).
 *
 * Each is on unless somebody says otherwise AND the process is not production.
 * Saying otherwise in production does not quietly fall back to "on": it throws,
 * because a deployment that thinks it has turned a control off and has not is
 * as wrong as the reverse, and the person who set it should learn at start-up
 * rather than from an audit. The same shape as WEBHOOK_ALLOW_LOOPBACK_HTTP in
 * the worker.
 *
 * It takes the environment as an argument rather than reading it: a module
 * never discovers its own configuration (ADR 0006), and a test can state both
 * halves of every rule without touching the process.
 */
export interface AuthPolicy {
  /**
   * An Owner must hold a second factor before the Workspace serves them
   * anything but the page that enrols one (blueprint 7.6, OA-DIFF-01).
   */
  requirePrivilegedMfa: boolean;
  /** Better Auth's shared rate limit is enforced (OA-DIFF-03). */
  rateLimit: boolean;
  /**
   * `POST /api/auth/sign-up/email` answers anybody. Off everywhere that is not
   * a developer's own machine: an account is made by an invitation, and an
   * invitation's own route does it on the server (OA-DIFF-02).
   */
  allowPublicSignup: boolean;
}

type Environment = Readonly<Record<string, string | undefined>>;

const RELAXATIONS = [
  { name: "RANZA_ENFORCE_PRIVILEGED_MFA", relaxedBy: "false" },
  { name: "RANZA_DISABLE_AUTH_RATE_LIMIT", relaxedBy: "true" },
  { name: "ALLOW_PUBLIC_SIGNUP", relaxedBy: "true" },
] as const;

export function resolveAuthPolicy(env: Environment): AuthPolicy {
  const production = env.NODE_ENV === "production";
  const relaxed = new Set<string>();

  for (const { name, relaxedBy } of RELAXATIONS) {
    // Exactly the one spelling. "TRUE", "1" and "yes" leave the control on: a
    // typo must never be what turns a security control off.
    if (env[name] !== relaxedBy) continue;
    if (production) {
      throw new Error(
        `${name}=${relaxedBy} must not be set in production: it turns an authentication control off`,
      );
    }
    relaxed.add(name);
  }

  return {
    requirePrivilegedMfa: !relaxed.has("RANZA_ENFORCE_PRIVILEGED_MFA"),
    rateLimit: !relaxed.has("RANZA_DISABLE_AUTH_RATE_LIMIT"),
    allowPublicSignup: relaxed.has("ALLOW_PUBLIC_SIGNUP"),
  };
}

/**
 * Whether a request is the public sign-up call.
 *
 * Matched on the path's tail after folding case, trailing slashes and doubled
 * slashes, not on one exact string: the gate is only as good as its agreement
 * with the router behind it, and a variant the router accepts and this does not
 * is a hole. Any method, since the answer to a GET is as unwelcome as to a POST.
 */
export function isSignUpRequest(request: Request): boolean {
  const path = new URL(request.url).pathname
    .toLowerCase()
    .replace(/\/{2,}/g, "/")
    .replace(/\/+$/, "");
  return path.endsWith("/sign-up/email");
}

/** What a refused sign-up answers: the same body in both hosts. */
export function signUpClosedResponse(): Response {
  return Response.json({ error: "sign_up_closed" }, { status: 403 });
}
