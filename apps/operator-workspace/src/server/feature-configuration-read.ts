import "server-only";
import type { FeatureConfiguration } from "@ranza/core";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * The Feature Configuration section for one Property, as the viewer may see it
 * (ADR 0081), or null when they cannot open it. The read goes through the
 * viewer's own tenant context, so what comes back is what their policies allow,
 * and the capabilities listed are the Organization's active Entitlements only.
 */
export async function featureConfigurationAt(
  propertyId: string,
): Promise<FeatureConfiguration | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().core.featureConfiguration(viewer.userId, propertyId);
}
