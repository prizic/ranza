import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Fact, FactList, PageHeader } from "@ranza/ui";
import {
  capabilitiesLabelled,
  modulesLabelled,
} from "../../../../../lib/labels";
import { formatDay } from "../../../../../lib/format";
import { queryString } from "../../../../../lib/search-params";
import { catalogue } from "../../../../../server/catalogue";
import { loadOrganization } from "../../../../../server/operator-reads";
import { mayDoAction } from "../../../../../server/permissions";
import { requireOperator } from "../../../../../server/viewer";
import { OrganizationStatusBadge } from "../../status-badges";
import { StatusControl } from "./status-control";
import { SubscriptionForm } from "./subscription-form";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-9a-f][0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("organizationsTitle") };
}

/**
 * One Organization: its standing, and the two things an operator changes about
 * it — whether it may be used at all, and what it has bought. Everything on the
 * page is a count, a name or a state; nothing of its guests or its staff beyond
 * how many there are (ADR 0070).
 *
 * A control the operator's role may not use is absent, and the page says in one
 * sentence that the role can look and not change.
 */
export default async function OrganizationPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  // A malformed id is a page that does not exist, not a query the database
  // would refuse with an error the operator has to read.
  if (!UUID.test(id)) notFound();

  const t = await getTranslations();
  const viewer = await requireOperator(locale);
  const organization = await loadOrganization(viewer, id);
  const role = viewer.operator.role;
  const mayChangeStatus = mayDoAction(role, "setOrganizationStatus");
  const mayChangeSubscription = mayDoAction(role, "updateSubscription");

  const moduleKeys = [
    ...new Set([
      ...catalogue.modules,
      ...organization.entitlements.map((entry) => entry.moduleKey),
    ]),
  ];
  const capabilityKeys = [
    ...new Set([
      ...catalogue.capabilities,
      ...organization.properties.flatMap((property) =>
        property.capabilities.map((capability) => capability.capabilityKey),
      ),
    ]),
  ];

  return (
    <div className="grid gap-10 pt-6">
      <PageHeader
        aside={<OrganizationStatusBadge status={organization.status} />}
      >
        <h2 className="text-step-2 font-normal">{organization.name}</h2>
        <p className="mt-1 max-w-prose text-muted-foreground">
          {t("organizationSummary")}
        </p>
        <FactList className="pt-5">
          <Fact label={t("factLanguage")}>
            {organization.defaultLocale.toUpperCase()}
          </Fact>
          <Fact label={t("factCreated")}>
            {formatDay(organization.createdAt, locale)}
          </Fact>
          <Fact label={t("factStaff")}>{organization.staffCount}</Fact>
          <Fact label={t("factPendingInvitations")}>
            {organization.pendingInvitations}
          </Fact>
        </FactList>
        <p className="pt-5">
          <Link
            className="text-sm font-medium underline underline-offset-4"
            href={`${localizeHref(locale, "audit")}${queryString({ organization: organization.id })}`}
          >
            {t("viewAuditForOrganization")}
          </Link>
        </p>
      </PageHeader>

      <section aria-labelledby="access" className="grid max-w-prose gap-3">
        <h2 className="text-step-1 font-normal" id="access">
          {t("statusSection")}
        </h2>
        {organization.status === "archived" ? (
          <p className="text-muted-foreground">{t("archivedNote")}</p>
        ) : (
          <>
            {organization.status === "suspended" ? (
              <p className="text-muted-foreground">{t("suspendedNote")}</p>
            ) : null}
            {mayChangeStatus ? (
              <StatusControl
                name={organization.name}
                organizationId={organization.id}
                reasonMax={catalogue.reasonMax}
                reasonMin={catalogue.reasonMin}
                status={organization.status}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("readOnlyRole")}
              </p>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="subscription" className="grid gap-4">
        <h2 className="text-step-1 font-normal" id="subscription">
          {t("subscriptionSection")}
        </h2>
        {mayChangeSubscription ? null : (
          <p className="text-sm text-muted-foreground">{t("readOnlyRole")}</p>
        )}
        <SubscriptionForm
          capabilities={capabilitiesLabelled(locale, capabilityKeys)}
          editable={mayChangeSubscription && organization.status !== "archived"}
          entitlements={organization.entitlements}
          modules={modulesLabelled(locale, moduleKeys)}
          organizationId={organization.id}
          properties={organization.properties}
          reasonMax={catalogue.reasonMax}
          reasonMin={catalogue.reasonMin}
          subscriptionStatus={organization.subscription?.status ?? null}
        />
      </section>
    </div>
  );
}
