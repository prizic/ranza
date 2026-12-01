import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { ChannelsPanel } from "../../../../features/distribution/components/channels-panel";
import { DistributionTabs } from "../../../../features/distribution/components/distribution-tabs";
import { ForecastPanel } from "../../../../features/distribution/components/forecast-panel";
import { PlansPanel } from "../../../../features/distribution/components/plans-panel";
import { RestrictionsPanel } from "../../../../features/distribution/components/restrictions-panel";
import {
  distributionHref,
  readDistributionTab,
} from "../../../../features/distribution/query";
import { gateOf } from "../../../../lib/screens";
import { propertyCurrency } from "../../../../server/accounting";
import {
  distributionAbilities,
  distributionChannels,
  distributionForecast,
  distributionPlans,
  distributionRestrictions,
  distributionRules,
  pricedUnitTypes,
  propertyToday,
} from "../../../../server/distribution";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

const SEGMENT = "distribution";

/**
 * Distribution (blueprint 5.16, ADR 0084): rate plans and seasonal rules with a
 * live quote, restrictions, channel connections and sync, and the 30, 60 and 90
 * day revenue forecast of one Property.
 *
 * Nothing is filtered again here: the permission, the reach and the capability
 * are asked by the read policies inside each read, and a command asks again
 * before it writes. `abilities` only decides which buttons are offered.
 */
export default async function DistributionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const raw = await searchParams;
  const gate = gateOf(SEGMENT);
  const route = localizeHref(locale, SEGMENT);
  const properties = await screenProperties(gate);
  const property = await frontDeskProperty(properties, raw, route);

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(
          gate,
          typeof raw.property === "string" ? raw.property : undefined,
        )}
        locale={locale}
      />
    );
  }

  const tab = readDistributionTab(raw);
  const propertyId = property.propertyId;
  const abilities = await distributionAbilities(
    property.organizationId,
    propertyId,
  );

  const header = (
    <>
      <p className="text-sm text-muted-foreground">
        {property.organizationName} · {property.propertyName}
      </p>
      <div className="mt-4">
        <DistributionTabs
          current={tab}
          hrefs={{
            plans: distributionHref(route, propertyId, "plans"),
            restrictions: distributionHref(route, propertyId, "restrictions"),
            channels: distributionHref(route, propertyId, "channels"),
            forecast: distributionHref(route, propertyId, "forecast"),
          }}
        />
      </div>
    </>
  );

  if (tab === "restrictions") {
    const [plans, restrictions] = await Promise.all([
      distributionPlans(propertyId),
      distributionRestrictions(propertyId),
    ]);
    return (
      <>
        {header}
        <RestrictionsPanel
          locale={locale}
          mayManage={abilities.manage}
          plans={plans}
          propertyId={propertyId}
          restrictions={restrictions}
        />
      </>
    );
  }

  if (tab === "channels") {
    const [plans, channels, currency] = await Promise.all([
      distributionPlans(propertyId),
      distributionChannels(propertyId),
      propertyCurrency(propertyId),
    ]);
    return (
      <>
        {header}
        <ChannelsPanel
          connections={channels.connections}
          currency={currency}
          imports={channels.imports}
          locale={locale}
          mayManage={abilities.channels}
          plans={plans}
          propertyId={propertyId}
          syncLogs={channels.syncLogs}
        />
      </>
    );
  }

  if (tab === "forecast") {
    const today = await propertyToday(propertyId);
    const rows = await distributionForecast(propertyId, today);
    return (
      <>
        {header}
        <ForecastPanel from={today} locale={locale} rows={rows} />
      </>
    );
  }

  const [plans, rules, currency, unitTypes, today] = await Promise.all([
    distributionPlans(propertyId),
    distributionRules(propertyId),
    propertyCurrency(propertyId),
    pricedUnitTypes(propertyId),
    propertyToday(propertyId),
  ]);
  return (
    <>
      {header}
      <PlansPanel
        currency={currency}
        locale={locale}
        mayManage={abilities.manage}
        plans={plans}
        propertyId={propertyId}
        rules={rules}
        today={today}
        unitTypes={unitTypes}
      />
    </>
  );
}
