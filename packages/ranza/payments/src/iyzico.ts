import { PaymentRefusedError } from "./contracts";
import type { Checkout, PaymentGateway, ParsedDelivery } from "./gateway";
import type { FetchLike } from "./resilience";
import {
  iyzicoAuthorization,
  verifyIyzicoSignature,
  type IyzicoNotification,
} from "./signatures";

const HOSTS = {
  live: "https://api.iyzipay.com",
  sandbox: "https://sandbox-api.iyzipay.com",
} as const;

const INITIALIZE = "/payment/iyzipos/checkoutform/initialize/auth/ecom";
const RETRIEVE = "/payment/iyzipos/checkoutform/auth/ecom/detail";

/** iyzico prices are decimal strings; Ranza's are whole minor units. */
export function minorToDecimal(amountMinor: bigint): string {
  const whole = amountMinor / 100n;
  const cents = (amountMinor % 100n).toString().padStart(2, "0");
  return `${whole}.${cents}`;
}

export function decimalToMinor(decimal: string): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(decimal.trim());
  if (!match) return null;
  return (
    BigInt(match[1] as string) * 100n +
    BigInt((match[2] ?? "").padEnd(2, "0") || "0")
  );
}

/**
 * iyzico's hosted checkout form. The intent's id is the conversation id, which
 * is how a notification finds its intent; the notification itself names no
 * amount, so a success is confirmed by asking iyzico what the token paid.
 */
export function createIyzicoGateway(deps: {
  fetch: FetchLike;
  randomKey?: () => string;
}): PaymentGateway {
  const randomKey = deps.randomKey ?? (() => crypto.randomUUID());

  async function call(
    credentials: Parameters<PaymentGateway["createCheckout"]>[0],
    path: string,
    payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    if (!credentials.publicKey) throw new PaymentRefusedError("out_of_bounds");
    const body = JSON.stringify(payload);
    const key = randomKey();
    const response = await deps.fetch(`${HOSTS[credentials.mode]}${path}`, {
      method: "POST",
      headers: {
        authorization: iyzicoAuthorization({
          apiKey: credentials.publicKey,
          secretKey: credentials.secretKey,
          randomKey: key,
          path,
          body,
        }),
        "x-iyzi-rnd": key,
        "content-type": "application/json",
      },
      body,
    });
    const parsed = JSON.parse(await response.text()) as Record<string, unknown>;
    if (response.status !== 200 || parsed.status !== "success") {
      throw new PaymentRefusedError("provider_refused", {
        cause: new Error(
          `iyzico ${response.status} ${String(parsed.errorCode ?? "")}`,
        ),
      });
    }
    return parsed;
  }

  return {
    provider: "iyzico",

    async createCheckout(credentials, request): Promise<Checkout> {
      if (
        request.currency !== "TRY" &&
        request.currency !== "USD" &&
        request.currency !== "EUR" &&
        request.currency !== "GBP"
      ) {
        throw new PaymentRefusedError("out_of_bounds");
      }
      const price = minorToDecimal(request.amountMinor);
      const parsed = await call(credentials, INITIALIZE, {
        locale: request.locale === "tr" ? "tr" : "en",
        conversationId: request.intentId,
        price,
        paidPrice: price,
        currency: request.currency,
        basketId: request.intentId,
        paymentGroup: "PRODUCT",
        callbackUrl: request.successUrl,
        basketItems: [
          {
            id: request.intentId,
            name: request.description,
            category1: "Hospitality",
            itemType: "VIRTUAL",
            price,
          },
        ],
      });
      const token = parsed.token;
      const url = parsed.paymentPageUrl;
      if (typeof token !== "string" || typeof url !== "string") {
        throw new PaymentRefusedError("provider_refused");
      }
      return { externalId: token, url };
    },

    parseDelivery(rawBody) {
      let body: IyzicoNotification & Record<string, unknown>;
      try {
        body = JSON.parse(rawBody) as IyzicoNotification &
          Record<string, unknown>;
      } catch {
        return null;
      }
      const type = body.iyziEventType;
      const token = body.token;
      const conversation = body.paymentConversationId;
      if (typeof type !== "string" || typeof token !== "string") return null;
      const paymentId = body.iyziPaymentId ?? body.paymentId ?? "";
      const status = body.status;
      return {
        eventId: `${type}:${String(paymentId)}:${token}`,
        eventType: type,
        outcome:
          status === "SUCCESS"
            ? "succeeded"
            : status === "FAILURE"
              ? "failed"
              : null,
        intentId: typeof conversation === "string" ? conversation : null,
        externalIntentId: token,
        amountMinor: null,
        currency: null,
        confirmWith: status === "SUCCESS" ? token : null,
      } satisfies ParsedDelivery;
    },

    verifyDelivery({ rawBody, headers, secretKey }) {
      let body: IyzicoNotification;
      try {
        body = JSON.parse(rawBody) as IyzicoNotification;
      } catch {
        return false;
      }
      return verifyIyzicoSignature({
        body,
        header: headers.get("x-iyz-signature-v3"),
        secretKey,
      });
    },

    async confirmPayment(credentials, delivery) {
      if (!delivery.confirmWith) return null;
      const parsed = await call(credentials, RETRIEVE, {
        locale: "tr",
        conversationId: delivery.intentId ?? undefined,
        token: delivery.confirmWith,
      });
      if (parsed.paymentStatus !== "SUCCESS") return null;
      const paid =
        typeof parsed.paidPrice === "number" ||
        typeof parsed.paidPrice === "string"
          ? decimalToMinor(String(parsed.paidPrice))
          : null;
      if (paid === null || typeof parsed.currency !== "string") return null;
      return { amountMinor: paid, currency: parsed.currency };
    },
  };
}
