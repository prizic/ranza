"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import {
  ArrowButton,
  Button,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  dialogFrameClassName,
  DialogTrigger,
  FormError,
  Textarea,
  textareaClassName,
} from "@ranza/ui";
import {
  reopenBusinessDay,
  type ReopenDayOutcome,
} from "../../../server/close-day";

/**
 * `CLOSE_REASON` in `@ranza/business-day`, restated rather than imported for
 * the reason `close-day-dialog.tsx` gives: that entry point also exports the
 * module factory, and a value import here would put Prisma in the browser
 * bundle. `tests/unit/reopen-day.test.tsx` fails if the two differ.
 */
const REASON = { min: 3, max: 2000 };

const FINAL_MESSAGE = {
  refused: "closeDay.reopenRefused",
  notClosed: "closeDay.reopenNotClosed",
  notLatest: "closeDay.reopenNotLatest",
  failed: "closeDay.reopenFailed",
} as const;

/**
 * Reopening the most recent closed day (CD-DEF-02, ADR 0068).
 *
 * A dialog because it asks for a reason, which the audit record carries, and
 * because a reopened day stays open until a person closes it again: the
 * automatic close leaves it alone. Presentational: whether this viewer may and
 * whether this is the day that can be are the database's answers, and what it
 * refuses is said here in the desk's words.
 *
 * Mounted only for a viewer who holds the permission and only for the latest
 * close, so the common path is one click and a sentence. After a reopening the
 * screen is revalidated and the day is back among the ones waiting to close,
 * where the existing dialog closes it again.
 */
export function ReopenDayDialog({
  businessDate,
  dateLabel,
  locale,
  propertyId,
}: {
  businessDate: string;
  /** The day as the screen writes it, e.g. "Sun 29 Nov". */
  dateLabel: string;
  locale: string;
  propertyId: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [outcome, act, pending] = useActionState<ReopenDayOutcome, FormData>(
    reopenBusinessDay,
    "idle",
  );

  const final =
    outcome in FINAL_MESSAGE
      ? t(FINAL_MESSAGE[outcome as keyof typeof FINAL_MESSAGE])
      : null;
  const message =
    outcome === "reasonTooShort"
      ? t("reasonTooShort", { min: REASON.min })
      : outcome === "reasonTooLong"
        ? t("reasonTooLong", { max: REASON.max })
        : null;
  const needsReason = reason.trim().length < REASON.min;

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) return;
        setReason("");
        // A refusal that means the screen was stale is read first and the
        // screen is brought up to date when the dialog goes.
        if (outcome !== "idle") router.refresh();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Undo2 aria-hidden="true" />
          {t("closeDay.reopenAction", { date: dateLabel })}
        </Button>
      </DialogTrigger>

      <DialogContent className={dialogFrameClassName("small")}>
        <form action={act} className="grid">
          <DialogMasthead
            art="/illustrations/dialogs/close-day.svg"
            eyebrow={t("closeDay.reopenTitle")}
            heading={dateLabel}
          />

          <DialogBody simple>
            <DialogDescription className="sr-only">
              {t("closeDay.reopenSummary")}
            </DialogDescription>

            <input name="property" type="hidden" value={propertyId} />
            <input name="day" type="hidden" value={businessDate} />
            <input name="locale" type="hidden" value={locale} />

            {final ? (
              <div role="alert">
                <DialogNotice>{final}</DialogNotice>
              </div>
            ) : outcome === "done" ? (
              <div role="status">
                <DialogNotice>{t("closeDay.reopenDone")}</DialogNotice>
              </div>
            ) : (
              <>
                <DialogNotice>{t("closeDay.reopenSummary")}</DialogNotice>
                <DialogSection
                  hint={t("reasonHint")}
                  labelFor="reopen-reason"
                  tag={{ label: t("dialogTagRequired"), required: true }}
                  title={t("closeDay.reopenWhy")}
                >
                  <Textarea
                    autoFocus
                    className={textareaClassName}
                    aria-describedby="reopen-reason-hint"
                    id="reopen-reason"
                    maxLength={REASON.max}
                    minLength={REASON.min}
                    name="reason"
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={t("closeDay.reopenReasonExample")}
                    required
                    rows={3}
                    value={reason}
                  />
                </DialogSection>
              </>
            )}

            {message ? <FormError>{message}</FormError> : null}
          </DialogBody>

          <DialogActions
            hint={
              final || outcome === "done" || !needsReason
                ? null
                : t("dialogHintReason")
            }
          >
            <DialogClose asChild>
              <CancelButton type="button">
                {final || outcome === "done"
                  ? t("closeDay.dismissed")
                  : t("closeDay.keepClosed")}
              </CancelButton>
            </DialogClose>
            {final || outcome === "done" ? null : (
              <ArrowButton
                disabled={pending || needsReason}
                tone="danger"
                type="submit"
              >
                {pending
                  ? t("closeDay.reopening")
                  : t("closeDay.reopenAction", { date: dateLabel })}
              </ArrowButton>
            )}
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
