"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  FormError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import { wholeNumberOf } from "../../../lib/whole-number";
import type { CommandOutcome } from "../../../server/feature-command";
import type {
  Booking,
  ChargeableStay,
  Resource,
} from "../../../server/resources";
import { bookResourceAction } from "../../../server/resources-actions";
import { bookingsOnDay, endOfSlot, slotPriceMinor, timeLabel } from "../query";
import { OutcomeError } from "./outcome-error";

/** What the stay picker says when nothing is charged; no Stay has this id. */
const NO_STAY = "none";
const MIN_DURATION = 5;
const MAX_DURATION = 1440;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface BookingFormProps {
  bookings: readonly Booking[];
  locale: SupportedLocale;
  propertyId: string;
  resources: readonly Resource[];
  stays: readonly ChargeableStay[];
  /** The Property's own today, `YYYY-MM-DD`: a slot cannot start on an earlier day. */
  today: string;
  timeZone: string;
}

/**
 * Books a slot. The date and time are the Property's own wall clock, and stay
 * so all the way to the database: a browser in another time zone books the same
 * hour the front desk sees.
 *
 * The form is not cleared by a refusal, so a taken slot is changed rather than
 * typed again, and the day's other bookings of the resource are listed beside
 * the refusal so the next try is a free one.
 */
export function BookingForm({
  bookings,
  locale,
  propertyId,
  resources,
  stays,
  today,
  timeZone,
}: BookingFormProps) {
  const t = useTranslations("resources.booking");
  const bookable = resources.filter((resource) => resource.status === "active");
  const [resourceId, setResourceId] = useState(bookable[0]?.id ?? "");
  const [name, setName] = useState("");
  const [date, setDate] = useState(today);
  const [startTime, setStartTime] = useState("09:00");
  const [minutes, setMinutes] = useState("60");
  const [stayId, setStayId] = useState(NO_STAY);
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [booked, setBooked] = useState<string | null>(null);
  const [pending, startWorking] = useTransition();

  const resource = bookable.find((candidate) => candidate.id === resourceId);
  const duration = wholeNumberOf(minutes);
  const durationValid =
    duration !== null && duration >= MIN_DURATION && duration <= MAX_DURATION;
  const dateValid = DAY.test(date) && date >= today;
  const ends = durationValid ? endOfSlot(startTime, duration) : null;
  const price =
    resource && durationValid
      ? slotPriceMinor(resource.hourlyRateMinor, duration)
      : null;
  const ready =
    resource !== undefined &&
    name.trim() !== "" &&
    dateValid &&
    startTime !== "" &&
    durationValid;
  const taken =
    outcome.status === "refused" && outcome.reason === "slot_taken" && resource
      ? bookingsOnDay(
          bookings.filter((booking) => booking.status === "confirmed"),
          resource.id,
          date,
          timeZone,
        )
      : [];

  function edited<Value>(set: (value: Value) => void) {
    return (value: Value) => {
      set(value);
      setOutcome({ status: "idle" });
      setBooked(null);
    };
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !resource || duration === null) return;
    startWorking(async () => {
      const result = await attempt(
        () =>
          bookResourceAction(locale, propertyId, {
            resourceId: resource.id,
            bookedForName: name.trim(),
            date,
            startTime,
            durationMinutes: duration,
            stayId: stayId === NO_STAY ? null : stayId,
            note: note.trim() === "" ? null : note.trim(),
          }),
        "resources.book_unreachable",
      );
      if (result.status === "done") {
        setBooked(t("booked", { resource: resource.name, name: name.trim() }));
        setOutcome(result);
        // The next booking is usually the same resource and day for somebody else.
        setName("");
        setNote("");
        setStayId(NO_STAY);
        return;
      }
      setBooked(null);
      setOutcome(result);
    });
  }

  if (bookable.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">{t("nothingToBook")}</p>
    );
  }

  return (
    <form
      aria-label={t("formLabel")}
      className="grid gap-4 rounded-lg border p-4 sm:p-5"
      onSubmit={submit}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label htmlFor="booking-resource">{t("resource")}</Label>
          <Select
            onValueChange={(value) => edited(setResourceId)(value)}
            value={resourceId}
          >
            <SelectTrigger className="w-full" id="booking-resource">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {bookable.map((candidate) => (
                <SelectItem key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="booking-name">{t("name")}</Label>
          <Input
            autoComplete="off"
            id="booking-name"
            maxLength={80}
            onChange={(event) => edited(setName)(event.target.value)}
            required
            value={name}
          />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="booking-date">{t("date")}</Label>
          <Input
            aria-describedby="booking-date-hint"
            aria-invalid={!dateValid}
            id="booking-date"
            min={today}
            onChange={(event) => edited(setDate)(event.target.value)}
            required
            type="date"
            value={date}
          />
          <p
            className="text-step--1 text-muted-foreground"
            id="booking-date-hint"
          >
            {dateValid ? t("clockHint") : t("dateInPast")}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="grid content-start gap-1.5">
            <Label htmlFor="booking-start">{t("start")}</Label>
            <Input
              id="booking-start"
              onChange={(event) => edited(setStartTime)(event.target.value)}
              required
              type="time"
              value={startTime}
            />
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor="booking-minutes">{t("minutes")}</Label>
            <Input
              aria-describedby="booking-minutes-hint"
              aria-invalid={!durationValid}
              id="booking-minutes"
              inputMode="numeric"
              onChange={(event) => edited(setMinutes)(event.target.value)}
              required
              value={minutes}
            />
          </div>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="booking-stay">{t("stay")}</Label>
          <Select
            onValueChange={(value) => edited(setStayId)(value)}
            value={stayId}
          >
            <SelectTrigger className="w-full" id="booking-stay">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_STAY}>{t("noStay")}</SelectItem>
              {stays.map((stay) => (
                <SelectItem key={stay.stayId} value={stay.stayId}>
                  {stay.guestName
                    ? t("stayOption", {
                        guest: stay.guestName,
                        unit: stay.unitName,
                      })
                    : stay.unitName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-step--1 text-muted-foreground">
            {stays.length === 0 ? t("noStaysInHouse") : t("stayHint")}
          </p>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="booking-note">{t("note")}</Label>
          <Input
            autoComplete="off"
            id="booking-note"
            maxLength={200}
            onChange={(event) => edited(setNote)(event.target.value)}
            value={note}
          />
        </div>
      </div>

      <p
        className="m-0 text-step--1 text-muted-foreground"
        id="booking-minutes-hint"
      >
        {durationValid
          ? [
              ends
                ? t(ends.nextDay ? "endsNextDay" : "ends", { time: ends.time })
                : null,
              resource && price !== null
                ? price === 0
                  ? t("free")
                  : t("price", {
                      amount: formatMoney(price, resource.currency, locale),
                    })
                : null,
            ]
              .filter((part) => part !== null)
              .join(" · ")
          : t("minutesInvalid", { min: MIN_DURATION, max: MAX_DURATION })}
      </p>

      <div aria-live="polite" className="grid gap-2">
        {outcome.status === "refused" && outcome.reason === "slot_taken" ? (
          <>
            <FormError>
              {t("slotTaken", { resource: resource?.name ?? "" })}
            </FormError>
            {taken.length > 0 ? (
              <div className="text-step--1 text-muted-foreground">
                <p className="m-0 font-medium">{t("takenThatDay")}</p>
                <ul className="m-0 list-none p-0">
                  {taken.map((booking) => (
                    <li key={booking.id}>
                      <bdi>
                        {timeLabel(booking.startsAt, locale, timeZone)}
                        {" – "}
                        {timeLabel(booking.endsAt, locale, timeZone)}
                      </bdi>
                      {" · "}
                      {booking.bookedForName}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <OutcomeError outcome={outcome} />
        )}
        {booked ? (
          <p className="m-0 text-sm" role="status">
            {booked}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={pending || !ready} type="submit">
          {pending ? t("booking") : t("submit")}
        </Button>
        {ready ? null : (
          <span className="text-step--1 text-muted-foreground">
            {t("missing")}
          </span>
        )}
      </div>
    </form>
  );
}
