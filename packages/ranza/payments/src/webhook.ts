import { createHash } from "node:crypto";

import { PaymentRefusedError, type WebhookResult } from "./contracts";
import type { GatewayCredentials } from "./gateway";
import type { PaymentsTransaction, PaymentWebhookDeps } from "./ports";
import { raised } from "./refusals";

/**
 * A provider's notification, from the bytes received to the Folio.
 *
 * The URL names a gateway and nothing names its Organization, so the handler
 * asks the database which Organization that gateway belongs to, and every
 * later read and write runs in a worker transaction scoped to it. A gateway
 * belonging to anyone else is as unreachable as one that does not exist.
 *
 * The answer to the provider is chosen so that retrying is right exactly when
 * it can help: a 2xx for anything that was recorded, whatever its outcome; a
 * 400 for a body that is not a notification; a 404 for a gateway that does not
 * exist; a 5xx only when something of ours failed and a retry may succeed.
 * A delivery whose signature does not verify is recorded, answered 400, and
 * does nothing else.
 */
export function createPaymentWebhookHandler(deps: PaymentWebhookDeps) {
  const now = deps.now ?? (() => new Date());

  return async function handle(input: {
    gatewayConfigId: string;
    /** The provider the URL named; it must be the gateway's own. */
    provider: string;
    rawBody: string;
    headers: Headers;
  }): Promise<WebhookResult> {
    const { gatewayConfigId, rawBody, headers } = input;
    try {
      const organizationId = await organizationOf(gatewayConfigId);
      if (organizationId === null)
        return { httpStatus: 404, outcome: "unknown_gateway" };

      return await scoped(organizationId, async (tx) => {
        const materialRows = await tx.$queryRaw<
          {
            provider: "stripe" | "iyzico";
            mode: "sandbox" | "live";
            publicKey: string | null;
            merchantId: string | null;
            secretKey: string;
            webhookSecret: string;
          }[]
        >`
          select m.out_provider as provider, m.out_mode as mode,
                 m.out_public_key as "publicKey", m.out_merchant_id as "merchantId",
                 m.out_secret_key_encrypted as "secretKey",
                 m.out_webhook_secret_encrypted as "webhookSecret"
            from app.payment_gateway_webhook_material(${gatewayConfigId}::uuid) as m`;
        const material = materialRows[0];
        if (!material || material.provider !== input.provider) {
          return { httpStatus: 404, outcome: "unknown_gateway" } as const;
        }

        const gateway = deps.gateways.find(
          (g) => g.provider === material.provider,
        );
        if (!gateway) throw new PaymentRefusedError("provider_unavailable");

        const webhookSecret = deps.cipher.decrypt(material.webhookSecret);
        const secretKey = deps.cipher.decrypt(material.secretKey);
        const credentials: GatewayCredentials = {
          mode: material.mode,
          publicKey: material.publicKey,
          merchantId: material.merchantId,
          secretKey,
        };

        const delivery = gateway.parseDelivery(rawBody);
        if (!delivery) return { httpStatus: 400, outcome: "ignored" } as const;

        const payloadSha256 = createHash("sha256")
          .update(rawBody)
          .digest("hex");
        const verified = gateway.verifyDelivery({
          rawBody,
          headers,
          webhookSecret,
          secretKey,
          nowSeconds: Math.floor(now().getTime() / 1000),
        });

        if (delivery.outcome === null && verified) {
          return { httpStatus: 200, outcome: "ignored" } as const;
        }

        let amountMinor = delivery.amountMinor;
        let currency = delivery.currency;
        if (
          verified &&
          delivery.outcome === "succeeded" &&
          delivery.confirmWith
        ) {
          const confirmed = await gateway.confirmPayment(credentials, delivery);
          if (confirmed === null)
            return { httpStatus: 200, outcome: "failed" } as const;
          amountMinor = confirmed.amountMinor;
          currency = confirmed.currency;
        }

        const rows = await tx.$queryRaw<{ status: string }[]>`
          select r.out_status as status
            from app.reconcile_payment_webhook(
                   ${gatewayConfigId}::uuid, ${delivery.eventId}, ${delivery.eventType},
                   ${delivery.intentId}::uuid, ${delivery.externalIntentId},
                   ${delivery.outcome ?? "failed"},
                   ${amountMinor === null ? null : amountMinor.toString()}::bigint,
                   ${currency}, ${payloadSha256}, ${verified}) as r`;
        const status = (rows[0] as { status: string }).status;

        if (!verified)
          return { httpStatus: 400, outcome: "signature_invalid" } as const;
        return {
          httpStatus: 200,
          outcome:
            status === "reconciled" ||
            status === "duplicate_ignored" ||
            status === "unmatched"
              ? status
              : "failed",
        } as const;
      });
    } catch (error) {
      if (raised(error, "42501"))
        return { httpStatus: 404, outcome: "unknown_gateway" };
      deps.report?.("payments.webhook_error", {
        gatewayConfigId,
        cause: error instanceof Error ? error.message : String(error),
      });
      return { httpStatus: 500, outcome: "error" };
    }
  };

  async function organizationOf(
    gatewayConfigId: string,
  ): Promise<string | null> {
    // One short statement outside any Organization's scope: the worker role
    // may call exactly this function and read nothing else without a scope.
    const rows = await deps.db.$queryRaw<{ id: string | null }[]>`
      select app.payment_webhook_organization(${gatewayConfigId}::uuid) as id`;
    return rows[0]?.id ?? null;
  }

  function scoped<T>(
    organizationId: string,
    work: (tx: PaymentsTransaction) => Promise<T>,
  ): Promise<T> {
    return deps.db.$transaction(async (tx: PaymentsTransaction) => {
      await tx.$executeRaw`select app.set_worker_context(${organizationId}::uuid, 'payment_webhook')`;
      return work(tx);
    });
  }
}

export type PaymentWebhookHandler = ReturnType<
  typeof createPaymentWebhookHandler
>;
