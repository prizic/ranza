"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import { post } from "../../../lib/auth-client";

/**
 * The one thing a suspended person can do here: end the session, on the
 * server, and leave for the sign-in page, so a shared machine is handed back
 * to nobody. A server that did not answer leaves them signed in, and says so.
 */
export function SuspendedSignOut({ signInHref }: { signInHref: string }) {
  const t = useTranslations();
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  async function signOut(): Promise<void> {
    if (state === "working") return;
    setState("working");
    const response = await post("/api/auth/sign-out", {}, "sign-out");
    // A refusal of the request itself means the session was already gone,
    // which is what was asked for; only a server that failed leaves them in.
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
        className="h-13 w-full rounded-md text-[15px]"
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
