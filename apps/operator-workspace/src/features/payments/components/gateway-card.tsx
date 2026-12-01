import { CreditCard } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import type { GatewayConfigRow, WebhookEventRow } from "@ranza/payments";
import { SettingsCard } from "../../configuration/components/settings-card";
import { GatewayDialog } from "./gateway-dialog";

/**
 * The Property's payment gateways, the address each provider is told to call,
 * and the last deliveries that came in (ADR 0084). A secret is never shown: the
 * card says whether one is stored and nothing more.
 */
export async function GatewayCard({
  canStoreKeys,
  events,
  gateways,
  locale,
  origin,
  propertyId,
}: {
  canStoreKeys: boolean;
  events: readonly WebhookEventRow[];
  gateways: readonly GatewayConfigRow[];
  locale: SupportedLocale;
  origin: string;
  propertyId: string;
}) {
  const t = await getTranslations("payments");
  return (
    <SettingsCard
      hint={t("gateway.hint")}
      icon={CreditCard}
      id="payments"
      title={t("gateway.title")}
    >
      <div className="grid gap-5 p-5">
        {gateways.length === 0 ? (
          <div>
            <p className="font-medium">{t("gateway.emptyTitle")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("gateway.emptyDescription")}
            </p>
          </div>
        ) : (
          gateways.map((gateway) => (
            <article
              className="grid gap-2 rounded-lg border p-4"
              key={gateway.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium">
                    {gateway.displayLabel} ·{" "}
                    {t(`gateway.providers.${gateway.provider}`)}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {t(`gateway.modes.${gateway.mode}`)} ·{" "}
                    {gateway.enabled
                      ? t("gateway.statuses.on")
                      : t("gateway.statuses.off")}{" "}
                    ·{" "}
                    {gateway.secretsStored
                      ? t("gateway.secretsSet")
                      : t("gateway.secretsMissing")}
                  </p>
                </div>
                <GatewayDialog
                  canStoreKeys={canStoreKeys}
                  gateway={gateway}
                  locale={locale}
                  propertyId={propertyId}
                />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t("gateway.webhookTitle")}
                </p>
                <code
                  className="mt-1 block break-all rounded-md bg-muted px-2 py-1 text-xs"
                  dir="ltr"
                >
                  {`${origin}/api/webhooks/payments/${gateway.provider}?gateway=${gateway.id}`}
                </code>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("gateway.webhookHint")}
                </p>
              </div>
            </article>
          ))
        )}
        <div>
          <GatewayDialog
            canStoreKeys={canStoreKeys}
            gateway={null}
            locale={locale}
            propertyId={propertyId}
          />
        </div>

        <div>
          <h3 className="text-sm font-medium">{t("gateway.deliveries")}</h3>
          {events.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {t("gateway.deliveriesEmpty")}
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="py-1 pe-3 text-start font-medium">
                      {t("gateway.deliveryColumns.when")}
                    </th>
                    <th className="py-1 pe-3 text-start font-medium">
                      {t("gateway.deliveryColumns.type")}
                    </th>
                    <th className="py-1 text-start font-medium">
                      {t("gateway.deliveryColumns.outcome")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {events.slice(0, 10).map((event) => (
                    <tr className="border-t" key={event.id}>
                      <td className="py-1.5 pe-3 tabular-nums">
                        {formatDate(new Date(event.receivedAt), locale, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-1.5 pe-3" dir="ltr">
                        {event.eventType}
                      </td>
                      <td className="py-1.5">
                        {event.signatureVerified
                          ? t(
                              `gateway.deliveryOutcomes.${event.reconciliationStatus}`,
                            )
                          : t("gateway.deliveryOutcomes.failed")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </SettingsCard>
  );
}
