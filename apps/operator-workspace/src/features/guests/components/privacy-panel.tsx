"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { GuestHistory, GuestPrivacy } from "@ranza/guests";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import { Button, Textarea, textareaClassName } from "@ranza/ui";
import {
  anonymizeGuest,
  setGuestConsent,
  setGuestLegalHold,
} from "../../../server/guests";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { GuestOutcomeLine, IDLE_OUTCOME } from "./guest-outcome";

type Blocker = "legal_hold" | "upcoming" | "in_house" | "open_folio";

/** What the page can already see that stops an erasure; the database still decides. */
function blockersOf(privacy: GuestPrivacy, history: GuestHistory): Blocker[] {
  const blockers: Blocker[] = [];
  if (privacy.legalHold) blockers.push("legal_hold");
  if (
    history.bookings.some((booking) =>
      ["requested", "confirmed", "checked_in"].includes(booking.status),
    )
  ) {
    blockers.push("upcoming");
  }
  if (history.bookings.some((booking) => booking.stayStatus === "in_house")) {
    blockers.push("in_house");
  }
  if (
    history.folios?.some(
      (folio) => folio.status === "open" || folio.balanceMinor !== 0,
    )
  ) {
    blockers.push("open_folio");
  }
  return blockers;
}

/**
 * Where a Guest stands under KVKK, and the three things a privacy manager does
 * about it: record consent or its withdrawal, place or release a legal hold,
 * and erase what identifies them. Each is its own form with its own reason,
 * because each is its own audited act.
 */
export function PrivacyPanel({
  guestId,
  consentLogHref,
  history,
  locale,
  privacy,
}: {
  /** Where this Guest's consent log is read, for a viewer who may read it. */
  consentLogHref: string | null;
  guestId: string;
  history: GuestHistory;
  locale: SupportedLocale;
  privacy: GuestPrivacy;
}) {
  const t = useTranslations("guests");
  const anonymized = privacy.anonymizedAt !== null;
  const date = (instant: string) =>
    formatDate(new Date(instant), locale, { timeZone: "UTC" });

  return (
    <div className="grid gap-8">
      <ConsentForm
        consentLogHref={anonymized ? null : consentLogHref}
        date={
          privacy.consentRecordedAt ? date(privacy.consentRecordedAt) : null
        }
        disabled={anonymized}
        guestId={guestId}
        locale={locale}
        marketingConsent={privacy.marketingConsent}
      />
      <LegalHoldForm
        disabled={anonymized}
        guestId={guestId}
        legalHold={privacy.legalHold}
        legalHoldReason={privacy.legalHoldReason}
        locale={locale}
      />
      {anonymized ? (
        <p className="m-0 text-sm text-muted-foreground">
          {t("privacy.anonymize.already", {
            date: date(privacy.anonymizedAt as string),
          })}
        </p>
      ) : (
        <AnonymizeForm
          blockers={blockersOf(privacy, history)}
          guestId={guestId}
          locale={locale}
        />
      )}
    </div>
  );
}

function ReasonField({
  id,
  onChange,
  value,
}: {
  id: string;
  onChange: (value: string) => void;
  value: string;
}) {
  const t = useTranslations("guests");
  return (
    <label className="grid gap-1.5 text-step--1" htmlFor={id}>
      <span className="font-medium">{t("privacy.reason")}</span>
      <Textarea
        className={textareaClassName}
        id={id}
        maxLength={500}
        name="reason"
        onChange={(event) => onChange(event.target.value)}
        rows={2}
        value={value}
      />
      <span className="text-muted-foreground">{t("privacy.reasonHint")}</span>
    </label>
  );
}

function validReason(reason: string): boolean {
  const length = [...reason.trim()].length;
  return length >= 3 && length <= 500;
}

function ConsentForm({
  consentLogHref,
  date,
  disabled,
  guestId,
  locale,
  marketingConsent,
}: {
  consentLogHref: string | null;
  date: string | null;
  disabled: boolean;
  guestId: string;
  locale: SupportedLocale;
  marketingConsent: boolean;
}) {
  const t = useTranslations("guests");
  const [reason, setReason] = useState("");
  const [outcome, act, pending] = useActionState(setGuestConsent, IDLE_OUTCOME);
  return (
    <form className="grid gap-3" onSubmit={submitWithoutReset(act)}>
      <input name="locale" type="hidden" value={locale} />
      <input name="guestId" type="hidden" value={guestId} />
      <input name="consent" type="hidden" value={String(!marketingConsent)} />
      <h3 className="m-0 text-step-0 font-medium">
        {t("privacy.consent.title")}
      </h3>
      <p className="m-0 text-sm">
        {marketingConsent ? t("privacy.consent.on") : t("privacy.consent.off")}
        {date ? ` ${t("privacy.consent.recorded", { date })}` : ""}
      </p>
      {consentLogHref ? (
        <p className="m-0 text-sm text-muted-foreground">
          {t("privacy.consent.logNote")}{" "}
          <Link
            className="underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            href={consentLogHref}
            prefetch={false}
          >
            {t("privacy.consent.logLink")}
          </Link>
        </p>
      ) : null}
      {disabled ? null : (
        <>
          <ReasonField
            id="consent-reason"
            onChange={setReason}
            value={reason}
          />
          <div aria-live="polite" className="empty:hidden">
            <GuestOutcomeLine outcome={outcome} />
          </div>
          <div>
            <Button
              disabled={pending || !validReason(reason)}
              type="submit"
              variant="outline"
            >
              {marketingConsent
                ? t("privacy.consent.withdraw")
                : t("privacy.consent.grant")}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

function LegalHoldForm({
  disabled,
  guestId,
  legalHold,
  legalHoldReason,
  locale,
}: {
  disabled: boolean;
  guestId: string;
  legalHold: boolean;
  legalHoldReason: string | null;
  locale: SupportedLocale;
}) {
  const t = useTranslations("guests");
  const [reason, setReason] = useState("");
  const [outcome, act, pending] = useActionState(
    setGuestLegalHold,
    IDLE_OUTCOME,
  );
  return (
    <form className="grid gap-3" onSubmit={submitWithoutReset(act)}>
      <input name="locale" type="hidden" value={locale} />
      <input name="guestId" type="hidden" value={guestId} />
      <input name="hold" type="hidden" value={String(!legalHold)} />
      <h3 className="m-0 text-step-0 font-medium">{t("privacy.hold.title")}</h3>
      <p className="m-0 text-sm">
        {legalHold ? t("privacy.hold.on") : t("privacy.hold.off")}
        {legalHold && legalHoldReason
          ? ` ${t("privacy.hold.reasonOn", { reason: legalHoldReason })}`
          : ""}
      </p>
      {disabled ? null : (
        <>
          <ReasonField id="hold-reason" onChange={setReason} value={reason} />
          <div aria-live="polite" className="empty:hidden">
            <GuestOutcomeLine outcome={outcome} />
          </div>
          <div>
            <Button
              disabled={pending || !validReason(reason)}
              type="submit"
              variant="outline"
            >
              {legalHold ? t("privacy.hold.release") : t("privacy.hold.set")}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

function AnonymizeForm({
  blockers,
  guestId,
  locale,
}: {
  blockers: readonly Blocker[];
  guestId: string;
  locale: SupportedLocale;
}) {
  const t = useTranslations("guests");
  const [reason, setReason] = useState("");
  const [understood, setUnderstood] = useState(false);
  const [outcome, act, pending] = useActionState(anonymizeGuest, IDLE_OUTCOME);
  const blocked = blockers.length > 0;
  return (
    <form className="grid gap-3" onSubmit={submitWithoutReset(act)}>
      <input name="locale" type="hidden" value={locale} />
      <input name="guestId" type="hidden" value={guestId} />
      <h3 className="m-0 text-step-0 font-medium">
        {t("privacy.anonymize.title")}
      </h3>
      <p className="m-0 text-sm text-muted-foreground">
        {t("privacy.anonymize.intro")}
      </p>
      {blocked ? (
        <div className="grid gap-1.5 rounded-lg border p-4 text-sm" role="note">
          <p className="m-0 font-medium">
            {t("privacy.anonymize.blockersHeading")}
          </p>
          <ul className="m-0 grid gap-1 ps-5">
            {blockers.map((blocker) => (
              <li key={blocker}>
                {t(`privacy.anonymize.blockers.${blocker}`)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ReasonField id="anonymize-reason" onChange={setReason} value={reason} />
      <label className="flex items-center gap-3 text-sm">
        <input
          checked={understood}
          className="size-4"
          name="understood"
          onChange={(event) => setUnderstood(event.target.checked)}
          type="checkbox"
        />
        {t("privacy.anonymize.understood")}
      </label>
      <div aria-live="polite" className="empty:hidden">
        <GuestOutcomeLine outcome={outcome} />
      </div>
      <div>
        <Button
          disabled={pending || blocked || !understood || !validReason(reason)}
          type="submit"
          variant="destructive"
        >
          {pending
            ? t("privacy.anonymize.saving")
            : t("privacy.anonymize.submit")}
        </Button>
      </div>
    </form>
  );
}
