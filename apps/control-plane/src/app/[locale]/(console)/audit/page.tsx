import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { X } from "lucide-react";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buttonVariants, PageHeader } from "@ranza/ui";
import {
  AUDIT_ACTION_KEYS,
  KNOWN_AUDIT_ACTIONS,
  isKnownAuditAction,
} from "../../../../lib/audit-actions";
import { formatWhen } from "../../../../lib/format";
import { first, pageOf, queryString } from "../../../../lib/search-params";
import { loadAudit } from "../../../../server/operator-reads";
import { requireOperator } from "../../../../server/viewer";
import { Pagination } from "../pagination";

const PAGE_SIZE = 25;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-9a-f][0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("auditTitle") };
}

/**
 * Every recorded act, newest first, filtered by what was done, by who, or to
 * which Organization — as an address, so a view of the trail can be linked in a
 * ticket. It is a list and not a table because each entry is a sentence with
 * its reason, and a reason does not fit a column on a phone.
 *
 * The before and after are the audit record's own facts, which the functions
 * that wrote them chose to be free of anything secret: counts, states, keys.
 * They are shown behind a disclosure because most of the time the sentence and
 * the reason are the answer.
 */
export default async function AuditPage({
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
  const action = KNOWN_AUDIT_ACTIONS.find(
    (candidate) => candidate === first(query.action),
  );
  const organization = UUID.test(first(query.organization) ?? "")
    ? first(query.organization)
    : undefined;
  const mine = first(query.mine) === "1";
  const page = pageOf(query.page);

  const { records, total } = await loadAudit(viewer, {
    ...(action ? { action } : {}),
    ...(organization ? { organizationId: organization } : {}),
    ...(mine ? { operatorUserId: viewer.userId } : {}),
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });

  const base = localizeHref(locale, "audit");
  const link = (overrides: Record<string, string | number | undefined>) =>
    `${base}${queryString({
      action,
      organization,
      mine: mine ? "1" : undefined,
      ...overrides,
    })}`;
  const organizationName = records.find(
    (record) => record.targetOrganizationName,
  )?.targetOrganizationName;

  return (
    <div className="grid gap-6 pt-6">
      <PageHeader>
        <p className="max-w-prose text-muted-foreground">{t("auditSummary")}</p>
      </PageHeader>

      <div className="grid gap-3">
        <nav aria-label={t("filterAction")} className="flex flex-wrap gap-2">
          <Link
            aria-current={action ? undefined : "true"}
            className={buttonVariants({
              size: "sm",
              variant: action ? "ghost" : "secondary",
            })}
            href={link({ action: undefined })}
          >
            {t("anyAction")}
          </Link>
          {KNOWN_AUDIT_ACTIONS.map((candidate) => (
            <Link
              aria-current={action === candidate ? "true" : undefined}
              className={buttonVariants({
                size: "sm",
                variant: action === candidate ? "secondary" : "ghost",
              })}
              href={link({ action: candidate })}
              key={candidate}
            >
              {t(AUDIT_ACTION_KEYS[candidate])}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            aria-pressed={mine}
            className={buttonVariants({
              size: "sm",
              variant: mine ? "secondary" : "outline",
            })}
            href={link({ mine: mine ? undefined : "1", page: undefined })}
          >
            {t("onlyMine")}
          </Link>
          {organization ? (
            <Link
              className={buttonVariants({ size: "sm", variant: "secondary" })}
              href={link({ organization: undefined, page: undefined })}
              title={t("removeFilter")}
            >
              {t("organizationFilter")}:{" "}
              {organizationName ?? organization.slice(0, 8)}
              <X aria-label={t("removeFilter")} />
            </Link>
          ) : null}
        </div>
      </div>

      {records.length === 0 ? (
        <p className="py-8 text-muted-foreground">{t("auditEmpty")}</p>
      ) : (
        <ol
          aria-label={t("auditCaption")}
          className="m-0 grid list-none divide-y divide-border p-0"
        >
          {records.map((record) => (
            <li className="grid gap-2 py-4" key={record.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 className="text-step-0 font-medium">
                  {isKnownAuditAction(record.action)
                    ? t(AUDIT_ACTION_KEYS[record.action])
                    : record.action}
                </h2>
                <time
                  className="text-sm text-muted-foreground tabular-nums"
                  dateTime={record.occurredAt.toISOString()}
                >
                  {formatWhen(record.occurredAt, locale)}
                </time>
              </div>
              <p className="text-sm text-muted-foreground">
                <span dir="ltr">{record.operatorEmail}</span>
                {" · "}
                {record.targetOrganizationName ??
                  (record.targetType === "organization"
                    ? record.targetId.slice(0, 8)
                    : t(`targetTypes.${record.targetType as "user"}`))}
              </p>
              <p className="max-w-prose">{record.reason}</p>
              {record.beforeState || record.afterState ? (
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium underline-offset-4 hover:underline">
                    {t("whatChanged")}
                  </summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        ["before", record.beforeState],
                        ["after", record.afterState],
                      ] as const
                    ).map(([which, state]) => (
                      <div key={which}>
                        <h3 className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
                          {t(which)}
                        </h3>
                        <pre
                          className="mt-1 overflow-x-auto rounded-md bg-secondary p-3 text-xs"
                          dir="ltr"
                        >
                          {state ? JSON.stringify(state, null, 2) : "—"}
                        </pre>
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
              {record.requestId ? (
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {t("requestId", { id: record.requestId })}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      <Pagination
        hrefFor={(target) => link({ page: target > 1 ? target : undefined })}
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
      />
    </div>
  );
}
