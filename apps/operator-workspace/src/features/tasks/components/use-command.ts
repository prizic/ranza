"use client";

import { startTransition, useActionState } from "react";
import type { SupportedLocale } from "@ranza/i18n";
import type { TasksOutcome } from "../../../server/tasks";

type Action = (previous: TasksOutcome, form: FormData) => Promise<TasksOutcome>;

/**
 * One server action as a function of its fields, with its last outcome and
 * whether it is in flight. The locale travels with every command, so a
 * revalidation reaches the pages in the language they were read in.
 */
export function useCommand(action: Action, locale: SupportedLocale) {
  const [outcome, dispatch, pending] = useActionState<TasksOutcome, FormData>(
    action,
    { status: "idle" },
  );

  function run(fields: Record<string, string>) {
    const form = new FormData();
    form.set("locale", locale);
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    startTransition(() => dispatch(form));
  }

  return { outcome, run, pending };
}
