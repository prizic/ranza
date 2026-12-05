"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Wrench } from "lucide-react";
import type { HousekeepingRoom } from "@ranza/housekeeping";
import {
  ArrowButton,
  Button,
  CancelButton,
  ChoiceGroup,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  Input,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import type { DeskOutcome } from "../../../server/desk-outcome";
import { raiseRoomIssue } from "../../../server/work-order-raising";
import { DeskFailure } from "../../portal-desk/desk-failure";

export interface ReportFaultLimits {
  titleMin: number;
  titleMax: number;
  details: number;
}

const PRIORITIES = ["urgent", "this_week", "can_wait"] as const;
type FaultPriority = (typeof PRIORITIES)[number];

/**
 * Reports what housekeeping found in a room as a work order, without leaving
 * the board (HK-MNT-1).
 *
 * The room is the row that was pressed, so it is never asked for. Priority
 * starts at "this week", the usual answer, and the dialog stays open on success
 * to say which work order it made, because the next thing anybody does is look
 * for it. The report writes no out-of-order hold: a room that has to come out of
 * service is reported on the full Maintenance form, which `fullReportHref`
 * opens on this room, and the dialog says so before anybody types.
 */
export function ReportFaultDialog({
  fullReportHref,
  limits,
  locale,
  onOpenChange,
  room,
}: {
  /** Maintenance's report form up to this room's id; null where the viewer cannot open it. */
  fullReportHref: string | null;
  /** The bounds the module holds the report to, read on the server. */
  limits: ReportFaultLimits;
  locale: string;
  onOpenChange: (open: boolean) => void;
  /** The room being reported, or null while the dialog is closed. */
  room: HousekeepingRoom | null;
}) {
  const t = useTranslations("housekeeping.reportFault");
  const maintenance = useTranslations("maintenance");
  const priorities = useTranslations("maintenance.priorities");
  const all = useTranslations();
  const common = useTranslations("portalDesk.common");
  const titleId = useId();
  const detailsId = useId();
  const priorityId = useId();
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [priority, setPriority] = useState<FaultPriority>("this_week");
  const [raised, setRaised] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const ready = title.trim().length >= limits.titleMin;

  function close(next: boolean) {
    onOpenChange(next);
    if (next) return;
    setTitle("");
    setDetails("");
    setPriority("this_week");
    setRaised(null);
    setOutcome(null);
  }

  function submit() {
    if (!room || !ready || pending) return;
    startTransition(async () => {
      const result = await raiseRoomIssue({
        locale,
        unitId: room.unitId,
        title,
        details,
        priority,
      });
      setOutcome(result);
      if (result.status === "done" && result.number !== undefined) {
        setRaised(result.number);
      }
    });
  }

  return (
    <Dialog onOpenChange={close} open={room !== null}>
      <DialogContent className={dialogFrameClassName("small")}>
        <form
          className="grid"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogMasthead
            art="/illustrations/dialogs/wrench.svg"
            eyebrow={t("eyebrow")}
            heading={room?.name ?? ""}
          />
          <DialogBody>
            {raised === null ? (
              <>
                <DialogDescription className="m-0 py-5 text-sm">
                  {t("lead")}
                </DialogDescription>
                <DialogSection
                  labelFor={titleId}
                  tag={{ label: all("dialogTagRequired"), required: true }}
                  title={maintenance("whatIsWrong")}
                >
                  <Input
                    autoComplete="off"
                    autoFocus
                    className={fieldClassName}
                    id={titleId}
                    maxLength={limits.titleMax}
                    minLength={limits.titleMin}
                    name="title"
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={maintenance("whatPlaceholder")}
                    required
                    value={title}
                  />
                </DialogSection>
                <DialogSection
                  labelFor={detailsId}
                  tag={{ label: all("dialogTagOptional"), required: false }}
                  title={maintenance("moreDetails")}
                >
                  <Textarea
                    className={textareaClassName}
                    id={detailsId}
                    maxLength={limits.details}
                    name="details"
                    onChange={(event) => setDetails(event.target.value)}
                    rows={3}
                    value={details}
                  />
                </DialogSection>
                <DialogSection
                  title={maintenance("howUrgent")}
                  titleId={priorityId}
                >
                  <ChoiceGroup
                    labelledBy={priorityId}
                    name="priority"
                    onChange={(value) => setPriority(value as FaultPriority)}
                    options={PRIORITIES.map((value) => ({
                      label: priorities(value),
                      value,
                    }))}
                    value={priority}
                  />
                </DialogSection>
                {fullReportHref !== null && room !== null ? (
                  <p className="m-0 py-4 text-step--1 text-muted-foreground">
                    {t("outOfOrder")}{" "}
                    <Link
                      className="font-medium text-primary-text underline-offset-4 hover:underline"
                      href={`${fullReportHref}${room.unitId}`}
                      prefetch={false}
                    >
                      {t("fullReport")}
                    </Link>
                  </p>
                ) : null}
              </>
            ) : (
              <div className="py-5">
                <DialogNotice icon={Wrench}>
                  {t("raised", { number: raised })}
                </DialogNotice>
                <p className="m-0 mt-3 text-step--1 text-muted-foreground">
                  {maintenance("reference", { number: raised })}
                </p>
              </div>
            )}
            <div aria-live="polite" className="py-5 empty:hidden">
              <DeskFailure
                messages={{ invalid: t("invalid"), refused: t("refused") }}
                outcome={raised === null ? outcome : null}
              />
            </div>
          </DialogBody>
          <DialogActions hint={raised === null && !ready ? t("hint") : null}>
            <CancelButton
              disabled={pending}
              onClick={() => close(false)}
              type="button"
            >
              {common("close")}
            </CancelButton>
            {raised === null ? (
              <ArrowButton disabled={!ready || pending} type="submit">
                {pending ? t("submitting") : t("submit")}
              </ArrowButton>
            ) : (
              <Button onClick={() => close(false)} type="button">
                {t("done")}
              </Button>
            )}
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
