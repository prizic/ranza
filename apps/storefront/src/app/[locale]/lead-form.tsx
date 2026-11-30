"use client";

import { useCallback, useState, useTransition, type FormEvent } from "react";
import { useLocale, useMessages, useTranslations } from "next-intl";
import { Button, Field, FormError, Input, Textarea } from "@ranza/ui";
import { submitLead } from "../../server/actions";
import type { LeadActionResult } from "../../server/action-results";
import { AntiBotField } from "./anti-bot-field";

/**
 * One form for the two things a visitor may ask without an account: a demo of
 * the product (on the product's own address) and a question to a Property (on
 * its page). They differ in what they ask for and where the answer goes, and
 * nothing else, so they share this.
 *
 * A refusal is said in words and the form keeps what was typed; only a request
 * the database accepted replaces it.
 */
export function LeadForm({
  antiBotSiteKey,
  kind,
  slug,
}: {
  antiBotSiteKey: string | null;
  kind: "platform_demo" | "property_inquiry";
  slug: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale() as "tr" | "en" | "ar";
  const [pending, start] = useTransition();
  const [result, setResult] = useState<LeadActionResult | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((next: string | null) => setToken(next), []);
  const demo = kind === "platform_demo";

  if (result?.kind === "accepted") {
    return (
      <div className="grid gap-2" role="status">
        <h3 className="text-xl font-semibold">
          {demo ? t("demo.sentTitle") : t("property.inquirySentTitle")}
        </h3>
        <p className="text-muted-foreground">
          {demo ? t("demo.sentBody") : t("property.inquirySentBody")}
        </p>
      </div>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    const count = text("propertyCount");
    start(async () => {
      setResult(
        await submitLead({
          kind,
          slug,
          fullName: text("fullName"),
          email: text("email"),
          phone: text("phone") || null,
          companyName: text("companyName") || null,
          propertyCount: count ? Number(count) : null,
          locale,
          message: text("message") || null,
          antiBotToken: token,
        }),
      );
    });
  }

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <Field htmlFor={`${kind}-fullName`} label={t("form.fullName")}>
        <Input
          autoComplete="name"
          id={`${kind}-fullName`}
          maxLength={120}
          name="fullName"
          required
        />
      </Field>
      <Field htmlFor={`${kind}-email`} label={t("form.email")}>
        <Input
          autoComplete="email"
          id={`${kind}-email`}
          inputMode="email"
          name="email"
          required
          type="email"
        />
      </Field>
      <Field
        htmlFor={`${kind}-phone`}
        hint={t("form.optional")}
        label={t("form.phone")}
      >
        <Input
          autoComplete="tel"
          id={`${kind}-phone`}
          inputMode="tel"
          name="phone"
          type="tel"
        />
      </Field>
      {demo ? (
        <>
          <Field
            htmlFor="demo-company"
            hint={t("form.optional")}
            label={t("demo.company")}
          >
            <Input
              autoComplete="organization"
              id="demo-company"
              maxLength={120}
              name="companyName"
            />
          </Field>
          <Field
            htmlFor="demo-properties"
            hint={t("form.optional")}
            label={t("demo.properties")}
          >
            <Input
              id="demo-properties"
              inputMode="numeric"
              max={10000}
              min={1}
              name="propertyCount"
              type="number"
            />
          </Field>
        </>
      ) : null}
      <Field
        htmlFor={`${kind}-message`}
        {...(demo ? { hint: t("form.optional") } : {})}
        label={t("form.message")}
      >
        <Textarea
          id={`${kind}-message`}
          maxLength={2000}
          name="message"
          required={!demo}
          rows={4}
        />
      </Field>
      <AntiBotField onToken={onToken} siteKey={antiBotSiteKey} />
      <LeadRefusal result={result} />
      <Button
        className="w-fit"
        disabled={pending || (antiBotSiteKey !== null && token === null)}
        type="submit"
      >
        {pending ? t("form.sending") : t("form.send")}
      </Button>
    </form>
  );
}

function LeadRefusal({ result }: { result: LeadActionResult | null }) {
  const t = useTranslations();
  const fieldName = useFieldName();
  if (!result || result.kind === "accepted") return null;
  switch (result.kind) {
    case "rate_limited":
      return <FormError>{t("form.rateLimited")}</FormError>;
    case "verification_failed":
      return <FormError>{t("form.verification")}</FormError>;
    case "not_found":
      return <FormError>{t("booking.notFound")}</FormError>;
    case "invalid":
      return (
        <FormError>
          {t("form.invalid", { field: fieldName(result.field) })}
        </FormError>
      );
    case "error":
      return (
        <FormError>
          {result.reference
            ? t("form.errorReference", { reference: result.reference })
            : t("form.error")}
        </FormError>
      );
  }
}

/**
 * The word for a field the server named, or a general one when it is not a
 * field a visitor sees. Looked up by name at run time, since the server's
 * answer is data and not a key the type system could check.
 */
export function useFieldName(): (field: string) => string {
  const names = useMessages().fieldNames as Record<string, string>;
  return (field) => names[field] ?? names.booking ?? field;
}
