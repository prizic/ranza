/**
 * Whether this process can do its job right now.
 *
 * Liveness asks "is the process up" and costs nothing; readiness asks "can it
 * reach what it needs", which is the question a load balancer and a deploy
 * script actually have. Each dependency is a named check with its own time
 * limit, so one hung connection cannot hang the probe.
 */

export type ReadinessStatus = "ready" | "degraded" | "unhealthy";

export interface ReadinessCheckDefinition {
  run: () => Promise<unknown>;
  /**
   * Whether failing it makes the process unready. A failed check that is not
   * critical makes it `degraded`, which still answers 200.
   */
  critical?: boolean;
}

export type ReadinessCheck =
  (() => Promise<unknown>) | ReadinessCheckDefinition;

export interface ReadinessCheckResult {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export interface ReadinessReport {
  status: ReadinessStatus;
  application: string;
  timestamp: string;
  checks: Record<string, ReadinessCheckResult>;
}

export interface ReadinessOptions {
  application?: string;
  /** The clock in milliseconds, for latency. */
  now?: () => number;
  /**
   * Told the real error of a failed check. The report itself carries only a
   * classification, so the detail is available to the host's own log and never
   * to whoever called the probe.
   */
  onFailure?: (name: string, error: unknown) => void;
}

const DEFAULT_TIMEOUT_MS = 5_000;

class ReadinessTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`no answer within ${timeoutMs}ms`);
    this.name = "ReadinessTimeoutError";
  }
}

/**
 * What a caller of the probe may be told about a failure.
 *
 * Never a message: a driver's message can hold a connection string, a role
 * name or the text of a query. A driver or SQLSTATE code is a short constant
 * and says what kind of failure it was; without one the error's class name does.
 */
function classify(error: unknown): string {
  if (error instanceof ReadinessTimeoutError) return "timeout";
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && /^[A-Za-z0-9_]{2,32}$/.test(code)) {
    return `failed:${code}`;
  }
  const name = (error as { name?: unknown } | null)?.name;
  if (typeof name === "string" && /^[A-Za-z0-9_]{1,64}$/.test(name)) {
    return `failed:${name}`;
  }
  return "failed";
}

async function runOne(
  definition: ReadinessCheckDefinition,
  timeoutMs: number,
  now: () => number,
): Promise<{ result: ReadinessCheckResult; error?: unknown }> {
  const startedAt = now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The race below subscribes to this promise, so a check that fails after its
  // timeout already won is handled rather than an unhandled rejection in a
  // process whose whole job is to say it is healthy.
  const attempt = Promise.resolve().then(definition.run);

  try {
    await Promise.race([
      attempt,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ReadinessTimeoutError(timeoutMs)),
          timeoutMs,
        );
      }),
    ]);
    return { result: { ok: true, latencyMs: Math.round(now() - startedAt) } };
  } catch (error) {
    return {
      result: {
        ok: false,
        latencyMs: Math.round(now() - startedAt),
        error: classify(error),
      },
      error,
    };
  } finally {
    clearTimeout(timer);
  }
}

function asDefinition(check: ReadinessCheck): ReadinessCheckDefinition {
  return typeof check === "function" ? { run: check } : check;
}

export async function checkReadiness(
  checks: Record<string, ReadinessCheck>,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  options: ReadinessOptions = {},
): Promise<ReadinessReport> {
  const now = options.now ?? (() => performance.now());

  const outcomes = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      const definition = asDefinition(check);
      return {
        name,
        definition,
        ...(await runOne(definition, timeoutMs, now)),
      };
    }),
  );

  const results: Record<string, ReadinessCheckResult> = {};
  let status: ReadinessStatus = "ready";
  for (const { name, definition, result, error } of outcomes) {
    results[name] = result;
    if (result.ok) continue;
    options.onFailure?.(name, error);
    if (definition.critical !== false) status = "unhealthy";
    else if (status === "ready") status = "degraded";
  }

  return {
    status,
    application: options.application ?? "ranza",
    timestamp: new Date().toISOString(),
    checks: results,
  };
}
