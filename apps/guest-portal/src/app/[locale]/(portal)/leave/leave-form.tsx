"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label, Textarea } from "@ranza/ui";
import { addDays, nightsBetween } from "../../../../lib/format";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { requestLeave } from "../../../../server/self-service-actions";
import { FIELD, LABEL, SUBMIT } from "../../form-classes";

/** The most nights one request may ask for (`attendance_leave_requests_nights_check`). */
const MOST_NIGHTS = 31;

/**
 * Ask for nights away.
 *
 * The first night starts as the earliest the database would take and the last
 * starts as the same night, so the commonest request — tonight, or one night —
 * is a reason and one tap. The dates cannot be pointed outside what the database
 * accepts: not before the Stay or the Property's today, not after the night
 * before departure, never more than 31 nights. The database still decides — a
 * night already granted is refused as `nights` — and the form says why in words.
 *
 * What was typed stays when the request is refused.
 */
export function LeaveForm({
  earliest,
  lastNight,
  locale,
  reasonMax,
  reasonMin,
  stayId,
}: {
  /** The first night that may be asked for: the Property's today, or the Stay's first night. */
  earliest: string;
  /** The last night of the Stay that may be asked for, or null when it has no end. */
  lastNight: string | null;
  locale: string;
  reasonMax: number;
  reasonMin: number;
  stayId: string;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction("leave_request.created");
  const [from, setFrom] = useState(earliest);
  const [to, setTo] = useState(earliest);
  const [reason, setReason] = useState("");

  const open = lastNight === null || earliest <= lastNight;
  if (!open) {
    return (
      <p className="max-w-prose text-muted-foreground">
        {t("leave.noNightsLeft")}
      </p>
    );
  }

  const latestTo = [addDays(from, MOST_NIGHTS - 1), lastNight]
    .filter((day): day is string => day !== null)
    .sort()[0];
  const nights = to >= from ? nightsBetween(from, to) : 0;

  function changeFrom(next: string): void {
    setFrom(next);
    if (to < next) setTo(next);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    run(
      () =>
        requestLeave(locale, stayId, { fromNight: from, toNight: to, reason }),
      () => {
        setFrom(earliest);
        setTo(earliest);
        setReason("");
      },
    );
  }

  return (
    <form className="grid max-w-xl gap-5" onSubmit={submit}>
      <div className="grid grid-cols-2 gap-4">
        <div className="grid content-start gap-2">
          <Label className={LABEL} htmlFor="leave-from">
            {t("leave.fromLabel")}
          </Label>
          <Input
            className={FIELD}
            id="leave-from"
            max={lastNight ?? undefined}
            min={earliest}
            name="fromNight"
            onChange={(event) => changeFrom(event.target.value)}
            required
            type="date"
            value={from}
          />
        </div>
        <div className="grid content-start gap-2">
          <Label className={LABEL} htmlFor="leave-to">
            {t("leave.toLabel")}
          </Label>
          <Input
            className={FIELD}
            id="leave-to"
            max={latestTo}
            min={from}
            name="toNight"
            onChange={(event) => setTo(event.target.value)}
            required
            type="date"
            value={to}
          />
        </div>
      </div>
      {nights > 0 ? (
        <p className="-mt-2 text-step--1 text-muted-foreground">
          {t("leave.nights", { count: nights })}
        </p>
      ) : null}

      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="leave-reason">
          {t("leave.reasonLabel")}
        </Label>
        <Textarea
          aria-describedby="leave-reason-hint"
          className="min-h-24 rounded-md bg-card px-4 py-3 text-base shadow-none md:text-[15px]"
          id="leave-reason"
          maxLength={reasonMax}
          minLength={reasonMin}
          name="reason"
          onChange={(event) => setReason(event.target.value)}
          required
          value={reason}
        />
        <p
          className="text-step--1 text-muted-foreground"
          id="leave-reason-hint"
        >
          {t("leave.reasonHint")}
        </p>
      </div>

      <Button className={SUBMIT} disabled={pending} type="submit">
        {pending ? t("leave.submitting") : t("leave.submit")}
      </Button>

      <div aria-live="polite" role="status">
        {outcome?.status === "done" ? (
          <p className="text-step-0 font-medium">{t("leave.sent")}</p>
        ) : null}
      </div>
      {outcome && outcome.status !== "done" ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </form>
  );
}
