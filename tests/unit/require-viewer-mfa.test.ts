/**
 * An Owner without a second factor is refused everywhere but where they enrol
 * (OA-DIFF-01, ADR 0067), and a suspended person everywhere but the screen
 * that says so (OA-S1-24, ADR 0088).
 *
 * The real `viewer.ts`, with Better Auth, the composition and Next's request
 * helpers replaced: what is under test is the decision the Workspace makes from
 * what they answer, and that it cannot be talked out of it by the request.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));

let location: string | null = null;
vi.mock("../../apps/operator-workspace/node_modules/next/headers", () => ({
  headers: async () =>
    new Headers(location === null ? {} : { "x-ranza-location": location }),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

const getSession = vi.fn();
const holdsOwnerRole = vi.fn();
const accountStatus = vi.fn();
let requirePrivilegedMfa = true;
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({
    auth: { api: { getSession } },
    linkRanzaUser: async () => "user-1",
    accountStatus,
    core: { holdsOwnerRole },
    authPolicy: { requirePrivilegedMfa },
  }),
}));

const viewer = await import("../../apps/operator-workspace/src/server/viewer");

const session = (twoFactorEnabled: boolean) => ({
  user: {
    id: "subject-1",
    email: "owner@example.test",
    name: "Owner",
    twoFactorEnabled,
  },
});

beforeEach(() => {
  location = null;
  requirePrivilegedMfa = true;
  getSession.mockReset();
  holdsOwnerRole.mockReset();
  accountStatus.mockReset();
  accountStatus.mockResolvedValue("active");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

/** Each test sees a fresh request: React's `cache` is per request, not per file. */
async function freshRequest() {
  vi.resetModules();
  return import("../../apps/operator-workspace/src/server/viewer");
}

describe("an Owner who has not enrolled a second factor", () => {
  beforeEach(() => {
    getSession.mockResolvedValue(session(false));
    holdsOwnerRole.mockResolvedValue(true);
  });

  it("OA-DIFF-01: is sent to enrol by every page that asks for a viewer", async () => {
    const { requireViewer } = await freshRequest();
    await expect(requireViewer("en")).rejects.toThrow(
      "redirect /en/security?required=1",
    );
  });

  it("OA-DIFF-01: and cannot talk their way past it by saying the request is for the enrolment page", async () => {
    // The location is a header the caller may choose: a server action posted to
    // any page reports that page's path, and it can be made to say /en/security.
    location = "/en/security";
    const { requireViewer } = await freshRequest();
    await expect(requireViewer("en")).rejects.toThrow(
      "redirect /en/security?required=1",
    );
  });

  it("OA-DIFF-01: is served the page that enrols, and told why", async () => {
    const { requireEnrolingViewer } = await freshRequest();
    await expect(requireEnrolingViewer("en")).resolves.toMatchObject({
      userId: "user-1",
      twoFactorEnabled: false,
      mfaEnrolmentRequired: true,
    });
  });

  it("OA-DIFF-01: is nobody to every read and every route, which is how they fail closed", async () => {
    const { currentViewer, sessionViewer } = await freshRequest();
    await expect(currentViewer()).resolves.toBeNull();
    await expect(sessionViewer()).resolves.not.toBeNull();
  });

  it("OA-DIFF-01: is answered 403 by an API route, not 401, because they are signed in", async () => {
    const { unauthenticatedResponse } = await freshRequest();
    const response = await unauthenticatedResponse();
    expect(response.status).toBe(403);
    expect(response.body).toBeNull();
  });

  it("OA-DIFF-01: is let in once they are enrolled", async () => {
    getSession.mockResolvedValue(session(true));
    const { requireViewer, currentViewer } = await freshRequest();
    await expect(requireViewer("en")).resolves.toMatchObject({
      mfaEnrolmentRequired: false,
    });
    await expect(currentViewer()).resolves.not.toBeNull();
  });

  it("OA-DIFF-01: costs nothing for somebody who is enrolled: the role is not even asked about", async () => {
    getSession.mockResolvedValue(session(true));
    const { currentViewer } = await freshRequest();
    await currentViewer();
    expect(holdsOwnerRole).not.toHaveBeenCalled();
  });

  it("OA-DIFF-01: is not enforced where the host says it is not, and then the role is not asked about", async () => {
    requirePrivilegedMfa = false;
    const { requireViewer } = await freshRequest();
    await expect(requireViewer("en")).resolves.toMatchObject({
      mfaEnrolmentRequired: false,
    });
    expect(holdsOwnerRole).not.toHaveBeenCalled();
  });

  it("OA-DIFF-01: is recorded, with who and nothing else", async () => {
    const { sessionViewer } = await freshRequest();
    await sessionViewer();
    expect(console.warn).toHaveBeenCalledWith("auth.mfa_enrolment_required", {
      userId: "user-1",
    });
  });
});

describe("somebody who is not an Owner", () => {
  it("OA-DIFF-01: is not asked for a second factor", async () => {
    getSession.mockResolvedValue(session(false));
    holdsOwnerRole.mockResolvedValue(false);
    const { requireViewer, unauthenticatedResponse } = await freshRequest();
    await expect(requireViewer("en")).resolves.toMatchObject({
      mfaEnrolmentRequired: false,
    });
    expect(holdsOwnerRole).toHaveBeenCalledOnce();
    expect((await unauthenticatedResponse()).status).toBe(401);
  });
});

describe("a suspended person", () => {
  beforeEach(() => {
    getSession.mockResolvedValue(session(true));
    holdsOwnerRole.mockResolvedValue(false);
    accountStatus.mockResolvedValue("suspended");
  });

  it("OA-S1-24: is sent to the suspended screen by every page that asks for a viewer", async () => {
    const { requireViewer } = await freshRequest();
    await expect(requireViewer("tr")).rejects.toThrow("redirect /tr/suspended");
  });

  it("OA-S1-24: including the enrolment page, which serves an unenrolled Owner", async () => {
    getSession.mockResolvedValue(session(false));
    holdsOwnerRole.mockResolvedValue(true);
    const { requireEnrolingViewer } = await freshRequest();
    await expect(requireEnrolingViewer("en")).rejects.toThrow(
      "redirect /en/suspended",
    );
  });

  it("OA-S1-24: is nobody to every read and every route, and answered 403 because they are signed in", async () => {
    const { currentViewer, sessionViewer, unauthenticatedResponse } =
      await freshRequest();
    await expect(currentViewer()).resolves.toBeNull();
    await expect(sessionViewer()).resolves.toMatchObject({ suspended: true });
    expect((await unauthenticatedResponse()).status).toBe(403);
  });

  it("OA-S1-24: is recorded, with who and nothing else", async () => {
    const { sessionViewer } = await freshRequest();
    await sessionViewer();
    expect(accountStatus).toHaveBeenCalledWith("user-1");
    expect(console.warn).toHaveBeenCalledWith("auth.account_suspended", {
      userId: "user-1",
    });
  });

  it("OA-S1-24: is let in again once reactivated", async () => {
    accountStatus.mockResolvedValue("active");
    const { requireViewer, currentViewer } = await freshRequest();
    await expect(requireViewer("en")).resolves.toMatchObject({
      suspended: false,
    });
    await expect(currentViewer()).resolves.not.toBeNull();
  });
});

describe("nobody signed in", () => {
  it("OA-DIFF-01: is sent to sign in, as before, and answered 401", async () => {
    getSession.mockResolvedValue(null);
    location = "/en/today";
    const { requireViewer, unauthenticatedResponse } = await freshRequest();
    await expect(requireViewer("en")).rejects.toThrow(/redirect .*sign-in/);
    expect((await unauthenticatedResponse()).status).toBe(401);
  });
});

void viewer;
