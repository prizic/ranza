import { API_KEY_SCOPES, type ApiKeyRecord } from "@ranza/integrations";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * The API keys of an Organization, read for the Integrations screen (ADR 0085).
 * A key's hash is never read: no grant names that column, so what comes back is
 * the display prefix, the scopes and when the key was last used.
 */

export type { ApiKeyRecord };

export const API_SCOPES: readonly string[] = API_KEY_SCOPES;

export async function apiKeys(organizationId: string): Promise<ApiKeyRecord[]> {
  const viewer = await currentViewer();
  return viewer
    ? getComposition().apiKeys.list(viewer.userId, organizationId)
    : [];
}
