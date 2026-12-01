import { getTranslations } from "next-intl/server";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import type { GatewayConfigRow, PaymentIntentRow } from "@ranza/payments";
import { CancelIntentButton } from "./cancel-intent-button";
import { CollectDialog } from "./collect-dialog";

/**
 * Online payments on one Folio: the button that asks for one, and the ones
 * already asked for with what became of each (ADR 0084). Shown only where the
 * viewer may charge and a gateway is on, so nobody is offered a button that
 * could only be refused.
 */
export async function OnlinePayments({
  banner,
  closed,
  currency,
  defaultAmount,
  folioId,
  gateways,
  intents,
  locale,
  propertyId,
}: {
  banner: "paid" | "cancelled" | null;
  closed: boolean;
  currency: string;
  defaultAmount: string;
  folioId: string;
  gateways: readonly GatewayConfigRow[];
  intents: readonly PaymentIntentRow[];
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = await getTranslations("payments");
  const usable = gateways.filter(
    (gateway) => gateway.enabled && gateway.secretsStored,
  );

  return (
    <section
      aria-labelledby="online-payments-title"
      className="mt-8 grid gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold" id="online-payments-title">
          {t("intents.title")}
        </h2>
        {!closed ? (
          <CollectDialog
            currency={currency}
            defaultAmount={defaultAmount}
            folioId={folioId}
            gateways={usable.map((gateway) => ({
              id: gateway.id,
              label: gateway.displayLabel,
            }))}
            locale={locale}
            propertyId={propertyId}
          />
        ) : null}
      </div>
      {banner ? (
        <p
          className="rounded-lg border bg-muted/40 px-3 py-2 text-sm"
          role="status"
        >
          {banner === "paid"
            ? t("intents.paidBanner")
            : t("intents.cancelledBanner")}
        </p>
      ) : null}
      {intents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("intents.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 text-start font-medium">
                  {t("intents.columns.when")}
                </th>
                <th className="px-4 py-2 text-end font-medium">
                  {t("intents.columns.amount")}
                </th>
                <th className="px-4 py-2 text-start font-medium">
                  {t("intents.columns.status")}
                </th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {intents.map((intent) => (
                <tr className="border-t" key={intent.id}>
                  <td className="px-4 py-2 tabular-nums">
                    {formatDate(new Date(intent.createdAt), locale, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums">
                    {formatMoney(
                      Number(intent.amountMinor),
                      intent.currency,
                      locale,
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {t(`intents.statuses.${intent.status}`)}
                  </td>
                  <td className="px-4 py-2 text-end">
                    <span className="inline-flex items-center gap-1">
                      {intent.status === "created" ||
                      intent.status === "pending_capture" ? (
                        <>
                          {intent.checkoutUrl ? (
                            <a
                              className="text-sm underline underline-offset-4"
                              href={intent.checkoutUrl}
                              rel="noreferrer"
                              target="_blank"
                            >
                              {t("collect.open")}
                            </a>
                          ) : null}
                          <CancelIntentButton
                            intentId={intent.id}
                            locale={locale}
                          />
                        </>
                      ) : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
