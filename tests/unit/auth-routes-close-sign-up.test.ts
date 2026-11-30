/**
 * Neither host serves the public sign-up route (OA-DIFF-02, ADR 0067). Better
 * Auth is mocked: what it answers is its own, and what only these routes add is
 * the refusal in front of it, and that the refusal never reaches it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("../../apps/guest-portal/node_modules/server-only", () => ({}));

const handler = vi.fn();
let allowPublicSignup = false;

vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({
    auth: { handler },
    authPolicy: { allowPublicSignup },
  }),
}));
vi.mock("../../apps/guest-portal/src/server/composition", () => ({
  getComposition: () => ({
    auth: { handler },
    authPolicy: { allowPublicSignup },
  }),
}));

const hosts = {
  workspace: (
    await import("../../apps/operator-workspace/src/app/api/auth/[...all]/route")
  ).POST,
  portal: (
    await import("../../apps/guest-portal/src/app/api/auth/[...all]/route")
  ).POST,
};

const post = (path: string) =>
  new Request(`http://host.test/api/auth${path}`, { method: "POST" });

beforeEach(() => {
  handler.mockReset();
  handler.mockResolvedValue(new Response("{}", { status: 200 }));
  allowPublicSignup = false;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe.each(Object.entries(hosts))("the %s auth route", (_name, POST) => {
  it("OA-DIFF-02: refuses sign-up with 403 sign_up_closed and never asks Better Auth", async () => {
    const response = await POST(post("/sign-up/email"));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "sign_up_closed" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("OA-DIFF-02: refuses the variants of the path a router might also accept", async () => {
    for (const path of [
      "/sign-up/email/",
      "//sign-up/email",
      "/Sign-Up/Email",
    ]) {
      expect((await POST(post(path))).status).toBe(403);
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it("OA-DIFF-02: serves every other auth request", async () => {
    for (const path of ["/sign-in/email", "/sign-out", "/get-session"]) {
      expect((await POST(post(path))).status).toBe(200);
    }
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it("OA-DIFF-02: serves sign-up when the host states it is a developer's machine", async () => {
    allowPublicSignup = true;
    expect((await POST(post("/sign-up/email"))).status).toBe(200);
    expect(handler).toHaveBeenCalledOnce();
  });
});
