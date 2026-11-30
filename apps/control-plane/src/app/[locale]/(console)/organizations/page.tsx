import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  buttonVariants,
  Button,
  Input,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import type { OrganizationStatus } from "@ranza/control-plane";
import { capabilitiesLabelled, modulesLabelled } from "../../../../lib/labels";
import { formatDay } from "../../../../lib/format";
import { first, pageOf, queryString } from "../../../../lib/search-params";
import { catalogue } from "../../../../server/catalogue";
import { loadOrganizations } from "../../../../server/operator-reads";
import { mayDoAction } from "../../../../server/permissions";
import { requireOperator } from "../../../../server/viewer";
import { Pagination } from "../pagination";
import {
  OrganizationStatusBadge,
  SubscriptionStatusBadge,
} from "../status-badges";
import { CreateOrganizationDialog } from "./create-organization-dialog";

const PAGE_SIZE = 25;
const STATUSES: readonly OrganizationStatus[] = [
  "active",
  "pending",
  "suspended",
  "archived",
];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("organizationsTitle") };
}

/**
 * Every Organization, searched by name and filtered by status, as an address:
 * the filters live in the query so a view can be shared, reloaded and walked
 * back to. The status filter is a row of links rather than a dropdown, because
 * with four states the choices are better seen than hidden.
 */
export default async function OrganizationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireOperator(locale);
  const query = await searchParams;
  const search = first(query.q)?.trim() || undefined;
  const status = STATUSES.find(
    (candidate) => candidate === first(query.status),
  );
  const page = pageOf(query.page);

  const { organizations, total } = await loadOrganizations(viewer, {
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const base = localizeHref(locale, "organizations");
  const filtered = Boolean(search || status);
  const here = queryString({
    q: search,
    status,
    page: page > 1 ? page : undefined,
  });

  return (
    <div className="grid gap-6 pt-6">
      <PageHeader
        aside={
          mayDoAction(viewer.operator.role, "createOrganization") ? (
            <CreateOrganizationDialog
              catalogue={{
                modules: modulesLabelled(locale, catalogue.modules),
                capabilities: capabilitiesLabelled(
                  locale,
                  catalogue.capabilities,
                ),
                defaultModules: [...catalogue.defaultModules],
                defaultCapabilities: [...catalogue.defaultCapabilities],
                reasonMin: catalogue.reasonMin,
                reasonMax: catalogue.reasonMax,
              }}
              locale={locale}
            />
          ) : undefined
        }
      >
        <p className="max-w-prose text-muted-foreground">
          {t("organizationsSummary")}
        </p>
      </PageHeader>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <form
          action={base}
          className="flex flex-wrap items-center gap-2"
          role="search"
        >
          <Input
            aria-label={t("searchOrganizations")}
            className="w-64"
            defaultValue={search}
            name="q"
            placeholder={t("searchOrganizations")}
            type="search"
          />
          {status ? <input name="status" type="hidden" value={status} /> : null}
          <Button type="submit" variant="outline">
            {t("apply")}
          </Button>
        </form>

        <nav aria-label={t("statusFilter")} className="flex flex-wrap gap-2">
          <Link
            aria-current={status ? undefined : "true"}
            className={buttonVariants({
              size: "sm",
              variant: status ? "ghost" : "secondary",
            })}
            href={`${base}${queryString({ q: search })}`}
          >
            {t("anyStatus")}
          </Link>
          {STATUSES.map((candidate) => (
            <Link
              aria-current={status === candidate ? "true" : undefined}
              className={buttonVariants({
                size: "sm",
                variant: status === candidate ? "secondary" : "ghost",
              })}
              href={`${base}${queryString({ q: search, status: candidate })}`}
              key={candidate}
            >
              {t(`organizationStatus.${candidate}`)}
            </Link>
          ))}
        </nav>
      </div>

      {organizations.length === 0 ? (
        <div className="grid justify-items-start gap-3 py-8">
          <p className="text-muted-foreground">
            {filtered ? t("noMatchingOrganizations") : t("noOrganizations")}
          </p>
          {filtered ? (
            <Link
              className={buttonVariants({ size: "sm", variant: "outline" })}
              href={base}
            >
              {t("clearFilters")}
            </Link>
          ) : null}
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colName")}</TableHead>
              <TableHead>{t("colStatus")}</TableHead>
              <TableHead className="text-end">{t("colProperties")}</TableHead>
              <TableHead className="text-end">{t("colStaff")}</TableHead>
              <TableHead>{t("colSubscription")}</TableHead>
              <TableHead>{t("colCreated")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {organizations.map((organization) => (
              <TableRow key={organization.id}>
                <TableCell className="font-medium">
                  <Link
                    className="underline-offset-4 hover:underline"
                    href={`${base}/${organization.id}${queryString({ from: here ? here.slice(1) : undefined })}`}
                  >
                    {organization.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <OrganizationStatusBadge status={organization.status} />
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {organization.propertyCount}
                </TableCell>
                <TableCell className="text-end tabular-nums">
                  {organization.staffCount}
                </TableCell>
                <TableCell>
                  {organization.subscriptionStatus ? (
                    <SubscriptionStatusBadge
                      status={organization.subscriptionStatus}
                    />
                  ) : (
                    <span className="text-muted-foreground">
                      {t("noSubscription")}
                    </span>
                  )}
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatDay(organization.createdAt, locale)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Pagination
        hrefFor={(target) =>
          `${base}${queryString({ q: search, status, page: target > 1 ? target : undefined })}`
        }
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
      />
    </div>
  );
}
