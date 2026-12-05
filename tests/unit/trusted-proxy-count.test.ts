import { describe, expect, it } from "vitest";

import {
  resolveResendWebhookSecret,
  resolveTrustedProxyCount,
} from "../../packages/config/src";

describe("resolveTrustedProxyCount", () => {
  it("SF-DEF-06: is one proxy when nothing is set, which is how the storefront is deployed", () => {
    expect(resolveTrustedProxyCount({})).toBe(1);
    expect(resolveTrustedProxyCount({ TRUSTED_PROXY_COUNT: "  " })).toBe(1);
  });

  it("SF-DEF-06: reads a whole number, zero included", () => {
    expect(resolveTrustedProxyCount({ TRUSTED_PROXY_COUNT: "0" })).toBe(0);
    expect(resolveTrustedProxyCount({ TRUSTED_PROXY_COUNT: " 2 " })).toBe(2);
    expect(resolveTrustedProxyCount({ TRUSTED_PROXY_COUNT: "10" })).toBe(10);
  });

  it.each(["-1", "1.5", "two", "1e1", "+1", "011x", "100"])(
    "SF-DEF-06: refuses %j rather than guessing a depth to trust",
    (value) => {
      expect(() =>
        resolveTrustedProxyCount({ TRUSTED_PROXY_COUNT: value }),
      ).toThrow(/TRUSTED_PROXY_COUNT/);
    },
  );
});

describe("resolveResendWebhookSecret", () => {
  it("NT-DEF-13: is absent when unset, so a workspace without it still starts", () => {
    expect(resolveResendWebhookSecret({})).toBeUndefined();
    expect(resolveResendWebhookSecret({ RESEND_WEBHOOK_SECRET: " " })).toBe(
      undefined,
    );
  });

  it("NT-DEF-13: accepts the secret Resend shows, with or without its prefix", () => {
    const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
    expect(resolveResendWebhookSecret({ RESEND_WEBHOOK_SECRET: secret })).toBe(
      secret,
    );
    expect(
      resolveResendWebhookSecret({ RESEND_WEBHOOK_SECRET: secret.slice(6) }),
    ).toBe(secret.slice(6));
  });

  it("NT-DEF-13: refuses a value that is not shaped like one, and does not say what it held", () => {
    const wrong = "not a secret!";
    let message = "";
    try {
      resolveResendWebhookSecret({ RESEND_WEBHOOK_SECRET: wrong });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/RESEND_WEBHOOK_SECRET/);
    expect(message).not.toContain(wrong);
  });
});
