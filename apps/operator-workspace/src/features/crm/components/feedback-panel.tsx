import { getTranslations } from "next-intl/server";
import type { FeedbackRow, FeedbackSummary } from "@ranza/crm";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import { EmptyState } from "@ranza/ui";
import { AnswerFeedbackDialog, RecordFeedbackDialog } from "./feedback-dialogs";

/** 43 tenths is "4.3": an average kept as an integer so it is exact. */
function averageLabel(tenths: number): string {
  return `${Math.trunc(tenths / 10)}.${tenths % 10}`;
}

/**
 * How Guests say it went, and what was said back.
 *
 * Ratings are 1 to 5 and the average is exact, kept in tenths. The response
 * rate is how many were answered of how many came in, and it is shown with the
 * count so a rate of one of one is not mistaken for a pattern. A Guest who has
 * been erased keeps their rating and loses their words, so the average does not
 * move when somebody exercises their rights.
 */
export async function FeedbackPanel({
  locale,
  mayManage,
  propertyId,
  rows,
  summary,
}: {
  locale: SupportedLocale;
  mayManage: boolean;
  propertyId: string;
  rows: readonly FeedbackRow[];
  summary: FeedbackSummary;
}) {
  const t = await getTranslations("crm");
  const rate =
    summary.count === 0
      ? null
      : Math.round((summary.answered * 100) / summary.count);

  return (
    <section aria-labelledby="crm-feedback" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="crm-feedback">
            {t("feedback.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("feedback.subheading")}
          </p>
        </div>
        {mayManage ? (
          <RecordFeedbackDialog locale={locale} propertyId={propertyId} />
        ) : null}
      </div>

      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-muted-foreground">
            {t("feedback.summary.count")}
          </dt>
          <dd className="text-step-2 font-semibold tabular-nums">
            {summary.count}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">
            {t("feedback.summary.average")}
          </dt>
          <dd className="text-step-2 font-semibold tabular-nums">
            {summary.averageTenths === null
              ? "—"
              : averageLabel(summary.averageTenths)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">
            {t("feedback.summary.rate")}
          </dt>
          <dd className="text-step-2 font-semibold tabular-nums">
            {rate === null ? "—" : `${rate}%`}
          </dd>
          {rate !== null ? (
            <p className="text-xs text-muted-foreground">
              {t("feedback.summary.answered", {
                answered: summary.answered,
                count: summary.count,
              })}
            </p>
          ) : null}
        </div>
      </dl>

      {rows.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            description={t("feedback.emptyDescription")}
            title={t("feedback.emptyTitle")}
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {rows.map((row) => (
            <li className="py-3" key={row.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">
                  <span className="tabular-nums">{row.rating}/5</span> ·{" "}
                  {t(`feedback.categories.${row.category}`)}
                  {row.guestName ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {row.guestName}
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatDate(new Date(row.createdAt), locale, {
                    dateStyle: "medium",
                  })}
                </p>
              </div>
              {row.comment ? (
                <p className="mt-1 whitespace-pre-wrap">{row.comment}</p>
              ) : null}
              {row.response ? (
                <p className="mt-2 border-s-2 border-border ps-3 text-sm whitespace-pre-wrap">
                  {row.response}
                </p>
              ) : mayManage ? (
                <div className="mt-2">
                  <AnswerFeedbackDialog feedbackId={row.id} locale={locale} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
