import { getComposition } from "./composition";
import { telemetry } from "./telemetry";

/**
 * The default language of the Organization whose verified address this is
 * (ADR 0081), or null on the product's own address and for any hostname that
 * is pending, disabled or unknown, which are one answer. A failed lookup is
 * reported and answers null: a page must be reachable when the brand is not.
 * Kept apart from `brand.ts` so the proxy can ask without `next/headers`.
 */
export async function hostDefaultLocale(
  host: string | null,
): Promise<"tr" | "en" | "ar" | null> {
  if (!host) return null;
  try {
    return (
      (await getComposition().branding.resolveByHost(host))?.defaultLocale ??
      null
    );
  } catch (error: unknown) {
    telemetry().logger.error("storefront.host_locale_failed", { error });
    return null;
  }
}
