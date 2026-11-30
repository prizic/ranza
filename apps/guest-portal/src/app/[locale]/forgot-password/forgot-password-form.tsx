"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label } from "@ranza/ui";
import { post } from "../../../lib/auth-request";
import { ERROR, FIELD, LABEL, SUBMIT } from "../form-classes";

const NOTICE =
  "rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground";

/** Whole minutes a reset link works for. Said to the person; enforced by `@ranza/auth`. */
const LINK_LIFETIME_MINUTES = 60;

type Failure = "missing" | "throttled" | "unavailable";

/**
 * Asks for the link, and says the same thing whether or not the address has an
 * account: an answer that differed would confirm which addresses are
 * registered (ADR 0069). The only refusals worth saying are about the request
 * and not the address: too many of them, or the service not working at all.
 */
export function ForgotPasswordForm({ locale }: { locale: string }) {
  const t = useTranslations();
  const emailField = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    if (!email.trim()) {
      setFailure("missing");
      emailField.current?.focus();
      return;
    }
    setPending(true);
    setFailure(null);

    const response = await post(
      "/api/auth/request-password-reset",
      { email: email.trim(), redirectTo: `/${locale}/reset-password` },
      "password-reset-request",
    );

    setPending(false);
    if (response?.ok) {
      setSent(true);
      return;
    }
    if (response !== null && response.status !== 429) {
      const body: unknown = await response
        .json()
        .catch((error: unknown) => error);
      console.error(
        "password-reset-request refused unexpectedly",
        response.status,
        body,
      );
    }
    setFailure(response?.status === 429 ? "throttled" : "unavailable");
    emailField.current?.focus();
  }

  if (sent) {
    return (
      <div className="grid gap-5">
        <p className={NOTICE} role="status">
          {t("forgotSent", { minutes: LINK_LIFETIME_MINUTES })}
        </p>
        <Button asChild className={SUBMIT} variant="outline">
          <Link href={`/${locale}/sign-in`}>{t("backToSignIn")}</Link>
        </Button>
      </div>
    );
  }

  const said: Record<Failure, string> = {
    missing: t("recoveryEmailMissing"),
    throttled: t("signInThrottled"),
    unavailable: t("forgotUnavailable"),
  };

  return (
    <form className="grid gap-5" noValidate onSubmit={request}>
      {failure ? (
        <FormError className={ERROR}>{said[failure]}</FormError>
      ) : null}
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="email">
          {t("email")}
        </Label>
        <Input
          aria-invalid={failure === "missing" || undefined}
          autoComplete="username"
          autoFocus
          className={FIELD}
          id="email"
          name="email"
          ref={emailField}
          type="email"
        />
      </div>
      <Button className={`mt-2 ${SUBMIT}`} disabled={pending} type="submit">
        {pending ? t("forgotSubmitting") : t("forgotSubmit")}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {t("signInHelp")}
      </p>
      <Button asChild className="text-muted-foreground" variant="ghost">
        <Link href={`/${locale}/sign-in`}>{t("backToSignIn")}</Link>
      </Button>
    </form>
  );
}
