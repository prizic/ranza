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
  name: "auth.password_reset_email_failed" | "auth.password_reset_completed";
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
