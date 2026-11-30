import "server-only";
import { FRONT_DESK_CAPABILITY } from "@ranza/reservations";
import type {
  DuplicateCandidate,
  GuestDirectoryPage,
  GuestDirectoryStatus,
  GuestNoteVisibility,
} from "@ranza/guests";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * What the Guests screen reads (ADR 0071).
 *
 * Every read runs in the viewer's request context, so the policies choose the
 * rows. The flags below are presentation: which buttons to offer. Each command
 * is refused again by the database for anybody who should not have been
 * offered it.
 */

/** What the viewer may do about Guests at one Property. */
export interface GuestAccess {
  mayEdit: boolean;
  mayMerge: boolean;
  mayManagePrivacy: boolean;
  /** Folios and balances are shown only to who manages them. */
  mayReadFolios: boolean;
  /** The visibilities the viewer may write a note under. */
  noteVisibilities: readonly GuestNoteVisibility[];
}

const NO_ACCESS: GuestAccess = {
  mayEdit: false,
  mayMerge: false,
  mayManagePrivacy: false,
  mayReadFolios: false,
  noteVisibilities: [],
};

export async function guestAccess(propertyId: string): Promise<GuestAccess> {
  const viewer = await currentViewer();
  if (!viewer) return NO_ACCESS;

  const asked = [
    "guests.edit",
    "guests.merge",
    "guests.privacy_manage",
    "finance.manage_folio",
    "front_desk.book",
    "guests.read_management_notes",
    "finance.view_ledger",
  ] as const;
  const reached = await getComposition().core.listPermittedPropertiesByGate(
    viewer.userId,
    asked.map((permission) => ({
      permissions: [permission],
      capability: FRONT_DESK_CAPABILITY,
    })),
  );
  const holds = (permission: (typeof asked)[number]) =>
    (reached[asked.indexOf(permission)] ?? []).some(
      (property) => property.propertyId === propertyId,
    );

  return {
    mayEdit: holds("guests.edit"),
    mayMerge: holds("guests.merge"),
    mayManagePrivacy: holds("guests.privacy_manage"),
    mayReadFolios: holds("finance.manage_folio"),
    noteVisibilities: [
      ...(holds("front_desk.book") ? (["front_desk"] as const) : []),
      ...(holds("guests.read_management_notes")
        ? (["management"] as const)
        : []),
      ...(holds("finance.view_ledger") ? (["finance"] as const) : []),
    ],
  };
}

export async function guestDirectory(query: {
  organizationId: string;
  text: string;
  status: GuestDirectoryStatus;
}): Promise<GuestDirectoryPage> {
  const viewer = await currentViewer();
  if (!viewer) return { entries: [], total: 0 };
  return getComposition().guests.search(viewer.userId, {
    ...query,
    limit: 50,
  });
}

/**
 * Pairs the viewer may review. Empty for a role that may not merge, which is
 * the database's refusal (`guests.merge`) read as "nothing to show", and not an
 * error: the banner simply is not there.
 */
export async function guestDuplicates(
  organizationId: string,
): Promise<DuplicateCandidate[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  try {
    return await getComposition().guests.duplicateCandidates(
      viewer.userId,
      organizationId,
    );
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "GuestCommandError") return [];
    console.error(
      "guestDuplicates failed unexpectedly",
      { organizationId },
      error,
    );
    throw error;
  }
}

export async function guestProfile(guestId: string) {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().guests.profile(viewer.userId, guestId);
}
