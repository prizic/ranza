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
import { brandStyle, hostBrand } from "../../server/brand";
import { ClientErrorReporter } from "./client-error-reporter";

/**
 * The faces the product theme reads from --font-geist and --font-plex, and the
 * three more an Organization's brand may choose (ADR 0081). All are self-hosted
 * by next/font at build; nothing is fetched from another site at run time, and
 * the optional three are not preloaded, so a browser downloads one only when a
 * page is drawn in it.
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

export function generateStaticParams() {
  return supportedLocales.map((locale) => ({ locale }));
}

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
    title: { default: t("productName"), template: `%s · ${t("productName")}` },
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
  setRequestLocale(locale);

  // On a company's own verified address the page is drawn in its brand from the
  // first byte (ADR 0081); a Property's page adds its own override below.
  const host = await hostBrand();

  return (
    <html
      className={`${geist.variable} ${plex.variable} ${inter.variable} ${plexSans.variable} ${newsreader.variable}`}
      dir={directionFor(locale)}
      lang={locale}
      style={
        host
          ? brandStyle(host.primaryColor, host.typographyPreset ?? null, locale)
          : undefined
      }
    >
      <body>
        <NextIntlClientProvider>
          <ClientErrorReporter />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
