"use client";

import { useTranslations } from "next-intl";
import { FEEDBACK_CATEGORIES } from "../../../lib/crm-vocabulary";
import type { SupportedLocale } from "@ranza/i18n";
import { answerFeedback, recordFeedback } from "../../../server/crm-actions";
import { CrmDialog, CrmNote, CrmSelect } from "./crm-dialog";

/** What staff write down when a Guest tells them how it went, at the desk or on the phone. */
export function RecordFeedbackDialog({
  locale,
  propertyId,
}: {
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("crm");
  return (
    <CrmDialog
      action={recordFeedback}
      art="/illustrations/dialogs/bell.svg"
      eyebrow={t("feedback.eyebrow")}
      heading={t("feedback.recordTitle")}
      hidden={{ property: propertyId }}
      locale={locale}
      submit={t("feedback.recordSubmit")}
      submitting={t("saving")}
      trigger={t("feedback.record")}
    >
      <CrmSelect
        defaultValue="5"
        id="feedback-rating"
        name="rating"
        options={[5, 4, 3, 2, 1].map((value) => ({
          value: String(value),
          label: t("feedback.ratingOption", { rating: value }),
        }))}
        title={t("feedback.rating")}
      />
      <CrmSelect
        defaultValue="overall"
        id="feedback-category"
        name="category"
        options={FEEDBACK_CATEGORIES.map((value) => ({
          value,
          label: t(`feedback.categories.${value}`),
        }))}
        title={t("feedback.category")}
      />
      <CrmNote
        hint={t("feedback.commentHint")}
        id="feedback-comment"
        name="comment"
        title={t("feedback.comment")}
      />
    </CrmDialog>
  );
}

/** Answers feedback once; the answer is kept as written and is not edited. */
export function AnswerFeedbackDialog({
  feedbackId,
  locale,
}: {
  feedbackId: string;
  locale: SupportedLocale;
}) {
  const t = useTranslations("crm");
  return (
    <CrmDialog
      action={answerFeedback}
      art="/illustrations/dialogs/bell.svg"
      eyebrow={t("feedback.eyebrow")}
      heading={t("feedback.answerTitle")}
      hidden={{ feedback: feedbackId }}
      locale={locale}
      submit={t("feedback.answerSubmit")}
      submitting={t("saving")}
      trigger={t("feedback.answer")}
    >
      <CrmNote
        hint={t("feedback.answerHint")}
        id={`feedback-answer-${feedbackId}`}
        name="response"
        required
        title={t("feedback.response")}
      />
    </CrmDialog>
  );
}
