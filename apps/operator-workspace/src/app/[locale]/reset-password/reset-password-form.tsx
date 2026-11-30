"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label } from "@ranza/ui";
import { post, refusalOf } from "../../../lib/auth-client";

const LABEL = "text-sm font-semibold text-foreground";
const FIELD =
  "h-13 rounded-md bg-card px-4 text-base shadow-none md:text-[15px]";
const SUBMIT = "h-13 w-full rounded-md text-[15px] font-medium";
const ERROR =
  "rounded-lg border border-danger/15 bg-danger-soft p-3 text-sm font-medium text-danger";

/** Better Auth's default minimum, and the one `accept-invitation` asks for too. */
const MIN_PASSWORD_LENGTH = 8;

type Failure =
  "mismatch" | "too_short" | "invalid_link" | "throttled" | "unavailable";

/** Better Auth's code for a token that is unknown, expired or already used. */
async function codeOfResponse(response: Response): Promise<string | undefined> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  return typeof body === "object" &&
    body !== null &&
    "code" in body &&
    typeof body.code === "string"
    ? body.code
    : undefined;
}

/**
 * Saving the new password. The two fields must agree before anything is sent,
 * so a typo does not lock somebody out of the account they came here to get
 * back into. A link that no longer works is said plainly and offers a new one,
 * because the person's next step is not to retype the same password.
 */
export function ResetPasswordForm({
  locale,
  token,
}: {
  locale: string;
  token: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<Failure | null>(
    token ? null : "invalid_link",
  );
  const [pending, setPending] = useState(false);
  const [revealed, setRevealed] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFailure("too_short");
      return;
    }
    if (password !== String(form.get("confirmation") ?? "")) {
      setFailure("mismatch");
      return;
    }
    setPending(true);
    setFailure(null);

    const response = await post(
      "/api/auth/reset-password",
      { newPassword: password, token },
      "password-reset",
    );

    if (response?.ok) {
      router.replace(`/${locale}/sign-in?reset=done`);
      return;
    }
    setPending(false);
    if (response === null) {
      setFailure("unavailable");
      return;
    }
    const code = await codeOfResponse(response);
    if (code === "INVALID_TOKEN") {
      setFailure("invalid_link");
    } else if (code === "PASSWORD_TOO_SHORT") {
      setFailure("too_short");
    } else {
      const refusal = await refusalOf(response, "password-reset");
      setFailure(refusal.failure === "throttled" ? "throttled" : "unavailable");
    }
  }

  const said: Record<Failure, string> = {
    mismatch: t("resetMismatch"),
    too_short: t("resetTooShort", { min: MIN_PASSWORD_LENGTH }),
    invalid_link: t("resetInvalidLink"),
    throttled: t("signInThrottled"),
    unavailable: t("resetUnavailable"),
  };

  if (failure === "invalid_link") {
    return (
      <div className="grid gap-5">
        <FormError className={ERROR}>{said.invalid_link}</FormError>
        <Button asChild className={SUBMIT}>
          <Link href={`/${locale}/forgot-password`}>{t("requestNewLink")}</Link>
        </Button>
        <Button asChild className="text-muted-foreground" variant="ghost">
          <Link href={`/${locale}/sign-in`}>{t("backToSignIn")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form className="grid gap-5" noValidate onSubmit={save}>
      {failure ? (
        <FormError className={ERROR}>{said[failure]}</FormError>
      ) : null}
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="password">
          {t("newPassword")}
        </Label>
        <div className="relative">
          <Input
            aria-invalid={failure === "too_short" || undefined}
            autoComplete="new-password"
            autoFocus
            className={`${FIELD} pe-12`}
            id="password"
            maxLength={128}
            name="password"
            type={revealed ? "text" : "password"}
          />
          <Button
            aria-label={revealed ? t("hidePassword") : t("showPassword")}
            className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => setRevealed((shown) => !shown)}
            size="icon"
            type="button"
            variant="ghost"
          >
            {revealed ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      </div>
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="confirmation">
          {t("confirmPassword")}
        </Label>
        <Input
          aria-invalid={failure === "mismatch" || undefined}
          autoComplete="new-password"
          className={FIELD}
          id="confirmation"
          maxLength={128}
          name="confirmation"
          type={revealed ? "text" : "password"}
        />
      </div>
      <Button className={`mt-2 ${SUBMIT}`} disabled={pending} type="submit">
        {pending ? t("resetSubmitting") : t("resetSubmit")}
      </Button>
      <Button asChild className="text-muted-foreground" variant="ghost">
        <Link href={`/${locale}/sign-in`}>{t("backToSignIn")}</Link>
      </Button>
    </form>
  );
}
