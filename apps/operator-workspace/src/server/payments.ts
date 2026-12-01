import { resolvePaymentsConfiguration } from "@ranza/config";
import { withOrganizationContext } from "@ranza/db";
import type {
  GatewayConfigRow,
  PaymentIntentRow,
  WebhookEventRow,
} from "@ranza/payments";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Online payments, read for the gateway card and the Folio (blueprint 5.9,
 * ADR 0084). Nothing here ever returns a secret: there is none to return.
 */

export interface PaymentAbilities {
  /** May set a gateway up. */
  manage: boolean;
  /** May collect an online payment on a Folio. */
  charge: boolean;
}

const NOBODY: PaymentAbilities = { manage: false, charge: false };

async function asViewer<T>(
  fallback: T,
  read: (userId: string) => Promise<T>,
): Promise<T> {
  const viewer = await currentViewer();
  return viewer ? read(viewer.userId) : fallback;
}

export async function paymentAbilities(
  organizationId: string,
  propertyId: string,
): Promise<PaymentAbilities> {
  const viewer = await currentViewer();
  if (!viewer) return NOBODY;
  const rows = await withOrganizationContext(
    getComposition().db,
    { userId: viewer.userId },
    (tx) =>
      tx.$queryRaw<PaymentAbilities[]>`
        select app.payments_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'payments.manage') as manage,
               app.payments_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'payments.charge') as charge`,
  );
  return rows[0] ?? NOBODY;
}

export const paymentGateways = (
  propertyId: string,
): Promise<GatewayConfigRow[]> =>
  asViewer([], (userId) =>
    getComposition().payments.listGateways(userId, propertyId),
  );

export const paymentWebhookEvents = (
  propertyId: string,
): Promise<WebhookEventRow[]> =>
  asViewer([], (userId) =>
    getComposition().payments.listWebhookEvents(userId, propertyId),
  );

export const folioPaymentIntents = (
  folioId: string,
): Promise<PaymentIntentRow[]> =>
  asViewer([], (userId) =>
    getComposition().payments.listIntents(userId, folioId),
  );

/** Whether this host can encrypt a key at all, so the card can say so before a form fails. */
export function paymentsEncryptionConfigured(): boolean {
  try {
    return resolvePaymentsConfiguration(process.env).currentVersion !== null;
  } catch {
    return false;
  }
}
