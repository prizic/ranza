import { getComposition } from "../../../../server/composition";
import {
  apiError,
  handleApiCall,
  isoDate,
  jsonResponse,
  optionalUuid,
  wholeNumber,
} from "../../../../server/public-api-http";

export const dynamic = "force-dynamic";

const MAX_NIGHTS = 30;

export function GET(request: Request): Promise<Response> {
  return handleApiCall(request, {
    scope: "availability:read",
    bucket: "read",
    run: async (keyHash, requestId) => {
      const params = new URL(request.url).searchParams;
      const propertyId = optionalUuid(params.get("propertyId"));
      const startsOn = isoDate(params.get("startsOn"));
      const endsOn = isoDate(params.get("endsOn"));
      const guests = wholeNumber(params.get("guests"), 1, 1, 20);
      if (!propertyId || !startsOn || !endsOn || guests === null) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "propertyId, startsOn and endsOn are required; guests is 1 to 20.",
        );
      }
      const nights =
        (Date.parse(`${endsOn}T00:00:00Z`) -
          Date.parse(`${startsOn}T00:00:00Z`)) /
        86_400_000;
      if (nights < 1 || nights > MAX_NIGHTS) {
        return apiError(
          requestId,
          400,
          "bad_request",
          `A stay is 1 to ${MAX_NIGHTS} nights.`,
        );
      }
      const data = await getComposition().publicApi.availability(keyHash, {
        propertyId,
        startsOn,
        endsOn,
        guests,
      });
      return jsonResponse(requestId, 200, { data });
    },
  });
}
