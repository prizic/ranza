"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import { post } from "../../../lib/auth-request";
import { SUBMIT } from "../form-classes";

/**
 * Ends a suspended person's session, on the server, and leaves for the sign-in
 * page, so a shared phone is handed back to nobody. A server that did not
 * answer leaves them signed in, and says so.
 */
export function SuspendedSignOut({ signInHref }: { signInHref: string }) {
  const t = useTranslations();
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  async function signOut(): Promise<void> {
    if (state === "working") return;
    setState("working");
    const response = await post("/api/auth/sign-out", {}, "sign-out");
    if (response === null || response.status >= 500) {
      console.error("sign-out did not end the session", response?.status);
      setState("failed");
      return;
    }
    window.location.assign(signInHref);
  }

  return (
    <div className="grid gap-4">
      <Button
        className={SUBMIT}
        disabled={state === "working"}
        onClick={() => void signOut()}
        type="button"
      >
        {state === "working" ? t("signingOut") : t("signOut")}
      </Button>
      {state === "failed" ? (
        <p className="text-sm text-destructive" role="alert">
          {t("signOutFailed")}
        </p>
      ) : null}
    </div>
  );
}
