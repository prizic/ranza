import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { AudiencePreview, SegmentRow } from "@ranza/crm";
import { AUDIENCE_BUCKETS } from "../../../lib/crm-vocabulary";
import type { SupportedLocale } from "@ranza/i18n";
import {
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import type { CrmReach } from "../../../server/crm";
import { crmHref } from "../query";
import { SegmentDialog } from "./segment-dialog";

/**
 * The segments an Organization has saved, and who one would reach on a channel
 * if it were sent now, counted exactly the way a send counts: who would be
 * written to, who has no address, who is erased and who did not agree.
 */
export async function SegmentsPanel({
  channel,
  locale,
  mayManageOrganization,
  mayManageProperty,
  organization,
  organizationId,
  preview,
  previewed,
  propertyId,
  route,
  segments,
}: {
  channel: "email" | "sms";
  locale: SupportedLocale;
  mayManageOrganization: boolean;
  mayManageProperty: boolean;
  organization: CrmReach;
  organizationId: string;
  preview: AudiencePreview | null;
  previewed: SegmentRow | null;
  propertyId: string;
  route: string;
  segments: readonly SegmentRow[];
}) {
  const t = await getTranslations("crm");
  const criteriaLines = (segment: SegmentRow): string[] => {
    const { criteria } = segment;
    const lines: string[] = [];
    if (criteria.guestType) {
      lines.push(t(`segment.guestTypes.${criteria.guestType}`));
    }
    if (criteria.minStays !== undefined) {
      lines.push(t("segment.line.minStays", { count: criteria.minStays }));
    }
    if (criteria.lastStayWithinDays !== undefined) {
      lines.push(
        t("segment.line.withinDays", { count: criteria.lastStayWithinDays }),
      );
    }
    if (criteria.accountType) {
      lines.push(t(`account.types.${criteria.accountType}`));
    }
    if (criteria.hasEmailConsent !== undefined) {
      lines.push(
        criteria.hasEmailConsent
          ? t("segment.line.emailYes")
          : t("segment.line.emailNo"),
      );
    }
    if (criteria.hasSmsConsent !== undefined) {
      lines.push(
        criteria.hasSmsConsent
          ? t("segment.line.smsYes")
          : t("segment.line.smsNo"),
      );
    }
    return lines.length > 0 ? lines : [t("segment.line.everyone")];
  };
  const scopeOptions = [
    ...(mayManageOrganization ? (["organization"] as const) : []),
    ...(mayManageProperty ? (["property"] as const) : []),
  ];

  return (
    <section aria-labelledby="crm-segments" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="crm-segments">
            {t("segment.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("segment.subheading")}
          </p>
        </div>
        {scopeOptions.length > 0 ? (
          <SegmentDialog
            locale={locale}
            organizationId={organizationId}
            propertyId={propertyId}
            scopeOptions={scopeOptions}
          />
        ) : null}
      </div>

      {!organization.view && segments.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {t("segment.organizationKept")}
        </p>
      ) : null}

      {segments.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            description={t("segment.emptyDescription")}
            title={t("segment.emptyTitle")}
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("segment.columns.name")}</TableHead>
                <TableHead>{t("segment.columns.who")}</TableHead>
                <TableHead>{t("segment.columns.scope")}</TableHead>
                <TableHead>
                  <span className="sr-only">
                    {t("segment.columns.actions")}
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {segments.map((segment) => {
                const manageable = segment.propertyId
                  ? mayManageProperty && segment.propertyId === propertyId
                  : mayManageOrganization;
                return (
                  <TableRow key={segment.id}>
                    <TableCell className="font-medium">
                      {segment.name}
                      {segment.archived ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {t("segment.archived")}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {criteriaLines(segment).join(" · ")}
                    </TableCell>
                    <TableCell>
                      {segment.propertyId
                        ? t("segment.scopeProperty")
                        : t("segment.scopeOrganization")}
                    </TableCell>
                    <TableCell className="text-end">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link
                          className="text-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          href={crmHref(route, propertyId, {
                            tab: "consent",
                            segment: segment.id,
                            channel,
                          })}
                          prefetch={false}
                        >
                          {t("segment.preview")}
                        </Link>
                        {manageable ? (
                          <SegmentDialog
                            locale={locale}
                            organizationId={organizationId}
                            propertyId={propertyId}
                            scopeOptions={scopeOptions}
                            segment={segment}
                          />
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {previewed ? (
        <div className="mt-6 rounded-lg border border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-step-0 font-semibold">
              {t("segment.previewHeading", { name: previewed.name })}
            </h3>
            <nav
              aria-label={t("segment.channelLabel")}
              className="flex gap-3 text-sm"
            >
              {(["email", "sms"] as const).map((option) => (
                <Link
                  aria-current={option === channel ? "page" : undefined}
                  className={
                    option === channel
                      ? "font-medium underline underline-offset-4"
                      : "text-muted-foreground hover:text-foreground"
                  }
                  href={crmHref(route, propertyId, {
                    tab: "consent",
                    segment: previewed.id,
                    channel: option,
                  })}
                  key={option}
                  prefetch={false}
                >
                  {t(`consent.channels.${option}`)}
                </Link>
              ))}
            </nav>
          </div>
          {preview === null ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("segment.previewDenied")}
            </p>
          ) : (
            <>
              <dl className="mt-3 grid gap-3 sm:grid-cols-4">
                {AUDIENCE_BUCKETS.map((bucket) => (
                  <div key={bucket}>
                    <dt className="text-sm text-muted-foreground">
                      {t(`audience.${bucket}`)}
                    </dt>
                    <dd className="text-step-2 font-semibold tabular-nums">
                      {preview.totals[bucket]}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-muted-foreground">
                {t("audience.rule")}
              </p>
              {preview.sample.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {preview.sample.map((guest) => (
                    <li key={`${guest.bucket}-${guest.guestId}`}>
                      <Link
                        className="underline-offset-4 hover:underline"
                        href={crmHref(route, propertyId, {
                          tab: "consent",
                          guest: guest.guestId,
                        })}
                        prefetch={false}
                      >
                        {guest.fullName}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        ({t(`audience.${guest.bucket}`)})
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
