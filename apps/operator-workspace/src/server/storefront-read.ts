import "server-only";
import type { ListingSettings } from "@ranza/direct-booking";
import { getComposition, storefrontOrigin } from "./composition";
import { currentViewer } from "./viewer";

/**
 * A Property's public page as the viewer may see it, and the address it is
 * shared by (ADR 0082). Null for anybody not signed in. The read runs in the
 * viewer's own tenant context: a listing is visible to someone who holds the
 * configuration permission at the Property and to nobody else, so a viewer
 * without it sees no listing (and no draft) rather than a refusal.
 */
export async function storefrontSettingsAt(
  propertyId: string,
): Promise<(ListingSettings & { origin: string | null }) | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const settings = await getComposition().storefront.listingSettings(
    viewer.userId,
    propertyId,
  );
  return { ...settings, origin: storefrontOrigin() };
}
