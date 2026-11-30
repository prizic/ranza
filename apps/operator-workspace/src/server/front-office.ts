"use server";

import { revalidatePath } from "next/cache";
import { GENDERS, type Gender } from "@ranza/core";
import { isSupportedLocale } from "@ranza/i18n";
import type { GuestDetailsError, GuestParticulars } from "@ranza/guests";
import type { NewInstalment } from "@ranza/payment-plans";
import {
  BALANCE_REASON,
  BOOKING_SOURCES,
  type BookingDetailField,
  type DeskBookingSource,
  type ExistingGuestMatch,
  CANCELLATION_REASON,
  CHECK_OUT_REVERSAL_REASON,
  REINSTATEMENT_REASON,
  MOVE_REASONS,
  type MoveReason,
  REVERSAL_REASON,
  UnitNotReadyError,
  type ReservationStayType,
} from "@ranza/reservations";
import type { RefusalReason } from "@ranza/reservations";
import type { RefusalOutcome } from "../features/front-office/refusal";
import { isCountryCode } from "../lib/countries";
import { isDocumentType } from "../lib/identity-document";
import { getComposition } from "./composition";
import { postPayment, type FinanceOutcome } from "./finance";
import { undoOutcomeFor, type ReverseCheckInOutcome } from "./undo-outcome";
import { currentViewer } from "./viewer";

/**
 * Checking a Guest in, from the Front Office screen.
 *
 * The product's first write from a browser, and it goes through the same funnel
 * as every read (ADR 0007): the session is resolved here, and the module runs
 * the work inside a request context. Nothing on this path asks whether the
 * viewer is allowed to do it — the row-level policies answer that, and an
 * application check in front of them would be the weaker of the two.
 */

/**
 * What the form shows afterwards.
 *
 * A refusal is `RefusalOutcome`: the reason the module gives for a Reservation
 * the viewer can read — already arrived, cancelled, not theirs to check in, the
 * day closed — and `refused` only for one they cannot, which is one outcome on
 * purpose, because telling out of reach from never existed would confirm that
 * a Reservation the viewer cannot see exists. `failed` is a fault, recorded.
 *
 * `notReady` is not a refusal: housekeeping says the room is dirty, nothing was
 * written, and the desk is asked whether to check in anyway (HK-S2-14).
 *
 * `notInService` is: the room is blocked or out of order, and the desk returns
 * it to service or moves the booking first (MT-S2-29).
 *
 * `tooEarly` is a booking the viewer could check in whose first night has not
 * come: before the cutoff the business date is still yesterday's (CI-S1-07).
 */
export type CheckInOutcome =
  | "idle"
  | "done"
  | "unavailable"
  | "occupied"
  | "notInService"
  | "notReady"
  | "tooEarly"
  | RefusalOutcome;

/**
 * Whether `error` is the module error called `name`.
 *
 * By name and not by class: a dev server can hold the module that threw an
 * error and this file in different bundles, so the same class is two classes
 * and `instanceof` says no about an error that plainly is one — and a build
 * that renames classes would make comparing against `kind.name` say no as well.
 * Every error of the module sets its own `name` to its class's literal name, so
 * the literal is what is compared. Room calendar drags meet it on a refusal,
 * which is the one answer they cannot do without (RC-S3-09).
 */
function isA(error: unknown, name: string): boolean {
  return error instanceof Error && error.name === name;
}

/** The errors that carry a `reason`: every refusal the module gives on a booking or a Stay. */
const REASONED_ERRORS = [
  "CheckInError",
  "CheckOutError",
  "BookingChangeError",
  "ReservationEndError",
] as const;

const OUTCOME_OF_REASON: Record<RefusalReason, RefusalOutcome> = {
  unreachable: "refused",
  not_permitted: "notPermitted",
  already_checked_in: "alreadyCheckedIn",
  already_checked_out: "alreadyCheckedOut",
  withdrawn: "withdrawn",
  not_confirmed: "notConfirmed",
  nights_passed: "nightsPassed",
  not_started: "notStarted",
  day_closed: "dayClosed",
  booking_mismatch: "bookingMismatch",
};

/** The outcome a refusal of the module's own names, or null for anything else. */
function refusalOf(error: unknown): RefusalOutcome | null {
  if (!REASONED_ERRORS.some((name) => isA(error, name))) return null;
  return OUTCOME_OF_REASON[(error as { reason: RefusalReason }).reason];
}

function isNotReady(error: unknown): error is UnitNotReadyError {
  return isA(error, "UnitNotReadyError");
}

/**
 * Every front-desk screen, after any of these actions.
 *
 * A check-in moves a Reservation and creates a Stay that may be due to leave
 * today; a check-out ends a Stay and frees a Unit the arrivals list depends on;
 * any of them, and a no-show or a cancellation, resolves an item Close the day
 * lists as open. Working out which screen is stale is more effort than
 * revalidating them all, and gets it wrong the first time somebody adds a
 * column.
 */
function revalidateFrontDesk(locale: string): void {
  revalidatePath(`/${locale}/arrivals`);
  revalidatePath(`/${locale}/departures`);
  revalidatePath(`/${locale}/reservations`);
  revalidatePath(`/${locale}/housekeeping`);
  revalidatePath(`/${locale}/close-day`);
}

export async function checkInReservation(
  _previous: CheckInOutcome,
  form: FormData,
): Promise<CheckInOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const reservationId = String(form.get("reservation") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  // The second press, after the warning: the submit button that says
  // "check in anyway" carries this, and nothing else does.
  const readinessAcknowledged = form.get("acknowledge") === "true";

  try {
    await getComposition().reservations.checkIn(viewer.userId, reservationId, {
      readinessAcknowledged,
    });
  } catch (error) {
    if (isNotReady(error)) return "notReady";
    if (isA(error, "UnitUnavailableError")) return "unavailable";
    if (isA(error, "UnitHasOccupantError")) return "occupied";
    if (isA(error, "UnitNotInServiceError")) return "notInService";
    if (isA(error, "CheckInTooEarlyError")) return "tooEarly";
    // A refusal this module raised is the answer, not an incident. Anything
    // else — a lost connection, a schema that moved — is a fault: said as one,
    // and recorded, like the other commands on this screen.
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error(
      "checkInReservation failed unexpectedly",
      { reservationId },
      error,
    );
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What the check-out dialog shows afterwards.
 *
 * A refusal is `RefusalOutcome`, with the reason for a Stay the viewer can read
 * (already departed, not theirs to check out, the day closed) and `refused` for
 * one they cannot, because telling out of reach from gone would confirm that a
 * Stay the viewer cannot see exists. The rest are about the
 * review the desk is looking at, which the viewer already holds: the bill
 * changed, the early departure was not acknowledged, or the balance needs a
 * reason, or one of the right length.
 */
export type CheckOutOutcome =
  | "idle"
  | "done"
  | "folioChanged"
  | "earlyNotAcknowledged"
  | "balanceReasonRequired"
  | "reasonTooShort"
  | "reasonTooLong"
  | RefusalOutcome;

/**
 * The line count the review showed, as the form carried it. Empty is "there
 * was no Folio"; anything that is not a whole number is not a review this
 * screen produced.
 */
function folioVersion(
  value: FormDataEntryValue | null,
): number | null | undefined {
  const text = String(value ?? "");
  if (text === "") return null;
  return /^\d+$/.test(text) ? Number(text) : undefined;
}

/**
 * A count or an amount of minor units the review carried, as a whole number;
 * undefined when the form is not one this screen sent — a stale dialog from
 * before nights were charged at check-out sends neither, and is refused.
 */
function wholeNumber(value: FormDataEntryValue | null): number | undefined {
  const text = String(value ?? "");
  return /^\d{1,15}$/.test(text) ? Number(text) : undefined;
}

/**
 * Checking a Guest out, from the review of their bill (CO-S1-12).
 *
 * The same funnel and the same absence of an application check as every other
 * write here. The reason's bounds are measured here as well as in the module,
 * for the reason `reverseCheckIn` gives: so the screen can say which way it
 * missed rather than blaming the Stay.
 */
export async function checkOutStay(
  _previous: CheckOutOutcome,
  form: FormData,
): Promise<CheckOutOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const stayId = String(form.get("stay") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  // A form this screen did not send, or an older one from before nights were
  // charged at check-out: the bill it reviewed is not the bill, so it is read
  // again rather than refused as if the Stay were the problem.
  const version = folioVersion(form.get("folioVersion"));
  if (version === undefined) return "folioChanged";
  // The nights the review said check-out would charge (ADR 0038).
  const pendingNights = wholeNumber(form.get("pendingNights"));
  const pendingMinor = wholeNumber(form.get("pendingMinor"));
  if (pendingNights === undefined || pendingMinor === undefined) {
    return "folioChanged";
  }

  const reason = String(form.get("balanceReason") ?? "").trim();
  if (reason.length > 0 && reason.length < BALANCE_REASON.min) {
    return "reasonTooShort";
  }
  if (reason.length > BALANCE_REASON.max) return "reasonTooLong";

  try {
    await getComposition().reservations.checkOut(viewer.userId, stayId, {
      folioVersion: version,
      pendingNights,
      pendingMinor,
      earlyDeparture: form.get("earlyDeparture") === "yes",
      balanceReason: reason.length > 0 ? reason : null,
    });
  } catch (error) {
    if (isA(error, "FolioChangedError")) return "folioChanged";
    if (isA(error, "EarlyDepartureError")) return "earlyNotAcknowledged";
    if (isA(error, "BalanceReasonError")) return "balanceReasonRequired";
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error("checkOutStay failed unexpectedly", { stayId }, error);
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

export type { ReverseCheckInOutcome };

/**
 * Withdrawing a check-in that should not have happened (ADR 0022).
 *
 * Same funnel as everything else here, and the same absence of an application
 * check: whether this viewer may withdraw this Stay is decided by the policy on
 * `stays`, and whether it may be withdrawn at all is decided by the trigger
 * that refuses one carrying charges — a claim about money, made in the database
 * where an application defect cannot skip it.
 *
 * The reason is measured here as well as in the module. Not a second rule: the
 * bounds are the module's own, published so this can tell somebody which way
 * they missed. Without it both lengths arrive as the module's generic refusal
 * and the screen says the Stay is the problem.
 */
export async function reverseCheckIn(
  _previous: ReverseCheckInOutcome,
  form: FormData,
): Promise<ReverseCheckInOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const stayId = String(form.get("stay") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  // Trimmed, because that is what the module stores and therefore what it
  // measures. A field of spaces is a field nobody filled in.
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < REVERSAL_REASON.min) return "reasonTooShort";
  if (reason.length > REVERSAL_REASON.max) return "reasonTooLong";

  try {
    await getComposition().reservations.reverseCheckIn(
      viewer.userId,
      stayId,
      reason,
    );
  } catch (error) {
    const outcome = undoOutcomeFor(error);
    if (outcome) return outcome;

    // Not a refusal this module raised: a lost connection, a schema that moved,
    // a defect here. Reported as one — there is nothing else to show a front
    // desk, and retrying is the right instinct for most of them — but never
    // quietly. `console.error` is the whole of the workspace's observability
    // today; when there is a real one, this is one of the lines that moves.
    console.error("reverseCheckIn failed unexpectedly", { stayId }, error);
    return "refused";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What taking a check-out back can come back as (ADR 0068).
 *
 * `dayClosed`, `unitTaken` and `folioClosedSince` are the refusals a desk can
 * act on, each its own for that reason; `notDeparted` is a Guest who is already
 * back, which a second press by another desk produces. Everything else —
 * out of reach, not permitted, never happened, no session — is `refused`, one
 * answer on purpose. `failed` is a fault, recorded.
 */
export type ReverseCheckOutOutcome =
  | "idle"
  | "done"
  | "notDeparted"
  | "dayClosed"
  | "unitTaken"
  | "folioClosedSince"
  | "reasonTooShort"
  | "reasonTooLong"
  | "refused"
  | "failed";

const CHECK_OUT_REVERSAL_OUTCOME: Record<
  | "not_permitted"
  | "not_departed"
  | "day_closed"
  | "unit_taken"
  | "folio_closed_since"
  | "reason",
  ReverseCheckOutOutcome
> = {
  not_permitted: "refused",
  not_departed: "notDeparted",
  day_closed: "dayClosed",
  unit_taken: "unitTaken",
  folio_closed_since: "folioClosedSince",
  reason: "reasonTooShort",
};

/**
 * Taking a check-out back, from Departures.
 *
 * Same funnel and the same absence of an application check as every write
 * here: whether this viewer may is `front_desk.reverse_check_out` and the
 * five gates, asked by the database. The reason's bounds are measured here too,
 * so the screen can say which way it missed.
 */
export async function reverseCheckOut(
  _previous: ReverseCheckOutOutcome,
  form: FormData,
): Promise<ReverseCheckOutOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const stayId = String(form.get("stay") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < CHECK_OUT_REVERSAL_REASON.min) return "reasonTooShort";
  if (reason.length > CHECK_OUT_REVERSAL_REASON.max) return "reasonTooLong";

  try {
    await getComposition().reservations.reverseCheckOut(
      viewer.userId,
      stayId,
      reason,
    );
  } catch (error) {
    if (isA(error, "CheckOutReversalError")) {
      const refusal = (
        error as { reason?: keyof typeof CHECK_OUT_REVERSAL_OUTCOME }
      ).reason;
      return (refusal && CHECK_OUT_REVERSAL_OUTCOME[refusal]) || "refused";
    }
    console.error("reverseCheckOut failed unexpectedly", { stayId }, error);
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * Taking a payment from inside the check-out review (CO-S1-41).
 *
 * Finance's own action, so every rule that governs a payment there governs this
 * one: `finance.post_payment`, the Folio's gates, the closed Folio. What this
 * adds is the front desk's lists being revalidated as well as Finance's, so the
 * review's bill catches up with the payment without waiting for the next poll.
 */
export async function takeCheckOutPayment(
  previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const outcome = await postPayment(previous, form);
  const locale = String(form.get("locale") ?? "");
  if (outcome === "done" && isSupportedLocale(locale)) {
    revalidateFrontDesk(locale);
  }
  return outcome;
}

/**
 * What reinstating a cancelled or no-show booking shows afterwards (ADR 0068).
 *
 * Each refusal but `refused` is something the desk can act on, and `refused` is
 * the one answer for out of reach, not permitted and no such booking, on
 * purpose. `failed` is a fault, recorded.
 */
export type ReinstateBookingOutcome =
  | "idle"
  | "done"
  | "notWithdrawn"
  | "nightsPassed"
  | "unitTaken"
  | "unitNotInService"
  | "notAdmitted"
  | "reasonTooShort"
  | "reasonTooLong"
  | "refused"
  | "failed";

const REINSTATEMENT_OUTCOME: Record<
  | "not_permitted"
  | "not_withdrawn"
  | "nights_passed"
  | "unit_taken"
  | "unit_not_in_service"
  | "not_admitted"
  | "reason",
  ReinstateBookingOutcome
> = {
  not_permitted: "refused",
  not_withdrawn: "notWithdrawn",
  nights_passed: "nightsPassed",
  unit_taken: "unitTaken",
  unit_not_in_service: "unitNotInService",
  not_admitted: "notAdmitted",
  reason: "reasonTooShort",
};

/**
 * Taking a cancellation or a no-show back, from the Reservations list.
 *
 * Same funnel and the same absence of an application check as every write
 * here: whether this viewer may is `front_desk.amend` and the five gates, asked
 * by the database. The reason's bounds are measured here too, so the screen can
 * say which way it missed.
 */
export async function reinstateBooking(
  _previous: ReinstateBookingOutcome,
  form: FormData,
): Promise<ReinstateBookingOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const reservationId = String(form.get("reservation") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < REINSTATEMENT_REASON.min) return "reasonTooShort";
  if (reason.length > REINSTATEMENT_REASON.max) return "reasonTooLong";

  try {
    await getComposition().reservations.reinstateReservation(
      viewer.userId,
      reservationId,
      reason,
    );
  } catch (error) {
    if (isA(error, "ReinstatementError")) {
      const refusal = (error as { reason?: keyof typeof REINSTATEMENT_OUTCOME })
        .reason;
      return (refusal && REINSTATEMENT_OUTCOME[refusal]) || "refused";
    }
    console.error(
      "reinstateBooking failed unexpectedly",
      { reservationId },
      error,
    );
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What the booking form shows afterwards.
 *
 * Four of these name a field the person filling it in can fix — the dates, the
 * Guest's details, the email, the Unit being taken — and `refused` is
 * everything else. That split is the same one the module makes and for the same
 * reason: a refusal that hides whether a row exists must not be told apart from
 * one that does not, while a length somebody typed is theirs to correct.
 */
export type CreateReservationOutcome =
  | "idle"
  | "done"
  | "unavailable"
  | "occupied"
  | "invalidPeriod"
  | "invalidGuest"
  | "invalidEmail"
  | "invalidArrival"
  | "priceChanged"
  | "notAdmitted"
  | "invalidParticulars"
  | "invalidPlan"
  | "planAfterTerm"
  | "planNotAllowed"
  | "invalidParty"
  | "invalidNotes"
  | "invalidHold"
  | RefusalOutcome;

/**
 * An email that already names a Guest whose name or telephone differs from what
 * was typed: nothing was written, and the desk chooses (blueprint 18.7) between
 * booking that Guest and correcting the address. Its own shape because it
 * carries the Guest to show, which no refusal does.
 */
export interface ExistingGuestPrompt {
  existingGuest: ExistingGuestMatch;
}

/** Only the two the database will accept; anything else is not a stay type. */
function stayType(value: unknown): ReservationStayType | null {
  return value === "guest" || value === "resident" ? value : null;
}

/** An empty optional field is absent, not an empty string. */
function isGender(value: string): value is Gender {
  return (GENDERS as readonly string[]).includes(value);
}

function optional(form: FormData, field: string): string | null {
  const value = String(form.get(field) ?? "").trim();
  return value.length > 0 ? value : null;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * A student's particulars as typed (GP-S1-*, PA-S2-*), every blank absent. A
 * year that is not a number is passed on as one the module refuses, so the
 * desk is told under the same message as any other value out of bounds.
 *
 * Null for a nationality that is not a listed country and a kind of document
 * that is not one: the picker sends neither, so they are a form this screen
 * did not send and are refused like one.
 */
function particularsField(form: FormData): GuestParticulars | null {
  const year = optional(form, "studyYear");
  const nationality = optional(form, "nationality")?.toUpperCase() ?? null;
  const documentType = optional(form, "documentType");
  if (nationality !== null && !isCountryCode(nationality)) return null;
  if (documentType !== null && !isDocumentType(documentType)) return null;
  return {
    dateOfBirth: optional(form, "dateOfBirth"),
    institution: optional(form, "institution"),
    studyYear: year === null ? null : Number(year),
    guardianName: optional(form, "guardianName"),
    guardianPhone: optional(form, "guardianPhone"),
    guardianEmail: optional(form, "guardianEmail"),
    // A checkbox that is on is the default and records nothing, so only the
    // desk turning it off is a decision to keep.
    guardianAlerts:
      form.has("guardianAlertsShown") && !form.has("guardianAlerts")
        ? false
        : null,
    emergencyName: optional(form, "emergencyName"),
    emergencyPhone: optional(form, "emergencyPhone"),
    nationality,
    documentType,
    documentNumber: optional(form, "documentNumber"),
  };
}

/**
 * The payment plan a booking was taken with (PP-S2-*): one amount and one due
 * day per instalment, in the order they were laid out. Null when the form
 * carried none, which is every Guest and every Resident the desk did not plan.
 * Undefined for a form this screen did not send: amounts that are not whole
 * minor units, or one without the other, are refused like one.
 *
 * Whether the plan is a good one (a positive amount, a real day, within the
 * term) is the module's and the database's to say; this only reads the form.
 */
function planField(form: FormData): NewInstalment[] | null | undefined {
  const amounts = form.getAll("planAmountMinor").map(String);
  const days = form.getAll("planDueOn").map(String);
  if (amounts.length !== days.length) return undefined;
  if (amounts.length === 0) return null;
  if (!amounts.every((amount) => /^\d{1,15}$/.test(amount))) return undefined;
  return amounts.map((amount, index) => ({
    amountMinor: Number(amount),
    dueOn: days[index] ?? "",
  }));
}

/** The party a form names, or null for a number the booking cannot hold. */
function partyFields(
  form: FormData,
): { adults: number; children: number } | null {
  const adults = optional(form, "adults");
  const children = optional(form, "children");
  const read = (value: string | null, fallback: number): number =>
    value === null ? fallback : Number(value);
  const party = { adults: read(adults, 1), children: read(children, 0) };
  return Number.isInteger(party.adults) && Number.isInteger(party.children)
    ? party
    : null;
}

/** The booking source a form names; `direct` when it names none, null for one that is not a source. */
function sourceField(form: FormData): DeskBookingSource | null {
  const value = optional(form, "bookingSource");
  if (value === null) return "direct";
  return (BOOKING_SOURCES as readonly string[]).includes(value)
    ? (value as DeskBookingSource)
    : null;
}

/** The outcome a refused booking detail is shown as. */
function detailOutcome(field: BookingDetailField): CreateReservationOutcome {
  switch (field) {
    case "adults":
    case "children":
      return "invalidParty";
    case "notes":
      return "invalidNotes";
    case "holdExpiresOn":
      return "invalidHold";
    default:
      return "refused";
  }
}

/**
 * The expected-arrival field: `undefined` for a form that never carried it, so
 * a caller that knows nothing of the time cannot clear one, and null for a
 * field left empty. The shape is the module's to check.
 */
function expectedArrivalField(form: FormData): string | null | undefined {
  return form.has("expectedArrival")
    ? optional(form, "expectedArrival")
    : undefined;
}

/**
 * Taking a booking, from the Reservations screen.
 *
 * The same funnel as every other write here (ADR 0007), and the same absence of
 * an application check: whether this viewer may book this Unit is decided by
 * `app.can_use_capability` inside the module's statements and by the insert
 * policies, and whether those nights are free is decided by
 * `reservations_no_double_booking`. Nothing on this path asks either question.
 *
 * What it does do is read the form, which is the one job that belongs here.
 */
export async function createReservation(
  _previous: CreateReservationOutcome | ExistingGuestPrompt,
  form: FormData,
): Promise<CreateReservationOutcome | ExistingGuestPrompt> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  const propertyId = String(form.get("property") ?? "");
  const accommodationUnitId = String(form.get("unit") ?? "");
  const type = stayType(form.get("stayType"));
  const guestName = String(form.get("guestName") ?? "").trim();
  const startsOn = String(form.get("startsOn") ?? "");

  // A select with no valid option chosen, or a field the browser let through.
  // `refused` rather than a named field: these are not states a person reaches
  // by typing, so naming one would explain the form to somebody bypassing it.
  if (!propertyId || !accommodationUnitId || !type) return "refused";
  if (guestName.length === 0) return "invalidGuest";

  // What the dialog quoted, both empty for "no price" (ADR 0038). A form this
  // screen did not send — no quote at all, or a malformed one — is refused.
  const quotedRate = String(form.get("quotedRateMinor") ?? "");
  const quotedCurrency = String(form.get("quotedCurrency") ?? "");
  if (!form.has("quotedRateMinor") || !form.has("quotedCurrency")) {
    return "refused";
  }
  if (
    !(quotedRate === "" && quotedCurrency === "") &&
    !(/^\d{1,15}$/.test(quotedRate) && /^[A-Z]{3}$/.test(quotedCurrency))
  ) {
    return "refused";
  }

  // The Guest picked from the suggestions, if one was. An id this screen did
  // not send is refused rather than dropped: dropping it would record a second
  // Guest for a person the desk had said was already on file.
  const pickedGuest = optional(form, "existingGuestId");
  if (pickedGuest !== null && !UUID.test(pickedGuest)) return "refused";

  // Sent only when the room is gendered (RB-S5-16); empty otherwise.
  const genderField = optional(form, "guestGender");
  if (genderField !== null && !isGender(genderField)) return "refused";

  const particulars = particularsField(form);
  if (particulars === null) return "refused";

  const plan = planField(form);
  if (plan === undefined) return "refused";

  const party = partyFields(form);
  if (party === null) return "invalidParty";
  const source = sourceField(form);
  if (source === null) return "refused";
  // A tentative booking is a quote that lapses on the day the desk chose; a
  // confirmed one carries no such day, whatever the form says.
  const tentative = form.get("bookingKind") === "tentative";
  const holdExpiresOn = tentative ? optional(form, "holdExpiresOn") : null;
  if (tentative && holdExpiresOn === null) return "invalidHold";

  const { paymentPlans, reservations } = getComposition();
  try {
    await reservations.createReservation(
      viewer.userId,
      {
        propertyId,
        accommodationUnitId,
        guestName,
        guestEmail: optional(form, "guestEmail"),
        guestPhone: optional(form, "guestPhone"),
        existingGuestId: pickedGuest,
        guestGender: genderField,
        particulars,
        stayType: type,
        startsOn,
        endsOn: optional(form, "endsOn"),
        quotedRateMinor: quotedRate === "" ? null : Number(quotedRate),
        quotedCurrency: quotedCurrency === "" ? null : quotedCurrency,
        expectedArrival: optional(form, "expectedArrival"),
        ...party,
        notes: optional(form, "notes"),
        bookingSource: source,
        holdExpiresOn,
      },
      // The plan is made in the booking's own transaction, so one the database
      // refuses leaves no booking behind (PP-S2-05).
      plan === null
        ? undefined
        : async (tx, { reservationId }) => {
            await paymentPlans.createPaymentPlanWithin(
              tx,
              viewer.userId,
              reservationId,
              plan,
            );
          },
    );
  } catch (error) {
    // Before anything else: nothing was written, and the answer is a Guest to
    // show the desk and not a refusal to explain.
    if (isA(error, "ExistingGuestMatchError")) {
      return {
        existingGuest: (error as { existingGuestMatch: ExistingGuestMatch })
          .existingGuestMatch,
      };
    }
    if (isA(error, "BookingDetailError")) {
      return detailOutcome((error as { field: BookingDetailField }).field);
    }
    if (isA(error, "UnitUnavailableError")) return "unavailable";
    if (isA(error, "UnitHasOccupantError")) return "occupied";
    if (isA(error, "ReservationPeriodError")) return "invalidPeriod";
    // By name, like the rest: `instanceof` is false for an error thrown by a
    // copy of the module that a dev server bundled apart from this file.
    if (isA(error, "GuestDetailsError")) {
      return (error as GuestDetailsError).field === "email"
        ? "invalidEmail"
        : "invalidGuest";
    }
    if (isA(error, "ExpectedArrivalError")) return "invalidArrival";
    if (isA(error, "GuestNotAdmittedError")) return "notAdmitted";
    if (isA(error, "GuestParticularsError")) return "invalidParticulars";
    // The plan the desk laid out, by name like the rest: what to change is in
    // the schedule, and a refusal for anything else is the module's own answer.
    if (isA(error, "PaymentPlanInputError")) return "invalidPlan";
    if (isA(error, "InstalmentAfterTermError")) return "planAfterTerm";
    if (isA(error, "PaymentPlanNotAllowedError")) return "planNotAllowed";
    if (isA(error, "PaymentPlanRefusedError")) return "refused";
    // The dialog is read again with the price that stands now.
    if (isA(error, "PriceChangedError")) {
      revalidateFrontDesk(locale);
      return "priceChanged";
    }
    // Out of reach, unentitled, out of service: the module's own answer, not
    // an incident (RG-S3-09).
    if (isA(error, "ReservationRefusedError")) return "refused";

    // Every refusal this slice raises is named above, so anything left is a
    // lost connection, a schema that moved, or a defect here: said as a fault
    // and recorded — the same line as `reverseCheckIn` above it.
    console.error("createReservation failed unexpectedly", error);
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What cancelling a booking, or marking a no-show, shows afterwards.
 *
 * A refusal is `RefusalOutcome`: already arrived, already ended, not theirs to
 * end, each with its own message, and `refused` only for a booking they cannot
 * read. The reason's length is the viewer's own to correct.
 */
export type EndBookingOutcome =
  "idle" | "done" | "reasonTooShort" | "reasonTooLong" | RefusalOutcome;

async function endBooking(
  form: FormData,
  run: (userId: string, reservationId: string) => Promise<unknown>,
): Promise<EndBookingOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const reservationId = String(form.get("reservation") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  try {
    await run(viewer.userId, reservationId);
  } catch (error) {
    // Out of the module's bounds either way. cancelBooking has already
    // measured both, so reaching this means the two copies of the bounds
    // disagree — and "too short" is the likelier of the two.
    if (isA(error, "ReservationReasonError")) return "reasonTooShort";
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error(
      "ending a booking failed unexpectedly",
      { reservationId },
      error,
    );
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/** Cancelling a booking, with a reason (blueprint 4.4). */
export async function cancelBooking(
  _previous: EndBookingOutcome,
  form: FormData,
): Promise<EndBookingOutcome> {
  // Trimmed, because that is what the module stores and therefore measures.
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < CANCELLATION_REASON.min) return "reasonTooShort";
  if (reason.length > CANCELLATION_REASON.max) return "reasonTooLong";
  return endBooking(form, (userId, reservationId) =>
    getComposition().reservations.cancelReservation(
      userId,
      reservationId,
      reason,
    ),
  );
}

/**
 * What saving a changed booking shows afterwards (amend-booking slice 1).
 *
 * `unavailable`, `occupied` and `notInService` are the Unit's answers the desk
 * can act on by choosing another; `changed` and `priceChanged` re-read the
 * dialog; a refusal says why the booking is not the viewer's to change.
 */
export type ChangeBookingOutcome =
  | "idle"
  | "done"
  | "unavailable"
  | "occupied"
  | "notInService"
  | "invalidPeriod"
  | "invalidNote"
  | "invalidArrival"
  | "priceChanged"
  | "changed"
  | "notAdmitted"
  | RefusalOutcome;

/**
 * Changing a booking that has not arrived: its nights, its Unit, or both.
 *
 * The same funnel as every write here, and the same absence of a check: the
 * command asks for the gates and `front_desk.amend` itself (ADR 0039). What
 * this does is read the form, including the version and quote the dialog was
 * shown, which travel back so that a booking somebody else just changed, or a
 * price that moved, refuses the save rather than being overwritten.
 */
export async function changeBooking(
  _previous: ChangeBookingOutcome,
  form: FormData,
): Promise<ChangeBookingOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  const reservationId = String(form.get("reservation") ?? "");
  const accommodationUnitId = String(form.get("unit") ?? "");
  const version = Number(form.get("version"));
  const quotedRate = String(form.get("quotedRateMinor") ?? "");
  const quotedCurrency = String(form.get("quotedCurrency") ?? "");
  if (
    !reservationId ||
    !accommodationUnitId ||
    !Number.isInteger(version) ||
    version < 0 ||
    !form.has("quotedRateMinor") ||
    !form.has("quotedCurrency")
  ) {
    return "refused";
  }
  if (
    !(quotedRate === "" && quotedCurrency === "") &&
    !(/^\d{1,15}$/.test(quotedRate) && /^[A-Z]{3}$/.test(quotedCurrency))
  ) {
    return "refused";
  }
  const note = String(form.get("note") ?? "").trim();
  // Characters, not UTF-16 units, as the module and the audit record count.
  const noteLength = [...note].length;
  if (noteLength > 0 && (noteLength < 3 || noteLength > 500)) {
    return "invalidNote";
  }

  try {
    await getComposition().reservations.amendBooking(viewer.userId, {
      reservationId,
      startsOn: String(form.get("startsOn") ?? ""),
      endsOn: optional(form, "endsOn"),
      accommodationUnitId,
      version,
      quotedRateMinor: quotedRate === "" ? null : Number(quotedRate),
      quotedCurrency: quotedCurrency === "" ? null : quotedCurrency,
      expectedArrival: expectedArrivalField(form),
      note: note.length === 0 ? null : note,
    });
  } catch (error) {
    if (isA(error, "UnitUnavailableError")) return "unavailable";
    if (isA(error, "UnitHasOccupantError")) return "occupied";
    if (isA(error, "UnitNotInServiceError")) return "notInService";
    if (isA(error, "ReservationPeriodError")) return "invalidPeriod";
    if (isA(error, "ExpectedArrivalError")) return "invalidArrival";
    if (isA(error, "PriceChangedError")) return "priceChanged";
    if (isA(error, "GuestNotAdmittedError")) return "notAdmitted";
    if (isA(error, "ChangeNoteError")) return "invalidNote";
    if (isA(error, "BookingChangedError")) {
      revalidateFrontDesk(locale);
      return "changed";
    }
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error(
      "changeBooking failed unexpectedly",
      { reservationId },
      error,
    );
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What saving a changed departure shows afterwards (amend-booking slice 2).
 * `occupied` is a booking holding a night the extension would add; the rest
 * mean what they mean for a changed booking.
 */
export type ChangeDepartureOutcome =
  | "idle"
  | "done"
  | "occupied"
  | "invalidPeriod"
  | "invalidNote"
  | "changed"
  | RefusalOutcome;

/**
 * Extending or shortening an in-house Guest's Stay, or giving an open-ended
 * one an end. The command checks the caller and the dates (ADR 0039); this
 * reads the form, with the version the dialog was shown.
 */
export async function changeDeparture(
  _previous: ChangeDepartureOutcome,
  form: FormData,
): Promise<ChangeDepartureOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  const stayId = String(form.get("stay") ?? "");
  const version = Number(form.get("version"));
  if (
    !stayId ||
    !form.has("version") ||
    !Number.isInteger(version) ||
    version < 0
  ) {
    return "refused";
  }
  const note = String(form.get("note") ?? "").trim();
  const noteLength = [...note].length;
  if (noteLength > 0 && (noteLength < 3 || noteLength > 500)) {
    return "invalidNote";
  }

  try {
    await getComposition().reservations.changeDeparture(viewer.userId, {
      stayId,
      endsOn: optional(form, "endsOn"),
      version,
      note: note.length === 0 ? null : note,
    });
  } catch (error) {
    if (isA(error, "UnitHasOccupantError")) return "occupied";
    if (isA(error, "ReservationPeriodError")) return "invalidPeriod";
    if (isA(error, "ChangeNoteError")) return "invalidNote";
    if (isA(error, "BookingChangedError")) {
      revalidateFrontDesk(locale);
      return "changed";
    }
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error("changeDeparture failed unexpectedly", { stayId }, error);
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What saving a move shows afterwards (amend-booking slice 3). `notReady`,
 * `occupied`, `unavailable` and `notInService` are the room's answers, which
 * the desk acts on by choosing another; `changed` reads the dialog again.
 */
export type MoveGuestOutcome =
  | "idle"
  | "done"
  | "notReady"
  | "occupied"
  | "unavailable"
  | "notInService"
  | "invalidNote"
  | "changed"
  | "notAdmitted"
  | RefusalOutcome;

function moveReason(value: FormDataEntryValue | null): MoveReason | null {
  return (MOVE_REASONS as readonly string[]).includes(String(value))
    ? (String(value) as MoveReason)
    : null;
}

/**
 * Moving an in-house Guest to another Unit. The command checks the caller, the
 * room and readiness (ADR 0039); this reads the form, with the version the
 * dialog was shown.
 */
export async function moveGuest(
  _previous: MoveGuestOutcome,
  form: FormData,
): Promise<MoveGuestOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "failed";

  const stayId = String(form.get("stay") ?? "");
  const accommodationUnitId = String(form.get("unit") ?? "");
  const reason = moveReason(form.get("reason"));
  const version = Number(form.get("version"));
  if (
    !stayId ||
    !accommodationUnitId ||
    !reason ||
    !form.has("version") ||
    !Number.isInteger(version) ||
    version < 0
  ) {
    return "refused";
  }
  const note = String(form.get("note") ?? "").trim();
  const noteLength = [...note].length;
  if (
    (reason === "other" && noteLength === 0) ||
    (noteLength > 0 && (noteLength < 3 || noteLength > 500))
  ) {
    return "invalidNote";
  }

  try {
    await getComposition().reservations.moveGuest(viewer.userId, {
      stayId,
      accommodationUnitId,
      reason,
      note: noteLength === 0 ? null : note,
      version,
    });
  } catch (error) {
    if (isNotReady(error)) return "notReady";
    if (isA(error, "UnitHasOccupantError")) return "occupied";
    if (isA(error, "UnitUnavailableError")) return "unavailable";
    if (isA(error, "UnitNotInServiceError")) return "notInService";
    if (isA(error, "GuestNotAdmittedError")) return "notAdmitted";
    if (isA(error, "ChangeNoteError")) return "invalidNote";
    if (isA(error, "BookingChangedError")) {
      revalidateFrontDesk(locale);
      return "changed";
    }
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error("moveGuest failed unexpectedly", { stayId }, error);
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/** Recording that somebody booked for tonight or earlier never came. */
export async function markNoShow(
  _previous: EndBookingOutcome,
  form: FormData,
): Promise<EndBookingOutcome> {
  return endBooking(form, (userId, reservationId) =>
    getComposition().reservations.markNoShow(userId, reservationId),
  );
}

/** What confirming a quote, or letting the lapsed ones go, shows afterwards. */
export type QuoteOutcome =
  | "idle"
  | "done"
  | "lapsed"
  | "unitTaken"
  | "nightsPassed"
  | "notInService"
  | "notAQuote"
  | "refused"
  | "signedOut"
  | "failed";

const QUOTE_OUTCOME: Record<string, QuoteOutcome> = {
  not_a_quote: "notAQuote",
  lapsed: "lapsed",
  unit_taken: "unitTaken",
  nights_passed: "nightsPassed",
  unit_not_in_service: "notInService",
  not_permitted: "refused",
};

/**
 * Turns a live quote into a booking. A quote never held its Unit, so the
 * database asks whether it is still free and says why not: the dates were
 * lapsed, somebody took the room, the nights are gone.
 */
export async function confirmQuote(
  _previous: QuoteOutcome,
  form: FormData,
): Promise<QuoteOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const reservationId = String(form.get("reservation") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale) || !UUID.test(reservationId)) return "refused";

  try {
    await getComposition().reservations.confirmQuote(
      viewer.userId,
      reservationId,
    );
  } catch (error) {
    if (isA(error, "QuoteError")) {
      const reason = (error as { reason?: string }).reason ?? "";
      return QUOTE_OUTCOME[reason] ?? "refused";
    }
    console.error("confirmQuote failed unexpectedly", { reservationId }, error);
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/** Cancels the Property's lapsed quotes, so their dates read as free again. */
export async function releaseLapsedQuotes(
  _previous: QuoteOutcome,
  form: FormData,
): Promise<QuoteOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "signedOut";

  const propertyId = String(form.get("property") ?? "");
  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale) || !UUID.test(propertyId)) return "refused";

  try {
    await getComposition().reservations.releaseExpiredHolds(
      viewer.userId,
      propertyId,
    );
  } catch (error) {
    if (isA(error, "QuoteError")) return "refused";
    console.error(
      "releaseLapsedQuotes failed unexpectedly",
      { propertyId },
      error,
    );
    return "failed";
  }

  revalidateFrontDesk(locale);
  return "done";
}

/**
 * What the group booking form shows afterwards.
 *
 * `room` is the line that stopped it, from zero, with the reason that room
 * would have given alone: the whole group was rolled back, and the form marks
 * the line.
 */
export type CreateGroupOutcome =
  | { status: "idle" }
  | { status: "done"; code: string; rooms: number }
  | { status: "room"; room: number; reason: CreateReservationOutcome }
  | { status: "existingGuest"; existingGuest: ExistingGuestMatch }
  | {
      status: "invalid";
      reason:
        "name" | "company" | "notes" | "rooms" | "contact" | "period" | "party";
    }
  | { status: "signedOut" }
  | { status: "refused" }
  | { status: "failed" };

/** The refusal a single room gives, as the booking form says it. */
function roomOutcome(error: unknown): CreateReservationOutcome | null {
  if (isA(error, "UnitUnavailableError")) return "unavailable";
  if (isA(error, "UnitHasOccupantError")) return "occupied";
  if (isA(error, "GuestNotAdmittedError")) return "notAdmitted";
  if (isA(error, "PriceChangedError")) return "priceChanged";
  if (isA(error, "ReservationPeriodError")) return "invalidPeriod";
  if (isA(error, "GuestDetailsError")) return "invalidGuest";
  if (isA(error, "BookingDetailError")) {
    return detailOutcome((error as { field: BookingDetailField }).field);
  }
  if (isA(error, "ReservationRefusedError")) return "refused";
  return null;
}

export async function createBookingGroup(
  _previous: CreateGroupOutcome,
  form: FormData,
): Promise<CreateGroupOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { status: "signedOut" };

  const locale = String(form.get("locale") ?? "");
  const propertyId = String(form.get("property") ?? "");
  if (!isSupportedLocale(locale) || !UUID.test(propertyId)) {
    return { status: "refused" };
  }

  const units = form.getAll("unit").map(String);
  const rates = form.getAll("quotedRateMinor").map(String);
  const currencies = form.getAll("quotedCurrency").map(String);
  if (
    units.length === 0 ||
    rates.length !== units.length ||
    currencies.length !== units.length ||
    !units.every((unit) => UUID.test(unit))
  ) {
    return { status: "invalid", reason: "rooms" };
  }
  const quoted = units.map((_unit, index) => ({
    rate: rates[index] ?? "",
    currency: currencies[index] ?? "",
  }));
  if (
    !quoted.every(
      ({ rate, currency }) =>
        (rate === "" && currency === "") ||
        (/^\d{1,15}$/.test(rate) && /^[A-Z]{3}$/.test(currency)),
    )
  ) {
    return { status: "refused" };
  }

  const contactName = String(form.get("guestName") ?? "").trim();
  if (contactName.length === 0) return { status: "invalid", reason: "contact" };
  const pickedGuest = optional(form, "existingGuestId");
  if (pickedGuest !== null && !UUID.test(pickedGuest))
    return { status: "refused" };
  const source = sourceField(form);
  if (source === null) return { status: "refused" };
  const adults = form.getAll("adults").map(String);
  const children = form.getAll("children").map(String);

  const startsOn = String(form.get("startsOn") ?? "");
  const endsOn = String(form.get("endsOn") ?? "");
  if (startsOn === "" || endsOn === "")
    return { status: "invalid", reason: "period" };

  try {
    const created = await getComposition().reservations.createBookingGroup(
      viewer.userId,
      {
        propertyId,
        groupName: String(form.get("groupName") ?? ""),
        companyName: optional(form, "companyName"),
        notes: optional(form, "notes"),
        contact: {
          existingGuestId: pickedGuest,
          guestName: contactName,
          guestEmail: optional(form, "guestEmail"),
          guestPhone: optional(form, "guestPhone"),
        },
        startsOn,
        endsOn,
        bookingSource: source,
        rooms: units.map((accommodationUnitId, index) => ({
          accommodationUnitId,
          quotedRateMinor:
            quoted[index]?.rate === "" ? null : Number(quoted[index]?.rate),
          quotedCurrency:
            quoted[index]?.currency === ""
              ? null
              : (quoted[index]?.currency ?? null),
          ...(adults[index] ? { adults: Number(adults[index]) } : {}),
          ...(children[index] ? { children: Number(children[index]) } : {}),
        })),
      },
    );
    revalidateFrontDesk(locale);
    return {
      status: "done",
      code: created.code,
      rooms: created.reservations.length,
    };
  } catch (error) {
    if (isA(error, "ExistingGuestMatchError")) {
      return {
        status: "existingGuest",
        existingGuest: (error as { existingGuestMatch: ExistingGuestMatch })
          .existingGuestMatch,
      };
    }
    if (isA(error, "BookingGroupRoomError")) {
      const { room, refusal } = error as { room: number; refusal: unknown };
      const reason = roomOutcome(refusal);
      if (reason === null) {
        console.error(
          "createBookingGroup room failed unexpectedly",
          { room },
          refusal,
        );
        return { status: "failed" };
      }
      if (reason === "priceChanged") revalidateFrontDesk(locale);
      return { status: "room", room, reason };
    }
    if (isA(error, "BookingDetailError")) {
      const field = (error as { field: BookingDetailField }).field;
      if (field === "groupName") return { status: "invalid", reason: "name" };
      if (field === "companyName")
        return { status: "invalid", reason: "company" };
      if (field === "notes") return { status: "invalid", reason: "notes" };
      if (field === "rooms") return { status: "invalid", reason: "rooms" };
      return { status: "invalid", reason: "party" };
    }
    if (isA(error, "ReservationPeriodError"))
      return { status: "invalid", reason: "period" };
    if (isA(error, "GuestDetailsError"))
      return { status: "invalid", reason: "contact" };
    if (isA(error, "ReservationRefusedError")) return { status: "refused" };
    console.error(
      "createBookingGroup failed unexpectedly",
      { propertyId },
      error,
    );
    return { status: "failed" };
  }
}
