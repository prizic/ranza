"use client";

import { useState } from "react";
import { Button } from "@ranza/ui";
import { post } from "../../lib/auth-client";
import { SUBMIT } from "./form-classes";

/**
 * Ends the session on the server and leaves for sign-in with a full load, so
 * nothing of the last operator's tree survives in the client. A server that did
 * not answer leaves the person signed in, and says so, rather than showing a
 * sign-in page for a session that is still alive.
 */
export function SignOutButton({
  failedLabel,
  label,
  signInHref,
  workingLabel,
}: {
  failedLabel: string;
  label: string;
  signInHref: string;
  workingLabel: string;
}) {
  const [state, setState] = useState<"idle" | "working" | "failed">("idle");

  async function signOut() {
    setState("working");
    const response = await post("/api/auth/sign-out", {}, "sign-out");
    if (response === null || response.status >= 500) {
      setState("failed");
      return;
    }
    window.location.assign(signInHref);
  }

  return (
    <div className="grid gap-3">
      <Button
        className={SUBMIT}
        disabled={state === "working"}
        onClick={signOut}
        type="button"
      >
        {state === "working" ? workingLabel : label}
      </Button>
      {state === "failed" ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {failedLabel}
        </p>
      ) : null}
    </div>
  );
}
