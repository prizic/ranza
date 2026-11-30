"use client";

import { useEffect } from "react";

const ENDPOINT = "/api/client-error";
const MAX_REPORTS_PER_PAGE = 5;

function report(kind: string, message: string, digest?: string): void {
  const body = JSON.stringify({
    kind,
    message: message.slice(0, 300),
    digest,
    path: window.location.pathname,
  });
  // sendBeacon survives the page being left, which is when a failure is most
  // often noticed; fetch is the fallback for a browser without it.
  if (
    !navigator.sendBeacon?.(
      ENDPOINT,
      new Blob([body], { type: "application/json" }),
    )
  ) {
    fetch(ENDPOINT, { method: "POST", body, keepalive: true }).catch(
      (failure: unknown) =>
        console.error("client error report failed", failure),
    );
  }
}

/** Sends a failure to the server's log; the server decides what to keep. */
export function reportClientError(
  kind: string,
  error: unknown,
  digest?: string,
): void {
  report(kind, error instanceof Error ? error.message : String(error), digest);
}

/**
 * The page's global handler: an error nobody caught and a promise nobody
 * handled. The error boundary reports the ones React catches; these are the
 * rest. A page that fails in a loop reports five times and then stops, so a
 * broken script cannot flood the log it is reporting to.
 */
export function ClientErrorReporter() {
  useEffect(() => {
    let sent = 0;
    const send = (kind: string, reason: unknown) => {
      if (sent >= MAX_REPORTS_PER_PAGE) return;
      sent += 1;
      reportClientError(kind, reason);
    };
    const onError = (event: ErrorEvent) =>
      send("window.error", event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) =>
      send("window.unhandledrejection", event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
