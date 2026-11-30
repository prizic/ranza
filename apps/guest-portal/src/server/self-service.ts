import "server-only";
import { notFound } from "next/navigation";
import {
  LEAVE_REASON,
  REQUEST_DETAILS,
  REQUEST_TITLE,
  ResidentRefusedError,
  SERVICE_CATEGORIES,
} from "@ranza/stays";
import type {
  Announcement,
  InstalmentRow,
  OwnFault,
  OwnLeaveRequest,
  OwnServiceRequest,
  PortalInfo,
  StatementLine,
} from "@ranza/stays";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import type { Viewer } from "./viewer";

/**
 * What a Resident reads of their own Stay beyond the Stay itself (RANZ-97).
 *
 * Every read is made as the viewer and against one Stay id, and the database
 * proves in its own body that the Stay is theirs (ADR 0009): this file never
 * decides who may see what, it only asks. It is also where the Portal's page
 * code reaches the module's values, which `.dependency-cruiser.cjs` allows
 * nowhere else — categories and length limits are handed to the screens from
 * here as props.
 */

export const serviceCategories = SERVICE_CATEGORIES;

/** The database's own limits, so a form refuses what the table would. */
export const limits = {
  title: REQUEST_TITLE,
  details: REQUEST_DETAILS,
  reason: LEAVE_REASON,
  place: { max: 120 },
} as const;

/**
 * A failure as the log may carry it: the kind of error and the database's own
 * code, never its message. A driver error quotes the statement and its
 * parameters, which are what the Resident typed.
 */
export function describeFailure(error: unknown): {
  errorName: string;
  code?: string;
} {
  const name = error instanceof Error ? error.name : typeof error;
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : undefined;
  return code === undefined ? { errorName: name } : { errorName: name, code };
}

/**
 * A page's own read. A refusal is the Portal's ambiguous "nothing here for you"
 * and becomes a not-found page; anything else is a defect, and is left to
 * throw so the error boundary and `onRequestError` record it with its digest.
 */
async function pageRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error: unknown) {
    if (error instanceof ResidentRefusedError) notFound();
    throw error;
  }
}

/**
 * A read on the Stay page that is not the Stay: the Wi-Fi card and the notices.
 * A Resident whose Wi-Fi name could not be read should still see their room, so
 * a failure is recorded and answered with nothing, as a brand that cannot be
 * read is (`stayBrands`). A refusal is not a failure and is not recorded.
 */
async function secondaryRead<T>(
  operation: string,
  fallback: T,
  read: () => Promise<T>,
): Promise<T> {
  try {
    return await read();
  } catch (error: unknown) {
    if (error instanceof ResidentRefusedError) return fallback;
    telemetry().logger.error("portal.read_failed", {
      operation,
      meta: describeFailure(error),
    });
    return fallback;
  }
}

const stays = () => getComposition().stays;

export function readPortalInfo(
  viewer: Viewer,
  stayId: string,
): Promise<PortalInfo | null> {
  return secondaryRead("portal_info.read", null, () =>
    stays().readPortalInfo(viewer.userId, stayId),
  );
}

/** Notices that need an answer first (urgent, then the rest), the newest first within each. */
const SEVERITY_ORDER = { urgent: 0, important: 1, info: 2 } as const;

export function byImportance(notices: readonly Announcement[]): Announcement[] {
  return [...notices].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      b.publishedAt.localeCompare(a.publishedAt),
  );
}

export function readAnnouncementsQuietly(
  viewer: Viewer,
  stayId: string,
): Promise<Announcement[]> {
  return secondaryRead("announcements.list", [], async () =>
    byImportance(await stays().listAnnouncements(viewer.userId, stayId)),
  );
}

export function readAnnouncements(
  viewer: Viewer,
  stayId: string,
): Promise<Announcement[]> {
  return pageRead(async () =>
    byImportance(await stays().listAnnouncements(viewer.userId, stayId)),
  );
}

export function readServiceRequests(
  viewer: Viewer,
  stayId: string,
): Promise<OwnServiceRequest[]> {
  return pageRead(() => stays().listServiceRequests(viewer.userId, stayId));
}

export function readFaults(
  viewer: Viewer,
  stayId: string,
): Promise<OwnFault[]> {
  return pageRead(() => stays().listFaults(viewer.userId, stayId));
}

export function readLeaveRequests(
  viewer: Viewer,
  stayId: string,
): Promise<OwnLeaveRequest[]> {
  return pageRead(() => stays().listLeaveRequests(viewer.userId, stayId));
}

export function readStatement(
  viewer: Viewer,
  stayId: string,
): Promise<StatementLine[]> {
  return pageRead(() => stays().readStatement(viewer.userId, stayId));
}

export function readInstalments(
  viewer: Viewer,
  stayId: string,
): Promise<InstalmentRow[]> {
  return pageRead(() => stays().readInstalments(viewer.userId, stayId));
}
