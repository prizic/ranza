import { getComposition } from "../../../../server/composition";
import {
  apiError,
  handleApiCall,
  jsonResponse,
  optionalUuid,
  wholeNumber,
} from "../../../../server/public-api-http";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return handleApiCall(request, {
    scope: "folios:read",
    bucket: "read",
    run: async (keyHash, requestId) => {
      const params = new URL(request.url).searchParams;
      const propertyId = optionalUuid(params.get("propertyId"));
      const limit = wholeNumber(params.get("limit"), 50, 1, 100);
      const offset = wholeNumber(params.get("offset"), 0, 0, 1_000_000);
      if (propertyId === undefined || limit === null || offset === null) {
        return apiError(
          requestId,
          400,
          "bad_request",
          "propertyId is a UUID, limit is 1 to 100 and offset is 0 or more.",
        );
      }
      const data = await getComposition().publicApi.folios(keyHash, {
        propertyId,
        limit,
        offset,
      });
      return jsonResponse(requestId, 200, { data });
    },
  });
}
