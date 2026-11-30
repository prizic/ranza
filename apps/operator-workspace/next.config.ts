import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

/**
 * The policy every page carries.
 *
 * Nothing here loads from another origin — fonts are self-hosted by next/font,
 * the brand mark is served by this application, and no page frames or is
 * framed — so the policy is `'self'` throughout and the exceptions are the ones
 * the framework needs:
 *
 * - `script-src 'unsafe-inline'`: the App Router streams its payload to the
 *   client in inline scripts. A nonce would remove this, and would also make
 *   every page dynamic, which the statically rendered ones would not survive.
 * - `style-src 'unsafe-inline'`: a brand colour reaches the page as CSS
 *   variables on an element, which is an inline style.
 * - `'unsafe-eval'` and websockets in development only, for React's call-stack
 *   reconstruction and hot reload. A production build asks for neither.
 *
 * It is a policy for documents, so it is not sent on `/api/`: a route handler
 * that serves a file (the brand logo, uploaded by a member) states a closed
 * policy of its own, `default-src 'none'`, and a header set here would replace
 * it with a looser one.
 */
function contentSecurityPolicy(production: boolean) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${production ? "" : " ws: wss:"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** What every response carries, whatever it is. */
function hardeningHeaders(production: boolean) {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    // Only where there is TLS to commit to: a development server on plain http
    // is told to remember nothing.
    ...(production
      ? [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
        ]
      : []),
  ];
}

const config: NextConfig = {
  // A self-contained server for the container image — see deploy/README.md.
  // `next dev` ignores it; `next start` only warns.
  output: "standalone",
  // Next writes its own AGENTS.md and CLAUDE.md into this directory on `next
  // dev`. AGENTS.md is load-bearing here — it is the entry point to this
  // repository's authority chain — and a second one describing Next's
  // conventions would be read as Ranza guidance. Off.
  agentRules: false,
  // Workspace packages ship TypeScript source rather than a build, so Next
  // compiles them itself.
  transpilePackages: [
    "@ranza/auth",
    "@ranza/core",
    "@ranza/i18n",
    "@ranza/observability",
    "@ranza/reservations",
    "@ranza/stays",
    "@ranza/ui",
  ],
  // A server action's body is 1 MB by default, and a logo larger than that is
  // refused by the framework with an error nobody can read as a reason. The
  // limit is 512 KB and the module says so (ADR 0046); this lets a file several
  // times that reach it and be told, instead of failing in transit.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Hardening on every response; the page policy is explained at
  // `contentSecurityPolicy` and applies everywhere but `/api/`.
  async headers() {
    const production = process.env.NODE_ENV === "production";
    return [
      { source: "/:path*", headers: hardeningHeaders(production) },
      {
        source: "/((?!api/).*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(production),
          },
        ],
      },
    ];
  },
  // Every route is locale-prefixed and every locale opens on Today, so neither
  // the bare origin nor a bare locale has a page of its own. The bare origin is
  // answered by the proxy, which opens it in the language last used, the
  // browser's, or Turkish.
  async redirects() {
    return [
      {
        source: "/:locale(tr|en|ar)",
        destination: "/:locale/today",
        permanent: false,
      },
    ];
  },
};

// Points next-intl at the request config above rather than its default
// `./i18n/request.ts`, because this application keeps its source under `src/`.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(config);
