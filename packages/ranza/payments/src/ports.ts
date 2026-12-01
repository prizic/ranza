import type { PrismaClient } from "@ranza/db";

import type { SecretCipher } from "./cipher";
import type { PaymentGateway } from "./gateway";

/** A transaction that already carries the acting user's request context. */
export type PaymentsTransaction = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

/**
 * What the host provides to take payments (ADR 0006). Nothing is read from the
 * environment: the encryption keys, the provider transports and the clock all
 * arrive here, so a test can run the whole module with none of them real.
 */
export interface PaymentsDeps {
  /** `ranza_app`: not an owner, no BYPASSRLS. */
  readonly db: PrismaClient;
  readonly cipher: SecretCipher;
  readonly gateways: readonly PaymentGateway[];
  /** Told of a failure that is not the person's to fix. */
  readonly report?: (event: string, detail: Record<string, unknown>) => void;
}

/**
 * What the host provides to receive a provider's notifications. `db` is the
 * worker's client (`ranza_worker`): a delivery has no signed-in user, so it
 * runs scoped to the one Organization the gateway belongs to.
 */
export interface PaymentWebhookDeps {
  readonly db: PrismaClient;
  readonly cipher: SecretCipher;
  readonly gateways: readonly PaymentGateway[];
  readonly now?: () => Date;
  readonly report?: (event: string, detail: Record<string, unknown>) => void;
}
