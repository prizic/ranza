"use server";

import { isSupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import { inviteToPortal } from "./portal-invitation-actions";
import { requireViewer } from "./viewer";

/**
 * Inviting the Residents an import made to the Portal, in one press (IMP-DEF-04).
 *
 * Each Resident is invited exactly as the desk invites one from their booking:
 * `inviteToPortal` asks the database, which decides who may invite and whether
 * the Portal is on, and queues the email through `@ranza/adapter-notifications`.
 * A Resident already connected is not offered, and one with no address is
 * counted so the person pressing the button is told how many to reach another
 * way. Done in turn and bounded, because each invitation withdraws the live link
 * of the Guest it is for and nothing else.
 */

/** The most one press invites, so a large import is finished in several. */
const INVITE_BATCH_LIMIT = 100;

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type InviteImportedOutcome =
  | {
      status: "done";
      invited: number;
      emailed: number;
      withoutEmail: number;
      refused: number;
      failed: number;
      /** Residents still to invite after this press. */
      remaining: number;
    }
  | { status: "no_address" }
  | { status: "refused" };

export async function inviteImportedResidents(
  locale: string,
  importId: string,
): Promise<InviteImportedOutcome> {
  if (!isSupportedLocale(locale) || !UUID.test(importId)) {
    return { status: "refused" };
  }
  const viewer = await requireViewer(locale);
  let candidates: { reservationIds: string[]; withoutEmail: number };
  try {
    candidates = await getComposition().imports.residentsToInvite(
      viewer.userId,
      importId,
    );
  } catch (error: unknown) {
    console.error(
      "import_invites.read_failed",
      { importId, userId: viewer.userId },
      error,
    );
    return { status: "refused" };
  }

  const batch = candidates.reservationIds.slice(0, INVITE_BATCH_LIMIT);
  const result = { invited: 0, emailed: 0, refused: 0, failed: 0 };
  for (const reservationId of batch) {
    const outcome = await inviteToPortal(locale, reservationId);
    if (outcome.status === "no_address") return { status: "no_address" };
    if (outcome.status === "issued") {
      result.invited += 1;
      if (outcome.email === "queued") result.emailed += 1;
    } else if (outcome.status === "refused") {
      result.refused += 1;
    } else {
      result.failed += 1;
    }
  }
  console.info("import_invites.done", {
    importId,
    userId: viewer.userId,
    ...result,
    withoutEmail: candidates.withoutEmail,
  });
  return {
    status: "done",
    ...result,
    withoutEmail: candidates.withoutEmail,
    remaining: candidates.reservationIds.length - batch.length,
  };
}
