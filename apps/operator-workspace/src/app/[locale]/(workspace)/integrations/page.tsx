import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { ScreenDenied } from "../screen-denied";
import { IntegrationsView } from "../../../../features/integrations/components/integrations-view";
import { apiKeys as readApiKeys } from "../../../../server/api-keys";
import { frontDeskProperty } from "../../../../server/front-desk";
import { undeliveredMessages } from "../../../../server/notification-queue";
import {
  INTEGRATIONS_PAGE_SIZE,
  permittedProperties,
  propertyIntegrations,
  requireViewer,
  screenProperties,
  whyDenied,
  type FailureView,
} from "../../../../server/viewer";

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An endpoint to narrow the failures to; anything that is not an id is no narrowing. */
function endpointOf(value: string | undefined): string | null {
  return value !== undefined && UUID.test(value) ? value.toLowerCase() : null;
}

function pageNumber(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export default async function IntegrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    property?: string;
    view?: string | string[];
    page?: string | string[];
    endpoint?: string | string[];
  }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const search = await searchParams;
  // One gate for the rail and for this page: the Integrations capability at the
  // Property, and a permission to see or to manage them (lib/screens.ts).
  const properties = await screenProperties(gateOf("integrations"));
  const [managing, issuingKeys] = await Promise.all([
    permittedProperties("integrations.manage"),
    permittedProperties("api_keys.manage"),
  ]);
  const property = await frontDeskProperty(
    properties,
    search,
    localizeHref(locale, "integrations"),
  );

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf("integrations"), search.property)}
        locale={locale}
      />
    );
  }

  const view: FailureView = one(search.view) === "closed" ? "closed" : "open";
  const requestedPage = pageNumber(one(search.page));
  const endpointId = endpointOf(one(search.endpoint));
  let data = await propertyIntegrations(
    property.organizationId,
    property.propertyId,
    view,
    requestedPage,
    endpointId,
  );
  const lastPage = Math.max(
    1,
    Math.ceil(data.failures.total / INTEGRATIONS_PAGE_SIZE),
  );
  // A bookmarked page that no longer exists (failures were closed since) is the
  // last one there is, not an empty list that claims there is nothing.
  if (requestedPage > lastPage) {
    data = await propertyIntegrations(
      property.organizationId,
      property.propertyId,
      view,
      lastPage,
      endpointId,
    );
  }

  // Keys belong to the Organization; the section is for someone who may issue
  // them at this Property, and is not drawn at all for anybody else.
  const mayIssueKeys = issuingKeys.some(
    (permittedProperty) => permittedProperty.propertyId === property.propertyId,
  );
  const keys = mayIssueKeys ? await readApiKeys(property.organizationId) : null;

  // The queue's own policy is the gate (integrations.view at the Organization);
  // the screen's gate has already said the viewer may see integrations here.
  const undelivered = await undeliveredMessages(property.organizationId);
  const mayActOnFailures = managing.some(
    (permittedProperty) => permittedProperty.propertyId === property.propertyId,
  );

  const base = `${localizeHref(locale, "integrations")}?property=${property.propertyId}`;
  const narrowing = endpointId ? `&endpoint=${endpointId}` : "";

  return (
    <IntegrationsView
      apiKeys={keys ? { keys, timeZone: property.timezone } : null}
      undelivered={{
        messages: undelivered,
        mayRetry: mayActOnFailures,
        timeZone: property.timezone,
      }}
      endpoints={data.endpoints}
      failures={data.failures}
      endpointId={endpointId}
      hrefs={{
        open: `${base}${narrowing}`,
        closed: `${base}&view=closed${narrowing}`,
      }}
      hrefsToAll={{ open: base, closed: `${base}&view=closed` }}
      locale={locale}
      mayActOnFailures={mayActOnFailures}
      openTotal={data.openTotal}
      page={Math.min(requestedPage, lastPage)}
      pageSize={INTEGRATIONS_PAGE_SIZE}
      propertyId={property.propertyId}
      properties={properties
        .filter((one) => one.organizationId === property.organizationId)
        .map(({ propertyId, propertyName }) => ({ propertyId, propertyName }))}
      view={view}
      viewerId={data.viewerId}
    />
  );
}
