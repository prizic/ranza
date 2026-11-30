import "server-only";
import type { CSSProperties } from "react";
import { cache } from "react";
import { headers } from "next/headers";
import { assessBrandColor, type HostBrand } from "@ranza/branding";
import {
  brandVariables,
  typographyVariables,
  type TypographyName,
} from "@ranza/ui";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";

const TYPOGRAPHY: readonly TypographyName[] = [
  "geist",
  "inter",
  "ibm_plex",
  "editorial_serif",
];

function isTypography(value: string): value is TypographyName {
  return (TYPOGRAPHY as readonly string[]).includes(value);
}

/**
 * The theme tokens a brand sets: its colour (with the foreground and the text
 * shade derived from it by contrast, ADR 0046) and the font stack its
 * typography preset names (ADR 0081). A colour that cannot be assessed is
 * treated as none, so a stored value that no longer parses draws the product's
 * own theme and not a broken one. An Arabic page keeps the face that draws
 * Arabic: a Latin typeface has no Arabic.
 */
export function brandStyle(
  accentColor: string | null,
  typographyPreset: string | null,
  locale: string,
): CSSProperties | undefined {
  const assessment = accentColor ? assessBrandColor(accentColor) : null;
  const colour =
    assessment?.status === "ok"
      ? brandVariables({
          color: assessment.color,
          foreground: assessment.foreground,
          text: assessment.textColor,
        })
      : {};
  const typography =
    locale !== "ar" && typographyPreset && isTypography(typographyPreset)
      ? typographyVariables(typographyPreset)
      : {};
  const style = { ...colour, ...typography };
  return Object.keys(style).length > 0 ? style : undefined;
}

/**
 * The brand of the address this request arrived on, once per request: a
 * verified custom domain names an Organization's brand and nothing else does.
 * A failed lookup draws the product's own theme and is reported, because a page
 * must not depend on its brand being readable.
 */
export const hostBrand = cache(async (): Promise<HostBrand | null> => {
  const host = (await headers()).get("host");
  if (!host) return null;
  try {
    return await getComposition().branding.resolveByHost(host);
  } catch (error: unknown) {
    telemetry().logger.error("storefront.host_brand_failed", { error });
    return null;
  }
});
