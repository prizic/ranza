"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff } from "lucide-react";
import { Button, Field, FormError, Input } from "@ranza/ui";
import { post, refusalOf, type Refusal } from "../../../../lib/auth-client";

/** Better Auth's own bounds, so the form refuses what the server would. */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

type Problem = Refusal | { failure: "differ" };

/**
 * Changing a password the person knows (OA-NB-02).
 *
 * Every other session ends with it, because changing a password is what
 * somebody does when they think somebody else has it; this one is kept, so
 * the person who changed it is not signed out for having done so. A
 * forgotten password is the sign-in page's "Forgot password?", not this.
 *
 * Length and the repeated password are checked here first, with the server's
 * own limits, so the common slip is said without a round trip; the server
 * still decides, and its answer goes through the same reader the sign-in
 * form uses, so a dropped connection is never called a wrong password.
 */
export function ChangePasswordPanel() {
  const t = useTranslations();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const [changed, setChanged] = useState(false);
  const [revealed, setRevealed] = useState(false);

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    setChanged(false);

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setProblem({ failure: "too_short", retryAfter: null });
      return;
    }
    if (newPassword.length > MAX_PASSWORD_LENGTH) {
      setProblem({ failure: "too_long", retryAfter: null });
      return;
    }
    if (newPassword !== String(data.get("confirmation") ?? "")) {
      setProblem({ failure: "differ" });
      return;
    }

    setPending(true);
    setProblem(null);
    try {
      const response = await post(
        "/api/auth/change-password",
        { currentPassword, newPassword, revokeOtherSessions: true },
        "change-password",
      );
      if (response?.ok) {
        form.reset();
        setChanged(true);
        return;
      }
      setProblem(await refusalOf(response, "change-password"));
    } finally {
      setPending(false);
    }
  }

  function said(shown: Problem): string {
    switch (shown.failure) {
      case "differ":
        return t("resetMismatch");
      case "mismatch":
        return t("currentPasswordWrong");
      case "too_short":
        return t("resetTooShort", { min: MIN_PASSWORD_LENGTH });
      case "too_long":
        return t("passwordTooLong", { max: MAX_PASSWORD_LENGTH });
      case "throttled":
        return shown.retryAfter === null
          ? t("signInThrottled")
          : t("signInThrottledAfter", { seconds: shown.retryAfter });
      default:
        return t("requestUnavailable");
    }
  }

  const currentWrong = problem?.failure === "mismatch" || undefined;
  const newWrong =
    (problem !== null &&
      ["too_short", "too_long", "differ"].includes(problem.failure)) ||
    undefined;
  const type = revealed ? "text" : "password";

  return (
    <section aria-labelledby="change-password" className="max-w-prose pt-7">
      <h2 className="text-step-1 font-normal" id="change-password">
        {t("changePassword")}
      </h2>
      <p className="mt-2 text-muted-foreground">{t("changePasswordSummary")}</p>

      {changed ? (
        <p
          className="mt-4 rounded-lg border border-border bg-secondary p-3 text-secondary-foreground"
          role="status"
        >
          {t("passwordChanged")}
        </p>
      ) : null}

      <form
        className="mt-6 grid max-w-xs gap-4"
        noValidate
        onSubmit={(event) => void change(event)}
      >
        <Field htmlFor="current-password" label={t("currentPassword")}>
          <div className="relative">
            <Input
              aria-invalid={currentWrong}
              autoComplete="current-password"
              className="pe-12"
              id="current-password"
              name="currentPassword"
              required
              type={type}
            />
            <Button
              aria-label={revealed ? t("hidePassword") : t("showPassword")}
              aria-pressed={revealed}
              className="absolute end-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setRevealed((shown) => !shown)}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              {revealed ? <EyeOff /> : <Eye />}
            </Button>
          </div>
        </Field>
        <Field htmlFor="new-password" label={t("newPassword")}>
          <Input
            aria-invalid={newWrong}
            autoComplete="new-password"
            id="new-password"
            maxLength={MAX_PASSWORD_LENGTH}
            minLength={MIN_PASSWORD_LENGTH}
            name="newPassword"
            required
            type={type}
          />
        </Field>
        <Field htmlFor="confirm-new-password" label={t("confirmPassword")}>
          <Input
            aria-invalid={problem?.failure === "differ" || undefined}
            autoComplete="new-password"
            id="confirm-new-password"
            name="confirmation"
            required
            type={type}
          />
        </Field>
        {problem ? <FormError>{said(problem)}</FormError> : null}
        <Button disabled={pending} type="submit">
          {pending ? t("changePasswordSubmitting") : t("changePasswordSubmit")}
        </Button>
      </form>
    </section>
  );
}
