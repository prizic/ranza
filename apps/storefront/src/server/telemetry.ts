import {
  createLogger,
  createMetricsRegistry,
  parseLogLevel,
  type Logger,
  type MetricsRegistry,
} from "@ranza/observability";

/**
 * The storefront's logger and metrics, one of each per process.
 *
 * Not marked `server-only`, unlike its neighbours: `instrumentation.ts` is
 * compiled for the edge runtime as well, and it reaches this to record a failed
 * request. Nothing here is secret — it holds a log level and two in-memory
 * objects — and what it logs goes through the redaction in the logger.
 *
 * Kept on `globalThis` for the reason the composition is: the development
 * server re-evaluates modules on every edit, and each evaluation would
 * otherwise start its counters again from zero.
 */
export interface Telemetry {
  logger: Logger;
  metrics: MetricsRegistry;
}

export const APPLICATION = "storefront";

const globalForTelemetry = globalThis as typeof globalThis & {
  ranzaStorefrontTelemetry?: Telemetry;
};

export function telemetry(): Telemetry {
  if (!globalForTelemetry.ranzaStorefrontTelemetry) {
    const level = parseLogLevel(process.env.LOG_LEVEL);
    globalForTelemetry.ranzaStorefrontTelemetry = {
      logger: createLogger({
        service: APPLICATION,
        ...(level ? { level } : {}),
      }),
      metrics: createMetricsRegistry(),
    };
  }
  return globalForTelemetry.ranzaStorefrontTelemetry;
}
