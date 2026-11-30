import { readinessResponse } from "../../../server/probes";

/**
 * Readiness: both database roles answer a query within five seconds. 200 when
 * they do and 503 when either does not, so a deploy waits for it and a load
 * balancer stops sending requests to an instance that cannot serve them.
 *
 * Reaches the database only through `src/server/`, like everything else here.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return readinessResponse(request);
}
