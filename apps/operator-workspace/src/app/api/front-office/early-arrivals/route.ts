import {
  currentViewer,
  earlyArrivals,
  unauthenticatedResponse,
} from "../../../../server/viewer";

/**
 * Bookings that start on the calendar day before the cutoff has passed
 * (CI-S1-21), for the Arrivals screen that polls.
 *
 * The same narrow entrance as `../arrivals`: it calls `src/server/` and nothing
 * else, and the policies decide what comes back. A Property the viewer cannot
 * reach returns an empty list, the same answer as a day with none.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request): Promise<Response> {
  const viewer = await currentViewer();
  if (!viewer) return unauthenticatedResponse();

  const property = new URL(request.url).searchParams.get("property") ?? "";
  if (!UUID.test(property)) return Response.json({ early: [] });

  return Response.json({ early: await earlyArrivals(property) });
}
