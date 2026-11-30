/**
 * What the worker reports about itself, without a database: one correlation id
 * per pass, a failed pass that does not take the process down, a heartbeat that
 * turns loud when events are being lost, and Nest's own lines in our format.
 */
import { describe, expect, it, vi } from "vitest";
import { HeartbeatService } from "../../apps/worker/src/heartbeat/heartbeat.service";
import { observePass, toNestLogger } from "../../apps/worker/src/telemetry";
import { OutboxDispatcherService } from "../../apps/worker/src/outbox/outbox.dispatcher";
import { capturingTelemetry } from "./worker-telemetry";

describe("observePass", () => {
  it("gives every line of a pass the same id, and a different one to the next pass", async () => {
    const { telemetry, records } = capturingTelemetry();

    await observePass(telemetry, "job.a", async (log) => {
      log.info("one");
      log.info("two");
    });
    await observePass(telemetry, "job.a", async (log) => log.info("three"));

    const [one, two, three] = records();
    expect(one?.requestId).toBeDefined();
    expect(two?.requestId).toBe(one?.requestId);
    expect(three?.requestId).not.toBe(one?.requestId);
    expect(one?.operation).toBe("job.a");
  });

  it("counts an outcome and times the pass, whichever way it went", async () => {
    const { telemetry } = capturingTelemetry();

    await observePass(telemetry, "job.b", async () => {});
    await observePass(telemetry, "job.b", async () => {
      throw new Error("nope");
    });

    const { counters, histograms } = telemetry.metrics.snapshot();
    expect(counters).toEqual(
      expect.arrayContaining([
        {
          name: "worker.passes",
          labels: { operation: "job.b", outcome: "ok" },
          value: 1,
        },
        {
          name: "worker.passes",
          labels: { operation: "job.b", outcome: "failed" },
          value: 1,
        },
      ]),
    );
    expect(histograms[0]).toMatchObject({
      name: "worker.pass_duration_ms",
      labels: { operation: "job.b" },
      count: 2,
    });
  });

  it("logs a failed pass with its error and does not throw", async () => {
    const { telemetry, records } = capturingTelemetry();

    await expect(
      observePass(telemetry, "job.c", async () => {
        throw new Error("connect ECONNREFUSED postgresql://u:pw@db/x");
      }),
    ).resolves.toBeUndefined();

    const [failed] = records();
    expect(failed).toMatchObject({
      level: "error",
      event: "worker.pass_failed",
      operation: "job.c",
    });
    expect(failed?.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(failed)).not.toContain(":pw@");
  });
});

describe("the outbox dispatcher service", () => {
  function serviceWith(report: {
    claimed: number;
    published: number;
    failed: number;
    dead: number;
  }) {
    const { telemetry, records } = capturingTelemetry();
    const dispatch = vi.fn(async () => report);
    const service = new OutboxDispatcherService(
      { dispatch } as never,
      [],
      telemetry,
    );
    return { service, records, telemetry };
  }

  it("is silent when nothing was claimed", async () => {
    const { service, records } = serviceWith({
      claimed: 0,
      published: 0,
      failed: 0,
      dead: 0,
    });
    await service.tick();
    expect(records()).toEqual([]);
  });

  it("reports what it did, and an error for every event it gave up on", async () => {
    const { service, records, telemetry } = serviceWith({
      claimed: 4,
      published: 2,
      failed: 2,
      dead: 1,
    });

    await service.tick();

    expect(records()).toEqual([
      expect.objectContaining({
        level: "info",
        event: "outbox.dispatched",
        meta: { claimed: 4, published: 2, failed: 2, dead: 1 },
      }),
      expect.objectContaining({
        level: "error",
        event: "outbox.events_dead",
        meta: { dead: 1 },
      }),
    ]);
    expect(telemetry.metrics.snapshot().counters).toContainEqual({
      name: "worker.outbox.events",
      labels: { result: "dead" },
      value: 1,
    });
  });
});

describe("the heartbeat", () => {
  it("is an info line carrying uptime and metrics while nothing is dead", async () => {
    const { telemetry, records } = capturingTelemetry();
    telemetry.metrics.incCounter("worker.passes", { operation: "x" });

    await new HeartbeatService(async () => 0, telemetry).tick();

    const [line] = records();
    expect(line).toMatchObject({
      level: "info",
      event: "worker.heartbeat",
      operation: "worker.heartbeat",
      meta: { deadLetters: 0 },
    });
    const meta = line?.meta as {
      uptimeSeconds: number;
      metrics: { counters: unknown[] };
    };
    expect(meta.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(meta.metrics.counters).toHaveLength(1);
  });

  it("is an ERROR the moment a single dead letter exists", async () => {
    const { telemetry, records } = capturingTelemetry();

    await new HeartbeatService(async () => 1, telemetry).tick();

    expect(records()[0]).toMatchObject({
      level: "error",
      event: "worker.heartbeat",
      meta: { deadLetters: 1 },
    });
  });

  it("says it could not count, rather than reporting zero", async () => {
    const { telemetry, records } = capturingTelemetry();

    await new HeartbeatService(async () => {
      throw new Error("permission denied for table events");
    }, telemetry).tick();

    expect(records().map((r) => [r.level, r.event])).toEqual([
      ["error", "worker.dead_letter_count_failed"],
      ["info", "worker.heartbeat"],
    ]);
    expect(records()[1]?.meta).toMatchObject({ deadLetters: null });
  });
});

describe("toNestLogger", () => {
  it("writes Nest's lines as the same JSON, with the context Nest names", () => {
    const { telemetry, records } = capturingTelemetry();
    const nest = toNestLogger(telemetry.logger);

    nest.log("Starting", "NestFactory");
    nest.warn("careful", "Scheduler");
    nest.error(new Error("module would not start"), "ExceptionHandler");

    expect(records()).toEqual([
      expect.objectContaining({
        level: "info",
        event: "nest.log",
        meta: { message: "Starting", context: "NestFactory" },
      }),
      expect.objectContaining({ level: "warn", event: "nest.warn" }),
      expect.objectContaining({
        level: "error",
        event: "nest.error",
        error: expect.objectContaining({ message: "module would not start" }),
      }),
    ]);
  });
});
