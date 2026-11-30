import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { ScreenDenied } from "../screen-denied";
import {
  ComplianceView,
  type ComplianceTab,
} from "../../../../features/turkey-pack/components/compliance-view";
import { frontDeskProperty } from "../../../../server/front-desk";
import { complianceViewData } from "../../../../server/turkey-pack-data";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";

export default async function CompliancePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ property?: string; tab?: string; folio?: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const search = await searchParams;
  const properties = await screenProperties(gateOf("compliance"));
  const property = await frontDeskProperty(
    properties,
    search,
    localizeHref(locale, "compliance"),
  );
  const data = property
    ? await complianceViewData(property.propertyId, { folio: search.folio })
    : null;

  if (!property || !data) {
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf("compliance"), search.property)}
        locale={locale}
      />
    );
  }

  return (
    <ComplianceView
      data={data}
      initialTab={openingTab(search.tab, search.folio, data)}
      locale={locale}
    />
  );
}

const TABS: readonly ComplianceTab[] = ["kbs", "gib", "kvkk"];

/**
 * Where a link opens: the tab it names, else the invoice a Folio asked for,
 * else the first tab this viewer's role has any of.
 */
function openingTab(
  tab: string | undefined,
  folio: string | undefined,
  data: NonNullable<Awaited<ReturnType<typeof complianceViewData>>>,
): ComplianceTab {
  const available = TABS.filter((one) => data[one] !== null);
  const named = available.find((one) => one === tab);
  if (named) return named;
  if (folio && data.gib) return "gib";
  return available[0] ?? "kbs";
}
