import type { HostBrand } from "@ranza/branding";
import { getComposition } from "./composition";

/**
 * The brand of an address the visitor opened, before anybody has signed in
 * (ADR 0081): a verified custom domain names an Organization's brand, and
 * nothing else does. Null on the product's own address and for any hostname
 * that is pending, disabled or unknown, which are one answer.
 *
 * A failed lookup draws the product's own theme and is reported: the sign-in
 * page must not depend on a brand being readable. Kept apart from the
 * request-scoped `hostBrand` so the proxy can ask it without `next/headers`.
 */
export async function hostBrandOf(
  host: string | null,
): Promise<HostBrand | null> {
  if (!host) return null;
  try {
    return await getComposition().branding.resolveByHost(host);
  } catch (error: unknown) {
    console.error("branding.host_resolution_failed", { host }, error);
    return null;
  }
}
