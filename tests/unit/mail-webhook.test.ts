import { describe, expect, it, vi } from "vitest";

import {
  createMailWebhookHandler,
  signWebhook,
  suppressionNoticeOf,
  verifyWebhookSignature,
  WEBHOOK_TOLERANCE_SECONDS,
} from "../../packages/platform/notifications/src";

const SECRET = `whsec_${Buffer.from("a-signing-key-of-some-length").toString("base64")}`;
const NOW_SECONDS = 1_800_000_000;

const BOUNCE = JSON.stringify({
  type: "email.bounced",
  created_at: "2026-12-05T10:00:00Z",
  data: {
    email_id: "re_abc",
    to: ["gone@example.test"],
    bounce: { type: "Permanent", subType: "Suppressed", message: "no" },
  },
});

function headersFor(body: string, at = NOW_SECONDS, id = "msg_1") {
  return {
    id,
    timestamp: String(at),
    signature: signWebhook(SECRET, id, String(at), body),
  };
}

describe("verifyWebhookSignature", () => {
  const check = (
    overrides: Partial<Parameters<typeof verifyWebhookSignature>[0]> = {},
  ) =>
    verifyWebhookSignature({
      secret: SECRET,
      headers: headersFor(BOUNCE),
      body: BOUNCE,
      nowSeconds: NOW_SECONDS,
      ...overrides,
    });

  it("NT-DEF-13: accepts a delivery signed with the endpoint's secret", () => {
    expect(check()).toEqual({ ok: true });
  });

  it("NT-DEF-13: refuses a body that changed by one character", () => {
    expect(check({ body: BOUNCE.replace("Permanent", "Permanenu") })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
  });

  it("NT-DEF-13: refuses a signature made with another secret", () => {
    const other = `whsec_${Buffer.from("somebody-elses-key-entirely").toString("base64")}`;
    expect(
      check({
        headers: {
          ...headersFor(BOUNCE),
          signature: signWebhook(other, "msg_1", String(NOW_SECONDS), BOUNCE),
        },
      }),
    ).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("NT-DEF-13: accepts any one of several signatures, as while a secret is being rotated", () => {
    const good = headersFor(BOUNCE).signature;
    expect(
      check({
        headers: { ...headersFor(BOUNCE), signature: `v1,AAAA ${good}` },
      }),
    ).toEqual({ ok: true });
  });

  it("NT-DEF-13: refuses a delivery whose id was swapped, because the id is signed", () => {
    expect(
      check({ headers: { ...headersFor(BOUNCE), id: "msg_other" } }),
    ).toEqual({ ok: false, reason: "bad_signature" });
  });

  it.each([
    [
      "five minutes and a second old",
      NOW_SECONDS - WEBHOOK_TOLERANCE_SECONDS - 1,
    ],
    [
      "five minutes and a second in the future",
      NOW_SECONDS + WEBHOOK_TOLERANCE_SECONDS + 1,
    ],
  ])("NT-DEF-13: refuses a timestamp %s", (_label, at) => {
    expect(check({ headers: headersFor(BOUNCE, at) })).toEqual({
      ok: false,
      reason: "stale_timestamp",
    });
  });

  it("NT-DEF-13: accepts a timestamp exactly at the tolerance", () => {
    expect(
      check({
        headers: headersFor(BOUNCE, NOW_SECONDS - WEBHOOK_TOLERANCE_SECONDS),
      }),
    ).toEqual({ ok: true });
  });

  it("NT-DEF-13: refuses a delivery missing any of the three headers", () => {
    for (const missing of ["id", "timestamp", "signature"] as const) {
      expect(
        check({ headers: { ...headersFor(BOUNCE), [missing]: null } }),
      ).toEqual({ ok: false, reason: "missing_headers" });
    }
  });

  it("NT-DEF-13: refuses a timestamp that is not a number", () => {
    expect(
      check({ headers: { ...headersFor(BOUNCE), timestamp: "soon" } }),
    ).toEqual({ ok: false, reason: "stale_timestamp" });
  });
});

describe("suppressionNoticeOf", () => {
  it("NT-DEF-13: a permanent bounce is a hard bounce, named by the provider's message id", () => {
    expect(suppressionNoticeOf(JSON.parse(BOUNCE))).toEqual({
      providerMessageId: "re_abc",
      reason: "hard_bounce",
    });
  });

  it("NT-DEF-13: a spam complaint is a complaint", () => {
    expect(
      suppressionNoticeOf({
        type: "email.complained",
        data: { email_id: "re_x", to: ["a@example.test"] },
      }),
    ).toEqual({ providerMessageId: "re_x", reason: "spam_complaint" });
  });

  it.each([
    [
      "a temporary bounce",
      {
        type: "email.bounced",
        data: { email_id: "re_1", bounce: { type: "Temporary" } },
      },
    ],
    ["a delivery", { type: "email.delivered", data: { email_id: "re_1" } }],
    [
      "a bounce naming no message",
      { type: "email.bounced", data: { bounce: { type: "Permanent" } } },
    ],
    [
      "a bounce with an empty message id",
      {
        type: "email.bounced",
        data: { email_id: "", bounce: { type: "Permanent" } },
      },
    ],
    ["a body that is not an object", "email.bounced"],
    ["null", null],
  ])("NT-DEF-13: %s suppresses nothing", (_label, body) => {
    expect(suppressionNoticeOf(body)).toBeNull();
  });
});

describe("createMailWebhookHandler", () => {
  function handler(secret: string | undefined, recorded = true) {
    const $queryRaw = vi.fn(async () => [{ recorded }]);
    return {
      $queryRaw,
      handle: createMailWebhookHandler({
        db: { $queryRaw: $queryRaw as never },
        secret,
        now: () => NOW_SECONDS * 1000,
      }),
    };
  }

  it("NT-DEF-13: records a verified hard bounce once, against the provider's message and the delivery's own id", async () => {
    const { handle, $queryRaw } = handler(SECRET);
    expect(await handle({ headers: headersFor(BOUNCE), body: BOUNCE })).toEqual(
      { status: "recorded" },
    );
    expect($queryRaw).toHaveBeenCalledTimes(1);
    const values = $queryRaw.mock.calls[0]!.slice(1);
    expect(values).toEqual(["re_abc", "hard_bounce", "msg_1"]);
  });

  it("NT-DEF-13: says ignored, not recorded, when the database already holds it", async () => {
    const { handle } = handler(SECRET, false);
    expect(await handle({ headers: headersFor(BOUNCE), body: BOUNCE })).toEqual(
      { status: "ignored" },
    );
  });

  it("NT-DEF-13: never touches the database for a delivery it cannot vouch for", async () => {
    const { handle, $queryRaw } = handler(SECRET);
    const forged = { ...headersFor(BOUNCE), signature: "v1,Zm9yZ2Vk" };
    expect(await handle({ headers: forged, body: BOUNCE })).toEqual({
      status: "refused",
      reason: "bad_signature",
    });
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it("NT-DEF-13: refuses everything when no secret is configured, so the provider retries once it is", async () => {
    const { handle, $queryRaw } = handler(undefined);
    expect(await handle({ headers: headersFor(BOUNCE), body: BOUNCE })).toEqual(
      { status: "refused", reason: "not_configured" },
    );
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it("NT-DEF-13: acknowledges a verified delivery milestone without recording anything", async () => {
    const { handle, $queryRaw } = handler(SECRET);
    const body = JSON.stringify({
      type: "email.delivered",
      data: { email_id: "re_abc" },
    });
    expect(await handle({ headers: headersFor(body), body })).toEqual({
      status: "ignored",
    });
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it("NT-DEF-13: refuses a signed body that is not JSON", async () => {
    const { handle } = handler(SECRET);
    const body = "not json";
    expect(await handle({ headers: headersFor(body), body })).toEqual({
      status: "refused",
      reason: "malformed_body",
    });
  });
});
