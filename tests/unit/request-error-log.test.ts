/**
 * The server's record of a failed request (RANZ-76) names where the request was
 * going and never its query, which can carry a credential: an invitation link
 * is `?token=` (PEOPLE-01). It is one JSON line, and it carries the request id
 * the proxy gave the request so the failure can be found from a response.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestError as portalOnRequestError } from "../../apps/guest-portal/src/instrumentation";
import { onRequestError } from "../../apps/operator-workspace/src/instrumentation";

type ErrorContext = Parameters<typeof onRequestError>[2];

const context = {
  routerKind: "App Router",
  routePath: "/[locale]/accept-invitation",
  routeType: "render",
  revalidateReason: undefined,
} as ErrorContext;

function lastRecord(log: ReturnType<typeof vi.spyOn>) {
  const [line] = log.mock.calls.at(-1) ?? [];
  return JSON.parse(String(line)) as Record<string, unknown>;
}

describe("the record of a failed request", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names the path and leaves out the query", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await onRequestError(
      Object.assign(new Error("render failed"), { digest: "4242" }),
      {
        path: "/tr/accept-invitation?token=an-invitation-credential",
        method: "GET",
        headers: {},
      },
      context,
    );

    const record = lastRecord(log);
    expect(record).toMatchObject({
      level: "error",
      service: "operator-workspace",
      event: "request.failed",
      operation: "GET /[locale]/accept-invitation",
      meta: { digest: "4242", path: "/tr/accept-invitation" },
    });
    expect(JSON.stringify(record)).not.toContain("an-invitation-credential");
  });

  it("carries the request id the proxy gave the request, and the error's stack", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await onRequestError(
      new Error("render failed"),
      {
        path: "/tr/today",
        method: "GET",
        headers: { "x-request-id": "3f1c9a52-aaaa-4bbb-8ccc-0123456789ab" },
      },
      context,
    );

    const record = lastRecord(log);
    expect(record.requestId).toBe("3f1c9a52-aaaa-4bbb-8ccc-0123456789ab");
    expect(record.error).toMatchObject({
      name: "Error",
      message: "render failed",
      stack: expect.stringContaining("render failed"),
    });
  });

  it("is written by the Portal too, under its own name", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await portalOnRequestError(
      new Error("render failed"),
      { path: "/tr/stay", method: "GET", headers: {} },
      context,
    );

    expect(lastRecord(log)).toMatchObject({
      service: "guest-portal",
      event: "request.failed",
    });
  });

  it("records a person leaving a page that was still streaming as an abort, not a failure", async () => {
    const errors = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const info = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const request = { path: "/en/today", method: "GET", headers: {} };

    for (const handler of [onRequestError, portalOnRequestError]) {
      await handler(
        new Error("The destination stream closed early."),
        request,
        context,
      );
    }

    expect(errors).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toMatchObject({
      level: "info",
      event: "request.aborted",
    });
  });
});
