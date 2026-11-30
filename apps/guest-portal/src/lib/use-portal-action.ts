"use client";

import { useState, useTransition } from "react";
import type { PortalOutcome } from "./outcome";

/**
 * Runs one server action from an event handler and keeps what it answered.
 *
 * A form handled this way is not a React form action, which would clear the
 * Resident's text after a refusal as well as after a success: a sentence typed
 * on a phone is not thrown away because the desk was too busy to take it.
 *
 * An action that cannot be reached at all is not an outcome the server could
 * report, so it is logged here, by name and without what was typed, and shown
 * as the generic failure. This application has no client error reporter yet.
 */
export function usePortalAction(name: string) {
  const [pending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<PortalOutcome | null>(null);

  function run(
    work: () => Promise<PortalOutcome>,
    onDone?: (done: Extract<PortalOutcome, { status: "done" }>) => void,
  ): void {
    setOutcome(null);
    startTransition(async () => {
      try {
        const result = await work();
        setOutcome(result);
        if (result.status === "done") onDone?.(result);
      } catch (error: unknown) {
        console.error("portal action unreachable", name, error);
        setOutcome({ status: "failed" });
      }
    });
  }

  return { outcome, pending, run };
}
