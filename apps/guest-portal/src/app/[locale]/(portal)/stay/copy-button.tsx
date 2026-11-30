"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@ranza/ui";

/**
 * Copies a value, and says whether it did.
 *
 * The Wi-Fi password is typed into a second device, so it is copied rather than
 * read aloud. A clipboard the browser refuses (an insecure page, a denied
 * permission) is said in words next to the button, and logged by its kind
 * only: the value is a credential and never goes in a log.
 */
export function CopyButton({
  copiedLabel,
  failedLabel,
  label,
  value,
}: {
  copiedLabel: string;
  failedLabel: string;
  label: string;
  value: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch (error: unknown) {
      console.error(
        "portal clipboard refused",
        error instanceof Error ? error.name : typeof error,
      );
      setState("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        className="h-11 px-4 md:h-9"
        onClick={() => void copy()}
        type="button"
        variant="outline"
      >
        {state === "copied" ? (
          <Check aria-hidden="true" />
        ) : (
          <Copy aria-hidden="true" />
        )}
        {state === "copied" ? copiedLabel : label}
      </Button>
      <span className="text-step--1 text-muted-foreground" role="status">
        {state === "failed" ? failedLabel : ""}
      </span>
    </div>
  );
}
