import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { AccountRow } from "@ranza/crm";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { linkGuest, unlinkGuest } from "../../../server/crm-actions";
import type { AccountDetail } from "../../../server/crm";
import { percentLabel } from "../percent";
import { AccountDialog } from "./account-dialog";
import { CrmActionButton } from "./crm-action-button";
import { InteractionDialog } from "./interaction-dialog";

/**
 * One account: who it is, what it has earned, who travels for it and what has
 * been said to it.
 *
 * What it has earned is the stays of its Guests and of the group bookings
 * linked to it, each counted once. The billed amount is read only for a role
 * that manages Folios; for any other the column says so and shows no figure,
 * because an amount hidden by the screen would still have been read.
 */
export async function AccountDetailView({
  account,
  currencyHint,
  detail,
  guestMatches,
  guestQuery,
  locale,
  mayManage,
  organizationId,
  propertyId,
  route,
}: {
  account: AccountRow;
  currencyHint: string;
  detail: AccountDetail;
  guestMatches: readonly {
    guestId: string;
    fullName: string;
    anonymized: boolean;
  }[];
  guestQuery: string;
  locale: SupportedLocale;
  mayManage: boolean;
  organizationId: string;
  propertyId: string;
  route: string;
}) {
  const t = await getTranslations("crm");
  const linked = new Set(detail.guests.map((guest) => guest.guestId));
  const candidates = guestMatches.filter(
    (match) => !match.anonymized && !linked.has(match.guestId),
  );

  return (
    <section aria-labelledby="crm-account" className="mt-6">
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-step-2 font-semibold" id="crm-account">
            {account.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(`account.types.${account.accountType}`)} ·{" "}
            {t(`account.statuses.${account.status}`)}
          </p>
        </div>
        {mayManage ? (
          <div className="flex flex-wrap gap-2">
            <InteractionDialog accountId={account.id} locale={locale} />
            <AccountDialog
              account={account}
              currencyHint={currencyHint}
              locale={locale}
              organizationId={organizationId}
            />
          </div>
        ) : null}
      </div>

      <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {(
          [
            ["contactName", account.contactName],
            ["contactEmail", account.contactEmail],
            ["contactPhone", account.contactPhone],
            ["taxId", account.taxId],
            ["billingAddress", account.billingAddress],
          ] as const
        ).map(([key, value]) => (
          <div key={key}>
            <dt className="text-muted-foreground">{t(`account.${key}`)}</dt>
            <dd className="break-words">{value ?? "—"}</dd>
          </div>
        ))}
        <div>
          <dt className="text-muted-foreground">{t("account.discount")}</dt>
          <dd className="tabular-nums">
            {percentLabel(account.negotiatedDiscountBps)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t("account.creditLimit")}</dt>
          <dd className="tabular-nums">
            {account.creditLimitMinor && account.currency
              ? formatMoney(
                  Number(account.creditLimitMinor),
                  account.currency,
                  locale,
                )
              : "—"}
          </dd>
        </div>
      </dl>

      <h3 className="mt-8 text-step-0 font-semibold">
        {t("account.productionHeading")}
      </h3>
      {detail.production.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("account.productionEmpty")}
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("account.currency")}</TableHead>
                <TableHead className="text-end">{t("account.stays")}</TableHead>
                <TableHead className="text-end">
                  {t("account.roomNights")}
                </TableHead>
                <TableHead className="text-end">
                  {t("account.billed")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.production.map((row) => (
                <TableRow key={row.currency}>
                  <TableCell>{row.currency || "—"}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {row.stays}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {row.roomNights}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {row.billedMinor !== null && row.currency
                      ? formatMoney(
                          Number(row.billedMinor),
                          row.currency,
                          locale,
                        )
                      : t("account.billedHidden")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <h3 className="mt-8 text-step-0 font-semibold">
        {t("account.guestsHeading")}
      </h3>
      {detail.guests.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {t("account.guestsEmpty")}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {detail.guests.map((guest) => (
            <li
              className="flex flex-wrap items-center justify-between gap-2 py-2"
              key={guest.guestId}
            >
              <div>
                <Link
                  className="font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  href={`/${locale}/guests/${guest.guestId}?property=${propertyId}`}
                  prefetch={false}
                >
                  {guest.fullName ?? t("account.guestHidden")}
                </Link>
                {guest.roleLabel ? (
                  <span className="text-sm text-muted-foreground">
                    {" "}
                    · {guest.roleLabel}
                  </span>
                ) : null}
              </div>
              {mayManage ? (
                <CrmActionButton
                  action={unlinkGuest}
                  hidden={{ account: account.id, guest: guest.guestId }}
                  label={t("account.unlink")}
                  locale={locale}
                  pendingLabel={t("saving")}
                  variant="ghost"
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {mayManage ? (
        <div className="mt-4">
          <form
            action={route}
            className="flex flex-wrap items-end gap-2"
            method="get"
          >
            <input name="property" type="hidden" value={propertyId} />
            <input name="account" type="hidden" value={account.id} />
            <label className="grid gap-1 text-sm">
              <span className="text-muted-foreground">
                {t("account.findGuest")}
              </span>
              <Input
                className="w-64"
                defaultValue={guestQuery}
                maxLength={120}
                name="q"
                placeholder={t("account.findGuestPlaceholder")}
                type="search"
              />
            </label>
            <Button size="sm" type="submit" variant="outline">
              {t("search")}
            </Button>
          </form>
          {guestQuery !== "" ? (
            candidates.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                {t("account.findGuestNone")}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {candidates.map((match) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                    key={match.guestId}
                  >
                    <span>{match.fullName}</span>
                    <CrmActionButton
                      action={linkGuest}
                      hidden={{ account: account.id, guest: match.guestId }}
                      label={t("account.link")}
                      locale={locale}
                      pendingLabel={t("saving")}
                    />
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      ) : null}

      <h3 className="mt-8 text-step-0 font-semibold">
        {t("interaction.heading")}
      </h3>
      {detail.interactions.length === 0 ? (
        <div className="mt-2">
          <EmptyState
            description={t("interaction.emptyDescription")}
            title={t("interaction.emptyTitle")}
          />
        </div>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {detail.interactions.map((interaction) => (
            <li className="py-2" key={interaction.id}>
              <p className="text-sm text-muted-foreground">
                {t(`interaction.kinds.${interaction.kind}`)} ·{" "}
                {formatDate(new Date(interaction.occurredAt), locale, {
                  dateStyle: "medium",
                })}
              </p>
              <p className="whitespace-pre-wrap">{interaction.summary}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
