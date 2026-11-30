/**
 * Every request leaves the proxy named. The id a caller or an upstream proxy
 * sent is kept when it is safe to repeat and replaced when it is not, it is on
 * the request the server sees as well as on the response, and a redirect
 * carries it too — a person who is bounced to another address can still quote
 * the id of the request that bounced them.
 */
import { NextRequest } from "../../apps/operator-workspace/node_modules/next/server";
import { describe, expect, it } from "vitest";
import { proxy as portalProxy } from "../../apps/guest-portal/src/proxy";
import { proxy as workspaceProxy } from "../../apps/operator-workspace/src/proxy";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SENT = "3f1c9a52-aaaa-4bbb-8ccc-0123456789ab";

/** What the server behind the proxy is told about the request. */
function forwardedRequestId(response: Response): string | null {
  return response.headers.get("x-middleware-request-x-request-id");
}

describe.each([
  ["the Workspace", workspaceProxy, "/en/today", "/today"],
  ["the Portal", portalProxy, "/en/stay", "/stay"],
] as const)("%s", (_name, proxy, localized, bare) => {
  // The Portal's proxy is async (it may ask an Organization's default language);
  // awaiting a synchronous Workspace response is the same thing.
  const ask = async (path: string, headers: Record<string, string> = {}) =>
    await proxy(new NextRequest(`http://localhost:3000${path}`, { headers }));

  it("keeps a safe id the caller sent, on the response and on the request the server sees", async () => {
    const response = await ask(localized, { "x-request-id": SENT });
    expect(response.headers.get("x-request-id")).toBe(SENT);
    expect(forwardedRequestId(response)).toBe(SENT);
  });

  it("makes a UUID when none was sent, and a different one each time", async () => {
    const first = await ask(localized);
    const second = await ask(localized);
    expect(first.headers.get("x-request-id")).toMatch(UUID_V4);
    expect(forwardedRequestId(first)).toBe(first.headers.get("x-request-id"));
    expect(second.headers.get("x-request-id")).not.toBe(
      first.headers.get("x-request-id"),
    );
  });

  it("replaces an id that could split a header or forge a log line", async () => {
    const response = await ask(localized, { "x-request-id": "short" });
    expect(response.headers.get("x-request-id")).toMatch(UUID_V4);
    const spoofed = await ask(localized, {
      "x-request-id": "abc def\\nlevel=error-forged",
    });
    expect(spoofed.headers.get("x-request-id")).toMatch(UUID_V4);
  });

  it("names a redirect too", async () => {
    const response = await ask(bare, { "x-request-id": SENT });
    expect(response.status).toBe(307);
    expect(response.headers.get("x-request-id")).toBe(SENT);
  });

  it("names an API route and does not redirect it", async () => {
    const response = await ask("/api/ready", { "x-request-id": SENT });
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-request-id")).toBe(SENT);
    expect(forwardedRequestId(response)).toBe(SENT);
  });
});
