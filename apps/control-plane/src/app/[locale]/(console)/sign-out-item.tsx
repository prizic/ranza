"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { DropdownMenuItem } from "@ranza/ui";
import { post } from "../../../lib/auth-client";

/**
 * Ends the operator's session on the server and leaves for sign-in with a full
 * load. The request deletes the session row, so a copied cookie stops working
 * too. A server that did not answer leaves the person signed in, and says so.
 */
export function SignOutItem({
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

  async function signOut(event: Event) {
    // The menu stays open to say what happened.
    event.preventDefault();
    if (state === "working") return;
    setState("working");

    const response = await post("/api/auth/sign-out", {}, "sign-out");
    if (response === null || response.status >= 500) {
      setState("failed");
      return;
    }
    window.location.assign(signInHref);
  }

  return (
    <DropdownMenuItem
      disabled={state === "working"}
      onSelect={signOut}
      variant="destructive"
    >
      <LogOut aria-hidden="true" className="size-4" />
      {state === "working"
        ? workingLabel
        : state === "failed"
          ? failedLabel
          : label}
    </DropdownMenuItem>
  );
}
