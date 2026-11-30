import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Check } from "lucide-react";
import { isSupportedLocale } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@ranza/ui";
import { formatMoment } from "../../../../lib/format";
import { readAnnouncements } from "../../../../server/self-service";
import { leadStay, requireViewer } from "../../../../server/viewer";
import { AcknowledgeButton } from "./acknowledge-button";

/**
 * What the Property has told its Residents: the notices that have begun and not
 * ended, urgent first and the newest first within each (PS-S1-10).
 *
 * A notice that asks for an answer is answered once, with one tap, and says
 * when afterwards — the moment the first answer was kept, in the Property's own
 * clock. An urgent notice always asks. What a notice says is shown as written,
 * line breaks included, because the desk's layout is part of what it meant.
 *
 * There is no page-wide "read all": confirming a notice that was not read is
 * the one thing this page exists to prevent.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("pages.announcements") };
}

export default async function AnnouncementsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireViewer(locale);
  const stay = await leadStay();
  if (!stay) notFound();
  const notices = await readAnnouncements(viewer, stay.stayId);

  if (notices.length === 0) {
    return (
      <EmptyState
        description={t("notices.empty.description")}
        title={t("notices.empty.title")}
      />
    );
  }

  return (
    <ol className="m-0 max-w-prose list-none p-0" data-testid="notices">
      {notices.map((notice) => {
        const waiting =
          notice.requiresAcknowledgment && notice.acknowledgedAt === null;
        return (
          <li
            className={`border-b border-border py-6 first:pt-0 ${
              waiting && notice.severity === "urgent"
                ? "border-s-4 border-s-warning ps-4"
                : ""
            }`}
            key={notice.announcementId}
          >
            <article aria-labelledby={`notice-${notice.announcementId}`}>
              {notice.severity === "info" ? null : (
                <p className="text-step--1 font-medium tracking-wide text-muted-foreground uppercase">
                  {t(`notices.${notice.severity}`)}
                </p>
              )}
              <h2
                className="mt-1 text-step-1 font-medium"
                id={`notice-${notice.announcementId}`}
              >
                {notice.title}
              </h2>
              <p className="mt-1 text-step--1 text-muted-foreground">
                {t("notices.publishedOn", {
                  date: formatMoment(notice.publishedAt, locale, stay.timezone),
                })}
              </p>
              <p className="mt-4 text-step-0 leading-relaxed whitespace-pre-line">
                {notice.body}
              </p>

              {notice.acknowledgedAt !== null ? (
                <p className="mt-4 flex items-center gap-2 text-step--1 text-muted-foreground">
                  <Check aria-hidden="true" className="size-4 shrink-0" />
                  {t("notices.confirmedAt", {
                    moment: formatMoment(
                      notice.acknowledgedAt,
                      locale,
                      stay.timezone,
                    ),
                  })}
                </p>
              ) : null}

              {waiting ? (
                <div className="mt-5 grid gap-3">
                  <p className="text-step--1 text-muted-foreground">
                    {t("notices.toConfirm")}
                  </p>
                  <AcknowledgeButton
                    announcementId={notice.announcementId}
                    locale={locale}
                    stayId={stay.stayId}
                  />
                </div>
              ) : null}
            </article>
          </li>
        );
      })}
    </ol>
  );
}
