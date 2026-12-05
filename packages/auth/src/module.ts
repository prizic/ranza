import { betterAuth } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";
import {
  AUTH_ISSUER,
  InvitedUserLinkError,
  PASSWORD_RESET_LIFETIME_MINUTES,
  TOTP_ISSUER,
  type LinkInvitedUserInput,
  type LinkRanzaUserInput,
} from "./contracts";
import type { AuthDeps, AuthEvent } from "./ports";

/**
 * `suspended` covers every status that is not active — suspended and archived
 * alike — because to the person the answer is the same: this account cannot
 * be used, and somebody at Prizic or the Organization can say why.
 */
export type AccountStatus = "active" | "suspended";

/**
 * Authentication only. Better Auth owns sessions, credentials and MFA.
 *
 * It does not own authorization. Roles, Property assignments, Entitlements and
 * tenant isolation belong to Ranza and Postgres (ADR 0005). Nothing here decides
 * what a Staff Member may do.
 *
 * Tables are prefixed auth_ because Better Auth's default table is named `user`
 * and Ranza's is `users` — one character apart, and different things. They are
 * reached through a role the tenant query path is granted nothing on, so a
 * defect there cannot read password hashes or session tokens.
 */
export function createAuthModule(deps: AuthDeps) {
  const report =
    deps.report ??
    ((event: AuthEvent) =>
      (event.name.endsWith("_failed") ? console.error : console.info)(
        event.name,
        { userId: event.userId, reason: event.reason },
      ));
  const { sendResetPassword } = deps;
  const sessionPolicy = deps.session ?? {};

  const auth = betterAuth({
    database: prismaAdapter(deps.db, { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      ...(sendResetPassword
        ? {
            resetPasswordTokenExpiresIn: PASSWORD_RESET_LIFETIME_MINUTES * 60,
            // A reset is what somebody does when they suspect the password is
            // known. Leaving the sessions it was used to open would leave the
            // person who knew it signed in.
            revokeSessionsOnPasswordReset: true,
            sendResetPassword: ({
              user,
              url,
              token,
            }: {
              user: { id: string; email: string; name: string };
              url: string;
              token: string;
            }) => {
              // Deliberately not awaited: see AuthRecoveryDeps.sendResetPassword.
              void sendResetPassword({
                email: user.email,
                name: user.name,
                token,
                url,
              }).catch((error: unknown) =>
                report({
                  name: "auth.password_reset_email_failed",
                  userId: user.id,
                  reason: error instanceof Error ? error.name : "unknown",
                }),
              );
              return Promise.resolve();
            },
            onPasswordReset: ({ user }: { user: { id: string } }) => {
              report({
                name: "auth.password_reset_completed",
                userId: user.id,
              });
              return Promise.resolve();
            },
          }
        : {}),
    },
    secret: deps.secret,
    baseURL: deps.baseURL,
    // Blueprint 7.6 lists rate limiting in the security baseline. The table is
    // shared rather than in-process, because a per-instance counter is not a
    // limit — it is the limit multiplied by however many instances are running,
    // and nothing in the response says so.
    //
    // Better Auth's built-in rules are kept: /sign-in, /sign-up and
    // /change-password at three per ten seconds, /two-factor/* likewise. That
    // second one is what bounds guessing a six-digit code, because a burned
    // challenge is replaced by signing in again (ADR 0010, amendment).
    rateLimit: {
      ...(deps.rateLimit === undefined ? {} : { enabled: deps.rateLimit }),
      storage: "database",
      modelName: "authRateLimit",
      // Each request sends an email, to an address the requester chose. Three
      // in ten minutes from one place is a person who mistyped; more is mail
      // sent to somebody else's inbox.
      customRules: { "/request-password-reset": { window: 600, max: 3 } },
    },
    user: { modelName: "authUser" },
    session: {
      modelName: "authSession",
      ...(sessionPolicy.expiresInSeconds === undefined
        ? {}
        : { expiresIn: sessionPolicy.expiresInSeconds }),
      ...(sessionPolicy.updateAgeSeconds === undefined
        ? {}
        : { updateAge: sessionPolicy.updateAgeSeconds }),
    },
    ...(sessionPolicy.cookiePrefix === undefined
      ? {}
      : { advanced: { cookiePrefix: sessionPolicy.cookiePrefix } }),
    account: { modelName: "authAccount" },
    verification: { modelName: "authVerification" },
    // A changed password is recorded, as a reset is: it is what somebody does
    // when they think another person knows the old one. Ids only.
    hooks: {
      after: createAuthMiddleware((ctx) => {
        if (ctx.path === "/change-password") {
          const userId = changedPasswordOf(ctx.context.returned);
          if (userId) report({ name: "auth.password_changed", userId });
        }
        return Promise.resolve();
      }),
    },
    plugins: [
      twoFactor({
        // Shown in the authenticator app beside the code, so it has to be the
        // product name rather than a hostname: a Staff Member with several
        // accounts needs to know which entry is which.
        issuer: TOTP_ISSUER,
        // Left at its default of false, deliberately. Enrolment writes the
        // secret with verified = false and does NOT set twoFactorEnabled; only
        // a correct code does both. A mis-scanned QR therefore costs a retry
        // rather than an account, which is the failure mode MFA actually has.
        skipVerificationOnEnable: false,
        schema: { twoFactor: { modelName: "authTwoFactor" } },
      }),
    ],
  });

  /**
   * Maps a provider subject onto the Ranza user id that policies resolve
   * against. Keyed on (issuer, subject) rather than email, which changes.
   *
   * Returns null when the subject has no Ranza user. Callers must treat that as
   * a denial: app.current_user_id() would be null and every policy would deny.
   */
  async function resolveRanzaUserId(
    subject: string,
    issuer: string = AUTH_ISSUER,
  ): Promise<string | null> {
    const identity = await deps.db.authIdentity.findUnique({
      where: { issuer_subject: { issuer, subject } },
      select: { userId: true },
    });
    return identity?.userId ?? null;
  }

  /**
   * Ensures a Ranza user exists for an authenticated subject.
   *
   * This is the seam that keeps the provider replaceable. It creates nothing
   * tenant-scoped: a new user belongs to no Organization until a membership is
   * granted. Idempotent, so a repeated sign-in never produces a second identity
   * for the same person.
   */
  async function linkRanzaUser(input: LinkRanzaUserInput): Promise<string> {
    const issuer = input.issuer ?? AUTH_ISSUER;

    const existing = await resolveRanzaUserId(input.subject, issuer);
    if (existing) return existing;

    try {
      return await deps.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email: input.email },
          select: { id: true },
        });
        await tx.authIdentity.create({
          data: { userId: user.id, issuer, subject: input.subject },
        });
        return user.id;
      });
    } catch (error) {
      // Two first sign-ins of one subject both found no identity above, and
      // under READ COMMITTED nothing inside a transaction would have stopped
      // them. The unique indexes do: users on lower(email), auth_identities on
      // (issuer, subject). The loser's insert waits for the winner and then
      // fails, which aborts its transaction — so the winner is read here, in a
      // new one, rather than inside the one that cannot run another statement
      // (OA-S2-02).
      if (!isUniqueViolation(error)) throw error;
      const winner = await resolveRanzaUserId(input.subject, issuer);
      // No winner means the email belongs to a different person's Ranza user,
      // which is not a race and not this function's to resolve.
      if (!winner) throw error;
      return winner;
    }
  }

  /**
   * Gives a login to somebody an invitation already made a Ranza user for.
   *
   * `linkRanzaUser` cannot: it creates the user, and an invited address already
   * has one. It also must not adopt an existing user by email, because anybody
   * can sign up with any address and would then inherit the membership waiting
   * for it. So adopting is a separate act, and it is narrow — the account has
   * to carry that user's own address, and the user has to have no login yet.
   *
   * What it does not check is that the caller holds the invitation. That is the
   * host's to prove before calling, and the only reason this is safe to export.
   */
  async function linkInvitedUser(input: LinkInvitedUserInput): Promise<void> {
    const issuer = input.issuer ?? AUTH_ISSUER;

    const account = await deps.db.authUser.findUnique({
      where: { id: input.subject },
      select: { email: true },
    });
    if (!account) throw new InvitedUserLinkError("no_account");

    const user = await deps.db.user.findUnique({
      where: { id: input.userId },
      select: { email: true },
    });
    if (!user || user.email.toLowerCase() !== account.email.toLowerCase()) {
      throw new InvitedUserLinkError("not_their_address");
    }

    const existing = await deps.db.authIdentity.findFirst({
      where: { userId: input.userId, issuer },
      select: { id: true },
    });
    if (existing) throw new InvitedUserLinkError("has_login");

    try {
      await deps.db.authIdentity.create({
        data: { userId: input.userId, issuer, subject: input.subject },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new InvitedUserLinkError("has_login");
      throw error;
    }
  }

  /**
   * Whether the Ranza user may use an application at all (OA-S1-24). The
   * database already publishes a suspended or archived person as nobody, so
   * every read they make is empty; this is what lets a host say why instead
   * of showing them an empty shell. Null when there is no such user.
   *
   * Read through this module's client because ranza_auth is the role that
   * resolves a session to a user, and the tenant role cannot see the row of
   * somebody the database publishes as nobody.
   */
  async function accountStatus(userId: string): Promise<AccountStatus | null> {
    const user = await deps.db.user.findUnique({
      where: { id: userId },
      select: { status: true },
    });
    if (!user) return null;
    return user.status === "active" ? "active" : "suspended";
  }

  return {
    auth,
    resolveRanzaUserId,
    linkRanzaUser,
    linkInvitedUser,
    accountStatus,
  };
}

/** The account whose password changed, or null when the change was refused. */
function changedPasswordOf(returned: unknown): string | null {
  if (
    isAPIError(returned) ||
    typeof returned !== "object" ||
    returned === null
  ) {
    return null;
  }
  const user = (returned as { user?: { id?: unknown } }).user;
  return typeof user?.id === "string" ? user.id : null;
}

/** A unique violation as Prisma reports one: P2002, raised from Postgres' 23505. */
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export type AuthModule = ReturnType<typeof createAuthModule>;
