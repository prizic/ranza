import type { LoggerService } from "@nestjs/common";
import {
  resolveRequestId,
  type Logger,
  type MetricsRegistry,
} from "@ranza/observability";

/**
 * What every job reports through. The composition root builds it, because the
 * log level is configuration and only that file reads configuration (ADR 0006).
 */
export interface WorkerTelemetry {
  logger: Logger;
  metrics: MetricsRegistry;
}

/**
 * Runs one scheduled pass as a unit that can be found afterwards.
 *
 * Every pass gets a correlation id, so the lines it writes can be read
 * together, and a duration and an outcome in the metrics. A pass that throws is
 * logged and counted rather than rethrown: a rejection in a scheduled callback
 * takes the process down, and a worker that exits on a transient database
 * failure is down for as long as the failure lasts plus however long it takes
 * somebody to notice. The line it writes is the "somebody".
 */
export async function observePass(
  telemetry: WorkerTelemetry,
  operation: string,
  body: (log: Logger) => Promise<void>,
): Promise<void> {
  const { logger, metrics } = telemetry;
  const log = logger.child({
    requestId: resolveRequestId(null),
    operation,
  });
  const startedAt = performance.now();
  try {
    await body(log);
    metrics.incCounter("worker.passes", { operation, outcome: "ok" });
  } catch (error) {
    metrics.incCounter("worker.passes", { operation, outcome: "failed" });
    log.error("worker.pass_failed", {
      durationMs: Math.round(performance.now() - startedAt),
      error,
    });
  } finally {
    metrics.observeDuration(
      "worker.pass_duration_ms",
      performance.now() - startedAt,
      { operation },
    );
  }
}

/**
 * Nest's own lines — module start-up, and the error it prints before it gives
 * up on a module that would not initialise — in the same shape as ours, so a
 * log collector reads one format.
 */
export function toNestLogger(logger: Logger): LoggerService {
  const context = (rest: unknown[]) =>
    typeof rest.at(-1) === "string" ? (rest.at(-1) as string) : undefined;
  return {
    log: (message, ...rest) =>
      logger.info("nest.log", {
        meta: { message: String(message), context: context(rest) },
      }),
    verbose: (message, ...rest) =>
      logger.debug("nest.verbose", {
        meta: { message: String(message), context: context(rest) },
      }),
    debug: (message, ...rest) =>
      logger.debug("nest.debug", {
        meta: { message: String(message), context: context(rest) },
      }),
    warn: (message, ...rest) =>
      logger.warn("nest.warn", {
        meta: { message: String(message), context: context(rest) },
      }),
    error: (message, ...rest) =>
      logger.error("nest.error", {
        meta: { message: String(message), context: context(rest) },
        error: message instanceof Error ? message : rest[0],
      }),
  };
}
