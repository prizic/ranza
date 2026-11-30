import "server-only";
import { withOrganizationContext } from "@ranza/db";
import type { SupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import {
  likePattern,
  SEARCH_CATEGORIES,
  searchInTransaction,
  type SearchResults,
} from "./search-queries";
import { telemetry } from "./telemetry";
import { currentViewer } from "./viewer";

export type { SearchResults } from "./search-queries";

/**
 * Global search (blueprint 4.6): what the command palette asks while somebody
 * types. One Property at a time, five kinds of record, five of each at most.
 *
 * It is a second way of reading what the screens already read, so it must not
 * be a wider one. Two things hold that line:
 *
 *  - Every query runs inside `withOrganizationContext`, so row-level security
 *    decides which rows exist for the viewer, exactly as for the screens.
 *  - RLS bounds ROWS by reach, and several of these tables are readable to
 *    anybody who reaches the Property (folios are: `folios_read_accessible_property`
 *    asks reach alone). The screens add the permission beside the policy, and so
 *    does this: each query below carries its own capability gate and permission
 *    test in its WHERE clause, next to the rows it reads, rather than deciding
 *    once in TypeScript and trusting that decision. A Finance folio therefore
 *    comes back only for `finance.manage_folio`, and a person who may only
 *    report a fault never sees a guest's name here.
 *
 * Navigation is not searched here. The palette matches the destinations in the
 * rail, which is built from the same gates (`lib/screens.ts`) and already holds
 * only what the viewer may open.
 *
 * The query text is never logged: a name or a phone number typed into a search
 * box is exactly the personal data the telemetry rules keep out of events.
 */

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 64;
/**
 * The text to search for, or null when there is nothing to ask: too short to
 * be a question and too long to be one a person typed.
 */
export function searchText(raw: string): string | null {
  const text = raw.normalize("NFC").trim();
  const length = [...text].length;
  if (length < SEARCH_MIN_LENGTH || length > SEARCH_MAX_LENGTH) return null;
  // Control characters mean a paste of something else, not a search.
  if (/\p{Cc}/u.test(text)) return null;
  return text;
}

/**
 * Searches one Property for the signed-in viewer. Null when there is no
 * session. A Property out of reach answers every category empty, the same as
 * a Property where nothing matches.
 */
export async function searchProperty(input: {
  propertyId: string;
  text: string;
  locale: SupportedLocale;
}): Promise<{ userId: string; results: SearchResults } | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;

  try {
    const results = await withOrganizationContext(
      getComposition().db,
      { userId: viewer.userId },
      (tx) =>
        searchInTransaction(tx, {
          propertyId: input.propertyId,
          pattern: likePattern(input.text),
          locale: input.locale,
        }),
    );
    telemetry().logger.info("search.performed", {
      operation: "search.performed",
      meta: {
        actorId: viewer.userId,
        propertyId: input.propertyId,
        outcome: "ok",
        counts: Object.fromEntries(
          SEARCH_CATEGORIES.map((category) => [
            category,
            results[category].length,
          ]),
        ),
      },
    });
    return { userId: viewer.userId, results };
  } catch (error: unknown) {
    telemetry().logger.error("search.failed", {
      operation: "search.performed",
      meta: {
        actorId: viewer.userId,
        propertyId: input.propertyId,
        outcome: "error",
      },
      error,
    });
    throw error;
  }
}
