import "../globals.css";
import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import {
  Geist,
  IBM_Plex_Sans,
  IBM_Plex_Sans_Arabic,
  Inter,
  Newsreader,
} from "next/font/google";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { directionFor, isSupportedLocale, supportedLocales } from "@ranza/i18n";
import { brandStyle } from "../../lib/brand-style";
import { hostBrand } from "../../server/host-brand";

/**
 * The same two faces the Workspace loads: Geist for Turkish and English, IBM
 * Plex Sans Arabic for Arabic. The shared theme reads them from --font-geist and
 * --font-plex, so a Portal that did not load them would quietly fall back to a
 * system font and stop looking like the rest of the product.
 */
const geist = Geist({
  subsets: ["latin", "latin-ext"],
  variable: "--font-geist",
  display: "swap",
});

const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

/**
 * The other three typefaces an Organization's brand may choose (ADR 0081). Each
 * is self-hosted by next/font at build, nothing is fetched from another site at
 * run time, and none is preloaded: the browser downloads one only when a page
 * actually draws in it.
 */
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

const plexSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-plex-sans",
  display: "swap",
  preload: false,
});

const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  variable: "--font-newsreader",
  display: "swap",
  preload: false,
});

/**
 * The root layout. It sits under [locale] because every page in this
 * application is locale-prefixed, which is what lets `lang` and `dir` be set on
 * the html element itself rather than patched in afterwards. Arabic is right to
 * left here from the first render, not after a client effect.
 */

export function generateStaticParams() {
  return supportedLocales.map((locale) => ({ locale }));
}

// Mobile-first is a layout decision, and this is where it starts: the Portal is
// designed at 390px and allowed to grow. `viewport-fit` lets the safe-area
// insets on the work surface resolve on a notched phone.
export const viewport: Viewport = {
  initialScale: 1,
  viewportFit: "cover",
  width: "device-width",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return {
    title: {
      default: t("productName"),
      template: `%s · ${t("productName")}`,
    },
    manifest: "/manifest.webmanifest",
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // An unsupported prefix is not found rather than silently served in Turkish:
  // a wrong language is harder to notice than a missing page.
  if (!isSupportedLocale(locale)) notFound();

  // Tells next-intl which locale this render is for. It covers this layout and
  // nothing a client navigation renders without it, so every page and layout
  // beneath sets it again for itself; a page that does not falls back to
  // Turkish on /en and /ar (tests/unit/pages-set-their-locale.test.ts).
  // Without it every page that reads a string becomes dynamic, and
  // generateStaticParams above would be prerendering nothing.
  setRequestLocale(locale);

  // On an Organization's own verified address the page is drawn in its brand
  // from the first byte, sign-in included (ADR 0081). Reading the address makes
  // this layout dynamic, which the authenticated pages already were.
  const host = await hostBrand();

  return (
    <html
      className={`${geist.variable} ${plex.variable} ${inter.variable} ${plexSans.variable} ${newsreader.variable}`}
      dir={directionFor(locale)}
      lang={locale}
      style={brandStyle(host ?? undefined, locale)}
    >
      <body>
        {/* The catalogue crosses to the client once, here, rather than being
            handed to each client component as a `copy` prop. */}
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
