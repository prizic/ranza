import Link from "next/link";
import { ChevronRight } from "lucide-react";

/**
 * The notices the Resident has not yet answered, above everything else on the
 * Stay.
 *
 * It names the first one by its title and says how many wait, and takes them to
 * the page where they are read: an urgent notice confirmed without being read
 * is not confirmed. The edge is the warning tone, as an overdue instalment's
 * is, and the words carry the urgency, not the colour.
 */
export function NoticeBanner({
  count,
  heading,
  href,
  readLabel,
  title,
}: {
  count: number;
  heading: string;
  href: string;
  readLabel: string;
  title: string;
}) {
  return (
    <section
      aria-labelledby="notice-banner-heading"
      className="mb-8 rounded-2xl border border-s-4 border-border border-s-warning bg-card p-5"
      data-count={count}
      data-testid="stay-notice-banner"
    >
      <h2 className="text-step-0 font-medium" id="notice-banner-heading">
        {heading}
      </h2>
      <p className="mt-1 text-muted-foreground">{title}</p>
      <Link
        className="mt-3 inline-flex min-h-11 items-center gap-1 text-step-0 font-medium text-primary-text underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        href={href}
      >
        {readLabel}
        <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
      </Link>
    </section>
  );
}
