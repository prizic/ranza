"use client";

import { useEffect } from "react";
import { reportClientError } from "./[locale]/client-error-reporter";

/**
 * The last boundary: it replaces the root layout, so it cannot use the
 * catalogue, the theme or a language, and says the one thing that is true in all
 * three. The failure is reported like any other.
 */
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    reportClientError("react.global_error", error, error.digest);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
        <h1>Ranza</h1>
        <p>Something went wrong. Reload the page.</p>
        <p>حدث خطأ ما. أعد تحميل الصفحة.</p>
        <p>Bir şeyler ters gitti. Sayfayı yenileyin.</p>
        {error.digest ? <p>{error.digest}</p> : null}
      </body>
    </html>
  );
}
