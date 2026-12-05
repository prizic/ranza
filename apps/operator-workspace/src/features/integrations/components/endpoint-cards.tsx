"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  StatusBadge,
  type StatusTone,
} from "@ranza/ui";
import type { EndpointHealth, EndpointsView } from "../../../server/viewer";
import { eventKey, isWebhookEventType } from "../types";
import { EndpointActions } from "./endpoint-actions";
import type { EndpointProperty } from "./edit-endpoint-dialog";

const HEALTH: Record<
  EndpointHealth,
  { icon: typeof CheckCircle2; tone: StatusTone }
> = {
  delivering: { icon: CheckCircle2, tone: "success" },
  failing: { icon: AlertTriangle, tone: "danger" },
  unused: { icon: CircleDashed, tone: "neutral" },
};

interface EndpointCardsProps {
  /** The Property's open failures with no endpoint chosen; an endpoint's count leads to its own. */
  failuresHref: string;
  locale: string;
  propertyId: string;
  /** The Organization's Properties the viewer can see: names for the scope, choices for editing. */
  properties: readonly EndpointProperty[];
  view: EndpointsView;
}

export function EndpointCards({
  failuresHref,
  locale,
  propertyId,
  properties,
  view,
}: EndpointCardsProps) {
  const t = useTranslations("integrations");
  const e = useTranslations("integrations.endpointEdit");

  const scopeOf = (reportsFor: string | null) => {
    if (reportsFor === null) return e("allProperties");
    const property = properties.find((one) => one.propertyId === reportsFor);
    return property
      ? e("onlyAt", { property: property.propertyName })
      : e("onlyAtOne");
  };

  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(date));

  if (view.endpoints.length === 0) {
    return (
      <EmptyState
        description={
          view.mayManage
            ? t("noEndpointsDescription")
            : t("noEndpointsReadOnly")
        }
        title={t("noEndpointsTitle")}
      />
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {view.endpoints.map((endpoint) => {
        const health = HEALTH[endpoint.health];
        return (
          <Card
            className={
              endpoint.health === "failing" ? "border-destructive/40" : ""
            }
            data-testid="webhook-endpoint"
            key={endpoint.id}
          >
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <CardTitle className="text-step-0 font-medium">
                  {endpoint.name}
                </CardTitle>
                <StatusBadge
                  icon={health.icon}
                  label={t(`health.${endpoint.health}`)}
                  tone={health.tone}
                />
              </div>
              <div className="grid gap-0.5">
                <code
                  className="block text-step--1 break-all text-muted-foreground"
                  dir="ltr"
                >
                  {endpoint.url}
                  {endpoint.urlMasked ? "?…" : ""}
                </code>
                {endpoint.urlMasked ? (
                  <span className="text-step--1 text-muted-foreground">
                    {t("addressPartHidden")}
                  </span>
                ) : null}
                <span
                  className="text-step--1 text-muted-foreground"
                  data-testid="endpoint-scope"
                >
                  {scopeOf(endpoint.propertyId)}
                </span>
              </div>
              {endpoint.enabled ? null : (
                <p
                  className="m-0 text-step--1 text-warning"
                  data-testid="endpoint-switched-off"
                  role="status"
                >
                  <span className="font-semibold">{e("switchedOff")}.</span>{" "}
                  {e("switchedOffNote")}
                </p>
              )}
              {endpoint.previousValidUntil ? (
                <p
                  className="m-0 text-step--1 text-muted-foreground"
                  data-testid="endpoint-grace"
                >
                  {e("graceNote", {
                    until: formatDate(endpoint.previousValidUntil),
                  })}
                </p>
              ) : null}
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-1.5">
                <span className="text-step--1 text-muted-foreground">
                  {t("sends")}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {endpoint.eventTypes.map((eventType) => (
                    <Badge key={eventType} variant="outline">
                      {isWebhookEventType(eventType)
                        ? t(`events.${eventKey(eventType)}`)
                        : eventType}
                    </Badge>
                  ))}
                </div>
              </div>
              <dl className="m-0 grid grid-cols-3 gap-4 text-step--1">
                <div className="grid gap-0.5">
                  <dt className="text-muted-foreground">
                    {t("lastDelivered")}
                  </dt>
                  <dd className="m-0">
                    {endpoint.lastDeliveredAt
                      ? formatDate(endpoint.lastDeliveredAt)
                      : t("neverDelivered")}
                  </dd>
                </div>
                <div className="grid gap-0.5">
                  <dt className="text-muted-foreground">{t("queued")}</dt>
                  <dd className="m-0 tabular-nums">{endpoint.queued}</dd>
                </div>
                <div className="grid gap-0.5">
                  <dt className="text-muted-foreground">{t("openFailures")}</dt>
                  <dd className="m-0 tabular-nums">
                    {endpoint.openFailures > 0 ? (
                      <Link
                        aria-label={t("showFailuresOf", {
                          name: endpoint.name,
                        })}
                        className="font-semibold text-primary underline-offset-4 hover:underline"
                        href={`${failuresHref}&endpoint=${endpoint.id}#failed-operations`}
                        prefetch={false}
                      >
                        {endpoint.openFailures}
                      </Link>
                    ) : (
                      endpoint.openFailures
                    )}
                  </dd>
                </div>
              </dl>
              {endpoint.overdue > 0 ? (
                <p
                  className="flex items-start gap-1.5 text-step--1 text-warning"
                  data-testid="endpoint-overdue"
                  role="status"
                >
                  <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0"
                  />
                  {t("overdue", { count: endpoint.overdue })}
                </p>
              ) : null}
              {view.mayManage ? (
                <EndpointActions
                  endpoint={{
                    id: endpoint.id,
                    name: endpoint.name,
                    url: endpoint.url,
                    urlMasked: endpoint.urlMasked,
                    eventTypes: endpoint.eventTypes,
                    reportsFor: endpoint.propertyId,
                    enabled: endpoint.enabled,
                  }}
                  locale={locale}
                  propertyId={propertyId}
                  properties={properties}
                />
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
