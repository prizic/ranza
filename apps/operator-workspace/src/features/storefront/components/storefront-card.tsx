"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Globe } from "lucide-react";
import type { ListingSettings } from "@ranza/direct-booking";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Checkbox,
  Field,
  FormError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@ranza/ui";
import { SettingsCard } from "../../configuration/components/settings-card";
import {
  saveStorefrontListing,
  type StorefrontOutcome,
} from "../../../server/storefront";

const IDLE: StorefrontOutcome = { status: "idle" };
const LANGUAGES = ["tr", "en", "ar"] as const;
const MODES = ["instant_confirmed", "request_only"] as const;
const TURKISH_FOLD: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
};

/** A first address to offer from a Property's name: `Deniz Otel Kadıköy` → `deniz-otel-kadikoy`. */
export function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[çğıöşü]/g, (letter) => TURKISH_FOLD[letter] ?? letter)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * The Property's public page (ADR 0082): its address, whether it is published,
 * how a booking is taken, and the words in three languages.
 *
 * The switch to publish is the one thing here that depends on more than the
 * configuration permission: it needs Direct booking switched on at this Property,
 * which the Feature Configuration card above controls. Where it is off the page
 * can still be written, and the card says why it cannot be published, instead
 * of a switch that fails when pressed.
 */
export function StorefrontCard({
  locale,
  mayConfigure,
  propertyId,
  propertyName,
  settings,
}: {
  locale: SupportedLocale;
  mayConfigure: boolean;
  propertyId: string;
  propertyName: string;
  settings: ListingSettings & { origin: string | null };
}) {
  const t = useTranslations("storefront");
  const { listing, directBookingAvailable, origin } = settings;
  const [published, setPublished] = useState(listing?.isPublished ?? false);
  const [mode, setMode] = useState(listing?.bookingMode ?? "instant_confirmed");
  const [outcome, setOutcome] = useState<StorefrontOutcome>(IDLE);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const readOnly = !mayConfigure;
  const address =
    origin && listing ? `${origin}/${locale}/p/${listing.slug}` : null;

  function submit(form: FormData) {
    form.set("locale", locale);
    form.set("propertyId", propertyId);
    form.set("isPublished", String(published));
    form.set("bookingMode", mode);
    start(async () => {
      const answer = await saveStorefrontListing(IDLE, form);
      setOutcome(answer);
    });
  }

  async function copy() {
    if (!address) return;
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const message =
    outcome.status === "saved" || outcome.status === "unchanged"
      ? t(`outcomes.${outcome.status}`)
      : outcome.status === "refused"
        ? t(`outcomes.${outcome.reason}`)
        : outcome.status === "signedOut" || outcome.status === "error"
          ? t(`outcomes.${outcome.status}`)
          : null;

  return (
    <SettingsCard
      hint={t("hint")}
      icon={Globe}
      id="storefront"
      title={t("title")}
    >
      <form action={submit} className="grid gap-6">
        {readOnly ? (
          <p className="text-step--1 text-muted-foreground">{t("readOnly")}</p>
        ) : null}
        {!directBookingAvailable ? (
          <p className="max-w-prose text-step--1 text-muted-foreground">
            {t("notSwitchedOn")}
          </p>
        ) : null}

        {address ? (
          <div className="grid gap-1">
            <p className="text-step--1 font-medium">{t("address")}</p>
            <div className="flex flex-wrap items-center gap-3">
              <code
                className="rounded-md bg-muted px-2 py-1 text-step--1"
                dir="ltr"
              >
                {address}
              </code>
              <Button onClick={copy} size="sm" type="button" variant="outline">
                {copied ? t("copied") : t("copy")}
              </Button>
              {listing?.isPublished ? (
                <a
                  className="text-step--1 font-medium text-primary-text underline"
                  href={address}
                  rel="noreferrer"
                  target="_blank"
                >
                  {t("openPage")}
                </a>
              ) : (
                <span className="text-step--1 text-muted-foreground">
                  {t("notPublishedYet")}
                </span>
              )}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            hint={t("slugHint")}
            htmlFor="storefront-slug"
            label={t("slug")}
          >
            <Input
              aria-describedby="storefront-slug-hint"
              autoComplete="off"
              defaultValue={listing?.slug ?? slugFromName(propertyName)}
              dir="ltr"
              disabled={readOnly}
              id="storefront-slug"
              maxLength={64}
              name="slug"
              required
            />
          </Field>
          <Field
            hint={t(`modeHints.${mode}`)}
            htmlFor="storefront-mode"
            label={t("mode")}
          >
            <Select
              disabled={readOnly}
              onValueChange={(value) =>
                setMode(value as (typeof MODES)[number])
              }
              value={mode}
            >
              <SelectTrigger
                aria-describedby="storefront-mode-hint"
                id="storefront-mode"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODES.map((candidate) => (
                  <SelectItem key={candidate} value={candidate}>
                    {t(`modes.${candidate}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            aria-describedby="storefront-published-hint"
            checked={published}
            disabled={readOnly || (!directBookingAvailable && !published)}
            id="storefront-published"
            onCheckedChange={(checked) => setPublished(checked === true)}
          />
          <div className="grid gap-1">
            <Label htmlFor="storefront-published">{t("published")}</Label>
            <p
              className="text-step--1 text-muted-foreground"
              id="storefront-published-hint"
            >
              {t("publishedHint")}
            </p>
          </div>
        </div>

        {(
          [
            ["headline", "headline", Input, 120],
            ["description", "description", Textarea, 2000],
            ["cancellation", "cancellation", Textarea, 1000],
          ] as const
        ).map(([key, label, Control, max]) => (
          <fieldset className="grid gap-3" key={key}>
            <legend className="mb-1 text-step-0 font-semibold">
              {t(label)}
            </legend>
            <div className="grid gap-3 lg:grid-cols-3">
              {LANGUAGES.map((language) => {
                const field =
                  key === "cancellation"
                    ? listing?.cancellationPolicy[language]
                    : listing?.[key][language];
                return (
                  <Field
                    htmlFor={`storefront-${key}-${language}`}
                    key={language}
                    label={t(`languages.${language}`)}
                  >
                    <Control
                      defaultValue={field ?? ""}
                      dir={language === "ar" ? "rtl" : "ltr"}
                      disabled={readOnly}
                      id={`storefront-${key}-${language}`}
                      maxLength={max}
                      name={`${key}_${language}`}
                      {...(Control === Textarea ? { rows: 4 } : {})}
                    />
                  </Field>
                );
              })}
            </div>
          </fieldset>
        ))}

        <div className="grid gap-4 sm:grid-cols-4">
          <Field htmlFor="storefront-city" label={t("city")}>
            <Input
              defaultValue={listing?.city ?? ""}
              disabled={readOnly}
              id="storefront-city"
              maxLength={80}
              name="city"
            />
          </Field>
          <Field htmlFor="storefront-country" label={t("country")}>
            <Input
              defaultValue={listing?.countryCode ?? "TR"}
              dir="ltr"
              disabled={readOnly}
              id="storefront-country"
              maxLength={2}
              name="countryCode"
              required
            />
          </Field>
          <Field htmlFor="storefront-checkin" label={t("checkIn")}>
            <Input
              defaultValue={listing?.checkInTime ?? "14:00"}
              disabled={readOnly}
              id="storefront-checkin"
              name="checkInTime"
              required
              type="time"
            />
          </Field>
          <Field htmlFor="storefront-checkout" label={t("checkOut")}>
            <Input
              defaultValue={listing?.checkOutTime ?? "12:00"}
              disabled={readOnly}
              id="storefront-checkout"
              name="checkOutTime"
              required
              type="time"
            />
          </Field>
        </div>

        {!readOnly ? (
          <div className="grid max-w-md gap-1">
            <Field
              hint={t("reasonHint")}
              htmlFor="storefront-reason"
              label={t("reason")}
            >
              <Input
                autoComplete="off"
                id="storefront-reason"
                maxLength={2000}
                name="reason"
              />
            </Field>
          </div>
        ) : null}

        <div aria-live="polite" role="status">
          {message ? (
            outcome.status === "saved" || outcome.status === "unchanged" ? (
              <p className="text-step--1 text-success">{message}</p>
            ) : (
              <FormError>{message}</FormError>
            )
          ) : null}
        </div>

        {!readOnly ? (
          <div>
            <Button disabled={pending} type="submit">
              {pending ? t("saving") : t("save")}
            </Button>
          </div>
        ) : null}
      </form>
    </SettingsCard>
  );
}
