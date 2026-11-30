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

async function headersFor(app: string, nodeEnv: string): Promise<Header[]> {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.resetModules();
  const loaded = (await import(`../../apps/${app}/next.config.ts`)).default;
  const rules = await loaded.headers?.();
  return rules?.find((rule: { source: string }) => rule.source === "/:path*")
    ?.headers as Header[];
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
