"use client";

import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Megaphone } from "lucide-react";
import type { NoticeSeverity, StaffAnnouncement } from "@ranza/guest-services";
import {
  calendarDay,
  formatDate,
  isolate,
  type SupportedLocale,
} from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  Checkbox,
  ChoiceGroup,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  EmptyState,
  Input,
  Label,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import type { DeskOutcome } from "../../../server/desk-outcome";
import { endNotice, publishNotice } from "../../../server/notices";
import { DeskFailure } from "../../portal-desk/desk-failure";

const SEVERITIES: readonly NoticeSeverity[] = ["info", "important", "urgent"];

// Restated from `ANNOUNCEMENT_TITLE` and `ANNOUNCEMENT_BODY` in
// `@ranza/guest-services`: that entry point carries the database client.
const TITLE = { min: 3, max: 120 };
const BODY = { min: 1, max: 2000 };

type Say = ReturnType<typeof useTranslations<"portalDesk.notices">>;

/** The notice's own wording of what the server refused, by the field it named. */
function invalidMessages(t: Say, outcome: DeskOutcome | null) {
  if (outcome?.status !== "invalid") return {};
  switch (outcome.field) {
    case "expiresAt":
      return { invalid: t("invalidExpiresAt") };
    case "title":
      return { invalid: t("tooLong", { label: t("titleLabel") }) };
    case "body":
      return { invalid: t("tooLong", { label: t("bodyLabel") }) };
    default:
      return {};
  }
}

/**
 * The notices a Property has put in front of its Residents (RANZ-97): what is
 * running, how many Residents answered the ones that ask, and what ended in
 * the last thirty days.
 *
 * A notice is never rewritten, so there is no edit: one that is wrong is ended
 * and a new one published. Ending asks once, in a dialog that says what it does,
 * because Residents stop seeing it at once and it cannot be started again.
 */
export function NoticesPanel({
  announcements,
  locale,
  mayPublish,
  propertyId,
  timeZone,
}: {
  announcements: readonly StaffAnnouncement[];
  locale: SupportedLocale;
  mayPublish: boolean;
  propertyId: string;
  timeZone: string;
}) {
  const t = useTranslations("portalDesk.notices");
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const running = announcements.filter((notice) => notice.active);
  const ended = announcements.filter((notice) => !notice.active);

  const publishButton = mayPublish ? (
    <Button onClick={() => setPublishing(true)}>
      <Megaphone aria-hidden="true" className="size-4" />
      {t("publish")}
    </Button>
  ) : null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid max-w-prose gap-1">
          <h2 className="text-step-1 font-normal">{t("heading")}</h2>
          <p className="m-0 text-muted-foreground">{t("lead")}</p>
        </div>
        {announcements.length === 0 ? null : publishButton}
      </div>

      {mayPublish ? null : (
        <p className="text-step--1 text-muted-foreground">{t("readOnly")}</p>
      )}

      <p
        aria-live="polite"
        className="min-h-5 text-step--1 text-success empty:hidden"
      >
        {message}
      </p>

      {announcements.length === 0 ? (
        <EmptyState
          action={publishButton}
          description={mayPublish ? t("emptyManage") : t("emptyRead")}
          title={t("emptyTitle")}
        />
      ) : (
        <>
          <section aria-labelledby="notices-running" className="grid gap-3">
            <h3 className="text-step-0 font-semibold" id="notices-running">
              {t("running")}
            </h3>
            {running.length === 0 ? (
              <p className="m-0 text-muted-foreground">{t("emptyTitle")}</p>
            ) : (
              <NoticeList
                locale={locale}
                mayEnd={mayPublish}
                notices={running}
                onEnded={() => setMessage(t("endedNow"))}
                timeZone={timeZone}
              />
            )}
          </section>
          {ended.length === 0 ? null : (
            <section aria-labelledby="notices-ended" className="grid gap-3">
              <h3 className="text-step-0 font-semibold" id="notices-ended">
                {t("ended")}
              </h3>
              <NoticeList
                locale={locale}
                mayEnd={false}
                notices={ended}
                onEnded={() => undefined}
                timeZone={timeZone}
              />
            </section>
          )}
        </>
      )}

      {mayPublish ? (
        <PublishDialog
          locale={locale}
          onOpenChange={setPublishing}
          onPublished={() => setMessage(t("published"))}
          open={publishing}
          propertyId={propertyId}
          timeZone={timeZone}
        />
      ) : null}
    </div>
  );
}

function NoticeList({
  locale,
  mayEnd,
  notices,
  onEnded,
  timeZone,
}: {
  locale: SupportedLocale;
  mayEnd: boolean;
  notices: readonly StaffAnnouncement[];
  onEnded: () => void;
  timeZone: string;
}) {
  return (
    <ul className="overflow-hidden rounded-2xl border bg-card">
      {notices.map((notice) => (
        <NoticeRow
          key={notice.announcementId}
          locale={locale}
          mayEnd={mayEnd}
          notice={notice}
          onEnded={onEnded}
          timeZone={timeZone}
        />
      ))}
    </ul>
  );
}

function NoticeRow({
  locale,
  mayEnd,
  notice,
  onEnded,
  timeZone,
}: {
  locale: SupportedLocale;
  mayEnd: boolean;
  notice: StaffAnnouncement;
  onEnded: () => void;
  timeZone: string;
}) {
  const t = useTranslations("portalDesk.notices");
  const [ending, setEnding] = useState(false);
  const day = (iso: string) =>
    formatDate(new Date(iso), locale, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone,
    });
  const when = notice.active
    ? notice.expiresAt
      ? t("runsUntil", { date: day(notice.expiresAt) })
      : t("runsUntilEnded")
    : t("endedOn", { date: day(notice.expiresAt ?? notice.publishedAt) });
  // Those who answered may include Residents who have since left, so the
  // denominator is never smaller than the numerator.
  const answered = notice.active
    ? t("answered", {
        n: notice.acknowledged,
        of: Math.max(notice.audience, notice.acknowledged),
      })
    : t("answeredEnded", { n: notice.acknowledged });

  return (
    <li className="grid gap-2 border-b px-4 py-3.5 last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid min-w-0 gap-0.5">
          <p className="m-0 font-medium">
            <span
              className={
                notice.severity === "urgent"
                  ? "text-destructive"
                  : "text-muted-foreground"
              }
            >
              {t(`severities.${notice.severity}`)}
            </span>
            {" · "}
            {isolate(notice.title)}
          </p>
          <p className="m-0 line-clamp-3 text-sm whitespace-pre-wrap text-muted-foreground">
            {notice.body}
          </p>
        </div>
        {mayEnd && notice.active ? (
          <Button
            aria-label={t("endActionFor", { name: notice.title })}
            onClick={() => setEnding(true)}
            size="sm"
            variant="ghost"
          >
            {t("endAction")}
          </Button>
        ) : null}
      </div>
      <p className="m-0 text-step--1 text-muted-foreground">
        {t("publishedOn", { date: day(notice.publishedAt) })} · {when} ·{" "}
        {notice.requiresAcknowledgment ? answered : t("noAnswerAsked")}
      </p>
      {ending ? (
        <EndDialog
          announcementId={notice.announcementId}
          locale={locale}
          onDone={onEnded}
          onOpenChange={setEnding}
          title={notice.title}
        />
      ) : null}
    </li>
  );
}

function EndDialog({
  announcementId,
  locale,
  onDone,
  onOpenChange,
  title,
}: {
  announcementId: string;
  locale: SupportedLocale;
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
  title: string;
}) {
  const t = useTranslations("portalDesk.notices");
  const common = useTranslations("portalDesk.common");
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await endNotice({ locale, announcementId });
      setOutcome(result);
      if (result.status === "done") {
        onDone();
        onOpenChange(false);
      }
    });
  }

  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent className={dialogFrameClassName("small")}>
        <DialogMasthead
          art="/illustrations/dialogs/bell.svg"
          eyebrow={t("endEyebrow")}
          heading={title}
        />
        <DialogBody>
          <DialogDescription className="m-0 py-5 text-sm">
            {t("endConsequence")}
          </DialogDescription>
          <div aria-live="polite" className="py-5 empty:hidden">
            <DeskFailure outcome={outcome} />
          </div>
        </DialogBody>
        <DialogActions>
          <CancelButton
            disabled={pending}
            onClick={() => onOpenChange(false)}
            type="button"
          >
            {common("keep")}
          </CancelButton>
          <ArrowButton
            disabled={pending}
            onClick={confirm}
            tone="danger"
            type="button"
          >
            {t("endConfirm")}
          </ArrowButton>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

function PublishDialog({
  locale,
  onOpenChange,
  onPublished,
  open,
  propertyId,
  timeZone,
}: {
  locale: SupportedLocale;
  onOpenChange: (open: boolean) => void;
  onPublished: () => void;
  open: boolean;
  propertyId: string;
  timeZone: string;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={dialogFrameClassName("medium")}>
        <PublishForm
          locale={locale}
          onDone={() => {
            onPublished();
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
          propertyId={propertyId}
          timeZone={timeZone}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Lives inside the dialog's content, which is unmounted when it closes, so
 * every opening starts empty and a refusal from the last try is never shown
 * before the next.
 */
function PublishForm({
  locale,
  onCancel,
  onDone,
  propertyId,
  timeZone,
}: {
  locale: SupportedLocale;
  onCancel: () => void;
  onDone: () => void;
  propertyId: string;
  timeZone: string;
}) {
  const t = useTranslations("portalDesk.notices");
  const common = useTranslations("portalDesk.common");
  const all = useTranslations();
  const severityId = useId();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [severity, setSeverity] = useState<NoticeSeverity>("info");
  const [asksAnswer, setAsksAnswer] = useState(false);
  const [endsOn, setEndsOn] = useState("");
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const titleLength = [...title.trim()].length;
  const bodyLength = [...body.trim()].length;
  const ready =
    titleLength >= TITLE.min &&
    titleLength <= TITLE.max &&
    bodyLength >= BODY.min &&
    bodyLength <= BODY.max;
  const urgent = severity === "urgent";

  function submit() {
    if (!ready || pending) return;
    startTransition(async () => {
      const result = await publishNotice({
        locale,
        propertyId,
        title,
        body,
        severity,
        requiresAcknowledgment: urgent || asksAnswer,
        endsOn: endsOn === "" ? null : endsOn,
      });
      setOutcome(result);
      if (result.status === "done") onDone();
    });
  }

  return (
    <form
      className="grid"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogMasthead
        art="/illustrations/dialogs/bell.svg"
        eyebrow={t("eyebrow")}
        heading={t("dialogHeading")}
        large
      />
      <DialogBody>
        <DialogSection
          labelFor="notice-title"
          tag={{ label: all("dialogTagRequired"), required: true }}
          title={t("titleLabel")}
        >
          <Input
            autoFocus
            className={fieldClassName}
            id="notice-title"
            maxLength={TITLE.max}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("titlePlaceholder")}
            required
            value={title}
          />
        </DialogSection>
        <DialogSection
          labelFor="notice-body"
          tag={{ label: all("dialogTagRequired"), required: true }}
          title={t("bodyLabel")}
        >
          <Textarea
            className={textareaClassName}
            id="notice-body"
            maxLength={BODY.max}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t("bodyPlaceholder")}
            required
            rows={4}
            value={body}
          />
        </DialogSection>
        <DialogSection title={t("severity")} titleId={severityId}>
          <ChoiceGroup
            labelledBy={severityId}
            name="severity"
            onChange={(value) => setSeverity(value as NoticeSeverity)}
            options={SEVERITIES.map((value) => ({
              label: t(`severities.${value}`),
              value,
            }))}
            value={severity}
          />
          <div className="mt-4 flex items-center gap-2">
            <Checkbox
              checked={urgent || asksAnswer}
              disabled={urgent}
              id="notice-ack"
              onCheckedChange={(value) => setAsksAnswer(value === true)}
            />
            <Label htmlFor="notice-ack">{t("askAnswer")}</Label>
          </div>
          {urgent ? (
            <p className="m-0 mt-1.5 text-step--1 text-muted-foreground">
              {t("askAnswerForced")}
            </p>
          ) : null}
        </DialogSection>
        <DialogSection
          hint={t("endsOnHint")}
          labelFor="notice-ends"
          tag={{ label: all("dialogTagOptional"), required: false }}
          title={t("endsOn")}
        >
          <Input
            aria-describedby="notice-ends-hint"
            className={fieldClassName}
            id="notice-ends"
            min={calendarDay(timeZone)}
            onChange={(event) => setEndsOn(event.target.value)}
            type="date"
            value={endsOn}
          />
        </DialogSection>
        <div aria-live="polite" className="py-5 empty:hidden">
          <DeskFailure
            messages={invalidMessages(t, outcome)}
            outcome={outcome}
          />
        </div>
      </DialogBody>
      <DialogActions hint={ready ? null : t("hintMissing")}>
        <CancelButton disabled={pending} onClick={onCancel} type="button">
          {common("close")}
        </CancelButton>
        <ArrowButton disabled={!ready || pending} type="submit">
          {pending ? t("submitting") : t("submit")}
        </ArrowButton>
      </DialogActions>
    </form>
  );
}
