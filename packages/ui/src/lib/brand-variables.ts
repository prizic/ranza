import type { CSSProperties } from "react";

/**
 * An Organization's brand, as the theme tokens it overrides (ADR 0046).
 *
 * The theme in `styles/globals.css` draws every primary button, active
 * navigation item and brand badge from `--primary` and `--primary-foreground`,
 * and every link and every outline on the white canvas from `--primary-text`
 * and `--ring`. A brand colour is a fine fill and often a poor text colour, so
 * the two are told apart: `color` fills, and `text` is the shade of it that
 * reads on white. Set inline on a root element from server data, which is why
 * there is no stylesheet and no class for it; success, warning and destructive
 * colours are other tokens and do not move.
 *
 * `foreground` and `text` are derived from the colour where it is validated;
 * nothing here chooses them.
 */
export function brandVariables(brand: {
  color: string;
  foreground: string;
  text: string;
}): CSSProperties {
  return {
    "--primary": brand.color,
    "--primary-foreground": brand.foreground,
    "--primary-text": brand.text,
    "--ring": brand.text,
  } as CSSProperties;
}

/**
 * The theme's own tokens, restated on an element inside a branded one — a
 * second Stay with an Organization that set no brand must not inherit the
 * first's. These are the values `:root` gives them.
 */
export const defaultBrandVariables = {
  "--primary": "var(--accent)",
  "--primary-foreground": "hsl(0 0% 100%)",
  "--primary-text": "var(--accent)",
  "--ring": "var(--focus)",
} as CSSProperties;

/** The four typefaces a brand may choose between; each is bundled with the product. */
export type TypographyName =
  "geist" | "inter" | "ibm_plex" | "editorial_serif";

/**
 * The font stack a typography preset sets, as the one theme token that carries
 * it (ADR 0081). A preset names a bundled face; it is never a URL or a family
 * the page would fetch. The stack ends in the Arabic face, so Arabic a Latin
 * page still shows is drawn. An Arabic page does not apply a preset at all
 * (`:root:lang(ar)` leads with the face that draws Arabic), which is the host's
 * to skip: a Latin typeface cannot draw it.
 */
export function typographyVariables(preset: TypographyName): CSSProperties {
  switch (preset) {
    case "inter":
      return {
        "--font-stack":
          "var(--font-inter), var(--font-plex), system-ui, sans-serif",
      } as CSSProperties;
    case "ibm_plex":
      return {
        "--font-stack":
          "var(--font-plex-sans), var(--font-plex), system-ui, sans-serif",
      } as CSSProperties;
    case "editorial_serif":
      return {
        "--font-stack":
          "var(--font-newsreader), var(--font-plex), 'Iowan Old Style', Georgia, serif",
      } as CSSProperties;
    case "geist":
      return {};
  }
}
