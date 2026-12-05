/**
 * The only route that makes a Guest's account now that open sign-up is closed
 * (OA-DIFF-02, ADR 0067). It makes one for somebody holding a pending link and
 * for nobody else, and what it forwards is Better Auth's own sign-up.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const invitationLink = vi.fn();
const invitationEmailMatches = vi.fn();
const handler = vi.fn();

vi.mock("../../apps/guest-portal/src/server/portal-invitation", () => ({
  invitationLink,
  invitationEmailMatches,
}));
vi.mock("../../apps/guest-portal/src/server/composition", () => ({
  getComposition: () => ({ auth: { handler } }),
}));

const { POST } =
  await import("../../apps/guest-portal/src/app/api/portal-invitation/sign-up/route");

const ORIGIN = "http://portal.test";
const BODY = {
  token: "a-token-the-desk-handed-over",
  name: "Zeynep",
  email: "zeynep@example.test",
  password: "correct-horse-battery-staple",
};

function request(
  body: unknown,
  headers: Record<string, string> = {},
  raw?: string,
): Request {
  return new Request(`${ORIGIN}/api/portal-invitation/sign-up`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: raw ?? JSON.stringify(body),
  });
}

beforeEach(() => {
  invitationLink.mockReset();
  invitationEmailMatches.mockReset();
  invitationEmailMatches.mockResolvedValue(true);
  handler.mockReset();
  handler.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("a pending link", () => {
  beforeEach(() => invitationLink.mockResolvedValue({ state: "pending" }));

  it("OA-DIFF-02: makes the account through Better Auth, and returns its answer as it is", async () => {
    const answer = new Response('{"user":{}}', {
      status: 200,
      headers: { "set-cookie": "better-auth.session_token=x" },
    });
    handler.mockResolvedValue(answer);

    const response = await POST(request(BODY, { origin: ORIGIN }));

    expect(response).toBe(answer);
    const forwarded = handler.mock.calls[0]![0] as Request;
    expect(new URL(forwarded.url).pathname).toBe("/api/auth/sign-up/email");
    expect(await forwarded.json()).toEqual({
      name: BODY.name,
      email: BODY.email,
      password: BODY.password,
    });
  });

  it("OA-DIFF-02: forwards neither the caller's cookies nor the token", async () => {
    await POST(request(BODY, { origin: ORIGIN, cookie: "session=somebody" }));
    const forwarded = handler.mock.calls[0]![0] as Request;
    expect(forwarded.headers.get("cookie")).toBeNull();
    expect(JSON.stringify(await forwarded.json())).not.toContain(BODY.token);
  });

  it("OA-DIFF-02: reads the link by the token it was given", async () => {
    await POST(request(BODY));
    expect(invitationLink).toHaveBeenCalledWith(BODY.token);
  });
});

describe("the address registered through a pending link", () => {
  beforeEach(() => invitationLink.mockResolvedValue({ state: "pending" }));

  it("OA-S2-17: an address that is not the Guest's is 403 EMAIL_MISMATCH, and Better Auth is not asked", async () => {
    invitationEmailMatches.mockResolvedValue(false);
    const response = await POST(request(BODY, { origin: ORIGIN }));
    expect(response.status).toBe(403);
    const answer = await response.text();
    expect(JSON.parse(answer)).toEqual({ code: "EMAIL_MISMATCH" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("OA-S2-17: the refusal names no address, neither the one typed nor the one on file", async () => {
    invitationEmailMatches.mockResolvedValue(false);
    const answer = await (await POST(request(BODY))).text();
    expect(answer).not.toContain("@");
  });

  it("OA-S2-17: the address is asked about trimmed, with the token, and forwarded trimmed", async () => {
    await POST(request({ ...BODY, email: "  Zeynep@Example.test \t" }));
    expect(invitationEmailMatches).toHaveBeenCalledWith(
      BODY.token,
      "Zeynep@Example.test",
    );
    const forwarded = handler.mock.calls[0]![0] as Request;
    expect(((await forwarded.json()) as { email: string }).email).toBe(
      "Zeynep@Example.test",
    );
  });

  it("OA-S2-17: a link that is not pending is refused before the address is asked about", async () => {
    invitationLink.mockResolvedValue({ state: "expired" });
    await POST(request(BODY));
    expect(invitationEmailMatches).not.toHaveBeenCalled();
  });
});

describe.each(["accepted", "withdrawn", "expired"])("a %s link", (state) => {
  it("OA-DIFF-02: is 410 INVITATION_NOT_OPEN, and Better Auth is not asked", async () => {
    invitationLink.mockResolvedValue({ state });
    const response = await POST(request(BODY));
    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toEqual({
      code: "INVITATION_NOT_OPEN",
    });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("what is not a Portal form's request", () => {
  it("OA-DIFF-02: a link that never existed is the same 410", async () => {
    invitationLink.mockResolvedValue(null);
    expect((await POST(request(BODY))).status).toBe(410);
    expect(handler).not.toHaveBeenCalled();
  });

  it("OA-DIFF-02: another site's page is 403 before the link is even read", async () => {
    const response = await POST(
      request(BODY, { origin: "http://elsewhere.test" }),
    );
    expect(response.status).toBe(403);
    expect(invitationLink).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("OA-DIFF-02: a body that is not JSON is 415", async () => {
    const response = await POST(
      new Request(`${ORIGIN}/api/portal-invitation/sign-up`, {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify(BODY),
      }),
    );
    expect(response.status).toBe(415);
    expect(invitationLink).not.toHaveBeenCalled();
  });

  it.each([
    ["unparseable", undefined, "{not json"],
    ["not an object", "x", undefined],
    ["missing the token", { ...BODY, token: undefined }, undefined],
    ["an empty token", { ...BODY, token: "" }, undefined],
    [
      "a token over 200 characters",
      { ...BODY, token: "t".repeat(201) },
      undefined,
    ],
    ["a password that is not text", { ...BODY, password: 1 }, undefined],
  ])("OA-DIFF-02: a body that is %s is 400", async (_name, body, raw) => {
    const response = await POST(request(body, {}, raw));
    expect(response.status).toBe(400);
    expect(invitationLink).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("OA-DIFF-02: a failure is recorded and answered 500, with nothing in the body", async () => {
    invitationLink.mockRejectedValue(new Error("database down"));
    const response = await POST(request(BODY));
    expect(response.status).toBe(500);
    expect(response.body).toBeNull();
    expect(console.error).toHaveBeenCalledWith(
      "portal_invitation.sign_up_failed",
      expect.any(Error),
    );
  });
});
