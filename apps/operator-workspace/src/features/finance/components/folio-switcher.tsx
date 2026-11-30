import Link from "next/link";
import { useTranslations } from "next-intl";
import type { FolioSummary } from "@ranza/folios";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";

/**
 * The Folios of one Stay, as links: the primary and each split bill (ADR 0072).
 * Shown only where there is more than one, because a Stay that was never split
 * has nothing to switch between.
 */
export function FolioSwitcher({
  currentId,
  folios,
  baseHref,
  locale,
}: {
  currentId: string;
  folios: readonly FolioSummary[];
  /** The Finance screen at this Property; each tab adds its own `folio`. */
  baseHref: string;
  locale: SupportedLocale;
}) {
  const b = useTranslations("billing");
  if (folios.length < 2) return null;
  return (
    <nav
      aria-label={b("switcher.label")}
      className="mt-4"
      data-testid="folio-switcher"
    >
      <ul className="flex flex-wrap gap-x-5 gap-y-1 border-b">
        {folios.map((candidate) => {
          const current = candidate.folioId === currentId;
          return (
            <li key={candidate.folioId}>
              <Link
                aria-current={current ? "page" : undefined}
                className={`inline-block border-b-2 py-2 text-sm ${
                  current
                    ? "border-foreground font-medium"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
                href={`${baseHref}&folio=${candidate.folioId}`}
                prefetch={false}
              >
                <bdi>
                  {candidate.isPrimary
                    ? b("switcher.primary")
                    : (candidate.billingPartyName ?? candidate.folioLabel)}
                </bdi>
                <span className="ms-2 tabular-nums text-muted-foreground">
                  {formatMoney(
                    candidate.balanceMinor,
                    candidate.currency,
                    locale,
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
