import {
  REQUEST_ID_HEADER,
  checkReadiness,
  createHealthPayload,
  resolveRequestId,
  type ReadinessCheck,
} from "@ranza/observability";
import { readinessChecks } from "./composition";
import { APPLICATION, telemetry } from "./telemetry";

/**
 * The two questions an orchestrator asks, answered for the Control Plane.
 *
 * Liveness is whether the process answers at all, and costs nothing: a restart
 * is the response to its failing, so it must not depend on anything a restart
 * would not fix. Readiness is whether the process can reach what it needs to
 * serve — both database roles (`ranza_control_plane` and `ranza_auth`) — and is what a deploy and a load balancer wait
 * on; a database outage should take the instance out of rotation and not kill it.
 *
 * Neither is cached. A probe that is answered from a cache reports the
 * moment the cache was filled.
 */

/** Longer than a healthy database takes, shorter than a probe's own timeout. */
export const READINESS_TIMEOUT_MS = 5_000;

function responseHeaders(requestId: string): HeadersInit {
  return { "Cache-Control": "no-store", [REQUEST_ID_HEADER]: requestId };
}

export function livenessResponse(request: Request): Response {
  const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
  return Response.json(createHealthPayload(APPLICATION), {
    headers: responseHeaders(requestId),
  });
}

export async function readinessResponse(
  request: Request,
  options: {
    checks?: Record<string, ReadinessCheck>;
    timeoutMs?: number;
  } = {},
): Promise<Response> {
  const { logger, metrics } = telemetry();
  const requestId = resolveRequestId(request.headers.get(REQUEST_ID_HEADER));
  const stop = metrics.startTimer("http.request_duration_ms", {
    route: "/api/ready",
  });

  const report = await checkReadiness(
    options.checks ?? readinessChecks(),
    options.timeoutMs ?? READINESS_TIMEOUT_MS,
    {
      application: APPLICATION,
      // The report tells the caller what kind of failure it was and nothing
      // else; the detail is for whoever reads this log.
      onFailure: (check, error) =>
        logger.error("readiness.check_failed", {
          requestId,
          meta: { check },
          error,
        }),
    },
  );

  const status = report.status === "unhealthy" ? 503 : 200;
  metrics.incCounter("http.requests", { route: "/api/ready", status });
  stop();
  return Response.json(report, { status, headers: responseHeaders(requestId) });
}
