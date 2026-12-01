import type {
  GuestBalance,
  LedgerEntry,
  Offer,
  Order,
  Tier,
} from "@ranza/loyalty";
export type {
  EntryKind,
  GuestBalance,
  LedgerEntry,
  Offer,
  OfferCategory,
  Order,
  OrderDecision,
  OrderStatus,
  Tier,
} from "@ranza/loyalty";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Loyalty, read for its screen (blueprint 5.12 and 5.18, ADR 0085).
 *
 * The same funnel as every read here (ADR 0007): the acting user's context, and
 * the policies decide what comes back. A viewer who may not read something gets
 * an empty answer and never rows narrowed by a second check.
 */

export interface LoyaltyScreen {
  tiers: Tier[];
  balances: GuestBalance[];
  offers: Offer[];
  orders: Order[];
}

export const BALANCES_PAGE_SIZE = 25;
export const ORDERS_PAGE_SIZE = 50;
export const LEDGER_PAGE_SIZE = 25;

const EMPTY: LoyaltyScreen = {
  tiers: [],
  balances: [],
  offers: [],
  orders: [],
};

export async function loyaltyScreen(
  organizationId: string,
  guestSearch: string | null,
): Promise<LoyaltyScreen> {
  const viewer = await currentViewer();
  if (!viewer) return EMPTY;
  const { loyalty } = getComposition();
  const [tiers, balances, offers, orders] = await Promise.all([
    loyalty.tiers(viewer.userId, organizationId),
    loyalty.balances(
      viewer.userId,
      organizationId,
      guestSearch,
      BALANCES_PAGE_SIZE,
    ),
    loyalty.offers(viewer.userId, organizationId),
    loyalty.orders(viewer.userId, organizationId, ORDERS_PAGE_SIZE),
  ]);
  return { tiers, balances, offers, orders };
}

export async function guestLedger(guestId: string): Promise<LedgerEntry[]> {
  const viewer = await currentViewer();
  return viewer
    ? getComposition().loyalty.ledger(viewer.userId, guestId, LEDGER_PAGE_SIZE)
    : [];
}
