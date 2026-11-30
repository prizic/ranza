"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { isolate } from "@ranza/i18n";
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
  reverseCheckOut,
  type ReverseCheckOutOutcome,
} from "../../../server/front-office";

/**
 * Taking a check-out back, from the Guests who have left today (ADR 0068).
 *
 * A dialog and not a button on the row, for the reason the check-in's is: a
 * correction made to somebody's departure asks why, and the field is the point.
 *
 * Presentational. Whether this viewer may is `front_desk.reverse_check_out`,
 * which the row already read to decide whether to render this; whether it can
 * be done is the database's, and the refusals it can give that a desk can act
 * on are said here in the desk's words and not retried.
 *
 * It closes by being taken away: a reversal that succeeds revalidates the
 * list, the Guest is no longer among those who left, and the row is gone with
 * this dialog in it.
 */

/**
 * `CHECK_OUT_REVERSAL_REASON` in `@ranza/reservations`, restated rather than
 * imported, for the reason `UndoCheckInDialog` gives: that entry point also
 * exports the module factory, and a value import here would put Prisma in the
 * browser bundle. `tests/unit/undo-check-out.test.tsx` fails if the two differ.
 */
const REASON = { min: 3, max: 2000 };

const FINAL_MESSAGE = {
  refused: "undoCheckOutRefused",
  notDeparted: "undoCheckOutNotDeparted",
  dayClosed: "undoCheckOutDayClosed",
  unitTaken: "undoCheckOutUnitTaken",
  folioClosedSince: "undoCheckOutFolioClosedSince",
  failed: "undoCheckOutFailed",
} as const;

export function UndoCheckOutDialog({
  guestName,
  locale,
  stayId,
  unitName,
}: {
  guestName: string;
  locale: string;
  stayId: string;
  unitName: string;
}) {
  const t = useTranslations();
  // Controlled, so a refusal does not take the sentence with it: the answer to
  // a reason of spaces is an edit, not a retype. Dismissing forgets it.
  const [reason, setReason] = useState("");
  const [outcome, act, pending] = useActionState<
    ReverseCheckOutOutcome,
    FormData
  >(reverseCheckOut, "idle");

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
    <Dialog onOpenChange={(open) => !open && setReason("")}>
      <DialogTrigger asChild>
        {/* Named with the Guest, so a column of identical buttons is still a
            list of different actions to a screen reader; the name is isolated
            because it is data. */}
        <Button
          aria-label={t("undoCheckOutFor", { guest: isolate(guestName) })}
          size="sm"
          variant="ghost"
        >
          <Undo2 aria-hidden="true" />
          {t("undoCheckOut")}
        </Button>
      </DialogTrigger>

      <DialogContent className={dialogFrameClassName("small")}>
        <form action={act} className="grid">
          <DialogMasthead
            art="/illustrations/dialogs/undo-check-in.svg"
            eyebrow={t("undoCheckOutTitle")}
            facts={`${t("roomWord")} ${unitName}`}
            heading={guestName}
          />

          <DialogBody simple>
            <DialogDescription className="sr-only">
              {t("undoCheckOutSummary")}
            </DialogDescription>

            <input name="stay" type="hidden" value={stayId} />
            <input name="locale" type="hidden" value={locale} />

            {final ? (
              <div role="alert">
                <DialogNotice>{final}</DialogNotice>
              </div>
            ) : (
              <>
                <DialogNotice>{t("undoCheckOutSummary")}</DialogNotice>
                <DialogSection
                  hint={t("reasonHint")}
                  labelFor={`reason-${stayId}`}
                  tag={{ label: t("dialogTagRequired"), required: true }}
                  title={t("undoCheckOutWhy")}
                >
                  <Textarea
                    autoFocus
                    className={textareaClassName}
                    aria-describedby={`reason-${stayId}-hint`}
                    id={`reason-${stayId}`}
                    maxLength={REASON.max}
                    minLength={REASON.min}
                    name="reason"
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={t("undoCheckOutReasonExample")}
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
            hint={final || !needsReason ? null : t("dialogHintReason")}
          >
            <DialogClose asChild>
              <CancelButton type="button">{t("keepCheckOut")}</CancelButton>
            </DialogClose>
            {final ? null : (
              <ArrowButton
                disabled={pending || needsReason}
                tone="danger"
                type="submit"
              >
                {pending ? t("undoingCheckOut") : t("undoCheckOut")}
              </ArrowButton>
            )}
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
