"use server";

import { revalidatePath } from "next/cache";
import { GENDERS, type Gender } from "@ranza/core";
import { isSupportedLocale } from "@ranza/i18n";
import {
  GUEST_NOTE_VISIBILITIES,
  type GuestField,
  type GuestNoteVisibility,
  type GuestPreferences,
  type GuestRefusal,
  type MergePreview,
} from "@ranza/guests";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Guest 360 commands, from the Guests screen.
 *
 * The same funnel as every write here (ADR 0007): the session is resolved, the
 * form is read, the module runs the command inside a request context, and the
 * database decides — the five gates, the permission, the policy. Nothing on
 * this path asks whether the viewer may; a refusal arrives as a refusal and is
 * shown as one, and anything that is not a refusal is a fault and is recorded.
 */

/** What a Guest 360 form shows afterwards. */
export type GuestOutcome =
  | { status: "idle" }
  | { status: "done" }
  | { status: "signedOut" }
  | { status: "failed" }
  | { status: "refused"; refusal: GuestRefusal; field?: GuestField };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(form: FormData, field: string): string {
  return String(form.get(field) ?? "").trim();
}

function optional(form: FormData, field: string): string | null {
  const value = text(form, field);
  return value === "" ? null : value;
}

function isGender(value: string): value is Gender {
  return (GENDERS as readonly string[]).includes(value);
}

function isVisibility(value: string): value is GuestNoteVisibility {
  return (GUEST_NOTE_VISIBILITIES as readonly string[]).includes(value);
}

/** By name, like every action here: a dev server can hold two copies of a module. */
function commandRefusal(
  error: unknown,
): { refusal: GuestRefusal; field?: GuestField } | null {
  if (!(error instanceof Error) || error.name !== "GuestCommandError") {
    return null;
  }
  const { refusal, field } = error as unknown as {
    refusal: GuestRefusal;
    field?: GuestField;
  };
  return field ? { refusal, field } : { refusal };
}

function revalidateGuests(locale: string, guestId?: string): void {
  revalidatePath(`/${locale}/guests`);
  if (guestId) revalidatePath(`/${locale}/guests/${guestId}`);
}

/**
 * Runs one command and turns its outcome into what the form shows. The one
 * place a failure is reported, so no command can swallow one.
 */
async function run(
  name: string,
  subject: Record<string, string>,
  command: (userId: string) => Promise<void>,
  after: () => void,
): Promise<GuestOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { status: "signedOut" };
  try {
    await command(viewer.userId);
  } catch (error: unknown) {
    const refusal = commandRefusal(error);
    if (refusal) return { status: "refused", ...refusal };
    console.error(`${name} failed unexpectedly`, subject, error);
    return { status: "failed" };
  }
  after();
  return { status: "done" };
}

/** The preferences a form lists as paired `preferenceKey` / `preferenceValue` fields. */
function preferencesField(form: FormData): GuestPreferences | null {
  const keys = form.getAll("preferenceKey").map(String);
  const values = form.getAll("preferenceValue").map(String);
  const pairs: GuestPreferences = {};
  keys.forEach((key, index) => {
    const name = key.trim();
    const value = (values[index] ?? "").trim();
    if (name !== "" && value !== "") pairs[name] = value;
  });
  return Object.keys(pairs).length === 0 ? null : pairs;
}

export async function saveGuestProfile(
  _previous: GuestOutcome,
  form: FormData,
): Promise<GuestOutcome> {
  const locale = text(form, "locale");
  const guestId = text(form, "guestId");
  const gender = text(form, "gender");
  if (!isSupportedLocale(locale) || !UUID.test(guestId)) {
    return { status: "refused", refusal: "not_permitted" };
  }
  if (gender !== "" && !isGender(gender)) {
    return { status: "refused", refusal: "invalid" };
  }
  return run(
    "saveGuestProfile",
    { guestId },
    async (userId) => {
      await getComposition().guests.update(userId, guestId, {
        fullName: text(form, "fullName"),
        email: optional(form, "email"),
        phone: optional(form, "phone"),
        gender: gender === "" ? null : (gender as Gender),
        preferences: preferencesField(form),
        accessibilityNotes: optional(form, "accessibilityNotes"),
        marketingConsent: form.get("marketingConsent") === "on",
        reason: text(form, "reason"),
      });
    },
    () => revalidateGuests(locale, guestId),
  );
}

export async function addGuestNote(
  _previous: GuestOutcome,
  form: FormData,
): Promise<GuestOutcome> {
  const locale = text(form, "locale");
  const guestId = text(form, "guestId");
  const propertyId = text(form, "propertyId");
  const visibility = text(form, "visibility");
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(guestId) ||
    !UUID.test(propertyId) ||
    !isVisibility(visibility)
  ) {
    return { status: "refused", refusal: "not_permitted" };
  }
  return run(
    "addGuestNote",
    { guestId },
    async (userId) => {
      await getComposition().guests.addNote(userId, {
        guestId,
        propertyId,
        visibility,
        body: text(form, "body"),
      });
    },
    () => revalidateGuests(locale, guestId),
  );
}

export async function setGuestLegalHold(
  _previous: GuestOutcome,
  form: FormData,
): Promise<GuestOutcome> {
  const locale = text(form, "locale");
  const guestId = text(form, "guestId");
  if (!isSupportedLocale(locale) || !UUID.test(guestId)) {
    return { status: "refused", refusal: "not_permitted" };
  }
  const hold = text(form, "hold") === "true";
  return run(
    "setGuestLegalHold",
    { guestId },
    (userId) =>
      getComposition().guests.setLegalHold(
        userId,
        guestId,
        hold,
        text(form, "reason"),
      ),
    () => revalidateGuests(locale, guestId),
  );
}

export async function setGuestConsent(
  _previous: GuestOutcome,
  form: FormData,
): Promise<GuestOutcome> {
  const locale = text(form, "locale");
  const guestId = text(form, "guestId");
  if (!isSupportedLocale(locale) || !UUID.test(guestId)) {
    return { status: "refused", refusal: "not_permitted" };
  }
  const consent = text(form, "consent") === "true";
  return run(
    "setGuestConsent",
    { guestId },
    async (userId) => {
      await getComposition().guests.setConsent(
        userId,
        guestId,
        consent,
        text(form, "reason"),
      );
    },
    () => revalidateGuests(locale, guestId),
  );
}

export async function anonymizeGuest(
  _previous: GuestOutcome,
  form: FormData,
): Promise<GuestOutcome> {
  const locale = text(form, "locale");
  const guestId = text(form, "guestId");
  if (!isSupportedLocale(locale) || !UUID.test(guestId)) {
    return { status: "refused", refusal: "not_permitted" };
  }
  // The second press of a two-step act: the form carries the box the person
  // ticked to say they have read what it does, and nothing else does.
  if (form.get("understood") !== "on") {
    return { status: "refused", refusal: "invalid" };
  }
  return run(
    "anonymizeGuest",
    { guestId },
    async (userId) => {
      await getComposition().guests.anonymize(
        userId,
        guestId,
        text(form, "reason"),
      );
    },
    () => revalidateGuests(locale, guestId),
  );
}

/** What previewing a merge answers: the counts and conflicts, or why not. */
export type MergePreviewOutcome =
  | { status: "ready"; preview: MergePreview }
  | { status: "signedOut" }
  | { status: "failed" }
  | { status: "refused"; refusal: GuestRefusal };

export async function previewGuestMerge(
  survivorGuestId: string,
  duplicateGuestId: string,
): Promise<MergePreviewOutcome> {
  if (!UUID.test(survivorGuestId) || !UUID.test(duplicateGuestId)) {
    return { status: "refused", refusal: "not_permitted" };
  }
  const viewer = await currentViewer();
  if (!viewer) return { status: "signedOut" };
  try {
    const preview = await getComposition().guests.previewMerge(
      viewer.userId,
      survivorGuestId,
      duplicateGuestId,
    );
    return { status: "ready", preview };
  } catch (error: unknown) {
    const refusal = commandRefusal(error);
    if (refusal) return { status: "refused", refusal: refusal.refusal };
    console.error(
      "previewGuestMerge failed unexpectedly",
      { survivorGuestId, duplicateGuestId },
      error,
    );
    return { status: "failed" };
  }
}

export async function mergeGuests(
  _previous: GuestOutcome,
  form: FormData,
): Promise<GuestOutcome> {
  const locale = text(form, "locale");
  const survivor = text(form, "survivorGuestId");
  const duplicate = text(form, "duplicateGuestId");
  if (
    !isSupportedLocale(locale) ||
    !UUID.test(survivor) ||
    !UUID.test(duplicate)
  ) {
    return { status: "refused", refusal: "not_permitted" };
  }
  return run(
    "mergeGuests",
    { survivor, duplicate },
    async (userId) => {
      await getComposition().guests.merge(
        userId,
        survivor,
        duplicate,
        text(form, "reason"),
      );
    },
    () => {
      revalidateGuests(locale, survivor);
      revalidatePath(`/${locale}/reservations`);
    },
  );
}
