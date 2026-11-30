"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Info } from "lucide-react";
import {
  ArrowButton,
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
  FormError,
  Textarea,
  textareaClassName,
} from "@ranza/ui";
import {
  reinstateBooking,
  type ReinstateBookingOutcome,
} from "../../../server/front-office";

/**
 * Taking a cancelled or no-show booking back (ADR 0068).
 *
 * Controlled, like `EndBookingDialog`, because the row menu opens it and a
 * dropdown item cannot host a dialog without the menu closing it again. It asks
 * for a reason because the revision and the audit record carry one, and says
 * plainly what comes back and what does not: the same nights, room and price,
 * and not the instalments a cancellation withdrew.
 *
 * Presentational. Whether this viewer may is `front_desk.amend`, which the row
 * already read to decide whether to offer this; whether it can be done is the
 * database's, and what it refuses that a desk can act on is said here in the
 * desk's words and not retried.
 *
 * `REASON` restates `REINSTATEMENT_REASON` for the reason `undo-check-out-dialog.tsx`
 * gives: a value import from the module's entry point pulls Prisma into the
 * browser bundle. `tests/unit/reinstate-booking.test.tsx` fails if they differ.
 */
const REASON = { min: 3, max: 500 };

const FINAL_MESSAGE = {
  refused: "reinstateRefused",
  notWithdrawn: "reinstateNotWithdrawn",
  nightsPassed: "reinstateNightsPassed",
  unitTaken: "reinstateUnitTaken",
  unitNotInService: "reinstateUnitNotInService",
  notAdmitted: "reinstateNotAdmitted",
  failed: "reinstateFailed",
} as const;

export function ReinstateBookingDialog({
  guestName,
  locale,
  onOpenChange,
  open,
  reference,
  reservationId,
  unitLabel,
}: {
  guestName: string;
  locale: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  reference: string;
  reservationId: string;
  unitLabel: string;
}) {
  const t = useTranslations();
  // Controlled, so a refusal does not take the sentence with it: the answer to
  // a reason of spaces is an edit, not a retype. Dismissing forgets it.
  const [reason, setReason] = useState("");
  const [outcome, act, pending] = useActionState<
    ReinstateBookingOutcome,
    FormData
  >(reinstateBooking, "idle");

  // Done is the one outcome the row survives: the booking stays on the list,
  // confirmed, so the dialog closes itself.
  useEffect(() => {
    if (outcome === "done") onOpenChange(false);
  }, [outcome, onOpenChange]);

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
      onOpenChange={(next) => {
        if (!next) setReason("");
        onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent className={dialogFrameClassName("small")}>
        <form action={act} className="grid">
          <DialogMasthead
            art="/illustrations/dialogs/undo-check-in.svg"
            eyebrow={t("reinstateBookingTitle")}
            facts={`${reference} · ${t("roomWord")} ${unitLabel}`}
            heading={guestName}
          />

          <DialogBody simple>
            <DialogDescription className="sr-only">
              {t("reinstateBookingSummary")}
            </DialogDescription>

            <input name="reservation" type="hidden" value={reservationId} />
            <input name="locale" type="hidden" value={locale} />

            {final ? (
              <div role="alert">
                <DialogNotice icon={Info}>{final}</DialogNotice>
              </div>
            ) : (
              <>
                <DialogNotice icon={Info}>
                  {t("reinstateBookingSummary")}
                </DialogNotice>
                <DialogSection
                  hint={t("reasonHint")}
                  labelFor={`reinstate-${reservationId}`}
                  tag={{ label: t("dialogTagRequired"), required: true }}
                  title={t("reinstateBookingWhy")}
                >
                  <Textarea
                    autoFocus
                    className={textareaClassName}
                    aria-describedby={`reinstate-${reservationId}-hint`}
                    id={`reinstate-${reservationId}`}
                    maxLength={REASON.max}
                    minLength={REASON.min}
                    name="reason"
                    onChange={(event) => setReason(event.target.value)}
                    placeholder={t("reinstateBookingReasonExample")}
                    required
                    rows={3}
                    value={reason}
                  />
                </DialogSection>
              </>
            )}

            {message ? (
              <div aria-live="polite">
                <FormError>{message}</FormError>
              </div>
            ) : null}
          </DialogBody>

          <DialogActions
            hint={final || !needsReason ? null : t("dialogHintReason")}
          >
            <DialogClose asChild>
              <CancelButton type="button">
                {final ? t("closeDialog") : t("keepWithdrawn")}
              </CancelButton>
            </DialogClose>
            {final ? null : (
              <ArrowButton disabled={pending || needsReason} type="submit">
                {pending ? t("reinstatingBooking") : t("reinstateBooking")}
              </ArrowButton>
            )}
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
