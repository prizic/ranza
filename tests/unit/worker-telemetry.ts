import {
  createLogger,
  createMetricsRegistry,
  type LogRecord,
} from "../../packages/observability/src";
import type { WorkerTelemetry } from "../../apps/worker/src/telemetry";

/** A worker's telemetry that writes into an array a test can read. */
export function capturingTelemetry() {
  const lines: string[] = [];
  const telemetry: WorkerTelemetry = {
    logger: createLogger({
      service: "worker",
      level: "debug",
      sink: (line) => lines.push(line),
    }),
    metrics: createMetricsRegistry(),
  };
  const records = (): LogRecord[] =>
    lines.map((line) => JSON.parse(line) as LogRecord);
  const events = (level?: LogRecord["level"]): string[] =>
    records()
      .filter((record) => level === undefined || record.level === level)
      .map((record) => record.event);
  return { telemetry, records, events };
}
