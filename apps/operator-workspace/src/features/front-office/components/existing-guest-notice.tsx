"use client";

import { useTranslations } from "next-intl";
import type { ExistingGuestMatch } from "@ranza/reservations";
import { Button } from "@ranza/ui";

/**
 * The answer to an email that already names somebody, when what was typed
 * disagrees with the record on file (blueprint 18.7, ADR 0071).
 *
 * Nothing was saved. The desk sees both sides and either books the Guest on
 * file, which leaves their profile alone, or goes back and changes the email.
 * Silently booking the person on file would hide a possible typo; silently
 * making a second person would be the duplicate that review exists to undo.
 */
export function ExistingGuestNotice({
  match,
  onBookExisting,
  onChangeEmail,
  typedName,
  typedPhone,
}: {
  match: ExistingGuestMatch;
  onBookExisting: () => void;
  onChangeEmail: () => void;
  typedName: string;
  typedPhone: string;
}) {
  const t = useTranslations("guests.booking.existing");
  return (
    <section
      aria-labelledby="existing-guest-title"
      className="grid gap-3 rounded-2xl border border-foreground/25 px-4 py-3.5 text-step--1"
      role="alert"
    >
      <p className="m-0 font-medium" id="existing-guest-title">
        {t("title")}
      </p>
      <p className="m-0 text-muted-foreground">
        {t("body", {
          fields: match.differs.map((field) => t(`fields.${field}`)).join(", "),
        })}
      </p>
      <dl className="m-0 grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-1">
        <dt />
        <dd className="m-0 font-medium">{t("onFile")}</dd>
        <dd className="m-0 font-medium">{t("typed")}</dd>
        <dt className="text-muted-foreground" />
        <dd className="m-0" dir="auto">
          {match.fullName}
        </dd>
        <dd className="m-0" dir="auto">
          {typedName}
        </dd>
        <dt className="text-muted-foreground" />
        <dd className="m-0" dir="auto">
          {match.phone ?? "—"}
        </dd>
        <dd className="m-0" dir="auto">
          {typedPhone || "—"}
        </dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onBookExisting} size="sm" type="button">
          {t("useGuest", { name: match.fullName })}
        </Button>
        <Button
          onClick={onChangeEmail}
          size="sm"
          type="button"
          variant="outline"
        >
          {t("changeEmail")}
        </Button>
      </div>
    </section>
  );
}
