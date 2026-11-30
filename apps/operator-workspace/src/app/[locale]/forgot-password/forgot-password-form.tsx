"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label } from "@ranza/ui";
import { post, refusalOf, type Refusal } from "../../../lib/auth-client";

const LABEL = "text-sm font-semibold text-foreground";
const FIELD =
  "h-13 rounded-md bg-card px-4 text-base shadow-none md:text-[15px]";
const SUBMIT = "h-13 w-full rounded-md text-[15px] font-medium";
const ERROR =
  "rounded-lg border border-danger/15 bg-danger-soft p-3 text-sm font-medium text-danger";
const NOTICE =
  "rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground";

/** Whole minutes a reset link works for. Said to the person; enforced by `@ranza/auth`. */
const LINK_LIFETIME_MINUTES = 60;

/**
 * Asks for the link, and says the same thing whether or not the address has an
 * account: an answer that differed would confirm which addresses are
 * registered (ADR 0069). The only refusals worth saying are the ones that are
 * about the request and not the address: too many of them, or the service
 * not working at all.
 */
export function ForgotPasswordForm({ locale }: { locale: string }) {
  const t = useTranslations();
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<Refusal | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (waitSeconds <= 0) return;
    const tick = setTimeout(() => setWaitSeconds(waitSeconds - 1), 1000);
    return () => clearTimeout(tick);
  }, [waitSeconds]);
  const waiting = waitSeconds > 0;

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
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
    const refusal = await refusalOf(response, "password-reset-request");
    setFailure(refusal);
    setWaitSeconds(
      refusal.failure === "throttled" ? (refusal.retryAfter ?? 0) : 0,
    );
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

  return (
    <form className="grid gap-5" onSubmit={request}>
      {failure ? (
        <FormError className={ERROR}>
          {failure.failure === "throttled"
            ? failure.retryAfter === null
              ? t("signInThrottled")
              : t("signInThrottledAfter", {
                  seconds: waiting ? waitSeconds : failure.retryAfter,
                })
            : t("forgotUnavailable")}
        </FormError>
      ) : null}
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="email">
          {t("email")}
        </Label>
        <Input
          autoComplete="username"
          autoFocus
          className={FIELD}
          id="email"
          name="email"
          required
          type="email"
        />
      </div>
      <Button
        className={`mt-2 ${SUBMIT}`}
        disabled={pending || waiting}
        type="submit"
      >
        {pending ? t("forgotSubmitting") : t("forgotSubmit")}
      </Button>
      <Button asChild className="text-muted-foreground" variant="ghost">
        <Link href={`/${locale}/sign-in`}>{t("backToSignIn")}</Link>
      </Button>
    </form>
  );
}
