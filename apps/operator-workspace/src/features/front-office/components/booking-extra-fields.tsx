"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  ChoiceGroup,
  DialogSection,
  Input,
  Textarea,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";

/** The sources a booking may name, as `BOOKING_SOURCES` in `@ranza/reservations` (restated: no value import into the browser). */
const SOURCES = [
  "direct",
  "walk_in",
  "phone",
  "ota",
  "corporate",
  "agency",
] as const;

/**
 * What a desk takes down besides who, where and when (ADR 0071): how many are
 * coming, how they found the Property, what they asked for, and whether the
 * booking is firm or a quote.
 *
 * Every field is a named input of the booking form, so the form submits them
 * as it submits the rest and the dialog holds none of them. A quote does not
 * hold the room, and the form says so where the choice is made, because a
 * desk that thinks a hold reserves the Unit will promise it twice.
 */
export function BookingExtraFields({
  arrival,
  today,
}: {
  /** The chosen arrival, `YYYY-MM-DD`, or undefined before the dates are. */
  arrival: string | undefined;
  today: string;
}) {
  const t = useTranslations("guests.booking");
  const [source, setSource] = useState<string>("direct");
  const [kind, setKind] = useState<"confirmed" | "tentative">("confirmed");
  // Empty follows the arrival: the common quote lapses the day they would
  // have come, and moving the dates should move it.
  const [holdOn, setHoldOn] = useState("");
  const tentative = kind === "tentative";

  return (
    <>
      <DialogSection title={t("party")}>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-step--1">
            <span className="font-medium">{t("adults")}</span>
            <Input
              className={fieldClassName}
              defaultValue={1}
              inputMode="numeric"
              max={50}
              min={1}
              name="adults"
              required
              type="number"
            />
          </label>
          <label className="grid gap-1.5 text-step--1">
            <span className="font-medium">{t("children")}</span>
            <Input
              className={fieldClassName}
              defaultValue={0}
              inputMode="numeric"
              max={50}
              min={0}
              name="children"
              type="number"
            />
          </label>
        </div>
      </DialogSection>

      <DialogSection title={t("source")} titleId="booking-source">
        <ChoiceGroup
          labelledBy="booking-source"
          name="bookingSource"
          onChange={setSource}
          options={SOURCES.map((value) => ({
            label: t(`sources.${value}`),
            value,
          }))}
          value={source}
        />
      </DialogSection>

      <DialogSection
        hint={tentative ? t("kindHint") : undefined}
        title={t("kind")}
        titleId="booking-kind"
      >
        <ChoiceGroup
          labelledBy="booking-kind"
          name="bookingKind"
          onChange={(value) =>
            setKind(value === "tentative" ? "tentative" : "confirmed")
          }
          options={[
            { label: t("kinds.confirmed"), value: "confirmed" },
            { label: t("kinds.tentative"), value: "tentative" },
          ]}
          value={kind}
        />
        {tentative ? (
          <label className="grid gap-1.5 pt-2 text-step--1">
            <span className="font-medium">{t("holdUntil")}</span>
            <Input
              className={`${fieldClassName} sm:max-w-56`}
              max={arrival}
              min={today}
              name="holdExpiresOn"
              onChange={(event) => setHoldOn(event.target.value)}
              required
              type="date"
              value={holdOn || arrival || ""}
            />
            <span className="text-muted-foreground">{t("holdUntilHint")}</span>
          </label>
        ) : null}
      </DialogSection>

      <DialogSection labelFor="booking-notes" title={t("notes")}>
        <Textarea
          className={textareaClassName}
          id="booking-notes"
          maxLength={2000}
          name="notes"
          placeholder={t("notesPlaceholder")}
          rows={2}
        />
      </DialogSection>
    </>
  );
}
