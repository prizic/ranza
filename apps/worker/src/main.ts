import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { workerTelemetry, type Composition } from "./composition";
import { COMPOSITION } from "./tokens";
import { toNestLogger } from "./telemetry";
import { WorkerModule } from "./worker.module";

/**
 * Longer than any one pass needs to finish and shorter than the 30 seconds the
 * container is given (`stop_grace_period`), so the process ends itself, and says
 * why, before the supervisor ends it without a word.
 */
const SHUTDOWN_DEADLINE_MS = 25_000;

/**
 * A standalone application context, and deliberately not a server.
 *
 * `NestFactory.create` would bind a port, and a process that can serve HTTP is
 * a process somebody can add a route to — and a route is where authorization
 * starts being decided in a guard instead of in the database. Not listening is
 * the only version of "this is not a second backend" that survives a
 * reasonable-looking pull request (ADR 0016).
 */
async function bootstrap(): Promise<void> {
  const { logger } = workerTelemetry();

  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: toNestLogger(logger),
  });
  const composition = app.get<Composition>(COMPOSITION);

  // SIGTERM is how a container is asked to stop. Without a handler the
  // dispatcher is killed mid-pass on every deploy, and each claimed event waits
  // out its full lease before another worker may take it. The handler is ours
  // rather than Nest's `enableShutdownHooks()` because the order matters: let
  // the passes finish (`app.close()`), then release the connection pool, then
  // leave.
  let stopping = false;
  const stop = async (reason: string, exitCode: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    logger.info("worker.stopping", { meta: { reason } });
    const deadline = setTimeout(() => {
      logger.error("worker.shutdown_timed_out", {
        meta: { reason, deadlineMs: SHUTDOWN_DEADLINE_MS },
      });
      process.exit(1);
    }, SHUTDOWN_DEADLINE_MS);
    deadline.unref();
    try {
      await app.close();
      await composition.disconnect();
      logger.info("worker.stopped", { meta: { reason } });
    } catch (error) {
      exitCode = 1;
      logger.error("worker.shutdown_failed", { meta: { reason }, error });
    }
    process.exit(exitCode);
  };

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => void stop(signal, 0));
  }

  // A rejection nobody handled is a bug in a job, and the jobs catch their own
  // failures so it is rare. It is logged and the worker carries on: exiting on
  // it would turn one stray promise into every queue stopping until a person
  // notices, and the line is how they will.
  process.on("unhandledRejection", (reason) => {
    workerTelemetry().metrics.incCounter("worker.unhandled_rejections");
    logger.error("worker.unhandled_rejection", { error: reason });
  });

  // An exception that reached the top of the stack leaves the process in a state
  // nobody reasoned about. Say so, release what can be released, and let the
  // supervisor start a clean one.
  process.on("uncaughtException", (error, origin) => {
    logger.error("worker.uncaught_exception", { meta: { origin }, error });
    void stop("uncaughtException", 1);
  });

  logger.info("worker.started", {
    meta: { pid: process.pid, node: process.version },
  });
}

void bootstrap().catch((error: unknown) => {
  // Startup refused, which is the designed outcome for a privileged or
  // misdirected connection. Exit non-zero so a supervisor reports a failure
  // rather than a worker that is up and quietly doing nothing.
  workerTelemetry().logger.error("worker.start_failed", { error });
  process.exitCode = 1;
});
