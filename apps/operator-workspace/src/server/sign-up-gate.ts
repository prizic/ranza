import "server-only";
import { isSignUpRequest, signUpClosedResponse } from "@ranza/auth";
import { getComposition } from "./composition";

/**
 * The answer to a public sign-up, or null when the request is not one or this
 * host has been told to allow it (OA-DIFF-02, ADR 0067).
 *
 * Here and not in the route because a route reaches only `src/server/`; the
 * decision itself is the policy's, resolved once when the composition is built.
 * Refusing is recorded with the host and nothing the caller sent: not the
 * address they tried, which is theirs.
 */
export function publicSignUpRefusal(request: Request): Response | null {
  if (getComposition().authPolicy.allowPublicSignup) return null;
  if (!isSignUpRequest(request)) return null;
  console.warn("auth.sign_up_refused", { host: "workspace" });
  return signUpClosedResponse();
}
