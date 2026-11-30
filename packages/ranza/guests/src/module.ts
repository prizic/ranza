import { withOrganizationContext } from "@ranza/db";
import {
  addNoteWithin,
  anonymizeGuestWithin,
  listDuplicateCandidatesWithin,
  mergeGuestsWithin,
  previewMergeWithin,
  setLegalHoldWithin,
  updateGuestWithin,
  type GuestEdit,
  type NewGuestNote,
} from "./commands";
import type { GuestsDeps } from "./ports";
import type { GuestWriteClient } from "./write";
import {
  listNotesWithin,
  readPrivacyWithin,
  readProfileWithin,
  searchDirectoryWithin,
  type GuestDirectoryQuery,
} from "./profile";

/**
 * Guest 360: the people an Organization has served, found, read as a whole,
 * corrected, noted, held, merged and erased (blueprint 4.6, 18.7; ADR 0071).
 *
 * Like every Ranza module this one owns no authorization logic. The policies
 * and the commands' own gate checks decide, in the database, and each function
 * here runs inside a request context and lets them answer. A refusal comes back
 * as a `GuestCommandError` naming what the desk can do about it.
 */
export function createGuestsModule(deps: GuestsDeps) {
  const run = <T>(userId: string, work: (tx: GuestWriteClient) => Promise<T>) =>
    withOrganizationContext(deps.db, { userId }, work);

  return {
    /** The directory, filtered by the database; the policy chooses the rows. */
    search: (userId: string, query: GuestDirectoryQuery) =>
      run(userId, (tx) => searchDirectoryWithin(tx, query)),

    /**
     * One Guest, their notes and their privacy state, in one transaction so
     * the three agree. Null when the Guest is out of reach. The privacy state
     * is null for a caller without `guests.privacy_manage`.
     */
    profile: (userId: string, guestId: string) =>
      run(userId, async (tx) => {
        const profile = await readProfileWithin(tx, guestId);
        if (!profile) return null;
        const [notes, privacy] = await Promise.all([
          listNotesWithin(tx, guestId),
          readPrivacyWithin(tx, guestId),
        ]);
        return { profile, notes, privacy };
      }),

    update: (userId: string, guestId: string, edit: GuestEdit) =>
      run(userId, (tx) => updateGuestWithin(tx, guestId, edit)),

    addNote: (userId: string, note: NewGuestNote) =>
      run(userId, (tx) => addNoteWithin(tx, note)),

    setLegalHold: (
      userId: string,
      guestId: string,
      hold: boolean,
      reason: string,
    ) => run(userId, (tx) => setLegalHoldWithin(tx, guestId, hold, reason)),

    anonymize: (userId: string, guestId: string, reason: string) =>
      run(userId, (tx) => anonymizeGuestWithin(tx, guestId, reason)),

    duplicateCandidates: (userId: string, organizationId: string) =>
      run(userId, (tx) => listDuplicateCandidatesWithin(tx, organizationId)),

    previewMerge: (userId: string, survivorId: string, duplicateId: string) =>
      run(userId, (tx) => previewMergeWithin(tx, survivorId, duplicateId)),

    merge: (
      userId: string,
      survivorId: string,
      duplicateId: string,
      reason: string,
    ) =>
      run(userId, (tx) =>
        mergeGuestsWithin(tx, survivorId, duplicateId, reason),
      ),
  };
}

export type GuestsModule = ReturnType<typeof createGuestsModule>;
