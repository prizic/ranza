import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { AccountRow } from "@ranza/crm";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import type { AccountDetail, CrmReach } from "../../../server/crm";
import { crmHref } from "../query";
import { percentLabel } from "../percent";
import { AccountDialog } from "./account-dialog";
import { AccountDetailView } from "./account-detail";

/**
 * Corporate, agency, university and partner accounts: who the Organization
 * does business with as a party rather than a person, with the terms agreed.
 *
 * Accounts belong to the Organization, so a viewer who reaches only some of its
 * Properties is told that, in place of a list that would read as "none".
 */
export async function AccountsPanel({
  accounts,
  currencyHint,
  detail,
  guestMatches,
  guestQuery,
  locale,
  openAccount,
  organizationId,
  organization,
  propertyId,
  route,
  wholeOrganization,
}: {
  accounts: readonly AccountRow[];
  currencyHint: string;
  detail: AccountDetail | null;
  guestMatches: readonly {
    guestId: string;
    fullName: string;
    anonymized: boolean;
  }[];
  guestQuery: string;
  locale: SupportedLocale;
  openAccount: AccountRow | null;
  organizationId: string;
  organization: CrmReach;
  propertyId: string;
  route: string;
  wholeOrganization: boolean;
}) {
  const t = await getTranslations("crm");

  if (!organization.view) {
    return (
      <div className="mt-6">
        <EmptyState
          description={
            wholeOrganization
              ? t("accounts.noAccessDescription")
              : t("accounts.wholeOrganizationDescription")
          }
          title={
            wholeOrganization
              ? t("accounts.noAccessTitle")
              : t("accounts.wholeOrganizationTitle")
          }
        />
      </div>
    );
  }

  if (openAccount) {
    return (
      <AccountDetailView
        account={openAccount}
        currencyHint={currencyHint}
        detail={detail ?? { guests: [], production: [], interactions: [] }}
        guestMatches={guestMatches}
        guestQuery={guestQuery}
        locale={locale}
        mayManage={organization.manage}
        organizationId={organizationId}
        propertyId={propertyId}
        route={route}
      />
    );
  }

  return (
    <section aria-labelledby="crm-accounts" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="crm-accounts">
            {t("accounts.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("accounts.count", { count: accounts.length })}
          </p>
        </div>
        {organization.manage ? (
          <AccountDialog
            currencyHint={currencyHint}
            locale={locale}
            organizationId={organizationId}
          />
        ) : null}
      </div>

      {accounts.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            description={
              organization.manage
                ? t("accounts.emptyDescription")
                : t("accounts.emptyReadOnlyDescription")
            }
            title={t("accounts.emptyTitle")}
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("accounts.columns.name")}</TableHead>
                <TableHead>{t("accounts.columns.type")}</TableHead>
                <TableHead>{t("accounts.columns.contact")}</TableHead>
                <TableHead className="text-end">
                  {t("accounts.columns.discount")}
                </TableHead>
                <TableHead className="text-end">
                  {t("accounts.columns.creditLimit")}
                </TableHead>
                <TableHead className="text-end">
                  {t("accounts.columns.guests")}
                </TableHead>
                <TableHead>{t("accounts.columns.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell className="font-medium">
                    <Link
                      className="underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      href={crmHref(route, propertyId, { account: account.id })}
                      prefetch={false}
                    >
                      {account.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {t(`account.types.${account.accountType}`)}
                  </TableCell>
                  <TableCell>
                    {account.contactName ?? account.contactEmail ?? "—"}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {percentLabel(account.negotiatedDiscountBps)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {account.creditLimitMinor && account.currency
                      ? formatMoney(
                          Number(account.creditLimitMinor),
                          account.currency,
                          locale,
                        )
                      : "—"}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {account.guestCount}
                  </TableCell>
                  <TableCell>
                    {t(`account.statuses.${account.status}`)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
