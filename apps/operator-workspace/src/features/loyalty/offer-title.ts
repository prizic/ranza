import type { SupportedLocale } from "@ranza/i18n";
import type { Offer } from "../../server/loyalty";

/** The title in the reader's language, or the first one that was written. */
export function offerTitle(offer: Offer, locale: SupportedLocale): string {
  const byLocale = { tr: offer.titleTr, en: offer.titleEn, ar: offer.titleAr };
  return (
    byLocale[locale] ??
    offer.titleEn ??
    offer.titleTr ??
    offer.titleAr ??
    offer.code
  );
}
