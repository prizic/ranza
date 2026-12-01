import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PublicApiRefusedError,
  generateApiKey,
} from "../../packages/ranza/integrations/src";

const publicApi = {
  authenticate: vi.fn(),
  properties: vi.fn(),
};

vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({ publicApi }),
}));
vi.mock("../../apps/operator-workspace/src/server/telemetry", () => ({
  telemetry: () => ({ logger: { error: vi.fn() } }),
}));

const { handleApiCall, isoDate, optionalUuid, wholeNumber } =
  await import("../../apps/operator-workspace/src/server/public-api-http");

const key = generateApiKey();

function request(headers: Record<string, string> = {}): Request {
  return new Request("https://app.example.test/api/v1/properties", { headers });
}

const call = (run = vi.fn(async () => Response.json({ ok: true }))) => ({
  scope: "properties:read",
  bucket: "read" as const,
  run,
});

beforeEach(() => {
  publicApi.authenticate.mockReset();
});

describe("a call to the public API (ADR 0085)", () => {
  it.each([
    ["no Authorization header", {}],
    ["a key of the wrong shape", { authorization: "Bearer rk_live_nope" }],
    ["a different scheme", { authorization: `Basic ${key.rawKey}` }],
  ])("is 401 for %s, and the database is not asked", async (_name, headers) => {
    const run = vi.fn();
    const response = await handleApiCall(request(headers), call(run));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(publicApi.authenticate).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid", 401],
    ["forbidden_scope", 403],
    ["forbidden_organization", 403],
  ])("is %s -> %i, and the reader does not run", async (outcome, status) => {
    publicApi.authenticate.mockResolvedValue({
      outcome,
      retryAfterSeconds: null,
    });
    const run = vi.fn();
    const response = await handleApiCall(
      request({ authorization: `Bearer ${key.rawKey}` }),
      call(run),
    );
    expect(response.status).toBe(status);
    expect(run).not.toHaveBeenCalled();
  });

  it("is 429 with Retry-After when the rate limit is reached", async () => {
    publicApi.authenticate.mockResolvedValue({
      outcome: "rate_limited",
      retryAfterSeconds: 17,
    });
    const response = await handleApiCall(
      request({ authorization: `Bearer ${key.rawKey}` }),
      call(),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("17");
  });

  it("asks the database about the hash of the key and the scope of the route, never the key itself", async () => {
    publicApi.authenticate.mockResolvedValue({
      outcome: "ok",
      retryAfterSeconds: null,
    });
    await handleApiCall(
      request({ authorization: `Bearer ${key.rawKey}` }),
      call(),
    );
    expect(publicApi.authenticate).toHaveBeenCalledWith(
      key.keyHash,
      "properties:read",
      "read",
    );
    expect(JSON.stringify(publicApi.authenticate.mock.calls)).not.toContain(
      key.rawKey,
    );
  });

  it("answers with the route's response and names the request, using the id it was sent when it is safe", async () => {
    publicApi.authenticate.mockResolvedValue({
      outcome: "ok",
      retryAfterSeconds: null,
    });
    const run = vi.fn(async (_hash: string, requestId: string) =>
      Response.json({ requestId }),
    );
    const response = await handleApiCall(
      request({
        authorization: `Bearer ${key.rawKey}`,
        "x-request-id": "caller-id-0001",
      }),
      call(run),
    );
    expect(response.status).toBe(200);
    expect(run).toHaveBeenCalledWith(key.keyHash, "caller-id-0001");
  });

  it("is 401 when the key stopped being valid between the check and the read, and 400 when the database refuses the request", async () => {
    publicApi.authenticate.mockResolvedValue({
      outcome: "ok",
      retryAfterSeconds: null,
    });
    const header = { authorization: `Bearer ${key.rawKey}` };
    const revoked = await handleApiCall(
      request(header),
      call(vi.fn().mockRejectedValue(new PublicApiRefusedError("key_refused"))),
    );
    expect(revoked.status).toBe(401);
    const bad = await handleApiCall(
      request(header),
      call(vi.fn().mockRejectedValue(new PublicApiRefusedError("bad_request"))),
    );
    expect(bad.status).toBe(400);
  });

  it("is 500 with the request id, and reports the fault, when the database fails", async () => {
    publicApi.authenticate.mockRejectedValue(new Error("connection reset"));
    const response = await handleApiCall(
      request({ authorization: `Bearer ${key.rawKey}` }),
      call(),
    );
    expect(response.status).toBe(500);
    const body = (await response.json()) as {
      error: { code: string };
      requestId: string;
    };
    expect(body.error.code).toBe("internal_error");
    expect(body.requestId).toBe(response.headers.get("x-request-id"));
    expect(JSON.stringify(body)).not.toContain("connection reset");
  });

  it("never sends a body that stores, and sets x-request-id on every answer", async () => {
    const response = await handleApiCall(request(), call());
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
  });
});

describe("what a route accepts from a query string", () => {
  it("reads a date only if it is a real one", () => {
    expect(isoDate("2030-02-28")).toBe("2030-02-28");
    expect(isoDate("2030-02-30")).toBeNull();
    expect(isoDate("2030-2-3")).toBeNull();
    expect(isoDate(20300101)).toBeNull();
  });

  it("reads a uuid, an absent one, and one that is not", () => {
    expect(optionalUuid(null)).toBeNull();
    expect(optionalUuid("")).toBeNull();
    expect(optionalUuid("not-a-uuid")).toBeUndefined();
    expect(optionalUuid("aa111111-1111-4111-8111-111111111111")).toBe(
      "aa111111-1111-4111-8111-111111111111",
    );
  });

  it("reads a whole number within bounds, a default when absent, null when out of bounds", () => {
    expect(wholeNumber(null, 50, 1, 100)).toBe(50);
    expect(wholeNumber("7", 50, 1, 100)).toBe(7);
    expect(wholeNumber("0", 50, 1, 100)).toBeNull();
    expect(wholeNumber("1.5", 50, 1, 100)).toBeNull();
    expect(wholeNumber("101", 50, 1, 100)).toBeNull();
    expect(wholeNumber("abc", 50, 1, 100)).toBeNull();
  });
});
