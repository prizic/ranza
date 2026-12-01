"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import type { ChannelConnectionRow, RatePlanRow } from "@ranza/distribution";
import {
  CHANNEL_CODES,
  SYNC_MODES,
} from "../../../lib/distribution-vocabulary";
import {
  saveChannelConnection,
  syncChannelNow,
} from "../../../server/distribution-actions";
import { FeatureDialog, SelectField, TextField } from "./dialog";

export function ConnectionDialog({
  connection,
  locale,
  plans,
  propertyId,
}: {
  connection: ChannelConnectionRow | null;
  locale: SupportedLocale;
  plans: readonly RatePlanRow[];
  propertyId: string;
}) {
  const t = useTranslations("distributionScreen");
  return (
    <FeatureDialog
      action={saveChannelConnection}
      eyebrow={t("connection.eyebrow")}
      heading={
        connection ? t("connection.editTitle") : t("connection.newTitle")
      }
      hidden={{ property: propertyId, connection: connection?.id ?? "" }}
      locale={locale}
      namespace="distributionScreen"
      submit={connection ? t("connection.saveChanges") : t("connection.create")}
      submitting={t("saving")}
      trigger={connection ? t("channels.edit") : t("channels.connect")}
      triggerVariant={connection ? "ghost" : "default"}
    >
      <SelectField
        defaultValue={connection?.channelCode ?? "ical_feed"}
        id="connection-channel"
        name="channelCode"
        options={CHANNEL_CODES.map((value) => ({
          value,
          label: t(`channels.names.${value}`),
        }))}
        title={t("connection.channel")}
      />
      <TextField
        defaultValue={connection?.externalPropertyId}
        id="connection-external"
        maxLength={120}
        name="externalPropertyId"
        required
        title={t("connection.external")}
      />
      <TextField
        defaultValue={connection?.feedUrl ?? undefined}
        hint={t("connection.feedHint")}
        id="connection-feed"
        maxLength={2000}
        name="feedUrl"
        title={t("connection.feed")}
        type="url"
      />
      <SelectField
        defaultValue={connection?.defaultRatePlanId ?? ""}
        id="connection-plan"
        name="plan"
        options={[
          { value: "", label: t("calculator.noPlan") },
          ...plans.map((plan) => ({ value: plan.id, label: plan.name })),
        ]}
        title={t("connection.plan")}
      />
      <SelectField
        defaultValue={connection?.syncMode ?? "pull_only"}
        id="connection-mode"
        name="syncMode"
        options={SYNC_MODES.map((value) => ({
          value,
          label: t(`channels.modes.${value}`),
        }))}
        title={t("connection.mode")}
      />
    </FeatureDialog>
  );
}

/** "Sync now" on the row itself: one click, the answer in place, the log below updates. */
export function SyncNowButton({
  connectionId,
  locale,
}: {
  connectionId: string;
  locale: SupportedLocale;
}) {
  const t = useTranslations("distributionScreen");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const form = new FormData();
            form.set("locale", locale);
            form.set("connection", connectionId);
            const result = await syncChannelNow("idle", form);
            setError(
              result === "done" ? null : t(`outcome.${result}` as never),
            );
          })
        }
        size="sm"
        type="button"
        variant="outline"
      >
        {pending ? t("channels.syncing") : t("channels.syncNow")}
      </Button>
      {error ? (
        <span className="text-xs text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
