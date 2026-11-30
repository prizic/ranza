/**
 * Counters and latency histograms, held in this process.
 *
 * A snapshot is a point-in-time read for a log line or a diagnostic route. It
 * is not a time series and it is lost on restart, which is the right size for
 * "is this process failing right now"; anything that needs history belongs in
 * the collector that reads these snapshots.
 */

export type MetricLabels = Readonly<Record<string, string | number | boolean>>;

export interface CounterSample {
  name: string;
  labels: MetricLabels;
  value: number;
}

export interface HistogramSample {
  name: string;
  labels: MetricLabels;
  count: number;
  sumMs: number;
  maxMs: number;
  /** Observations at or below each bound, cumulative; the last key is `+Inf`. */
  buckets: Record<string, number>;
}

export interface MetricsSnapshot {
  counters: CounterSample[];
  histograms: HistogramSample[];
  /** Series refused because the registry was full. Non-zero is a label bug. */
  droppedSeries: number;
}

export interface MetricsRegistry {
  incCounter(name: string, labels?: MetricLabels, amount?: number): void;
  observeDuration(
    name: string,
    durationMs: number,
    labels?: MetricLabels,
  ): void;
  /** Starts a timer; calling the result records the elapsed time and returns it. */
  startTimer(name: string, labels?: MetricLabels): () => number;
  snapshot(): MetricsSnapshot;
}

export interface MetricsRegistryOptions {
  /** Upper bounds in milliseconds. */
  buckets?: readonly number[];
  /**
   * A cap on distinct name-and-label combinations. A label carrying an id
   * would otherwise grow the registry without limit.
   */
  maxSeries?: number;
  /** The clock for timers, in milliseconds. */
  now?: () => number;
}

const DEFAULT_BUCKETS_MS = [
  5, 10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000,
] as const;
const DEFAULT_MAX_SERIES = 1_000;

interface CounterSeries {
  name: string;
  labels: MetricLabels;
  value: number;
}

interface HistogramSeries {
  name: string;
  labels: MetricLabels;
  count: number;
  sumMs: number;
  maxMs: number;
  perBucket: number[];
}

function seriesKey(name: string, labels: MetricLabels): string {
  const sorted = Object.keys(labels)
    .sort()
    .map((key) => `${key}=${String(labels[key])}`);
  return `${name}{${sorted.join(",")}}`;
}

export function createMetricsRegistry(
  options: MetricsRegistryOptions = {},
): MetricsRegistry {
  const bounds = [...(options.buckets ?? DEFAULT_BUCKETS_MS)].sort(
    (a, b) => a - b,
  );
  const maxSeries = options.maxSeries ?? DEFAULT_MAX_SERIES;
  const now = options.now ?? (() => performance.now());

  const counters = new Map<string, CounterSeries>();
  const histograms = new Map<string, HistogramSeries>();
  let droppedSeries = 0;

  function hasRoomFor(key: string, existing: Map<string, unknown>): boolean {
    if (existing.has(key)) return true;
    if (counters.size + histograms.size < maxSeries) return true;
    droppedSeries += 1;
    return false;
  }

  function incCounter(
    name: string,
    labels: MetricLabels = {},
    amount = 1,
  ): void {
    if (!Number.isFinite(amount) || amount < 0) return;
    const key = seriesKey(name, labels);
    if (!hasRoomFor(key, counters)) return;
    const series = counters.get(key) ?? {
      name,
      labels: { ...labels },
      value: 0,
    };
    series.value += amount;
    counters.set(key, series);
  }

  function observeDuration(
    name: string,
    durationMs: number,
    labels: MetricLabels = {},
  ): void {
    if (!Number.isFinite(durationMs)) return;
    const duration = Math.max(0, durationMs);
    const key = seriesKey(name, labels);
    if (!hasRoomFor(key, histograms)) return;
    const series = histograms.get(key) ?? {
      name,
      labels: { ...labels },
      count: 0,
      sumMs: 0,
      maxMs: 0,
      perBucket: new Array<number>(bounds.length + 1).fill(0),
    };
    series.count += 1;
    series.sumMs += duration;
    series.maxMs = Math.max(series.maxMs, duration);
    const index = bounds.findIndex((bound) => duration <= bound);
    const slot = index === -1 ? bounds.length : index;
    series.perBucket[slot] = (series.perBucket[slot] ?? 0) + 1;
    histograms.set(key, series);
  }

  function startTimer(name: string, labels: MetricLabels = {}) {
    const startedAt = now();
    return () => {
      const elapsed = now() - startedAt;
      observeDuration(name, elapsed, labels);
      return elapsed;
    };
  }

  function snapshot(): MetricsSnapshot {
    return {
      counters: [...counters.values()].map((series) => ({ ...series })),
      histograms: [...histograms.values()].map((series) => {
        let running = 0;
        const buckets: Record<string, number> = {};
        series.perBucket.forEach((inBucket, index) => {
          running += inBucket;
          buckets[index < bounds.length ? String(bounds[index]) : "+Inf"] =
            running;
        });
        return {
          name: series.name,
          labels: series.labels,
          count: series.count,
          sumMs: series.sumMs,
          maxMs: series.maxMs,
          buckets,
        };
      }),
      droppedSeries,
    };
  }

  return { incCounter, observeDuration, startTimer, snapshot };
}
