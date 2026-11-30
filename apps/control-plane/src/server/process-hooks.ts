import { disconnectComposition } from "./composition";
import { telemetry } from "./telemetry";

/**
 * Longer than a query in flight needs to finish, shorter than the grace the
 * container is given before it is killed (`stop_grace_period`).
 */
const SHUTDOWN_DEADLINE_MS = 12_000;

const globalForHooks = globalThis as typeof globalThis & {
  ranzaControlPlaneProcessHooks?: boolean;
};

/**
 * What the Control Plane says about itself when the process is in trouble or is
 * asked to stop.
 *
 * Next installs its own listeners for both failures and keeps serving, which is
 * its policy and not changed here: this adds the record, in the same shape as
 * every other line, with a counter so a rate is visible.
 *
 * Signals are handled here only when the environment hands them over
 * (`NEXT_MANUAL_SIG_HANDLE`, set by the deploy). Next's own handler exits at
 * once, which closes the database pools by killing the process mid-query;
 * this one releases them first. Without the variable Next's handler stays, so
 * the two never both try to end the process.
 *
 * Registered once however many times the development server re-evaluates
 * this module.
 */
export function registerProcessHooks(): void {
  if (globalForHooks.ranzaControlPlaneProcessHooks) return;
  globalForHooks.ranzaControlPlaneProcessHooks = true;

  const { logger, metrics } = telemetry();

  process.on("unhandledRejection", (reason) => {
    metrics.incCounter("process.unhandled_rejections");
    logger.error("process.unhandled_rejection", { error: reason });
  });

  process.on("uncaughtException", (error, origin) => {
    metrics.incCounter("process.uncaught_exceptions");
    logger.error("process.uncaught_exception", { meta: { origin }, error });
  });

  if (!process.env.NEXT_MANUAL_SIG_HANDLE) return;

  let stopping = false;
  const stop = async (signal: "SIGTERM" | "SIGINT", exitCode: number) => {
    if (stopping) return;
    stopping = true;
    logger.info("process.stopping", { meta: { signal } });
    const deadline = setTimeout(() => {
      logger.error("process.shutdown_timed_out", {
        meta: { signal, deadlineMs: SHUTDOWN_DEADLINE_MS },
      });
      process.exit(exitCode);
    }, SHUTDOWN_DEADLINE_MS);
    deadline.unref();
    try {
      await disconnectComposition();
      logger.info("process.stopped", { meta: { signal } });
    } catch (error) {
      logger.error("process.shutdown_failed", { meta: { signal }, error });
    }
    process.exit(exitCode);
  };

  process.once("SIGTERM", () => void stop("SIGTERM", 143));
  process.once("SIGINT", () => void stop("SIGINT", 130));
}
