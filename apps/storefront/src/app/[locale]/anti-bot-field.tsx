"use client";

import { useEffect, useRef } from "react";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * The anti-bot challenge, drawn only where the host configured one. It hands the
 * form a token as the provider issues it and takes it back when it expires, so
 * the form never submits a stale one. Renders nothing without a site key: the
 * database's own rate limits are then the whole defence, and the form says
 * nothing about a check that is not there.
 */
export function AntiBotField({
  onToken,
  siteKey,
}: {
  onToken: (token: string | null) => void;
  siteKey: string | null;
}) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!siteKey || !container.current) return;
    const element = container.current;
    let widgetId: string | null = null;
    const draw = () => {
      if (!window.turnstile || widgetId !== null) return;
      widgetId = window.turnstile.render(element, {
        sitekey: siteKey,
        callback: (token) => onToken(token),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
      });
    };
    if (window.turnstile) {
      draw();
    } else {
      let script = document.querySelector<HTMLScriptElement>(
        `script[src="${SCRIPT}"]`,
      );
      if (!script) {
        script = document.createElement("script");
        script.src = SCRIPT;
        script.async = true;
        document.head.append(script);
      }
      script.addEventListener("load", draw);
    }
    return () => {
      if (widgetId !== null) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, onToken]);

  return siteKey ? <div ref={container} /> : null;
}
