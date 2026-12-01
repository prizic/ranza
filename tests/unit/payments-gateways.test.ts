/**
 * The parts of online payments that need no database: the signatures a
 * provider's delivery is believed by, the cipher secrets are stored under, the
 * resilience around a provider call, and what each adapter reads a delivery as
 * (ADR 0084, docs/features/payments-distribution).
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  PaymentRefusedError,
  createIyzicoGateway,
  createResilientFetch,
  createSandboxFetch,
  createSecretCipher,
  createStripeGateway,
  decimalToMinor,
  iyzicoAuthorization,
  minorToDecimal,
  parseEncryptionKey,
  signIyzicoNotification,
  signStripePayload,
  verifyIyzicoSignature,
  verifyStripeSignature,
} from "../../packages/ranza/payments/src";

const SECRET = "whsec_test_secret";
const BODY = '{"id":"evt_1","type":"payment_intent.succeeded"}';
const NOW = 1_800_000_000;

describe("Stripe signature", () => {
  const header = signStripePayload(BODY, SECRET, NOW);
  const check = (
    over: Partial<Parameters<typeof verifyStripeSignature>[0]> = {},
  ) =>
    verifyStripeSignature({
      rawBody: BODY,
      header,
      secret: SECRET,
      nowSeconds: NOW,
      ...over,
    });

  it("believes a delivery signed with the endpoint secret", () => {
    expect(check()).toBe(true);
  });

  it("refuses a body changed by one byte", () => {
    expect(check({ rawBody: `${BODY} ` })).toBe(false);
  });

  it("refuses another secret and a missing header", () => {
    expect(check({ secret: "whsec_other" })).toBe(false);
    expect(check({ header: null })).toBe(false);
    expect(check({ header: "garbage" })).toBe(false);
  });

  it("refuses a timestamp outside five minutes, either way, and takes one inside", () => {
    expect(check({ nowSeconds: NOW + 301 })).toBe(false);
    expect(check({ nowSeconds: NOW - 301 })).toBe(false);
    expect(check({ nowSeconds: NOW + 299 })).toBe(true);
  });

  it("takes any one of several v1 entries, as during a secret roll, and ignores other schemes", () => {
    const real = header.split(",")[1] as string;
    expect(check({ header: `t=${NOW},v1=${"0".repeat(64)},${real}` })).toBe(
      true,
    );
    expect(check({ header: `t=${NOW},v0=${real.slice(3)}` })).toBe(false);
  });

  it("refuses a timestamp that was edited after signing", () => {
    expect(check({ header: header.replace(`t=${NOW}`, `t=${NOW + 1}`) })).toBe(
      false,
    );
  });
});

describe("iyzico signature", () => {
  const direct = {
    iyziEventType: "PAYMENT_API",
    paymentId: 7001,
    paymentConversationId: "conv-1",
    status: "SUCCESS",
  };
  const checkout = {
    iyziEventType: "CHECKOUT_FORM_AUTH",
    iyziPaymentId: 9001,
    token: "tok-1",
    paymentConversationId: "conv-1",
    status: "SUCCESS",
  };

  it("believes a direct and a checkout-form notification signed with the secret key", () => {
    for (const body of [direct, checkout]) {
      const header = signIyzicoNotification(body, "sk");
      expect(verifyIyzicoSignature({ body, header, secretKey: "sk" })).toBe(
        true,
      );
    }
  });

  it("refuses a changed status, another key and a missing header", () => {
    const header = signIyzicoNotification(checkout, "sk");
    expect(
      verifyIyzicoSignature({
        body: { ...checkout, status: "FAILURE" },
        header,
        secretKey: "sk",
      }),
    ).toBe(false);
    expect(
      verifyIyzicoSignature({ body: checkout, header, secretKey: "other" }),
    ).toBe(false);
    expect(
      verifyIyzicoSignature({ body: checkout, header: null, secretKey: "sk" }),
    ).toBe(false);
  });

  it("builds the IYZWSv2 header from the key, the random key and a signature of the path and body", () => {
    const authorization = iyzicoAuthorization({
      apiKey: "api",
      secretKey: "sk",
      randomKey: "rnd",
      path: "/p",
      body: "{}",
    });
    const decoded = Buffer.from(
      authorization.replace("IYZWSv2 ", ""),
      "base64",
    ).toString();
    expect(decoded).toMatch(
      /^apiKey:api&randomKey:rnd&signature:[0-9a-f]{64}$/,
    );
  });
});

describe("secret cipher", () => {
  const key = randomBytes(32);
  const cipher = createSecretCipher(new Map([[1, key]]), 1);
  // The shape the secrets table's check constraint admits.
  const SHAPE =
    /^v[0-9]{1,4}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/;

  it("round-trips and always produces the shape the database accepts", () => {
    for (const plaintext of ["sk_test_x", "ç ğ ı ö ş ü 😀", "a"]) {
      const encrypted = cipher.encrypt(plaintext);
      expect(encrypted).toMatch(SHAPE);
      if (plaintext.length > 3) expect(encrypted).not.toContain(plaintext);
      expect(cipher.decrypt(encrypted)).toBe(plaintext);
    }
  });

  it("uses a new nonce each time", () => {
    expect(cipher.encrypt("same")).not.toBe(cipher.encrypt("same"));
  });

  it("refuses a tampered ciphertext, another key and a plaintext", () => {
    const encrypted = cipher.encrypt("sk_test_x");
    const parts = encrypted.split(".");
    parts[2] = `${(parts[2] as string).slice(0, -1)}${(parts[2] as string).endsWith("A") ? "B" : "A"}`;
    expect(() => cipher.decrypt(parts.join("."))).toThrow(PaymentRefusedError);
    const other = createSecretCipher(new Map([[1, randomBytes(32)]]), 1);
    expect(() => other.decrypt(encrypted)).toThrow(PaymentRefusedError);
    expect(() => cipher.decrypt("sk_test_plaintext")).toThrow(
      PaymentRefusedError,
    );
  });

  it("reads an older key version and writes the current one", () => {
    const old = createSecretCipher(new Map([[1, key]]), 1).encrypt("old");
    const rolled = createSecretCipher(
      new Map([
        [1, key],
        [2, randomBytes(32)],
      ]),
      2,
    );
    expect(rolled.decrypt(old)).toBe("old");
    expect(rolled.encrypt("new").startsWith("v2.")).toBe(true);
  });

  it("refuses a key that is not 32 bytes, and a current version it does not hold", () => {
    expect(() =>
      createSecretCipher(new Map([[1, randomBytes(16)]]), 1),
    ).toThrow();
    expect(() => createSecretCipher(new Map([[1, key]]), 2)).toThrow();
    expect(() => parseEncryptionKey("abcd")).toThrow();
    expect(parseEncryptionKey("00".repeat(32))).toHaveLength(32);
  });
});

describe("resilient fetch", () => {
  const ok = { status: 200, text: () => Promise.resolve("{}") };
  const init = { method: "POST", headers: {} };

  it("retries a 503 and a network failure, and returns the first good answer", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ status: 503, text: () => Promise.resolve("") })
      .mockRejectedValueOnce(new Error("reset"))
      .mockResolvedValueOnce(ok);
    const failures: unknown[] = [];
    const wrapped = createResilientFetch({
      fetch,
      sleep: () => Promise.resolve(),
      onFailure: (f) => failures.push(f),
    });
    expect((await wrapped("https://p.test", init)).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(failures).toHaveLength(2);
  });

  it("does not retry a 4xx: the provider has answered", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue({ status: 402, text: () => Promise.resolve("") });
    const wrapped = createResilientFetch({
      fetch,
      sleep: () => Promise.resolve(),
    });
    expect((await wrapped("https://p.test", init)).status).toBe(402);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("opens after repeated failure, refuses without calling, and probes again after the cooldown", async () => {
    let clock = 0;
    const fetch = vi.fn().mockRejectedValue(new Error("down"));
    const wrapped = createResilientFetch({
      fetch,
      retries: 0,
      failureThreshold: 2,
      cooldownMs: 1000,
      now: () => clock,
      sleep: () => Promise.resolve(),
    });
    await expect(wrapped("https://p.test", init)).rejects.toThrow();
    await expect(wrapped("https://p.test", init)).rejects.toThrow();
    const calls = fetch.mock.calls.length;
    await expect(wrapped("https://p.test", init)).rejects.toMatchObject({
      reason: "provider_unavailable",
    });
    expect(fetch.mock.calls.length).toBe(calls);
    clock = 1001;
    fetch.mockResolvedValueOnce(ok);
    expect((await wrapped("https://p.test", init)).status).toBe(200);
  });

  it("aborts a call that does not answer in time", async () => {
    const fetch = vi.fn(
      (_url: string, options: { signal?: AbortSignal }) =>
        new Promise<never>((_, reject) => {
          options.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    );
    const wrapped = createResilientFetch({ fetch, timeoutMs: 20, retries: 0 });
    await expect(wrapped("https://p.test", init)).rejects.toMatchObject({
      reason: "provider_unavailable",
    });
  });
});

describe("Stripe adapter", () => {
  const gateway = createStripeGateway({ fetch: createSandboxFetch() });
  const INTENT = "0b6a9c3e-5d1f-4f7e-8a3b-2c4d5e6f7a8b";
  const event = (type: string, object: Record<string, unknown>) =>
    JSON.stringify({ id: `evt_${type}`, type, data: { object } });

  it("reads a paid checkout session as a success for the intent in client_reference_id", () => {
    const delivery = gateway.parseDelivery(
      event("checkout.session.completed", {
        id: "cs_1",
        client_reference_id: INTENT,
        payment_status: "paid",
        amount_total: 50000,
        currency: "try",
      }),
    );
    expect(delivery).toMatchObject({
      outcome: "succeeded",
      intentId: INTENT,
      externalIntentId: "cs_1",
      amountMinor: 50000n,
      currency: "TRY",
    });
  });

  it("does not read an unpaid, delayed session as money", () => {
    const delivery = gateway.parseDelivery(
      event("checkout.session.completed", {
        id: "cs_1",
        client_reference_id: INTENT,
        payment_status: "unpaid",
        amount_total: 1,
        currency: "try",
      }),
    );
    expect(delivery?.outcome).toBeNull();
  });

  it("reads refunds, failures and expiry in Ranza's words, and the intent id from metadata", () => {
    expect(
      gateway.parseDelivery(
        event("charge.refunded", {
          id: "ch_1",
          payment_intent: "pi_1",
          amount_refunded: 2000,
          currency: "try",
          metadata: { ranza_intent_id: INTENT },
        }),
      ),
    ).toMatchObject({
      outcome: "refunded",
      amountMinor: 2000n,
      intentId: INTENT,
    });
    expect(
      gateway.parseDelivery(
        event("payment_intent.payment_failed", { id: "pi_1" }),
      )?.outcome,
    ).toBe("failed");
    expect(
      gateway.parseDelivery(event("checkout.session.expired", { id: "cs_1" }))
        ?.outcome,
    ).toBe("cancelled");
  });

  it("ignores events it has no meaning for, and bodies that are not events", () => {
    expect(
      gateway.parseDelivery(event("customer.created", { id: "cus_1" })),
    ).toBeNull();
    expect(gateway.parseDelivery("not json")).toBeNull();
    expect(gateway.parseDelivery("{}")).toBeNull();
  });

  it("does not take a client_reference_id that is not an id as an intent", () => {
    const delivery = gateway.parseDelivery(
      event("checkout.session.completed", {
        id: "cs_1",
        client_reference_id: "'; drop table x",
        payment_status: "paid",
        amount_total: 1,
        currency: "try",
      }),
    );
    expect(delivery?.intentId).toBeNull();
  });

  it("creates a checkout session with the intent as idempotency key, and refuses a zero-decimal currency it would mis-scale", async () => {
    const checkout = await gateway.createCheckout(
      {
        mode: "sandbox",
        publicKey: null,
        merchantId: null,
        secretKey: "sk_test",
      },
      {
        intentId: INTENT,
        amountMinor: 50000n,
        currency: "TRY",
        description: "Folio",
        successUrl: "https://a.test/ok",
        cancelUrl: "https://a.test/no",
        locale: "en",
      },
    );
    expect(checkout.url).toContain("checkout.stripe.test");
    await expect(
      gateway.createCheckout(
        {
          mode: "sandbox",
          publicKey: null,
          merchantId: null,
          secretKey: "sk_test",
        },
        {
          intentId: INTENT,
          amountMinor: 500n,
          currency: "JPY",
          description: "Folio",
          successUrl: "https://a.test/ok",
          cancelUrl: "https://a.test/no",
          locale: "en",
        },
      ),
    ).rejects.toMatchObject({ reason: "out_of_bounds" });
  });
});

describe("iyzico adapter", () => {
  const gateway = createIyzicoGateway({
    fetch: createSandboxFetch(),
    randomKey: () => "rnd",
  });
  const credentials = {
    mode: "sandbox" as const,
    publicKey: "api",
    merchantId: "m",
    secretKey: "sk",
  };
  const INTENT = "0b6a9c3e-5d1f-4f7e-8a3b-2c4d5e6f7a8b";

  it("converts between decimals and minor units without a float", () => {
    expect(minorToDecimal(50000n)).toBe("500.00");
    expect(minorToDecimal(5n)).toBe("0.05");
    expect(decimalToMinor("500.5")).toBe(50050n);
    expect(decimalToMinor("0.05")).toBe(5n);
    expect(decimalToMinor("1e3")).toBeNull();
    expect(decimalToMinor("-1")).toBeNull();
  });

  it("creates a checkout form whose token is later confirmed with the amount the form asked for", async () => {
    const checkout = await gateway.createCheckout(credentials, {
      intentId: INTENT,
      amountMinor: 50000n,
      currency: "TRY",
      description: "Folio",
      successUrl: "https://a.test/ok",
      cancelUrl: "https://a.test/no",
      locale: "tr",
    });
    const delivery = gateway.parseDelivery(
      JSON.stringify({
        iyziEventType: "CHECKOUT_FORM_AUTH",
        iyziPaymentId: 9,
        token: checkout.externalId,
        paymentConversationId: INTENT,
        status: "SUCCESS",
      }),
    );
    expect(delivery).toMatchObject({
      outcome: "succeeded",
      intentId: INTENT,
      amountMinor: null,
      confirmWith: checkout.externalId,
    });
    expect(await gateway.confirmPayment(credentials, delivery!)).toEqual({
      amountMinor: 50000n,
      currency: "TRY",
    });
  });

  it("confirms nothing for a token it never made, and for a failure", async () => {
    const delivery = gateway.parseDelivery(
      JSON.stringify({
        iyziEventType: "CHECKOUT_FORM_AUTH",
        iyziPaymentId: 9,
        token: "unknown",
        paymentConversationId: INTENT,
        status: "SUCCESS",
      }),
    );
    await expect(
      gateway.confirmPayment(credentials, delivery!),
    ).rejects.toMatchObject({ reason: "provider_refused" });
    const failure = gateway.parseDelivery(
      JSON.stringify({
        iyziEventType: "CHECKOUT_FORM_AUTH",
        iyziPaymentId: 9,
        token: "t",
        paymentConversationId: INTENT,
        status: "FAILURE",
      }),
    );
    expect(failure?.outcome).toBe("failed");
    expect(failure?.confirmWith).toBeNull();
  });

  it("verifies a notification with its own header", () => {
    const body = {
      iyziEventType: "CHECKOUT_FORM_AUTH",
      iyziPaymentId: 9,
      token: "t",
      paymentConversationId: INTENT,
      status: "SUCCESS",
    };
    const rawBody = JSON.stringify(body);
    const headers = new Headers({
      "x-iyz-signature-v3": signIyzicoNotification(body, "sk"),
    });
    expect(
      gateway.verifyDelivery({
        rawBody,
        headers,
        webhookSecret: "",
        secretKey: "sk",
        nowSeconds: 0,
      }),
    ).toBe(true);
    expect(
      gateway.verifyDelivery({
        rawBody: rawBody.replace("SUCCESS", "FAILURE"),
        headers,
        webhookSecret: "",
        secretKey: "sk",
        nowSeconds: 0,
      }),
    ).toBe(false);
  });
});
