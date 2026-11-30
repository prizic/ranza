import { NextResponse, type NextRequest } from "next/server";
import { defaultLocale, isSupportedLocale } from "@ranza/i18n";
import { REQUEST_ID_HEADER, resolveRequestId } from "@ranza/observability";
import { LOCALE_COOKIE, visitorLocale } from "./lib/negotiate-locale";

/**
 * The anti-bot provider's origin, allowed by the policy only when a site key is
 * configured: a deployment with no provider loads nothing from anywhere else.
 */
const CHALLENGE_ORIGIN = "https://challenges.cloudflare.com";

/**
 * The policy every document carries.
 *
 * Nothing loads from another origin — fonts are self-hosted by next/font and a
 * Property's page draws no third-party image — so it is `'self'` throughout,
 * with the exceptions the framework needs: inline scripts (the App Router
 * streams its payload in them), inline styles (a brand colour is CSS variables
 * on an element), and `'unsafe-eval'` plus websockets in development only. It
 * is built here and not in `next.config.ts` because the anti-bot origin depends
 * on configuration read when the server starts, not when it was built.
 */
function contentSecurityPolicy(): string {
  const production = process.env.NODE_ENV === "production";
  const challenge = process.env.TURNSTILE_SITE_KEY
    ? ` ${CHALLENGE_ORIGIN}`
    : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}${challenge}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${production ? "" : " ws: wss:"}${challenge}`,
    `frame-src ${challenge ? CHALLENGE_ORIGIN : "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** What every response carries, whatever it is. */
function harden(response: NextResponse, document: boolean): NextResponse {
  const { headers } = response;
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    headers.set(
      "Strict-Transport-Security",
      "max-age=63072000; includeSubDomains",
    );
  }
  // A route handler states a policy of its own; a header set here would
  // replace it with a looser one.
  if (document) headers.set("Content-Security-Policy", contentSecurityPolicy());
  return response;
}

/**
 * Every storefront address names its language, and one that does not (`/` or
 * `/p/some-hotel`, as somebody types or is linked to it) is sent to the language
 * the visitor last chose, then the one their browser asks for, and failing both
 * the default of the Organization whose verified address this is (ADR 0081).
 * The product's own address has no such default, so Turkish.
 *
 * Reading a localized address remembers its language, so a visitor who switches
 * to Arabic and later opens the bare link is not given Turkish again.
 *
 * Every request leaves with an `x-request-id`: the one an upstream proxy sent
 * when it is safe to repeat, otherwise a new one. The same id is on the request
 * the server sees, so its log lines and the reference a visitor is shown can be
 * matched.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, first = ""] = pathname.split("/");
  const remembered = request.cookies.get(LOCALE_COOKIE)?.value;
  const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
  const api = pathname === "/api" || pathname.startsWith("/api/");

  const forwarded = (): NextResponse => {
    const headers = new Headers(request.headers);
    headers.set(REQUEST_ID_HEADER, requestId);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set(REQUEST_ID_HEADER, requestId);
    return harden(response, !api);
  };

  if (api) return forwarded();

  if (isSupportedLocale(first)) {
    const response = forwarded();
    if (remembered !== first) {
      response.cookies.set(LOCALE_COOKIE, first, {
        maxAge: 60 * 60 * 24 * 365,
        path: "/",
        sameSite: "lax",
      });
    }
    return response;
  }

  const locale =
    visitorLocale(remembered, request.headers.get("accept-language")) ??
    (await hostDefaultLocale(request.headers.get("host"))) ??
    defaultLocale;
  const target = request.nextUrl.clone();
  target.pathname = pathname === "/" ? `/${locale}` : `/${locale}${pathname}`;
  const response = NextResponse.redirect(target);
  response.headers.set(REQUEST_ID_HEADER, requestId);
  return harden(response, false);
}

/**
 * The default language for an address, asked only when nothing else decided.
 * Imported on demand: the lookup reaches the database, and a request that
 * carries a language (nearly all of them) must not load it. A name with a dot
 * and a letter-only end can be a custom domain; `localhost` and an IP address
 * cannot, and ask the database nothing.
 */
async function hostDefaultLocale(host: string | null) {
  if (
    !host ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d{1,5})?$/i.test(host)
  ) {
    return null;
  }
  const { hostDefaultLocale: resolve } = await import("./server/host-locale");
  return resolve(host);
}

export const config = {
  // Everything but Next's own files and anything with an extension (the icons):
  // pages are given a language, and an API route, which has none, is only named.
  matcher: ["/((?!_next|.*\\..*).*)"],
};
