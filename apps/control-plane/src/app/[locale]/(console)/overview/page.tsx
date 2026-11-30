import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Building2,
  Hourglass,
  MailWarning,
  PauseCircle,
  Webhook,
  BellOff,
  CheckCircle2,
  Home,
} from "lucide-react";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader, Stat } from "@ranza/ui";
import {
  AUDIT_ACTION_KEYS,
  isKnownAuditAction,
} from "../../../../lib/audit-actions";
import { formatWhen } from "../../../../lib/format";
import { loadOverview } from "../../../../server/operator-reads";
import { requireOperator } from "../../../../server/viewer";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("overviewTitle") };
}

/**
 * The platform as it is, and what operators last did to it. Everything here is
 * a count or a name; no payload, no address, no person's data (ADR 0070).
 *
 * The four operational counts are drawn even at zero: "nothing is dead" is the
 * answer the operator came for, and a card that vanishes when it is good news
 * makes the page change shape under somebody scanning it.
 */
export default async function OverviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireOperator(locale);
  const health = await loadOverview(viewer);

  const waiting =
    health.deadLetters +
    health.stalledEvents +
    health.deadNotifications +
    health.failedWebhookDeliveries24h;

  return (
    <div className="grid gap-10 pt-6">
      <PageHeader
        aside={
          <p className="text-sm text-muted-foreground">
            {t("signedInAs", { role: t(`roles.${viewer.operator.role}`) })}
          </p>
        }
      >
        <p className="text-muted-foreground">{t("overviewSummary")}</p>
      </PageHeader>

      <section aria-labelledby="platform" className="grid gap-4">
        <h2 className="sr-only" id="platform">
          {t("organizationsStat")}
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Stat
            icon={Building2}
            label={t("organizationsStat")}
            value={health.organizations.total}
          />
          <Stat
            icon={CheckCircle2}
            label={t("activeStat")}
            value={health.organizations.active}
          />
          <Stat
            icon={Hourglass}
            label={t("pendingStat")}
            value={health.organizations.pending}
          />
          <Stat
            icon={PauseCircle}
            label={t("suspendedStat")}
            value={health.organizations.suspended}
          />
          <Stat
            icon={Home}
            label={t("propertiesStat")}
            value={health.properties}
          />
        </div>
      </section>

      <section aria-labelledby="attention" className="grid gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-step-1 font-normal" id="attention">
            {t("needsAttention")}
          </h2>
          {health.deadLetters > 0 ? (
            <Link
              className="text-sm font-medium underline underline-offset-4"
              href={localizeHref(locale, "outbox")}
            >
              {t("reviewDeadLetters")}
            </Link>
          ) : null}
        </div>
        {waiting === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("nothingNeedsAttention")}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat
            icon={MailWarning}
            label={t("deadLettersStat")}
            value={health.deadLetters}
          />
          <Stat
            icon={Hourglass}
            label={t("stalledStat")}
            value={health.stalledEvents}
          />
          <Stat
            icon={BellOff}
            label={t("deadNotificationsStat")}
            value={health.deadNotifications}
          />
          <Stat
            icon={Webhook}
            label={t("failedWebhooksStat")}
            value={health.failedWebhookDeliveries24h}
          />
        </div>
      </section>

      <div className="grid gap-10 xl:grid-cols-2">
        <section aria-labelledby="actions" className="grid content-start gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <h2 className="text-step-1 font-normal" id="actions">
              {t("recentActions")}
            </h2>
            <Link
              className="text-sm font-medium underline underline-offset-4"
              href={localizeHref(locale, "audit")}
            >
              {t("openAudit")}
            </Link>
          </div>
          {health.recentActions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noActionsYet")}</p>
          ) : (
            <ul className="m-0 grid list-none divide-y divide-border p-0">
              {health.recentActions.map((action) => (
                <li
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3"
                  key={action.id}
                >
                  <span className="font-medium">
                    {isKnownAuditAction(action.action)
                      ? t(AUDIT_ACTION_KEYS[action.action])
                      : action.action}
                  </span>
                  <time
                    className="text-sm text-muted-foreground tabular-nums"
                    dateTime={action.occurredAt.toISOString()}
                  >
                    {formatWhen(action.occurredAt, locale)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="deliveries"
          className="grid content-start gap-3"
        >
          <h2 className="text-step-1 font-normal" id="deliveries">
            {t("recentFailedDeliveries")}
          </h2>
          {health.recentFailedDeliveries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("noFailedDeliveries")}
            </p>
          ) : (
            <ul className="m-0 grid list-none divide-y divide-border p-0">
              {health.recentFailedDeliveries.map((delivery) => (
                <li className="grid gap-0.5 py-3" key={delivery.id}>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-6">
                    <span className="font-medium">
                      {delivery.organizationName}
                    </span>
                    <time
                      className="text-sm text-muted-foreground tabular-nums"
                      dateTime={delivery.failedAt.toISOString()}
                    >
                      {formatWhen(delivery.failedAt, locale)}
                    </time>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    <code dir="ltr">{delivery.eventType}</code> ·{" "}
                    {t("attempts", { count: delivery.attempts })}
                    {delivery.lastFailure ? ` · ${delivery.lastFailure}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
