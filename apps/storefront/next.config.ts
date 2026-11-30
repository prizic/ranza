import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const config: NextConfig = {
  // A self-contained server for the container image — see deploy/README.md.
  // `next dev` ignores it; `next start` only warns.
  output: "standalone",
  // Next writes its own AGENTS.md and CLAUDE.md into this directory on `next
  // dev`; AGENTS.md is load-bearing here and a second one describing Next's
  // conventions would be read as Ranza guidance. Off.
  agentRules: false,
  // Workspace packages ship TypeScript source rather than a build, so Next
  // compiles them itself. Security headers and the content policy are set in
  // `src/proxy.ts`, because the anti-bot origin is configuration read at start.
  transpilePackages: [
    "@ranza/branding",
    "@ranza/direct-booking",
    "@ranza/i18n",
    "@ranza/observability",
    "@ranza/ui",
  ],
};

// Points next-intl at the request config rather than its default
// `./i18n/request.ts`, because this application keeps its source under `src/`.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(config);
