import { Inject, Injectable } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import { resolveRequestId } from "@ranza/observability";
import type { WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { DEAD_LETTER_COUNT } from "./tokens";

/**
 * A line a minute that says the worker is alive and what it has been doing.
 *
 * A worker listens on nothing, so "is it running" has no probe; this is the
 * answer. A log with no heartbeat in the last few minutes is a worker that is
 * down, hung or cut off from its collector, and which of those is the next
 * question rather than the first.
 *
 * It also reads the one number nothing else will: events given up on. A dead
 * letter is never deleted and no job reads it, so without this a queue can lose
 * work for months and every other line stays green. The heartbeat is written at
 * ERROR while the count is above zero, so an alert on level catches it.
 */
@Injectable()
export class HeartbeatService {
  constructor(
    @Inject(DEAD_LETTER_COUNT)
    private readonly countDeadLetters: () => Promise<number>,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("worker.heartbeat", 60_000)
  async tick(): Promise<void> {
    const log = this.telemetry.logger.child({
      requestId: resolveRequestId(null),
      operation: "worker.heartbeat",
    });

    let deadLetters: number | null = null;
    try {
      deadLetters = await this.countDeadLetters();
    } catch (error) {
      // Not counted, which is worth a line of its own: a heartbeat that quietly
      // reports zero because it could not ask is the failure this exists for.
      log.error("worker.dead_letter_count_failed", { error });
    }

    const meta = {
      uptimeSeconds: Math.round(process.uptime()),
      rssBytes: process.memoryUsage().rss,
      deadLetters,
      metrics: this.telemetry.metrics.snapshot(),
    };
    if (deadLetters !== null && deadLetters > 0) {
      log.error("worker.heartbeat", { meta });
    } else {
      log.info("worker.heartbeat", { meta });
    }
  }
}
