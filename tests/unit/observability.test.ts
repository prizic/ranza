import { describe, expect, it, vi } from "vitest";
import {
  REDACTED,
  checkReadiness,
  createHealthPayload,
  createLogger,
  createMetricsRegistry,
  parseLogLevel,
  redact,
  resolveRequestId,
  type LogRecord,
} from "../../packages/observability/src";

function capture(options: Parameters<typeof createLogger>[0]) {
  const lines: string[] = [];
  const logger = createLogger({
    ...options,
    sink: (line) => lines.push(line),
    now: () => new Date("2026-11-30T10:00:00.000Z"),
  });
  const records = () => lines.map((line) => JSON.parse(line) as LogRecord);
  return { logger, lines, records };
}

describe("createLogger", () => {
  it("writes one JSON object per line with the documented fields", () => {
    const { logger, lines, records } = capture({ service: "workspace" });

    logger.info("request.completed", {
      requestId: "req-12345678",
      operation: "GET /api/ready",
      durationMs: 12,
      meta: { status: 200 },
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("\n");
    expect(records()[0]).toEqual({
      timestamp: "2026-11-30T10:00:00.000Z",
      level: "info",
      service: "workspace",
      event: "request.completed",
      requestId: "req-12345678",
      operation: "GET /api/ready",
      durationMs: 12,
      meta: { status: 200 },
    });
  });

  it("drops lines below its level and keeps the rest", () => {
    const { logger, records } = capture({ service: "w", level: "warn" });

    logger.debug("a");
    logger.info("b");
    logger.warn("c");
    logger.error("d");

    expect(records().map((record) => record.event)).toEqual(["c", "d"]);
  });

  it("writes nothing at all when silent", () => {
    const { logger, lines } = capture({ service: "w", level: "silent" });
    logger.error("boom");
    expect(lines).toEqual([]);
  });

  it("serializes an error with its name, message, code and stack", () => {
    const { logger, records } = capture({ service: "w" });
    const failure = Object.assign(new Error("connection refused"), {
      code: "ECONNREFUSED",
    });

    logger.error("db.failed", { error: failure });

    const error = records()[0]!.error as Record<string, string>;
    expect(error.name).toBe("Error");
    expect(error.message).toBe("connection refused");
    expect(error.code).toBe("ECONNREFUSED");
    expect(error.stack).toContain("connection refused");
  });

  it("scrubs credentials out of an error message", () => {
    const { logger, lines } = capture({ service: "w" });

    logger.error("db.failed", {
      error: new Error(
        "could not connect to postgresql://ranza_app:hunter2@db:5432/ranza",
      ),
    });

    expect(lines[0]).not.toContain("hunter2");
    expect(lines[0]).toContain("postgresql://ranza_app:[REDACTED]@db:5432");
  });

  it("carries child bindings and merges their meta", () => {
    const { logger, records } = capture({ service: "w" });

    logger
      .child({ requestId: "req-aaaaaaaa", meta: { route: "/x" } })
      .info("step", { meta: { n: 1 } });

    expect(records()[0]).toMatchObject({
      requestId: "req-aaaaaaaa",
      meta: { route: "/x", n: 1 },
    });
  });

  it("survives a sink that throws", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createLogger({
      service: "w",
      sink: () => {
        throw new Error("disk full");
      },
    });

    expect(() => logger.info("still.running")).not.toThrow();
    expect(errors).toHaveBeenCalledWith(
      "log.sink_failed",
      "Error: disk full",
      expect.stringContaining("still.running"),
    );
    errors.mockRestore();
  });

  it("serializes a circular reference rather than throwing", () => {
    const { logger, records } = capture({ service: "w" });
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;

    logger.info("cycle", { meta: loop });

    expect(JSON.stringify(records()[0]!.meta)).toContain('"[Circular]"');
    expect(records()[0]!.meta).toMatchObject({ name: "loop" });
  });
});

describe("parseLogLevel", () => {
  it("reads a level in any case, and ignores anything that is not one", () => {
    expect(parseLogLevel("debug")).toBe("debug");
    expect(parseLogLevel(" WARN ")).toBe("warn");
    expect(parseLogLevel("silent")).toBe("silent");
    expect(parseLogLevel("verbose")).toBeUndefined();
    expect(parseLogLevel("")).toBeUndefined();
    expect(parseLogLevel(undefined)).toBeUndefined();
  });
});

describe("redaction", () => {
  it.each([
    "password",
    "newPassword",
    "token",
    "accessToken",
    "refresh_token",
    "secret",
    "clientSecret",
    "authorization",
    "Authorization",
    "cookie",
    "set-cookie",
    "apiKey",
    "x-api-key",
    "API_KEY",
    "documentNumber",
    "creditCard",
    "ssn",
    "tcKimlik",
    "tc_kimlik",
  ])("redacts the key %s whatever its value", (key) => {
    expect(redact({ [key]: "value" })).toEqual({ [key]: REDACTED });
    expect(redact({ [key]: 12345678901 })).toEqual({ [key]: REDACTED });
    expect(redact({ [key]: { nested: true } })).toEqual({ [key]: REDACTED });
  });

  it("leaves a key that only contains a short sensitive word alone", () => {
    expect(redact({ className: "x", pinned: true, shipping: "y" })).toEqual({
      className: "x",
      pinned: true,
      shipping: "y",
    });
  });

  it("redacts at any depth, inside arrays too", () => {
    const result = redact({
      request: { headers: [{ authorization: "Bearer abc", accept: "json" }] },
    });
    expect(result).toEqual({
      request: { headers: [{ authorization: REDACTED, accept: "json" }] },
    });
  });

  it("scrubs a bearer token that sits inside free text", () => {
    expect(redact("sent Bearer abc.def.ghi to upstream")).toBe(
      `sent Bearer ${REDACTED} to upstream`,
    );
  });

  it("masks an email's domain by default and keeps it when asked", () => {
    expect(redact("mail ayse@example.com now")).toBe("mail ayse@*** now");
    expect(redact("mail ayse@example.com now", { maskEmails: false })).toBe(
      "mail ayse@example.com now",
    );
  });

  it("does not mask the host of a URL whose credentials were scrubbed", () => {
    expect(redact("postgresql://u:p@db.internal:5432/x")).toBe(
      `postgresql://u:${REDACTED}@db.internal:5432/x`,
    );
  });

  it("handles circular structures, bigint, dates, maps and sets", () => {
    const loop: Record<string, unknown> = {};
    loop.a = { back: loop };
    expect(
      redact({
        loop,
        big: 10n,
        when: new Date("2026-01-02T03:04:05.000Z"),
        map: new Map([["token", "x"]]),
        set: new Set([1, 2]),
      }),
    ).toEqual({
      loop: { a: { back: "[Circular]" } },
      big: "10",
      when: "2026-01-02T03:04:05.000Z",
      map: { token: REDACTED },
      set: [1, 2],
    });
  });

  it("does not call a shared, non-circular object circular", () => {
    const shared = { n: 1 };
    expect(redact({ a: shared, b: shared })).toEqual({
      a: { n: 1 },
      b: { n: 1 },
    });
  });

  it("stops at a depth limit instead of recursing forever", () => {
    let deep: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 30; i += 1) deep = { child: deep };
    expect(JSON.stringify(redact(deep))).toContain("[MaxDepth]");
  });

  it("truncates a very long string", () => {
    const result = redact("x".repeat(10_000)) as string;
    expect(result.length).toBeLessThan(2_100);
    expect(result).toContain("[truncated]");
  });

  it("redacts the cause of an error", () => {
    const error = new Error("outer", {
      cause: new Error("reaching postgresql://u:pw@h/db"),
    });
    expect(JSON.stringify(redact(error))).not.toContain(":pw@");
  });
});

describe("createMetricsRegistry", () => {
  it("counts by name and labels, separately per label set", () => {
    const metrics = createMetricsRegistry();

    metrics.incCounter("http.requests", { status: 200 });
    metrics.incCounter("http.requests", { status: 200 });
    metrics.incCounter("http.requests", { status: 500 });
    metrics.incCounter("worker.dead_letters", {}, 3);

    const { counters } = metrics.snapshot();
    expect(counters).toEqual(
      expect.arrayContaining([
        { name: "http.requests", labels: { status: 200 }, value: 2 },
        { name: "http.requests", labels: { status: 500 }, value: 1 },
        { name: "worker.dead_letters", labels: {}, value: 3 },
      ]),
    );
    expect(counters).toHaveLength(3);
  });

  it("treats label order as irrelevant", () => {
    const metrics = createMetricsRegistry();
    metrics.incCounter("c", { a: 1, b: 2 });
    metrics.incCounter("c", { b: 2, a: 1 });
    expect(metrics.snapshot().counters).toHaveLength(1);
    expect(metrics.snapshot().counters[0]!.value).toBe(2);
  });

  it("fills cumulative histogram buckets with count, sum and max", () => {
    const metrics = createMetricsRegistry({ buckets: [10, 100] });

    metrics.observeDuration("latency", 4);
    metrics.observeDuration("latency", 50);
    metrics.observeDuration("latency", 5_000);

    expect(metrics.snapshot().histograms[0]).toEqual({
      name: "latency",
      labels: {},
      count: 3,
      sumMs: 5_054,
      maxMs: 5_000,
      buckets: { "10": 1, "100": 2, "+Inf": 3 },
    });
  });

  it("times a block with startTimer", () => {
    let clock = 1_000;
    const metrics = createMetricsRegistry({ now: () => clock });

    const stop = metrics.startTimer("job");
    clock = 1_250;

    expect(stop()).toBe(250);
    expect(metrics.snapshot().histograms[0]).toMatchObject({
      name: "job",
      count: 1,
      sumMs: 250,
    });
  });

  it("ignores a negative or non-finite amount and duration", () => {
    const metrics = createMetricsRegistry();
    metrics.incCounter("c", {}, -1);
    metrics.incCounter("c", {}, Number.NaN);
    metrics.observeDuration("h", Number.POSITIVE_INFINITY);
    expect(metrics.snapshot()).toEqual({
      counters: [],
      histograms: [],
      droppedSeries: 0,
    });
  });

  it("refuses new series past its cap and says how many it refused", () => {
    const metrics = createMetricsRegistry({ maxSeries: 2 });

    metrics.incCounter("c", { id: 1 });
    metrics.incCounter("c", { id: 2 });
    metrics.incCounter("c", { id: 3 });
    metrics.incCounter("c", { id: 1 });

    const snapshot = metrics.snapshot();
    expect(snapshot.counters).toHaveLength(2);
    expect(snapshot.droppedSeries).toBe(1);
    expect(snapshot.counters.find((s) => s.labels.id === 1)!.value).toBe(2);
  });
});

describe("checkReadiness", () => {
  it("is ready when every check passes", async () => {
    const report = await checkReadiness(
      { app: async () => 1, auth: async () => 1 },
      1_000,
      { application: "workspace" },
    );

    expect(report.status).toBe("ready");
    expect(report.application).toBe("workspace");
    expect(Date.parse(report.timestamp)).not.toBeNaN();
    expect(report.checks.app).toMatchObject({ ok: true });
    expect(report.checks.app!.error).toBeUndefined();
    expect(report.checks.auth!.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("is unhealthy when a check fails, and reports a code, never the message", async () => {
    const failure = Object.assign(
      new Error(
        'password authentication failed for user "ranza_app" at postgresql://ranza_app:hunter2@db/ranza: select 1',
      ),
      { code: "28P01" },
    );
    const seen: unknown[] = [];

    const report = await checkReadiness(
      { app: async () => 1, auth: () => Promise.reject(failure) },
      1_000,
      { onFailure: (_name, error) => seen.push(error) },
    );

    expect(report.status).toBe("unhealthy");
    expect(report.checks.auth).toMatchObject({
      ok: false,
      error: "failed:28P01",
    });
    expect(JSON.stringify(report)).not.toMatch(/hunter2|ranza_app|select 1/);
    expect(seen).toEqual([failure]);
  });

  it("falls back to the error's class name, and never throws on a non-error", async () => {
    class DriverError extends Error {
      override name = "DriverError";
    }
    const report = await checkReadiness({
      a: () => Promise.reject(new DriverError("secret detail")),
      b: () => Promise.reject("a bare string"),
      c: () => {
        throw new Error("synchronous");
      },
    });

    expect(report.checks.a!.error).toBe("failed:DriverError");
    expect(report.checks.b!.error).toBe("failed");
    expect(report.checks.c!.error).toBe("failed:Error");
    expect(JSON.stringify(report)).not.toContain("secret detail");
  });

  it("fails a check that does not answer in time, without waiting for it", async () => {
    vi.useFakeTimers();
    try {
      const pending = checkReadiness(
        { slow: () => new Promise(() => {}) },
        500,
      );
      await vi.advanceTimersByTimeAsync(500);
      const report = await pending;

      expect(report.status).toBe("unhealthy");
      expect(report.checks.slow).toMatchObject({ ok: false, error: "timeout" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("is not held up by one slow check among fast ones", async () => {
    const started = Date.now();
    const report = await checkReadiness(
      {
        fast: async () => 1,
        slow: () => new Promise((resolve) => setTimeout(resolve, 5_000)),
      },
      50,
    );

    expect(Date.now() - started).toBeLessThan(1_000);
    expect(report.checks.fast!.ok).toBe(true);
    expect(report.checks.slow!.error).toBe("timeout");
  });

  it("does not raise an unhandled rejection for a check that fails after its timeout", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const report = await checkReadiness(
        {
          late: () =>
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error("late")), 60),
            ),
        },
        10,
      );
      await new Promise((resolve) => setTimeout(resolve, 120));

      expect(report.checks.late!.error).toBe("timeout");
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("is degraded, not unhealthy, when only a non-critical check fails", async () => {
    const report = await checkReadiness({
      database: async () => 1,
      mailer: {
        run: () => Promise.reject(new Error("smtp down")),
        critical: false,
      },
    });

    expect(report.status).toBe("degraded");
    expect(report.checks.mailer!.ok).toBe(false);
  });

  it("stays unhealthy when a critical and a non-critical check both fail", async () => {
    const report = await checkReadiness({
      mailer: { run: () => Promise.reject(new Error("x")), critical: false },
      database: () => Promise.reject(new Error("y")),
    });
    expect(report.status).toBe("unhealthy");
  });

  it("is ready with no checks at all", async () => {
    expect((await checkReadiness({})).status).toBe("ready");
  });
});

describe("resolveRequestId", () => {
  it("passes a safe correlation id through", () => {
    expect(resolveRequestId("a1b2c3d4-e5f6-4789-8abc-def012345678")).toBe(
      "a1b2c3d4-e5f6-4789-8abc-def012345678",
    );
    expect(resolveRequestId("  edge-req_12345  ")).toBe("edge-req_12345");
  });

  it.each([
    null,
    undefined,
    "",
    "short",
    "has spaces in it",
    "line\nbreak-injection",
    "x".repeat(129),
    "semi;colon-12345",
    "<script>alert(1)</script>",
  ])("replaces %j with a new UUID v4", (value) => {
    expect(resolveRequestId(value)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("makes a different id each time", () => {
    expect(resolveRequestId(null)).not.toBe(resolveRequestId(null));
  });
});

describe("createHealthPayload", () => {
  it("is still the liveness answer, now timestamped", () => {
    expect(
      createHealthPayload("worker", new Date("2026-11-30T10:00:00.000Z")),
    ).toEqual({
      application: "worker",
      status: "ok",
      timestamp: "2026-11-30T10:00:00.000Z",
    });
    expect(createHealthPayload("worker")).toMatchObject({
      application: "worker",
      status: "ok",
    });
  });
});
