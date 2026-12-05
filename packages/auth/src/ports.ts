import type { PrismaClient } from "@ranza/db";

/**
 * What the host must provide for this module to work.
 *
 * Nothing here is read from the environment. The module cannot create its own
 * database connection or discover its own secret, which is what makes it
 * testable against a throwaway database and portable to another host.
 */
export interface AuthDeps extends AuthRecoveryDeps {
  /**
   * Client for the credential tables. Must be connected as a role that can
   * reach auth_user, auth_session, auth_account and auth_verification —
   * ranza_auth, never the tenant query path's role.
   */
  db: PrismaClient;

  /** Signing secret for sessions. */
  secret: string;

  /** Public origin, used when issuing links and cookies. */
  baseURL?: string;

  /**
   * Whether to enforce rate limits.
   *
   * Better Auth's own default is "only when NODE_ENV is production", which is a
   * reasonable default and a poor one to inherit silently: it means the control
   * blueprint 7.6 requires is never exercised until it is in front of real
   * traffic. The host says so explicitly, and a test can turn it on.
   *
   * Storage is not a choice — it is always the shared table. Counting in
   * process memory would make this a per-instance limit.
   */
  rateLimit?: boolean;

  /**
   * How long a session lasts and what its cookie is called (OA-NB-03,
   * CP-NB-05). Each host says so, because a shared desk, a Guest's phone and a
   * Prizic operator want different answers, and Better Auth's default of a
   * week extended on every visit suits none of them.
   *
   * The prefix is what separates two applications on one host name: cookies
   * are keyed by host and not by port, so on localhost the Workspace and the
   * Control Plane would otherwise read each other's session cookie.
   */
  session?: AuthSessionPolicy;
}

export interface AuthSessionPolicy {
  /** Seconds from the last refresh until the session ends. */
  expiresInSeconds?: number;
  /** Seconds of use after which the session's expiry is pushed forward. */
  updateAgeSeconds?: number;
  /** Replaces `better-auth` in every cookie name: `<prefix>.session_token`. */
  cookiePrefix?: string;
}

/**
 * What Better Auth hands the host when somebody asks to reset a password.
 *
 * `url` is Better Auth's own link and is not the one to send: it routes through
 * the auth endpoint and then redirects. The host builds the link to its own
 * page from `token`, and reads `callbackURL` out of `url` for the language the
 * person asked in.
 */
export interface PasswordResetRequest {
  email: string;
  name: string;
  token: string;
  url: string;
}

/** What the auth module says happened, for the host to record. Ids only. */
export interface AuthEvent {
  name:
    | "auth.password_reset_email_failed"
    | "auth.password_reset_completed"
    | "auth.password_changed";
  userId: string;
  /** The error's class and nothing else: a message can quote an address. */
  reason?: string;
}

export interface AuthRecoveryDeps {
  /**
   * Sends the email. Absent means this host cannot reset a password, and the
   * endpoint answers that it is not enabled instead of promising an email.
   *
   * It is not awaited, and that is not an oversight. Better Auth answers a
   * request for an address with no account at once and an address with one
   * only after this returns, so awaiting an email send would let anyone who can
   * time a request learn which addresses are registered. A failure is reported
   * through `report` instead, because the person must not learn it either.
   */
  sendResetPassword?: (request: PasswordResetRequest) => Promise<void>;

  /** Where the module's own events go. Defaults to the console. */
  report?: (event: AuthEvent) => void;
}
