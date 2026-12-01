import { describe, expect, it } from "vitest";

import { resolvePaymentsConfiguration } from "../../packages/config/src";

const KEY_ONE = "a".repeat(64);
const KEY_TWO = "b".repeat(64);

describe("resolvePaymentsConfiguration", () => {
  it("starts without any key and says there is none to encrypt with", () => {
    expect(resolvePaymentsConfiguration({})).toEqual({
      keys: {},
      currentVersion: null,
      transport: "live",
    });
  });

  it("encrypts with the highest version unless one is named", () => {
    const env = {
      PAYMENTS_ENCRYPTION_KEY_V1: KEY_ONE,
      PAYMENTS_ENCRYPTION_KEY_V2: KEY_TWO,
    };
    expect(resolvePaymentsConfiguration(env).currentVersion).toBe(2);
    expect(
      resolvePaymentsConfiguration({
        ...env,
        PAYMENTS_ENCRYPTION_KEY_CURRENT: "1",
      }).currentVersion,
    ).toBe(1);
  });

  it("keeps every version still in use so an older secret can be read", () => {
    const { keys } = resolvePaymentsConfiguration({
      PAYMENTS_ENCRYPTION_KEY_V1: KEY_ONE,
      PAYMENTS_ENCRYPTION_KEY_V2: KEY_TWO,
    });
    expect(keys).toEqual({ 1: KEY_ONE, 2: KEY_TWO });
  });

  it("refuses a key that is not 32 bytes of hex, naming the variable and not the key", () => {
    expect(() =>
      resolvePaymentsConfiguration({ PAYMENTS_ENCRYPTION_KEY_V1: "short" }),
    ).toThrow(/PAYMENTS_ENCRYPTION_KEY_V1 must be 64 hexadecimal/);
    expect(() =>
      resolvePaymentsConfiguration({ PAYMENTS_ENCRYPTION_KEY_V1: "short" }),
    ).not.toThrow(/short/);
  });

  it("refuses a current version that is not set", () => {
    expect(() =>
      resolvePaymentsConfiguration({
        PAYMENTS_ENCRYPTION_KEY_V1: KEY_ONE,
        PAYMENTS_ENCRYPTION_KEY_CURRENT: "3",
      }),
    ).toThrow(/names a key version that is not set/);
  });

  it("ignores a key left blank", () => {
    expect(
      resolvePaymentsConfiguration({ PAYMENTS_ENCRYPTION_KEY_V1: "  " }).keys,
    ).toEqual({});
  });

  it("answers the providers in memory only outside production", () => {
    expect(
      resolvePaymentsConfiguration({ PAYMENTS_TRANSPORT: "sandbox" }).transport,
    ).toBe("sandbox");
    expect(() =>
      resolvePaymentsConfiguration({
        PAYMENTS_TRANSPORT: "sandbox",
        NODE_ENV: "production",
      }),
    ).toThrow(/refused in production/);
    expect(() =>
      resolvePaymentsConfiguration({ PAYMENTS_TRANSPORT: "mock" }),
    ).toThrow(/must be live or sandbox/);
  });
});
