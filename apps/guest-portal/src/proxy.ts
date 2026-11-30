import { NextResponse, type NextRequest } from "next/server";
import { isSupportedLocale } from "@ranza/i18n";
import { REQUEST_ID_HEADER, resolveRequestId } from "@ranza/observability";
import { defaultLocale } from "@ranza/i18n";
import { LOCALE_COOKIE, visitorLocale } from "./lib/negotiate-locale";

/**
 * Every Portal address names its language, and a link that does not (`/` or
 * `/stay`, as somebody types or bookmarks it) is sent to the language the
 * visitor last chose, or failing that the one their browser asks for.
 *
 * When the visitor has chosen nothing and their browser names no language the
 * Portal speaks, the Organization whose verified address this is chooses
 * (its default language, ADR 0081).
 *
 * Reading a localized address remembers its language, so a guest who switches
 * to Arabic and later opens the bare link is not given Turkish again (GP-03).
 *
 * Every request also leaves with an `x-request-id`: the one the caller or an
 * upstream proxy sent when it is safe to repeat, otherwise a new one. The same
 * id is on the request the server sees, so its log lines and the response a
 * guest's browser reports can be matched.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, first = ""] = pathname.split("/");
  const remembered = request.cookies.get(LOCALE_COOKIE)?.value;
  const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));

  const named = (response: NextResponse): NextResponse => {
    response.headers.set(REQUEST_ID_HEADER, requestId);
    return response;
  };
  const forwarded = (): NextResponse => {
    const headers = new Headers(request.headers);
    headers.set(REQUEST_ID_HEADER, requestId);
    return named(NextResponse.next({ request: { headers } }));
  };

  // An API route has no language and nothing to remember; it is only named.
  if (pathname === "/api" || pathname.startsWith("/api/")) return forwarded();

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

  // The visitor's own choice, then their browser's. Only when neither names a
  // language the Portal speaks is an Organization's default asked, and only on
  // its own verified address (ADR 0081): the product's address has none.
  const locale =
    visitorLocale(remembered, request.headers.get("accept-language")) ??
    (await hostDefaultLocale(request.headers.get("host"))) ??
    defaultLocale;
  const target = request.nextUrl.clone();
  target.pathname =
    pathname === "/" ? `/${locale}/stay` : `/${locale}${pathname}`;
  return named(NextResponse.redirect(target));
}

/**
 * The Organization's default language for the address, asked only when nothing
 * else decided. Imported on demand: the lookup reaches the database, and a
 * request that carries a language (nearly all of them) must not load it.
 */
async function hostDefaultLocale(host: string | null) {
  // A name with a dot and a letter-only end can be a custom domain; localhost
  // and an address cannot, and ask the database nothing.
  if (
    !host ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d{1,5})?$/i.test(host)
  ) {
    return null;
  }
  const { hostBrandOf } = await import("./server/host-brand-of");
  return (await hostBrandOf(host))?.defaultLocale ?? null;
}

export const config = {
  // Everything but Next's own files and anything with an extension (the icons,
  // the manifest): pages are given a language, and an API route, which has none,
  // is only named.
  matcher: ["/((?!_next|.*\\..*).*)"],
};
