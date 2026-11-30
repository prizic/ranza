import {
  createLogger,
  createMetricsRegistry,
  parseLogLevel,
  type Logger,
  type MetricsRegistry,
} from "@ranza/observability";

/**
 * The Control Plane's logger and metrics, one of each per process.
 *
 * Not marked `server-only`: `instrumentation.ts` is compiled for the edge
 * runtime as well and reaches this to record a failed request. Nothing here is
 * secret, and what is logged goes through the logger's redaction.
 *
 * Kept on `globalThis` because the development server re-evaluates modules on
 * every edit and each evaluation would otherwise restart the counters.
 */
export interface Telemetry {
  logger: Logger;
  metrics: MetricsRegistry;
}

export const APPLICATION = "control-plane";

const globalForTelemetry = globalThis as typeof globalThis & {
  ranzaControlPlaneTelemetry?: Telemetry;
};

export function telemetry(): Telemetry {
  if (!globalForTelemetry.ranzaControlPlaneTelemetry) {
    const level = parseLogLevel(process.env.LOG_LEVEL);
    globalForTelemetry.ranzaControlPlaneTelemetry = {
      logger: createLogger({
        service: APPLICATION,
        ...(level ? { level } : {}),
      }),
      metrics: createMetricsRegistry(),
    };
  }
  return globalForTelemetry.ranzaControlPlaneTelemetry;
}
