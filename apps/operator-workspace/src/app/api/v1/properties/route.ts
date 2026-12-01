import { getComposition } from "../../../../server/composition";
import {
  handleApiCall,
  jsonResponse,
} from "../../../../server/public-api-http";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return handleApiCall(request, {
    scope: "properties:read",
    bucket: "read",
    run: async (keyHash, requestId) => {
      const data = await getComposition().publicApi.properties(keyHash);
      return jsonResponse(requestId, 200, { data });
    },
  });
}
