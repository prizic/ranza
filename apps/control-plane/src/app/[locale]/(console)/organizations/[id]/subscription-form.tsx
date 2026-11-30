"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Button,
  Checkbox,
  Field,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ranza/ui";
import type { EntitlementStatus, PropertyDetail } from "@ranza/control-plane";
import type { Labelled } from "../../../../../lib/labels";
import { updateSubscriptionAction } from "../../actions";
import { ReasonDialog } from "../../reason-dialog";

const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "suspended",
  "cancelled",
] as const;

/**
 * Subscription status, modules and each Property's capabilities as one form
 * with one Save, because they are one decision: what this Organization has
 * bought. Only what changed is sent, so a save that touches one module cannot
 * quietly rewrite the rest from a page that was a minute stale, and the audit
 * record says exactly what moved.
 *
 * Save opens the reason dialog and stays disabled while nothing differs from
 * what the server last said. After a successful save the page refreshes, the
 * server's answer becomes the new baseline, and the form reads "nothing changed
 * yet" again.
 */
export function SubscriptionForm({
  capabilities,
  editable,
  entitlements,
  modules,
  organizationId,
  properties,
  reasonMax,
  reasonMin,
  subscriptionStatus,
}: {
  capabilities: Labelled[];
  editable: boolean;
  entitlements: { moduleKey: string; status: EntitlementStatus }[];
  modules: Labelled[];
  organizationId: string;
  properties: PropertyDetail[];
  reasonMax: number;
  reasonMin: number;
  subscriptionStatus: string | null;
}) {
  const t = useTranslations();

  const enabledModules = new Set(
    entitlements.filter((e) => e.status === "active").map((e) => e.moduleKey),
  );
  const enabledCapabilities = new Set(
    properties.flatMap((property) =>
      property.capabilities
        .filter((c) => c.enabled)
        .map((c) => `${property.id}:${c.capabilityKey}`),
    ),
  );

  const [status, setStatus] = useState(subscriptionStatus);
  const [chosenModules, setChosenModules] = useState(enabledModules);
  const [chosenCapabilities, setChosenCapabilities] =
    useState(enabledCapabilities);

  // What differs from the last thing the server said.
  const moduleChanges: Record<string, EntitlementStatus> = {};
  for (const { key } of modules) {
    const was = enabledModules.has(key);
    const now = chosenModules.has(key);
    if (was !== now) moduleChanges[key] = now ? "active" : "revoked";
  }
  const capabilityChanges: {
    propertyId: string;
    capabilityKey: string;
    enabled: boolean;
  }[] = [];
  for (const property of properties) {
    for (const { key } of capabilities) {
      const id = `${property.id}:${key}`;
      const was = enabledCapabilities.has(id);
      const now = chosenCapabilities.has(id);
      if (was !== now) {
        capabilityChanges.push({
          propertyId: property.id,
          capabilityKey: key,
          enabled: now,
        });
      }
    }
  }
  const statusChanged = status !== subscriptionStatus;
  const changed =
    statusChanged ||
    Object.keys(moduleChanges).length > 0 ||
    capabilityChanges.length > 0;

  const labelOf = (list: Labelled[], key: string) =>
    list.find((entry) => entry.key === key)?.label ?? key;
  const summary: string[] = [
    ...(statusChanged && status
      ? [
          `${t("fieldSubscription")}: ${t(`subscriptionStatus.${status as "active"}`)}`,
        ]
      : []),
    ...Object.entries(moduleChanges).map(
      ([key, next]) =>
        `${labelOf(modules, key)}: ${next === "active" ? t("on") : t("off")}`,
    ),
    ...capabilityChanges.map(
      (change) =>
        `${properties.find((p) => p.id === change.propertyId)?.name ?? ""} · ${labelOf(capabilities, change.capabilityKey)}: ${change.enabled ? t("on") : t("off")}`,
    ),
  ];

  function flip(
    set: Set<string>,
    update: (next: Set<string>) => void,
    key: string,
    on: boolean,
  ) {
    const next = new Set(set);
    if (on) next.add(key);
    else next.delete(key);
    update(next);
  }

  return (
    <div className="grid gap-8">
      <Field htmlFor="subscription-status" label={t("fieldSubscription")}>
        <Select
          disabled={!editable}
          onValueChange={setStatus}
          {...(status ? { value: status } : {})}
        >
          <SelectTrigger className="w-full max-w-xs" id="subscription-status">
            <SelectValue placeholder={t("noSubscription")} />
          </SelectTrigger>
          <SelectContent>
            {SUBSCRIPTION_STATUSES.map((value) => (
              <SelectItem key={value} value={value}>
                {t(`subscriptionStatus.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <fieldset className="grid gap-3" disabled={!editable}>
        <legend className="text-sm font-medium">{t("fieldModules")}</legend>
        <p className="text-sm text-muted-foreground">{t("modulesHint")}</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map(({ key, label }) => (
            <div className="flex items-center gap-2" key={key}>
              <Checkbox
                checked={chosenModules.has(key)}
                id={`module-${key}`}
                onCheckedChange={(on) =>
                  flip(chosenModules, setChosenModules, key, on === true)
                }
              />
              <Label className="font-normal" htmlFor={`module-${key}`}>
                {label}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="properties" className="grid gap-4">
        <h3 className="text-step-0 font-medium" id="properties">
          {t("propertiesSection")}
        </h3>
        {properties.length === 0 ? (
          <p className="text-muted-foreground">{t("noProperties")}</p>
        ) : (
          properties.map((property) => (
            <fieldset
              className="grid gap-3 border-t border-border pt-4"
              disabled={!editable}
              key={property.id}
            >
              <legend className="text-sm font-medium">{property.name}</legend>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {capabilities.map(({ key, label }) => {
                  const id = `${property.id}:${key}`;
                  return (
                    <div className="flex items-center gap-2" key={id}>
                      <Checkbox
                        checked={chosenCapabilities.has(id)}
                        id={`capability-${id}`}
                        onCheckedChange={(on) =>
                          flip(
                            chosenCapabilities,
                            setChosenCapabilities,
                            id,
                            on === true,
                          )
                        }
                      />
                      <Label
                        className="font-normal"
                        htmlFor={`capability-${id}`}
                      >
                        {label}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))
        )}
      </section>

      {editable ? (
        <div className="flex flex-wrap items-center gap-4">
          <ReasonDialog
            description={t("saveChangesBody")}
            done={() => t("changesSaved")}
            reasonMax={reasonMax}
            reasonMin={reasonMin}
            run={(reason) =>
              updateSubscriptionAction({
                organizationId,
                subscriptionStatus: statusChanged ? status : null,
                entitlements: moduleChanges,
                capabilities: capabilityChanges,
                reason,
              })
            }
            submitLabel={t("confirm")}
            title={t("saveChanges")}
            trigger={<Button disabled={!changed}>{t("saveChanges")}</Button>}
          >
            <ul className="m-0 grid list-disc gap-1 ps-5 text-sm">
              {summary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </ReasonDialog>
          {changed ? null : (
            <span className="text-sm text-muted-foreground">
              {t("nothingChanged")}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
