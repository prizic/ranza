"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { GuestNote, GuestNoteVisibility } from "@ranza/guests";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import { Button, ChoiceGroup, Textarea, textareaClassName } from "@ranza/ui";
import { addGuestNote } from "../../../server/guests";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { GuestOutcomeLine, IDLE_OUTCOME } from "./guest-outcome";

/** Restates `GUEST_NOTE`: a value import would pull Prisma into the bundle. */
const NOTE_MAX = 2000;

/**
 * What the desk has written about a Guest, and the form to add to it.
 *
 * Notes are append-only: the database offers no update or delete, so neither
 * is offered here. Which notes appear is the policy's answer for the viewer's
 * role, and which visibilities the form offers is the viewer's permissions
 * read once by the page; the insert policy asks again.
 */
export function NotesPanel({
  guestId,
  locale,
  notes,
  propertyId,
  timeZone,
  visibilities,
  writable,
}: {
  guestId: string;
  locale: SupportedLocale;
  notes: readonly GuestNote[];
  propertyId: string;
  timeZone: string;
  visibilities: readonly GuestNoteVisibility[];
  writable: boolean;
}) {
  const t = useTranslations("guests");
  const [visibility, setVisibility] = useState<string>(visibilities[0] ?? "");
  const [body, setBody] = useState("");
  const [outcome, act, pending] = useActionState(addGuestNote, IDLE_OUTCOME);
  const done = useRef(outcome);

  useEffect(() => {
    if (outcome !== done.current && outcome.status === "done") setBody("");
    done.current = outcome;
  }, [outcome]);

  return (
    <div className="grid gap-6">
      {writable && visibilities.length > 0 ? (
        <form className="grid gap-3" onSubmit={submitWithoutReset(act)}>
          <input name="locale" type="hidden" value={locale} />
          <input name="guestId" type="hidden" value={guestId} />
          <input name="propertyId" type="hidden" value={propertyId} />
          <label className="grid gap-1.5 text-step--1">
            <span className="font-medium">{t("notes.body")}</span>
            <Textarea
              className={textareaClassName}
              maxLength={NOTE_MAX}
              name="body"
              onChange={(event) => setBody(event.target.value)}
              placeholder={t("notes.bodyPlaceholder")}
              rows={3}
              value={body}
            />
          </label>
          <div className="grid gap-1.5 text-step--1">
            <span className="font-medium" id="note-visibility">
              {t("notes.visibilityLabel")}
            </span>
            <ChoiceGroup
              labelledBy="note-visibility"
              name="visibility"
              onChange={setVisibility}
              options={visibilities.map((value) => ({
                label: t(`notes.visibility.${value}`),
                value,
              }))}
              value={visibility}
            />
            <span className="text-muted-foreground">
              {t("notes.visibilityHint")}
            </span>
          </div>
          <div aria-live="polite" className="empty:hidden">
            <GuestOutcomeLine outcome={outcome} />
          </div>
          <div>
            <Button
              disabled={pending || body.trim() === "" || visibility === ""}
              type="submit"
            >
              {pending ? t("notes.adding") : t("notes.add")}
            </Button>
          </div>
        </form>
      ) : (
        <p className="m-0 text-step--1 text-muted-foreground">
          {t("notes.noWriter")}
        </p>
      )}

      {notes.length === 0 ? (
        <p className="m-0 text-muted-foreground">{t("notes.empty")}</p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {notes.map((note) => (
            <li className="grid gap-1 rounded-lg border p-4" key={note.noteId}>
              <p className="m-0 text-step--1 text-muted-foreground">
                {t(`notes.visibility.${note.visibility}`)} ·{" "}
                {t("notes.by", {
                  who: note.authorLabel,
                  date: formatDate(new Date(note.createdAt), locale, {
                    timeZone,
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                })}
              </p>
              <p className="m-0 whitespace-pre-wrap text-sm" dir="auto">
                {note.removed ? t("notes.removed") : note.body}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
