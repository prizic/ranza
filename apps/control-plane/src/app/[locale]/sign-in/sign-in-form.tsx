"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label } from "@ranza/ui";
import { post, refusalOf, type Refusal } from "../../../lib/auth-client";
import { ERROR, FIELD, LABEL, SUBMIT } from "../form-classes";

/**
 * Posts to the Better Auth route handler, which is what sets the session
 * cookie. Nothing about the credential is handled here beyond passing it on.
 *
 * Two steps, because for an operator a correct password is never a session: the
 * account has a second factor, so the answer is `twoFactorRedirect` and the code
 * completes the sign-in. (An operator who has not enrolled yet gets a session
 * from the password alone, and the server then sends them to enrol: see
 * `src/server/viewer.ts`.) A six-digit code is from the authenticator app,
 * anything else is one of the backup codes; one field, because asking somebody
 * to classify their own code before typing it is a worse question than reading
 * it afterwards.
 *
 * A refusal says only that it did not match, at either step: "no such account"
 * and "wrong password" must not be told apart. What is not a refusal says what
 * it is instead — too many attempts, a spent challenge, or signing in not
 * working — because telling somebody their password is wrong when it is not
 * sends them to try again and be refused for longer.
 */
export function SignInForm({ redirectTo }: { redirectTo: string }) {
  const t = useTranslations();
  const router = useRouter();
  const emailField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const [challenging, setChallenging] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | "missing" | null>(null);
  const [pending, setPending] = useState(false);
  const [revealed, setRevealed] = useState(false);

  // A refusal disables the button that had focus, which drops focus to the
  // page; the field the person types in next is where it belongs.
  useEffect(() => {
    if (refusal === null) return;
    (challenging ? codeField : emailField).current?.focus();
  }, [refusal, challenging]);

  function complete() {
    // Left pending through the redirect: the shell reads the session on the
    // server, so the cached tree has to go before anything is shown.
    router.replace(redirectTo);
    router.refresh();
  }

  function said(mismatch: "signInFailed" | "challengeFailed"): string | null {
    if (refusal === null) return null;
    if (refusal === "missing") {
      return t(challenging ? "codeMissing" : "signInMissing");
    }
    switch (refusal.failure) {
      case "mismatch":
        return t(mismatch);
      case "expired":
        return t("challengeExpired");
      case "throttled":
        return refusal.retryAfter === null
          ? t("signInThrottled")
          : t("signInThrottledAfter", { seconds: refusal.retryAfter });
      default:
        return t("signInUnavailable");
    }
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!String(form.get("email") ?? "").trim() || !form.get("password")) {
      setRefusal("missing");
      return;
    }
    setPending(true);
    setRefusal(null);
    setRevealed(false);

    const response = await post(
      "/api/auth/sign-in/email",
      { email: form.get("email"), password: form.get("password") },
      "sign-in",
    );

    if (!response?.ok) {
      const failed = await refusalOf(response, "sign-in");
      setPending(false);
      setRefusal(failed);
      return;
    }

    const body = (await response.json().catch(() => null)) as {
      twoFactorRedirect?: boolean;
    } | null;

    if (body?.twoFactorRedirect) {
      setPending(false);
      setChallenging(true);
      return;
    }
    complete();
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    if (!code.trim()) {
      setRefusal("missing");
      return;
    }
    setPending(true);
    setRefusal(null);

    const endpoint = /^\d{6}$/.test(code.trim())
      ? "/api/auth/two-factor/verify-totp"
      : "/api/auth/two-factor/verify-backup-code";
    const response = await post(endpoint, { code: code.trim() }, "sign-in");

    if (!response?.ok) {
      const failed = await refusalOf(response, "sign-in");
      setPending(false);
      // A spent challenge cannot be answered, so back to the password, which
      // starts a new one.
      if (failed.failure === "expired") setChallenging(false);
      setRefusal(failed);
      return;
    }
    complete();
  }

  const mismatched =
    refusal !== null && refusal !== "missing" && refusal.failure === "mismatch";

  if (challenging) {
    const message = said("challengeFailed");
    return (
      <form className="grid gap-5" noValidate onSubmit={verify}>
        <p className="text-sm font-medium text-muted-foreground">
          {t("challengeSummary")}
        </p>
        {message ? <FormError className={ERROR}>{message}</FormError> : null}
        <div className="grid gap-2">
          <Label className={LABEL} htmlFor="code">
            {t("code")}
          </Label>
          <Input
            aria-invalid={mismatched || undefined}
            autoComplete="one-time-code"
            autoFocus
            className={FIELD}
            id="code"
            inputMode="text"
            name="code"
            ref={codeField}
            required
          />
        </div>
        <Button className={SUBMIT} disabled={pending} type="submit">
          {pending ? t("signingIn") : t("verify")}
        </Button>
      </form>
    );
  }

  const message = said("signInFailed");
  return (
    <form className="grid gap-5" noValidate onSubmit={signIn}>
      {message ? <FormError className={ERROR}>{message}</FormError> : null}
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="email">
          {t("email")}
        </Label>
        <Input
          aria-invalid={mismatched || undefined}
          autoComplete="username"
          className={FIELD}
          id="email"
          name="email"
          ref={emailField}
          required
          type="email"
        />
      </div>
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="password">
          {t("password")}
        </Label>
        <div className="relative">
          <Input
            aria-invalid={mismatched || undefined}
            autoComplete="current-password"
            className={`${FIELD} pe-12`}
            id="password"
            name="password"
            required
            type={revealed ? "text" : "password"}
          />
          <Button
            aria-label={revealed ? t("hidePassword") : t("showPassword")}
            className="absolute end-1 top-1/2 size-11 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => setRevealed((shown) => !shown)}
            size="icon"
            type="button"
            variant="ghost"
          >
            {revealed ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      </div>
      <Button className={`mt-2 ${SUBMIT}`} disabled={pending} type="submit">
        {pending ? t("signingIn") : t("signIn")}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {t("signInHelp")}
      </p>
    </form>
  );
}
