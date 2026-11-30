"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Wrench } from "lucide-react";
import type {
  ServiceRequestItem,
  ServiceRequestUnit,
} from "@ranza/guest-services";
import {
  ArrowButton,
  Button,
  CancelButton,
  ChoiceGroup,
  Combobox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  dialogFrameClassName,
} from "@ranza/ui";
import { usePickerLabels } from "../../../lib/picker-labels";
import type { DeskOutcome } from "../../../server/desk-outcome";
import { escalateServiceRequest } from "../../../server/work-order-raising";
import { DeskFailure } from "../../portal-desk/desk-failure";

const PRIORITIES = ["urgent", "this_week", "can_wait"] as const;
type WorkPriority = (typeof PRIORITIES)[number];

/** What a guest request's urgency suggests, so the usual raise is one press. */
function suggestedPriority(request: ServiceRequestItem): WorkPriority {
  return request.priority === "urgent" ? "urgent" : "this_week";
}

export interface EscalationAccess {
  /** The rooms a request can be about, for one that names none. */
  units: readonly ServiceRequestUnit[];
  /** The maintenance board at this Property, up to `&request=`; null where the viewer cannot open it. */
  boardHref: string | null;
}

/**
 * Raises one guest request to a work order on the maintenance board, from the
 * row it is on (MT-DEF-12).
 *
 * The dialog opens prefilled from the row: the priority follows the request's
 * urgency, and the room is asked only for a request that names none. It does not
 * close on success. It says which work order it made and links to it, because
 * the next thing anybody does is look for it. A request that was already raised
 * is not known beforehand, so the second press says so instead.
 */
export function EscalateAction({
  access,
  locale,
  request,
}: {
  access: EscalationAccess;
  locale: string;
  request: ServiceRequestItem;
}) {
  const t = useTranslations("portalDesk.escalate");
  const maintenance = useTranslations("maintenance");
  const all = useTranslations();
  const common = useTranslations("portalDesk.common");
  const roomLabels = usePickerLabels(t("roomPlaceholder"));
  const priorityId = useId();
  const roomId = useId();
  const [open, setOpen] = useState(false);
  const [priority, setPriority] = useState<WorkPriority>(
    suggestedPriority(request),
  );
  const [unitId, setUnitId] = useState("");
  const [raised, setRaised] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const asksRoom =
    request.accommodationUnitId === null || outcome?.status === "needsRoom";
  const ready = !asksRoom || unitId !== "";

  function submit() {
    if (!ready || pending) return;
    startTransition(async () => {
      const result = await escalateServiceRequest({
        locale,
        serviceRequestId: request.id,
        priority,
        unitId: asksRoom ? unitId : null,
      });
      setOutcome(result);
      if (result.status === "done" && result.number !== undefined) {
        setRaised(result.number);
      }
    });
  }

  const boardLink =
    raised !== null && access.boardHref !== null
      ? `${access.boardHref}&request=${raised}`
      : null;

  return (
    <>
      {raised !== null && !open ? (
        boardLink ? (
          <Link
            className="inline-flex h-8 items-center gap-1 text-xs font-medium text-primary-text underline-offset-4 hover:underline"
            href={boardLink}
            prefetch={false}
          >
            <Wrench aria-hidden="true" className="size-3.5" />
            {t("raisedRow", { number: raised })}
          </Link>
        ) : (
          <span className="inline-flex h-8 items-center gap-1 text-xs text-muted-foreground">
            <Wrench aria-hidden="true" className="size-3.5" />
            {t("raisedRow", { number: raised })}
          </span>
        )
      ) : (
        <Button
          aria-label={t("actionFor", { number: request.number })}
          className="h-8 gap-1 text-xs"
          onClick={() => setOpen(true)}
          size="sm"
          variant="outline"
        >
          <Wrench aria-hidden="true" className="size-3.5" />
          {t("action")}
        </Button>
      )}
      <Dialog onOpenChange={setOpen} open={open}>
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
              heading={`#${request.number} · ${request.title}`}
            />
            <DialogBody>
              <DialogDescription className="m-0 py-5 text-sm">
                {t("lead")}
              </DialogDescription>
              {raised === null ? (
                <>
                  <DialogSection title={t("priority")} titleId={priorityId}>
                    <ChoiceGroup
                      labelledBy={priorityId}
                      name="priority"
                      onChange={(value) => setPriority(value as WorkPriority)}
                      options={PRIORITIES.map((value) => ({
                        label: t(`priorities.${value}`),
                        value,
                      }))}
                      value={priority}
                    />
                  </DialogSection>
                  {asksRoom ? (
                    <DialogSection
                      hint={t("roomHint")}
                      labelFor={roomId}
                      tag={{ label: all("dialogTagRequired"), required: true }}
                      title={t("room")}
                    >
                      <Combobox
                        id={roomId}
                        labels={roomLabels}
                        onValueChange={setUnitId}
                        options={access.units.map((unit) => ({
                          value: unit.unitId,
                          label: unit.name,
                          ...(unit.occupant
                            ? { description: unit.occupant }
                            : {}),
                        }))}
                        required
                        value={unitId}
                      />
                    </DialogSection>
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
                  messages={{
                    unavailable: t("unavailable"),
                    needsRoom: t("needsRoom"),
                  }}
                  outcome={raised === null ? outcome : null}
                />
              </div>
            </DialogBody>
            <DialogActions
              hint={raised === null && !ready ? t("hintRoom") : null}
            >
              <CancelButton
                disabled={pending}
                onClick={() => setOpen(false)}
                type="button"
              >
                {common("close")}
              </CancelButton>
              {raised === null ? (
                <ArrowButton disabled={!ready || pending} type="submit">
                  {pending ? t("submitting") : t("submit")}
                </ArrowButton>
              ) : boardLink ? (
                <Button asChild>
                  <Link href={boardLink} prefetch={false}>
                    {t("openBoard")}
                  </Link>
                </Button>
              ) : null}
            </DialogActions>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
