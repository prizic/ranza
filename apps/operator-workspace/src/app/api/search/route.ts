import { isSupportedLocale, type SupportedLocale } from "@ranza/i18n";
import { searchProperty, searchText } from "../../../server/search";
import { emptyResults } from "../../../server/search-queries";
import { currentViewer, unauthenticatedResponse } from "../../../server/viewer";

/**
 * The command palette's search: `?property=<uuid>&q=<text>&locale=<tr|en|ar>`.
 *
 * The same narrow entrance as the other routes: it calls `src/server/` and
 * decides nothing about who may see what. A Property out of reach, an id that
 * is not one and a query too short to ask all answer the same empty result, so
 * the response does not say which Properties exist. A signed-out request is a
 * bare 401, never a redirect a typing box would parse as data.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request): Promise<Response> {
  const viewer = await currentViewer();
  if (!viewer) return unauthenticatedResponse();

  const params = new URL(request.url).searchParams;
  const property = params.get("property") ?? "";
  const text = searchText(params.get("q") ?? "");
  const requested = params.get("locale") ?? "";
  const locale: SupportedLocale = isSupportedLocale(requested)
    ? requested
    : "en";
  if (!UUID.test(property) || text === null) {
    return Response.json(emptyResults(), noStore);
  }

  try {
    const found = await searchProperty({ propertyId: property, text, locale });
    if (!found) return unauthenticatedResponse();
    return Response.json(found.results, noStore);
  } catch {
    // Reported by `searchProperty` with the actor and Property; nothing here
    // to add, and nothing the typing box can do about it but say so.
    return new Response(null, { status: 500 });
  }
}

const noStore = { headers: { "Cache-Control": "no-store" } };
