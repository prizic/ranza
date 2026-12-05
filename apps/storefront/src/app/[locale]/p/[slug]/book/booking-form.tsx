"use client";

import Link from "next/link";
import { useCallback, useState, useTransition, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import { Button, Field, FormError, Input, Textarea } from "@ranza/ui";
import { newIdempotencyKey } from "../../../../../lib/idempotency-key";
import { submitBooking } from "../../../../../server/actions";
import type { BookingActionResult } from "../../../../../server/action-results";
import { AntiBotField } from "../../../anti-bot-field";
import { useFieldName } from "../../../lead-form";

/**
 * The guest's details and the one button that takes the room.
 *
 * Adults start at the number searched for and children at none, so the common
 * booking is a name, an email and a tap. The booking is made once however many
 * times the button is pressed: the key is minted when the form opens, a repeat
 * with it returns the booking already made, and the form is replaced by the
 * confirmation only when the database says the room is held (or the request
 * recorded). Every other answer leaves what was typed in place.
 */
export function BookingForm({
  antiBotSiteKey,
  backHref,
  bookingMode,
  capacity,
  endsOn,
  expectedTotalMinor,
  guests,
  slug,
  startsOn,
  unitId,
}: {
  antiBotSiteKey: string | null;
  backHref: string;
  bookingMode: "instant_confirmed" | "request_only";
  capacity: number;
  endsOn: string;
  expectedTotalMinor: number;
  guests: number;
  slug: string;
  startsOn: string;
  unitId: string;
}) {
  const t = useTranslations();
  const locale = useLocale() as SupportedLocale;
  const [key] = useState(newIdempotencyKey);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<BookingActionResult | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((next: string | null) => setToken(next), []);

  if (result && (result.kind === "booked" || result.kind === "requested")) {
    const booked = result.kind === "booked";
    return (
      <section
        aria-live="polite"
        className="grid gap-5 border-t border-border pt-8"
        role="status"
      >
        <h2 className="text-3xl font-semibold tracking-tight">
          {booked ? t("booking.bookedTitle") : t("booking.requestedTitle")}
        </h2>
        <p className="text-lg">
          {t(booked ? "booking.bookedBody" : "booking.requestedBody", {
            unit: result.unitName,
            property: result.propertyName,
            nights: t("property.nights", { count: result.nights }),
          })}
        </p>
        <div className="grid gap-1">
          <p className="text-sm text-muted-foreground">{t("booking.code")}</p>
          <p
            className="font-mono text-3xl font-semibold tracking-wider"
            dir="ltr"
          >
            {result.confirmationCode}
          </p>
        </div>
        <p className="text-muted-foreground">
          {formatMoney(result.totalMinor, result.currency, locale)} ·{" "}
          {result.startsOn} → {result.endsOn}
        </p>
        <p className="text-muted-foreground">{t("booking.keepCode")}</p>
      </section>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    start(async () => {
      setResult(
        await submitBooking({
          slug,
          unitId,
          startsOn,
          endsOn,
          adults: Number(text("adults")),
          children: Number(text("children")),
          firstName: text("firstName"),
          lastName: text("lastName"),
          email: text("email"),
          phone: text("phone") || null,
          notes: text("notes") || null,
          expectedTotalMinor,
          locale,
          idempotencyKey: key,
          antiBotToken: token,
        }),
      );
    });
  }

  return (
    <form className="grid gap-5" onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field htmlFor="firstName" label={t("booking.firstName")}>
          <Input
            autoComplete="given-name"
            id="firstName"
            maxLength={60}
            name="firstName"
            required
          />
        </Field>
        <Field htmlFor="lastName" label={t("booking.lastName")}>
          <Input
            autoComplete="family-name"
            id="lastName"
            maxLength={59}
            name="lastName"
            required
          />
        </Field>
        <Field htmlFor="email" label={t("form.email")}>
          <Input
            autoComplete="email"
            id="email"
            inputMode="email"
            name="email"
            required
            type="email"
          />
        </Field>
        <Field
          htmlFor="phone"
          hint={t("form.optional")}
          label={t("form.phone")}
        >
          <Input
            autoComplete="tel"
            id="phone"
            inputMode="tel"
            name="phone"
            type="tel"
          />
        </Field>
        <Field htmlFor="adults" label={t("booking.adults")}>
          <Input
            defaultValue={guests}
            id="adults"
            inputMode="numeric"
            max={capacity}
            min={1}
            name="adults"
            required
            type="number"
          />
        </Field>
        <Field htmlFor="children" label={t("booking.children")}>
          <Input
            defaultValue={0}
            id="children"
            inputMode="numeric"
            max={capacity}
            min={0}
            name="children"
            required
            type="number"
          />
        </Field>
      </div>
      <Field
        htmlFor="notes"
        hint={t("form.optional")}
        label={t("booking.notes")}
      >
        <Textarea id="notes" maxLength={2000} name="notes" rows={3} />
      </Field>
      <AntiBotField onToken={onToken} siteKey={antiBotSiteKey} />
      <BookingRefusal backHref={backHref} result={result} />
      <div className="flex flex-wrap items-center gap-4">
        <Button
          disabled={pending || (antiBotSiteKey !== null && token === null)}
          type="submit"
        >
          {pending
            ? t("booking.working")
            : bookingMode === "request_only"
              ? t("booking.confirmRequest")
              : t("booking.confirm")}
        </Button>
        <Link
          className="font-medium text-primary-text underline"
          href={backHref}
        >
          {t("booking.chooseAnother")}
        </Link>
      </div>
    </form>
  );
}

function BookingRefusal({
  backHref,
  result,
}: {
  backHref: string;
  result: BookingActionResult | null;
}) {
  const t = useTranslations();
  const fieldName = useFieldName();
  if (!result || result.kind === "booked" || result.kind === "requested")
    return null;
  const message = (() => {
    switch (result.kind) {
      case "unavailable":
        return t("booking.unavailable");
      case "price_changed":
        return t("booking.priceChanged");
      case "idempotency_conflict":
        return t("booking.conflict");
      case "rate_limited":
        return t("form.rateLimited");
      case "verification_failed":
        return t("form.verification");
      case "not_found":
        return t("booking.notFound");
      case "invalid":
        return t("form.invalid", { field: fieldName(result.field) });
      case "error":
        return result.reference
          ? t("form.errorReference", { reference: result.reference })
          : t("form.error");
    }
  })();
  return (
    <div className="grid gap-2">
      <FormError>{message}</FormError>
      {result.kind === "unavailable" || result.kind === "price_changed" ? (
        <Link
          className="w-fit font-medium text-primary-text underline"
          href={backHref}
        >
          {t("booking.chooseAnother")}
        </Link>
      ) : null}
    </div>
  );
}
