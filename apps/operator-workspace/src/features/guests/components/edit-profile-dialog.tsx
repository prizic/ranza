"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { GuestProfile } from "@ranza/guests";
import type { SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  Checkbox,
  ChoiceGroup,
  Dialog,
  DialogActions,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  Input,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import { saveGuestProfile } from "../../../server/guests";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { GuestOutcomeLine, IDLE_OUTCOME } from "./guest-outcome";

/** Restates `GUEST_REASON` and the preference caps: a value import would pull Prisma into the bundle. */
const REASON = { min: 3, max: 500 };
const MAX_PREFERENCES = 20;

interface PreferenceRow {
  id: number;
  key: string;
  value: string;
}

function rowsOf(profile: GuestProfile): PreferenceRow[] {
  return Object.entries(profile.preferences ?? {}).map(([key, value], id) => ({
    id,
    key,
    value,
  }));
}

/**
 * Editing a Guest's profile (ADR 0071).
 *
 * Controlled by the page, which opens it from the profile header. It sends the
 * whole profile as it stands on screen, so a field the person empties is
 * cleared, and says so before they save. The reason is mandatory and goes to
 * the audit record, which names the fields that changed and never their
 * values.
 */
export function EditProfileDialog({
  locale,
  onOpenChange,
  open,
  profile,
}: {
  locale: SupportedLocale;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  profile: GuestProfile;
}) {
  const t = useTranslations("guests");
  const [gender, setGender] = useState(profile.gender ?? "");
  const [marketing, setMarketing] = useState(profile.marketingConsent);
  const [reason, setReason] = useState("");
  const [rows, setRows] = useState<PreferenceRow[]>(() => rowsOf(profile));
  const [outcome, act, pending] = useActionState(
    saveGuestProfile,
    IDLE_OUTCOME,
  );

  useEffect(() => {
    if (outcome.status === "done") onOpenChange(false);
  }, [outcome, onOpenChange]);

  // A fresh start each time it opens, so a refused edit is not still there
  // when somebody reopens it after reading the profile again.
  useEffect(() => {
    if (!open) return;
    setGender(profile.gender ?? "");
    setMarketing(profile.marketingConsent);
    setReason("");
    setRows(rowsOf(profile));
  }, [open, profile]);

  const reasonLength = [...reason.trim()].length;
  const reasonMissing = reasonLength < REASON.min || reasonLength > REASON.max;
  const genders = [
    { label: t("profile.fields.genders.none"), value: "" },
    { label: t("profile.fields.genders.female"), value: "female" },
    { label: t("profile.fields.genders.male"), value: "male" },
  ] as const;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            art="/illustrations/dialogs/change-role.svg"
            eyebrow={t("profile.editDialog.eyebrow")}
            heading={profile.fullName}
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="guestId" type="hidden" value={profile.guestId} />

          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm text-muted-foreground">
              {t("profile.editDialog.description")}
            </DialogDescription>

            <DialogSection
              labelFor="guest-full-name"
              title={t("profile.fields.fullName")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                defaultValue={profile.fullName}
                id="guest-full-name"
                maxLength={120}
                name="fullName"
                required
              />
            </DialogSection>

            <div className="grid gap-x-4 sm:grid-cols-2">
              <DialogSection
                labelFor="guest-email"
                title={t("profile.fields.email")}
              >
                <Input
                  autoComplete="off"
                  className={fieldClassName}
                  defaultValue={profile.email ?? ""}
                  id="guest-email"
                  maxLength={254}
                  name="email"
                  type="email"
                />
              </DialogSection>
              <DialogSection
                labelFor="guest-phone"
                title={t("profile.fields.phone")}
              >
                <Input
                  autoComplete="off"
                  className={fieldClassName}
                  defaultValue={profile.phone ?? ""}
                  dir="auto"
                  id="guest-phone"
                  maxLength={40}
                  name="phone"
                  type="tel"
                />
              </DialogSection>
            </div>

            <DialogSection title={t("profile.fields.gender")}>
              <ChoiceGroup
                name="gender"
                onChange={setGender}
                options={genders}
                value={gender}
              />
            </DialogSection>

            <DialogSection title={t("profile.fields.preferences")}>
              <div className="grid gap-2">
                {rows.map((row) => (
                  <div
                    className="grid grid-cols-[1fr_1.5fr_auto] items-center gap-2"
                    key={row.id}
                  >
                    <Input
                      aria-label={t("profile.fields.preferenceKey")}
                      className={fieldClassName}
                      maxLength={40}
                      name="preferenceKey"
                      onChange={(event) =>
                        setRows((all) =>
                          all.map((candidate) =>
                            candidate.id === row.id
                              ? { ...candidate, key: event.target.value }
                              : candidate,
                          ),
                        )
                      }
                      value={row.key}
                    />
                    <Input
                      aria-label={t("profile.fields.preferenceValue")}
                      className={fieldClassName}
                      maxLength={200}
                      name="preferenceValue"
                      onChange={(event) =>
                        setRows((all) =>
                          all.map((candidate) =>
                            candidate.id === row.id
                              ? { ...candidate, value: event.target.value }
                              : candidate,
                          ),
                        )
                      }
                      value={row.value}
                    />
                    <Button
                      aria-label={t("profile.fields.removePreference")}
                      onClick={() =>
                        setRows((all) =>
                          all.filter((candidate) => candidate.id !== row.id),
                        )
                      }
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      ×
                    </Button>
                  </div>
                ))}
                {rows.length < MAX_PREFERENCES ? (
                  <div>
                    <Button
                      onClick={() =>
                        setRows((all) => [
                          ...all,
                          {
                            id: Math.max(-1, ...all.map((row) => row.id)) + 1,
                            key: "",
                            value: "",
                          },
                        ])
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {t("profile.fields.addPreference")}
                    </Button>
                  </div>
                ) : null}
              </div>
            </DialogSection>

            <DialogSection
              labelFor="guest-accessibility"
              title={t("profile.fields.accessibility")}
            >
              <Textarea
                className={textareaClassName}
                defaultValue={profile.accessibilityNotes ?? ""}
                id="guest-accessibility"
                maxLength={1000}
                name="accessibilityNotes"
                rows={2}
              />
            </DialogSection>

            <label className="flex items-center gap-3 py-4 text-sm">
              <Checkbox
                checked={marketing}
                onCheckedChange={(next) => setMarketing(next === true)}
              />
              {marketing ? (
                <input name="marketingConsent" type="hidden" value="on" />
              ) : null}
              {t("profile.fields.marketing")}
            </label>

            <DialogSection
              hint={t("profile.editDialog.reasonHint")}
              labelFor="guest-edit-reason"
              title={t("profile.editDialog.reason")}
            >
              <Textarea
                className={textareaClassName}
                id="guest-edit-reason"
                maxLength={REASON.max}
                name="reason"
                onChange={(event) => setReason(event.target.value)}
                rows={2}
                value={reason}
              />
            </DialogSection>

            <div aria-live="polite" className="py-4 empty:hidden">
              <GuestOutcomeLine outcome={outcome} />
            </div>
          </DialogBody>

          <DialogActions hint={null}>
            <DialogClose asChild>
              <CancelButton type="button">
                {t("profile.editDialog.cancel")}
              </CancelButton>
            </DialogClose>
            <ArrowButton disabled={pending || reasonMissing} type="submit">
              {pending
                ? t("profile.editDialog.saving")
                : t("profile.editDialog.save")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
