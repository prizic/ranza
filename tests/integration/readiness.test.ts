/**
 * `/api/health` and `/api/ready` on both request hosts, against a real database.
 *
 * Liveness must answer without a database, because a restart is the response to
 * it failing and a restart does not fix a database. Readiness must say what is
 * true: 200 when both runtime roles answer a query, 503 when either does not
 * or does not answer in time — and must say so without handing whoever asked a
 * driver's message, a role name or a query.
 *
 * Each of the failing cases was watched by pointing the connection at a port
 * nothing listens on and removing the timeout, and going red.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

// A host will not compose without its auth secret; the probe is asked about
// connections, not about this, so the suite brings one of its own.
process.env.BETTER_AUTH_SECRET ??= "readiness-suite-secret-0123456789abcdef";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("../../apps/guest-portal/node_modules/server-only", () => ({}));
vi.mock("../../apps/control-plane/node_modules/server-only", () => ({}));
vi.mock("../../apps/storefront/node_modules/server-only", () => ({}));

const workspace = {
  name: "operator-workspace",
  health:
    await import("../../apps/operator-workspace/src/app/api/health/route"),
  ready: await import("../../apps/operator-workspace/src/app/api/ready/route"),
  probes: await import("../../apps/operator-workspace/src/server/probes"),
  composition:
    await import("../../apps/operator-workspace/src/server/composition"),
};
const portal = {
  name: "guest-portal",
  health: await import("../../apps/guest-portal/src/app/api/health/route"),
  ready: await import("../../apps/guest-portal/src/app/api/ready/route"),
  probes: await import("../../apps/guest-portal/src/server/probes"),
  composition: await import("../../apps/guest-portal/src/server/composition"),
};
const controlPlane = {
  name: "control-plane",
  health: await import("../../apps/control-plane/src/app/api/health/route"),
  ready: await import("../../apps/control-plane/src/app/api/ready/route"),
  probes: await import("../../apps/control-plane/src/server/probes"),
  composition: await import("../../apps/control-plane/src/server/composition"),
};
const storefront = {
  name: "storefront",
  health: await import("../../apps/storefront/src/app/api/health/route"),
  ready: await import("../../apps/storefront/src/app/api/ready/route"),
  probes: await import("../../apps/storefront/src/server/probes"),
  composition: await import("../../apps/storefront/src/server/composition"),
};

/** Nothing listens here, so a connection is refused at once. */
const NOWHERE = "postgresql://ranza_app:a-secret-password@127.0.0.1:1/ranza";

const ask = (path: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { headers });

async function withEnv<T>(
  overrides: Record<string, string>,
  run: () => Promise<T>,
): Promise<T> {
  const previous = Object.fromEntries(
    Object.keys(overrides).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, overrides);
  try {
    return await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

afterEach(async () => {
  vi.restoreAllMocks();
  await workspace.composition.disconnectComposition();
  await portal.composition.disconnectComposition();
  await controlPlane.composition.disconnectComposition();
  await storefront.composition.disconnectComposition();
});

describe.each([workspace, portal])("$name", (host) => {
  describe("GET /api/health", () => {
    it("answers 200 with its name, a timestamp and no caching", async () => {
      const response = host.health.GET(ask("/api/health"));

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
      const body = await response.json();
      expect(body).toMatchObject({ application: host.name, status: "ok" });
      expect(Date.parse(body.timestamp)).not.toBeNaN();
    });

    it("still answers 200 when the database is gone, because it asks it nothing", async () => {
      await withEnv(
        { DATABASE_URL: NOWHERE, AUTH_DATABASE_URL: NOWHERE },
        async () => {
          expect(host.health.GET(ask("/api/health")).status).toBe(200);
        },
      );
    });
  });

  describe("GET /api/ready", () => {
    it("is 200 when both runtime roles answer, and says so for each", async () => {
      const response = await host.ready.GET(ask("/api/ready"));

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = await response.json();
      expect(body).toMatchObject({
        application: host.name,
        status: "ready",
        checks: {
          tenantDb: { ok: true },
          authDb: { ok: true },
        },
      });
      expect(body.checks.tenantDb.latencyMs).toBeGreaterThanOrEqual(0);
      expect(body.checks.tenantDb.error).toBeUndefined();
    });

    it("echoes a request id it was sent, and makes one when it was not", async () => {
      const sent = await host.ready.GET(
        ask("/api/ready", {
          "x-request-id": "3f1c9a52-aaaa-4bbb-8ccc-0123456789ab",
        }),
      );
      expect(sent.headers.get("x-request-id")).toBe(
        "3f1c9a52-aaaa-4bbb-8ccc-0123456789ab",
      );
      const made = await host.ready.GET(ask("/api/ready"));
      expect(made.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("is 503 when the tenant role cannot connect, naming that check and not the other", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await withEnv({ DATABASE_URL: NOWHERE }, () =>
        host.ready.GET(ask("/api/ready")),
      );

      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = await response.json();
      expect(body.status).toBe("unhealthy");
      expect(body.checks.tenantDb).toMatchObject({ ok: false });
      expect(body.checks.tenantDb.error).toMatch(/^failed/);
      expect(body.checks.authDb.ok).toBe(true);

      // Whoever asked is told a classification, never the password, the role
      // or the address.
      const text = JSON.stringify(body);
      expect(text).not.toContain("a-secret-password");
      expect(text).not.toContain("ranza_app");
      expect(text).not.toContain("127.0.0.1");

      // The detail is in the server's own log, with the request id, and the
      // password is scrubbed from that too.
      const lines = log.mock.calls.map((call) => String(call[0]));
      const failed = lines.find((line) =>
        line.includes("readiness.check_failed"),
      );
      expect(failed).toBeDefined();
      expect(JSON.parse(failed!)).toMatchObject({
        level: "error",
        event: "readiness.check_failed",
        meta: { check: "tenantDb" },
        requestId: response.headers.get("x-request-id"),
      });
      expect(failed).not.toContain("a-secret-password");
    });

    it("is 503 when the credential role cannot connect", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await withEnv({ AUTH_DATABASE_URL: NOWHERE }, () =>
        host.ready.GET(ask("/api/ready")),
      );

      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body.checks.authDb.ok).toBe(false);
      expect(body.checks.tenantDb.ok).toBe(true);
    });

    it("is 503 when the host is not configured at all, rather than throwing", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const previous = process.env.BETTER_AUTH_SECRET;
      delete process.env.BETTER_AUTH_SECRET;
      try {
        const response = await host.ready.GET(ask("/api/ready"));
        expect(response.status).toBe(503);
      } finally {
        process.env.BETTER_AUTH_SECRET = previous!;
      }
    });

    it("is 503, and does not wait, when a database does not answer in time", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const startedAt = Date.now();

      // A check that really is stuck in the server, with a limit of 200 ms.
      const response = await host.probes.readinessResponse(ask("/api/ready"), {
        timeoutMs: 200,
        checks: {
          tenantDb: async () => {
            const { createPrismaClient } =
              await import("../../packages/db/src");
            const slow = createPrismaClient(process.env.DATABASE_URL!);
            try {
              await slow.$queryRawUnsafe("select pg_sleep(2)");
            } finally {
              await slow.$disconnect();
            }
          },
          authDb: async () => {},
        },
      });

      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body.checks.tenantDb).toMatchObject({
        ok: false,
        error: "timeout",
      });
      expect(body.checks.authDb.ok).toBe(true);
      expect(body.checks.tenantDb.latencyMs).toBeLessThan(1_000);
      expect(Date.now() - startedAt).toBeLessThan(1_500);
    });

    it("answers 200 again once the database is back, without a restart", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const down = await withEnv({ DATABASE_URL: NOWHERE }, () =>
        host.ready.GET(ask("/api/ready")),
      );
      expect(down.status).toBe(503);

      await host.composition.disconnectComposition();
      expect((await host.ready.GET(ask("/api/ready"))).status).toBe(200);
    });
  });
});

describe("what the pool does when asked to stop", () => {
  it("releases its connections, and does nothing when nothing was composed", async () => {
    await expect(
      workspace.composition.disconnectComposition(),
    ).resolves.toBeUndefined();

    expect((await workspace.ready.GET(ask("/api/ready"))).status).toBe(200);
    await expect(
      workspace.composition.disconnectComposition(),
    ).resolves.toBeUndefined();
    await expect(
      workspace.composition.disconnectComposition(),
    ).resolves.toBeUndefined();
  });
});

describe("control-plane", () => {
  it("answers 200 on /api/health without touching a database", async () => {
    const response = await withEnv(
      { CONTROL_PLANE_DATABASE_URL: NOWHERE, AUTH_DATABASE_URL: NOWHERE },
      async () => controlPlane.health.GET(ask("/api/health")),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      application: "control-plane",
      status: "ok",
    });
  });

  it("answers 200 on /api/ready when controlPlaneDb and authDb answer, and 503 with scrubbing when either fails", async () => {
    const ok = await controlPlane.ready.GET(ask("/api/ready"));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      application: "control-plane",
      status: "ready",
      checks: { controlPlaneDb: { ok: true }, authDb: { ok: true } },
    });

    vi.spyOn(console, "error").mockImplementation(() => {});
    await controlPlane.composition.disconnectComposition();
    const failed = await withEnv({ CONTROL_PLANE_DATABASE_URL: NOWHERE }, () =>
      controlPlane.ready.GET(ask("/api/ready")),
    );
    expect(failed.status).toBe(503);
    const body = await failed.json();
    expect(body.checks.controlPlaneDb.ok).toBe(false);
    expect(body.checks.authDb.ok).toBe(true);
    expect(JSON.stringify(body)).not.toContain("a-secret-password");
  });
});

describe("storefront", () => {
  it("answers 200 on /api/health without touching a database", async () => {
    const response = await withEnv({ DATABASE_URL: NOWHERE }, async () =>
      storefront.health.GET(ask("/api/health")),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      application: "storefront",
      status: "ok",
    });
  });

  it("answers 200 on /api/ready when tenantDb answers, and 503 with scrubbing when unreachable", async () => {
    const ok = await storefront.ready.GET(ask("/api/ready"));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      application: "storefront",
      status: "ready",
      checks: { tenantDb: { ok: true } },
    });

    vi.spyOn(console, "error").mockImplementation(() => {});
    await storefront.composition.disconnectComposition();
    const failed = await withEnv({ DATABASE_URL: NOWHERE }, () =>
      storefront.ready.GET(ask("/api/ready")),
    );
    expect(failed.status).toBe(503);
    const body = await failed.json();
    expect(body.checks.tenantDb.ok).toBe(false);
    expect(JSON.stringify(body)).not.toContain("a-secret-password");
  });
});
