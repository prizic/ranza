"use client";

import { useActionState, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslations } from "next-intl";
import { Users } from "lucide-react";
import type { BookableUnit } from "@ranza/reservations";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  ChoiceGroup,
  DateRangeField,
  Dialog,
  DialogActions,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  DialogTrigger,
  FormError,
  Input,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import {
  createBookingGroup,
  type CreateGroupOutcome,
  type CreateReservationOutcome,
} from "../../../server/front-office";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { unitLabel } from "../unit-label";
import { refusalMessage } from "../refusal";
import { ExistingGuestNotice } from "./existing-guest-notice";

const MAX_ROOMS = 30;
const SOURCES = [
  "direct",
  "walk_in",
  "phone",
  "ota",
  "corporate",
  "agency",
] as const;

interface Room {
  key: number;
  unitId: string;
}

/**
 * Taking several rooms for one contact in one act: a wedding, a team, a school
 * trip (ADR 0071).
 *
 * The rooms are taken together on the same nights and all or none: the module
 * books them in one transaction, so a room that cannot be had names itself and
 * leaves nothing behind. Each room is its own booking with its own price at
 * today's price list; the group is what lets the desk see them as one.
 *
 * It does not read availability ahead of time. A group is often many rooms and
 * one conversation, and the single-booking dialog's per-Unit marks would be a
 * request per keystroke here; the database's answer is complete and says which
 * room, which is the information the desk needs to swap it.
 */
export function GroupBookingDialog({
  locale,
  propertyId,
  today,
  units,
}: {
  locale: SupportedLocale;
  propertyId: string;
  today: string;
  units: readonly BookableUnit[];
}) {
  const t = useTranslations();
  const tg = useTranslations("guests.booking");
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([{ key: 0, unitId: "" }]);
  const [source, setSource] = useState<string>("direct");
  const [pickedGuest, setPickedGuest] = useState("");
  // The answers the desk has finished with, so reopening starts clean: the
  // action's state outlives the dialog, and a booked group's message must not
  // greet the next one.
  const [dismissed, setDismissed] = useState<CreateGroupOutcome | null>(null);
  const [answer, act, pending] = useActionState<CreateGroupOutcome, FormData>(
    createBookingGroup,
    { status: "idle" },
  );
  const outcome: CreateGroupOutcome =
    answer === dismissed ? { status: "idle" } : answer;
  const [form, setForm] = useState<HTMLFormElement | null>(null);

  const chosen = new Set(rooms.map((room) => room.unitId).filter(Boolean));
  const ready = rooms.length > 0 && rooms.every((room) => room.unitId !== "");

  function reset() {
    setRooms([{ key: 0, unitId: "" }]);
    setSource("direct");
    setPickedGuest("");
  }

  function openChanged(next: boolean) {
    setOpen(next);
    if (!next) {
      setDismissed(answer);
      reset();
    }
  }

  const prompt =
    outcome.status === "existingGuest" ? outcome.existingGuest : null;

  return (
    <Dialog onOpenChange={openChanged} open={open}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Users aria-hidden="true" />
          {tg("group.open")}
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogFrameClassName("large")}>
        {outcome.status === "done" ? (
          <div className="grid">
            <DialogMasthead
              art="/illustrations/dialogs/new-booking.svg"
              eyebrow={tg("group.eyebrow")}
              heading={tg("group.done", {
                code: outcome.code,
                count: outcome.rooms,
              })}
              large
            />
            <DialogDescription className="sr-only">
              {tg("group.description")}
            </DialogDescription>
            <DialogActions hint={null}>
              <DialogClose asChild>
                <ArrowButton type="button">{t("closeDialog")}</ArrowButton>
              </DialogClose>
            </DialogActions>
          </div>
        ) : (
          <form
            className="grid grid-cols-1"
            onSubmit={submitWithoutReset(act)}
            ref={setForm}
          >
            <DialogMasthead
              art="/illustrations/dialogs/new-booking.svg"
              eyebrow={tg("group.eyebrow")}
              heading={tg("group.heading")}
              large
            />
            <input name="property" type="hidden" value={propertyId} />
            <input name="locale" type="hidden" value={locale} />
            <input name="existingGuestId" type="hidden" value={pickedGuest} />
            <input name="bookingSource" type="hidden" value={source} />

            <DialogBody simple>
              <DialogDescription className="m-0 text-sm text-muted-foreground">
                {tg("group.description")}
              </DialogDescription>

              <div className="grid gap-x-9 md:grid-cols-2">
                <div className="grid content-start divide-y">
                  <DialogSection
                    labelFor="group-name"
                    tag={{ label: t("dialogTagRequired"), required: true }}
                    title={tg("group.name")}
                  >
                    <Input
                      autoComplete="off"
                      className={fieldClassName}
                      id="group-name"
                      maxLength={120}
                      name="groupName"
                      placeholder={tg("group.namePlaceholder")}
                      required
                    />
                  </DialogSection>
                  <DialogSection
                    labelFor="group-company"
                    tag={{ label: t("dialogTagOptional") }}
                    title={tg("group.company")}
                  >
                    <Input
                      autoComplete="off"
                      className={fieldClassName}
                      id="group-company"
                      maxLength={120}
                      name="companyName"
                    />
                  </DialogSection>
                  <DialogSection title={tg("group.contact")}>
                    <div className="grid gap-3">
                      <label className="grid gap-1.5 text-step--1">
                        <span className="font-medium">
                          {tg("group.contactName")}
                        </span>
                        <Input
                          autoComplete="off"
                          className={fieldClassName}
                          maxLength={120}
                          name="guestName"
                          onChange={() => setPickedGuest("")}
                          required
                        />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-step--1">
                          <span className="font-medium">
                            {tg("group.contactEmail")}
                          </span>
                          <Input
                            autoComplete="off"
                            className={fieldClassName}
                            maxLength={254}
                            name="guestEmail"
                            onChange={() => setPickedGuest("")}
                            type="email"
                          />
                        </label>
                        <label className="grid gap-1.5 text-step--1">
                          <span className="font-medium">
                            {tg("group.contactPhone")}
                          </span>
                          <Input
                            autoComplete="off"
                            className={fieldClassName}
                            maxLength={40}
                            name="guestPhone"
                            onChange={() => setPickedGuest("")}
                            type="tel"
                          />
                        </label>
                      </div>
                    </div>
                  </DialogSection>
                  <DialogSection title={tg("source")} titleId="group-source">
                    <ChoiceGroup
                      labelledBy="group-source"
                      name="bookingSourceChoice"
                      onChange={setSource}
                      options={SOURCES.map((value) => ({
                        label: tg(`sources.${value}`),
                        value,
                      }))}
                      value={source}
                    />
                  </DialogSection>
                  <DialogSection
                    labelFor="group-notes"
                    title={tg("group.notes")}
                  >
                    <Textarea
                      className={textareaClassName}
                      id="group-notes"
                      maxLength={2000}
                      name="notes"
                      rows={2}
                    />
                  </DialogSection>
                </div>

                <div className="grid content-start divide-y">
                  <DialogSection
                    labelFor="group-dates"
                    tag={{ label: t("dialogTagRequired"), required: true }}
                    title={tg("group.dates")}
                  >
                    <DateRangeField
                      earliestFrom={today}
                      id="group-dates"
                      labels={{
                        from: t("arrival"),
                        to: t("departure"),
                        emptyFrom: t("bookingAddDate"),
                        emptyTo: t("bookingAddDate"),
                        pickFrom: t("bookingPickArrival"),
                        pickTo: t("bookingPickDepartureRequired"),
                        clear: t("dateRangeClear"),
                        done: t("dateRangeDone"),
                        span: (nights) => t("stayNights", { count: nights }),
                      }}
                      locale={locale}
                      minSpan={1}
                      names={{ from: "startsOn", to: "endsOn" }}
                      required
                      requiredTo
                      today={today}
                    />
                  </DialogSection>

                  <DialogSection title={tg("group.rooms")}>
                    <div className="grid gap-3">
                      {rooms.map((room, index) => {
                        const unit = units.find(
                          (candidate) => candidate.unitId === room.unitId,
                        );
                        const rate =
                          unit?.nightlyRateMinor != null &&
                          unit.rateCurrency !== null
                            ? {
                                minor: unit.nightlyRateMinor,
                                currency: unit.rateCurrency,
                              }
                            : null;
                        return (
                          <div
                            className="grid grid-cols-[1fr_4.5rem_4.5rem_auto] items-end gap-2"
                            key={room.key}
                          >
                            <label className="grid gap-1.5 text-step--1">
                              <span className="font-medium">
                                {tg("group.room", { number: index + 1 })}
                              </span>
                              <select
                                className={`${fieldClassName} h-10 rounded-md border bg-background px-3`}
                                name="unit"
                                onChange={(event) =>
                                  setRooms((all) =>
                                    all.map((candidate) =>
                                      candidate.key === room.key
                                        ? {
                                            ...candidate,
                                            unitId: event.target.value,
                                          }
                                        : candidate,
                                    ),
                                  )
                                }
                                required
                                value={room.unitId}
                              >
                                <option value="">{tg("group.pickRoom")}</option>
                                {units
                                  .filter(
                                    (candidate) =>
                                      candidate.unitId === room.unitId ||
                                      !chosen.has(candidate.unitId),
                                  )
                                  .map((candidate) => (
                                    <option
                                      key={candidate.unitId}
                                      value={candidate.unitId}
                                    >
                                      {unitLabel(
                                        candidate.roomName,
                                        candidate.unitName,
                                      )}
                                      {candidate.nightlyRateMinor !== null &&
                                      candidate.rateCurrency !== null
                                        ? ` · ${formatMoney(candidate.nightlyRateMinor, candidate.rateCurrency, locale)}`
                                        : ""}
                                    </option>
                                  ))}
                              </select>
                            </label>
                            <input
                              name="quotedRateMinor"
                              type="hidden"
                              value={rate ? rate.minor : ""}
                            />
                            <input
                              name="quotedCurrency"
                              type="hidden"
                              value={rate ? rate.currency : ""}
                            />
                            <label className="grid gap-1.5 text-step--1">
                              <span className="font-medium">
                                {tg("adults")}
                              </span>
                              <Input
                                className={fieldClassName}
                                defaultValue={1}
                                max={50}
                                min={1}
                                name="adults"
                                type="number"
                              />
                            </label>
                            <label className="grid gap-1.5 text-step--1">
                              <span className="font-medium">
                                {tg("children")}
                              </span>
                              <Input
                                className={fieldClassName}
                                defaultValue={0}
                                max={50}
                                min={0}
                                name="children"
                                type="number"
                              />
                            </label>
                            <Button
                              aria-label={tg("group.removeRoom")}
                              disabled={rooms.length === 1}
                              onClick={() =>
                                setRooms((all) =>
                                  all.filter(
                                    (candidate) => candidate.key !== room.key,
                                  ),
                                )
                              }
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              ×
                            </Button>
                          </div>
                        );
                      })}
                      {rooms.length < Math.min(MAX_ROOMS, units.length) ? (
                        <div>
                          <Button
                            onClick={() =>
                              setRooms((all) => [
                                ...all,
                                {
                                  key:
                                    Math.max(...all.map((room) => room.key)) +
                                    1,
                                  unitId: "",
                                },
                              ])
                            }
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            {tg("group.addRoom")}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </DialogSection>
                </div>
              </div>

              {prompt ? (
                <ExistingGuestNotice
                  match={prompt}
                  onBookExisting={() => {
                    flushSync(() => setPickedGuest(prompt.guestId));
                    form?.requestSubmit();
                  }}
                  onChangeEmail={() => setDismissed(answer)}
                  typedName={
                    (
                      form?.elements.namedItem(
                        "guestName",
                      ) as HTMLInputElement | null
                    )?.value ?? ""
                  }
                  typedPhone={
                    (
                      form?.elements.namedItem(
                        "guestPhone",
                      ) as HTMLInputElement | null
                    )?.value ?? ""
                  }
                />
              ) : null}

              <div aria-live="polite" className="empty:hidden">
                <GroupMessage outcome={outcome} />
              </div>
            </DialogBody>

            <DialogActions hint={null}>
              <CancelButton onClick={() => openChanged(false)} type="button">
                {tg("group.cancel")}
              </CancelButton>
              <ArrowButton disabled={pending || !ready} type="submit">
                {pending ? tg("group.saving") : tg("group.submit")}
              </ArrowButton>
            </DialogActions>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function roomReason(
  reason: CreateReservationOutcome,
  t: ReturnType<typeof useTranslations>,
): string {
  const refusal = refusalMessage(reason);
  if (refusal) return t(refusal);
  switch (reason) {
    case "unavailable":
      return t("bookingUnavailable");
    case "occupied":
      return t("bookingOverOccupant");
    case "notAdmitted":
      return t("bookingNotAdmitted");
    case "priceChanged":
      return t("bookingPriceChanged");
    case "invalidPeriod":
      return t("bookingPeriodInvalid");
    case "invalidParty":
      return t("guests.booking.outcomes.invalidParty");
    case "invalidNotes":
      return t("guests.booking.outcomes.invalidNotes");
    default:
      return t("bookingRefused");
  }
}

function GroupMessage({ outcome }: { outcome: CreateGroupOutcome }) {
  const t = useTranslations();
  const tg = useTranslations("guests.booking.group");
  switch (outcome.status) {
    case "room":
      return (
        <FormError>
          {tg("roomFailed", {
            number: outcome.room + 1,
            reason: roomReason(outcome.reason, t),
          })}
        </FormError>
      );
    case "invalid":
      return <FormError>{tg(`invalid.${outcome.reason}`)}</FormError>;
    case "refused":
      return <FormError>{tg("refused")}</FormError>;
    case "failed":
      return <FormError>{tg("failed")}</FormError>;
    case "signedOut":
      return <FormError>{tg("signedOut")}</FormError>;
    default:
      return null;
  }
}
