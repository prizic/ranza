import {
  currentViewer,
  unauthenticatedResponse,
} from "../../../../server/viewer";
import { bookingHistory } from "../../../../server/booking-history";

/**
 * What has been done to a booking, read when the desk opens it (AB-DEF-06).
 *
 * The same narrow entrance as the other front-office routes: this file calls
 * `src/server/` and nothing else, and the policies decide what comes back. A
 * booking the viewer cannot reach reads as one with no history, which is the
 * same answer as a booking nobody has changed.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request): Promise<Response> {
  const viewer = await currentViewer();
  if (!viewer) return unauthenticatedResponse();

  const params = new URL(request.url).searchParams;
  const reservation = params.get("reservation") ?? "";
  const property = params.get("property") ?? "";
  if (![reservation, property].every((id) => UUID.test(id))) {
    return Response.json({ history: [] });
  }

  try {
    return Response.json(
      { history: await bookingHistory(property, reservation) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    console.error("booking_history.read_failed", {
      reservationId: reservation,
      userId: viewer.userId,
      error,
    });
    return new Response(null, { status: 500 });
  }
}
