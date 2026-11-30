import { livenessResponse } from "../../../server/probes";

/**
 * Liveness: the process is up and can answer. It touches nothing else, so it
 * cannot fail for a reason a restart would not fix.
 */
export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  return livenessResponse(request);
}
