import "server-only";
import type {
  PortalInfoFields,
  StaffAnnouncement,
} from "@ranza/guest-services";
import type { StaffLeaveRequest } from "@ranza/attendance";
import type { Vendor } from "@ranza/maintenance";
import { getComposition } from "./composition";
import { opensAt } from "./screen-links";
import { currentViewer, permittedProperties } from "./viewer";

/**
 * What the desk reads about the Portal and about vendors, as the viewer. Each
 * is empty or null for somebody the policies do not let read it, which is the
 * database's answer and not a condition here (ADR 0012).
 *
 * Not `cache`d: a notice published, a leave decided or a vendor retired
 * revalidates the page, and the read that follows must see it.
 */

/** The notices at a Property, running ones first, and those ended in the last thirty days. */
export async function propertyAnnouncements(
  propertyId: string,
): Promise<StaffAnnouncement[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().guestServices.listAnnouncements(
    viewer.userId,
    propertyId,
  );
}

/**
 * What a Property tells its Residents, and whether this viewer may change it:
 * `configuration.manage` where the Property offers the Portal, the policy's own
 * two questions (blueprint 3.5).
 */
export async function propertyPortalInfo(
  propertyId: string,
): Promise<{ fields: PortalInfoFields; mayEdit: boolean }> {
  const viewer = await currentViewer();
  const empty: PortalInfoFields = {
    wifiSsid: null,
    wifiPassword: null,
    frontDeskPhone: null,
    emergencyPhone: null,
    checkInInstructions: null,
    houseRules: null,
  };
  if (!viewer) return { fields: empty, mayEdit: false };
  const [fields, editable] = await Promise.all([
    getComposition().guestServices.readPortalInfo(viewer.userId, propertyId),
    permittedProperties(
      "configuration.manage",
      "front_office",
      "portal_stay_overview",
    ),
  ]);
  return { fields, mayEdit: opensAt(editable, propertyId) };
}

/** Requests for nights away: waiting ones first, then the last thirty days' decided ones. */
export async function propertyLeaveRequests(
  propertyId: string,
): Promise<StaffLeaveRequest[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().attendance.listLeaveRequests(
    viewer.userId,
    propertyId,
  );
}

/** The Property's vendors, retired ones last. Empty for anybody who may not manage maintenance. */
export async function propertyVendors(propertyId: string): Promise<Vendor[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().maintenance.listVendors(viewer.userId, propertyId);
}
