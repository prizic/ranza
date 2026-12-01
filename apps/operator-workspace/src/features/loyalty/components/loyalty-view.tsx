"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import type { LedgerEntry, LoyaltyScreen } from "../../../server/loyalty";
import { GuestsSection } from "./guests-section";
import { OffersSection } from "./offers-section";
import { OrdersSection } from "./orders-section";
import { TiersSection } from "./tiers-section";

interface LoyaltyViewProps {
  chosenGuest: {
    guestId: string;
    fullName: string | null;
    balance: number | null;
  } | null;
  currencyHint: string;
  data: LoyaltyScreen;
  ledger: readonly LedgerEntry[];
  /** Which lists the read stopped short of, so they say they are not the whole. */
  capped: { balances: boolean; ledger: boolean; orders: boolean };
  locale: SupportedLocale;
  /** Whether the viewer holds loyalty.manage at this Property. */
  mayManage: boolean;
  propertyId: string;
  query: string;
  route: string;
}

const SECTIONS = ["orders", "guests", "offers", "tiers"] as const;

/**
 * Loyalty and add-ons: the orders waiting for a decision first, because they
 * are what somebody opens this for, then the points, the offers that orders
 * are made against, and the tiers the points reach.
 */
export function LoyaltyView({
  chosenGuest,
  currencyHint,
  data,
  ledger,
  capped,
  locale,
  mayManage,
  propertyId,
  query,
  route,
}: LoyaltyViewProps) {
  const t = useTranslations("loyalty");

  return (
    <div className="flex flex-col gap-8">
      <nav
        aria-label={t("jumpLabel")}
        className="flex flex-wrap gap-x-5 gap-y-1"
      >
        {SECTIONS.map((section) => (
          <Link
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
            href={`#${section}`}
            key={section}
          >
            {t(`sections.${section}`)}
          </Link>
        ))}
      </nav>
      {mayManage ? null : (
        <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
      )}
      <OrdersSection
        locale={locale}
        mayManage={mayManage}
        offers={data.offers}
        orders={data.orders}
        ordersCapped={capped.orders}
        propertyId={propertyId}
      />
      <GuestsSection
        balances={data.balances}
        balancesCapped={capped.balances}
        chosen={chosenGuest}
        ledger={ledger}
        ledgerCapped={capped.ledger}
        locale={locale}
        mayManage={mayManage}
        propertyId={propertyId}
        query={query}
        route={route}
      />
      <OffersSection
        currencyHint={currencyHint}
        locale={locale}
        mayManage={mayManage}
        offers={data.offers}
        propertyId={propertyId}
      />
      <TiersSection
        locale={locale}
        mayManage={mayManage}
        propertyId={propertyId}
        tiers={data.tiers}
      />
    </div>
  );
}
