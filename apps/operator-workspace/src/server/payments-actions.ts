"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  GATEWAY_MODES,
  GATEWAY_PROVIDERS,
  type PaymentRefusal,
} from "@ranza/payments";
import {
  isSupportedLocale,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import { parseAmount } from "../lib/amount";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Online payments' writes: setting a gateway up, and asking for a payment on a
 * Folio (ADR 0084).
 *
 * Nothing here records a payment. "Collect" makes an intent and a link; the
 * Folio line appears only when the provider says the money arrived and the
 * delivery verifies. A key typed into the form is encrypted by the module and
 * never read back, logged or returned.
 */

export type PaymentsOutcome =
  | "idle"
  | "done"
  | PaymentRefusal
  | "fieldMissing"
  | "invalid"
  | "amountInvalid"
  | "signedOut"
  | "failed";

export type CollectAnswer =
  | { outcome: "done"; url: string; intentId: string }
  | { outcome: Exclude<PaymentsOutcome, "done" | "idle"> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (form: FormData, name: string): string =>
  String(form.get(name) ?? "").trim();
const optional = (form: FormData, name: string): string | null => {
  const value = text(form, name);
  return value === "" ? null : value;
};

function refusalReason(error: unknown): PaymentRefusal | null {
  if (error instanceof Error && error.name === "PaymentRefusedError") {
    return (error as Error & { reason: PaymentRefusal }).reason;
  }
  return null;
}

export async function configureGateway(
  _previous: PaymentsOutcome,
  form: FormData,
): Promise<PaymentsOutcome> {
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return "invalid";
  const propertyId = text(form, "property");
  const provider = GATEWAY_PROVIDERS.find(
    (candidate) => candidate === text(form, "provider"),
  );
  const mode = GATEWAY_MODES.find(
    (candidate) => candidate === text(form, "mode"),
  );
  const label = text(form, "displayLabel");
  if (!UUID.test(propertyId) || !provider || !mode) return "invalid";
  if (label === "") return "fieldMissing";
  // Both secrets or neither: a half-set pair is one the provider would refuse later.
  const secretKey = optional(form, "secretKey");
  const webhookSecret =
    optional(form, "webhookSecret") ??
    (provider === "iyzico" ? secretKey : null);
  if ((secretKey === null) !== (webhookSecret === null)) return "fieldMissing";

  const viewer = await currentViewer();
  if (!viewer) return "signedOut";
  try {
    await getComposition().payments.configureGateway(
      viewer.userId,
      propertyId,
      {
        provider,
        mode,
        displayLabel: label,
        publicKey: optional(form, "publicKey"),
        merchantId: optional(form, "merchantId"),
        secretKey,
        webhookSecret,
        enabled: text(form, "enabled") === "yes",
      },
    );
    revalidatePath(`/${locale}/configuration`);
    return "done";
  } catch (error: unknown) {
    revalidatePath(`/${locale}/configuration`);
    const reason = refusalReason(error);
    if (reason) return reason;
    console.error("payments.configure_gateway_failed", {
      propertyId,
      provider,
      userId: viewer.userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }
}

/** Where a Guest is sent after the provider's page: back to this Folio. */
async function returnUrl(
  locale: SupportedLocale,
  propertyId: string,
  folioId: string,
  state: "paid" | "cancelled",
): Promise<string> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host?.startsWith("localhost") ? "http" : "https");
  const origin = host
    ? `${protocol}://${host}`
    : (process.env.WORKSPACE_URL ?? "");
  return `${origin}${localizeHref(locale, "finance")}?property=${propertyId}&folio=${folioId}&online=${state}`;
}

export async function collectOnlinePayment(
  form: FormData,
): Promise<CollectAnswer> {
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return { outcome: "invalid" };
  const propertyId = text(form, "property");
  const folioId = text(form, "folio");
  const gatewayId = text(form, "gateway");
  const key = text(form, "key");
  const currency = text(form, "currency").toUpperCase();
  if (![propertyId, folioId, gatewayId, key].every((value) => UUID.test(value)))
    return { outcome: "invalid" };

  const amount = parseAmount(text(form, "amount"), currency, locale);
  if (!amount.ok || amount.minor <= 0) return { outcome: "amountInvalid" };

  const viewer = await currentViewer();
  if (!viewer) return { outcome: "signedOut" };
  try {
    const result = await getComposition().payments.collect(viewer.userId, {
      folioId,
      gatewayConfigId: gatewayId,
      amountMinor: String(amount.minor),
      idempotencyKey: key,
      successUrl: await returnUrl(locale, propertyId, folioId, "paid"),
      cancelUrl: await returnUrl(locale, propertyId, folioId, "cancelled"),
      description: text(form, "description").slice(0, 120) || "Folio payment",
      locale: locale === "ar" ? "ar" : locale === "en" ? "en" : "tr",
    });
    revalidatePath(`/${locale}/finance`);
    return {
      outcome: "done",
      url: result.checkoutUrl,
      intentId: result.intentId,
    };
  } catch (error: unknown) {
    revalidatePath(`/${locale}/finance`);
    const reason = refusalReason(error);
    if (reason) return { outcome: reason };
    console.error("payments.collect_failed", {
      folioId,
      userId: viewer.userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { outcome: "failed" };
  }
}

export async function cancelOnlinePayment(
  _previous: PaymentsOutcome,
  form: FormData,
): Promise<PaymentsOutcome> {
  const locale = text(form, "locale");
  const intent = text(form, "intent");
  if (!isSupportedLocale(locale) || !UUID.test(intent)) return "invalid";
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";
  try {
    await getComposition().payments.cancelIntent(viewer.userId, intent);
    revalidatePath(`/${locale}/finance`);
    return "done";
  } catch (error: unknown) {
    revalidatePath(`/${locale}/finance`);
    const reason = refusalReason(error);
    if (reason) return reason;
    console.error("payments.cancel_failed", {
      intent,
      userId: viewer.userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }
}
