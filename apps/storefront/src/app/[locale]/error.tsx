"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState } from "@ranza/ui";
import { reportClientError } from "./client-error-reporter";

/**
 * What a runtime failure on any storefront page shows: a sentence in the
 * visitor's language, a way to try again, and the digest the server logged the
 * same failure under. The failure is also sent to the server's log, because a
 * visitor who meets this page will not tell anyone.
 */
export default function StorefrontError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations();
  useEffect(() => {
    reportClientError("react.error_boundary", error, error.digest);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-svh max-w-lg items-center p-6">
      <EmptyState
        action={
          <Button onClick={() => unstable_retry()}>{t("tryAgain")}</Button>
        }
        description={
          error.digest
            ? `${t("errorBody")} ${t("errorReference", { id: error.digest })}`
            : t("errorBody")
        }
        title={t("errorTitle")}
      />
    </main>
  );
}
