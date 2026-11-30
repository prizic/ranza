import type { Instrumentation } from "next";
import { REQUEST_ID_HEADER } from "@ranza/observability";
import { telemetry } from "./server/telemetry";

/**
 * Runs once when a server instance starts, before it takes a request.
 *
 * Only in the Node.js runtime: the check opens a database connection, which the
 * edge runtime cannot, and the import is dynamic so the edge bundle never
 * reaches for it. `next build` does not call `register()`, so a build still
 * needs no reachable database.
 *
 * The process hooks go first, so that a refusal to start is still recorded by
 * the same logger as everything after it.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { registerProcessHooks } = await import("./server/process-hooks");
  registerProcessHooks();
  const { refuseAPrivilegedConnection } = await import("./server/startup");
  await refuseAPrivilegedConnection();
}

/**
 * A person closing the tab, or navigating on, while a page is still streaming
 * to them. Next reports it as an error, and it is not one: nothing on the server
 * went wrong, and counted as a failure it would bury the ones that did.
 */
const CLIENT_ABORT =
  /destination stream closed early|socket hang up|ECONNRESET/i;

function isClientAbort(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { message, code } = error as { message?: unknown; code?: unknown };
  return CLIENT_ABORT.test(`${String(message)} ${String(code)}`);
}

/**
 * Records every failure the server catches while answering a request.
 *
 * The error screens tell a person a reference, and this is the line that
 * reference finds: the same digest, with where the request was going and what
 * Next was doing for it. Next calls it for rendering, route handlers, server
 * actions and the proxy, so a failure that reaches a boundary or a bare 500
 * leaves a record either way. The error itself is attached whole, for its stack.
 *
 * The request id is the one the proxy gave the request, so this line and any
 * other the same request wrote can be read together.
 *
 * The path is logged without its query: a query can carry a credential (an
 * invitation link is `?token=`), and a log is not a place for one.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const { logger, metrics } = telemetry();
  const requestId = request.headers[REQUEST_ID_HEADER];
  const aborted = isClientAbort(error);
  metrics.incCounter(aborted ? "http.request_aborts" : "http.request_errors", {
    routeType: context.routeType,
  });
  logger[aborted ? "info" : "error"](
    aborted ? "request.aborted" : "request.failed",
    {
      ...(typeof requestId === "string" ? { requestId } : {}),
      operation: `${request.method} ${context.routePath}`,
      meta: {
        digest:
          typeof error === "object" && error !== null && "digest" in error
            ? String(error.digest)
            : undefined,
        method: request.method,
        path: request.path.split("?")[0],
        routePath: context.routePath,
        routeType: context.routeType,
        renderSource: context.renderSource,
      },
      error,
    },
  );
};
