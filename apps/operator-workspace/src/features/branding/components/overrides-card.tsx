"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Building2 } from "lucide-react";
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
  type TypographyName,
} from "@ranza/ui";
import {
  savePropertyOverride,
  type BrandingOutcome,
} from "../../../server/branding";
import type { BrandSettings } from "../../../server/viewer";
import { SettingsCard } from "../../configuration/components/settings-card";

const IDLE: BrandingOutcome = { status: "idle" };
const INHERIT = "inherit";
const PRESETS: readonly TypographyName[] = [
  "geist",
  "inter",
  "ibm_plex",
  "editorial_serif",
];

/**
 * A Property's own brand over the Organization's (blueprint 8, ADR 0081): a
 * name, an accent colour and a typeface, each of which follows the Organization
 * when left empty. One row and one Save per Property, so a change to one Hotel
 * never rewrites another.
 */
export function OverridesCard({
  canManage,
  locale,
  overrides,
  propertyId,
}: {
  canManage: boolean;
  locale: SupportedLocale;
  overrides: BrandSettings["overrides"];
  propertyId: string;
}) {
  const t = useTranslations("brandingPresentation.overrides");
  return (
    <SettingsCard
      hint={t("hint")}
      icon={Building2}
      id="overrides"
      title={t("title")}
    >
      {overrides.length === 0 ? (
        <p className="text-step--1 text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="grid gap-6 divide-y">
          {overrides.map((override) => (
            <OverrideRow
              canManage={canManage}
              key={override.propertyId}
              locale={locale}
              override={override}
              propertyId={propertyId}
            />
          ))}
        </div>
      )}
    </SettingsCard>
  );
}

function OverrideRow({
  canManage,
  locale,
  override,
  propertyId,
}: {
  canManage: boolean;
  locale: SupportedLocale;
  override: BrandSettings["overrides"][number];
  propertyId: string;
}) {
  const t = useTranslations("brandingPresentation.overrides");
  const identity = useTranslations("brandingPresentation.identity");
  const [name, setName] = useState(override.brandName ?? "");
  const [accent, setAccent] = useState(override.accentColor ?? "");
  const [typography, setTypography] = useState<string>(
    override.typographyPreset ?? INHERIT,
  );
  const [outcome, setOutcome] = useState<BrandingOutcome>(IDLE);
  const [pending, startWorking] = useTransition();

  const dirty =
    name !== (override.brandName ?? "") ||
    accent !== (override.accentColor ?? "") ||
    typography !== (override.typographyPreset ?? INHERIT);

  function save() {
    const data = new FormData();
    data.set("locale", locale);
    data.set("propertyId", propertyId);
    data.set("overridePropertyId", override.propertyId);
    data.set("overrideName", name);
    data.set("overrideColor", accent);
    data.set("overrideTypography", typography === INHERIT ? "" : typography);
    startWorking(async () => {
      const answer = await savePropertyOverride(IDLE, data);
      startWorking(() => setOutcome(answer));
    });
  }

  const idBase = `override-${override.propertyId}`;
  return (
    <form
      aria-label={override.propertyName}
      className="grid gap-4 pt-6 first:pt-0"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (canManage && dirty && !pending) save();
      }}
    >
      <h3 className="text-step-0 font-semibold">{override.propertyName}</h3>
      <div className="grid gap-4 md:grid-cols-3">
        <Field htmlFor={`${idBase}-name`} label={t("brandName")}>
          <Input
            autoComplete="off"
            disabled={!canManage}
            id={`${idBase}-name`}
            maxLength={80}
            onChange={(event) => {
              setName(event.target.value);
              setOutcome(IDLE);
            }}
            placeholder={t("inherit")}
            value={name}
          />
        </Field>
        <Field htmlFor={`${idBase}-accent`} label={t("accent")}>
          <Input
            autoComplete="off"
            className="font-mono"
            dir="ltr"
            disabled={!canManage}
            id={`${idBase}-accent`}
            maxLength={7}
            onChange={(event) => {
              setAccent(event.target.value);
              setOutcome(IDLE);
            }}
            placeholder="#116b4f"
            spellCheck={false}
            value={accent}
          />
        </Field>
        <Field htmlFor={`${idBase}-typography`} label={t("typography")}>
          <Select
            disabled={!canManage}
            onValueChange={(value) => {
              setTypography(value);
              setOutcome(IDLE);
            }}
            value={typography}
          >
            <SelectTrigger className="w-full" id={`${idBase}-typography`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={INHERIT}>{t("inherit")}</SelectItem>
              {PRESETS.map((preset) => (
                <SelectItem key={preset} value={preset}>
                  {identity(`presets.${preset}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            aria-label={t("saveFor", { property: override.propertyName })}
            disabled={!dirty || pending}
            type="submit"
          >
            {t("save")}
          </Button>
          <div aria-live="polite">
            <OverrideOutcome dirty={dirty} outcome={outcome} />
          </div>
        </div>
      ) : null}
    </form>
  );
}

function OverrideOutcome({
  dirty,
  outcome,
}: {
  dirty: boolean;
  outcome: BrandingOutcome;
}) {
  const t = useTranslations("brandingPresentation.overrides");
  switch (outcome.status) {
    case "overrideSaved":
      return dirty ? null : (
        <span className="text-step--1 text-success">{t("saved")}</span>
      );
    case "refused":
      return <FormError>{t("refused")}</FormError>;
    case "invalid":
      return <FormError>{t("invalid")}</FormError>;
    case "error":
      return <FormError>{t("failed")}</FormError>;
    default:
      return null;
  }
}
