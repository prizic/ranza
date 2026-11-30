/**
 * The three auth controls and the rule that production cannot relax them
 * (OA-DIFF-01, OA-DIFF-02, OA-DIFF-03, ADR 0067).
 */
import { describe, expect, it } from "vitest";
import {
  isSignUpRequest,
  resolveAuthPolicy,
  signUpClosedResponse,
} from "../../packages/auth/src";

describe("the auth policy", () => {
  it("OA-DIFF-01..03: everything is enforced and nothing is open when nothing is said", () => {
    for (const NODE_ENV of [undefined, "development", "test", "production"]) {
      expect(resolveAuthPolicy({ NODE_ENV })).toEqual({
        requirePrivilegedMfa: true,
        rateLimit: true,
        allowPublicSignup: false,
      });
    }
  });

  it.each([
    [
      "RANZA_ENFORCE_PRIVILEGED_MFA",
      "false",
      {
        requirePrivilegedMfa: false,
        rateLimit: true,
        allowPublicSignup: false,
      },
    ],
    [
      "RANZA_DISABLE_AUTH_RATE_LIMIT",
      "true",
      {
        requirePrivilegedMfa: true,
        rateLimit: false,
        allowPublicSignup: false,
      },
    ],
    [
      "ALLOW_PUBLIC_SIGNUP",
      "true",
      { requirePrivilegedMfa: true, rateLimit: true, allowPublicSignup: true },
    ],
  ])(
    "OA-DIFF-01..03: %s=%s relaxes exactly that control outside production",
    (name, value, expected) => {
      expect(
        resolveAuthPolicy({ NODE_ENV: "development", [name]: value }),
      ).toEqual(expected);
      expect(resolveAuthPolicy({ [name]: value })).toEqual(expected);
    },
  );

  it.each([
    ["RANZA_ENFORCE_PRIVILEGED_MFA", "false"],
    ["RANZA_DISABLE_AUTH_RATE_LIMIT", "true"],
    ["ALLOW_PUBLIC_SIGNUP", "true"],
  ])(
    "OA-DIFF-01..03: %s=%s in production refuses to start, naming the variable",
    (name, value) => {
      expect(() =>
        resolveAuthPolicy({ NODE_ENV: "production", [name]: value }),
      ).toThrow(new RegExp(`${name}=${value} must not be set in production`));
    },
  );

  it.each([
    ["RANZA_ENFORCE_PRIVILEGED_MFA", "FALSE"],
    ["RANZA_ENFORCE_PRIVILEGED_MFA", "0"],
    ["RANZA_DISABLE_AUTH_RATE_LIMIT", "TRUE"],
    ["RANZA_DISABLE_AUTH_RATE_LIMIT", "1"],
    ["ALLOW_PUBLIC_SIGNUP", "yes"],
    ["ALLOW_PUBLIC_SIGNUP", "True"],
  ])(
    "OA-DIFF-01..03: %s=%s is not the spelling, so the control stays on",
    (name, value) => {
      expect(
        resolveAuthPolicy({ NODE_ENV: "development", [name]: value }),
      ).toEqual({
        requirePrivilegedMfa: true,
        rateLimit: true,
        allowPublicSignup: false,
      });
    },
  );

  it("OA-DIFF-01..03: a production value that is not the spelling is not an error either", () => {
    expect(() =>
      resolveAuthPolicy({
        NODE_ENV: "production",
        ALLOW_PUBLIC_SIGNUP: "TRUE",
      }),
    ).not.toThrow();
  });
});

describe("recognising the sign-up request", () => {
  const at = (path: string, method = "POST") =>
    new Request(`http://workspace.test${path}`, { method });

  it.each([
    "/api/auth/sign-up/email",
    "/api/auth/sign-up/email/",
    "/api/auth//sign-up/email",
    "/api/auth/Sign-Up/Email",
    "/api/auth/sign-up/email?callbackURL=/x",
  ])("OA-DIFF-02: %s is the sign-up request", (path) => {
    expect(isSignUpRequest(at(path))).toBe(true);
  });

  it("OA-DIFF-02: whatever the method, since the router's is not this gate's to guess", () => {
    expect(isSignUpRequest(at("/api/auth/sign-up/email", "GET"))).toBe(true);
  });

  it.each([
    "/api/auth/sign-in/email",
    "/api/auth/sign-out",
    "/api/auth/two-factor/enable",
    "/api/auth/get-session",
    "/api/staff-invitation/accept",
  ])("OA-DIFF-02: %s is not", (path) => {
    expect(isSignUpRequest(at(path))).toBe(false);
  });

  it("OA-DIFF-02: the refusal is a 403 naming sign_up_closed", async () => {
    const response = signUpClosedResponse();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "sign_up_closed" });
  });
});
