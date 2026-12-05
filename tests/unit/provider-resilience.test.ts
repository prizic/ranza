/**
 * Provider calls back off with full jitter and each provider has a breaker of
 * its own (Phase 6 station 6B). Randomness and the clock are injected, so every
 * assertion here is exact.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createResilientFetch,
  fullJitterBackoffMs,
} from "../../packages/ranza/payments/src";
import {
  createHttpTransport,
  fullJitterBackoffMs as transportBackoffMs,
} from "../../packages/ranza/turkey-pack/src";

const init = { method: "POST", headers: {} };
const ok = { status: 200, text: () => Promise.resolve("{}") };

describe("full-jitter backoff", () => {
  it.each([
    ["payments", fullJitterBackoffMs],
    ["turkey-pack", transportBackoffMs],
  ])(
    "%s: stays inside [0, ceiling] and the ceiling stops at the cap",
    (_name, backoff) => {
      for (const random of [0, 0.25, 0.5, 0.999999]) {
        for (let attempt = 0; attempt < 12; attempt += 1) {
          const ceiling = Math.min(5_000, 200 * 2 ** attempt);
          const waited = backoff(attempt, 200, 5_000, () => random);
          expect(waited).toBeGreaterThanOrEqual(0);
          expect(waited).toBeLessThanOrEqual(ceiling);
          expect(Number.isInteger(waited)).toBe(true);
        }
      }
      expect(backoff(0, 200, 5_000, () => 0)).toBe(0);
      expect(backoff(30, 200, 5_000, () => 0.999999)).toBe(4_999);
    },
  );

  it("payments: sleeps the jittered amount, not a fixed schedule", async () => {
    const sleeps: number[] = [];
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("reset"))
      .mockRejectedValueOnce(new Error("reset"))
      .mockResolvedValueOnce(ok);
    const wrapped = createResilientFetch({
      fetch,
      random: () => 0.5,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    await wrapped("https://p.test", init);
    expect(sleeps).toEqual([100, 200]);
  });

  it("turkey-pack: sleeps the jittered amount and never past the cap", async () => {
    const sleeps: number[] = [];
    const transport = createHttpTransport({
      baseUrl: "https://sandbox.example.test",
      fetch: (async () => new Response("", { status: 503 })) as typeof fetch,
      retries: 3,
      maxBackoffMs: 300,
      random: () => 0.999,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    await transport.post({ path: "/x", body: "<x/>", idempotencyKey: "k" });
    expect(sleeps).toEqual([249, 299, 299]);
  });
});

describe("one breaker per provider", () => {
  it("a Stripe outage opens Stripe's breaker and leaves iyzico's closed", async () => {
    const stripeFetch = vi.fn().mockRejectedValue(new Error("stripe down"));
    const iyzicoFetch = vi.fn().mockResolvedValue(ok);
    const options = {
      retries: 0,
      failureThreshold: 2,
      cooldownMs: 60_000,
      now: () => 0,
      sleep: async () => {},
    };
    const stripe = createResilientFetch({ ...options, fetch: stripeFetch });
    const iyzico = createResilientFetch({ ...options, fetch: iyzicoFetch });

    await expect(stripe("https://api.stripe.test", init)).rejects.toThrow();
    await expect(stripe("https://api.stripe.test", init)).rejects.toThrow();
    const stripeCalls = stripeFetch.mock.calls.length;
    await expect(stripe("https://api.stripe.test", init)).rejects.toMatchObject(
      { reason: "provider_unavailable" },
    );
    expect(stripeFetch.mock.calls.length).toBe(stripeCalls);

    expect((await iyzico("https://api.iyzico.test", init)).status).toBe(200);
    expect(iyzicoFetch).toHaveBeenCalledTimes(1);
  });

  it("an iyzico outage leaves Stripe's breaker closed", async () => {
    const options = {
      retries: 0,
      failureThreshold: 1,
      cooldownMs: 60_000,
      now: () => 0,
      sleep: async () => {},
    };
    const iyzico = createResilientFetch({
      ...options,
      fetch: vi.fn().mockRejectedValue(new Error("iyzico down")),
    });
    const stripe = createResilientFetch({
      ...options,
      fetch: vi.fn().mockResolvedValue(ok),
    });
    await expect(iyzico("https://api.iyzico.test", init)).rejects.toThrow();
    await expect(iyzico("https://api.iyzico.test", init)).rejects.toMatchObject(
      { reason: "provider_unavailable" },
    );
    expect((await stripe("https://api.stripe.test", init)).status).toBe(200);
  });
});
