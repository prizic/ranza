import type { FetchLike } from "./resilience";

/**
 * A stand-in for the providers' HTTP APIs, so a sandbox gateway can be driven
 * end to end on a machine with no keys and no network: it answers a Stripe
 * Checkout Session and an iyzico checkout form the way the real ones do, and
 * remembers what an iyzico token was for so a retrieve can say what it paid.
 *
 * It is a transport and nothing else: the adapters, the signatures and the
 * database behave exactly as they do against the real providers.
 */
export function createSandboxFetch(): FetchLike {
  const iyzicoTokens = new Map<string, { price: string; currency: string }>();
  const json = (status: number, body: unknown) =>
    Promise.resolve({
      status,
      text: () => Promise.resolve(JSON.stringify(body)),
    });

  return (url, init) => {
    const { pathname } = new URL(url);
    if (pathname === "/v1/checkout/sessions") {
      const key = init.headers["idempotency-key"] ?? "none";
      return json(200, {
        id: `cs_test_${key.replaceAll("-", "")}`,
        url: `https://checkout.stripe.test/c/pay/cs_test_${key}`,
      });
    }
    if (pathname === "/payment/iyzipos/checkoutform/initialize/auth/ecom") {
      const body = JSON.parse(init.body ?? "{}") as {
        conversationId: string;
        price: string;
        currency: string;
      };
      const token = `sandbox-token-${body.conversationId}`;
      iyzicoTokens.set(token, { price: body.price, currency: body.currency });
      return json(200, {
        status: "success",
        token,
        paymentPageUrl: `https://sandbox-cpp.iyzipay.test/?token=${token}`,
      });
    }
    if (pathname === "/payment/iyzipos/checkoutform/auth/ecom/detail") {
      const body = JSON.parse(init.body ?? "{}") as { token: string };
      const paid = iyzicoTokens.get(body.token);
      if (!paid) return json(200, { status: "failure", errorCode: "5001" });
      return json(200, {
        status: "success",
        paymentStatus: "SUCCESS",
        paidPrice: paid.price,
        currency: paid.currency,
      });
    }
    return json(404, { error: "sandbox: no such endpoint" });
  };
}
