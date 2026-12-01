import { SavedViewsBar } from "../../../../features/command-palette/saved-views-bar";
import { savedViews } from "../../../../server/saved-views";
import { notFound, redirect } from "next/navigation";
import {
  formatMoney,
  isSupportedLocale,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import type { OverdueResident } from "@ranza/payment-plans";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FoliosTable } from "../../../../features/finance/components/folios-table";
import { OnlinePayments } from "../../../../features/payments/components/online-payments";
import { FolioPanel } from "../../../../features/finance/components/folio-panel";
import {
  AUDIT_READ_PERMISSION,
  folio,
  folioPage,
  overdueStanding,
  permittedProperties,
  POST_CHARGE_PERMISSION,
  POST_PAYMENT_PERMISSION,
  requireViewer,
  reservations,
  REVERSE_CHARGE_PERMISSION,
  REVERSE_PAYMENT_PERMISSION,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { gateOf } from "../../../../lib/screens";
import { ScreenDenied, ScreenRefusal } from "../screen-denied";
import { frontDeskProperty, withProperty } from "../../../../server/front-desk";
import { mayIssueFiscalDocument } from "../../../../server/turkey-pack-data";
import { FolioTabs } from "../../../../features/finance/components/folio-tabs";
import { FOLIO_TABS, parseFolioTab } from "../../../../features/finance/derive";
import { typedBalance } from "../../../../lib/amount";
import { owedAcrossFolios, owedOnFolio } from "../../../../lib/owed";
import {
  folioPaymentIntents,
  paymentAbilities,
  paymentGateways,
} from "../../../../server/payments";
import { FolioNotFound } from "../../../../features/finance/components/folio-not-found";
import { OverdueResidents } from "../../../../features/finance/components/overdue-residents";
import { ShiftPanel } from "../../../../features/finance/components/shift-panel";
import {
  chargeItemsAt,
  currencyOfProperty,
  depositOfStay,
  shiftsAt,
  stayFolios,
  taxRulesAt,
} from "../../../../server/billing-reads";

/**
 * Finance: what each Stay at a Property has accrued, and the charges on one.
 *
 * One route with two states rather than two routes, because the second is the
 * first with a row chosen — `?folio=` reads the same way `?property=` already
 * does, and both survive being bookmarked or sent to a colleague. Arrivals and
 * departures are two routes because they are two jobs; this is one job at two
 * depths.
 *
 * Neither list is filtered again here. The policies and the capability gate
 * decided both, and a second application-side check would be the weaker of the
 * two while inviting somebody to trust it instead of the database.
 */
export default async function FinancePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    folio?: string;
    property?: string;
    show?: string;
    online?: string;
  }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const t = await getTranslations();
  const search = await searchParams;
  const properties = await screenProperties(gateOf("finance"));
  const property = await frontDeskProperty(
    properties,
    search,
    localizeHref(locale, "finance"),
  );

  if (!property) {
    // A role without the permission is told so; every other reason a Property
    // does not open answers alike, so a forged `?property=` and a switched-off
    // one cannot be told apart (FO-S9-01).
    const denial = await whyDenied(
      gateOf("finance"),
      (await searchParams).property,
    );
    if (denial.reason === "no_permission") {
      return <ScreenDenied denial={denial} locale={locale} />;
    }
    return (
      <ScreenRefusal
        description={t("noFinanceDescription")}
        locale={locale}
        title={t("noFinanceTitle")}
      />
    );
  }

  // A `?folio=` the viewer cannot reach comes back null, exactly as one that
  // never existed does, and both fall through to the list with one notice that
  // does not tell them apart. What a viewer cannot see should not be
  // distinguishable from what is not there.
  const selected = search.folio ? await folio(search.folio) : null;
  // The page names one Property and the switcher shows it, so a folio of
  // another is not drawn under this one's name (audit 2026-11-07, D-10): where
  // the viewer reaches Finance at the folio's own Property the link is followed
  // there, and where they do not it reads as a folio that is not there.
  const folioProperty = selected
    ? properties.find(
        (candidate) => candidate.propertyId === selected.propertyId,
      )
    : undefined;
  if (folioProperty && folioProperty.propertyId !== property.propertyId) {
    redirect(
      withProperty(
        localizeHref(locale, "finance"),
        search,
        folioProperty.propertyId,
      ),
    );
  }
  if (selected && folioProperty) {
    // Asked about the Folio's own Property, as the insert policy asks it.
    const [canCharge, canReverseCharge, canPayment, canReversePayment] =
      await Promise.all([
        permittedProperties(POST_CHARGE_PERMISSION),
        permittedProperties(REVERSE_CHARGE_PERMISSION),
        permittedProperties(POST_PAYMENT_PERMISSION),
        permittedProperties(REVERSE_PAYMENT_PERMISSION),
      ]);
    const mayPostCharge = canCharge.some(
      (reachable) => reachable.propertyId === selected.propertyId,
    );
    const mayReverseCharge = canReverseCharge.some(
      (reachable) => reachable.propertyId === selected.propertyId,
    );
    const mayPostPayment = canPayment.some(
      (reachable) => reachable.propertyId === selected.propertyId,
    );
    const mayReversePayment = canReversePayment.some(
      (reachable) => reachable.propertyId === selected.propertyId,
    );
    // The folio's own history, where the Audit log narrows to it: offered to a
    // viewer who may read the log at its Property and to nobody else.
    const mayReadHistory = (
      await permittedProperties(AUDIT_READ_PERMISSION)
    ).some((reachable) => reachable.propertyId === selected.propertyId);
    const mayManage = (await permittedProperties("finance.manage_folio")).some(
      (reachable) => reachable.propertyId === selected.propertyId,
    );
    const [siblings, items, rules, deposit] = await Promise.all([
      stayFolios(selected.stayId),
      chargeItemsAt(selected.propertyId),
      taxRulesAt(selected.propertyId),
      depositOfStay(selected.stayId),
    ]);
    const mayOpenReservation = (
      await screenProperties(gateOf("reservations"))
    ).some((reachable) => reachable.propertyId === selected.propertyId);
    // The fiscal document of this Folio, issued from the Turkey pack's screen:
    // offered only where the pack is on at the Property and the role may issue.
    const mayIssueFiscal =
      (await screenProperties(gateOf("compliance"))).some(
        (reachable) => reachable.propertyId === selected.propertyId,
      ) && (await mayIssueFiscalDocument(selected.propertyId));
    const mayOpenDepartures = (
      await screenProperties(gateOf("departures"))
    ).some((reachable) => reachable.propertyId === selected.propertyId);
    // Asking for money online is its own permission and its own capability; the
    // section is absent, not disabled, where either is missing (ADR 0084).
    const payments = await paymentAbilities(
      property.organizationId,
      selected.propertyId,
    );
    const onlinePayments = payments.charge ? (
      <OnlinePayments
        banner={
          search.online === "paid" || search.online === "cancelled"
            ? search.online
            : null
        }
        closed={selected.status !== "open"}
        currency={selected.currency}
        defaultAmount={
          owedOnFolio(selected).totalMinor > 0
            ? typedBalance(
                owedOnFolio(selected).totalMinor,
                selected.currency,
                locale,
              )
            : ""
        }
        folioId={selected.folioId}
        gateways={await paymentGateways(selected.propertyId)}
        intents={await folioPaymentIntents(selected.folioId)}
        locale={locale}
        propertyId={selected.propertyId}
      />
    ) : null;
    return (
      <>
        <p className="text-sm text-muted-foreground">{property.propertyName}</p>
        <FolioPanel
          auditHref={
            mayReadHistory
              ? `${localizeHref(locale, "audit-log")}?${new URLSearchParams({ property: selected.propertyId, subject: selected.folioId })}`
              : null
          }
          departuresHref={
            mayOpenDepartures
              ? `${localizeHref(locale, "departures")}?property=${selected.propertyId}`
              : null
          }
          billing={{
            items,
            rules,
            siblings,
            deposit,
            switchBaseHref: `${localizeHref(locale, "finance")}?property=${selected.propertyId}`,
            invoiceHref: mayIssueFiscal
              ? `${localizeHref(locale, "compliance")}?${new URLSearchParams({ property: selected.propertyId, tab: "gib", folio: selected.folioId })}`
              : null,
            receiptHref:
              mayManage || mayPostPayment
                ? `${localizeHref(locale, "finance")}/${selected.folioId}/receipt?property=${selected.propertyId}`
                : null,
            mayAdjust: mayReverseCharge,
            mayRefund: mayReversePayment,
            mayManage,
            mayRecordDeposit: mayPostPayment,
          }}
          folio={selected}
          locale={locale}
          mayOpenReservation={mayOpenReservation}
          mayPostCharge={mayPostCharge}
          mayPostPayment={mayPostPayment}
          mayReverse={mayReverseCharge}
          mayReverseCharge={mayReverseCharge}
          mayReversePayment={mayReversePayment}
          propertyId={selected.propertyId}
          timeZone={folioProperty.timezone}
        />
        {onlinePayments}
      </>
    );
  }

  const financeHref = `${localizeHref(locale, "finance")}?property=${property.propertyId}`;
  // Today's overdue figure opens here: the Residents it counts, not Folios.
  if (search.show === "overdue") {
    const { currency, residents } = await overdueStanding(property.propertyId);
    const bookingHrefs = await overdueBookingHrefs(
      locale,
      property.propertyId,
      residents,
    );
    return (
      <>
        <p className="text-sm text-muted-foreground">
          {t("foliosAt")} {property.propertyName}
        </p>
        <OverdueResidents
          allHref={financeHref}
          bookingHrefs={bookingHrefs}
          currency={currency}
          locale={locale}
          residents={residents}
        />
      </>
    );
  }
  const tab = parseFolioTab(search.show);
  const { folios: shown, total } = await folioPage(property.propertyId, tab);
  // The one figure for what Guests owe (`owedAcrossFolios`), the same Today
  // shows for the open Folios, over the rows this tab lists (FINANCE-01).
  const [owed] = owedAcrossFolios(shown);
  const tabHrefs = Object.fromEntries(
    FOLIO_TABS.map((candidate) => [
      candidate,
      candidate === "all" ? financeHref : `${financeHref}&show=${candidate}`,
    ]),
  ) as Record<(typeof FOLIO_TABS)[number], string>;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t("foliosAt")} {property.propertyName}
      </p>
      {search.folio ? <FolioNotFound /> : null}
      <div className="mt-4">
        <SavedViewsBar
          locale={locale}
          propertyId={property.propertyId}
          screen="finance"
          views={await savedViews(property.propertyId, "finance")}
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <FolioTabs current={tab} hrefs={tabHrefs} />
        {owed ? (
          <p
            className="text-sm text-muted-foreground tabular-nums"
            data-testid="owing-summary"
          >
            {t(
              owed.atCheckOutMinor > 0
                ? "finance.owingSummaryLater"
                : "finance.owingSummary",
              {
                count: owed.folios,
                amount: formatMoney(owed.totalMinor, owed.currency, locale),
                now: formatMoney(owed.nowMinor, owed.currency, locale),
                later: formatMoney(owed.atCheckOutMinor, owed.currency, locale),
              },
            )}
          </p>
        ) : null}
      </div>
      {await shiftSection(locale, property.propertyId, property.timezone)}
      <FoliosTable
        allHref={financeHref}
        folioHref={tabHrefs[tab]}
        folios={shown}
        locale={locale}
        tab={tab}
        total={total}
      />
    </>
  );
}

/**
 * Where each overdue Resident's booking opens: only for a viewer who reaches
 * Reservations at this Property, and only for a booking on the list its drawer
 * opens from, which a Resident who has left is not — so the list decides,
 * rather than a second copy of its rule.
 */
async function overdueBookingHrefs(
  locale: SupportedLocale,
  propertyId: string,
  residents: readonly OverdueResident[],
): Promise<Record<string, string>> {
  if (residents.length === 0) return {};
  const reachesReservations = (
    await screenProperties(gateOf("reservations"))
  ).some((reachable) => reachable.propertyId === propertyId);
  if (!reachesReservations) return {};
  const onTheList = new Set(
    (await reservations(propertyId)).map((row) => row.reservationId),
  );
  const listHref = `${localizeHref(locale, "reservations")}?property=${propertyId}`;
  return Object.fromEntries(
    residents
      .filter((resident) => onTheList.has(resident.reservationId))
      .map((resident) => [
        resident.reservationId,
        `${listHref}&open=${resident.reservationId}`,
      ]),
  );
}

/**
 * The viewer's drawer, for a viewer who takes payments here: a cashier's own
 * shift, or everybody's where they manage Folios. Nothing for a role that
 * takes no money (ADR 0072).
 */
async function shiftSection(
  locale: SupportedLocale,
  propertyId: string,
  timeZone: string,
) {
  const mayTakeCash = (await permittedProperties(POST_PAYMENT_PERMISSION)).some(
    (reachable) => reachable.propertyId === propertyId,
  );
  if (!mayTakeCash) return null;
  const manages = (await permittedProperties("finance.manage_folio")).some(
    (reachable) => reachable.propertyId === propertyId,
  );
  const [currency, shifts] = await Promise.all([
    currencyOfProperty(propertyId),
    shiftsAt(propertyId, manages),
  ]);
  if (!currency) return null;
  return (
    <div className="mt-6 mb-8">
      <ShiftPanel
        all={manages}
        currency={currency}
        locale={locale}
        propertyId={propertyId}
        shifts={shifts}
        timeZone={timeZone}
      />
    </div>
  );
}
