"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState } from "@ranza/ui";

/**
 * What a runtime failure on any page shows: a sentence in the operator's
 * language, the reference the server logged the same failure under, and a way
 * to try again — not the framework's blank error. The server records the
 * failure whole (`onRequestError`); the reference is what joins the two.
 */
export default function ControlPlaneError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations();
  useEffect(() => {
    console.error("control plane page failed", error.digest ?? error.message);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-svh max-w-lg items-center p-6">
      <EmptyState
        action={
          <Button onClick={() => unstable_retry()}>{t("tryAgain")}</Button>
        }
        description={`${t("errorBody")}${error.digest ? ` ${t("errorReference", { reference: error.digest })}` : ""}`}
        title={t("errorTitle")}
      />
    </main>
  );
}
