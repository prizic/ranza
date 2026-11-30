/**
 * The headers both request hosts send on every response, and the manifests they
 * link. A policy nobody reads back is a policy that stops applying the first
 * time somebody edits the config around it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const root = path.resolve(__dirname, "../..");

type Header = { key: string; value: string };

type Rule = { source: string; headers: Header[] };

async function rulesFor(app: string, nodeEnv: string): Promise<Rule[]> {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.resetModules();
  const loaded = (await import(`../../apps/${app}/next.config.ts`)).default;
  return (await loaded.headers?.()) as Rule[];
}

/** Every header any rule sends, as one list: what a page is served with. */
async function headersFor(app: string, nodeEnv: string): Promise<Header[]> {
  return (await rulesFor(app, nodeEnv)).flatMap((rule) => rule.headers);
}

const value = (headers: Header[], key: string) =>
  headers.find((header) => header.key === key)?.value;

afterEach(() => vi.unstubAllEnvs());

describe.each(["operator-workspace", "guest-portal"])("%s", (app) => {
  it("sends the hardening headers on every path in production", async () => {
    const headers = await headersFor(app, "production");

    expect(value(headers, "X-Content-Type-Options")).toBe("nosniff");
    expect(value(headers, "X-Frame-Options")).toBe("DENY");
    expect(value(headers, "Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(value(headers, "Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(value(headers, "Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains",
    );
  });

  it("has a policy that lets Next hydrate and a brand colour style, and nothing that loads from elsewhere", async () => {
    const policy = value(
      await headersFor(app, "production"),
      "Content-Security-Policy",
    )!;
    const directives = Object.fromEntries(
      policy.split("; ").map((part) => {
        const [name, ...sources] = part.split(" ");
        return [name, sources];
      }),
    );

    expect(directives["default-src"]).toEqual(["'self'"]);
    // Hydration payloads are inline scripts; brand variables are inline styles.
    expect(directives["script-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directives["style-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(directives["connect-src"]).toEqual(["'self'"]);
    expect(directives["object-src"]).toEqual(["'none'"]);
    expect(directives["frame-ancestors"]).toEqual(["'none'"]);
    expect(directives["base-uri"]).toEqual(["'self'"]);
    expect(directives["form-action"]).toEqual(["'self'"]);
    // The production policy never allows eval, and nothing names a host.
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toMatch(/https?:|\*/);
  });

  // The brand logo is a member's upload, served by a route handler with a closed
  // policy of its own (`default-src 'none'`, tests/browser/branding.spec.ts). A
  // header set here replaces the route's, so the page policy stays off /api/.
  it("sends the page policy on pages and not on /api/, where a route states its own", async () => {
    const rules = await rulesFor(app, "production");
    const policyRule = rules.find((rule) =>
      rule.headers.some((header) => header.key === "Content-Security-Policy"),
    )!;
    const covers = (pathname: string) =>
      new RegExp(`^${policyRule.source}$`).test(pathname);

    expect(covers("/en/today")).toBe(true);
    expect(covers("/tr/sign-in")).toBe(true);
    expect(covers("/api/branding/7d1f/logo")).toBe(false);
    expect(covers("/api/ready")).toBe(false);
    // Every other header still reaches every path.
    const everywhere = rules.find((rule) => rule.source === "/:path*")!;
    expect(everywhere.headers.map((header) => header.key)).not.toContain(
      "Content-Security-Policy",
    );
    expect(everywhere.headers.map((header) => header.key)).toContain(
      "X-Content-Type-Options",
    );
  });

  it("allows eval and websockets in development only, for React and hot reload, and sends no HSTS", async () => {
    const headers = await headersFor(app, "development");
    const policy = value(headers, "Content-Security-Policy")!;

    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toMatch(/connect-src 'self' ws: wss:/);
    expect(value(headers, "Strict-Transport-Security")).toBeUndefined();
  });

  it("links a manifest that exists, with the icons it names", () => {
    const publicDir = path.join(root, "apps", app, "public");
    const manifest = JSON.parse(
      readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8"),
    );

    expect(manifest).toMatchObject({
      name: "Ranza",
      display: "standalone",
      start_url: "/",
    });
    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const icon of manifest.icons as { src: string }[]) {
      expect(() =>
        readFileSync(path.join(publicDir, icon.src.replace(/^\//, ""))),
      ).not.toThrow();
    }

    const layout = readFileSync(
      path.join(root, "apps", app, "src/app/[locale]/layout.tsx"),
      "utf8",
    );
    expect(layout).toContain('manifest: "/manifest.webmanifest"');
  });
});
