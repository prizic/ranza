"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import type { ConfigurationScope, FeatureConfiguration } from "@ranza/core";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Field,
  FormError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ranza/ui";
import {
  saveCapability,
  saveDefaultLocale,
  saveFeatureValue,
  type FeatureOutcome,
} from "../../../server/feature-configuration";
import { settingNameKey } from "../feature-messages";
import { SettingsCard } from "./settings-card";

const IDLE: FeatureOutcome = { status: "idle" };
const LANGUAGES = ["tr", "en", "ar"] as const;

type Setting = FeatureConfiguration["settings"][number];
type Capability = FeatureConfiguration["capabilities"][number];

/**
 * Feature Configuration (blueprint 8, ADR 0081): the language the Guest Portal
 * opens in, which parts of the product are switched on at this Property, and the
 * registered settings that resolve from the most specific scope that sets them.
 *
 * Only what the Subscription includes is listed: a module the Organization does
 * not hold is absent, not greyed. Every change asks for a reason, which is kept
 * between changes so a person making several says it once, and every command is
 * the database's own, which asks all five gates again and records who and why.
 */
export function FeatureConfigurationCard({
  configuration,
  locale,
}: {
  configuration: FeatureConfiguration;
  locale: SupportedLocale;
}) {
  const t = useTranslations("featureConfig");
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<FeatureOutcome>(IDLE);
  const [pending, startWorking] = useTransition();
  const [chosenLocale, setChosenLocale] = useState(configuration.defaultLocale);

  const may = configuration.mayManage;
  const reasonReady = [...reason.trim()].length >= 3;

  function post(
    action: (
      previous: FeatureOutcome,
      form: FormData,
    ) => Promise<FeatureOutcome>,
    fields: Record<string, string>,
  ) {
    const data = new FormData();
    data.set("locale", locale);
    data.set("propertyId", configuration.propertyId);
    data.set("reason", reason);
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    startWorking(async () => {
      const answer = await action(IDLE, data);
      startWorking(() => setOutcome(answer));
    });
  }

  const byModule = new Map<string, Capability[]>();
  for (const capability of configuration.capabilities) {
    byModule.set(capability.moduleKey, [
      ...(byModule.get(capability.moduleKey) ?? []),
      capability,
    ]);
  }

  return (
    <SettingsCard
      hint={t("capabilities.hint")}
      icon={SlidersHorizontal}
      id="features"
      title={t("title")}
    >
      <div className="grid gap-8">
        {may ? (
          <div className="max-w-md">
            <Field
              hint={t("reasonHint")}
              htmlFor="feature-reason"
              label={t("reasonLabel")}
            >
              <Input
                aria-describedby="feature-reason-hint"
                autoComplete="off"
                id="feature-reason"
                maxLength={2000}
                onChange={(event) => {
                  setReason(event.target.value);
                  setOutcome(IDLE);
                }}
                value={reason}
              />
            </Field>
          </div>
        ) : (
          <p className="text-step--1 text-muted-foreground">{t("readOnly")}</p>
        )}

        <section aria-labelledby="feature-language" className="grid gap-3">
          <h3 className="text-step-0 font-semibold" id="feature-language">
            {t("language.title")}
          </h3>
          <p className="max-w-prose text-step--1 text-muted-foreground">
            {t("language.hint")}
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <Field htmlFor="feature-default-locale" label={t("language.label")}>
              <Select
                disabled={!may || !configuration.mayManageOrganization}
                onValueChange={(value) =>
                  setChosenLocale(value as (typeof LANGUAGES)[number])
                }
                value={chosenLocale}
              >
                <SelectTrigger id="feature-default-locale">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((language) => (
                    <SelectItem key={language} value={language}>
                      {t(`language.names.${language}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {may && configuration.mayManageOrganization ? (
              <Button
                disabled={
                  pending ||
                  !reasonReady ||
                  chosenLocale === configuration.defaultLocale
                }
                onClick={() =>
                  post(saveDefaultLocale, { defaultLocale: chosenLocale })
                }
                type="button"
              >
                {t("language.save")}
              </Button>
            ) : null}
          </div>
          {may && !configuration.mayManageOrganization ? (
            <p className="text-step--1 text-muted-foreground">
              {t("language.needsReach")}
            </p>
          ) : null}
        </section>

        <section aria-labelledby="feature-capabilities" className="grid gap-3">
          <h3 className="text-step-0 font-semibold" id="feature-capabilities">
            {t("capabilities.title")}
          </h3>
          {byModule.size === 0 ? (
            <p className="text-step--1 text-muted-foreground">
              {t("capabilities.empty")}
            </p>
          ) : (
            <div className="grid gap-5">
              {[...byModule].map(([moduleKey, capabilities]) => (
                <div className="grid gap-2" key={moduleKey}>
                  <h4 className="text-step--1 font-medium text-muted-foreground">
                    {t(`capabilities.modules.${moduleKey as "platform_core"}`)}
                  </h4>
                  <ul className="divide-y rounded-lg border">
                    {capabilities.map((capability) => {
                      const name = t(
                        `capabilities.names.${capability.capabilityKey as "today"}`,
                      );
                      return (
                        <li
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                          key={capability.capabilityKey}
                        >
                          <div className="grid gap-0.5">
                            <span className="text-sm font-medium">{name}</span>
                            <span className="text-step--1 text-muted-foreground">
                              {capability.enabled
                                ? t("capabilities.on")
                                : t("capabilities.off")}
                              {!capability.canSwitchOff && capability.enabled
                                ? ` · ${t("capabilities.locked")}`
                                : ""}
                            </span>
                          </div>
                          {may &&
                          (capability.canSwitchOff || !capability.enabled) ? (
                            <Button
                              aria-label={t(
                                capability.enabled
                                  ? "capabilities.switchOffFor"
                                  : "capabilities.switchOnFor",
                                { name },
                              )}
                              disabled={pending || !reasonReady}
                              onClick={() =>
                                post(saveCapability, {
                                  moduleKey: capability.moduleKey,
                                  capabilityKey: capability.capabilityKey,
                                  enabled: String(!capability.enabled),
                                })
                              }
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {capability.enabled
                                ? t("capabilities.switchOff")
                                : t("capabilities.switchOn")}
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="feature-settings" className="grid gap-3">
          <h3 className="text-step-0 font-semibold" id="feature-settings">
            {t("settings.title")}
          </h3>
          <p className="max-w-prose text-step--1 text-muted-foreground">
            {t("settings.hint")}
          </p>
          <div className="grid gap-4">
            {configuration.settings.map((setting) => (
              <SettingRow
                key={setting.key}
                may={may}
                mayManageOrganization={configuration.mayManageOrganization}
                pending={pending}
                post={post}
                reasonReady={reasonReady}
                setting={setting}
              />
            ))}
          </div>
        </section>

        <div aria-live="polite">
          <FeatureOutcomeLine outcome={outcome} />
        </div>
      </div>
    </SettingsCard>
  );
}

function SettingRow({
  may,
  mayManageOrganization,
  pending,
  post,
  reasonReady,
  setting,
}: {
  may: boolean;
  mayManageOrganization: boolean;
  pending: boolean;
  post: (
    action: (
      previous: FeatureOutcome,
      form: FormData,
    ) => Promise<FeatureOutcome>,
    fields: Record<string, string>,
  ) => void;
  reasonReady: boolean;
  setting: Setting;
}) {
  const t = useTranslations("featureConfig");
  const scopes = setting.scopes.filter(
    (scope) => scope !== "organization" || mayManageOrganization,
  );
  const [scope, setScope] = useState<ConfigurationScope>(
    scopes.includes("property") ? "property" : (scopes[0] ?? "property"),
  );
  const [scopeKey, setScopeKey] = useState("");
  const [value, setValue] = useState("");
  const id = `setting-${settingNameKey(setting.key)}`;
  const nameKey = settingNameKey(setting.key);
  const name = t.has(
    `settings.names.${nameKey}` as "settings.names.reservations_hold_hours",
  )
    ? t(`settings.names.${nameKey}` as "settings.names.reservations_hold_hours")
    : setting.key;
  const show = (shown: boolean | number | string): string =>
    typeof shown === "boolean"
      ? shown
        ? t("settings.yes")
        : t("settings.no")
      : String(shown);
  const needsKey = scope === "department" || scope === "outlet";

  const send = (clear: boolean) =>
    post(saveFeatureValue, {
      scope,
      scopeKey: needsKey ? scopeKey : "",
      configKey: setting.key,
      valueType: setting.type,
      value,
      clear: String(clear),
    });

  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium">{name}</h4>
        <p className="text-step--1 text-muted-foreground">
          {t("settings.inEffect")}: <bdi>{show(setting.effective)}</bdi> ·{" "}
          {t("settings.fallback", { value: show(setting.fallback) })}
        </p>
      </div>
      {setting.values.length > 0 ? (
        <ul className="grid gap-1 text-step--1">
          {setting.values.map((entry) => (
            <li key={`${entry.scope}:${entry.scopeKey ?? ""}`}>
              {t(`settings.scopes.${entry.scope}`)}
              {entry.scopeKey ? ` (${entry.scopeKey})` : ""}:{" "}
              <bdi className="font-medium">{show(entry.value)}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-step--1 text-muted-foreground">
          {t("settings.noValues")}
        </p>
      )}
      {may && scopes.length > 0 ? (
        <div className="grid items-end gap-3 md:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <Field htmlFor={`${id}-scope`} label={t("settings.scope")}>
            <Select
              onValueChange={(next) => setScope(next as ConfigurationScope)}
              value={scope}
            >
              <SelectTrigger className="w-full" id={`${id}-scope`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {scopes.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`settings.scopes.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {needsKey ? (
            <Field
              hint={t("settings.scopeKeyHint")}
              htmlFor={`${id}-key`}
              label={t("settings.scopeKey")}
            >
              <Input
                autoCapitalize="none"
                autoComplete="off"
                dir="ltr"
                id={`${id}-key`}
                maxLength={40}
                onChange={(event) => setScopeKey(event.target.value)}
                value={scopeKey}
              />
            </Field>
          ) : null}
          <Field htmlFor={`${id}-value`} label={t("settings.value")}>
            {setting.type === "boolean" ? (
              <Select onValueChange={setValue} value={value}>
                <SelectTrigger className="w-full" id={`${id}-value`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">{t("settings.yes")}</SelectItem>
                  <SelectItem value="false">{t("settings.no")}</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <Input
                autoComplete="off"
                dir="ltr"
                id={`${id}-value`}
                inputMode={setting.type === "integer" ? "numeric" : undefined}
                onChange={(event) => setValue(event.target.value)}
                value={value}
              />
            )}
          </Field>
          <div className="flex gap-2">
            <Button
              disabled={
                pending ||
                !reasonReady ||
                value.trim() === "" ||
                (needsKey && scopeKey.trim() === "")
              }
              onClick={() => send(false)}
              type="button"
            >
              {t("settings.set")}
            </Button>
            <Button
              disabled={
                pending || !reasonReady || (needsKey && scopeKey.trim() === "")
              }
              onClick={() => send(true)}
              type="button"
              variant="outline"
            >
              {t("settings.clear")}
            </Button>
          </div>
        </div>
      ) : null}
      {setting.min !== null && setting.max !== null ? (
        <p className="text-step--1 text-muted-foreground">
          {t("settings.range", { min: setting.min, max: setting.max })}
        </p>
      ) : setting.maxLength !== null ? (
        <p className="text-step--1 text-muted-foreground">
          {t("settings.maxLength", { max: setting.maxLength })}
        </p>
      ) : null}
    </div>
  );
}

function FeatureOutcomeLine({ outcome }: { outcome: FeatureOutcome }) {
  const t = useTranslations("featureConfig.outcomes");
  switch (outcome.status) {
    case "saved":
      return <p className="text-step--1 text-success">{t("saved")}</p>;
    case "unchanged":
      return (
        <p className="text-step--1 text-muted-foreground">{t("unchanged")}</p>
      );
    case "refused":
      return <FormError>{t(outcome.refusal)}</FormError>;
    case "signedOut":
      return <FormError>{t("signedOut")}</FormError>;
    case "error":
      return <FormError>{t("error")}</FormError>;
    default:
      return null;
  }
}
