"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import type { GatewayConfigRow } from "@ranza/payments";
import {
  GATEWAY_MODES,
  GATEWAY_PROVIDERS,
} from "../../../lib/distribution-vocabulary";
import { configureGateway } from "../../../server/payments-actions";
import {
  CheckField,
  FeatureDialog,
  SelectField,
  TextField,
} from "../../distribution/components/dialog";

/** Sets a gateway up, or changes one. A stored secret is never shown: empty keeps it. */
export function GatewayDialog({
  canStoreKeys,
  gateway,
  locale,
  propertyId,
}: {
  canStoreKeys: boolean;
  gateway: GatewayConfigRow | null;
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("payments");
  return (
    <FeatureDialog
      action={configureGateway}
      eyebrow={t("gateway.form.eyebrow")}
      heading={t("gateway.form.title")}
      hidden={{ property: propertyId }}
      locale={locale}
      namespace="payments"
      size="large"
      submit={t("gateway.form.save")}
      submitting={t("saving")}
      trigger={gateway ? t("gateway.edit") : t("gateway.configure")}
      triggerVariant={gateway ? "ghost" : "default"}
    >
      {!canStoreKeys ? (
        <p className="py-3 text-sm text-destructive">
          {t("gateway.noEncryption")}
        </p>
      ) : null}
      <SelectField
        defaultValue={gateway?.provider ?? "stripe"}
        id="gateway-provider"
        name="provider"
        options={GATEWAY_PROVIDERS.map((value) => ({
          value,
          label: t(`gateway.providers.${value}`),
        }))}
        title={t("gateway.form.provider")}
      />
      <SelectField
        defaultValue={gateway?.mode ?? "sandbox"}
        id="gateway-mode"
        name="mode"
        options={GATEWAY_MODES.map((value) => ({
          value,
          label: t(`gateway.modes.${value}`),
        }))}
        title={t("gateway.form.mode")}
      />
      <TextField
        defaultValue={gateway?.displayLabel}
        id="gateway-label"
        maxLength={80}
        name="displayLabel"
        required
        title={t("gateway.form.label")}
      />
      <TextField
        defaultValue={gateway?.publicKey ?? undefined}
        id="gateway-public"
        maxLength={200}
        name="publicKey"
        title={t("gateway.form.publicKey")}
      />
      <TextField
        defaultValue={gateway?.merchantId ?? undefined}
        id="gateway-merchant"
        maxLength={120}
        name="merchantId"
        title={t("gateway.form.merchantId")}
      />
      <TextField
        hint={t("gateway.form.secretHint")}
        id="gateway-secret"
        maxLength={400}
        name="secretKey"
        title={t("gateway.form.secretKey")}
        type="password"
      />
      <TextField
        hint={t("gateway.form.webhookHint")}
        id="gateway-webhook-secret"
        maxLength={400}
        name="webhookSecret"
        title={t("gateway.form.webhookSecret")}
        type="password"
      />
      <CheckField
        defaultChecked={gateway?.enabled ?? false}
        id="gateway-enabled"
        name="enabled"
        title={t("gateway.form.enabled")}
      />
    </FeatureDialog>
  );
}
