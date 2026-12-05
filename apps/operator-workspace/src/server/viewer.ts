import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { BrandSettings } from "@ranza/branding";
import {
  AUDIT_READ_PERMISSION,
  CONFIGURATION_CAPABILITY,
  MIN_SEARCH_LENGTH,
  SEARCH_MATCH_LIMIT,
  TODAY_CAPABILITY,
} from "@ranza/core";
import type {
  AuditEntry,
  AuditFilters,
  AuditNames,
  AuditPage,
  BillingNotice,
  CapabilityProperties,
  CapabilityRef,
  Denial,
  EntitledProperty,
  OnboardingChecklist,
  PropertySettings,
} from "@ranza/core";
import { ATTENDANCE_CAPABILITY, type RollCall } from "@ranza/attendance";
import type { OverdueResident } from "@ranza/payment-plans";
import type { CloseTheDay } from "@ranza/business-day";
import type { GuestDocumentType, StoredGuestParticulars } from "@ranza/guests";
import { LOCATION_HEADER, signInHref } from "../lib/return-path";
import { gateOf, type ScreenGate } from "../lib/screens";
import type { PriceList } from "@ranza/rates";
import {
  FOLIO_CAPABILITY,
  POST_CHARGE_PERMISSION,
  POST_PAYMENT_PERMISSION,
  REVERSE_CHARGE_PERMISSION,
  REVERSE_PAYMENT_PERMISSION,
} from "@ranza/folios";
import {
  GUEST_SERVICES_CAPABILITY,
  GUEST_SERVICES_PERMISSIONS,
  SERVICE_REQUEST_CATEGORIES,
  SERVICE_REQUEST_PRIORITIES,
  SERVICE_REQUEST_STATUSES,
  type ServiceRequestAccess,
  type ServiceRequestCategory,
  type ServiceRequestItem,
  type ServiceRequestPriority,
  type ServiceRequestStaff,
  type ServiceRequestStatus,
} from "@ranza/guest-services";
import {
  INTEGRATIONS_CAPABILITY,
  type EndpointHealth,
  type EndpointsView,
  type FailedOperationPage,
  type FailedOperationRecord,
  type FailureView,
  type OperationStatus,
  type WebhookEndpointRecord,
} from "@ranza/integrations";
import {
  HR_CAPABILITY,
  type EmployeeRecord,
  type ShiftRecord,
  type LeaveRequestRecord,
  type PayrollPeriodSummary,
  type PayslipRecord,
  type PayslipLine,
  type PayrollCorrection,
  type DeductionRuleRecord,
  type MyTimeClock,
  type TimeEntryRecord,
  type ShiftType,
  type LeaveType,
  type LeaveStatus,
  type ContractType,
} from "@ranza/hr";
export {
  HR_CAPABILITY,
  type EmployeeRecord,
  type ShiftRecord,
  type LeaveRequestRecord,
  type PayrollPeriodSummary,
  type PayslipRecord,
  type PayslipLine,
  type PayrollCorrection,
  type DeductionRuleRecord,
  type MyTimeClock,
  type TimeEntryRecord,
  type ShiftType,
  type LeaveType,
  type LeaveStatus,
  type ContractType,
};
export {
  INTEGRATIONS_CAPABILITY,
  type EndpointHealth,
  type EndpointsView,
  type FailedOperationPage,
  type FailedOperationRecord,
  type FailureView,
  type OperationStatus,
  type WebhookEndpointRecord,
};
import type { FolioDetail, FolioShow, FolioSummary } from "@ranza/folios";
import {
  BookingChangeError,
  FRONT_DESK_CAPABILITY,
  ReservationPeriodError,
  ROOM_CALENDAR_DEFAULT_LENGTH,
  ROOM_CALENDAR_LENGTHS,
  ROOM_CALENDAR_TERM_DAYS,
} from "@ranza/reservations";
import type {
  Arrival,
  EarlyArrival,
  BookableUnit,
  ChangePreview,
  DepartedStay,
  Departure,
  DeparturePreview,
  DepartureView,
  GuestMatch,
  MovePreview,
  ReservationRow,
  RoomCalendar as RoomCalendarRead,
  RoomCalendarBar,
  RoomCalendarReservationBar,
  RoomCalendarStayBar,
  RoomCalendarUnit,
  RoomCalendarWindow,
  UnitAvailability,
} from "@ranza/reservations";
import { ROOMS_CAPABILITY } from "@ranza/accommodation";
import type {
  AccommodationUnitStatus,
  AccommodationUnitType,
  NewUnits,
  UnitCounts,
  UnitEntry,
  UnitMap,
  UnitsAdded,
  UnitState,
} from "@ranza/accommodation";
import { HOUSEKEEPING_CAPABILITY, MARK_BATCH } from "@ranza/housekeeping";
import type {
  HousekeepingBoard,
  HousekeepingRoom,
  HousekeepingStatus,
  InspectionSettings,
} from "@ranza/housekeeping";
import {
  BOARD_STATES,
  CANCEL_REASON,
  DETAILS,
  EQUIPMENT_CATEGORY,
  EQUIPMENT_LOCATION,
  EQUIPMENT_NAME,
  MAINTENANCE_CAPABILITY,
  PRIORITIES,
  RETURN_AS,
  RETURN_NOTE,
  SERVICE_INTERVAL,
  TITLE,
  VENDOR,
} from "@ranza/maintenance";
import type {
  BoardState,
  ChargeableStay,
  EquipmentItem,
  EquipmentRegister,
  MaintenanceBoard,
  MaintenanceRequestCard,
  MaintenanceSettings,
  OutOfOrderImpact,
  Priority,
  ReportOptions,
  RequestStatus,
  ReturnAs,
  RoomsMaintenance,
  SettingOverrides,
  SettingValues,
  UnitHold,
} from "@ranza/maintenance";
import type { SupportedLocale } from "@ranza/i18n";
import {
  loginsWithoutEmployment,
  type UnregisteredStaffMember,
} from "../lib/unregistered-staff";
import { weekToShow } from "../lib/hr-week";
import { getComposition } from "./composition";
import { displayName } from "./display-name";
import type { StaffEmployment } from "../features/staff/employment";
import { freePlaces } from "../features/today/views";
import type { TodaySummary } from "./today-derive";
import { readTodaySummary, todayReads } from "./today-summary";
import {
  getDayDetail,
  getMonthReport,
  getWindowReport,
  type AnalyticsRange,
  type DayDetail,
  type MonthReport,
  type WindowReport,
} from "./analytics";
import { monthEnd } from "./analytics-months";
import {
  getCrossModuleReport,
  type CrossModuleReport,
} from "./analytics-cross-module";
import {
  getPortfolio,
  PortfolioTooLargeError,
  type Portfolio,
  type PortfolioProperty,
} from "./portfolio";

export { PortfolioTooLargeError };
export type {
  AnalyticsRange,
  DayDetail,
  MonthReport,
  Portfolio,
  PortfolioProperty,
  WindowReport,
};

/**
 * The single funnel from a request to tenant data (ADR 0007).
 *
 * Reading a tenant-owned table takes three steps, and skipping any one of them
 * produces the same symptom: policies see a null acting user, deny everything,
 * and the page renders empty. That fails safe and reads as a data problem,
 * which is the most expensive kind of bug to chase. So the three steps live
 * here, together, once:
 *
 *   1. validate the session          (Better Auth, the ranza_auth client)
 *   2. map the provider subject to a Ranza user id  (auth_identities)
 *   3. run the read inside withOrganizationContext  (the ranza_app client)
 *
 * Step 3 happens inside @ranza/core, so it cannot be forgotten by a caller.
 * Nothing outside src/server/ may import @ranza/db, a Ranza module or a
 * platform module, which .dependency-cruiser.cjs enforces and tests/boundaries
 * proves.
 */

// Re-exported so a page never imports @ranza/core directly. The boundary rule
// is absolute rather than carved out for constants: an exception is the crack
// through which a direct query eventually arrives.
export {
  AUDIT_READ_PERMISSION,
  CONFIGURATION_CAPABILITY,
  MIN_SEARCH_LENGTH,
  SEARCH_MATCH_LIMIT,
  TODAY_CAPABILITY,
  FRONT_DESK_CAPABILITY,
  FOLIO_CAPABILITY,
  POST_CHARGE_PERMISSION,
  POST_PAYMENT_PERMISSION,
  REVERSE_CHARGE_PERMISSION,
  REVERSE_PAYMENT_PERMISSION,
  HOUSEKEEPING_CAPABILITY,
  MARK_BATCH,
  ROOMS_CAPABILITY,
  BOARD_STATES,
  CANCEL_REASON,
  DETAILS,
  MAINTENANCE_CAPABILITY,
  PRIORITIES,
  RETURN_AS,
  RETURN_NOTE,
  TITLE,
  EQUIPMENT_CATEGORY,
  EQUIPMENT_LOCATION,
  EQUIPMENT_NAME,
  SERVICE_INTERVAL,
  VENDOR,
  ROOM_CALENDAR_DEFAULT_LENGTH,
  ROOM_CALENDAR_LENGTHS,
  ROOM_CALENDAR_TERM_DAYS,
  GUEST_SERVICES_CAPABILITY,
  GUEST_SERVICES_PERMISSIONS,
  SERVICE_REQUEST_CATEGORIES,
  SERVICE_REQUEST_PRIORITIES,
  SERVICE_REQUEST_STATUSES,
};
export type {
  EntitledProperty,
  ServiceRequestCategory,
  ServiceRequestItem,
  ServiceRequestPriority,
  ServiceRequestStatus,
  AccommodationUnitStatus,
  AccommodationUnitType,
  Arrival,
  AuditEntry,
  AuditFilters,
  AuditNames,
  AuditPage,
  BookableUnit,
  ChangePreview,
  CloseTheDay,
  DepartedStay,
  DeparturePreview,
  Departure,
  FolioDetail,
  MovePreview,
  FolioSummary,
  HousekeepingBoard,
  HousekeepingRoom,
  HousekeepingStatus,
  InspectionSettings,
  BoardState,
  ChargeableStay,
  EquipmentItem,
  EquipmentRegister,
  MaintenanceBoard,
  MaintenanceRequestCard,
  MaintenanceSettings,
  OutOfOrderImpact,
  Priority,
  ReportOptions,
  RequestStatus,
  ReturnAs,
  RoomsMaintenance,
  SettingOverrides,
  SettingValues,
  UnitHold,
  NewUnits,
  PriceList,
  PropertySettings,
  ReservationRow,
  RoomCalendarBar,
  RoomCalendarReservationBar,
  RoomCalendarStayBar,
  RoomCalendarUnit,
  RoomCalendarWindow,
  UnitCounts,
  UnitEntry,
  UnitMap,
  UnitsAdded,
  UnitState,
};

export interface Viewer {
  /** Ranza user id — what app.current_user_id() returns. Never a subject. */
  userId: string;
  email: string;
  /**
   * What to call them: the name they signed up with, or the part of their
   * email before the @ when that is blank or is itself an address. Never the
   * whole address — a greeting is not where to print one.
   */
  name: string;
  /**
   * The name the session carries, untouched: null when they gave none. For
   * what records a name and must tell "has one" from "was given the part of
   * their email" — an export's requester is one.
   */
  signedUpAs: string | null;
  /**
   * Whether this account carries a second factor. An authentication fact, not
   * an authorization one: it says how the session was obtained and never what
   * the Staff Member may reach.
   */
  twoFactorEnabled: boolean;
  /**
   * Whether this person must enrol a second factor before the Workspace serves
   * them anything else: they hold the Owner role, the host enforces it, and
   * they have none (OA-DIFF-01, ADR 0067). Only `sessionViewer` and
   * `requireViewer` ever hand such a viewer out, and `requireViewer` does it
   * to one page: the one that enrols.
   */
  mfaEnrolmentRequired: boolean;
  /**
   * Whether a platform administrator has suspended this person (OA-S1-24, ADR
   * 0088). Suspension ends their sessions, but Better Auth knows nothing of it
   * and lets them sign in again; this is what holds them on the suspended
   * screen. Only `sessionViewer` hands such a viewer out.
   */
  suspended: boolean;
}

/**
 * Resolves the request's session to a Ranza user, or null when there is none —
 * including an Owner who has still to enrol a second factor.
 *
 * Every tenant read, every API route and every action reaches the person
 * through this, so an Owner without a second factor is, to all of them, nobody:
 * the same answer a signed-out request gets, because what a viewer may not
 * reach should not be distinguishable from what does not exist. Pages are the
 * exception worth making, since "you are signed out" would be a lie and a dead
 * end: they go through `requireViewer`, which sends the Owner to enrol.
 *
 * `cache` scopes the result to one request, so a layout and the page beneath it
 * validate the session once between them.
 */
export const currentViewer = cache(async (): Promise<Viewer | null> => {
  const viewer = await sessionViewer();
  return viewer && !viewer.mfaEnrolmentRequired && !viewer.suspended
    ? viewer
    : null;
});

/**
 * The session's person whether or not they may use the Workspace yet: what the
 * enrolment page and the sign-in page need, and nothing else should.
 */
export const sessionViewer = cache(async (): Promise<Viewer | null> => {
  // Read first, and before anything else touches the composition: this is what
  // marks every page below as request-scoped, so none of them is prerendered
  // with somebody else's session or with no session at all.
  const requestHeaders = await headers();

  const { auth, linkRanzaUser, accountStatus, core, authPolicy } =
    getComposition();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;

  // Idempotent, and the designed seam of ADR 0005: an authenticated subject
  // always has a Ranza user, but that user belongs to no Organization until a
  // membership is granted. Provisioning it here grants nothing.
  const userId = await linkRanzaUser({
    subject: session.user.id,
    email: session.user.email,
  });
  // Every policy already reads a suspended person as nobody (OA-S1-15); this
  // is so the person is told so instead of shown an empty Workspace.
  const suspended = (await accountStatus(userId)) === "suspended";
  if (suspended) console.warn("auth.account_suspended", { userId });
  const twoFactorEnabled = session.user.twoFactorEnabled === true;
  // Asked only of somebody who could be refused, so an enrolled person — nearly
  // everybody who holds the role, once it is enforced — never pays for it.
  const mfaEnrolmentRequired =
    authPolicy.requirePrivilegedMfa &&
    !twoFactorEnabled &&
    (await core.holdsOwnerRole(userId));
  if (mfaEnrolmentRequired) {
    console.warn("auth.mfa_enrolment_required", { userId });
  }
  return {
    userId,
    email: session.user.email,
    name: displayName(session.user.name, session.user.email),
    signedUpAs: session.user.name?.trim() || null,
    twoFactorEnabled,
    mfaEnrolmentRequired,
    suspended,
  };
});

/**
 * What an API route answers when `currentViewer()` gave it nobody.
 *
 * 401 for a request with no session, as ever. 403 for one whose session is
 * fine and whose owner may not use the Workspace until they have turned a
 * second factor on (OA-DIFF-01), or whose account is suspended (OA-S1-24):
 * "sign in" would be wrong advice to somebody who has, and a screen that polls
 * would show them its session-ended dialog.
 * No body either way, and the same for every route.
 */
export async function unauthenticatedResponse(): Promise<Response> {
  const viewer = await sessionViewer();
  return new Response(null, {
    status: viewer?.mfaEnrolmentRequired || viewer?.suspended ? 403 : 401,
  });
}

/**
 * Sends an unauthenticated visitor to sign in rather than to an empty page.
 *
 * Every page calls it, not only the layout. Moving between pages is a client
 * navigation that renders the new page and leaves the layout above it as it
 * was, so a session ended since the last full load (ADR 0027) is noticed here
 * or not at all — and not noticing it looks like empty pages under a shell
 * still showing somebody's email.
 */
export async function requireViewer(locale: SupportedLocale): Promise<Viewer> {
  const viewer = await requireEnrolingViewer(locale);
  // An Owner without a second factor is sent to enrol from every page and
  // refused by every action that comes this way, and there is no exception to
  // make by address: the address a request reports is the caller's to choose,
  // and a server action can be posted to any page's.
  if (viewer.mfaEnrolmentRequired) redirect(`/${locale}/security?required=1`);
  return viewer;
}

/**
 * `requireViewer` for the two places that must serve somebody who still has to
 * enrol: the page that enrols, and the layout around it, which cannot tell
 * which page it is wrapping. Everything else uses `requireViewer`.
 *
 * Their data is still empty. `currentViewer`, which every tenant read goes
 * through, answers nobody for this person, so what these two render is a shell
 * with nothing in it and the form.
 *
 * A suspended person is sent to the suspended screen from here, so neither
 * the enrolment page nor any other page in the shell serves them (OA-S1-24).
 */
export async function requireEnrolingViewer(
  locale: SupportedLocale,
): Promise<Viewer> {
  const viewer = await sessionViewer();
  if (!viewer) {
    // Sent to sign in with where they were going, so signing in lands them
    // there and not on Today (SIGN-02). The proxy writes the header; what it
    // holds is still only a candidate, which `signInHref` checks.
    redirect(
      signInHref(locale, (await headers()).get(LOCATION_HEADER) ?? undefined),
    );
  }
  if (viewer.suspended) redirect(`/${locale}/suspended`);
  return viewer;
}

/**
 * Every Property the viewer may use `capability` in — the only tenant read the
 * application performs.
 *
 * Empty for an unauthenticated visitor, for a user with no membership, and for
 * a Property whose Organization lost the Entitlement. Those are different
 * situations with deliberately identical answers: what a viewer may not reach
 * should not be distinguishable from what does not exist.
 */
export const entitledProperties = cache(
  async (capability: CapabilityRef): Promise<readonly EntitledProperty[]> => {
    const viewer = await currentViewer();
    if (!viewer) return [];
    return getComposition().core.listEntitledProperties(
      viewer.userId,
      capability,
    );
  },
);

/**
 * `entitledProperties` for several capabilities, answered in one read.
 *
 * For the shell, which asks about every destination at once: one transaction
 * rather than one per destination, which on a full page load was more
 * connections at once than the pool holds. Same gates, same answers.
 */
export async function entitledPropertiesByCapability(
  capabilities: readonly CapabilityRef[],
): Promise<readonly CapabilityProperties[]> {
  const viewer = await currentViewer();
  if (!viewer) {
    return capabilities.map((capability) => ({ capability, properties: [] }));
  }
  return getComposition().core.listEntitledPropertiesByCapability(
    viewer.userId,
    capabilities,
  );
}

/**
 * The Reservations arriving today at one Property — the Front Office read.
 *
 * It does not re-check that the viewer may reach `propertyId`. A Property they
 * cannot reach produces an empty list, because the policies and the capability
 * gate inside the module decide that, and a second check here would be the
 * weaker of the two while inviting somebody to trust it instead.
 *
 * Not `cache`d on the capability the way `entitledProperties` is: this list
 * changes when somebody checks a Guest in, and a request that does so then
 * re-reads must see the result.
 */
export async function arrivals(
  propertyId: string,
  options: { withMissed?: boolean } = {},
): Promise<readonly ArrivalRow[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  // `withMissed` adds the bookings whose nights all passed unarrived, for the
  // screen where the desk resolves them; Today and the board keep counting only
  // what is due (ARRIVALS-10).
  const list = await getComposition().reservations.listArrivals(
    viewer.userId,
    propertyId,
    options,
  );
  // The request is asked about only when a room on the list is out of order.
  if (!list.some((row) => row.checkInBlocker === "unit_out_of_service")) {
    return list;
  }
  const holds = await roomHolds(viewer.userId, propertyId);
  return list.map((row) => {
    const hold = holds[row.unitId];
    return row.checkInBlocker === "unit_out_of_service" && hold
      ? { ...row, hold }
      : row;
  });
}

/**
 * Bookings that start on the calendar day while the business date is still
 * yesterday's (CI-S1-21): shown apart from today's arrivals, because check-in
 * refuses them until the cutoff passes. Empty the rest of the day.
 */
export async function earlyArrivals(
  propertyId: string,
): Promise<readonly EarlyArrival[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().reservations.listEarlyArrivals(
    viewer.userId,
    propertyId,
  );
}

/**
 * The maintenance request holding a room out of order and when the room is
 * expected back (MAINT-17), so the desk can answer a Guest who asks "when?"
 * without opening Rooms.
 */
export interface RoomHold {
  number: number;
  expectedBackOn: string | null;
}

/**
 * An arrival, with the request that holds its room out of order when one does.
 * A bed under a room held out of order is held by the room's request, which is
 * not found from the bed, so its row says out of order and no more.
 */
export type ArrivalRow = Arrival & { hold?: RoomHold };

/**
 * Every room a request holds out of order at a Property, by Unit. Where two
 * requests hold one room the later number is shown, as Rooms does. Empty where
 * maintenance is not available or could not be read: the badge then says out
 * of order without a request, which is still true.
 */
async function roomHolds(
  userId: string,
  propertyId: string,
): Promise<Readonly<Record<string, RoomHold>>> {
  try {
    const { holds } = await getComposition().maintenance.roomsView(
      userId,
      propertyId,
    );
    return Object.fromEntries(
      holds.map((hold) => [
        hold.unitId,
        { number: hold.number, expectedBackOn: hold.expectedBackOn },
      ]),
    );
  } catch (error: unknown) {
    console.error("room_holds.read_failed", { propertyId, userId, error });
    return {};
  }
}

/** What the room is to somebody about to put a Guest in it, from the board. */
export type RoomReadiness =
  "ready" | "awaiting_inspection" | "dirty" | "occupied";

/**
 * The calendar, and what housekeeping says of each room it draws, so a
 * booking's details can say whether its room is ready for the Guest. Absent
 * for a Property without housekeeping, and when the board could not be read.
 */
export type RoomCalendar = RoomCalendarRead & {
  readiness?: Readonly<Record<string, RoomReadiness>>;
  /** The request holding each room out of order, by Unit (MAINT-17). */
  holds?: Readonly<Record<string, RoomHold>>;
  /**
   * The places free tonight — beds, or rooms let whole — counted the way Rooms
   * and Today count them (RB-S5-19). Absent when the Rooms read could not say,
   * in which case the calendar shows no counts rather than a wrong one.
   */
  freeTonight?: readonly string[];
};

function readinessOf(room: HousekeepingRoom): RoomReadiness {
  if (room.inHouse) return "occupied";
  if (room.status === "dirty") return "dirty";
  return room.ready ? "ready" : "awaiting_inspection";
}

/** Each room the board holds, by Unit; a room out of order is no one's to ready. */
function readinessByRoom(
  rooms: readonly HousekeepingRoom[],
): Readonly<Record<string, RoomReadiness>> {
  return Object.fromEntries(
    rooms
      .filter((room) => !room.outOfService)
      .map((room) => [room.unitId, readinessOf(room)]),
  );
}

/**
 * Which rooms housekeeping says can be let now, for the Rooms page to mark
 * (CALENDAR-19). Null when the Property has no board or it could not be read:
 * the page is whole without it, and a mark it cannot vouch for is not drawn.
 */
export async function roomsReadiness(
  propertyId: string,
): Promise<Readonly<Record<string, RoomReadiness>> | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  try {
    const board = await getComposition().housekeeping.board(
      viewer.userId,
      propertyId,
    );
    return board.rooms.length === 0 ? null : readinessByRoom(board.rooms);
  } catch (error: unknown) {
    console.error("rooms.readiness_failed", {
      propertyId,
      userId: viewer.userId,
      error,
    });
    return null;
  }
}

/**
 * The room calendar for one Property over one window (RANZ-25).
 *
 * Same funnel and same non-checking as `arrivals`: a Property the viewer cannot
 * reach comes back with no Units because the policies and the capability gate
 * decide that, not a condition here. Null only when nobody is signed in.
 *
 * Not `cache`d: it is polled, and a check-in elsewhere must show on the next
 * read.
 */
export async function roomCalendar(
  propertyId: string,
  window: RoomCalendarWindow,
): Promise<RoomCalendar | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const { housekeeping, reservations } = getComposition();
  const calendar = await reservations.listRoomCalendar(
    viewer.userId,
    propertyId,
    window,
  );
  const anyOutOfOrder = calendar.units.some(
    (unit) =>
      unit.status === "out_of_service" ||
      unit.beds.some((bed) => bed.status === "out_of_service"),
  );
  const withHolds = anyOutOfOrder
    ? { ...calendar, holds: await roomHolds(viewer.userId, propertyId) }
    : calendar;
  const freeTonight = await freePlacesTonight(viewer.userId, propertyId);
  const withFree = freeTonight ? { ...withHolds, freeTonight } : withHolds;
  try {
    const board = await housekeeping.board(viewer.userId, propertyId);
    return {
      ...withFree,
      readiness: readinessByRoom(board.rooms),
    };
  } catch (error: unknown) {
    // The calendar is whole without it; the drawer just does not say.
    console.error("room_calendar.readiness_failed", {
      propertyId,
      userId: viewer.userId,
      error,
    });
    return withFree;
  }
}

/**
 * The places free tonight, from the same read Rooms draws its tiles from, so
 * the calendar's chips cannot count a second way (RB-S5-19). Undefined when the
 * viewer cannot read Rooms, where an empty list would claim nothing is free,
 * and when the read fails: the calendar is whole without it.
 */
async function freePlacesTonight(
  userId: string,
  propertyId: string,
): Promise<readonly string[] | undefined> {
  try {
    const map = await getComposition().accommodation.listUnits(
      userId,
      propertyId,
    );
    return map.units.length === 0
      ? undefined
      : map.units.flatMap((room) => freePlaces(room));
  } catch (error: unknown) {
    console.error("room_calendar.free_tonight_failed", {
      propertyId,
      userId,
      error,
    });
    return undefined;
  }
}

/**
 * What changing a booking to these nights would do, for the Change booking
 * dialog (blueprint 18.6, AB-S1-07).
 *
 * `refused` is every reason the booking is not the viewer's to change — out of
 * reach, arrived, finished, never existed — as one answer, like every refusal
 * on the front desk. `invalidPeriod` is the dates the viewer typed. Anything
 * else is thrown, for the route to log.
 */
export type BookingChangePreview =
  | { kind: "preview"; preview: ChangePreview }
  | { kind: "refused" }
  | { kind: "invalidPeriod" };

export async function bookingChangePreview(
  reservationId: string,
  startsOn: string,
  endsOn: string | null,
): Promise<BookingChangePreview> {
  const viewer = await currentViewer();
  if (!viewer) return { kind: "refused" };
  try {
    const preview = await getComposition().reservations.previewChange(
      viewer.userId,
      reservationId,
      startsOn,
      endsOn,
    );
    return { kind: "preview", preview };
  } catch (error: unknown) {
    if (error instanceof ReservationPeriodError)
      return { kind: "invalidPeriod" };
    if (error instanceof BookingChangeError) return { kind: "refused" };
    throw error;
  }
}

/**
 * Which Units are taken over the nights a booking is being made for, for the
 * New reservation dialog to mark (RG-S4-06).
 *
 * `invalidPeriod` is the dates the viewer typed and `refused` is no viewer;
 * anything else is thrown, for the route to log and the dialog to treat as "could
 * not check", which leaves every Unit choosable.
 */
export type BookingAvailability =
  | { kind: "ready"; unavailable: readonly UnitAvailability[] }
  | { kind: "refused" }
  | { kind: "invalidPeriod" };

export async function bookingAvailability(
  propertyId: string,
  startsOn: string,
  endsOn: string | null,
): Promise<BookingAvailability> {
  const viewer = await currentViewer();
  if (!viewer) return { kind: "refused" };
  try {
    const unavailable =
      await getComposition().reservations.listUnavailableUnits(
        viewer.userId,
        propertyId,
        startsOn,
        endsOn,
      );
    return { kind: "ready", unavailable };
  } catch (error: unknown) {
    if (error instanceof ReservationPeriodError)
      return { kind: "invalidPeriod" };
    throw error;
  }
}

/**
 * What changing an in-house Guest's departure would do, for the Change
 * departure dialog (amend-booking slice 2). The same three answers as
 * `bookingChangePreview`, for the same reasons.
 */
export type DepartureChangePreview =
  | { kind: "preview"; preview: DeparturePreview }
  | { kind: "refused" }
  | { kind: "invalidPeriod" };

export async function departureChangePreview(
  stayId: string,
  endsOn: string | null,
): Promise<DepartureChangePreview> {
  const viewer = await currentViewer();
  if (!viewer) return { kind: "refused" };
  try {
    const preview = await getComposition().reservations.previewDeparture(
      viewer.userId,
      stayId,
      endsOn,
    );
    return { kind: "preview", preview };
  } catch (error: unknown) {
    if (error instanceof ReservationPeriodError)
      return { kind: "invalidPeriod" };
    if (error instanceof BookingChangeError) return { kind: "refused" };
    throw error;
  }
}

/**
 * Where an in-house Guest could be moved, for the Move Guest dialog
 * (amend-booking slice 3).
 */
export type GuestMovePreview =
  { kind: "preview"; preview: MovePreview } | { kind: "refused" };

export async function guestMovePreview(
  stayId: string,
): Promise<GuestMovePreview> {
  const viewer = await currentViewer();
  if (!viewer) return { kind: "refused" };
  try {
    const preview = await getComposition().reservations.previewMove(
      viewer.userId,
      stayId,
    );
    return { kind: "preview", preview };
  } catch (error: unknown) {
    if (error instanceof BookingChangeError) return { kind: "refused" };
    throw error;
  }
}

/**
 * The Stays in house at one Property: those due to leave today and any already
 * overdue, or with `in_house` everybody — the early leaver and the open-ended
 * Resident a front desk also checks out.
 *
 * Same funnel and same non-checking as `arrivals`: a Property the viewer cannot
 * reach produces an empty list because the policies and the capability gate
 * decide that, not a condition here.
 */
export async function departures(
  propertyId: string,
  view: DepartureView = "due",
): Promise<readonly Departure[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().reservations.listDepartures(
    viewer.userId,
    propertyId,
    view,
  );
}

/**
 * The Guests already checked out today at one Property: the rows behind the
 * departures figure on Today, which `departures` cannot show because it lists
 * who is still here.
 *
 * Same funnel and same non-checking as `departures`.
 */
export async function departedToday(
  propertyId: string,
): Promise<readonly DepartedStay[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().reservations.listDepartedToday(
    viewer.userId,
    propertyId,
  );
}

/**
 * Close the day at one Property: the day waiting to be closed, what is still
 * open on it, and the recent closes — or null when the viewer cannot reach the
 * Property with the front desk, which is the same answer for one that does not
 * exist.
 *
 * Not `cache`d: closing, a no-show and a cancellation all change it, and the
 * request that made one re-reads.
 */
export async function closeTheDay(
  propertyId: string,
): Promise<CloseTheDay | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().businessDay.getCloseTheDay(viewer.userId, propertyId);
}

/**
 * Tonight's roll call at one Property: who is in house, where they sleep,
 * where each stands, the figures, the leaves in force and what this viewer may
 * do — or null when the Property is out of reach, keeps no roll call, or the
 * viewer may neither call it nor give leave.
 *
 * Not `cache`d: every mark, leave and curfew change re-reads it.
 */
export async function rollCall(propertyId: string): Promise<RollCall | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().attendance.rollCall(viewer.userId, propertyId);
}

/**
 * The Property's current and upcoming Reservations — the booking list.
 *
 * Same funnel and same non-checking as `arrivals`: a Property the viewer cannot
 * reach produces an empty list because the policies and the capability gate
 * decide that, not a condition here.
 *
 * Not `cache`d, for the same reason none of the front-desk reads are: taking a
 * booking changes this, and the request that took one then re-reads must see it.
 */
export async function reservations(
  propertyId: string,
): Promise<readonly ReservationRow[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().reservations.listReservations(
    viewer.userId,
    propertyId,
  );
}

/**
 * The Property's business date for the booking form (RG-S1-10), or null where
 * the viewer cannot book. Not `cache`d, like the other front-desk reads: the
 * cutoff can pass between two requests.
 */
export async function bookingDay(propertyId: string): Promise<string | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().reservations.bookingDay(viewer.userId, propertyId);
}

/**
 * Whether this viewer is offered a payment plan on a booking at the Property,
 * and the currency its instalments are in (PP-S2-08). Null when they are not:
 * the Property keeps no Folios, or they may not take bookings. The plan's own
 * function refuses again, so this only decides what the dialog shows.
 */
export async function paymentPlanOffer(
  propertyId: string,
): Promise<{ currency: string } | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().paymentPlans.planOffer(viewer.userId, propertyId);
}

/**
 * The particulars of the Guest a booking is for, read when the desk opens the
 * booking (PA-S1-05). Null for anybody not signed in, and when none are
 * recorded or the viewer may not read them, which the database decides.
 */
export async function guestParticulars(
  reservationId: string,
): Promise<StoredGuestParticulars | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().reservations.guestParticulars(
    viewer.userId,
    reservationId,
  );
}

/**
 * The document number of the Guest a booking is for, in full, because the desk
 * asked to see it (PA-S2-*). The module records that it was shown. Null for
 * anybody not signed in, and when there is none or the viewer may not read it.
 */
export async function revealIdentityDocument(
  reservationId: string,
): Promise<{ documentType: GuestDocumentType; documentNumber: string } | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().reservations.revealIdentityDocument(
    viewer.userId,
    reservationId,
  );
}

/**
 * Guests on file that what is being typed into a new booking may be the same
 * person as: a prompt, and never a merge. Empty for anybody not signed in and
 * for a viewer who may not take bookings.
 */
export async function guestLookup(
  propertyId: string,
  text: string,
  phone: string,
): Promise<readonly GuestMatch[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().reservations.findGuests(
    viewer.userId,
    propertyId,
    text,
    phone,
  );
}

/**
 * The Units a booking may be placed on.
 *
 * Every Unit in service, not the free ones. Which are taken over particular
 * nights is `bookingAvailability`, read as the dates are chosen and used to
 * mark, so a list filtered here cannot go stale under somebody pressing the
 * button. The exclusion constraint still decides at saving.
 */
export async function bookableUnits(
  propertyId: string,
): Promise<readonly BookableUnit[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().reservations.listBookableUnits(
    viewer.userId,
    propertyId,
  );
}

/**
 * The Folios at one Property, with the balance of each — the Finance read.
 *
 * Same funnel and same non-checking as `arrivals`: a Property the viewer
 * cannot reach produces an empty list because the policies and the capability
 * gate decide that, not a condition here.
 *
 * Not `cache`d, for the same reason the front-desk reads are not: posting a
 * charge changes this, and a request that posts one then re-reads must see it.
 */
export async function folios(
  propertyId: string,
): Promise<readonly FolioSummary[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().folios.listFolios(viewer.userId, propertyId);
}

const FOLIO_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One page of the Finance list: the Folios the tab asks for, those owing the
 * most first, with how many there are in all.
 */
export async function folioPage(
  propertyId: string,
  show: FolioShow,
): Promise<{ folios: readonly FolioSummary[]; total: number }> {
  const viewer = await currentViewer();
  if (!viewer) return { folios: [], total: 0 };
  return getComposition().folios.listFolioPage(viewer.userId, propertyId, {
    show,
  });
}

/**
 * The Residents with an instalment past its date, longest overdue first, and
 * the Property's currency to say the money in: the rows Today's overdue figure
 * counts, read through the same module. Empty for a viewer who reaches no such
 * Property, as every read here is (the Finance screen has already gated it).
 */
export async function overdueStanding(
  propertyId: string,
): Promise<{ currency: string; residents: readonly OverdueResident[] }> {
  const viewer = await currentViewer();
  if (!viewer) return { currency: "", residents: [] };
  const plans = getComposition().paymentPlans;
  const [figure, residents] = await Promise.all([
    plans.overdueFigure(viewer.userId, propertyId),
    plans.overdueResidents(viewer.userId, propertyId),
  ]);
  return { currency: figure.currency, residents };
}

/**
 * One Folio and its lines.
 *
 * Null for a Folio the viewer cannot reach and for one that does not exist,
 * which are the same answer on purpose — a `?folio=` somebody guessed must be
 * indistinguishable from one that was never there.
 */
export async function folio(folioId: string): Promise<FolioDetail | null> {
  // Anything that is not an id is a Folio that is not there, not a query for
  // the database to refuse and the page to fail on.
  if (!FOLIO_ID.test(folioId)) return null;
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().folios.folioDetail(viewer.userId, folioId);
}

/**
 * Every Unit at one Property and what each is doing tonight (RB-S1-01).
 *
 * Same funnel and same non-checking: a Property the viewer cannot reach,
 * or one whose capability is off, produces an empty list because the policies
 * and the capability gate decide that, not a condition here.
 */
export async function rooms(propertyId: string): Promise<UnitMap> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      today: new Date().toISOString().slice(0, 10),
      units: [],
      counts: {
        rooms: 0,
        sellable: 0,
        inHouse: 0,
        reserved: 0,
        free: 0,
        blocked: 0,
        outOfService: 0,
      },
    };
  }
  return getComposition().accommodation.listUnits(viewer.userId, propertyId);
}

/**
 * Every room at one Property and whether it needs cleaning (HK-S1-13).
 *
 * Same funnel and same non-checking: a Property the viewer cannot reach, or
 * one without housekeeping, produces an empty board because the policies and
 * the capability gate decide that, not a condition here. Not `cache`d: a
 * request that marks a room and then reads must see its own mark.
 */
export async function housekeepingBoard(
  propertyId: string,
): Promise<HousekeepingBoard> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      rooms: [],
      counts: { rooms: 0, dirty: 0, clean: 0, inspected: 0 },
      mayMark: false,
    };
  }
  return getComposition().housekeeping.board(viewer.userId, propertyId);
}

/**
 * Whether rooms at this Property are inspected before they are ready, and
 * whether the viewer may change that (HK-S3-09). Null where there is nothing to
 * configure: out of reach, or no housekeeping.
 */
export async function housekeepingInspection(
  propertyId: string,
): Promise<InspectionSettings | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().housekeeping.inspectionSettings(
    viewer.userId,
    propertyId,
  );
}

/**
 * Every Property the viewer reaches in an Organization where they hold
 * `permission` — the gate for a destination no package selection may remove.
 *
 * A destination that is an Organization's to configure names the capability it
 * needs as well, by its two keys (strings, so that `cache` can tell one call
 * from another), and a Property is listed only where that holds for it too.
 *
 * `cache`d like `entitledProperties`: the layout and the page beneath it ask
 * the same question in one request.
 */
export const permittedProperties = cache(
  async (
    permission: string,
    moduleKey?: string,
    capabilityKey?: string,
  ): Promise<readonly EntitledProperty[]> => {
    const viewer = await currentViewer();
    if (!viewer) return [];
    return getComposition().core.listPermittedProperties(
      viewer.userId,
      permission,
      moduleKey && capabilityKey ? { moduleKey, capabilityKey } : undefined,
    );
  },
);

/**
 * Every Property the viewer may open a destination in, by its gate in
 * `lib/screens.ts` — the question the rail asks of every destination at once,
 * asked of one. A page that decides for itself what to ask is a page that can
 * disagree with the rail about whether it is open.
 */
export async function screenProperties(
  gate: ScreenGate,
): Promise<readonly EntitledProperty[]> {
  if (permissionsOf(gate).length > 0) {
    const [properties] = await screenPropertiesByGate([gate]);
    return properties ?? [];
  }
  return gate.capability ? entitledProperties(gate.capability) : [];
}

function permissionsOf(gate: ScreenGate): readonly string[] {
  return typeof gate.permission === "string"
    ? [gate.permission]
    : (gate.permission ?? []);
}

/**
 * `screenProperties` for several gated destinations, answered in one read and
 * returned in the order asked — for the shell, which asks about every
 * destination at once. Only gates that name a permission belong here; the rest
 * are a capability question (`entitledPropertiesByCapability`).
 *
 * Any one of a gate's permissions opens it, so a Property is listed once
 * however many the role holds there.
 */
export async function screenPropertiesByGate(
  gates: readonly ScreenGate[],
): Promise<readonly (readonly EntitledProperty[])[]> {
  const viewer = await currentViewer();
  if (!viewer) return gates.map(() => []);
  return getComposition().core.listPermittedPropertiesByGate(
    viewer.userId,
    gates.map((gate) => ({
      permissions: permissionsOf(gate),
      capability: gate.capability,
      organizationWide: gate.organizationWide,
    })),
  );
}

/**
 * Why a destination is closed to the viewer, for the page that has just found
 * nothing to show. `property` is the `?property=` the viewer arrived with,
 * unchecked.
 */
export async function whyDenied(
  gate: ScreenGate,
  property: string | undefined,
): Promise<Denial> {
  const viewer = await currentViewer();
  if (!viewer) return { reason: "no_property" };
  return getComposition().core.explainDenial(viewer.userId, {
    capability: gate.capability,
    permission: gate.permission,
    organizationWide: gate.organizationWide,
    propertyId: property,
  });
}

/**
 * The Organizations whose Subscription is past due, for an Owner (ADR 0040).
 * Asked once per full load by the shell.
 */
export async function billingNotices(): Promise<readonly BillingNotice[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().core.billingNotices(viewer.userId);
}

/**
 * One Property's Today for the viewer, or null when they do not have Today
 * there — the same answer as for a Property that does not exist.
 *
 * A section whose read fails is logged here and marked unavailable; the rest
 * of the page stands (TD-S1-24).
 */
export async function todaySummary(
  propertyId: string,
  /**
   * Handed the departures this read already made, whole: the check-out dialog
   * reviews exactly these, so a page that sends them with its first paint shows
   * the Check out buttons in the HTML instead of after a second read (TODAY-20).
   */
  onDepartures?: (rows: readonly Departure[]) => void,
): Promise<TodaySummary | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const reads = todayReads(getComposition(), viewer.userId);
  return readTodaySummary(
    onDepartures
      ? {
          ...reads,
          departures: async (id) => {
            const rows = await reads.departures(id);
            onDepartures(rows);
            return rows;
          },
        }
      : reads,
    propertyId,
    {
      frontDesk: FRONT_DESK_CAPABILITY,
      housekeeping: HOUSEKEEPING_CAPABILITY,
      billing: FOLIO_CAPABILITY,
      maintenance: MAINTENANCE_CAPABILITY,
      guestExperience: GUEST_SERVICES_CAPABILITY,
      attendance: ATTENDANCE_CAPABILITY,
    },
    (section, error) =>
      console.error("today.section_failed", {
        section,
        propertyId,
        userId: viewer.userId,
        error,
      }),
  );
}

/** One Property in the Organization strip: what its own Today says (TD-S3-03). */
export interface TodayStripEntry {
  propertyId: string;
  /** Null where its occupancy is not part of this viewer's Today there. */
  occupancy: { inHouse: number; sellable: number } | null;
  /** Items in that Property's attention row; null when it could not be read. */
  attention: number | null;
  /** False when a section its attention row draws on could not be read. */
  complete: boolean;
}

/** The most Properties the strip reads, because each is a whole Today. */
export const STRIP_LIMIT = 12;

/**
 * The Properties of one Organization the viewer has Today at, with the
 * occupancy and attention count their own Today shows — or nothing when that
 * is one Property, where a strip would compare a Property with itself.
 *
 * Each is the Property's own `todaySummary`, so a strip figure is the figure
 * on that Property's Today and cannot drift from it. They are read one after
 * another, never side by side: each is its own transaction, and several at once
 * is the pool exhaustion #58 fixed in the layout. A Property whose read fails
 * is reported and shown unread, not left out or shown as zero.
 */
export async function todayStrip(
  propertyId: string,
): Promise<readonly TodayStripEntry[]> {
  const reachable = await entitledProperties(TODAY_CAPABILITY);
  const current = reachable.find(
    (property) => property.propertyId === propertyId,
  );
  if (!current) return [];
  const siblings = reachable
    .filter((property) => property.organizationId === current.organizationId)
    .slice(0, STRIP_LIMIT);
  if (siblings.length < 2) return [];

  const entries: TodayStripEntry[] = [];
  for (const sibling of siblings) {
    try {
      const summary = await todaySummary(sibling.propertyId);
      entries.push({
        propertyId: sibling.propertyId,
        occupancy:
          summary?.occupancy?.status === "ok"
            ? {
                inHouse: summary.occupancy.data.inHouse,
                sellable: summary.occupancy.data.sellable,
              }
            : null,
        attention: summary ? summary.attention.items.length : null,
        complete: summary ? summary.attention.complete : false,
      });
    } catch (error: unknown) {
      console.error("today.strip_failed", {
        propertyId: sibling.propertyId,
        error,
      });
      entries.push({
        propertyId: sibling.propertyId,
        occupancy: null,
        attention: null,
        complete: false,
      });
    }
  }
  return entries;
}

const NO_AUDIT: AuditPage = {
  entries: [],
  total: 0,
  nextCursor: null,
  searchCapped: false,
  subjectSpan: null,
  labels: {},
  locations: {},
  roles: {},
};

/**
 * One page of the audit log, opened from a Property — what was done, by whom,
 * where, and why.
 *
 * Same funnel and same non-checking as `arrivals`: the permission is asked in
 * the database, in the same transaction as the read, and the read policy
 * decides which records the viewer reaches. A Property they cannot open the
 * log from produces an empty page rather than an error (ADR 0031).
 *
 * Not `cache`d, for the same reason the front-desk reads are not: a request
 * that reverses a charge and then reads must see the record it just caused.
 */
export async function auditLog(
  propertyId: string,
  filters: AuditFilters,
): Promise<AuditPage> {
  const viewer = await currentViewer();
  if (!viewer) return NO_AUDIT;
  return getComposition().core.auditLog(viewer.userId, propertyId, filters);
}

/**
 * One audit record by id — so a link to it keeps working however many
 * records are written after it. Null for one that does not exist and one the
 * viewer may not read, alike.
 */
export async function auditRecord(
  propertyId: string,
  recordId: string,
): Promise<(AuditNames & { entry: AuditEntry }) | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().core.auditRecord(viewer.userId, propertyId, recordId);
}

/** Re-exported so a page reaches package values only through `server/`. */
export { ONBOARDING_STATUSES } from "@ranza/core";

/**
 * The go-live checklist of a Property (IMP-DEF-03): what the system sees beside
 * what a person has signed off. Not `cache`d: saving a step changes it.
 */
export async function onboardingChecklist(
  propertyId: string,
): Promise<OnboardingChecklist | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().core.onboardingChecklist(viewer.userId, propertyId);
}

/**
 * One Property's settings for the Configuration screen, and whether the viewer
 * may change them (ADR 0036). Null for a Property they cannot reach or where
 * configuration is not available.
 *
 * Not `cache`d: saving changes this, and the request that saved re-reads it.
 */
export async function propertySettings(
  propertyId: string,
): Promise<PropertySettings | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().core.propertySettings(viewer.userId, propertyId);
}

/**
 * The timezones a Property may be set to — both Postgres and this runtime know
 * them. Read once per process: the list is the time zone database, which
 * changes when Postgres or Node is upgraded, never between two requests, and
 * reading it costs a scan of every zone on every render.
 */
let zones: Promise<readonly string[]> | undefined;

export async function timezoneNames(): Promise<readonly string[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  zones ??= getComposition()
    .core.timezoneNames(viewer.userId)
    .catch((error: unknown) => {
      // A failed read is not the answer; the next request asks again.
      zones = undefined;
      throw error;
    });
  return zones;
}

/**
 * Every open request at one Property, and the ones done or cancelled in the
 * last thirty days, with what the viewer may do (MT-S1-10).
 *
 * Same funnel and same non-checking as the housekeeping board: a Property the
 * viewer cannot reach, or one without maintenance, produces an empty board
 * because the database decides that. Not `cache`d: a request that moves a card
 * and then reads must see its own move.
 */
export async function maintenanceBoard(
  propertyId: string,
): Promise<MaintenanceBoard> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      today: new Date().toISOString().slice(0, 10),
      requests: [],
      counts: {
        new: 0,
        in_progress: 0,
        waiting_for_parts: 0,
        done: 0,
        cancelled: 0,
        outOfOrder: 0,
      },
      mayReport: false,
      mayManage: false,
      mayTakeOutOfOrder: false,
      mayCharge: false,
    };
  }
  return getComposition().maintenance.board(viewer.userId, propertyId);
}

/** The Units and the assignees the report form offers (MT-S1-18). */
export async function maintenanceReportOptions(
  propertyId: string,
): Promise<ReportOptions> {
  const viewer = await currentViewer();
  if (!viewer) return { units: [], assignees: [], equipment: [] };
  return getComposition().maintenance.reportOptions(viewer.userId, propertyId);
}

/**
 * The Property's price list for the Configuration screen's Rates section
 * (ADR 0038). Null where configuration is not available to the viewer.
 */
export async function priceList(propertyId: string): Promise<PriceList | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().rates.getPriceList(viewer.userId, propertyId);
}

/**
 * What a Property's Maintenance setting says and inherits, and whether the
 * viewer may change it. Null where there is nothing to configure.
 */
export async function maintenanceSettings(
  propertyId: string,
): Promise<MaintenanceSettings | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().maintenance.settings(viewer.userId, propertyId);
}

/**
 * What Rooms shows of maintenance: the Units a request holds out of order, and
 * whether the viewer may report a problem there (MT-S2-28, MT-S1-24). Empty
 * and false where maintenance is not available: Rooms is the front desk's,
 * and a Property may have it without maintenance.
 */
export async function roomsMaintenance(
  propertyId: string,
): Promise<RoomsMaintenance> {
  const viewer = await currentViewer();
  if (!viewer) return { holds: [], mayReport: false };
  return getComposition().maintenance.roomsView(viewer.userId, propertyId);
}

/**
 * Whether the viewer may add rooms at this Property: the permission, held where
 * the front desk capability is on. The insert policy decides the same thing
 * (ADR 0012); asking first is what lets the screen say which it is, since the
 * module answers every kind of refusal alike (RB-S2-03, ROOMS-01).
 */
export async function mayConfigureRooms(propertyId: string): Promise<boolean> {
  const permitted = await permittedProperties(
    "accommodation.configure",
    ROOMS_CAPABILITY.moduleKey,
    ROOMS_CAPABILITY.capabilityKey,
  );
  return permitted.some((property) => property.propertyId === propertyId);
}

/**
 * The equipment register at one Property, each item with its condition and
 * next service; the service plan is the same read by date (MT-S3-04, MT-S4-01).
 */
export async function equipmentRegister(
  propertyId: string,
): Promise<EquipmentRegister> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      today: new Date().toISOString().slice(0, 10),
      items: [],
      mayManageEquipment: false,
      mayReport: false,
    };
  }
  return getComposition().maintenance.equipmentRegister(
    viewer.userId,
    propertyId,
  );
}

/**
 * A trailing window of a Property — today, 7 days or 30 — explained as a month
 * is. Null if the viewer cannot reach the Property or lacks the analytics
 * capability.
 */
export async function propertyWindowReport(
  propertyId: string,
  range?: string | null,
): Promise<WindowReport | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getWindowReport(viewer.userId, propertyId, range);
}

/**
 * The figures of every Property the viewer reaches in one Organization.
 * Returns null when nobody is signed in; refuses with PortfolioTooLargeError
 * past the ceiling rather than truncating.
 */
export async function portfolio(
  organizationId: string,
): Promise<Portfolio | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getPortfolio(viewer.userId, organizationId);
}

/**
 * One calendar month of a Property, explained.
 * Null if the viewer cannot reach the Property or lacks the analytics capability:
 * the screen shows its not-found state, not an empty month (AN-S2-16).
 */
export async function propertyMonthReport(
  propertyId: string,
  month?: string | null,
): Promise<MonthReport | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getMonthReport(viewer.userId, propertyId, month);
}

/**
 * What the other departments recorded in the days of a report the viewer has
 * already been given: each figure a value or the reason it is not one. Null
 * when nobody is signed in.
 */
export async function propertyCrossModuleReport(
  report: MonthReport | WindowReport,
): Promise<CrossModuleReport | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const month = "month" in report ? report.month : null;
  return getCrossModuleReport(viewer.userId, {
    report,
    period:
      "month" in report
        ? { start: `${report.month}-01`, end: monthEnd(report.month) }
        : { start: report.startDate, end: report.endDate },
    month,
  });
}

/**
 * One day of a Property's business calendar, opened from the month table, or
 * null when the viewer does not reach the Property, it has not bought
 * analytics, or the day has not happened (AN-S3-05).
 */
export async function propertyDayDetail(
  propertyId: string,
  date: string,
): Promise<DayDetail | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getDayDetail(viewer.userId, propertyId, date);
}

/**
 * Reads service requests at a Property.
 */
export async function propertyServiceRequests(
  propertyId: string,
): Promise<ServiceRequestItem[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];

  return getComposition().guestServices.requests(viewer.userId, propertyId);
}

/** What the viewer may do with guest service requests at a Property. */
export async function serviceRequestAccess(
  propertyId: string,
): Promise<ServiceRequestAccess> {
  const viewer = await currentViewer();
  if (!viewer) return { mayCreate: false, mayManage: false };
  return getComposition().guestServices.access(viewer.userId, propertyId);
}

/** Who a guest service request at a Property can be assigned to. */
export async function serviceRequestAssignees(
  propertyId: string,
): Promise<ServiceRequestStaff[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().guestServices.assignees(viewer.userId, propertyId);
}

export interface IntegrationsViewData {
  endpoints: EndpointsView;
  /** The failures on the page asked for. */
  failures: FailedOperationPage;
  /** How many failures at the Property are open, whichever view is shown. */
  openTotal: number;
  /** The signed-in user, so the screen can say "You" for what they closed. */
  viewerId: string | null;
}

/** How many failures one page of the Integrations screen lists. */
export const INTEGRATIONS_PAGE_SIZE = 25;

/**
 * The Organization's webhook endpoints and the Property's failures, for the
 * Integrations screen (ADR 0045). The endpoints are the Organization's and the
 * failures are the Property's, so both are asked for.
 */
export async function propertyIntegrations(
  organizationId: string,
  propertyId: string,
  view: FailureView,
  page: number,
  endpointId: string | null = null,
): Promise<IntegrationsViewData> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      endpoints: { endpoints: [], mayManage: false },
      failures: { records: [], total: 0 },
      openTotal: 0,
      viewerId: null,
    };
  }

  const integrations = getComposition().integrations;
  const shown = {
    view,
    limit: INTEGRATIONS_PAGE_SIZE,
    offset: (page - 1) * INTEGRATIONS_PAGE_SIZE,
    endpointId: endpointId ?? undefined,
  };
  const [endpoints, failures] = await Promise.all([
    integrations.endpoints(viewer.userId, organizationId),
    integrations.failedOperations(viewer.userId, propertyId, shown),
  ]);
  // The tile and the tab count the Property's open failures, however the list
  // below is narrowed, so only an unnarrowed open list can answer it.
  const openTotal =
    view === "open" && endpointId === null
      ? failures.total
      : (
          await integrations.failedOperations(viewer.userId, propertyId, {
            view: "open",
            limit: 1,
            offset: 0,
          })
        ).total;

  return { endpoints, failures, openTotal, viewerId: viewer.userId };
}

export interface HrViewData {
  organizationId: string;
  propertyId: string;
  /** The Property's currency, which a new employee is paid in (ADR 0015). */
  currency: string;
  /** The Property's own calendar date, `YYYY-MM-DD`. */
  today: string;
  /** The Organization's Properties the viewer may use HR at, for naming where somebody works. */
  properties: readonly { propertyId: string; propertyName: string }[];
  /** The rota's week, Monday to Sunday, on the Property's own calendar (HR-06). */
  week: readonly string[];
  employees: readonly EmployeeRecord[];
  /**
   * Active Staff Members of the Organization with no employment record: they
   * can sign in and are not on the rota or in payroll (HR-S1-49). Empty for a
   * viewer who may not register an employee, because the panel that lists them
   * is the only thing it is read for.
   */
  unregisteredStaff: readonly UnregisteredStaffMember[];
  shifts: readonly ShiftRecord[];
  leaveRequests: readonly LeaveRequestRecord[];
  /**
   * Null for a viewer who does not reach the whole Organization: a payroll run
   * has no Property to narrow to, so there is nothing of it to show them.
   */
  payroll: PayrollPeriodSummary | null;
  /**
   * Every deduction rule of the Organization. Empty for a viewer who does not
   * reach the whole Organization, which `payroll` being null says as well.
   */
  deductionRules: readonly DeductionRuleRecord[];
  /** What the viewer may do about payroll beyond approving a run. */
  payrollRights: { managePayroll: boolean; approvePayroll: boolean };
  /** The Property's IANA zone, for reading clock times where they happened. */
  timeZone: string;
  /** The viewer's own clock: running, and recent. */
  myTimeClock: MyTimeClock;
  /** The Property's entries of the last fortnight, unapproved first. */
  timeEntries: readonly TimeEntryRecord[];
  /** Whether to offer the write controls; the policies are what decide. */
  canManage: boolean;
}

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const UUID_SHAPE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Organization's logins with no employment record, for the panel that
 * offers them for registration.
 *
 * Any member of an Organization reads its roster, so no permission is asked
 * here; the caller decides whether the viewer is shown the answer. A roster
 * that cannot be read leaves the panel out rather than the screen, and is
 * reported.
 */
async function unregisteredStaffOf(
  userId: string,
  organizationId: string,
  employees: readonly EmployeeRecord[],
): Promise<readonly UnregisteredStaffMember[]> {
  try {
    const roster = await getComposition().staff.readRoster(
      { userId },
      organizationId,
    );
    return loginsWithoutEmployment(roster, employees);
  } catch (error: unknown) {
    console.error("hr.unregistered_staff_failed", { organizationId }, error);
    return [];
  }
}

/**
 * What the HR record of a login says about them: their name, and whether they
 * still work here (PEOPLE-07, PEOPLE-08).
 *
 * Keyed by Ranza user id. Only the two facts the People roster shows are
 * returned: the record also holds pay and bank details, which never leave the
 * server for this screen. A viewer who may not read employee records, or a
 * record that cannot be read, gets none — the roster then falls back to the
 * address — and the failure is reported rather than shown.
 */
export async function employmentOfLogins(
  organizationId: string,
): Promise<Record<string, StaffEmployment>> {
  const viewer = await currentViewer();
  if (!viewer) return {};
  try {
    const employees = await getComposition().hr.employees(
      viewer.userId,
      organizationId,
    );
    const byLogin: Record<string, StaffEmployment> = {};
    for (const employee of employees) {
      if (!employee.userId) continue;
      byLogin[employee.userId] = {
        name: employee.fullName,
        status: employee.status,
        terminatedOn: employee.terminatedOn
          ? employee.terminatedOn.toISOString().slice(0, 10)
          : null,
      };
    }
    return byLogin;
  } catch (error: unknown) {
    console.error("people.employment_read_failed", { organizationId }, error);
    return {};
  }
}

/**
 * Reads employee records, the weekly rota, leave requests and the payroll
 * period for the HR screen.
 */
export async function hrViewData(
  propertyId: string,
  options: {
    period?: string | undefined;
    week?: string | undefined;
    currency?: string | undefined;
    run?: string | undefined;
  } = {},
): Promise<HrViewData | null> {
  const { period, week: requestedWeek, currency, run } = options;
  const viewer = await currentViewer();
  if (!viewer) return null;

  const entitled = await screenProperties(gateOf("hr"));
  const targetProperty = entitled.find((p) => p.propertyId === propertyId);
  if (!targetProperty) return null;

  const [manageProps, managePayrollProps, approvePayrollProps] =
    await Promise.all([
      permittedProperties("hr.manage"),
      permittedProperties("hr.manage_payroll"),
      permittedProperties("hr.approve_payroll"),
    ]);
  const canManage = manageProps.some((p) => p.propertyId === propertyId);
  const payrollRights = {
    managePayroll: managePayrollProps.some((p) => p.propertyId === propertyId),
    approvePayroll: approvePayrollProps.some(
      (p) => p.propertyId === propertyId,
    ),
  };

  const comp = getComposition();
  const workplace = await comp.hr.workplace(viewer.userId, propertyId);
  if (!workplace) return null;
  // The period asked for, or the most recent one that has ended: the latest a
  // payroll run can be approved for, and the one somebody opening payroll means.
  const currentPeriod =
    period && PERIOD.test(period)
      ? period
      : await comp.hr.latestEndedPeriod(
          viewer.userId,
          targetProperty.organizationId,
        );

  // The Property's own calendar, not this server's and not the browser's: the
  // week is counted from the date the Property says it is (HR-06).
  const week = weekToShow(requestedWeek, workplace.today);
  const monday = new Date(`${week[0]}T00:00:00Z`);
  const sunday = new Date(`${week[6]}T00:00:00Z`);

  const fortnightAgo = new Date(
    new Date(`${workplace.today}T00:00:00Z`).getTime() - 14 * 86_400_000,
  );
  const tomorrow = new Date(
    new Date(`${workplace.today}T00:00:00Z`).getTime() + 2 * 86_400_000,
  );

  const [
    employees,
    shifts,
    leaveRequests,
    payroll,
    deductionRules,
    myTimeClock,
    timeEntries,
  ] = await Promise.all([
    comp.hr.employees(viewer.userId, targetProperty.organizationId),
    comp.hr.shifts(
      viewer.userId,
      targetProperty.organizationId,
      propertyId,
      monday,
      sunday,
    ),
    comp.hr.leaveRequests(viewer.userId, targetProperty.organizationId),
    comp.hr.payrollSummary(
      viewer.userId,
      targetProperty.organizationId,
      currentPeriod,
      {
        currency:
          currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
        runId: run && UUID_SHAPE.test(run) ? run : undefined,
      },
    ),
    comp.hr.deductionRules(viewer.userId, targetProperty.organizationId),
    comp.hr.myTimeClock(viewer.userId, targetProperty.organizationId),
    comp.hr.timeEntries(
      viewer.userId,
      targetProperty.organizationId,
      propertyId,
      { from: fortnightAgo, to: tomorrow },
    ),
  ]);

  const unregisteredStaff = canManage
    ? await unregisteredStaffOf(
        viewer.userId,
        targetProperty.organizationId,
        employees,
      )
    : [];

  return {
    organizationId: targetProperty.organizationId,
    propertyId,
    currency: workplace.currency,
    today: workplace.today,
    properties: entitled
      .filter((p) => p.organizationId === targetProperty.organizationId)
      .map((p) => ({ propertyId: p.propertyId, propertyName: p.propertyName })),
    week,
    employees,
    unregisteredStaff,
    shifts,
    leaveRequests,
    payroll,
    deductionRules,
    payrollRights,
    timeZone: workplace.timeZone,
    myTimeClock,
    timeEntries,
    canManage,
  };
}

export type { BrandSettings };

/**
 * The brand the Branding screen edits for one Organization, and whether the
 * viewer may change it (ADR 0046). The default brand with `canManage` false is
 * what a viewer the policies give nothing to is shown, which is also what an
 * Organization that never opened the screen has; the page tells the two apart
 * by `canManage`.
 *
 * Not `cache`d: saving changes this, and the request that saved re-reads it.
 */
export async function organizationBrand(
  organizationId: string,
): Promise<BrandSettings | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  return getComposition().branding.brandSettings(viewer.userId, organizationId);
}
