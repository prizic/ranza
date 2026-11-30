import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import type { Operator } from "@ranza/control-plane";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import { displayName } from "./display-name";
import { telemetry } from "./telemetry";

/**
 * The Control Plane's funnel from a request to an operator (ADR 0007, ADR 0070).
 *
 *   1. validate the session          (Better Auth, the ranza_auth client)
 *   2. map the provider subject to a Ranza user id  (auth_identities)
 *   3. ask the database whether that user is an ACTIVE operator
 *      (control_plane.whoami, as ranza_control_plane)
 *   4. require a second factor
 *
 * Step 2 resolves and never links: signing in here must not make a Ranza user
 * for a stranger, and a person with no user is not an operator. Step 4 is not a
 * preference. Somebody who can suspend an Organization or end another person's
 * sessions is the highest-value account on the platform, and a password is one
 * factor (blueprint 7.6). The one relaxation, `RANZA_ENFORCE_PRIVILEGED_MFA=false`,
 * is the same switch the Workspace has, is refused in production, and exists so
 * a developer can seed an operator before they have an authenticator.
 *
 * Every refusal is recorded with the person's Ranza user id and the reason,
 * never their address or anything they sent: a refused RPC leaves no audit row
 * (there was no act), so this log is where a denied attempt is seen.
 */

export interface OperatorViewer {
  /** Ranza user id — what `control_plane.*` functions take as the actor. */
  userId: string;
  email: string;
  name: string;
  operator: Operator;
  twoFactorEnabled: boolean;
}

export type Standing =
  | { kind: "anonymous" }
  /** Signed in, and not an active operator: no user, no row, or a suspended one. */
  | { kind: "not_an_operator" }
  /** An operator whose session has no second factor behind it. */
  | { kind: "mfa_required"; viewer: OperatorViewer }
  | { kind: "operator"; viewer: OperatorViewer };

/**
 * Where the request stands. `cache` scopes it to one request, so a layout and
 * the page beneath it ask the database once between them.
 */
export const standing = cache(async (): Promise<Standing> => {
  // Read first: this is what marks every page below as request-scoped, so none
  // is prerendered with somebody else's session or with none.
  const requestHeaders = await headers();
  const { auth, resolveRanzaUserId, controlPlane, authPolicy } =
    getComposition();
  const { logger } = telemetry();

  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return { kind: "anonymous" };

  const userId = await resolveRanzaUserId(session.user.id);
  const operator = userId ? await controlPlane.whoami(userId) : null;
  if (!userId || !operator || operator.status !== "active") {
    logger.warn("operator.access_denied", {
      meta: {
        reason: !userId
          ? "no_ranza_user"
          : !operator
            ? "not_an_operator"
            : "operator_suspended",
        ...(userId ? { userId } : {}),
      },
    });
    return { kind: "not_an_operator" };
  }

  const viewer: OperatorViewer = {
    userId,
    email: session.user.email,
    name: displayName(session.user.name, session.user.email),
    operator,
    twoFactorEnabled: session.user.twoFactorEnabled === true,
  };

  if (authPolicy.requirePrivilegedMfa && !viewer.twoFactorEnabled) {
    logger.warn("operator.mfa_required", { meta: { userId } });
    return { kind: "mfa_required", viewer };
  }
  return { kind: "operator", viewer };
});

/**
 * The operator, or null — for an action or a route, which answers 401/403 itself
 * and has no page to send anybody to. An operator who has still to enrol is
 * nobody here: the same answer a signed-out request gets.
 */
export async function currentOperator(): Promise<OperatorViewer | null> {
  const state = await standing();
  return state.kind === "operator" ? state.viewer : null;
}

/**
 * For a page: the operator, or the answer that fits. Signed out goes to sign-in;
 * signed in and not an operator is a 403 screen that says so; an operator
 * without a second factor goes to enrol one.
 */
export async function requireOperator(
  locale: SupportedLocale,
): Promise<OperatorViewer> {
  const state = await standing();
  switch (state.kind) {
    case "operator":
      return state.viewer;
    case "mfa_required":
      return redirect(localizeHref(locale, "security/mfa"));
    case "not_an_operator":
      return forbidden();
    case "anonymous":
      return redirect(localizeHref(locale, "sign-in"));
  }
}

/**
 * For the enrolment page only: an operator whether or not they hold a second
 * factor yet. Nothing else may use it.
 */
export async function requireEnrolingOperator(
  locale: SupportedLocale,
): Promise<OperatorViewer> {
  const state = await standing();
  switch (state.kind) {
    case "operator":
    case "mfa_required":
      return state.viewer;
    case "not_an_operator":
      return forbidden();
    case "anonymous":
      return redirect(localizeHref(locale, "sign-in"));
  }
}

/** The request's id, as the proxy gave it, for the audit record an action writes. */
export async function currentRequestId(): Promise<string | undefined> {
  return (await headers()).get("x-request-id") ?? undefined;
}
