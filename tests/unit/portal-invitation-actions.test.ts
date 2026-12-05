/**
 * What the desk's invitation buttons become (RANZ-87).
 *
 * The integration suite proves the module against a real database and pgTAP
 * proves each refusal. This proves the one hop neither reaches: the server
 * action that turns the module's answers into the outcome a screen words,
 * names the Portal in the link, asks for the address before it makes
 * anything, and records the failures nobody expected, never the refusals,
 * which are answers rather than incidents.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invite = vi.fn();
const withdraw = vi.fn();
const link = vi.fn();
const invitationRecipient = vi.fn();
const sendPortalMail = vi.fn();
let portalHost: string | null = "https://portal.example";

vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  requireViewer: async () => ({ userId: VIEWER }),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({
    stays: { invite, withdraw, link, invitationRecipient },
    invitationMail: { portal: sendPortalMail },
  }),
  portalOrigin: () => portalHost,
}));

const VIEWER = "ee000001-0000-4000-8000-000000000001";
const RESERVATION = "ee000002-0000-4000-8000-000000000001";
const TOKEN = "T".repeat(43);

const actions =
  await import("../../apps/operator-workspace/src/server/portal-invitation-actions");
const { PortalInvitationRefusedError } =
  await import("../../packages/ranza/stays/src");

beforeEach(() => {
  portalHost = "https://portal.example";
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  invite.mockReset();
  withdraw.mockReset();
  link.mockReset();
  invitationRecipient.mockReset();
  sendPortalMail.mockReset();
});

const ORGANIZATION = "ee000003-0000-4000-8000-000000000001";
const ISSUED = {
  token: TOKEN,
  expiresAt: "2026-11-14T10:00:00.000Z",
  replacedEarlier: true,
};

function theGuestIs(email: string | null) {
  invite.mockResolvedValue(ISSUED);
  // The address comes from the desk's own read, never from what the link's
  // holder reads, which no longer carries it (OA-S2-17).
  invitationRecipient.mockResolvedValue({
    organizationId: ORGANIZATION,
    guestEmail: email,
  });
  link.mockResolvedValue({
    guestEmailOnFile: email !== null,
    guestName: "Elif",
    organizationName: "Yurt",
  });
}

describe("making a link", () => {
  it("names the Portal and the token, and nothing of the locale, and queues the email in the desk's language", async () => {
    theGuestIs("elif@example.test");
    sendPortalMail.mockResolvedValue(undefined);

    await expect(actions.inviteToPortal("ar", RESERVATION)).resolves.toEqual({
      status: "issued",
      url: `https://portal.example/invite/${TOKEN}`,
      expiresAt: "2026-11-14T10:00:00.000Z",
      replacedEarlier: true,
      email: "queued",
      emailedTo: "elif@example.test",
    });
    expect(invite).toHaveBeenCalledWith(VIEWER, RESERVATION);
    expect(sendPortalMail).toHaveBeenCalledWith(
      VIEWER,
      expect.objectContaining({
        organizationId: ORGANIZATION,
        locale: "ar",
        recipientEmail: "elif@example.test",
        portalUrl: `https://portal.example/invite/${TOKEN}`,
      }),
    );
  });

  it("emails nobody when the Guest has no address, and says so", async () => {
    theGuestIs(null);

    await expect(
      actions.inviteToPortal("en", RESERVATION),
    ).resolves.toMatchObject({
      status: "issued",
      email: "no_recipient",
      emailedTo: null,
    });
    expect(sendPortalMail).not.toHaveBeenCalled();
  });

  it("keeps the link when the queue is down, says no email was sent, and records the failure without the address", async () => {
    theGuestIs("elif@example.test");
    sendPortalMail.mockRejectedValue(new Error("queue down"));

    await expect(
      actions.inviteToPortal("en", RESERVATION),
    ).resolves.toMatchObject({
      status: "issued",
      url: `https://portal.example/invite/${TOKEN}`,
      email: "failed",
      emailedTo: null,
    });
    const [event, context] = vi.mocked(console.error).mock.calls[0]!;
    expect(event).toBe("portal_invitation.email_failed");
    expect(JSON.stringify(context)).not.toContain("elif@example.test");
  });

  it("does not make a link when the Portal's address is unknown, so none is withdrawn for nothing", async () => {
    portalHost = null;

    await expect(actions.inviteToPortal("en", RESERVATION)).resolves.toEqual({
      status: "no_address",
    });
    expect(invite).not.toHaveBeenCalled();
  });

  it.each(["not_allowed", "already_connected"] as const)(
    "answers the module's refusal %s as an outcome, without recording it as a fault",
    async (reason) => {
      invite.mockRejectedValue(new PortalInvitationRefusedError(reason));

      await expect(actions.inviteToPortal("en", RESERVATION)).resolves.toEqual({
        status: "refused",
        reason,
      });
      expect(console.error).not.toHaveBeenCalled();
    },
  );

  it("records a fault with the booking and the viewer, never the token", async () => {
    invite.mockRejectedValue(new Error("connection lost"));

    await expect(actions.inviteToPortal("en", RESERVATION)).resolves.toEqual({
      status: "failed",
    });
    expect(console.error).toHaveBeenCalledWith(
      "portal_invitation.invite_failed",
      { reservationId: RESERVATION, userId: VIEWER },
      expect.any(Error),
    );
  });

  it("refuses a booking that is not an id and a language that does not exist", async () => {
    await expect(actions.inviteToPortal("en", "not-an-id")).resolves.toEqual({
      status: "failed",
    });
    await expect(actions.inviteToPortal("xx", RESERVATION)).resolves.toEqual({
      status: "failed",
    });
    expect(invite).not.toHaveBeenCalled();
  });
});

describe("withdrawing a link", () => {
  it("says withdrawn, and says when there was nothing live to withdraw", async () => {
    withdraw.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(
      actions.withdrawPortalInvitation("en", RESERVATION),
    ).resolves.toBe("withdrawn");
    await expect(
      actions.withdrawPortalInvitation("en", RESERVATION),
    ).resolves.toBe("nothing_to_withdraw");
  });

  it("answers a refusal as refused and a fault as failed, recording only the fault", async () => {
    withdraw.mockRejectedValueOnce(
      new PortalInvitationRefusedError("not_allowed"),
    );
    await expect(
      actions.withdrawPortalInvitation("en", RESERVATION),
    ).resolves.toBe("refused");
    expect(console.error).not.toHaveBeenCalled();

    withdraw.mockRejectedValueOnce(new Error("connection lost"));
    await expect(
      actions.withdrawPortalInvitation("en", RESERVATION),
    ).resolves.toBe("failed");
    expect(console.error).toHaveBeenCalledWith(
      "portal_invitation.withdraw_failed",
      { reservationId: RESERVATION, userId: VIEWER },
      expect.any(Error),
    );
  });
});
