"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Type } from "lucide-react";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Field,
  FormError,
  Input,
  typographyVariables,
  useUnsavedChangesGuard,
  type TypographyName,
} from "@ranza/ui";
import { saveIdentity, type BrandingOutcome } from "../../../server/branding";
import type { BrandSettings } from "../../../server/viewer";
import { SettingsCard } from "../../configuration/components/settings-card";

const IDLE: BrandingOutcome = { status: "idle" };
const PRESETS: readonly TypographyName[] = [
  "geist",
  "inter",
  "ibm_plex",
  "editorial_serif",
];
const LABELS = [
  "guest_label",
  "unit_label",
  "property_label",
  "folio_label",
] as const;
const LANGUAGES = ["tr", "en", "ar"] as const;

type Terms = Record<string, string>;
const termKey = (label: string, language: string) => `${label}.${language}`;

function termsOf(brand: BrandSettings["brand"]): Terms {
  const terms: Terms = {};
  for (const label of LABELS) {
    for (const language of LANGUAGES) {
      terms[termKey(label, language)] =
        brand.terminology[label]?.[language] ?? "";
    }
  }
  return terms;
}

/** The font stack a preset sets, as the preview's own `font-family`. */
function stackOf(preset: TypographyName): string {
  const variables = typographyVariables(preset) as Record<string, string>;
  return (
    variables["--font-stack"] ??
    "var(--font-geist), var(--font-plex), system-ui, sans-serif"
  );
}

/**
 * The white-label identity of an Organization (blueprint 8, ADR 0081): the name
 * its guests see, the typeface the Portal is set in, the four words it may
 * rename and the identity mail is sent from.
 *
 * Presentation only. Nothing here changes what anybody may do, and the sender
 * address is used only once its domain has been proved on the Domains card:
 * the line under it says which of the two it is today.
 */
export function IdentityCard({
  brand,
  canManage,
  emailSender,
  locale,
  propertyId,
}: {
  brand: BrandSettings["brand"];
  canManage: boolean;
  emailSender: BrandSettings["emailSender"];
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("brandingPresentation.identity");
  const everywhere = useTranslations();
  const branding = useTranslations("branding");
  const formRef = useRef<HTMLFormElement>(null);

  const saved = {
    brandName: brand.brandName ?? "",
    typography: brand.typographyPreset,
    senderName: emailSender.name ?? "",
    senderAddress: emailSender.address ?? "",
    terms: termsOf(brand),
  };
  const [brandName, setBrandName] = useState<string | null>(null);
  const [typography, setTypography] = useState<TypographyName | null>(null);
  const [senderName, setSenderName] = useState<string | null>(null);
  const [senderAddress, setSenderAddress] = useState<string | null>(null);
  const [terms, setTerms] = useState<Terms>({});
  const [outcome, setOutcome] = useState<BrandingOutcome>(IDLE);
  const [pending, startWorking] = useTransition();

  const shownName = brandName ?? saved.brandName;
  const shownTypography = typography ?? saved.typography;
  const shownSenderName = senderName ?? saved.senderName;
  const shownSenderAddress = senderAddress ?? saved.senderAddress;
  const termOf = (label: string, language: string) =>
    terms[termKey(label, language)] ??
    saved.terms[termKey(label, language)] ??
    "";

  const dirty =
    shownName !== saved.brandName ||
    shownTypography !== saved.typography ||
    shownSenderName !== saved.senderName ||
    shownSenderAddress !== saved.senderAddress ||
    Object.entries(terms).some(([key, value]) => value !== saved.terms[key]);
  useUnsavedChangesGuard(dirty && !pending, everywhere("unsavedChanges"));

  function clearDrafts() {
    setBrandName(null);
    setTypography(null);
    setSenderName(null);
    setSenderAddress(null);
    setTerms({});
  }

  function discard() {
    clearDrafts();
    setOutcome(IDLE);
  }

  function save() {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    data.set("locale", locale);
    data.set("propertyId", propertyId);
    startWorking(async () => {
      const answer = await saveIdentity(IDLE, data);
      startWorking(() => {
        setOutcome(answer);
        if (answer.status === "identitySaved") clearDrafts();
      });
    });
  }

  const previewName = shownName.trim() || t("previewFallbackName");

  return (
    <SettingsCard hint={t("hint")} icon={Type} id="identity" title={t("title")}>
      <form
        className="grid gap-8"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (canManage && dirty && !pending) save();
        }}
        ref={formRef}
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Field
            hint={t("brandNameHint")}
            htmlFor="brand-name"
            label={t("brandName")}
          >
            <Input
              aria-describedby="brand-name-hint"
              autoComplete="off"
              disabled={!canManage}
              id="brand-name"
              maxLength={80}
              name="brandName"
              onChange={(event) => {
                setBrandName(event.target.value);
                setOutcome(IDLE);
              }}
              value={shownName}
            />
          </Field>
        </div>

        <fieldset className="grid gap-3" disabled={!canManage}>
          <legend className="text-sm font-medium">{t("typography")}</legend>
          <p className="text-step--1 text-muted-foreground">
            {t("typographyHint")}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {PRESETS.map((preset) => (
              <label
                className="flex cursor-pointer items-baseline gap-3 rounded-lg border p-4 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/30"
                key={preset}
              >
                <input
                  checked={shownTypography === preset}
                  className="accent-primary"
                  name="typography"
                  onChange={() => {
                    setTypography(preset);
                    setOutcome(IDLE);
                  }}
                  type="radio"
                  value={preset}
                />
                <span
                  className="text-step-1"
                  style={{ fontFamily: stackOf(preset) }}
                >
                  {t(`presets.${preset}`)}
                </span>
              </label>
            ))}
          </div>
          <div
            className="grid gap-1 rounded-lg border bg-card p-5"
            data-testid="typography-preview"
            style={{ fontFamily: stackOf(shownTypography) }}
          >
            <p className="text-step-2 font-semibold tracking-tight">
              {t("previewHeading", { name: previewName })}
            </p>
            <p className="text-step-0 text-muted-foreground">
              {t("previewBody")}
            </p>
          </div>
        </fieldset>

        <fieldset className="grid gap-3" disabled={!canManage}>
          <legend className="text-sm font-medium">{t("sender")}</legend>
          <p className="text-step--1 text-muted-foreground">
            {t("senderHint")}
          </p>
          <div className="grid gap-5 md:grid-cols-2">
            <Field htmlFor="sender-name" label={t("senderName")}>
              <Input
                autoComplete="off"
                id="sender-name"
                maxLength={80}
                name="senderName"
                onChange={(event) => {
                  setSenderName(event.target.value);
                  setOutcome(IDLE);
                }}
                value={shownSenderName}
              />
            </Field>
            <Field htmlFor="sender-address" label={t("senderAddress")}>
              <Input
                autoComplete="off"
                dir="ltr"
                id="sender-address"
                inputMode="email"
                maxLength={254}
                name="senderAddress"
                onChange={(event) => {
                  setSenderAddress(event.target.value);
                  setOutcome(IDLE);
                }}
                spellCheck={false}
                value={shownSenderAddress}
              />
            </Field>
          </div>
          {saved.senderAddress ? (
            <p className="text-step--1 text-muted-foreground" role="status">
              {emailSender.verified ? t("senderVerified") : t("senderPending")}
            </p>
          ) : null}
        </fieldset>

        <fieldset className="grid gap-3" disabled={!canManage}>
          <legend className="text-sm font-medium">{t("terminology")}</legend>
          <p className="text-step--1 text-muted-foreground">
            {t("terminologyHint")}
          </p>
          <div className="grid gap-4">
            {LABELS.map((label) => (
              <div className="grid gap-2" key={label}>
                <span className="text-step--1 font-medium">
                  {t(`labels.${label}`)}
                </span>
                <div className="grid gap-3 sm:grid-cols-3">
                  {LANGUAGES.map((language) => (
                    <Field
                      htmlFor={`term-${label}-${language}`}
                      key={language}
                      label={t(`languages.${language}`)}
                    >
                      <Input
                        autoComplete="off"
                        dir={language === "ar" ? "rtl" : "ltr"}
                        id={`term-${label}-${language}`}
                        lang={language}
                        maxLength={40}
                        name={`term.${label}.${language}`}
                        onChange={(event) => {
                          setTerms((current) => ({
                            ...current,
                            [termKey(label, language)]: event.target.value,
                          }));
                          setOutcome(IDLE);
                        }}
                        value={termOf(label, language)}
                      />
                    </Field>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={!dirty || pending} type="submit">
              {pending ? t("saving") : t("save")}
            </Button>
            {dirty && !pending ? (
              <Button onClick={discard} type="button" variant="outline">
                {branding("discard")}
              </Button>
            ) : null}
            <IdentityOutcome dirty={dirty} outcome={outcome} />
          </div>
        ) : (
          <FormError>{t("refused")}</FormError>
        )}
      </form>
    </SettingsCard>
  );
}

function IdentityOutcome({
  dirty,
  outcome,
}: {
  dirty: boolean;
  outcome: BrandingOutcome;
}) {
  const t = useTranslations("brandingPresentation.identity");
  switch (outcome.status) {
    case "identitySaved":
      return dirty ? null : <span className="text-success">{t("saved")}</span>;
    case "refused":
      return <FormError>{t("refused")}</FormError>;
    case "invalid": {
      const { field } = outcome.rejection;
      return field === "brandName" ||
        field === "typography" ||
        field === "terminology" ||
        field === "emailSender" ? (
        <FormError>{t(`invalid.${field}`)}</FormError>
      ) : (
        <FormError>{t("failed")}</FormError>
      );
    }
    case "error":
      return <FormError>{t("failed")}</FormError>;
    default:
      return null;
  }
}
