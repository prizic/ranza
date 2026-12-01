import { getTranslations } from "next-intl/server";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import type {
  ChannelConnectionRow,
  ChannelImportRow,
  ChannelSyncLogRow,
  RatePlanRow,
} from "@ranza/distribution";
import { EmptyState } from "@ranza/ui";
import { ConnectionDialog, SyncNowButton } from "./channel-dialogs";

const KNOWN_REASONS = new Set([
  "stop_sell",
  "no_unit_available",
  "dates_in_the_past",
  "no_base_rate",
  "min_stay",
  "max_stay",
  "closed_to_arrival",
  "closed_to_departure",
  "plan_inactive",
]);

/**
 * Channel connections, the bookings that arrived through them, and the log of
 * every pass (ADR 0084). A booking that cannot be taken is a row that says why,
 * never a silent drop; a failed pass is a log row, not an absence.
 */
export async function ChannelsPanel({
  connections,
  currency,
  imports,
  locale,
  mayManage,
  plans,
  propertyId,
  syncLogs,
}: {
  connections: readonly ChannelConnectionRow[];
  currency: string;
  imports: readonly ChannelImportRow[];
  locale: SupportedLocale;
  mayManage: boolean;
  plans: readonly RatePlanRow[];
  propertyId: string;
  syncLogs: readonly ChannelSyncLogRow[];
}) {
  const t = await getTranslations("distributionScreen");
  const when = (iso: string | null): string =>
    iso === null
      ? t("channels.never")
      : formatDate(new Date(iso), locale, {
          hour: "2-digit",
          minute: "2-digit",
        });
  const reason = (code: string | null): string =>
    code !== null && KNOWN_REASONS.has(code)
      ? t(`channels.reasons.${code as "stop_sell"}`)
      : (code ?? "");

  return (
    <div className="mt-6 grid gap-8">
      <section aria-labelledby="channels-title" className="grid gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold" id="channels-title">
              {t("channels.title")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("channels.hint")}
            </p>
          </div>
          {mayManage ? (
            <ConnectionDialog
              connection={null}
              locale={locale}
              plans={plans}
              propertyId={propertyId}
            />
          ) : null}
        </div>
        {connections.length === 0 ? (
          <EmptyState
            description={t("channels.emptyDescription")}
            title={t("channels.emptyTitle")}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.columns.channel")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.columns.mode")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.columns.status")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.columns.lastSync")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.columns.error")}
                  </th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {connections.map((connection) => (
                  <tr className="border-t" key={connection.id}>
                    <td className="px-4 py-2">
                      {t(`channels.names.${connection.channelCode}`)}
                      <span className="block text-xs text-muted-foreground">
                        {connection.externalPropertyId}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      {t(`channels.modes.${connection.syncMode}`)}
                    </td>
                    <td className="px-4 py-2">
                      {t(`channels.statuses.${connection.status}`)}
                    </td>
                    <td className="px-4 py-2 tabular-nums">
                      {when(connection.lastSyncedAt)}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {connection.lastError ?? "—"}
                    </td>
                    <td className="px-4 py-2 text-end">
                      {mayManage ? (
                        <span className="inline-flex items-center gap-1">
                          {connection.syncMode !== "paused" ? (
                            <SyncNowButton
                              connectionId={connection.id}
                              locale={locale}
                            />
                          ) : null}
                          <ConnectionDialog
                            connection={connection}
                            locale={locale}
                            plans={plans}
                            propertyId={propertyId}
                          />
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="imports-title" className="grid gap-3">
        <h2 className="text-lg font-semibold" id="imports-title">
          {t("channels.importsTitle")}
        </h2>
        {imports.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("channels.importsEmpty")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.importColumns.booking")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.importColumns.dates")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.importColumns.result")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {imports.map((row) => (
                  <tr className="border-t" key={row.id}>
                    <td className="px-4 py-2">
                      {t(`channels.names.${row.channelCode}`)}
                      <span className="block text-xs text-muted-foreground">
                        {row.externalBookingId}
                      </span>
                    </td>
                    <td className="px-4 py-2 tabular-nums">
                      {row.startsOn} → {row.endsOn} ·{" "}
                      {t(`unitTypes.${row.unitType}`)}
                      {row.quotedTotalMinor !== null
                        ? ` · ${formatMoney(Number(row.quotedTotalMinor), currency, locale)}`
                        : ""}
                    </td>
                    <td className="px-4 py-2">
                      {row.status === "imported"
                        ? t("channels.imported")
                        : t("channels.conflict", {
                            reason: reason(row.conflictReason),
                          })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="log-title" className="grid gap-3">
        <h2 className="text-lg font-semibold" id="log-title">
          {t("channels.logTitle")}
        </h2>
        {syncLogs.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("channels.logEmpty")}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.logColumns.when")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.logColumns.outcome")}
                  </th>
                  <th className="px-4 py-2 text-start font-medium">
                    {t("channels.logColumns.counts")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {syncLogs.map((log) => (
                  <tr className="border-t" key={log.id}>
                    <td className="px-4 py-2 tabular-nums">
                      {when(log.createdAt)}
                    </td>
                    <td className="px-4 py-2">
                      {t(`channels.outcomes.${log.outcome}`)}
                      {log.errorCode ? (
                        <span className="block text-xs text-muted-foreground">
                          {log.errorCode}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2">
                      {t("channels.counts", {
                        records: log.recordsCount,
                        imported: log.importedCount,
                        conflicts: log.conflictCount,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
