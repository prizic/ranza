"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import { LanguageSwitcher } from "@ranza/ui";

/** Switches language and keeps the page, and the filters on it. */
export function ConsoleLanguageSwitcher({
  label,
  locale,
}: {
  label: string;
  locale: SupportedLocale;
}) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const subpath = pathname.split("/").filter(Boolean).slice(1).join("/");

  return (
    <LanguageSwitcher
      currentLocale={locale}
      getHref={(target) => {
        const base = localizeHref(target as SupportedLocale, subpath);
        return query ? `${base}?${query}` : base;
      }}
      label={label}
      variant="header"
    />
  );
}
