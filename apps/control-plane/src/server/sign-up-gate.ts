import "server-only";
import { isSignUpRequest, signUpClosedResponse } from "@ranza/auth";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";

/**
 * The answer to a public sign-up, or null when the request is not one or this
 * host has been told to allow it (ADR 0067).
 *
 * An operator is never made by signing up: they are a row in
 * `control_plane.operators`, put there by somebody with database access, for a
 * person who already has a login. Refusing is recorded with the host and
 * nothing the caller sent.
 */
export function publicSignUpRefusal(request: Request): Response | null {
  if (getComposition().authPolicy.allowPublicSignup) return null;
  if (!isSignUpRequest(request)) return null;
  telemetry().logger.warn("auth.sign_up_refused", {
    meta: { host: "control-plane" },
  });
  return signUpClosedResponse();
}
