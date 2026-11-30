import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import type { SavedViewScreen } from "../../lib/saved-view-screens";
import type { SavedView } from "../../server/saved-views";

/** What a saved view's filters open: the screen with those query keys set. */
export function viewHref(
  locale: SupportedLocale,
  screen: SavedViewScreen,
  propertyId: string,
  filters: SavedView["filters"],
): string {
  const query = new URLSearchParams({ property: propertyId });
  for (const [key, value] of Object.entries(filters)) {
    query.set(key, String(value));
  }
  return `${localizeHref(locale, screen)}?${query.toString()}`;
}
