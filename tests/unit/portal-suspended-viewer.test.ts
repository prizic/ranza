/**
 * A suspended person is held on the Portal's suspended screen and is nobody to
 * every Portal read and route (OA-S1-24, ADR 0088).
 *
 * The real Portal `viewer.ts`, with Better Auth, the composition and Next's
 * request helpers replaced: what is under test is the decision the Portal makes
 * from what they answer.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../apps/guest-portal/node_modules/server-only", () => ({}));
vi.mock("../../apps/guest-portal/node_modules/next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("../../apps/guest-portal/node_modules/next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

const getSession = vi.fn();
const accountStatus = vi.fn();
vi.mock("../../apps/guest-portal/src/server/composition", () => ({
  getComposition: () => ({
    auth: { api: { getSession } },
    linkRanzaUser: async () => "resident-1",
    accountStatus,
  }),
}));

/** Each test sees a fresh request: React's `cache` is per request, not per file. */
async function freshRequest() {
  vi.resetModules();
  return import("../../apps/guest-portal/src/server/viewer");
}

beforeEach(() => {
  getSession.mockReset();
  getSession.mockResolvedValue({
    user: { id: "subject-1", email: "resident@example.test", name: "Ada" },
  });
  accountStatus.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

describe("a suspended Resident", () => {
  beforeEach(() => accountStatus.mockResolvedValue("suspended"));

  it("OA-S1-24: is sent to the suspended screen by every Portal page", async () => {
    const { requireViewer } = await freshRequest();
    await expect(requireViewer("ar")).rejects.toThrow("redirect /ar/suspended");
  });

  it("OA-S1-24: is nobody to every read and route, while the session is still theirs to end", async () => {
    const { currentViewer, sessionViewer } = await freshRequest();
    await expect(currentViewer()).resolves.toBeNull();
    await expect(sessionViewer()).resolves.toMatchObject({
      userId: "resident-1",
      suspended: true,
    });
    expect(console.warn).toHaveBeenCalledWith("auth.account_suspended", {
      userId: "resident-1",
    });
  });
});

describe("an active Resident", () => {
  it("OA-S1-24: is served as before", async () => {
    accountStatus.mockResolvedValue("active");
    const { requireViewer, currentViewer } = await freshRequest();
    await expect(requireViewer("en")).resolves.toMatchObject({
      suspended: false,
    });
    await expect(currentViewer()).resolves.not.toBeNull();
  });
});

describe("nobody signed in", () => {
  it("OA-S1-24: is sent to sign in, and the account is not asked about", async () => {
    getSession.mockResolvedValue(null);
    const { requireViewer } = await freshRequest();
    await expect(requireViewer("en")).rejects.toThrow("redirect /en/sign-in");
    expect(accountStatus).not.toHaveBeenCalled();
  });
});
