import { readinessResponse } from "../../../server/probes";

/**
 * Readiness: the database role answers a query within five seconds. 200 when
 * it does and 503 when it does not, so a deploy waits for it and a load
 * balancer stops sending requests to an instance that cannot serve them.
 *
 * Reaches the database only through `src/server/`, like everything else here.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return readinessResponse(request);
}
