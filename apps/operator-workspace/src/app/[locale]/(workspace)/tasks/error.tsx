"use client";

import { useTranslations } from "next-intl";
import { RouteError } from "../../route-error";

/**
 * The tasks failed to read or render. Says so in the screen's own words, and
 * tries again by fetching the route afresh, which `reset` alone does not do for
 * a server failure.
 */
export default function TasksError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("tasks.failed");
  return (
    <RouteError
      copy={{
        title: t("title"),
        description: t("description"),
        retry: t("retry"),
      }}
      error={error}
      event="tasks.render_failed"
      reset={reset}
    />
  );
}
