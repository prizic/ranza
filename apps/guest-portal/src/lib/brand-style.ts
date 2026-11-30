import type { CSSProperties } from "react";
import {
  brandVariables,
  typographyVariables,
  type TypographyName,
} from "@ranza/ui";

/**
 * The theme tokens an Organization's brand sets, or nothing for the default
 * theme (ADR 0046, ADR 0081): its colour, and the font stack its typography
 * preset names. A colour without what is derived from it is not a brand
 * this can draw, and is treated as none.
 */
export function brandStyle(
  brand:
    | {
        primaryColor: string | null;
        primaryForeground: string | null;
        primaryText: string | null;
        typographyPreset?: TypographyName;
      }
    | undefined,
  locale?: string,
): CSSProperties | undefined {
  if (!brand) return undefined;
  // Arabic keeps the face that draws it: a Latin typeface has no Arabic, and
  // the theme leads an Arabic page with it (ADR 0081).
  const typography =
    locale === "ar" || !brand.typographyPreset
      ? {}
      : typographyVariables(brand.typographyPreset);
  const colour =
    brand.primaryColor && brand.primaryForeground && brand.primaryText
      ? brandVariables({
          color: brand.primaryColor,
          foreground: brand.primaryForeground,
          text: brand.primaryText,
        })
      : {};
  const style = { ...colour, ...typography };
  return Object.keys(style).length > 0 ? style : undefined;
}
