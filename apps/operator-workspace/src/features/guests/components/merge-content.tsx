"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { DuplicateCandidate, DuplicateSide } from "@ranza/guests";
import type { SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  DialogActions,
  DialogBody,
  DialogFacts,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  FormError,
  Textarea,
  textareaClassName,
} from "@ranza/ui";
import {
  mergeGuests,
  previewGuestMerge,
  type MergePreviewOutcome,
} from "../../../server/guests";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { GuestOutcomeLine, IDLE_OUTCOME } from "./guest-outcome";

type Preview = MergePreviewOutcome | { status: "loading" };

/**
 * The side-by-side of a duplicate pair, what merging would move, and the
 * confirmation (ADR 0071).
 *
 * The person picks which record survives and reads the counts the database
 * gives for exactly that choice; swapping re-reads them. Nothing is merged
 * until they write why and press the button, and a conflict the database names
 * (a Portal login on the wrong side, a gender that differs, a legal hold)
 * disables it with the sentence that explains.
 */
export function MergeContent({
  candidate,
  locale,
  onBack,
  onDone,
}: {
  candidate: DuplicateCandidate;
  locale: SupportedLocale;
  onBack: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("guests");
  const [survivorIsFirst, setSurvivorIsFirst] = useState(true);
  const survivor = survivorIsFirst ? candidate.first : candidate.second;
  const duplicate = survivorIsFirst ? candidate.second : candidate.first;

  const [preview, setPreview] = useState<Preview>({ status: "loading" });
  const [reason, setReason] = useState("");
  const [outcome, act, pending] = useActionState(mergeGuests, IDLE_OUTCOME);

  useEffect(() => {
    let current = true;
    setPreview({ status: "loading" });
    previewGuestMerge(survivor.guestId, duplicate.guestId).then(
      (answer) => {
        if (current) setPreview(answer);
      },
      () => {
        if (current) setPreview({ status: "failed" });
      },
    );
    return () => {
      current = false;
    };
  }, [survivor.guestId, duplicate.guestId]);

  useEffect(() => {
    if (outcome.status === "done") onDone();
  }, [outcome, onDone]);

  const ready = preview.status === "ready" ? preview.preview : null;
  const blocked = ready === null || ready.conflicts.length > 0;
  const reasonLength = [...reason.trim()].length;

  return (
    <form className="grid" onSubmit={submitWithoutReset(act)}>
      <DialogMasthead
        art="/illustrations/dialogs/move-guest.svg"
        eyebrow={t("merge.eyebrow")}
        heading={t("merge.heading")}
        large
      />
      <input name="locale" type="hidden" value={locale} />
      <input name="survivorGuestId" type="hidden" value={survivor.guestId} />
      <input name="duplicateGuestId" type="hidden" value={duplicate.guestId} />

      <DialogBody>
        <p className="m-0 py-5 text-sm text-muted-foreground">
          {t("merge.intro")}
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <RecordColumn heading={t("merge.keep")} side={survivor} />
          <RecordColumn heading={t("merge.mergeIn")} side={duplicate} />
        </div>
        <div className="pt-3">
          <Button
            onClick={() => setSurvivorIsFirst((value) => !value)}
            size="sm"
            type="button"
            variant="outline"
          >
            {t("merge.swap")}
          </Button>
        </div>

        <DialogSection title={t("merge.impact")}>
          {preview.status === "loading" ? (
            <p className="m-0 text-sm text-muted-foreground" role="status">
              {t("merge.checking")}
            </p>
          ) : ready ? (
            <DialogFacts
              rows={[
                [t("merge.reservations"), ready.reservations],
                [t("merge.stays"), ready.stays],
                [t("merge.folios"), ready.folios],
                [t("merge.serviceRequests"), ready.serviceRequests],
                [t("merge.notes"), ready.notes],
                [t("merge.portalInvitations"), ready.portalInvitations],
                ...(ready.duplicateHasParticulars
                  ? ([
                      [t("merge.particulars"), t("merge.particularsMoved")],
                    ] as const)
                  : []),
              ]}
            />
          ) : (
            <FormError>
              {preview.status === "refused"
                ? t(`outcomes.refusal.${preview.refusal}`)
                : preview.status === "signedOut"
                  ? t("outcomes.signedOut")
                  : t("outcomes.failed")}
            </FormError>
          )}
        </DialogSection>

        {ready && ready.conflicts.length > 0 ? (
          <DialogSection title={t("merge.conflictsHeading")}>
            <ul className="m-0 grid gap-2 ps-5 text-sm">
              {ready.conflicts.map((conflict) => (
                <li key={conflict}>{t(`merge.conflicts.${conflict}`)}</li>
              ))}
            </ul>
          </DialogSection>
        ) : null}

        <DialogSection
          hint={t("merge.reasonHint")}
          labelFor="merge-reason"
          title={t("merge.reason")}
        >
          <Textarea
            className={textareaClassName}
            id="merge-reason"
            maxLength={500}
            name="reason"
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            value={reason}
          />
        </DialogSection>

        <div aria-live="polite" className="py-5 empty:hidden">
          <GuestOutcomeLine outcome={outcome} />
        </div>
        <DialogNotice>{t("merge.intro")}</DialogNotice>
      </DialogBody>

      <DialogActions hint={null}>
        <CancelButton disabled={pending} onClick={onBack} type="button">
          {t("merge.cancel")}
        </CancelButton>
        <ArrowButton
          disabled={
            pending || blocked || reasonLength < 3 || reasonLength > 500
          }
          type="submit"
        >
          {pending ? t("merge.saving") : t("merge.submit")}
        </ArrowButton>
      </DialogActions>
    </form>
  );
}

function RecordColumn({
  heading,
  side,
}: {
  heading: string;
  side: DuplicateSide;
}) {
  const t = useTranslations("guests");
  return (
    <section className="grid content-start gap-1 rounded-2xl border p-4">
      <h3 className="m-0 text-step--1 font-medium text-muted-foreground">
        {heading}
      </h3>
      <p className="m-0 text-base font-medium">{side.fullName}</p>
      <p className="m-0 text-sm text-muted-foreground" dir="auto">
        {side.email ?? t("profile.fields.none")}
      </p>
      <p className="m-0 text-sm text-muted-foreground" dir="auto">
        {side.phone ?? t("profile.fields.none")}
      </p>
      <p className="m-0 text-sm text-muted-foreground">
        {t("duplicates.bookings", { count: side.reservationCount })}
      </p>
    </section>
  );
}
