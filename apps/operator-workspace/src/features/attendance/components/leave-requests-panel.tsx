"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import type { StaffLeaveRequest } from "@ranza/attendance";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import { Button, Textarea } from "@ranza/ui";
import type { DeskOutcome } from "../../../server/desk-outcome";
import { decideLeaveRequest } from "../../../server/leave-requests";
import { DeskFailure } from "../../portal-desk/desk-failure";

const NOTE_MAX = 500;

/** A night is a calendar date, so it is read in UTC and never shifted by a viewer's zone. */
function dayOf(night: string, locale: SupportedLocale): string {
  return formatDate(new Date(`${night}T00:00:00Z`), locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });
}

function nightsBetween(from: string, to: string): number {
  const day = 86_400_000;
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / day + 1,
  );
}

function whoOf(request: StaffLeaveRequest, unknown: string): string {
  return request.residentName ?? request.roomName ?? unknown;
}

/**
 * The nights away Residents asked for on the Portal, waiting ones first
 * (RANZ-97). Approving is one press and says on the button's row what it does,
 * because it also records the leave and changes tonight's roll call; declining
 * asks for an optional note first, which the Resident reads.
 *
 * Shown only to somebody who may give leave, and left out entirely when no
 * request is waiting and none was decided lately, so a Property that does not
 * use the Portal for this sees nothing new.
 */
export function LeaveRequestsPanel({
  locale,
  requests,
}: {
  locale: SupportedLocale;
  requests: readonly StaffLeaveRequest[];
}) {
  const t = useTranslations("portalDesk.leave");
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [done, setDone] = useState<"approved" | "declined" | null>(null);
  const [pending, startTransition] = useTransition();

  const waiting = requests.filter((request) => request.status === "requested");
  const decided = requests.filter((request) => request.status !== "requested");
  if (requests.length === 0) return null;

  function decide(requestId: string, decision: "approved" | "declined") {
    startTransition(async () => {
      const result = await decideLeaveRequest({
        locale,
        requestId,
        decision,
        note: decision === "declined" ? note : "",
      });
      setOutcome(result);
      setDone(result.status === "done" ? decision : null);
      if (result.status === "done") {
        setDeclining(null);
        setNote("");
      }
    });
  }

  return (
    <section aria-labelledby="leave-requests-heading" className="grid gap-4">
      <div className="grid gap-1">
        <h3 className="m-0 text-step-1 font-medium" id="leave-requests-heading">
          {t("heading")}
        </h3>
        <p className="m-0 text-step--1 text-muted-foreground">
          {waiting.length === 0
            ? t("waitingNone")
            : t("waiting", { count: waiting.length })}
        </p>
      </div>

      <div aria-live="polite" className="empty:hidden">
        {done === null ? null : (
          <p className="m-0 text-step--1" role="status">
            {done === "approved" ? t("doneApproved") : t("doneDeclined")}
          </p>
        )}
        <DeskFailure messages={{ refused: t("refused") }} outcome={outcome} />
      </div>

      {waiting.length === 0 ? null : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {waiting.map((request) => {
            const who = whoOf(request, t("residentUnknown"));
            return (
              <li
                className="grid gap-3 rounded-lg border p-4"
                key={request.requestId}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="m-0 font-medium">{who}</p>
                  <p className="m-0 text-step--1 text-muted-foreground">
                    {t("range", {
                      from: dayOf(request.fromNight, locale),
                      to: dayOf(request.toNight, locale),
                    })}
                    {" · "}
                    {t("nights", {
                      nights: nightsBetween(request.fromNight, request.toNight),
                    })}
                  </p>
                </div>
                <p className="m-0 whitespace-pre-wrap">{request.reason}</p>

                {declining === request.requestId ? (
                  <div className="grid gap-3">
                    <label className="grid gap-1.5 text-step--1">
                      <span className="text-muted-foreground">
                        {t("declineNote")}
                      </span>
                      <Textarea
                        maxLength={NOTE_MAX}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder={t("declineNotePlaceholder")}
                        rows={3}
                        value={note}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={pending}
                        onClick={() => decide(request.requestId, "declined")}
                        variant="destructive"
                      >
                        {t("declineConfirm")}
                      </Button>
                      <Button
                        disabled={pending}
                        onClick={() => {
                          setDeclining(null);
                          setNote("");
                        }}
                        variant="ghost"
                      >
                        {t("keepWaiting")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      aria-label={t("approveFor", { name: who })}
                      disabled={pending}
                      onClick={() => decide(request.requestId, "approved")}
                    >
                      <Check aria-hidden="true" className="size-4" />
                      {t("approve")}
                    </Button>
                    <Button
                      aria-label={t("declineFor", { name: who })}
                      disabled={pending}
                      onClick={() => {
                        setDeclining(request.requestId);
                        setOutcome(null);
                        setDone(null);
                      }}
                      variant="outline"
                    >
                      <X aria-hidden="true" className="size-4" />
                      {t("decline")}
                    </Button>
                    <span className="text-step--1 text-muted-foreground">
                      {t("approveHint")}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {decided.length === 0 ? null : (
        <details className="grid gap-2">
          <summary className="cursor-pointer text-step--1 text-muted-foreground">
            {t("decidedHeading")} ({decided.length})
          </summary>
          <ul className="m-0 mt-2 grid list-none gap-2 p-0">
            {decided.map((request) => (
              <li
                className="grid gap-0.5 border-b py-2 text-step--1"
                key={request.requestId}
              >
                <p className="m-0">
                  <span className="font-medium">
                    {whoOf(request, t("residentUnknown"))}
                  </span>
                  {" · "}
                  {t("range", {
                    from: dayOf(request.fromNight, locale),
                    to: dayOf(request.toNight, locale),
                  })}
                  {" · "}
                  {request.status === "approved"
                    ? t("approved")
                    : request.status === "declined"
                      ? t("declined")
                      : t("withdrawn")}
                </p>
                {request.decisionNote ? (
                  <p className="m-0 text-muted-foreground">
                    {t("noteBack", { reason: request.decisionNote })}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
