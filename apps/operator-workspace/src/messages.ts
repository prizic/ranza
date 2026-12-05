import type { SupportedLocale } from "@ranza/i18n";
import type { ContextKey } from "./features/audit-log/context-keys";
import {
  errorBoundary,
  type ErrorBoundaryMessages,
} from "./error-boundary-copy";
import {
  crossModuleMessages,
  type CrossModuleMessages,
} from "./features/analytics/cross-module-messages";
import { crmMessages, type CrmMessages } from "./features/crm/messages";
import {
  distributionMessages,
  type DistributionMessages,
} from "./features/distribution/messages";
import {
  paymentsMessages,
  type PaymentsMessages,
} from "./features/payments/messages";
import {
  foodAndBeverageMessages,
  type FoodAndBeverageMessages,
} from "./features/food-and-beverage/messages";
import {
  apiKeysMessages,
  type ApiKeysMessages,
} from "./features/integrations/api-keys-messages";
import {
  endpointEditMessages,
  type EndpointEditMessages,
} from "./features/integrations/endpoint-messages";
import {
  notificationQueueMessages,
  type NotificationQueueMessages,
} from "./features/integrations/notifications-messages";
import {
  loyaltyMessages,
  type LoyaltyMessages,
} from "./features/loyalty/messages";
import {
  resourcesMessages,
  type ResourcesMessages,
} from "./features/resources/messages";
import {
  complianceMessages,
  type ComplianceMessages,
} from "./features/turkey-pack/messages";
import {
  guestsMessages,
  type GuestsMessages,
} from "./features/guests/messages";
import {
  brandingPresentationMessages,
  type BrandingPresentationMessages,
} from "./features/branding/presentation-messages";
import {
  paletteMessages,
  type PaletteMessages,
} from "./features/command-palette/messages";
import {
  storefrontMessages,
  type StorefrontMessages,
} from "./features/storefront/messages";
import {
  featureConfigMessages,
  type FeatureConfigMessages,
} from "./features/configuration/feature-messages";
import {
  hrProductionMessages,
  type HrProductionMessages,
} from "./features/hr/production-messages";
import {
  importsMessages,
  type ImportsMessages,
} from "./features/imports/messages";
import { tasksMessages, type TasksMessages } from "./features/tasks/messages";
import {
  inventoryMessages,
  type InventoryMessages,
} from "./features/inventory/messages";
import {
  procurementMessages,
  type ProcurementMessages,
} from "./features/procurement/messages";
import {
  portalDeskMessages,
  type PortalDeskMessages,
} from "./features/portal-desk/messages";
import {
  todayLayoutsMessages,
  type TodayLayoutsMessages,
} from "./features/today/layouts/messages";

/**
 * Workspace copy in all three languages.
 *
 * No fallback locale: a missing string is a type error rather than English
 * quietly appearing on an Arabic page.
 */
export interface Messages {
  productName: string;
  skip: string;
  languageLabel: string;
  today: string;
  propertySwitcher: string;
  /** The switcher's label when the URL names a Property it does not list. */
  chooseProperty: string;
  /** Shown to an Owner while a Subscription is past due (ADR 0040). */
  billingNotice: {
    title: string;
    description: string;
  };
  mainNavigation: string;
  /** The headings of the sidebar's groups of destinations, by `section`. */
  navigationSections: {
    operations: string;
    management: string;
    system: string;
  };
  sections: string;
  breadcrumb: string;
  back: string;
  collapse: string;
  expand: string;
  workspaceBadge: string;
  account: string;
  organization: string;
  property: string;
  noPropertyTitle: string;
  noPropertyDescription: string;
  signInSummary: string;
  /** The sign-in screen's slogan: large and light, in a serif italic — an
      upright sans in Arabic, which has no italic. Written in sentence case. */
  authSlogan: string;
  authSubSlogan: string;
  welcomeBack: string;
  email: string;
  password: string;
  showPassword: string;
  hidePassword: string;
  signIn: string;
  signingIn: string;
  signInFailed: string;
  /** The auth route's rate limit answered 429 — not a wrong password. */
  signInThrottled: string;
  /** A 5xx, or no answer at all. */
  signInUnavailable: string;
  /** Under the sign-in button: who can help with a password nobody can reset by email. */
  signInHelp: string;
  forgotPassword: string;
  /** The screen a suspended account is held on (OA-S1-24). */
  suspendedTitle: string;
  suspendedSummary: string;
  forgotTitle: string;
  forgotSummary: string;
  forgotSubmit: string;
  forgotSubmitting: string;
  forgotSent: string;
  forgotUnavailable: string;
  recoveryEmailMissing: string;
  resetTitle: string;
  resetSummary: string;
  newPassword: string;
  confirmPassword: string;
  resetSubmit: string;
  resetSubmitting: string;
  resetMismatch: string;
  resetTooShort: string;
  resetInvalidLink: string;
  resetUnavailable: string;
  requestNewLink: string;
  resetDone: string;
  backToSignIn: string;

  challengeTitle: string;
  challengeSummary: string;
  /** The same step, once the person has chosen a backup code. */
  challengeBackupSummary: string;
  /** Switches the step between the authenticator's code and a backup code. */
  useBackupCode: string;
  useAuthenticatorCode: string;
  code: string;
  verify: string;
  challengeFailed: string;
  /**
   * The second-factor challenge is spent — five wrong codes, or it timed out —
   * and only a new sign-in starts another. Shown back at the password step.
   */
  challengeExpired: string;

  security: string;
  securitySummary: string;
  twoFactor: string;
  twoFactorOn: string;
  twoFactorOff: string;
  twoFactorSummary: string;
  /** Where a forgotten password is reset, since this page changes a known one. */
  securityForgotten: string;
  changePassword: string;
  changePasswordSummary: string;
  currentPassword: string;
  changePasswordSubmit: string;
  changePasswordSubmitting: string;
  /** Said once it worked: what happened to the person's other devices. */
  passwordChanged: string;
  currentPasswordWrong: string;
  passwordTooLong: string;
  enable: string;
  disable: string;
  confirmWithPassword: string;
  scanHint: string;
  /** What a screen reader says the code is: the picture itself says nothing. */
  scanQrLabel: string;
  /** An Owner who must turn on a second factor before anything else opens. */
  mfaRequiredTitle: string;
  mfaRequiredBody: string;
  /** Said once it is on, beside the way back to where they were going. */
  mfaContinue: string;
  secretLabel: string;
  backupCodes: string;
  backupCodesWarning: string;
  enrolFailed: string;

  frontOffice: string;
  arrivalsAt: string;
  departuresAt: string;
  /** Finance is off at the Property named, or at every one the viewer reaches. */
  noFinanceTitle: string;
  noFinanceDescription: string;
  noArrivalsTitle: string;
  noArrivalsDescription: string;
  arrivalsElsewhere: string;
  newBooking: string;
  arrivalNightsUntil: string;
  openEnded: string;
  checkIn: string;
  checkingIn: string;
  checkedIn: string;
  unitUnavailable: string;
  unitOccupied: string;
  unitNotInService: string;
  roomNotReady: string;
  roomNotReadyDirty: string;
  roomNotReadyInspection: string;
  checkInFor: string;
  checkInAnyway: string;
  notNow: string;
  ready: string;
  notReady: string;
  refusalUnreachable: string;
  refusalNotPermitted: string;
  refusalAlreadyCheckedIn: string;
  refusalAlreadyCheckedOut: string;
  refusalWithdrawn: string;
  refusalNotConfirmed: string;
  refusalNightsPassed: string;
  refusalNotStarted: string;
  refusalDayClosed: string;
  refusalBookingMismatch: string;
  refusalSignedOut: string;
  refusalFailed: string;
  /** A booking whose first business date has not come (CI-S1-07). */
  checkInTooEarly: string;

  /**
   * Withdrawing a check-in that should not have happened (ADR 0022).
   *
   * `undoCheckInFor` names the Guest, so a list of identical buttons is
   * distinguishable to a screen reader. It is interpolated after a postposition
   * in Turkish and Arabic, never into an inflected position, and the name
   * arrives already isolated.
   */
  undoCheckIn: string;
  undoingCheckIn: string;
  undoCheckInFor: string;
  undoCheckInTitle: string;
  undoCheckInSummary: string;
  keepCheckIn: string;
  reason: string;
  reasonHint: string;
  reasonTooShort: string;
  reasonTooLong: string;
  undoCheckInRefused: string;
  undoCheckInWhy: string;
  undoCheckInReasonExample: string;
  stayHasCharges: string;
  checkInDayClosed: string;
  /** The Guest has been moved since check-in, so it is corrected, not withdrawn. */
  checkInMoved: string;
  /** Taking a check-out back (ADR 0068). */
  undoCheckOut: string;
  undoingCheckOut: string;
  undoCheckOutFor: string;
  undoCheckOutTitle: string;
  undoCheckOutSummary: string;
  keepCheckOut: string;
  undoCheckOutWhy: string;
  undoCheckOutReasonExample: string;
  undoCheckOutRefused: string;
  undoCheckOutNotDeparted: string;
  undoCheckOutDayClosed: string;
  undoCheckOutUnitTaken: string;
  undoCheckOutFolioClosedSince: string;
  undoCheckOutFailed: string;
  stayType: Record<"guest" | "resident", string>;
  unitType: Record<"room" | "bed" | "apartment" | "suite", string>;
  reservationStatus: Record<
    | "requested"
    | "confirmed"
    | "cancelled"
    | "no_show"
    | "checked_in"
    | "checked_out",
    string
  >;

  arrivals: string;
  departures: string;
  guest: string;
  period: string;
  unit: string;
  roomWord: string;
  action: string;
  status: string;
  departure: string;
  overdue: string;
  onTime: string;
  checkOut: string;
  checkingOut: string;
  awaitingConfirmation: string;
  occupiedDueOut: string;
  occupied: string;
  occupiedOverstay: string;
  cancelBooking: string;
  cancelBookingTitle: string;
  cancelBookingSummary: string;
  noShowTitle: string;
  noShowSummary: string;
  cancelReasonGuest: string;
  cancelReasonUnconfirmed: string;
  cancelReasonError: string;
  cancelReasonDuplicate: string;
  cancelReasonRoom: string;
  noShowExpectedPassed: string;
  noShowExpectedPending: string;
  noShowExpectedGiven: string;
  endBookingReasonHint: string;
  cancelReasonExample: string;
  markNoShow: string;
  keepBooking: string;
  checkOutTakePayment: string;
  checkOutTakePaymentNow: string;
  checkOutPaymentHint: string;
  checkOutPaymentChooseMethod: string;
  checkOutPaymentTooMuch: string;
  checkOutPaymentTaken: string;
  checkOutPaymentDescription: string;
  reinstateBooking: string;
  reinstateBookingTitle: string;
  reinstateBookingSummary: string;
  reinstateBookingWhy: string;
  reinstateBookingReasonExample: string;
  reinstatingBooking: string;
  keepWithdrawn: string;
  reinstateRefused: string;
  reinstateNotWithdrawn: string;
  reinstateNightsPassed: string;
  reinstateUnitTaken: string;
  reinstateUnitNotInService: string;
  reinstateNotAdmitted: string;
  reinstateFailed: string;
  saving: string;
  checkInBlocked: Record<
    "not_confirmed" | "unit_blocked" | "unit_out_of_service" | "unit_occupied",
    string
  >;
  arrivalNightsPassedHint: string;
  checkOutFor: string;
  checkOutInDepartures: string;
  checkOutTitle: string;
  checkOutSummary: string;
  checkOutFinal: string;
  checkOutFinalDirty: string;
  checkOutOverdue: string;
  checkOutOverdueUnpriced: string;
  checkOutOwesFirst: string;
  checkOutStatusEarly: string;
  checkOutStatusOnSchedule: string;
  checkOutStatusOwed: string;
  checkOutStatusSettled: string;
  reviewFolioNewTab: string;
  confirmCheckOut: string;
  keepInHouse: string;
  plannedDeparture: string;
  plannedFor: string;
  noFolio: string;
  reviewFolio: string;
  checkOutEarlyAcknowledge: string;
  checkOutEarlyRequired: string;
  checkOutBalanceReason: string;
  checkOutBalanceHint: string;
  /** The check-out review's label for nights no close has charged (ADR 0038). */
  checkOutNightsToCharge: string;
  /** ICU plural on `count` nights; `{amount}` formatted. */
  checkOutPendingNights: string;
  checkOutUnpriced: string;
  /** The balance label once check-out's own nights are in it. */
  balanceAfterCheckOut: string;
  checkOutBalanceReasonRequired: string;
  checkOutFolioChanged: string;
  checkOutHintTickAndReason: string;
  checkOutHintTick: string;
  dialogHintReason: string;
  checkOutCreditLabel: string;
  checkOutDueLabel: string;
  checkOutNothingOwedTitle: string;
  checkOutNothingOwedBody: string;
  checkOutNothingChargedTitle: string;
  checkOutNothingChargedBody: string;
  checkOutNoFolioBody: string;
  checkOutReasonPlaceholder: string;
  checkOutReasonWillPayLater: string;
  checkOutReasonCompanyInvoice: string;
  checkOutReasonDisputed: string;
  departuresFilters: string;
  inHouseAt: string;
  departuresInHouse: string;
  nobodyInHouseTitle: string;
  nobodyInHouseDescription: string;
  noGuestRecorded: string;
  walkIn: string;
  showOnRoomMap: string;
  openReservation: string;
  noDeparturesTitle: string;
  noDeparturesDescription: string;
  departuresFilteredEmptyTitle: string;
  departuresFilteredEmptyHint: string;
  departuresShowAll: string;
  departuresNoMatchesDue: string;
  departuresChipAll: string;
  departuresChipOwing: string;
  departuresChipOverdueOwing: string;
  viewOnlyDepartures: string;
  viewOnlyArrivals: string;
  /** Bookings dated for the calendar day before the cutoff has passed (CI-S1-21). */
  earlyArrivalsTitle: string;
  earlyArrivalsHint: string;
  earlyArrivalsChange: string;
  earlyArrivalsChangeFor: string;
  listUpdatedAt: string;
  listStale: string;
  roomDirty: string;
  roomAwaitingInspection: string;
  roomNeedsCleaning: string;
  openInHousekeeping: string;
  roomRowHeading: string;
  searchGuestRoomReference: string;
  searchReservations: string;
  /** The departures screen's list of who has already gone today. */
  leftToday: string;
  leftAt: string;
  nobodyLeftYet: string;
  readiness: string;
  reservation: string;
  roomAndBed: string;
  notAssigned: string;
  outOfOrder: string;
  outOfOrderNoReturnDate: string;
  daysLate: string;
  credit: string;
  moreActionsFor: string;
  openFolio: string;
  leaves: string;
  overdueSince: string;
  includesNights: string;
  wasDueOn: string;
  overdueDays: string;
  bookingNotOnList: string;
  bookingNoLongerChangeable: string;
  didNotArriveDays: string;
  wasDueToArriveOn: string;
  overdueNightsNote: string;
  untilDate: string;

  /**
   * Taking a booking.
   *
   * `arrival` is a field label beside the existing `departure`, which the
   * departures column already owns — one word for one idea, so a screen and a
   * form cannot end up calling the same date two things.
   */
  reservations: string;
  reservationsAt: string;
  copyReference: string;
  referenceCopied: string;
  dueToday: string;
  viewDetails: string;
  reservationDetails: string;
  reservationHistory: string;
  stayTimeline: string;
  contactDetails: string;
  financialDetails: string;

  /**
   * Staff and permissions.
   *
   * `awaitingPassword` rather than "pending": the membership is not pending —
   * it is active and the person simply has not set a password yet. Calling it
   * pending on a screen would teach the wrong model of the thing.
   */
  /** The page behind an invitation link (PEOPLE-01). */
  acceptInvitation: {
    /** `{organization}`, `{role}`. */
    summary: string;
    title: Record<"set_password" | "sign_in" | "accept", string>;
    name: string;
    passwordHint: string;
    signInHint: string;
    working: string;
    signOutAndContinue: string;
    signOutFailed: string;
    goToSignIn: string;
    submit: Record<"set_password" | "sign_in" | "accept", string>;
    errors: Record<
      | "weak_password"
      | "throttled"
      | "account_exists"
      | "unavailable"
      | "secondStep",
      string
    >;
    refused: Record<
      | "unknown"
      | "expired"
      | "accepted"
      | "withdrawn"
      | "membership_revoked"
      | "other_account",
      { title: string; body: string; next: string }
    >;
  };
  staff: {
    search: string;
    /** ICU plural on `count`. */
    showRevoked: string;
    /** `{query}`. */
    noMatch: string;
    showAll: string;
    /** `{until}`: the time a revoke can be undone until. */
    undoUntil: string;
    /** `{hours}`. */
    undoOver: string;
    linkNoLonger: string;
    renewLink: string;
    addBack: string;
    done: string;
    chooseRole: string;
    diffAdded: string;
    diffRemoved: string;
    showHolders: string;
    holdersMore: string;
    rolesWithheld: string;
    reachWithheld: string;
    everyProperty: string;
    reachesNothingWarning: string;
    roleDescriptions: Record<
      "owner" | "manager" | "front_desk" | "housekeeping" | "finance",
      string
    >;
    copyLink: string;
    linkCopied: string;
    copyFailed: string;
    linkNotSent: string;
    linkEmailed: string;
    showSection: string;
    allSections: string;
    sections: Record<
      "frontDesk" | "money" | "rooms" | "work" | "guests" | "people" | "setup",
      string
    >;
    revenueGateNote: string;
    allowed: string;
    notAllowed: string;
    /** ICU plurals on `count` roles and `people`. */
    unsavedRoles: string;
    discardChanges: string;
    saveChanges: string;
    confirmSaveTitle: string;
    /** `{roles}`. */
    confirmSaveRoles: string;
    confirmSaveNobody: string;
    /** ICU plural on `people`. */
    confirmSavePeople: string;
    /** `{role}`. */
    confirmRetireTitle: string;
    retireBody: string;
    /** `{role}`, ICU plural on `count`. */
    retireHeld: string;
    startFrom: string;
    startFromPlaceholder: string;
    /** `{permissions}`. */
    confirmRoleGains: string;
    confirmRoleLosses: string;
    cannotInvite: string;
    hrPointer: string;
    hrPointerLink: string;
    /** What each action on a membership says before it is done (PEOPLE-02). */
    membership: {
      revoke: Record<
        "title" | "body" | "keeps" | "undo" | "self" | "confirm",
        string
      >;
      restore: Record<"title" | "body" | "until" | "confirm", string>;
      renew: Record<"title" | "body" | "done" | "confirm", string>;
      readd: Record<"title" | "body" | "done" | "confirm", string>;
    };
    rosterOf: string;
    screenSummary: string;
    readOnly: string;
    peopleTab: string;
    rolesTab: string;
    person: string;
    permission: string;
    heldByCount: string;
    shippedGroup: string;
    authoredGroup: string;
    invitationSent: string;
    inviteNotice: string;
    matrixNote: string;
    cannotGrant: string;
    invite: string;
    inviteTitle: string;
    inviteDescription: string;
    sendInvitation: string;
    cancel: string;
    linkToPassOn: string;
    linkExpires: string;
    email: string;
    role: string;
    properties: string;
    status: string;
    actions: string;
    aboveYou: string;
    active: string;
    awaitingPassword: string;
    revoked: string;
    revoke: string;
    undoRevoke: string;
    changeProperties: string;
    assignProperty: string;
    allRoles: string;
    allProperties: string;
    filterByRole: string;
    filterByProperty: string;
    leftHr: string;
    reach: {
      change: string;
      description: string;
      sessions: string;
      adds: string;
      removes: string;
      self: string;
      selfNone: string;
      changedMeanwhile: string;
      hintNoChange: string;
      save: string;
    };
    reachesNothing: string;
    /** An organization-wide member reaches every Property, whatever is assigned. */
    reachesEverywhere: string;
    alreadyAMember: string;
    refused: string;
    lastAdministrator: string;
    roleIsHeld: string;
    confirmRoleChange: string;
    confirmRoleSessions: string;
    confirmRoleSelf: string;
    confirmRoleSelfLosesAccess: string;
    confirmRoleConfirm: string;
    confirmRoleClose: string;
    inviteHintMissing: string;
    defineRoleTicked: string;
    defineRoleNothingTicked: string;
    defineRoleHintName: string;
    roleChangedMeanwhile: string;
    roleRetired: string;
    rolesHeading: string;
    defineRole: string;
    defineRoleTitle: string;
    defineRoleDescription: string;
    roleName: string;
    saveRole: string;
    mayDo: string;
    heldBy: string;
    shipped: string;
    retired: string;
    retire: string;
    reinstate: string;
    noCommands: string;
    /**
     * Keyed on a dotless name rather than the permission itself: next-intl
     * reads a dot as a namespace separator, so `front_desk.book` would be
     * looked up as a `book` inside a `front_desk` object. The mapping lives in
     * `features/staff/labels.ts`.
     */
    permissions: Record<
      | "book"
      | "checkIn"
      | "checkOut"
      | "cancel"
      | "amend"
      | "closeDay"
      | "reverseCheckOut"
      | "reopenDay"
      | "manageFolio"
      | "closeFolio"
      | "postCharge"
      | "reverseCharge"
      | "postPayment"
      | "reversePayment"
      | "viewLedger"
      | "manageAccounting"
      | "administerStaff"
      | "defineRoles"
      | "configureAccommodation"
      | "updateHousekeeping"
      | "reportMaintenance"
      | "manageMaintenance"
      | "takeOutOfOrder"
      | "manageEquipment"
      | "viewInventory"
      | "manageInventory"
      | "adjustInventory"
      | "viewProcurement"
      | "manageProcurement"
      | "approveProcurement"
      | "receiveProcurement"
      | "readAudit"
      | "manageConfiguration"
      | "manageRates"
      | "readDataExports"
      | "createDataExports"
      | "runImports"
      | "createServiceRequests"
      | "manageServiceRequests"
      | "viewHr"
      | "manageHr"
      | "manageHrPayroll"
      | "approveHrPayroll"
      | "viewCompliance"
      | "manageKbs"
      | "manageGib"
      | "manageKvkk"
      | "viewCrm"
      | "manageCrm"
      | "sendCampaigns"
      | "viewPayments"
      | "managePayments"
      | "chargePayments"
      | "viewDistribution"
      | "manageDistribution"
      | "manageChannels"
      | "viewFoodAndBeverage"
      | "takeFoodOrders"
      | "workTheKitchen"
      | "manageFoodAndBeverage"
      | "voidOrDiscountFood"
      | "viewIntegrations"
      | "manageIntegrations"
      | "viewLoyalty"
      | "manageLoyalty"
      | "viewResources"
      | "manageResources"
      | "bookResources"
      | "manageApiKeys"
      | "manageBranding"
      | "readGuestParticulars"
      | "takeAttendance"
      | "grantLeave"
      | "inviteGuestsToPortal"
      | "editGuests"
      | "mergeGuests"
      | "manageGuestPrivacy"
      | "readManagementGuestNotes"
      | "viewTasks"
      | "manageTasks"
      | "handoverTasks",
      string
    >;
    emptyRosterTitle: string;
    emptyRosterDescription: string;
    roles: Record<
      "owner" | "manager" | "front_desk" | "housekeeping" | "finance",
      string
    >;
  };
  reservationsViews: string;
  reservationsTab: Record<
    "all" | "arriving" | "inHouse" | "departing" | "overdue" | "upcoming",
    string
  >;
  reservationsTabEmpty: Record<
    "arriving" | "inHouse" | "departing" | "overdue" | "upcoming",
    string
  >;
  reservationsTabEmptyHint: string;
  noReservationsTitle: string;
  noReservationsDescription: string;
  newReservation: string;
  newReservationSummary: string;
  guestEmail: string;
  guestEmailHint: string;
  guestPhone: string;
  stayTypeLabel: string;
  arrival: string;
  departureHint: string;
  /** Shown instead of `departureHint` while the stay type is Guest (RG-S1-11). */
  departureRequiredHint: string;
  /** Why New reservation is disabled when no Unit can be sold (RG-S3-04). */
  noBookableUnit: string;
  openRooms: string;
  /** `{price}`: one night of the chosen Unit's kind, formatted (ADR 0038). */
  quotePerNight: string;
  /** ICU plural on `count` nights; `{total}` formatted. */
  quoteStay: string;
  /** `{type}`: the kind of Unit that has no price. */
  quoteUnpriced: string;
  /** A Resident is never priced by the night (RT-S2-05) and nothing bills their
      rent yet (RT-DEF-04): Finance posts it to the Folio by hand. */
  quoteResident: string;
  /** A booking's own price per night on the list; `{price}` formatted. */
  bookedPerNight: string;
  bookedUnpriced: string;
  /** A Resident's booking where a price goes: never priced by the night
      (RT-S2-05), which is not the same as a Guest booking left unpriced. */
  bookedResident: string;
  /** The reservations list's price column. */
  priceColumn: string;
  /** One field for arrival and departure; the halves keep those names. */
  stayDates: string;
  bookingAddDate: string;
  bookingOpenEnded: string;
  bookingPickArrival: string;
  bookingPickDeparture: string;
  bookingPickDepartureRequired: string;
  /** ICU plural on `count`. */
  stayNights: string;
  dateRangeClear: string;
  dateRangeDone: string;
  chooseUnit: string;
  takeBooking: string;
  takingBooking: string;
  discardBooking: string;
  discardBookingAsk: string;
  discardNow: string;
  keepEditing: string;
  guestLookupTitle: string;
  guestLookupHint: string;
  guestPhoneHint: string;
  guestPicked: string;
  guestPickedClear: string;
  unitFreeCount: string;
  newReservationQuestion: string;
  guestNameTitle: string;
  guestNamePlaceholder: string;
  guestEmailPlaceholder: string;
  guestPhonePlaceholder: string;
  bookingChooseDatesFirst: string;
  newReservationHintMissing: string;
  guestNoDetailsOnFile: string;
  guestPhoneInvalid: string;
  bookingUnavailable: string;
  unitBookedThoseNights: string;
  unitOccupiedThoseNights: string;
  chosenUnitTakenThoseNights: string;
  bookingAvailabilityUnknown: string;
  bookingOverOccupant: string;
  /** A gendered room refused the Guest on save (RB-S5-04, RB-S5-05). */
  bookingNotAdmitted: string;
  /** The booking dialog's gender field, shown only for a gendered room (RB-S5-16). */
  genderTitle: string;
  gender: { female: string; male: string };
  /** `{admits}` is the room's answer: female or male. */
  genderHint: string;
  /** `{gender}` is what a picked Guest's file already says. */
  genderRecorded: string;
  /** `{admits}`: the room's answer, when the Guest's gender is not it. */
  genderRefused: string;
  /** Whom a room admits, as a chip, a marker and a choice (RB-S5-14). */
  roomAdmits: { female: string; male: string; anyone: string };
  /**
   * Narrowing the beds by block and by whom a room admits, on Rooms and the
   * room calendar (RB-S6-01, RC-S7-05). What they narrow to is said by the shared filter notice.
   */
  bedNarrowing: {
    groupLabel: string;
    blockLabel: string;
    allBlocks: string;
    admitsLabel: string;
    allAdmits: string;
  };
  /**
   * The payment plan on a booking (PP-S2-*): a Resident's fees laid out as
   * instalments, each charged to the Folio on its due date.
   */
  /** What has been done to a booking, on its own sheet (AB-DEF-06). */
  bookingHistory: {
    title: string;
    count: string;
    readFailed: string;
    by: string;
    worker: string;
    open: string;
    none: string;
    kind: Record<
      | "amended"
      | "departure_changed"
      | "moved"
      | "arrival_time_changed"
      | "reinstated"
      | "checked_in"
      | "checked_out"
      | "check_out_undone"
      | "check_in_undone"
      | "stay_cancelled"
      | "status_changed",
      string
    >;
    arrival: string;
    departure: string;
    room: string;
    price: string;
    expectedArrival: string;
    reason: string;
    statusFrom: string;
  };
  paymentPlan: {
    title: string;
    hint: string;
    show: string;
    remove: string;
    total: string;
    totalFromPrice: string;
    totalNoPrice: string;
    instalment: string;
    amount: string;
    dueOn: string;
    add: string;
    removeRow: string;
    resplit: string;
    sum: string;
    /** Beside the button that takes the booking, so a plan is never a surprise. */
    summary: string;
    differs: string;
    needsDeparture: string;
    needsTotal: string;
    invalidAmount: string;
    /** After a refused booking: what to change in the schedule. */
    invalid: string;
    afterTerm: string;
    notAllowed: string;
    /** On the booking (PP-S3-*): the schedule, where it stands, and adding one later. */
    state: {
      waived: string;
      paid: string;
      overdue: string;
      due: string;
      upcoming: string;
    };
    paid: string;
    outstanding: string;
    onFolio: string;
    count: string;
    empty: string;
    addPlan: string;
    addNeedsDeparture: string;
    addTitle: string;
    addSummary: string;
    save: string;
    alreadyPlanned: string;
    readFailed: string;
    /** A Folio line made from an instalment, in the reader's language. */
    folioLine: string;
    /** Revising what has not been charged (PP-S3-03, PP-S3-04) and a changed departure (PP-DEF-03). */
    revise: {
      action: string;
      title: string;
      lead: string;
      charged: string;
      notCharged: string;
      allCharged: string;
      reason: string;
      reasonHint: string;
      newTotal: string;
      hint: string;
      submit: string;
      submitting: string;
      removeRow: string;
      reasonInvalid: string;
      notAllowed: string;
      departureNotice: string;
      departureReview: string;
    };
  };
  /**
   * A Guest's date of birth, studies, guardian and emergency contact, in the
   * booking dialog and on the booking (GP-S1-*). `invalid` is the booking's
   * refusal when one of them is out of bounds.
   */
  particulars: {
    title: string;
    hint: string;
    show: string;
    dateOfBirth: string;
    institution: string;
    studyYear: string;
    guardianName: string;
    guardianPhone: string;
    /** Where the guardian is written to, and whether they are (RANZ-112). */
    guardianEmail: string;
    guardianAlerts: string;
    guardianAlertsHint: string;
    guardianAlertsOff: string;
    guardianAlertsOn: string;
    guardianAlertsTurnOff: string;
    guardianAlertsTurnOn: string;
    guardianAlertsFailed: string;
    emergencyName: string;
    emergencyPhone: string;
    nationality: string;
    nationalityPlaceholder: string;
    /** The identity document: its kind, its number, and why a number is refused. */
    documentType: string;
    documentTypes: {
      tc_kimlik: string;
      passport: string;
      residence_permit: string;
      other: string;
    };
    documentNumber: string;
    documentProblems: { tcKimlik: string; other: string; type: string };
    /** On the booking: the number is masked until asked for, and asking is recorded. */
    documentShow: string;
    documentHide: string;
    documentRecorded: string;
    documentRevealFailed: string;
    invalid: string;
    /** On the booking, when they could not be read: said, never shown as none. */
    unavailable: string;
  };
  /**
   * Handing a Guest the Portal by a link, on the booking (GP-S2-*): where the
   * invitation stands, the link and its QR code once it is made, and why there
   * is nothing to offer.
   */
  portalInvite: {
    title: string;
    hint: string;
    invite: string;
    waiting: string;
    waitingNote: string;
    newLink: string;
    newLinkNote: string;
    withdraw: string;
    withdrawn: string;
    expired: string;
    connected: string;
    linkLabel: string;
    copy: string;
    copied: string;
    copyFailed: string;
    qrLabel: string;
    qrHint: string;
    emailBeingSent: string;
    emailFailed: string;
    noEmailOnFile: string;
    expiresNote: string;
    replaced: string;
    portalOff: string;
    unavailable: string;
    failed: string;
    addressMissing: string;
    notAllowed: string;
    alreadyConnected: string;
    nothingToWithdraw: string;
  };
  bookingPeriodInvalid: string;
  bookingGuestInvalid: string;
  bookingArrivalInvalid: string;
  expectedArrival: string;
  expectedAt: string;
  expectedArrivalHint: string;
  expectedArrivalNone: string;
  expectedNoTime: string;
  expectedArrivalPassed: string;
  guestRequired: string;
  guestEmailInvalid: string;
  bookingRefused: string;
  /** The price list changed while the booking dialog was open (RT-S2-12). */
  bookingPriceChanged: string;

  /** Changing a booking that has not arrived (amend-booking slice 1). */
  changeBooking: string;
  changeBookingSummary: string;
  changeBookingChecking: string;
  changeBookingLoadFailed: string;
  changeBookingUnitFree: string;
  /** A Unit another booking holds over those nights, with that booking's reference. */
  changeBookingUnitBooked: string;
  changeBookingUnitOccupied: string;
  /** The booking's own Unit, out of order or let by the bed since it was taken. */
  changeBookingUnitNotTaking: string;
  changeBookingCurrentNotTaking: string;
  changeBookingBlockedBooked: string;
  changeBookingBlockedOccupied: string;
  changeBookingBeforeToday: string;
  changeBookingLate: string;
  changeBookingPriceKept: string;
  /** Another kind of Unit: the old price and the new, per night. */
  changeBookingPriceChanges: string;
  changeBookingPriceNone: string;
  changeBookingAlreadyUnpriced: string;
  changeBookingNote: string;
  changeBookingNoteHint: string;
  saveChange: string;
  keepAsItWas: string;
  changeBookingChanged: string;
  changeBookingNotInService: string;
  changeBookingNoteInvalid: string;
  changeBookingNothing: string;
  changeBookingHintUnit: string;
  changeBookingWhichUnit: string;
  changeBookingRefused: string;

  /** Changing an in-house Guest's departure (amend-booking slice 2). */
  changeDeparture: string;
  changeDepartureSummary: string;
  changeDepartureOverdue: string;
  extendUnpricedWarning: string;
  /** Extra nights, charged at the booking's own price as each one closes. */
  changeDepartureLonger: string;
  changeDepartureLongerUnpriced: string;
  /** A Resident's extra nights: never charged by the night (RT-S3-05), and not
      free either: Finance posts their rent (RT-DEF-04). */
  changeDepartureLongerResident: string;
  changeDepartureShorter: string;
  changeDepartureOpen: string;
  changeDepartureStayTitle: string;
  changeDepartureNewTitle: string;
  changeDepartureCurrent: string;
  changeDepartureChange: string;
  changeDepartureRulerHint: string;
  changeDepartureRulerLabel: string;
  changeDepartureTodayMark: string;
  changeDepartureHintDate: string;
  /** A Guest's departure cleared: only a Resident's Stay may be open-ended. */
  changeDepartureNeedsEnd: string;
  changeDepartureBlocked: string;
  changeDepartureNothing: string;
  changeDepartureRefused: string;
  saveDeparture: string;
  /** Beside a Guest past their departure on Close the day (AB-S2-05). */
  extendStay: string;

  /** Moving an in-house Guest (amend-booking slice 3). */
  moveGuest: string;
  /** The same, for a Resident's stay: never named a Guest. */
  moveResident: string;
  moveGuestSummary: string;
  moveGuestReason: string;
  moveReason: Record<"fault" | "upgrade" | "guest_request" | "other", string>;
  moveGuestUnitNotReady: string;
  /** The price a move keeps (AB-S3-05). */
  moveGuestPriceKept: string;
  moveGuestUnpriced: string;
  moveGuestNoteRequired: string;
  moveGuestNotReady: string;
  moveGuestRefused: string;
  unitChipFree: string;
  unitChipBooked: string;
  unitChipOccupied: string;
  /** A room that admits one gender, marked for a Guest it would refuse (RB-DEF-01). */
  unitChipGender: string;
  moveGuestWhichUnit: string;
  moveGuestWhy: string;
  unitSearch: string;
  unitMore: string;
  unitNoMatches: string;
  moveGuestNotePlaceholder: string;
  moveGuestHintUnit: string;
  moveGuestHintReason: string;
  moveGuestBlockedBooked: string;
  moveGuestSomeone: string;
  moveGuestHintTaken: string;
  moveGuestHintNotReady: string;
  moveGuestShowTaken: string;
  moveGuestHideTaken: string;
  moveGuestRoomFact: string;
  moveGuestHintNote: string;

  folios: string;
  foliosAt: string;
  noFoliosTitle: string;
  noFoliosDescription: string;
  folioStatus: Record<"open" | "closed", string>;
  folioLines: string;
  balance: string;
  amount: string;
  description: string;
  posted: string;
  noLines: string;
  addCharge: string;
  post: string;
  posting: string;
  chargeRefused: string;
  addPayment: string;
  paymentMethod: string;
  paymentMethods: Record<
    "cash" | "card" | "bank_transfer" | "deposit" | "other",
    string
  >;
  reverse: string;
  reversing: string;
  reversed: string;
  /** A room night on a Folio (ADR 0038); `{date}` the night it is for. */
  roomNightLine: string;
  reverseReason: string;
  closeFolio: string;
  closing: string;
  folioClosedNote: string;
  /** Why an open Folio offers no Close while its Guest is in house (FO-S5-01). */
  folioInHouseNote: string;
  folioInHouseNoteResident: string;

  /** The Finance screen: the Folio list, a Folio, and the four things done to one. */
  /** Taxes, discounts, refunds, split bills, receipts, deposits, cashier shifts and the go-live checklist (ADR 0072). */
  billing: {
    catalogue: {
      title: string;
      item: string;
      custom: string;
      description: string;
      amount: string;
      tax: string;
      noTax: string;
      previewInclusive: string;
      previewExclusive: string;
      inclusiveRate: string;
      exclusiveRate: string;
      refused: string;
      submit: string;
      submitting: string;
    };
    adjust: {
      title: string;
      kind: string;
      discount: string;
      credit: string;
      amount: string;
      reason: string;
      reasonHint: string;
      appliesTo: string;
      wholeBill: string;
      refused: string;
      submit: string;
      submitting: string;
    };
    refund: {
      title: string;
      amount: string;
      upTo: string;
      method: string;
      reason: string;
      refused: string;
      submit: string;
      submitting: string;
    };
    split: {
      title: string;
      heading: string;
      label: string;
      party: string;
      taxId: string;
      taxIdHint: string;
      refused: string;
      submit: string;
      submitting: string;
    };
    transfer: {
      title: string;
      charge: string;
      target: string;
      reason: string;
      refused: string;
      submit: string;
      submitting: string;
    };
    undoTransfer: {
      title: string;
      refused: string;
      submit: string;
      submitting: string;
    };
    switcher: {
      label: string;
      primary: string;
    };
    lineTypes: {
      tax: string;
      discount: string;
      credit: string;
      refund: string;
      transfer_out: string;
      transfer_in: string;
      reversal: string;
    };
    receipt: {
      open: string;
      title: string;
      number: string;
      billedTo: string;
      issued: string;
      room: string;
      charges: string;
      tax: string;
      discounts: string;
      paid: string;
      refunded: string;
      balance: string;
      print: string;
    };
    deposit: {
      title: string;
      note: string;
      held: string;
      none: string;
      event: string;
      record: string;
      method: string;
      reason: string;
      deductionHint: string;
      refused: string;
      submit: string;
      submitting: string;
      types: {
        captured: string;
        deducted: string;
        refunded: string;
        applied_to_folio: string;
      };
    };
    shift: {
      title: string;
      intro: string;
      note: string;
      openSince: string;
      expectedNow: string;
      expectedHint: string;
      close: string;
      closeSubmit: string;
      closing: string;
      counted: string;
      noteHint: string;
      none: string;
      open: string;
      openSubmit: string;
      opening: string;
      float: string;
      floatHint: string;
      refused: string;
      history: string;
      closedAt: string;
      expected: string;
      variance: string;
    };
    config: {
      title: string;
      hint: string;
      rules: string;
      items: string;
      noRules: string;
      noItems: string;
      name: string;
      code: string;
      codeHint: string;
      rate: string;
      rateHint: string;
      type: string;
      appliesTo: string;
      category: string;
      amount: string;
      off: string;
      edit: string;
      addRule: string;
      editRule: string;
      addItem: string;
      editItem: string;
      inclusive: string;
      inclusiveHint: string;
      active: string;
      activeHint: string;
      save: string;
      saving: string;
      refused: string;
      taxTypes: {
        vat: string;
        accommodation_tax: string;
        city_tax: string;
        other: string;
      };
      appliesToValues: {
        room: string;
        incidental: string;
        all: string;
      };
      categories: {
        minibar: string;
        laundry: string;
        parking: string;
        extra_bed: string;
        key_card: string;
        dining: string;
        other: string;
      };
    };
    onboarding: {
      title: string;
      hint: string;
      progress: string;
      detectedYes: string;
      detectedNo: string;
      detectedNone: string;
      signedOff: string;
      status: string;
      blocker: string;
      evidence: string;
      save: string;
      saving: string;
      steps: {
        org_identity: string;
        units_configured: string;
        staff_and_roles: string;
        branding: string;
        rates_and_taxes: string;
        business_day_cutoff: string;
        data_imported: string;
        integrations_tested: string;
        go_live_approved: string;
      };
      stepHints: {
        org_identity: string;
        units_configured: string;
        staff_and_roles: string;
        branding: string;
        rates_and_taxes: string;
        business_day_cutoff: string;
        data_imported: string;
        integrations_tested: string;
        go_live_approved: string;
      };
      statuses: {
        not_started: string;
        in_progress: string;
        blocked: string;
        completed: string;
      };
      outcome: {
        refused: string;
        prerequisites: string;
        blockerRequired: string;
      };
    };
    invite: {
      action: string;
      running: string;
      hint: string;
      done: string;
      withoutEmail: string;
      remaining: string;
      refused: string;
      noAddress: string;
      none: string;
    };
  };
  finance: {
    /** The link to this folio's own records in the Audit log. */
    history: string;
    cancel: string;
    reload: string;
    tabsLabel: string;
    tabs: {
      all: string;
      owing: string;
      open: string;
      closed: string;
    };
    owingSummary: string;
    owingSummaryLater: string;
    showAll: string;
    overdueNotice: string;
    overdueResident: string;
    overdueInstalments: string;
    overdueAmount: string;
    overdueSince: string;
    overdueNameHidden: string;
    overdueEmptyTitle: string;
    overdueEmptyDescription: string;
    empty: {
      owingTitle: string;
      owingDescription: string;
      openTitle: string;
      openDescription: string;
      closedTitle: string;
      closedDescription: string;
    };
    stayDates: string;
    stayFrom: string;
    billedPlusPending: string;
    balanceNow: string;
    lastPosted: string;
    nothingPosted: string;
    reservationLink: string;
    charged: string;
    paid: string;
    stillToCharge: string;
    pendingNights: string;
    owesAtCheckOut: string;
    nightsUnpriced: string;
    nightsUnpricedAsk: string;
    nightsNoneYet: string;
    nightsNoneYetSince: string;
    nightsSoFar: string;
    reversalOf: string;
    reversalReason: string;
    correctionsNote: string;
    chargeHint: string;
    chargeSummary: string;
    chargeSummaryIncomplete: string;
    chargeConfirmTitle: string;
    chargeConfirmEffect: string;
    postCharge: string;
    whatCharge: string;
    whatPayment: string;
    whatReverse: string;
    whatClose: string;
    refusedNext: string;
    outcome: {
      amountFormat: string;
      amountDecimals: string;
      amountSize: string;
      amountZero: string;
      descriptionRequired: string;
      descriptionTooLong: string;
      methodRequired: string;
      reasonTooShort: string;
      reasonTooLong: string;
      overCap: string;
      unavailable: string;
      alreadyDone: string;
      hasDependents: string;
      shiftState: string;
      labelRequired: string;
      partyRequired: string;
      codeFormat: string;
      nameRequired: string;
      kindRequired: string;
    };
    paymentFor: string;
    owesNow: string;
    owesNowLater: string;
    owesNothing: string;
    chooseMethod: string;
    paymentNote: string;
    paymentNoteHint: string;
    paymentDefaultDescription: string;
    paymentSummary: string;
    paymentSummaryIncomplete: string;
    paymentRecord: string;
    paymentExtra: string;
    reversePaymentTitle: string;
    reverseChargeTitle: string;
    reversePaymentSummary: string;
    reverseChargeSummary: string;
    reversePaymentEffect: string;
    reverseChargeEffect: string;
    reverseRefundTitle: string;
    reverseRefundSummary: string;
    reverseRefundEffect: string;
    closeTitle: string;
    closeSummary: string;
    closeSettled: string;
    closeOwing: string;
    closeCredit: string;
    closeFinal: string;
    paymentHintMissing: string;
    paymentHintExtra: string;
    reverseHintMissing: string;
    lackNote: string;
    lackAddCharge: string;
    lackReverse: string;
    folioNotFound: string;
  };

  rooms: string;
  roomsSubtitle: string;
  /** The same line where no room is let by the bed. */
  roomsSubtitleWholeRooms: string;
  noRoomsTitle: string;
  noRoomsDescription: string;
  addRooms: string;
  addingRooms: string;
  firstNumber: string;
  roomCount: string;
  capacityPerRoom: string;
  building: string;
  floor: string;
  /** Headings and columns, where "(optional)" belongs to the form alone. */
  buildingColumn: string;
  floorColumn: string;
  floorNumber: string;
  noFloor: string;
  bedsTaken: string;
  sleeps: string;
  tonightColumn: string;
  unitActions: string;
  letByTheBed: string;
  letByTheBedHint: string;
  blockBed: string;
  blockingBed: string;
  unblockBed: string;
  unblockingBed: string;
  blockReason: string;
  blockReasonHint: string;
  blockReasonHintBed: string;
  blockRoom: string;
  unblockRoom: string;
  manageUnit: string;
  unblockUnit: string;
  blockNotifiesNobody: string;
  unitStateInHouse: string;
  unitStateReserved: string;
  unitStateFree: string;
  blockOccupied: string;
  blockInvalid: string;
  blockRefused: string;
  unblockRefused: string;
  reportInsteadOfBlock: string;
  blockReasonPlaceholder: string;
  statRooms: string;
  statBeds: string;
  statOccupied: string;
  statEmpty: string;
  statBlocked: string;
  bedMap: string;
  bedList: string;
  freeTonight: string;
  inHouseTonight: string;
  reservedTonight: string;
  statReserved: string;
  nextArrivalOn: string;
  outOfOrderBeds: string;
  blockedStatus: string;

  /** The Configuration screen (ADR 0036). */
  configuration: {
    subtitle: string;
    sections: string;
    organizationTitle: string;
    organizationHint: string;
    organizationName: string;
    organizationNeedsReach: string;
    propertyTitle: string;
    propertyHint: string;
    propertyName: string;
    currency: string;
    currencyFixed: string;
    currencyChoice: string;
    searchCurrency: string;
    noCurrency: string;
    timeTitle: string;
    timeHint: string;
    timezone: string;
    searchTimezone: string;
    noTimezone: string;
    cutoff: string;
    businessDateNow: string;
    businessDateAfter: string;
    businessDateForward: string;
    businessDateBack: string;
    /** The operating model card (ADR 0057): defaults and words, never rules. */
    modelTitle: string;
    modelHint: string;
    operatingModels: Record<"hotel" | "dormitory", string>;
    /** What each model changes, said under its choice. */
    operatingModelHints: Record<"hotel" | "dormitory", string>;
    housekeepingTitle: string;
    modulesTitle: string;
    modulesHint: string;
    /** `{count}` screens switched on at this Property. */
    modulesCount: string;
    elsewhereTitle: string;
    elsewhereHint: string;
    roomsHint: string;
    peopleHint: string;
    save: string;
    discard: string;
    saveForProperty: string;
    saveForOrganization: string;
    discardChanges: string;
    draftNote: string;
    confirmOrgTitle: string;
    /** `{setting}`, `{from}`, `{to}`: what changes for every Property. */
    orgChangeLine: string;
    /** `{count}` Properties that follow the Organization's answer and will change. */
    reachFollowing: string;
    /** `{count}` Properties with an answer of their own, named in `{names}`. */
    reachKeeping: string;
    /** `{names}` listed, and `{count}` more. */
    reachMore: string;
    confirmOrgChange: string;
    keepEditing: string;
    saving: string;
    saved: string;
    unchanged: string;
    refused: string;
    stale: string;
    currencyFixedRefused: string;
    closedDay: string;
    invalid: string;
    invalidName: string;
    invalidTimezone: string;
    invalidCurrency: string;
    invalidCutoff: string;
    invalidOperatingModel: string;
    /** `{permission}`: the permission that would let this reader change it. */
    readOnly: string;
    fields: Record<
      | "name"
      | "timezone"
      | "currency"
      | "businessDateCutoff"
      | "operatingModel",
      string
    >;
  };

  /** The Integrations screen: webhook endpoints and failed deliveries (ADR 0045). */
  integrations: {
    subtitle: string;
    endpointsCount: string;
    deliveringCount: string;
    failingCount: string;
    openFailuresCount: string;
    endpointsTitle: string;
    endpointsDescription: string;
    noEndpointsTitle: string;
    noEndpointsDescription: string;
    noEndpointsReadOnly: string;
    readOnly: string;
    addEndpoint: string;
    addTitle: string;
    addDescription: string;
    nameLabel: string;
    namePlaceholder: string;
    urlLabel: string;
    urlPlaceholder: string;
    urlHint: string;
    eventsLabel: string;
    events: {
      reservation_created: string;
      reservation_cancelled: string;
      reservation_no_show: string;
      stay_checked_in: string;
      stay_checked_out: string;
      folio_line_posted: string;
    };
    register: string;
    registering: string;
    secretTitle: string;
    secretWarning: string;
    secretUse: string;
    secretCopy: string;
    secretCopied: string;
    secretDone: string;
    endpointHeading: string;
    endpointHintMissing: string;
    operationHeading: string;
    retryAllHeading: string;
    invalid: {
      name: { empty: string; too_long: string };
      url: {
        invalid: string;
        too_long: string;
        not_https: string;
        has_credentials: string;
        blocked_host: string;
      };
      events: { none: string; unknown: string };
    };
    refused: {
      not_permitted: string;
      duplicate_url: string;
      too_many_endpoints: string;
      test_in_flight: string;
      unavailable: string;
      reason_required: string;
    };
    failed: string;
    health: { delivering: string; failing: string; unused: string };
    lastDelivered: string;
    neverDelivered: string;
    queued: string;
    openFailures: string;
    showFailuresOf: string;
    narrowedToEndpoint: string;
    narrowedToUnknownEndpoint: string;
    allEndpoints: string;
    sends: string;
    sendTest: string;
    testEvent: string;
    sendingTest: string;
    testQueued: string;
    remove: string;
    removing: string;
    removeTitle: string;
    removeDescription: string;
    removeConfirm: string;
    dismiss: string;
    failedOperationsTitle: string;
    failedOperationsDescription: string;
    noFailedOperations: string;
    columns: {
      endpoint: string;
      whatHappened: string;
      attempts: string;
      nextAttempt: string;
      actions: string;
      closed: string;
      reason: string;
    };
    lastAttemptAt: string;
    operationStatuses: {
      failed: string;
      retrying: string;
      resolved: string;
      cancelled: string;
    };
    dueNow: string;
    noMoreAttempts: string;
    failures: {
      http_error: string;
      timeout: string;
      connection_failed: string;
      tls_failed: string;
      blocked_address: string;
      invalid_target: string;
      redirect_refused: string;
      secret_unreadable: string;
      source_mismatch: string;
    };
    httpStatus: string;
    receiverSaid: string;
    retry: string;
    retrying: string;
    cancelOperation: string;
    resolveOperation: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    reasonHint: string;
    reasonInvalid: { reason_too_short: string; reason_too_long: string };
    cancelTitle: string;
    cancelDescription: string;
    cancelConfirm: string;
    resolveTitle: string;
    resolveDescription: string;
    resolveConfirm: string;
    failureAdvice: {
      http_error: string;
      timeout: string;
      connection_failed: string;
      tls_failed: string;
      blocked_address: string;
      invalid_target: string;
      redirect_refused: string;
      secret_unreadable: string;
      source_mismatch: string;
    };
    othersNotAvailable: string;
    addressPartHidden: string;
    /** ICU plural on `count`: deliveries due more than five minutes ago and not sent. */
    overdue: string;
    technicalDetails: string;
    closedFailuresTitle: string;
    closedFailuresDescription: string;
    noClosedFailures: string;
    /** `{count}`: how many failures are open. */
    tabOpen: string;
    tabClosed: string;
    failuresViewLabel: string;
    pagesLabel: string;
    /** `{from}`, `{to}` and `{total}`. */
    showing: string;
    newer: string;
    older: string;
    closedByRanza: string;
    closedByYou: string;
    closedByColleague: string;
    closedReasonDelivered: string;
    closedReasonEndpointRemoved: string;
    retryAll: string;
    retryAllTitle: string;
    retryAllDescription: string;
    retryAllConfirm: string;
    /** ICU plural on `count`. */
    retriedAll: string;
    /** The API keys section (ADR 0085). */
    apiKeys: ApiKeysMessages;
    /** Editing an endpoint and rotating its signing secret (ADR 0086). */
    endpointEdit: EndpointEditMessages;
    /** The undelivered-messages section (NT-DEF-06, ADR 0087). */
    notificationQueue: NotificationQueueMessages;
  };

  /**
   * The Branding screen (blueprint 8, ADR 0046): the colour and the logo the
   * Guest/Resident Portal is drawn in. `{ratio}` is a contrast ratio already
   * rounded to one decimal.
   */
  branding: {
    /** `{organization}`. */
    subtitle: string;
    colorTitle: string;
    colorHint: string;
    colorLabel: string;
    colorPicker: string;
    colorEmpty: string;
    /** What a record names a colour or a logo that was not set. */
    defaultTheme: string;
    colorInvalid: string;
    /** `{foreground}`: the word below for the text on the colour. */
    colorReadable: string;
    colorTextSame: string;
    /** `{shade}`, a hex value. */
    colorTextDarker: string;
    colorDetails: string;
    /** `{foreground}`, `{ratio}`: the text on the colour and its contrast. */
    colorDetailsFill: string;
    /** `{ratio}`: the text shade's contrast against white. */
    colorDetailsText: string;
    swatchFill: string;
    swatchText: string;
    foreground: Record<"white" | "black", string>;
    logoTitle: string;
    logoHint: string;
    logoLabel: string;
    logoChoose: string;
    logoChange: string;
    logoNoFile: string;
    logoReading: string;
    /** `{name}`, `{width}`, `{height}`, `{size}`: what was chosen, as read from the file. */
    logoFacts: string;
    logoUsable: string;
    /** Why Save is off while a chosen file cannot be used. */
    logoBlocksSave: string;
    /** `{size}`, `{maximum}`; `{height}`, `{minimum}`; `{width}`, `{height}`, `{maximum}`: the number that broke the rule. */
    logoChosenErrors: Record<
      "too_large" | "too_small" | "dimensions_too_large",
      string
    >;
    logoCurrent: string;
    logoNone: string;
    logoRemove: string;
    logoKeep: string;
    logoWillBeRemoved: string;
    logoErrors: Record<
      | "empty"
      | "too_large"
      | "svg"
      | "unsupported_type"
      | "corrupt"
      | "too_small"
      | "dimensions_too_large",
      string
    >;
    previewTitle: string;
    previewHint: string;
    previewStay: string;
    /** Where the colour and the logo appear in the Portal, and where they do not. */
    previewWhere: string;
    previewButton: string;
    previewLink: string;
    save: string;
    discard: string;
    saving: string;
    saved: string;
    reset: string;
    resetDone: string;
    resetTitle: string;
    resetConsequence: string;
    resetLogoLine: string;
    /** `{color}`: the saved colour that goes. */
    resetColorLine: string;
    resetConfirm: string;
    resetKeep: string;
    resetDraftLine: string;
    refused: string;
    error: string;
    needsReachTitle: string;
    needsReach: string;
    failedTitle: string;
    failedDescription: string;
    retry: string;
  };

  /** The Data Export screen (Blueprint 7.5, Phase 1 data lifecycle). */
  dataExport: {
    tabs: {
      exports: string;
      schedules: string;
      newExport: string;
      newSchedule: string;
    };
    /** `{days}`: how long a ready file can be downloaded. */
    unavailable: string;
    exportsTitle: string;
    /** `{organization}`, `{days}`. */
    exportsDescription: string;
    /** `{organization}`. */
    noExports: string;
    noExportsAction: string;
    /** `{days}`. */
    noExportsDescription: string;
    newExportTitle: string;
    /** `{organization}`. */
    newExportDescription: string;
    /** `{organization}`: what an export contains, before it is asked for. */
    scope: string;
    datasetsTitle: string;
    datasetsDescription: string;
    datasets: {
      residents_guests: string;
      reservations_stays: string;
      rooms_beds: string;
      folios_payments: string;
      audit_log: string;
    };
    datasetDescriptions: {
      residents_guests: string;
      reservations_stays: string;
      rooms_beds: string;
      folios_payments: string;
      audit_log: string;
    };
    /** `{permission}`: the permission's own name, as People says it. */
    datasetNeeds: string;
    datasetNeedsFrontDesk: string;
    cannotRequest: string;
    personalData: string;
    /** `{days}`. */
    whoCanDownload: string;
    notIncluded: string;
    rangeTitle: string;
    rangeDescription: string;
    rangeFrom: string;
    rangeTo: string;
    rangeEmptyFrom: string;
    rangeEmptyTo: string;
    rangePickFrom: string;
    rangePickTo: string;
    rangeClear: string;
    rangeDone: string;
    /** `{count}` days, both ends included. */
    rangeSpan: string;
    /** `{property}`, `{offset}` ("UTC+03:00"): whose clock the days are read on. */
    rangeClock: string;
    rangeMoot: string;
    presetLast30: string;
    presetThisMonth: string;
    presetLastMonth: string;
    presetThisYear: string;
    formatTitle: string;
    formatDescription: string;
    formats: {
      csv: { title: string };
      json: { title: string; hint: string };
    };
    stackedWarning: string;
    /** `{property}`, `{offset}` ("UTC+03:00"): the file's times are UTC; the Property's clock is not. */
    columnsNote: string;
    /** Beside the disabled request button: why it is. */
    requestNeedsDataset: string;
    requestNeedsPermission: string;
    requestButton: string;
    requesting: string;
    cancel: string;
    requestSuccess: string;
    requestFailed: string;
    /** `{datasets}`: the datasets the role will not cover, named. */
    refusedDatasets: string;
    invalid: {
      no_datasets: string;
      unknown_dataset: string;
      unknown_format: string;
      range_not_a_day: string;
      range_backwards: string;
      name_missing: string;
    };
    scheduleTitle: string;
    scheduleDescription: string;
    scheduleName: string;
    scheduleNamePlaceholder: string;
    frequencyTitle: string;
    frequencies: {
      daily: string;
      weekly: string;
      monthly: string;
    };
    frequencyEvery: {
      daily: string;
      weekly: string;
      monthly: string;
    };
    /** `{when}`: the first run's time; `{every}`: how often it repeats. */
    firstRun: string;
    /** `{days}`. */
    scheduleKeeps: string;
    scheduleNoRange: string;
    createScheduleButton: string;
    creatingSchedule: string;
    scheduleSuccess: string;
    scheduleFailed: string;
    schedulesTitle: string;
    /** `{organization}`. */
    schedulesDescription: string;
    noSchedules: string;
    noSchedulesDescription: string;
    scheduleHeaders: {
      name: string;
      datasets: string;
      status: string;
      nextRun: string;
    };
    /** `{when}`: when the schedule last ran; its outcome is said after it. */
    lastRun: string;
    neverRun: string;
    showInHistory: string;
    scheduleStatuses: {
      active: string;
      paused: string;
    };
    /** `{name}`: who made the schedule. */
    madeBy: string;
    /** `{name}`: the creator, whose latest run was refused. */
    pausedBecauseCreatorCannot: string;
    pausedByHand: string;
    pause: string;
    resume: string;
    tableHeaders: {
      datasets: string;
      status: string;
      requestedAt: string;
    };
    statuses: {
      pending: string;
      processing: string;
      ready: string;
      failed: string;
      expired: string;
    };
    /** `{duration}`: "40 s", "3 min". */
    waitingFor: string;
    preparingFor: string;
    slowNote: string;
    /** Why an export failed, by the code the database holds for it. */
    failures: {
      requester_not_permitted: string;
      /** `{rows}`, `{megabytes}`: the limits. */
      too_large: string;
      worker_stopped: string;
      internal_error: string;
    };
    requestAgain: string;
    download: string;
    /** `{name}`: who asked, when the reader is not them and does not reach every Property. */
    downloadNotRequester: string;
    downloadRoleLacks: string;
    /** `{date}`: when a ready export stops being downloadable. */
    expiresOn: string;
    personalBadge: string;
    rangeBetween: string;
    rangeSince: string;
    rangeUntil: string;
    /** `{count}` records of one dataset. */
    recordCount: string;
    failedTitle: string;
    failedDescription: string;
    retry: string;
  };

  /** The Human Resources and Payroll screen (Blueprint 5.11, Phase 4). */
  hr: {
    heading: string;
    peoplePointer: string;
    peoplePointerLink: string;
    subtitle: string;
    tabs: {
      employees: string;
      rota: string;
      leave: string;
      payroll: string;
      rules: string;
      timeClock: string;
    };
    employees: {
      filterDepartment: string;
      person: string;
      property: string;
      actions: string;
      search: string;
      allDepartments: string;
      /** ICU plurals on `employed` and `left`. */
      counts: string;
      /** ICU plural on `count`. */
      showLeft: string;
      noMatch: string;
      allLeft: string;
      showAll: string;
      hasLogin: string;
      wholeOrganization: string;
      anotherProperty: string;
      noEmployeesReadOnly: string;
      startDateHint: string;
      startDate: string;
      /** `{property}`. */
      registersAt: string;
      edit: string;
      /** `{name}`. */
      editTitle: string;
      editDescription: string;
      detailsSaved: string;
      saveDetails: string;
      ibanKeepHint: string;
      payHeading: string;
      /** `{amount}`. */
      payNow: string;
      /** `{month}`, `{amount}`. */
      payFrom: string;
      /** `{currency}`. */
      newGrossPay: string;
      effectiveFrom: string;
      payHint: string;
      changePay: string;
      wageSaved: string;
      /** `{amount}`, `{month}`. */
      raiseFrom: string;
      terminatePeople: string;
      title: string;
      register: string;
      registerTitle: string;
      registerHeading: string;
      registerWhoTitle: string;
      registerJobTitle: string;
      registerPayTitle: string;
      registerContactTitle: string;
      registerHintMissing: string;
      editTabDetails: string;
      editStartTitle: string;
      editContactBankTitle: string;
      editPayNowTitle: string;
      editPayFromTitle: string;
      editHintNewPay: string;
      registerDescription: string;
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      department: string;
      position: string;
      contract: string;
      since: string;
      grossPay: string;
      /** `{currency}`: what the Property pays in, already a code. */
      grossPayIn: string;
      iban: string;
      ibanHint: string;
      status: string;
      noEmployeesTitle: string;
      /** Says that employment records are kept apart from sign-in access. */
      noEmployeesDescription: string;
      unregisteredTitle: string;
      /** Says why a login with no employment record is not on the rota or in payroll. */
      unregisteredDescription: string;
      registerAsEmployee: string;
      /** `{email}`: the login the new record will be linked to. */
      registerForLogin: string;
      submit: string;
      submitting: string;
      cancel: string;
      contracts: {
        full_time: string;
        part_time: string;
        seasonal: string;
        fixed_term: string;
      };
      statuses: {
        active: string;
        terminated: string;
      };
      /** `{date}`: the last day of employment, already formatted. */
      leftOn: string;
      terminate: string;
      /** `{name}` */
      terminateTitle: string;
      /** Says that ending employment does not end access to the system. */
      terminateDescription: string;
      terminateDate: string;
      terminateConfirm: string;
      terminating: string;
    };
    rota: {
      previousWeek: string;
      nextWeek: string;
      thisWeek: string;
      emptyTitle: string;
      registerFirst: string;
      nobodyHereTitle: string;
      nobodyHere: string;
      goToEmployees: string;
      hintReadOnly: string;
      title: string;
      hint: string;
      staffMember: string;
      today: string;
      shifts: {
        morning: string;
        evening: string;
        day: string;
        off: string;
      };
      shiftTimes: {
        morning: string;
        evening: string;
        day: string;
        off: string;
      };
    };
    leave: {
      incomplete: string;
      chooseStaffMember: string;
      nobodyHereToRequest: string;
      registerFirstToRequest: string;
      showRequests: string;
      filterAll: string;
      emptyTitle: string;
      /** `{status}`. */
      noneWithStatus: string;
      showAll: string;
      /** `{name}`. */
      confirmApproveTitle: string;
      confirmDeclineTitle: string;
      /** `{type}`, `{from}`, `{to}`. */
      confirmDates: string;
      confirmApproveEffect: string;
      confirmDeclineEffect: string;
      confirmFinal: string;
      title: string;
      requestLeave: string;
      requestLeaveTitle: string;
      leaveWhoTitle: string;
      leaveSearch: string;
      leaveMore: string;
      leaveNoMatches: string;
      leaveWhatTitle: string;
      leaveWhenTitle: string;
      leaveHintMissing: string;
      staffMember: string;
      type: string;
      dates: string;
      days: string;
      status: string;
      actions: string;
      approve: string;
      decline: string;
      clashWarning: string;
      noLeaves: string;
      startsOn: string;
      endsOn: string;
      notes: string;
      notesPlaceholder: string;
      submit: string;
      submitting: string;
      cancel: string;
      employeeLeft: string;
      types: {
        annual: string;
        sick: string;
        unpaid: string;
        emergency: string;
        maternity: string;
      };
      statuses: {
        pending: string;
        approved: string;
        rejected: string;
      };
    };
    payroll: {
      notApproved: string;
      blockedBadge: Record<
        "period_not_ended" | "no_employees" | "no_deduction_rules",
        string
      >;
      goToEmployees: string;
      confirmPlaceholders: string;
      confirmUnderstood: string;
      confirmHintMissing: string;
      payslipDeductionsTitle: string;
      print: string;
      period: string;
      /** `{amount}` and `{total}`, already formatted in the run's currency. */
      summaryGrossNet: string;
      gross: string;
      net: string;
      socialSecurity: string;
      incomeTax: string;
      stampDuty: string;
      approve: string;
      approving: string;
      approved: string;
      previousPeriod: string;
      nextPeriod: string;
      /** `{period}`. */
      confirmTitle: string;
      /** `{count}` employees, `{currency}` a code, `{amount}` and `{total}` formatted. */
      confirmBody: string;
      /** Says the run locks, and that nothing yet reverses or revises one. */
      confirmLocked: string;
      confirm: string;
      cancel: string;
      /** `{date}`: when the run was approved, already formatted. */
      approvedOn: string;
      /** What approving covers: every employee of the Organization. */
      organizationWide: string;
      payslip: string;
      payslipTitle: string;
      paidTo: string;
      noBankAccount: string;
      actions: string;
      /** The deductions are not approved figures (HR-S1-28). */
      placeholderTitle: string;
      placeholderBody: string;
      /** Shown instead of the run to somebody who does not reach every Property. */
      needsReach: {
        title: string;
        description: string;
      };
      blocked: {
        period_not_ended: string;
        no_employees: string;
        no_deduction_rules: string;
      };
    };
    /** What a command that did not happen says, by the module's own reasons. */
    outcomes: {
      invalid: {
        name: string;
        department: string;
        position: string;
        email: string;
        grossPay: string;
        currency: string;
        iban: string;
        period: string;
        dates: string;
        terminatedOn: string;
        shiftTime: string;
        request: string;
        effectiveFrom: string;
        reason: string;
        rule: string;
        idempotencyKey: string;
        status: string;
        breakMinutes: string;
      };
      refused: {
        not_permitted: string;
        employee_terminated: string;
        already_terminated: string;
        already_registered: string;
        other_property: string;
        leave_overlap: string;
        leave_decided: string;
        payroll_needs_organization_reach: string;
        payroll_no_employees: string;
        payroll_mixed_currency: string;
        payroll_draft_exists: string;
        wage_period_approved: string;
        payroll_period_not_ended: string;
        payroll_currency_required: string;
        payroll_no_deduction_rules: string;
        payroll_run_not_reversible: string;
        payroll_already_reversed: string;
        payroll_not_reversed: string;
        payroll_already_adjusted: string;
        payout_key_reused: string;
        payout_already_paid: string;
        payout_not_payable: string;
        payout_order: string;
        clock_no_employee: string;
        clock_no_property: string;
        clock_ambiguous: string;
        clock_already_in: string;
        clock_not_in: string;
        clock_break_too_long: string;
        time_entry_own_hours: string;
        rule_overlaps: string;
        rule_not_found: string;
      };
      error: string;
    };
  };

  /**
   * The Rates section of the Configuration screen (ADR 0038): a nightly price
   * per kind of Unit.
   */
  rates: {
    title: string;
    hint: string;
    perNight: string;
    /** ICU plural on `count`: the Units of one kind a booking can be placed on. */
    units: string;
    noPrice: string;
    unpricedHint: string;
    /** `{count}` kinds of Unit that have Units here and no price. */
    unpricedCount: string;
    noUnitsHint: string;
    /** `{currency}` the price was set in, `{property}` what the Property trades in now. */
    stale: string;
    /** `{currency}`: what a price is typed in. */
    invalid: string;
    /** `{type}`: the kind of Unit, for the field's accessible name. */
    priceFor: string;
    /** ICU plural on `count`: a bed in a room with that many beds (ADR 0038 amended). */
    bedInRoom: string;
    /** ICU plural on `count`: the beds in rooms of one size. */
    beds: string;
    /** Under the general bed price, once there are sizes below it. */
    bedAnyRoomHint: string;
    /** Under a size with no price of its own, while the general bed price is set. */
    sizeFallbackHint: string;
  };

  /**
   * The room calendar (RANZ-25). Grouped, so the screen's copy reads as one
   * block in each language and `useTranslations("roomCalendar")` scopes it.
   */
  roomCalendar: {
    subtitle: string;
    previous: string;
    next: string;
    today: string;
    from: string;
    to: string;
    emptyFrom: string;
    emptyTo: string;
    pickFrom: string;
    pickTo: string;
    chosenDay: string;
    length: string;
    lengthOption: string;
    lengthTerm: string;
    previousTerm: string;
    nextTerm: string;
    termHint: string;
    freeRowTerm: string;
    freeRowTermHint: string;
    freeAllMonth: string;
    bedsPeakLabel: string;
    floorFilter: string;
    allFloors: string;
    floorOption: string;
    noFloor: string;
    noBuilding: string;
    search: string;
    searchPlaceholder: string;
    filters: string;
    filtersCount: string;
    filtersHint: string;
    showRequested: string;
    showDeparted: string;
    collapseAll: string;
    expandAll: string;
    overlapCount: string;
    bookedWhileBlockedCount: string;
    legend: string;
    requested: string;
    confirmed: string;
    inHouse: string;
    overdue: string;
    departed: string;
    overlap: string;
    clashes: string;
    bookedWhileBlocked: string;
    blocked: string;
    outOfService: string;
    gridLabel: string;
    roomColumn: string;
    freeRow: string;
    freeRowHint: string;
    freeOn: string;
    expand: string;
    collapse: string;
    bedsTakenLabel: string;
    barLabel: string;
    barLabelOverdue: string;
    barOverdueCard: string;
    barLabelLate: string;
    barLabelGone: string;
    barLateCard: string;
    barGoneCard: string;
    openBooking: string;
    noGuestRecorded: string;
    noEndDate: string;
    refreshFailed: string;
    noRoomsTitle: string;
    noRoomsDescription: string;
    goToRooms: string;
    noMatchTitle: string;
    noMatchDescription: string;
    clearFilters: string;
    filteredNote: string;
    nothingBooked: string;
    failedTitle: string;
    failedDescription: string;
    retry: string;
    loading: string;
    goneTitle: string;
    goneNote: string;
    changedNote: string;
    overlapNote: string;
    clashNote: string;
    clashStayNote: string;
    clashesStay: string;
    windowFailed: string;
    blockedNote: string;
    overdueNote: string;
    notArrivedLate: string;
    lateNote: string;
    didNotArriveNote: string;
    wasDueToArrive: string;
    arrives: string;
    arrived: string;
    /** The first night in this room, for a Guest moved into it (AB-S3-06). */
    inRoomSince: string;
    leaves: string;
    wasDue: string;
    daysLate: string;
    left: string;
    booked: string;
    nightsLabel: string;
    nightsSoFar: string;
    nights: string;
    stayType: string;
    reservationCode: string;
    roomStatus: string;
    roomReadiness: Record<
      "ready" | "awaiting_inspection" | "dirty" | "occupied",
      string
    >;
    guest: string;
    resident: string;
    balance: string;
    balanceAsOfCharge: string;
    laterNightsPost: string;
    /** A Resident is not charged by the night (RT-S2-05): what does post. */
    laterNightsPostResident: string;
    folioClosed: string;
    open: Record<"arrivals" | "departures" | "reservations", string>;
    /** The short word a bar carries beside a warning's icon, when it fits. */
    barWord: Record<"overlap" | "bookedWhileBlocked" | "clashes", string>;
    typeFilter: string;
    allTypes: string;
    stateFilter: string;
    allStates: string;
    unitState: Record<
      "available" | "occupied" | "blocked" | "out_of_service",
      string
    >;
    /** Beneath the subtitle, for a viewer who may move bookings. */
    moveHint: string;
    moveHintTouch: string;
    /** On a bar the viewer may drag, in its tooltip. */
    dragHint: string;
    dragHintTouch: string;
    /** On the grip at the end of a bar. */
    resizeHint: string;
    /** On the outline a drag draws where the bar cannot go. */
    dropBlocked: string;
    /** Beneath the subtitle, for a viewer who may book (RC-S5-02). */
    bookHint: string;
    /** In place of the subtitle, for a viewer who may do both: one line beside New reservation. */
    moveAndBookHint: string;
    /** The one-press confirm for a pulled end (RC-S5-04); `{nights}` is the whole stay. */
    quickDeparture: string;
    quickMore: string;
    quickSave: string;
    /** The drawer's way to move a booking without a mouse. */
    moveAction: string;
    moveBooking: string;
    moveBookingSummary: string;
    confirmMove: string;
    moveFrom: string;
    moveTo: string;
    cannotMoveTitle: string;
    /** What the calendar already knows against a move; `{unit}` or `{guest}`. */
    moveConflict: Record<
      | "past"
      | "notSellable"
      | "blocked"
      | "outOfService"
      | "booked"
      | "occupied"
      | "leavesToday"
      | "ended"
      | "noBooking",
      string
    >;
  };
  /** The desk layouts of Today (docs/features/today-layouts). */
  todayLayouts: TodayLayoutsMessages;
  imports: ImportsMessages;
  inventory: InventoryMessages;
  procurement: ProcurementMessages;
  portalDesk: PortalDeskMessages;
  brandingPresentation: BrandingPresentationMessages;
  featureConfig: FeatureConfigMessages;
  storefront: StorefrontMessages;
  palette: PaletteMessages;
  /** Guest 360 and the booking form's upgrades (ADR 0071). */
  guests: GuestsMessages;
  crm: CrmMessages;
  distributionScreen: DistributionMessages;
  payments: PaymentsMessages;
  /** Loyalty and add-ons (blueprint 5.12, ADR 0085). */
  loyalty: LoyaltyMessages;
  /** Bookable resources (blueprint 5.19, ADR 0085). */
  resources: ResourcesMessages;
  analyticsCrossModule: CrossModuleMessages;
  /** The Tasks screen (blueprint 5.17). */
  tasks: TasksMessages;
  hrProduction: HrProductionMessages;
  /** The Turkey pack screen (ADR 0083). */
  compliance: ComplianceMessages;
  /** The food and beverage screen (ADR 0077). */
  foodAndBeverage: FoodAndBeverageMessages;
  /** The Today dashboard (docs/features/today-dashboard). */
  dashboard: {
    /** Greeting before noon, followed by the name. */
    greetingMorning: string;
    greetingAfternoon: string;
    greetingEvening: string;
    /** When the figures were read, {time}. */
    updated: string;
    /** A refresh failed; the figures are from {time}. */
    stale: string;
    /** Between midnight and the cutoff: the clock is on {date}, the Property still works the day shown. */
    workingDayStill: string;
    newBooking: string;
    attentionTitle: string;
    nothingNeedsAttention: string;
    attentionIncomplete: string;
    attentionMore: string;
    notReady: string;
    notReadyDetail: string;
    notReadyDirty: string;
    notReadyAwaitingInspection: string;
    notReadyOccupied: string;
    notReadyOutOfService: string;
    blocked: string;
    blockerNotConfirmed: string;
    blockerUnitBlocked: string;
    blockerUnitOutOfService: string;
    blockerUnitOccupied: string;
    overdue: string;
    overdueDetail: string;
    overdueLabel: string;
    leavesOwing: string;
    leavesOwingDetail: string;
    outOfService: string;
    outOfServiceDetail: string;
    openArrivals: string;
    openDepartures: string;
    openFolio: string;
    openBoard: string;
    openRooms: string;
    urgentRepair: string;
    dueBack: string;
    dueBackDetail: string;
    requestReference: string;
    openMaintenance: string;
    daysWaiting: string;
    daysWaitingCount: string;
    daysWaitingDetail: string;
    openCloseDay: string;
    maintenanceTitle: string;
    openRequests: string;
    statusNew: string;
    statusInProgress: string;
    statusWaitingForParts: string;
    roomsOutOfOrder: string;
    arrivals: string;
    checkedIn: string;
    departures: string;
    checkedOut: string;
    leaveOverdue: string;
    occupancy: string;
    inHouseOf: string;
    expectedTonight: string;
    /** Said under tonight's figure when overdue Guests are counted as staying. */
    tonightOverdue: string;
    /** Between a figure and the whole it is of: 3 / 9, or 3 من 9 where a slash reads either way. */
    ofSeparator: string;
    noUnits: string;
    roomsReadyForArrivals: string;
    roomsNotReadyYet: string;
    toClean: string;
    waitingOnGuestsCount: string;
    waitingOnGuests: string;
    awaitingInspection: string;
    readyRooms: string;
    arrivalsWaiting: string;
    arrivalRooms: string;
    owedOnDepartures: string;
    guests: string;
    openFolios: string;
    openFoliosOwed: string;
    openFoliosOwedLater: string;
    openFoliosOwedNothing: string;
    overdueOwing: string;
    movements: string;
    tabArrivals: string;
    tabDepartures: string;
    stateReady: string;
    stateNotReady: string;
    stateBlocked: string;
    nights: string;
    openEnded: string;
    leavesToday: string;
    allArrivals: string;
    allDepartures: string;
    noArrivalsTitle: string;
    noArrivalsDescription: string;
    noDeparturesTitle: string;
    noDeparturesDescription: string;
    openReservations: string;
    cleanFirst: string;
    roomCount: string;
    priorityArrival: string;
    priorityInspect: string;
    priorityLeaving: string;
    priorityQueue: string;
    floor: string;
    noFloor: string;
    nothingToClean: string;
    rooms: string;
    ready: string;
    awaiting: string;
    dirty: string;
    roomsByFloor: string;
    roomsEmptyOnly: string;
    floorReady: string;
    owing: string;
    largestBalances: string;
    allFolios: string;
    /** The largest-balances list when no open Folio is owed anything. */
    noBalances: string;
    noOwingTitle: string;
    noOwingDescription: string;
    sectionUnavailable: string;
    sectionUnavailableDescription: string;
    retry: string;
    nothingForRole: string;
    filterArrivalsToCome: string;
    filterOwing: string;
    filterOverdueOwing: string;
    filterInService: string;
    filterReady: string;
    filterAwaitingInspection: string;
    filterDirty: string;
    filterOutOfService: string;
    filterForArrival: string;
    filterCleanFirst: string;
    filterFloor: string;
    filterNoFloor: string;
    filterOpenFolios: string;
    filterFreeFemale: string;
    filterFreeMale: string;
    filterFreeAnyone: string;
    emptyBedsTitle: string;
    emptyBedsHint: string;
    emptyBedsAllBlocks: string;
    filterFreeInBlock: string;
    filterBlock: string;
    openWorkTitle: string;
    openWorkHint: string;
    openWorkRequests: string;
    openWorkMaintenance: string;
    openWorkRequestsLink: string;
    openWorkMaintenanceLink: string;
    openWorkOutOfOrderLink: string;
    openWorkUrgent: string;
    overdueTitle: string;
    overdueHint: string;
    overdueResidents: string;
    overdueSummary: string;
    overdueLink: string;
    rollCallTitle: string;
    rollCallHint: string;
    rollCallLink: string;
    filterShowAll: string;
    filterReadyCount: string;
    roomOccupiedNoMark: string;
    activityTitle: string;
    activityEmpty: string;
    openAuditLog: string;
    chargesTitle: string;
    chargesNote: string;
    openFinance: string;
    bookedTitle: string;
    bookedNote: string;
    bookedColNight: string;
    bookedColUnits: string;
    bookedColShare: string;
    bookedOf: string;
    openCalendar: string;
    stripTitle: string;
    stripAttention: string;
    stripUnread: string;
    stripPartial: string;
    allRoomsToClean: string;
    allOpenFolios: string;
    allOwing: string;
  };
  /** The Housekeeping screen (RANZ-28). */
  /** The Rooms & beds screen's own words, beyond the shared room labels. */
  roomsPage: {
    otherRooms: string;
    addDescription: string;
    /** Whom a room admits (RB-S5-14, RB-S5-15). `{room}` is its number. */
    admitsTitle: string;
    admitsHint: string;
    admitsChange: string;
    admitsHeading: string;
    admitsChangeHint: string;
    admitsSave: string;
    admitsSaving: string;
    admitsStillHeld: string;
    admitsRefused: string;
    roomTypeLabel: string;
    firstNumberHint: string;
    previewRange: string;
    previewFloor: string;
    previewSleeps: string;
    previewBeds: string;
    previewIncomplete: string;
    addHeading: string;
    addWhatTitle: string;
    addNumbersTitle: string;
    addWhereTitle: string;
    addCount: string;
    firstNumberInvalid: string;
    countInvalid: string;
    capacityInvalid: string;
    floorInvalid: string;
    buildingInvalid: string;
    taken: string;
    notPermitted: string;
    refused: string;
    bedsOnlyRoom: string;
    invalidGeneric: string;
    discardDraft: string;
    discardDraftHint: string;
    discardConfirm: string;
    discardKeep: string;
    alreadyInUse: string;
    addLargeConfirm: string;
    addCountSure: string;
    added: string;
    statFree: string;
    statFreeHint: string;
    roomMap: string;
    /** The list view's first column where no room is let by the bed (`rooms` otherwise). */
    roomColumn: string;
    roomList: string;
    roomDetails: string;
    blockNeedsPermission: string;
    reportStillOpen: string;
    occupiedCannotBlock: string;
    showOnCalendar: string;
    openStay: string;
    unitStateReservedLate: string;
    reservedLateBadge: string;
    findRoom: string;
    showStates: string;
    showAll: string;
    noMatchTitle: string;
    noMatchDescription: string;
    targetHidden: string;
    noRoomsReadOnly: string;
    housekeepingLink: string;
    refresh: string;
  };

  housekeeping: {
    subtitle: string;
    /** No Property the viewer may use housekeeping at, or not the one named. */
    noRoomsTitle: string;
    noRoomsDescription: string;
    statRooms: string;
    statDirty: string;
    statClean: string;
    statInspected: string;
    statReady: string;
    room: string;
    location: string;
    status: string;
    changed: string;
    occupancy: string;
    dirty: string;
    clean: string;
    inspected: string;
    notRecorded: string;
    inHouse: string;
    vacant: string;
    outOfService: string;
    beds: string;
    floorNumber: string;
    markClean: string;
    markInspected: string;
    markDirty: string;
    saving: string;
    marked: string;
    refused: string;
    invalid: string;
    readOnly: string;
    roomActions: string;
    actions: string;
    inspectionTitle: string;
    inspectionHint: string;
    organizationDefault: string;
    thisProperty: string;
    useDefault: string;
    on: string;
    off: string;
    flow: string;
    flowReady: string;
    saved: string;
    settingRefused: string;
    defaultNeedsReach: string;
    awaitingInspection: string;
    inspectionReadOnlyOn: string;
    inspectionReadOnlyOff: string;
    todayColumn: string;
    priorityArrival: string;
    priorityInspect: string;
    priorityLeaving: string;
    floorFilter: string;
    selectAllRooms: string;
    noFloor: string;
    neverMarked: string;
    reportProblem: string;
    reportFault: {
      eyebrow: string;
      lead: string;
      outOfOrder: string;
      fullReport: string;
      hint: string;
      submit: string;
      submitting: string;
      raised: string;
      done: string;
      invalid: string;
      refused: string;
    };
    turnoverTab: string;
    stayoverTab: string;
    /** The short name of the stayover list as a tile in the phone's counts row. */
    stayoverTile: string;
    stayoverDue: string;
    stayoverDone: string;
    stayoverSchedule: string;
    stayoverAllDone: string;
    stayoverReadOnly: string;
    stayoverBlockFilter: string;
    stayoverAllBlocks: string;
    stayoverAllFloors: string;
    noBlock: string;
    stayoverGroupProgress: string;
    stayoverPeople: string;
    stayoverCleanedToday: string;
    stayoverOverdue: string;
    stayoverDueToday: string;
    stayoverLastCleaned: string;
    stayoverSince: string;
    stayoverUndoRoom: string;
    stayoverUndo: string;
    stayoverMarkRoom: string;
    stayoverMark: string;
    stayoverRefused: string;
    stayoverEmptyTitle: string;
    stayoverEmptyDescription: string;
    cadenceNone: string;
    cadenceEvery: string;
    cadenceWeekly: string;
    stayoverSettingsTitle: string;
    stayoverSettingsHint: string;
    stayoverKindDefault: string;
    stayoverFollowsDefault: string;
    stayoverKindNone: string;
    stayoverKindInterval: string;
    stayoverKindWeekly: string;
    stayoverEvery: string;
    stayoverOn: string;
    stayoverApplies: string;
    stayoverSave: string;
  };

  /** The Maintenance screen (RANZ-33). */
  maintenance: {
    heading: string;
    newRequest: string;
    requestsTab: string;
    settingsTab: string;
    statOpen: string;
    statUrgent: string;
    statOutOfOrder: string;
    statDone: string;
    reference: string;
    bedInRoom: string;
    outOfOrder: string;
    backOn: string;
    overdueSince: string;
    notAssigned: string;
    noLongerHere: string;
    formerStaff: string;
    emptyColumn: string;
    noRequestsTitle: string;
    noRequestsDescription: string;
    readOnly: string;
    /** Heads a request drawer the viewer may read but not change. */
    sheetReadOnly: string;
    /** Photographs and PDFs on a work order (ADR 0074). */
    attachments: {
      title: string;
      empty: string;
      add: string;
      sending: string;
      caption: string;
      /** `{max}` is the size limit, written for the locale. */
      hint: string;
      open: string;
      /** `{who}`, `{when}`, `{size}`. */
      by: string;
      /** `{count}`. */
      added: string;
      tooLarge: string;
      wrongType: string;
      refused: string;
      invalid: string;
      unavailable: string;
      failed: string;
      loadFailed: string;
    };
    filterPriority: string;
    filterAssignee: string;
    allPriorities: string;
    everyone: string;
    unassigned: string;
    outOfOrderOnly: string;
    showCancelled: string;
    moveTo: string;
    cardActions: string;
    openRequest: string;
    reportedBy: string;
    /** A work order the service plan raised has no reporter. */
    reportedByPlan: string;
    reportedOn: string;
    where: string;
    details: string;
    noDetails: string;
    assignee: string;
    priority: string;
    state: string;
    cancelReason: string;
    outOfOrderSince: string;
    heldAfterDone: string;
    assign: string;
    reopen: string;
    cancelRequest: string;
    cancelTitle: string;
    cancelHint: string;
    reason: string;
    reasonPlaceholder: string;
    keep: string;
    takeOutOfOrder: string;
    takeOutHint: string;
    expectedBack: string;
    returnToService: string;
    returnHint: string;
    note: string;
    notePlaceholder: string;
    reportTitle: string;
    reportDescription: string;
    searchRequests: string;
    searchPlaceholder: string;
    mine: string;
    assignToMe: string;
    reportedAge: string;
    movedAge: string;
    doneReturnsRoom: string;
    doneKeepsRoomOut: string;
    doneHoldsRoom: string;
    noMatchTitle: string;
    noMatchDescription: string;
    showAllRequests: string;
    alreadyOpenForRoom: string;
    saveForProperty: string;
    saveForOrganization: string;
    unsavedChanges: string;
    discardChanges: string;
    confirmOrgTitle: string;
    orgChangeLine: string;
    orgChangeNote: string;
    confirmOrgChange: string;
    keepEditing: string;
    whatIsWrong: string;
    whatPlaceholder: string;
    moreDetails: string;
    unit: string;
    chooseUnit: string;
    howUrgent: string;
    assignTo: string;
    decideLater: string;
    outOfOrderSwitch: string;
    unitBlocked: string;
    alreadyOut: string;
    send: string;
    saving: string;
    save: string;
    close: string;
    impactTitle: string;
    impactInHouse: string;
    impactInHouseOpen: string;
    impactBooking: string;
    /** Opens the booking in Change booking, in a new tab (AB-S1-17). */
    impactChangeBooking: string;
    impactOpenBooking: string;
    aGuest: string;
    impactHint: string;
    confirmOutOfOrder: string;
    reportHeading: string;
    reportHintMissing: string;
    reported: string;
    saved: string;
    returned: string;
    heldElsewhere: string;
    stillOut: string;
    refused: string;
    invalid: string;
    stale: string;
    blocked: string;
    needsAssignee: string;
    outOfReach: string;
    needsReturnPermission: string;
    settingsTitle: string;
    settingsHint: string;
    assigneeRequired: string;
    whenReturns: string;
    onDone: string;
    onConfirmation: string;
    returnsAs: string;
    organizationDefault: string;
    thisProperty: string;
    useDefault: string;
    yes: string;
    no: string;
    settingRefused: string;
    defaultNeedsReach: string;
    settingReadOnly: string;
    reportProblem: string;
    equipmentTab: string;
    planTab: string;
    addEquipment: string;
    editEquipment: string;
    equipmentName: string;
    equipmentNamePlaceholder: string;
    category: string;
    categoryPlaceholder: string;
    whereIs: string;
    atRoom: string;
    atPlace: string;
    place: string;
    placePlaceholder: string;
    interval: string;
    intervalHint: string;
    equipmentHeading: string;
    equipmentHintMissing: string;
    lastServiced: string;
    nextService: string;
    notScheduled: string;
    neverServiced: string;
    retire: string;
    restore: string;
    retired: string;
    showRetired: string;
    noEquipmentTitle: string;
    noEquipmentDescription: string;
    equipmentReadOnly: string;
    noPlanTitle: string;
    noPlanDescription: string;
    daysOverdue: string;
    dueToday: string;
    inDays: string;
    everyMonths: string;
    createWorkOrder: string;
    workOrderOpen: string;
    workOrderTitle: string;
    service: string;
    equipment: string;
    noEquipmentChosen: string;
    noRoomChosen: string;
    chooseRoomOrEquipment: string;
    costTitle: string;
    cost: string;
    vendor: string;
    vendorPlaceholder: string;
    noCost: string;
    chargeTitle: string;
    chargeHint: string;
    guest: string;
    chooseGuest: string;
    amount: string;
    charge: string;
    noChargeable: string;
    reversedCharge: string;
    inHouseNow: string;
    leftOn: string;
    loading: string;
    chargeUnavailable: string;
    actions: string;
    change: string;
    conditions: Record<"working" | "due" | "overdue" | "fault", string>;
    states: Record<
      "new" | "in_progress" | "waiting_for_parts" | "done" | "cancelled",
      string
    >;
    priorities: Record<"urgent" | "this_week" | "can_wait", string>;
    returnAs: Record<"dirty" | "clean" | "inspected", string>;
  };

  analytics: {
    rangeToday: string;
    range7d: string;
    range30d: string;
    rangeMonth: string;
    rangeSelectorLabel: string;
    /** Said in place of the revenue figures to somebody who is not shown them. */
    financialsMaskedNotice: string;
    cash: string;
    card: string;
    bankTransfer: string;
    other: string;
    /** A trailing window, named and explained as a month is (ANALYTICS-09). */
    window: {
      today: string;
      "7d": string;
      "30d": string;
      /** `{from}` to `{to}`. */
      span: string;
      noActivityTitle: string;
    };
    /** One month, explained (docs/features/analytics, slice 2). */
    month: {
      navigation: string;
      previousMonth: string;
      nextMonth: string;
      /** A month not yet over: `{closed}` of `{total}` business days have closed. */
      monthToDate: string;
      /** The same, for a window that is not a month. */
      closedOf: string;
      closedOfOne: string;
      monthToDateOne: string;
      /** What a period that is not over rests on: which days each figure counts. */
      openNote: string;
      openNoteNoMoney: string;
      /** A month that is over with days never closed: `{unclosed}` of `{total}`. */
      incompleteBadge: string;
      incompleteNote: string;
      incompleteNoteNoMoney: string;
      /** ICU plural on `count`: days waiting for the front desk to close them. */
      waiting: string;
      noFiguresYet: string;
      closeDayLink: string;
      closeDayWho: string;
      beforeOpening: string;
      /** ICU plural on `count`: occupied nights with no charge, under a figure that rests on charges. */
      understated: string;
      seeUncharged: string;
      /** ICU plural on `count`: the same, when it leaves no revenue to work out. */
      revenueUnknown: string;
      noClosedDays: string;
      /** `{count}` days behind the button that opens the table on a phone. */
      showDays: string;
      hideDays: string;
      /** `{reference}`: the booking a Stay in the day's drawer came from. */
      openBooking: string;
      openFolio: string;
      unchargedAction: string;
      /** `{date}`: the first closed day that holds one of the nights, already written for the reader. */
      unchargedFirstDay: string;
      /** `{date}`: the Property's business date today. */
      asOf: string;
      /** `{month}`: the month's name. */
      noActivityTitle: string;
      noActivityDescription: string;
      notFoundTitle: string;
      notFoundDescription: string;
      headline: string;
      occupancy: string;
      /** `{occupied}` of `{available}` nights. */
      occupancyArithmetic: string;
      occupancyNone: string;
      adr: string;
      /** `{revenue}` over `{nights}` charged Guest nights. */
      adrArithmetic: string;
      adrNone: string;
      revPar: string;
      /** `{revenue}` over `{nights}` available nights. */
      revParArithmetic: string;
      revParNone: string;
      /** The prior month's `{month}` and its figure `{value}`. */
      againstPrior: string;
      /** `{value}`: a signed number of percentage points. */
      pointsChange: string;
      /** `{month}`: the prior month, compared over the same elapsed days. */
      sameElapsedDays: string;
      /** `{month}`: the prior month, which had no activity in the days compared. */
      noPrior: string;
      /** `{month}` had none in its first `{days}` days, the days compared with. */
      noPriorWithin: string;
      revenue: string;
      roomNightsCharged: string;
      corrections: string;
      netRoomRevenue: string;
      otherRevenue: string;
      totalRevenue: string;
      collected: string;
      revenueBooked: string;
      moneyCollected: string;
      owedChange: string;
      owedChangeNote: string;
      collectedByMethod: string;
      nights: string;
      availableNights: string;
      occupiedNights: string;
      guestNights: string;
      residentNights: string;
      residentNote: string;
      days: string;
      dayCol: string;
      occupiedCol: string;
      occupancyCol: string;
      revenueCol: string;
      openDay: string;
      notYetCharged: string;
      monthTotal: string;
      /** The month by unit type (docs/features/analytics, slice 3). */
      unitTypes: string;
      unitTypeCol: string;
      unitTypeNote: string;
      adrCol: string;
      /** Occupied nights with no room night charge, by reason. */
      uncharged: string;
      unchargedNote: string;
      unchargedNone: string;
      /** ICU plural on `n`. */
      unchargedNights: string;
      /** The close's own reasons (closeDay.notChargedReason), plus a Resident and a night not charged yet. */
      unchargedReason: Record<
        | "resident"
        | "unpriced"
        | "billing_unavailable"
        | "no_folio"
        | "folio_closed"
        | "currency"
        | "not_yet_charged",
        string
      >;
      /** One day opened from the table. `{date}`: the day, in the row's link name after its visible date. */
      showDay: string;
      dayDescription: string;
      dayOpenNote: string;
      dayStays: string;
      dayNoStays: string;
      dayCharged: string;
      nightCharged: string;
      noGuestName: string;
      dayCorrections: string;
      /** `{date}`: the business date the correction was posted on. */
      correctionPosted: string;
      /** The accessible name of the previous and next day controls. */
      dayNavigation: string;
      previousDay: string;
      nextDay: string;
    };
  };

  /** All Properties (docs/features/portfolio): every reached Property side by side. */
  portfolio: {
    /** `{organization}`. */
    subtitle: string;
    /** `{when}`: the day and time the figures were read, and the zone, as the working Property keeps them. */
    asOf: string;
    listLabel: string;
    occupancyTitle: string;
    /** `{reporting}` of `{total}` Properties, when some withhold a figure. */
    coverage: string;
    notReporting: string;
    moneyOwedTitle: string;
    moneyOwedNote: string;
    maintenanceTitle: string;
    maintenanceNote: string;
    cardOccupancy: string;
    /** `{occupied}` of `{sellable}` units: the count a share is made of. */
    unitsInUse: string;
    /** The order the Properties can be put in, and how they are drawn. */
    sort: {
      label: string;
      name: string;
      occupancy: string;
      money: string;
      maintenance: string;
      arrivals: string;
    };
    view: { label: string; cards: string; table: string };
    refresh: string;
    refreshing: string;
    /** A figure that is a link: `{label}` at `{property}`. */
    openList: string;
    colProperty: string;
    /** `{date}`: the Property's own business date. */
    businessDate: string;
    noSellableUnits: string;
    arrivals: string;
    departures: string;
    maintenance: string;
    moneyOwed: string;
    /** A figure the viewer's role keeps from them. */
    hidden: string;
    /** A figure whose module is off at that Property. */
    unavailable: string;
    withheld: string;
    moneyHiddenNotice: string;
    /** `{property}`. */
    open: string;
    oneTitle: string;
    /** `{property}`. */
    oneDescription: string;
    /** `{property}`: for somebody who can give staff access to Properties. */
    oneDescriptionStaffAdmin: string;
    openPeople: string;
    noneTitle: string;
    noneDescription: string;
    goToToday: string;
    tooLargeTitle: string;
    /** `{count}` reached and `{max}` compared at most. */
    tooLargeDescription: string;
    failedTitle: string;
    failedDescription: string;
    retry: string;
  };

  guestExperience: {
    heading: string;
    subheading: string;
    newRequest: string;
    allRequests: string;
    /** The short tab labels, so three tabs fit a phone (HOUSEKEEPING-12). */
    tabOpen: string;
    tabAll: string;
    openRequests: string;
    resolvedRequests: string;
    cancelRequest: string;
    keepRequest: string;
    close: string;
    cancelConsequence: string;
    resolveConsequence: string;
    searchPlaceholder: string;
    title: string;
    details: string;
    category: string;
    priority: string;
    status: string;
    room: string;
    guest: string;
    assignee: string;
    unassigned: string;
    reportedAt: string;
    resolvedAt: string;
    actions: string;
    categories: Record<
      "housekeeping" | "maintenance" | "amenities" | "front_desk" | "other",
      string
    >;
    priorities: Record<"low" | "normal" | "high" | "urgent", string>;
    statuses: Record<"new" | "in_progress" | "resolved" | "cancelled", string>;
    markInProgress: string;
    resolve: string;
    reopen: string;
    cancelReason: string;
    cancelReasonPlaceholder: string;
    resolutionNotes: string;
    resolutionNotesPlaceholder: string;
    createDialogTitle: string;
    createDialogDesc: string;
    createHeading: string;
    createHintMissing: string;
    reasonHintMissing: string;
    titlePlaceholder: string;
    detailsPlaceholder: string;
    selectCategory: string;
    selectPriority: string;
    selectRoom: string;
    noRoom: string;
    submit: string;
    cancelling: string;
    saving: string;
    emptyTitle: string;
    nothingOpenTitle: string;
    nothingOpenDesc: string;
    showClosed: string;
    noMatchTitle: string;
    noMatchDesc: string;
    showAll: string;
    filterAssignee: string;
    filterCategory: string;
    everyone: string;
    mine: string;
    allCategories: string;
    urgentOpen: string;
    urgentFilterHint: string;
    requestLogged: string;
    showOpenRequests: string;
    urgentFilterOn: string;
    assignTo: string;
    assignToMe: string;
    invalidRequest: string;
    refusedRequest: string;
    unavailableRequest: string;
    resolvedCannotCancel: string;
    cancelledReopensToNew: string;
    manageNotice: string;
    viewOnlyNotice: string;
    occupantInRoom: string;
    roomEmptyNow: string;
    emptyDesc: string;
  };

  auditLog: string;
  auditLogFor: string;
  noAuditTitle: string;
  /**
   * Said to a Staff Member who holds `audit.read` at no Property they reach —
   * usually a role without the permission; occasionally a role with it and no
   * Property assigned, so the remedy names both. Giving them a role that has it
   * comes first: a shipped role cannot be edited, and the shipped Front desk
   * and Housekeeping roles are who mostly lands here. Not the Subscription copy: audit is not something an
   * Organization buys (ADR 0031).
   */
  auditNotPermittedTitle: string;
  auditNotPermittedDescription: string;
  /**
   * Said instead when the switcher names a Property the viewer cannot read the
   * log from while there is one they can: the refusal above would be untrue
   * for them. Since #63 a named Property no longer falls back to another one.
   */
  auditNotHereTitle: string;
  auditNotHereDescription: string;
  noAuditDescription: string;
  when: string;
  what: string;
  who: string;
  why: string;
  subject: string;
  context: string;
  contextKey: string;
  contextValue: string;
  noContext: string;
  you: string;
  noReason: string;
  actorUnnamed: string;
  auditWhere: string;
  auditOrganizationWide: string;
  auditFilters: string;
  auditActionFilter: string;
  auditAnyAction: string;
  auditProperty: string;
  auditEveryProperty: string;
  auditFrom: string;
  auditTo: string;
  auditPeriod: string;
  auditFromEmpty: string;
  auditToEmpty: string;
  auditPickFrom: string;
  auditPickTo: string;
  /** ICU plural on `count`: the days a filter covers, both ends included. */
  auditSpanDays: string;
  auditPresetLast7: string;
  auditPresetLast30: string;
  auditPresetThisMonth: string;
  auditSearch: string;
  auditSearchHint: string;
  auditSearchTooShort: string;
  auditApply: string;
  auditClearFilters: string;
  auditOlder: string;
  auditNewest: string;
  /** How many records match the filters, across every page. */
  auditMatching: string;
  auditNoMatchesTitle: string;
  auditNoMatchesDescription: string;
  auditRecordMissingTitle: string;
  auditRecordMissingDescription: string;
  /** Said once under the list, because the times in it are not all one clock. */
  auditLocalTime: string;
  auditYes: string;
  auditNo: string;
  auditNone: string;
  /** A fact the record carries as nothing: "no departure before". */
  auditNotSet: string;
  /** `{from}` → `{to}`, the arrow turned the way the language reads. */
  auditFromTo: string;
  /** `{max}`: how many of each kind a search looks at. */
  auditSearchCapped: string;
  /** `{subject}`: what the history is of. */
  auditSubjectOnly: string;
  auditSubjectAlso: string;
  auditShowAll: string;
  auditHistoryLink: string;
  auditExportLink: string;
  /** `{clock}`: whose clock every time in the list is on, in words (`auditClockOf`). */
  auditWhenIn: string;
  auditWhenEach: string;
  /** `{place}`: "Demo Hotel time", the clock of a Property named, not a zone's id. */
  auditClockOf: string;
  /** A record that should carry a reason and does not (a correction). */
  auditReasonMissing: string;
  /** The headings the action filter's choices are listed under. */
  auditArea: Record<
    | "bookings"
    | "money"
    | "rooms"
    | "maintenance"
    | "work"
    | "inventory"
    | "procurement"
    | "staff"
    | "hr"
    | "customers"
    | "settings",
    string
  >;
  /** Read aloud between a setting's old value and its new one. */
  auditChangedTo: string;
  /**
   * The inspection setting a Property had before it had one of its own: it
   * followed the Organization's. Written by the housekeeping module as
   * `default`, beside `on` and `off`, which reuse the Housekeeping screen's words.
   */
  auditInspectionFollowsOrganization: string;
  /**
   * What each context fact is called. Keyed on what the modules write, which
   * is why the keys are camelCase; a key this does not know shows as itself.
   */
  auditContext: Record<ContextKey, string>;
  /**
   * What each recorded action is called, nested noun → verb rather than keyed
   * on the dotted name the modules write: next-intl splits a key on `.`, so a
   * flat `"folio.closed"` would be looked up as `folio` then `closed` and never
   * found. The literals are `KNOWN_ACTIONS` in `features/audit-log/actions.ts`.
   */
  auditAction: {
    reservation: Record<
      | "created"
      | "checked_in"
      | "check_in_reversed"
      | "cancelled"
      | "no_show"
      | "amended"
      | "arrival_time_changed"
      | "reinstated"
      | "quote_confirmed"
      | "quote_lapsed",
      string
    >;
    booking_group: Record<"created", string>;
    guest: Record<
      | "identity_document_revealed"
      | "guardian_alerts_turned_off"
      | "guardian_alerts_turned_on"
      | "updated"
      | "legal_hold_set"
      | "legal_hold_released"
      | "anonymized"
      | "merged",
      string
    >;
    stay: Record<
      "checked_out" | "check_out_reversed" | "departure_changed" | "moved",
      string
    >;
    folio: Record<
      | "charge_posted"
      | "payment_posted"
      | "line_reversed"
      | "closed"
      | "reopened"
      | "refund_posted"
      | "discount_posted"
      | "credit_posted"
      | "split_opened"
      | "charge_transferred"
      | "transfer_reversed"
      | "receipt_issued",
      string
    >;
    staff: Record<
      | "invited"
      | "invitation_renewed"
      | "invitation_accepted"
      | "readded"
      | "role_changed"
      | "role_permissions_changed"
      | "property_assigned"
      | "property_unassigned"
      | "revoked"
      | "revoke_undone"
      | "role_defined"
      | "role_retired"
      | "role_reinstated",
      string
    >;
    unit: Record<
      | "added"
      | "blocked"
      | "unblocked"
      | "admits_changed"
      | "taken_out_of_order"
      | "returned_to_service",
      string
    >;
    housekeeping: Record<
      | "status_changed"
      | "inspection_set"
      | "stayover_cleaned"
      | "stayover_undone"
      | "stayover_set",
      string
    >;
    business_day: Record<"closed" | "reopened", string>;
    property: Record<"configured", string>;
    organization: Record<"configured", string>;
    price_list: Record<"changed", string>;
    data_export: Record<"requested" | "downloaded", string>;
    import: Record<"started" | "finished" | "stopped" | "discarded", string>;
    maintenance_request: Record<
      | "reported"
      | "moved"
      | "cancelled"
      | "assigned"
      | "prioritised"
      | "hold_released"
      | "costed"
      | "guest_charged"
      | "escalated"
      | "vendor_assigned"
      | "part_recorded"
      | "attachment_added",
      string
    >;
    maintenance_vendor: Record<
      "added" | "changed" | "retired" | "reinstated",
      string
    >;
    task: Record<
      "created" | "status_changed" | "updated" | "assigned" | "commented",
      string
    >;
    shift_handover: Record<"created" | "acknowledged", string>;
    maintenance_equipment: Record<
      "added" | "changed" | "retired" | "restored" | "serviced",
      string
    >;
    announcement: Record<"published" | "ended", string>;
    portal_info: Record<"changed", string>;
    maintenance_setting: Record<"changed", string>;
    employee: Record<
      "registered" | "updated" | "wage_changed" | "terminated",
      string
    >;
    leave: Record<"approved" | "declined", string>;
    payroll_run: Record<
      "approved" | "adjusted" | "bank_file_exported" | "statutory_exported",
      string
    >;
    payroll: Record<"reversed", string>;
    payroll_payout: Record<"pending" | "paid" | "failed", string>;
    deduction_rule: Record<"revised", string>;
    kbs_settings: Record<"saved", string>;
    kbs_identity: Record<"revealed", string>;
    kbs_dispatch: Record<"recorded" | "moved", string>;
    gib_series: Record<"configured", string>;
    gib_document: Record<"issued" | "moved" | "cancelled", string>;
    kvkk_retention: Record<"set", string>;
    kvkk_request: Record<"opened" | "resolved", string>;
    fnb: Record<
      | "outlet_created"
      | "outlet_changed"
      | "menu_item_created"
      | "menu_item_changed"
      | "modifier_created"
      | "modifier_changed"
      | "recipe_line_set"
      | "recipe_line_removed"
      | "meal_plan_created"
      | "meal_plan_changed"
      | "stay_meal_plan_assigned"
      | "stay_meal_plan_ended"
      | "order_opened"
      | "line_added"
      | "line_voided"
      | "order_fired"
      | "discount_applied"
      | "order_settled"
      | "order_voided",
      string
    >;
    time_entry: Record<"approved" | "recorded" | "corrected", string>;
    branding: Record<
      | "changed"
      | "reset"
      | "domain_added"
      | "domain_verified"
      | "domain_disabled"
      | "property_override_changed",
      string
    >;
    storefront: Record<"listing_saved", string>;
    configuration: Record<
      "default_locale_changed" | "capability_changed" | "setting_changed",
      string
    >;
    webhook_endpoint: Record<
      "registered" | "updated" | "secret_rotated" | "removed" | "test_sent",
      string
    >;
    failed_operation: Record<"retried" | "cancelled" | "resolved", string>;
    resident_leave: Record<
      "granted" | "ended" | "cancelled" | "request_declined",
      string
    >;
    roll_call: Record<"recorded" | "corrected", string>;
    attendance_setting: Record<"changed", string>;
    payment_plan: Record<"created" | "revised", string>;
    tax_rule: Record<"created" | "changed", string>;
    charge_item: Record<"created" | "changed", string>;
    deposit: Record<
      "captured" | "deducted" | "refunded" | "applied_to_folio",
      string
    >;
    cashier_shift: Record<"opened" | "closed", string>;
    onboarding: Record<"step_saved", string>;
    ledger: Record<
      | "entry_reversed"
      | "manual_entry_posted"
      | "period_created"
      | "period_closed"
      | "period_reopened",
      string
    >;
    ar: Record<
      "invoice_recorded" | "payment_recorded" | "invoice_voided",
      string
    >;
    ap: Record<"bill_recorded" | "payment_recorded" | "bill_voided", string>;
    inventory: Record<
      | "location_created"
      | "location_changed"
      | "item_created"
      | "item_changed"
      | "movement_posted"
      | "movement_reversed"
      | "stock_transferred"
      | "stock_count_started"
      | "stock_count_posted"
      | "stock_count_cancelled",
      string
    >;
    crm: Record<
      | "account_created"
      | "account_updated"
      | "account_guest_linked"
      | "account_guest_unlinked"
      | "account_group_linked"
      | "account_group_unlinked"
      | "consent_recorded"
      | "segment_created"
      | "segment_updated"
      | "campaign_created"
      | "campaign_updated"
      | "campaign_cancelled"
      | "campaign_sent"
      | "interaction_recorded"
      | "feedback_recorded"
      | "feedback_answered",
      string
    >;
    procurement: Record<
      | "supplier_created"
      | "supplier_changed"
      | "approval_threshold_set"
      | "requisition_created"
      | "requisition_submitted"
      | "requisition_approved"
      | "requisition_rejected"
      | "requisition_converted"
      | "purchase_order_created"
      | "purchase_order_submitted"
      | "purchase_order_approved"
      | "purchase_order_cancelled"
      | "purchase_order_closed"
      | "goods_received"
      | "goods_returned"
      | "invoice_recorded"
      | "invoice_approved"
      | "invoice_disputed"
      | "invoice_voided"
      | "invoice_booked_to_ap",
      string
    >;
    payments: Record<
      | "gateway_configured"
      | "intent_created"
      | "intent_checkout_opened"
      | "intent_succeeded"
      | "intent_failed"
      | "intent_cancelled"
      | "intent_reconciled"
      | "intent_refunded"
      | "intent_unposted"
      | "refund_unposted"
      | "webhook_rejected"
      | "webhook_unmatched"
      | "webhook_failed",
      string
    >;
    distribution: Record<
      | "rate_plan_created"
      | "rate_plan_updated"
      | "rate_rule_created"
      | "rate_rule_updated"
      | "restriction_created"
      | "restriction_updated"
      | "restriction_removed"
      | "channel_connected"
      | "channel_updated"
      | "channel_synced"
      | "channel_sync_failed"
      | "booking_imported"
      | "booking_conflicted",
      string
    >;
    loyalty: Record<
      "tier_saved" | "tier_removed" | "points_recorded" | "offer_saved",
      string
    >;
    upsell: Record<"order_requested" | "order_decided", string>;
    resources: Record<
      "resource_saved" | "booking_made" | "booking_closed",
      string
    >;
    api_key: Record<"created" | "revoked", string>;
    notification: Record<"retried", string>;
  };
  auditSubject: Record<
    | "reservation"
    | "stay"
    | "folio"
    | "membership"
    | "role"
    | "property"
    | "accommodation_unit"
    | "organization"
    | "maintenance_request"
    | "maintenance_equipment"
    | "maintenance_vendor"
    | "announcement"
    | "task"
    | "shift_handover"
    | "business_day_close"
    | "data_export"
    | "import"
    | "employee"
    | "leave_request"
    | "payroll_run"
    | "payslip"
    | "deduction_rule"
    | "time_entry"
    | "organization_brand"
    | "webhook_endpoint"
    | "failed_operation"
    | "attendance_leave"
    | "payment_plan"
    | "guest"
    | "booking_group"
    | "tax_rule"
    | "charge_item"
    | "folio_transfer"
    | "cashier_shift"
    | "onboarding_step"
    | "journal_entry"
    | "accounting_period"
    | "ar_invoice"
    | "ap_bill"
    | "brand_custom_domain"
    | "feature_configuration"
    | "inventory_location"
    | "inventory_item"
    | "inventory_movement"
    | "inventory_stock_count"
    | "kbs_dispatch"
    | "gib_series"
    | "gib_document"
    | "kvkk_retention_policy"
    | "kvkk_request"
    | "crm_account"
    | "crm_segment"
    | "crm_campaign"
    | "crm_interaction"
    | "crm_feedback"
    | "procurement_supplier"
    | "procurement_approval_rule"
    | "procurement_requisition"
    | "procurement_purchase_order"
    | "procurement_goods_receipt"
    | "procurement_supplier_return"
    | "procurement_supplier_invoice"
    | "payment_gateway_config"
    | "payment_intent"
    | "payment_webhook_event"
    | "rate_plan"
    | "rate_rule"
    | "rate_restriction"
    | "channel_connection"
    | "channel_booking_import"
    | "fnb_outlet"
    | "fnb_menu_item"
    | "fnb_menu_modifier"
    | "fnb_recipe"
    | "fnb_meal_plan"
    | "fnb_stay_meal_plan"
    | "fnb_order"
    | "fnb_order_line"
    | "loyalty_tier"
    | "loyalty_point_entry"
    | "upsell_offer"
    | "upsell_order"
    | "bookable_resource"
    | "resource_booking"
    | "public_api_key"
    | "notification_message",
    string
  >;

  /**
   * The nightly roll call and Residents' leave (RANZ-101, docs/features/
   * leave-and-attendance). It names the people it lists by what they are
   * called and never by the noun for what they are, so a dormitory and any
   * other Property that keeps a roll read the same sentences.
   */
  attendance: {
    tonight: string;
    curfew: string;
    curfewNone: string;
    curfewDefault: string;
    curfewPassed: string;
    curfewChange: string;
    curfewTitle: string;
    curfewHint: string;
    curfewLabel: string;
    curfewSave: string;
    curfewClear: string;
    curfewInvalid: string;
    figuresLabel: string;
    figures: {
      inHouse: string;
      onLeave: string;
      present: string;
      missing: string;
      notCalled: string;
    };
    figureHint: string;
    afterCurfew: string;
    showEveryone: string;
    search: string;
    floor: string;
    noFloor: string;
    otherRooms: string;
    present: string;
    absent: string;
    onLeave: string;
    notCalled: string;
    presentFor: string;
    absentFor: string;
    markRest: string;
    keyboardHint: string;
    saving: string;
    leaveUntil: string;
    giveLeave: string;
    giveLeaveFor: string;
    backFromLeave: string;
    backFromLeaveFor: string;
    cancelLeave: string;
    cancelLeaveFor: string;
    leaveDialogEyebrow: string;
    leaveWho: string;
    leaveWhoHint: string;
    leaveWhoPlaceholder: string;
    leaveNights: string;
    leaveNightsHint: string;
    leaveNightsCount: string;
    leaveFirst: string;
    leaveLast: string;
    leaveEmptyFrom: string;
    leaveEmptyTo: string;
    leavePickFrom: string;
    leavePickTo: string;
    leaveReason: string;
    leaveReasonHint: string;
    leaveReasonExample: string;
    leaveSubmit: string;
    leaveSubmitting: string;
    leavesTitle: string;
    leavesEmpty: string;
    leaveResidentUnknown: string;
    leaveRange: string;
    emptyTitle: string;
    emptyHint: string;
    noMatches: string;
    problem: {
      failed: string;
      refused: string;
      overlaps: string;
      invalidNights: string;
      closed: string;
    };
  };
  /**
   * Close the day (ADR 0034). `{date}` is a business date, already formatted;
   * `{time}` is the Property's cutoff. Nothing here mentions Accounting or says
   * a close cannot be undone: nothing receives the day's totals yet, and the
   * most recent closed day can be reopened by an owner or manager (ADR 0068).
   */
  closeDay: {
    at: string;
    dueTitle: string;
    dueDescription: string;
    waiting: string;
    waitingBadge: string;
    businessDateNow: string;
    oldestAgo: string;
    holdsEveryDay: string;
    holdsByDay: string;
    dayOpen: string;
    moreDays: string;
    whatHolds: string;
    closeAll: string;
    closeOnly: string;
    dialogAllTitle: string;
    dialogAllQuiet: string;
    dialogAllOpen: string;
    dialogItems: string;
    dialogCharges: string;
    partial: string;
    departuresViewOnly: string;
    expectedToday: string;
    openBooking: string;
    unpricedNote: string;
    preparingTitle: string;
    preparingDescription: string;
    automatic: string;
    notArrivedTitle: string;
    notArrivedHelp: string;
    notDepartedTitle: string;
    notDepartedHelp: string;
    roomNightsTitle: string;
    roomNightsHelp: string;
    foliosTitle: string;
    foliosHelp: string;
    nothingOpen: string;
    stepDone: string;
    stepOpen: string;
    notBlocking: string;
    /** While no day waits: today's nights are charged when today closes. */
    roomNightsTodayHelp: string;
    /** ICU plural on `n`: the nights the waiting close will charge. */
    roomNightsToCharge: string;
    roomNightsAllCharged: string;
    /** Why a Guest's night will not be charged (ADR 0038). */
    notChargedReason: Record<
      | "unpriced"
      | "no_folio"
      | "folio_closed"
      | "currency"
      | "billing_unavailable",
      string
    >;
    roomNightsColumn: string;
    /** ICU plural on `n`: the Guest nights a close could not charge. */
    roomNightsNotCharged: string;
    /** Why Nights and Room nights differ in the recent closes. */
    nightsHint: string;
    dueOn: string;
    dueOutOn: string;
    leftOn: string;
    openArrivals: string;
    openDepartures: string;
    openFolio: string;
    close: string;
    closing: string;
    dialogTitle: string;
    dialogHeading: string;
    dialogAllHeading: string;
    itemsOpenTitle: string;
    itemsOpenHint: string;
    reasonQuestion: string;
    reasonExample: string;
    quietTitle: string;
    dialogQuiet: string;
    dialogOpen: string;
    final: string;
    keepOpen: string;
    dismissed: string;
    reasonHint: string;
    noPermission: string;
    alreadyClosed: string;
    reasonRequired: string;
    refused: string;
    recentTitle: string;
    recentEmpty: string;
    reopenHint: string;
    reopenAction: string;
    reopening: string;
    reopenTitle: string;
    reopenSummary: string;
    reopenWhy: string;
    reopenReasonExample: string;
    keepClosed: string;
    reopenNotClosed: string;
    reopenNotLatest: string;
    reopenRefused: string;
    reopenFailed: string;
    reopenDone: string;
    day: string;
    closedBy: string;
    automatically: string;
    arrived: string;
    departed: string;
    nights: string;
    leftOpen: string;
    foliosOpen: string;
  };

  table: TableMessages;
  picker: PickerMessages;

  /** Rail and page-bar names, keyed by route segment. */
  navigation: Record<string, string>;
  /** What each planned screen will do, keyed by route segment. */
  screenSummary: Record<string, string>;
  planned: string;
  /** The first line of a Planned screen: it cannot be used yet. */
  plannedLead: string;
  /** The rail's short mark on a destination that is offered but not built. */
  plannedBadge: string;
  notEntitledTitle: string;
  notEntitledDescription: string;
  /** The name of the control that closes a dialog or a side sheet. */
  closeDialog: string;
  dialogNoteTitle: string;
  dialogTagRequired: string;
  dialogTagOptional: string;
  dialogQuickPicks: string;
  /**
   * What a destination says when it is closed to the viewer, by the gate that
   * stopped them first. `{permission}` is the name of the thing their role
   * would have to allow, as the People screen words it.
   */
  denied: {
    notReachableTitle: string;
    notReachableDescription: string;
    notSubscribedTitle: string;
    notSubscribedDescription: string;
    notEnabledTitle: string;
    notEnabledDescription: string;
    noPermissionTitle: string;
    noPermissionDescription: string;
    /** A page that any one of several permissions opens: `{permissions}` lists them all. */
    noPermissionAnyDescription: string;
    /** One permission's name set off from the sentence around it. */
    permissionQuoted: string;
    openTitle: string;
    openDescription: string;
    /** Holds the permission but not the whole Organization's reach (the ledger). */
    notOrganizationWideTitle: string;
    notOrganizationWideDescription: string;
    goToToday: string;
    /** `{page}`: where "home" is for a Property that has Today switched off. */
    goToPage: string;
    /** Names the page in a refusal when the route does not. */
    thisPage: string;
  };
  /**
   * The ledger (blueprint 5.10, ACC-S3-*). The date range, Apply and Clear
   * filters words are the audit log's own (`audit*`): they say nothing about audit.
   */
  ledger: {
    /** `{organization}`. */
    for: string;
    lag: string;
    viewsLabel: string;
    journalTab: string;
    accountsTab: string;
    filtersLabel: string;
    account: string;
    allAccounts: string;
    source: string;
    allSources: string;
    currency: string;
    allCurrencies: string;
    number: string;
    date: string;
    description: string;
    amount: string;
    sourceFolioLine: string;
    emptyTitle: string;
    emptyDescription: string;
    noMatchTitle: string;
    noMatchDescription: string;
    older: string;
    newest: string;
    /** `{number}`. */
    entryTitle: string;
    entryDate: string;
    postedAt: string;
    entrySource: string;
    debit: string;
    credit: string;
    accountColumn: string;
    /** `{amount}`. */
    balanced: string;
    openFolio: string;
    folioNotOpenable: string;
    entryMissingTitle: string;
    entryMissingDescription: string;
    accountCode: string;
    accountName: string;
    accountType: string;
    debits: string;
    credits: string;
    balance: string;
    types: Record<
      "asset" | "liability" | "equity" | "revenue" | "expense",
      string
    >;
    accountsEmptyTitle: string;
    accountsEmptyDescription: string;
    /** `{currency}`. */
    inCurrency: string;
    statementsTab: string;
    periodsTab: string;
    receivablesTab: string;
    payablesTab: string;
    cancel: string;
    saving: string;
    reason: string;
    reasonHint: string;
    report: string;
    from: string;
    to: string;
    asOf: string;
    showReport: string;
    status: string;
    allStatuses: string;
    total: string;
    opening: string;
    period: string;
    closing: string;
    revenue: string;
    expenses: string;
    totalRevenue: string;
    totalExpenses: string;
    netIncome: string;
    assets: string;
    liabilities: string;
    equity: string;
    currentEarnings: string;
    totalAssets: string;
    totalLiabilities: string;
    totalEquity: string;
    totalLiabilitiesAndEquity: string;
    customer: string;
    supplier: string;
    paid: string;
    outstanding: string;
    overdue: string;
    paymentSubmit: string;
    method: string;
    reference: string;
    paidOn: string;
    taxId: string;
    dueOn: string;
    issuedOn: string;
    billedOn: string;
    invoiceNumber: string;
    billNumber: string;
    perCurrencyNote: string;
    pickAccount: string;
    statementsEmptyTitle: string;
    statementsEmptyDescription: string;
    trialBalanced: string;
    trialUnbalanced: string;
    sheetBalanced: string;
    sheetUnbalanced: string;
    agingEmptyTitle: string;
    agingEmptyDescription: string;
    reports: Record<
      "trial" | "profit" | "balance" | "receivablesAging" | "payablesAging",
      string
    >;
    bucket: Record<
      "current" | "days1to30" | "days31to60" | "days61to90" | "over90",
      string
    >;
    adjustTrigger: string;
    adjustEyebrow: string;
    adjustTitle: string;
    adjustDebit: string;
    adjustCredit: string;
    adjustDate: string;
    adjustMemo: string;
    adjustMemoHint: string;
    adjustSubmit: string;
    reverseTrigger: string;
    reverseEyebrow: string;
    reverseTitle: string;
    reverseEffect: string;
    reverseDate: string;
    reverseSubmit: string;
    reversalOf: string;
    reversedBy: string;
    redatedFrom: string;
    reversedMarker: string;
    reversalMarker: string;
    sources: Record<
      | "manual_adjustment"
      | "journal_reversal"
      | "payroll_run"
      | "ar_invoice"
      | "ar_allocation"
      | "ar_invoice_void"
      | "ap_bill"
      | "ap_allocation"
      | "ap_bill_void",
      string
    >;
    periodNew: string;
    periodNewTitle: string;
    periodEyebrow: string;
    periodCreate: string;
    periodCode: string;
    periodCodeHint: string;
    periodName: string;
    periodStarts: string;
    periodEnds: string;
    periodSpan: string;
    periodSnapshot: string;
    periodsEmptyTitle: string;
    periodsEmptyDescription: string;
    periodStatus: Record<"open" | "closed", string>;
    reopenedBecause: string;
    snapshotLine: string;
    close: string;
    closeEyebrow: string;
    closeTitle: string;
    closeEffect: string;
    closeNotEnded: string;
    closeNote: string;
    closeSubmit: string;
    reopen: string;
    reopenEyebrow: string;
    reopenTitle: string;
    reopenEffect: string;
    reopenSubmit: string;
    invoiceNew: string;
    invoiceNewTitle: string;
    invoiceEyebrow: string;
    invoiceCreate: string;
    billNew: string;
    billNewTitle: string;
    billEyebrow: string;
    billCreate: string;
    invoicesEmptyTitle: string;
    invoicesEmptyDescription: string;
    billsEmptyTitle: string;
    billsEmptyDescription: string;
    documentStatus: Record<
      "open" | "partially_paid" | "paid" | "voided",
      string
    >;
    paymentReceived: string;
    paymentMade: string;
    receivePayment: string;
    makePayment: string;
    outstandingHint: string;
    void: string;
    voidEyebrow: string;
    voidTitle: string;
    voidEffect: string;
    voidDate: string;
    voidSubmit: string;
    methods: Record<"cash" | "bank_transfer" | "card", string>;
    outcome: Record<
      | "periodClosed"
      | "invalidInput"
      | "notReversible"
      | "alreadyDone"
      | "wrongState"
      | "overOutstanding"
      | "unbalanced"
      | "notAllowed"
      | "amountFormat"
      | "amountDecimals"
      | "amountSize"
      | "amountZero"
      | "fieldMissing"
      | "dayInvalid"
      | "currencyInvalid"
      | "sameAccount"
      | "failed",
      string
    >;
    /** The standard chart's names, by account code. */
    accountNames: Record<string, string>;
  };
  /** An address that is no page, inside the shell (SHELL-03). */
  notFound: { pageTitle: string; title: string; description: string };
  /** A tab left open after the session ended (SHELL-07). */
  sessionEnded: { title: string; description: string };
  /** 429 with the seconds Better Auth asked for in `X-Retry-After`. */
  signInThrottledAfter: string;
  /** Said above the sign-in form when they were sent here from somewhere. */
  signInContinue: string;
  /** The way back from the second-factor step to the password. */
  useAnotherAccount: string;
  /** Ends the session. */
  signOut: string;
  signingOut: string;
  /** The server did not end the session; they are still signed in. */
  signOutFailed: string;
  /** A Security request that did not go through, whatever it was. */
  requestUnavailable: string;
  /** The `otpauth:` link that opens the authenticator app on a phone. */
  openAuthenticator: string;
  copyCodes: string;
  copiedCodes: string;
  copyFailed: string;
  downloadCodes: string;
  /** The tick that must be set before the code can be verified. */
  codesSaved: string;
  /** Asked before leaving enrolment with the backup codes not yet verified. */
  backupCodesLeave: string;
  twoFactorTurnedOn: string;
  twoFactorTurnedOff: string;
  /** Said before turning it off, so the click is not the first they hear of it. */
  twoFactorOffConsequence: string;
  /** Asked before leaving a form with edits that were not saved. */
  unsavedChanges: string;
  /** What the workspace-level error screen says when a page fails to render. */
  errorBoundary: ErrorBoundaryMessages;
  /** The button that opens the audit filters on a phone; `{count}` is how many are on. */
  auditFiltersToggle: string;
}

/** The searchable pickers' own strings; each field brings its placeholder. */
export interface PickerMessages {
  search: string;
  noMatches: string;
  clear: string;
  selectedCount: string;
  required: string;
}

/** The listing kit's strings. `{n}`, `{of}` and `{columns}` are interpolated. */
export interface TableMessages {
  results: string;
  capped: string;
  cappedHint: string;
  perPage: string;
  page: string;
  first: string;
  previous: string;
  next: string;
  last: string;
  clearFilters: string;
  clearFilter: string;
  /** What activating a sortable column header will do next. */
  sortAscending: string;
  sortDescending: string;
  clearSort: string;
  columns: string;
  visibleColumns: string;
  search: string;
  searchBy: string;
  selectAllRows: string;
  selectRow: string;
  selectRowNamed: string;
  selectHint: string;
  selectedCount: string;
  clearSelection: string;
  selectAllInFilter: string;
  noMatches: string;
  noRows: string;
}

export const messages: Record<SupportedLocale, Messages> = {
  tr: {
    productName: "Ranza",
    skip: "İçeriğe geç",
    languageLabel: "Dil",
    today: "Bugün",
    propertySwitcher: "Tesisler",
    chooseProperty: "Tesis seçin",
    billingNotice: {
      title: "{organization} için ödeme gecikti",
      description:
        "Çalışma alanı şimdilik her şeyiyle çalışmaya devam ediyor. Lütfen ödemeyi tamamlayın.",
    },
    mainNavigation: "Ana gezinme",
    navigationSections: {
      operations: "İşletme",
      management: "Yönetim",
      system: "Sistem",
    },
    sections: "Bölümler",
    breadcrumb: "Konum",
    back: "Geri",
    collapse: "Menüyü daralt",
    expand: "Menüyü genişlet",
    workspaceBadge: "Çalışma Alanı",
    account: "Hesap",
    organization: "Organizasyon",
    property: "Tesis",
    noPropertyTitle: "Henüz bir tesise atanmadınız",
    noPropertyDescription:
      "Organizasyonunuzdaki bir yönetici sizi bir tesise atadığında burada görünür.",
    signInSummary: "Tesislerinizi yönetmek için oturum açın.",
    authSlogan: "Konaklama yönetimi, yeniden tanımlandı.",
    authSubSlogan:
      "Tesisler, sakinler, rezervasyonlar ve folyolar için bütünleşik çalışma alanı.",
    welcomeBack: "Tekrar hoş geldiniz",
    email: "E-posta",
    password: "Parola",
    showPassword: "Parolayı göster",
    hidePassword: "Parolayı gizle",
    signIn: "Oturum aç",
    signingIn: "Açılıyor",
    signInFailed:
      "E-posta veya parola hatalı. İkisini de kontrol edip yeniden deneyin. Parolanızı mı unuttunuz? Prizic desteğiyle iletişime geçin.",
    signInThrottled: "Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin.",
    signInUnavailable: "Giriş şu anda yapılamıyor. Biraz sonra tekrar deneyin.",
    signInHelp:
      "Parolanızı mı unuttunuz ya da giriş yapamıyor musunuz? Prizic desteğiyle iletişime geçin.",
    forgotPassword: "Parolamı unuttum",
    suspendedTitle: "Hesabınız askıya alındı",
    suspendedSummary:
      "Bir Prizic yöneticisi bu hesabı askıya aldı, bu yüzden şu anda hiçbir şeye erişemiyorsunuz. Bunun bir hata olduğunu düşünüyorsanız kuruluşunuzla ya da Prizic destek ekibiyle iletişime geçin.",
    forgotTitle: "Parolanızı sıfırlayın",
    forgotSummary:
      "Oturum açtığınız e-posta adresini girin. Bir hesaba aitse, yeni parola seçmeniz için bir bağlantı göndeririz.",
    forgotSubmit: "Sıfırlama bağlantısı gönder",
    forgotSubmitting: "Gönderiliyor…",
    forgotSent:
      "Bu adreste bir hesap varsa, sıfırlama bağlantısı yolda. Bağlantı {minutes} dakika geçerlidir. Gelmezse gereksiz klasörüne bakın.",
    forgotUnavailable:
      "Şu anda sıfırlama bağlantısı gönderemiyoruz. Biraz sonra tekrar deneyin.",
    recoveryEmailMissing: "E-posta adresinizi girin.",
    resetTitle: "Yeni parola seçin",
    resetSummary:
      "Başka yerde kullanmadığınız bir parola seçin. Kaydettiğinizde diğer cihazlardaki oturumlar kapanır.",
    newPassword: "Yeni parola",
    confirmPassword: "Yeni parolayı tekrarlayın",
    resetSubmit: "Yeni parolayı kaydet",
    resetSubmitting: "Kaydediliyor…",
    resetMismatch: "İki parola aynı değil.",
    resetTooShort: "En az {min} karakter kullanın.",
    resetInvalidLink:
      "Bu bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir bağlantı isteyin.",
    resetUnavailable: "Yeni parola kaydedilemedi. Biraz sonra tekrar deneyin.",
    requestNewLink: "Yeni bağlantı iste",
    resetDone: "Parolanız değiştirildi. Yeni parolanızla oturum açın.",
    backToSignIn: "Oturum açmaya dön",

    challengeTitle: "İkinci adım",
    challengeSummary: "Kimlik doğrulama uygulamanızdaki 6 haneli kodu girin.",
    challengeBackupSummary: "Yedek kodlarınızdan birini girin.",
    useBackupCode: "Bunun yerine yedek kod kullan",
    useAuthenticatorCode: "Kimlik doğrulama uygulamasındaki kodu kullan",
    code: "Kod",
    verify: "Doğrula",
    challengeFailed: "Kod geçerli değil.",
    challengeExpired:
      "Çok fazla kod denendi ya da süre doldu. Yeni bir kod girmek için yeniden oturum açın.",

    security: "Güvenlik",
    securitySummary: "Hesabınıza nasıl giriş yapıldığını yönetin.",
    twoFactor: "İki adımlı doğrulama",
    twoFactorOn: "Açık",
    twoFactorOff: "Kapalı",
    twoFactorSummary:
      "Açıkken parolanızın yanında kimlik doğrulama uygulamanızdan bir kod istenir.",
    securityForgotten:
      "Parolanızı unuttuysanız oturumu kapatın ve giriş sayfasındaki “Parolamı unuttum” bağlantısını kullanın.",
    changePassword: "Parola",
    changePasswordSummary:
      "Parolanızı değiştirdiğinizde bu cihaz dışındaki tüm cihazlarda oturum kapanır.",
    currentPassword: "Şu anki parola",
    changePasswordSubmit: "Parolayı değiştir",
    changePasswordSubmitting: "Değiştiriliyor…",
    passwordChanged:
      "Parolanız değiştirildi. Diğer cihazlarınızda oturum kapatıldı.",
    currentPasswordWrong: "Şu anki parola doğru değil.",
    passwordTooLong: "En fazla {max} karakter kullanın.",
    enable: "Aç",
    disable: "Kapat",
    confirmWithPassword: "Parolanızla onaylayın",
    scanHint:
      "Bu kodu kimlik doğrulama uygulamanızla tarayın ya da aşağıdaki kurulum anahtarını elle girin, ardından uygulamanın gösterdiği kodu yazın.",
    scanQrLabel: "Kimlik doğrulama uygulamanız için QR kod",
    mfaRequiredTitle: "Devam etmek için iki adımlı doğrulamayı açın",
    mfaRequiredBody:
      "Sahip rolündeki hesaplar çalışma alanını kullanmadan önce iki adımlı doğrulamayı açmalıdır. Aşağıdan açın; açılır açılmaz çalışma alanının geri kalanı kullanılabilir.",
    mfaContinue: "İki adımlı doğrulama açık. Çalışma alanına devam edin",
    secretLabel: "Kurulum anahtarı",
    backupCodes: "Yedek kodlar",
    backupCodesWarning:
      "Bu kodları şimdi saklayın. Her biri bir kez kullanılır ve tekrar gösterilmez.",
    enrolFailed: "Parola doğrulanamadı.",

    frontOffice: "Ön büro",
    arrivalsAt: "Bugünkü girişler:",
    departuresAt: "Bugünkü çıkışlar:",
    noFinanceTitle: "Finans bu tesiste açık değil",
    noFinanceDescription:
      "Finans, organizasyonunuzun aboneliğinde yer aldığında ve tesiste etkinleştirildiğinde burada görünür.",
    noArrivalsTitle: "Bugün giriş yok",
    noArrivalsDescription:
      "Bugün için bu tesiste bekleyen bir rezervasyon bulunmuyor.",
    arrivalsElsewhere:
      "Burada olmayan bir rezervasyon mu arıyorsunuz? Tüm rezervasyonlarda arayın.",
    newBooking: "Yeni rezervasyon",
    arrivalNightsUntil:
      "{count, plural, one {# gece} other {# gece}}, {date} tarihine kadar",
    openEnded: "Açık uçlu",
    checkIn: "Giriş yap",
    checkingIn: "Yapılıyor",
    checkedIn: "Giriş yapıldı",
    unitUnavailable: "Bu birim seçilen tarihlerde dolu.",
    unitOccupied:
      "Bu birimde hâlâ konaklayan biri var. Önce onun çıkışını yapın ya da misafiri başka bir birime alın.",
    unitNotInService:
      "Bu birim bloke ya da hizmet dışı. Blokeyi kaldırın ya da hizmete döndürün, veya misafiri başka bir birime alın.",
    blockReasonPlaceholder: "Örneğin: grup için ayrıldı",
    roomNotReady:
      "Bu oda henüz hazır değil: temizlenmedi ya da kontrol bekliyor.",
    roomNotReadyDirty: "{room} henüz temizlenmedi.",
    roomNotReadyInspection: "{room} temiz, kontrol bekliyor.",
    checkInFor: "{guest} için giriş yap",
    checkInAnyway: "Yine de giriş yap",
    notNow: "Şimdi değil",
    ready: "Hazır",
    notReady: "Hazır değil",
    refusalUnreachable:
      "Bu artık size açık değil. Durumunu görmek için listeyi yenileyin.",
    refusalNotPermitted:
      "Rolünüz bu işlemi içermiyor. Bir yöneticiden isteyin ya da erişiminizi değiştirmesini isteyin.",
    refusalAlreadyCheckedIn:
      "Bu misafir zaten giriş yapmış. Konaklayanlar arasında görmek için listeyi yenileyin.",
    refusalAlreadyCheckedOut:
      "Bu misafir zaten çıkış yapmış. Listeyi yenileyin.",
    refusalWithdrawn:
      "Bu rezervasyon iptal edildi ya da gelmedi olarak işaretlendi; burada yapılacak bir şey yok. Listeyi yenileyin.",
    refusalNotConfirmed:
      "Bu rezervasyon henüz onaylanmadı; misafir şimdi giriş yapamaz. Önce bir yöneticiden onaylamasını isteyin.",
    refusalNightsPassed:
      "Bu rezervasyonun tüm geceleri geçti; misafir giriş yapamaz. Gelmedi olarak işaretleyin ya da hâlâ geliyorsa tarihleri değiştirin.",
    refusalNotStarted:
      "Bu rezervasyonun ilk gecesi gelmedi; gelmedi olarak işaretlenemez. Bunun yerine bir gerekçeyle iptal edin.",
    refusalDayClosed:
      "Siz işlemi yaparken iş günü kapandı ve hiçbir şey değişmedi. Yeni günde yapmak için düğmeye yeniden basın.",
    refusalBookingMismatch:
      "Bu konaklamanın arkasındaki rezervasyon giriş yapmış görünmüyor; çıkış buradan yapılamaz. Düzeltmesi için bir yöneticiye başvurun.",
    refusalSignedOut:
      "Oturumunuz sona erdi. Devam etmek için yeniden giriş yapın; hiçbir şey değişmedi.",
    refusalFailed:
      "Bizim tarafımızda bir sorun oluştu ve hiçbir şey değişmedi. Yeniden deneyin; sürerse bir yöneticiye bildirin.",
    checkInTooEarly:
      "Bu rezervasyon henüz başlamadı — ilk gecesi daha sonraki bir iş gününde. Misafirin girişini o gün yapın ya da rezervasyonu bugünden başlayacak şekilde değiştirin.",
    undoCheckIn: "Girişi geri al",
    undoingCheckIn: "Geri alınıyor",
    undoCheckInFor: "{guest} için girişi geri al",
    undoCheckInTitle: "Bu giriş geri alınsın mı?",
    undoCheckInSummary:
      "Konaklama iptal edilir ve rezervasyon yeniden giriş yapılabilir duruma döner. Hiçbir kayıt silinmez; geri alınan giriş kayıtta kalır.",
    keepCheckIn: "Girişi koru",
    reason: "Gerekçe",
    reasonHint: "Geri alma kaydıyla birlikte saklanır.",
    reasonTooShort:
      "{min, plural, other {En az # karakterlik bir gerekçe gerekiyor.}}",
    reasonTooLong:
      "{max, plural, other {Gerekçe en fazla # karakter olabilir.}}",
    undoCheckInRefused: "Bu giriş geri alınamıyor.",
    undoCheckInWhy: "Neden geri alınıyor?",
    undoCheckInReasonExample: "Örneğin: Yanlış odaya giriş yapıldı",
    stayHasCharges:
      "Bu konaklamaya tutarlar işlendi; artık gerçekleşmiş sayılır ve giriş geri alınamaz. Tutarları Finans'ta düzeltin.",
    checkInDayClosed:
      "Bu girişin yapıldığı iş günü kapatıldı, bu yüzden giriş geri alınamaz. Misafir kalmıyorsa çıkışını Çıkışlar ekranından yapın.",
    checkInMoved:
      "Misafir girişten sonra başka bir odaya taşındı, bu yüzden giriş geri alınamaz. Kalmıyorsa çıkışını Çıkışlar ekranından yapın.",
    undoCheckOut: "Çıkışı geri al",
    undoingCheckOut: "Geri alınıyor",
    undoCheckOutFor: "{guest} için çıkışı geri al",
    undoCheckOutTitle: "Bu çıkış geri alınsın mı?",
    undoCheckOutSummary:
      "Misafir yeniden konaklıyor sayılır ve planlanan çıkış gününe döner. Çıkışta kapanan folyo yeniden açılır; hiçbir satır silinmez. Geri alma ve gerekçesi kayıtta kalır. Çıkışta geri çekilen ödeme planı taksitleri varsa geri gelmez; plan, Misafir yeniden konaklıyorken bir kişinin kararıyla kurulur.",
    keepCheckOut: "Çıkışı koru",
    undoCheckOutWhy: "Çıkış neden geri alınıyor?",
    undoCheckOutReasonExample: "Örneğin: Yanlış misafirin çıkışı yapıldı",
    undoCheckOutRefused: "Bu çıkış geri alınamıyor.",
    undoCheckOutNotDeparted:
      "Bu misafir zaten içeride görünüyor. Sayfayı yenileyin.",
    undoCheckOutDayClosed:
      "Misafirin çıktığı iş günü kapatıldı, bu yüzden çıkış geri alınamaz. Önce günü yeniden açın.",
    undoCheckOutUnitTaken:
      "Oda artık başka bir misafirde ya da başka bir rezervasyona söz verilmiş; misafir bu geceler için geri alınamaz. Önce odayı boşaltın veya misafiri başka odaya alın.",
    undoCheckOutFolioClosedSince:
      "Çıkıştan sonra finans bu folyoyu kapattı; geri alma onu yeniden açmaz. Folyoyu Finans'tan açın, sonra tekrar deneyin.",
    undoCheckOutFailed:
      "Çıkış geri alınamadı; bir sorun oluştu ve kaydedildi. Biraz sonra tekrar deneyin.",
    stayType: { guest: "Misafir konaklaması", resident: "Sakin konaklaması" },
    unitType: {
      room: "Oda",
      bed: "Yatak",
      apartment: "Daire",
      suite: "Süit",
    },
    reservationStatus: {
      requested: "Talep edildi",
      confirmed: "Onaylandı",
      cancelled: "İptal edildi",
      no_show: "Gelmedi",
      checked_in: "Giriş yapıldı",
      checked_out: "Çıkış yapıldı",
    },
    arrivals: "Girişler",
    departures: "Çıkışlar",
    guest: "Misafir",
    period: "Konaklama",
    unit: "Birim",
    roomWord: "Oda",
    action: "İşlem",
    status: "Durum",
    departure: "Çıkış",
    overdue: "Gecikmiş",
    onTime: "Bugün",
    checkOut: "Çıkış yap",
    checkingOut: "Yapılıyor",
    awaitingConfirmation: "Onay bekliyor",
    occupiedDueOut: "Dolu — bugün çıkacak",
    occupied: "Dolu",
    occupiedOverstay: "Dolu — çıkışı gecikmiş",
    cancelBooking: "Rezervasyonu iptal et",
    cancelBookingTitle: "Rezervasyonu iptal et",
    cancelBookingSummary:
      "Geceler serbest kalır ve başkasına satılabilir. İptal ücret almaz, iade de yapmaz. Geri alınamaz: yeniden kurmak için yeni bir rezervasyon yapın; yeni bir referansı olur.",
    noShowTitle: "Gelmedi olarak işaretle",
    noShowSummary:
      "Misafir gelmedi. Geceler serbest kalır ve ücret alınmaz. Geri alınamaz: rezervasyonu yeniden kurmak için yenisini yapın; yeni bir referansı olur.",
    cancelReasonGuest: "Misafir iptal etmek istedi",
    cancelReasonUnconfirmed: "Misafir onaylamadı",
    cancelReasonError: "Hatalı rezervasyon",
    cancelReasonDuplicate: "Mükerrer rezervasyon",
    cancelReasonRoom: "Oda kullanılamıyor",
    noShowExpectedPassed: "Beklenen varış saati ({time}) geçti.",
    noShowExpectedPending:
      "Saat {time} civarında geleceklerini söylediler; bu saat henüz geçmedi.",
    noShowExpectedGiven: "Beklenen varış saati: {time}.",
    endBookingReasonHint: "Rezervasyona işlenir ve saklanır.",
    cancelReasonExample: "Örneğin: Misafir telefonla iptal etmek istedi",
    markNoShow: "Gelmedi olarak işaretle",
    keepBooking: "Rezervasyonu koru",
    checkOutTakePayment: "Ödeme al",
    checkOutTakePaymentNow: "Ödemeyi al",
    checkOutPaymentHint:
      "Hesabı burada kapatın, sonra çıkışı yapın. Ödeme Folio'ya işlenir.",
    checkOutPaymentChooseMethod: "Nasıl ödendiğini seçin",
    checkOutPaymentTooMuch:
      "Bu tutar borçtan fazla. Depozito gibi fazla ödemeleri Folio'dan işleyin.",
    checkOutPaymentTaken: "{amount} ödeme işlendi.",
    checkOutPaymentDescription: "Çıkışta ödeme",
    reinstateBooking: "Rezervasyonu yeniden etkinleştir",
    reinstateBookingTitle: "Rezervasyonu yeniden etkinleştir",
    reinstateBookingSummary:
      "Rezervasyon aynı geceler, aynı oda ve aynı fiyatla yeniden onaylanır. İptalin geri çektiği ödeme planı taksitleri geri gelmez.",
    reinstateBookingWhy: "Neden yeniden etkinleştiriliyor?",
    reinstateBookingReasonExample: "Misafir geri aradı ve odayı hâlâ istiyor",
    reinstatingBooking: "Yeniden etkinleştiriliyor…",
    keepWithdrawn: "Olduğu gibi kalsın",
    reinstateRefused: "Bu rezervasyon yeniden etkinleştirilemez.",
    reinstateNotWithdrawn:
      "Bu rezervasyon artık iptal durumunda değil. Sayfayı yenileyin.",
    reinstateNightsPassed:
      "Bu rezervasyonun tüm geceleri geçti; yeniden etkinleştirilemez. Bunun yerine yeni bir rezervasyon yapın.",
    reinstateUnitTaken:
      "Oda bu geceler için bu arada başkasına verildi. Başka bir odada yeni rezervasyon yapın.",
    reinstateUnitNotInService:
      "Oda hizmet dışı ya da kapalı. Başka bir odada yeni rezervasyon yapın.",
    reinstateNotAdmitted:
      "Oda artık bu misafiri kabul etmiyor; rezervasyon yeniden etkinleştirilemez.",
    reinstateFailed:
      "Rezervasyon yeniden etkinleştirilemedi: bir sorun oluştu ve kaydedildi. Biraz sonra tekrar deneyin.",
    saving: "Kaydediliyor…",
    checkInBlocked: {
      not_confirmed:
        "Yalnızca bir talep. İptal edip rezervasyonu yeniden alın.",
      unit_blocked: "Birim bloke. Blokeyi kaldırın ya da başka birim seçin.",
      unit_out_of_service: "Birim hizmet dışı. Başka birim seçin.",
      unit_occupied: "Birimde hâlâ konaklayan var. Önce onun çıkışını yapın.",
    },
    arrivalNightsPassedHint:
      "Tüm geceleri geçti. Gelmedi olarak işaretleyin ya da iptal edin; misafir geldiyse önce rezervasyonu değiştirin.",
    checkOutFor: "{guest} için çıkış yap",
    checkOutInDepartures: "Çıkış yap (Çıkışlar sayfası açılır)",
    checkOutTitle: "Çıkış yap",
    checkOutSummary: "Hesabı kontrol edin, sonra çıkışı onaylayın.",
    checkOutFinal: "Çıkış geri alınamaz.",
    checkOutFinalDirty:
      "Çıkış geri alınamaz. Oda kirli olarak işaretlenir; temizlik yapıldıktan sonra yeniden verilebilir.",
    checkOutOverdue:
      "Misafir {count, plural, one {# gün} other {# gün}} gecikmiş (planlanan çıkış {date}). Çıkış bugün olarak kaydedilir ve o günden bu yana geçen geceler hesaba işlenir.",
    checkOutOverdueUnpriced:
      "Misafir {count, plural, one {# gün} other {# gün}} gecikmiş (planlanan çıkış {date}). Çıkış bugün olarak kaydedilir. Rezervasyonun fiyatı yok, bu yüzden fazladan geceler için ücret yazılmaz.",
    checkOutOwesFirst:
      "{balance} borç var. Önce hesap üzerinden ödemeyi alın ya da bir gerekçeyle açık bırakın.",
    checkOutStatusEarly: "Erken ayrılıyor",
    checkOutStatusOnSchedule: "Planlandığı gibi",
    checkOutStatusOwed: "Borç var",
    checkOutStatusSettled: "Borç yok",
    reviewFolioNewTab: "Hesabı yeni sekmede aç",
    confirmCheckOut: "Çıkışı onayla",
    keepInHouse: "Konaklamaya devam",
    plannedDeparture: "Planlanan çıkış",
    plannedFor: "Planlanan: {date}",
    noFolio: "Hesap yok",
    reviewFolio: "Hesabı aç",
    checkOutEarlyAcknowledge:
      "Misafir planlanan çıkış tarihinden ({date}) önce ayrılıyor.",
    checkOutEarlyRequired: "Misafirin erken ayrıldığını onaylayın.",
    checkOutBalanceReason: "Bakiye neden açık kalıyor",
    checkOutNightsToCharge: "Çıkışta ücretlendirilecek",
    checkOutPendingNights:
      "{count, plural, one {# gece} other {# gece}} · {amount}",
    checkOutUnpriced:
      "Bu rezervasyon fiyatsız alındı; geceleri ücretlendirilmez.",
    balanceAfterCheckOut: "Çıkıştan sonraki bakiye",
    checkOutBalanceHint:
      "Hesap {balance} bakiyesiyle açık kalır ve gerekçeniz kaydedilir. Ödeme, hesap üzerinden kaydedilir.",
    checkOutBalanceReasonRequired:
      "Hesapta bakiye var. Açık kalmasının gerekçesini yazın.",
    checkOutFolioChanged:
      "Siz bakarken hesaba yeni bir kayıt eklendi. Hesabı yeniden kontrol edip tekrar deneyin.",
    checkOutHintTickAndReason: "Kutuyu işaretleyin ve bir neden yazın",
    checkOutHintTick: "Devam etmek için kutuyu işaretleyin",
    dialogHintReason: "Devam etmek için bir neden yazın",
    checkOutCreditLabel: "Hesapta alacak",
    checkOutDueLabel: "Çıkışta ödenecek",
    checkOutNothingOwedTitle: "Ödenecek bir şey yok",
    checkOutNothingOwedBody: "Hesap borçsuz. Bir dokunuşla çıkış yapılır.",
    checkOutNothingChargedTitle: "Hiçbir şey ücretlendirilmedi",
    checkOutNothingChargedBody:
      "Hesapta ücret yok. Bir dokunuşla çıkış yapılır.",
    checkOutNoFolioBody:
      "Bu konaklama için hesap yok, kapatılacak bir şey de yok.",
    checkOutReasonPlaceholder: "Örneğin: Misafir yarın havale ile ödeyecek",
    checkOutReasonWillPayLater: "Sonra ödeyecek",
    checkOutReasonCompanyInvoice: "Şirkete fatura",
    checkOutReasonDisputed: "İtiraz ediyor",
    departuresFilters: "Çıkış listesi filtreleri",
    inHouseAt: "Şu anda konaklayanlar:",
    departuresInHouse: "Konaklayan herkes",
    nobodyInHouseTitle: "Konaklayan kimse yok",
    nobodyInHouseDescription:
      "Bu tesiste şu anda giriş yapmış bir misafir bulunmuyor.",
    noGuestRecorded: "Kayıtlı misafir yok",
    walkIn: "Rezervasyonsuz",
    showOnRoomMap: "Oda haritasında göster",
    openReservation: "Rezervasyonu aç",
    noDeparturesTitle: "Bugün çıkış yok",
    noDeparturesDescription:
      "Bu tesiste bugün ayrılması beklenen bir konaklama bulunmuyor.",
    departuresFilteredEmptyTitle: "Bu listede bakiyesi olan kimse yok",
    departuresFilteredEmptyHint:
      "{others, plural, =0 {Bugün çıkacak başka kimse de yok.} one {Çıkışı gelmiş ya da geçmiş # misafir daha var.} other {Çıkışı gelmiş ya da geçmiş # misafir daha var.}}",
    departuresShowAll: "Hepsini göster",
    departuresNoMatchesDue:
      "Çıkışı gelenler arasında eşleşen yok. Konaklayıp bugün çıkmayan misafirler “{inHouse}” altındadır.",
    departuresChipAll: "Çıkışı gelenler",
    departuresChipOwing: "Bakiyeli",
    departuresChipOverdueOwing: "Gecikmiş ve bakiyeli",
    viewOnlyDepartures:
      "Kimin ayrılacağını görebilirsiniz. Çıkış yapmak için Ön büro, Yönetici ya da Sahip rolü gerekir.",
    viewOnlyArrivals:
      "Beklenen misafirleri görebilirsiniz. Giriş yapmak için Ön büro, Yönetici ya da Sahip rolü gerekir.",
    earlyArrivalsTitle: "Sonraki iş gününde gelenler",
    earlyArrivalsHint:
      "Bu rezervasyonlar bugünün takvim gününde başlıyor, ama iş günü henüz değişmedi; bu yüzden giriş açık değil. Misafiri şimdi almak için rezervasyonu bugün başlayacak şekilde değiştirin.",
    earlyArrivalsChange: "Bugün başlasın",
    earlyArrivalsChangeFor:
      "{guest} rezervasyonunu bugün başlayacak şekilde değiştir",
    listUpdatedAt: "Güncelleme: {time}",
    listStale: "Liste yenilenemedi; gördükleriniz güncel olmayabilir.",
    roomDirty: "Kirli",
    roomAwaitingInspection: "Kontrol bekliyor",
    roomNeedsCleaning: "Temizlik bekliyor",
    openInHousekeeping: "Kat hizmetlerinde aç",
    roomRowHeading: "Oda",
    searchGuestRoomReference: "Misafir, oda veya rezervasyon ara",
    searchReservations: "Ad, oda, telefon, tarih",
    leftToday: "Bugün ayrılanlar",
    leftAt: "Ayrılış",
    nobodyLeftYet: "Bugün henüz ayrılan olmadı.",
    readiness: "Hazırlık",
    reservation: "Rezervasyon",
    roomAndBed: "Oda ve yatak",
    notAssigned: "Atanmadı",
    outOfOrder: "Hizmet dışı",
    outOfOrderNoReturnDate: "Dönüş tarihi belirlenmedi",
    daysLate: "{n} gün gecikmiş",
    credit: "alacak",
    moreActionsFor: "{guest} için diğer işlemler",
    openFolio: "Folyoyu aç",
    leaves: "Çıkış",
    overdueSince: "{date} tarihinden beri gecikmiş",
    includesNights:
      "{count, plural, one {çıkışta ücretlendirilecek # gece dahil} other {çıkışta ücretlendirilecek # gece dahil}}",
    wasDueOn: "{date} tarihinde çıkacaktı",
    overdueDays: "Gecikmiş · {count, plural, one {# gün} other {# gün}}",
    bookingNotOnList:
      "Bu rezervasyon bu listede yok: sona ermiş ya da geri çekilmiş olabilir.",
    bookingNoLongerChangeable: "Bu rezervasyon artık değiştirilemiyor.",
    didNotArriveDays: "Gelmedi · {count, plural, one {# gün} other {# gün}}",
    wasDueToArriveOn: "{date} tarihinde gelecekti",
    overdueNightsNote:
      "Bugüne kadarki geceler kapanışta ya da çıkışta hesaba işlenir; sonraki geceler de aynı şekilde.",
    untilDate: "{date} tarihine kadar",

    reservations: "Rezervasyonlar",
    reservationsAt: "Şu tesisteki rezervasyonlar:",
    copyReference: "Referansı kopyala",
    referenceCopied: "Kopyalandı",
    dueToday: "Bugün çıkış",
    viewDetails: "Ayrıntıları görüntüle",
    reservationDetails: "Rezervasyon ayrıntıları",
    reservationHistory: "Geçmiş",
    stayTimeline: "Konaklama zaman çizelgesi",
    contactDetails: "İletişim bilgileri",
    financialDetails: "Ücret ve hesap bilgileri",

    acceptInvitation: {
      summary: "{organization} sizi {role} olarak davet etti.",
      title: {
        set_password: "Parolanızı belirleyin",
        sign_in: "Kabul etmek için oturum açın",
        accept: "Davetinizi kabul edin",
      },
      name: "Adınız",
      passwordHint: "En az 8 karakter. Oturum açarken kullanacaksınız.",
      signInHint: "Bu adres için zaten bir hesabınız var.",
      working: "Bir saniye...",
      signOutAndContinue: "Oturumu kapat ve devam et",
      signOutFailed: "Oturum kapatılamadı. Yeniden deneyin.",
      goToSignIn: "Oturum açmaya git",
      submit: {
        set_password: "Parolayı belirle ve katıl",
        sign_in: "Oturum aç ve kabul et",
        accept: "Daveti kabul et",
      },
      errors: {
        weak_password:
          "Bu parola çok kısa ya da çok uzun. 8 ile 128 karakter kullanın.",
        throttled: "Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin.",
        account_exists:
          "Bu adres için zaten bir hesap var. Onun için seçtiğiniz parolayı girin.",
        unavailable:
          "Bu çalışmadı. Tekrar deneyin; sürerse sizi davet eden kişiye bildirin.",
        secondStep: "Bu hesap burada yapılamayan bir ikinci adım istiyor.",
      },
      refused: {
        unknown: {
          title: "Bu bağlantı çalışmıyor",
          body: "Eksik kopyalanmış olabilir ya da bir davet değil.",
          next: "Sizi davet eden kişiden bağlantının tamamını yeniden göndermesini isteyin.",
        },
        expired: {
          title: "Bu davetin süresi doldu",
          body: "Davet bağlantısı yedi gün geçerlidir.",
          next: "Sizi davet eden kişiden yeni bir bağlantı isteyin. Sizden başka bir şey gerekmez.",
        },
        accepted: {
          title: "Bu davet zaten kullanıldı",
          body: "Bir bağlantı yalnızca bir kez çalışır ve bu kullanıldı.",
          next: "Kullanan sizseniz oturum açın. Siz değilseniz sizi davet eden kişiye bildirin.",
        },
        withdrawn: {
          title: "Bu davet geri çekildi",
          body: "Gönderen kişi daveti iptal etti ya da daha yeni bir bağlantı gönderdi.",
          next: "Sizi davet eden kişiden güncel bir bağlantı isteyin.",
        },
        membership_revoked: {
          title: "Bu erişim kaldırıldı",
          body: "Bağlantıyı kullanmadan önce bu Kuruluştaki yeriniz kaldırıldı.",
          next: "Kuruluşun bir yöneticisinden yerinizi geri vermesini ve yeni bir bağlantı göndermesini isteyin.",
        },
        other_account: {
          title: "Bu davet başkası için",
          body: "Davet edilen kişiden farklı biri olarak oturum açtınız.",
          next: "Oturumu kapatın; aynı bağlantı sizin için açılır.",
        },
      },
    },
    staff: {
      search: "Ekipte ara",
      showRevoked: "Erişimi kaldırılan {count} kişiyi göster",
      noMatch: "Listede “{query}” ile eşleşen kimse yok.",
      showAll: "Herkesi göster",
      undoUntil: "{until} saatine kadar geri alınabilir",
      undoOver: "{hours} saatlik geri alma süresi doldu",
      linkNoLonger: "Çalışan bağlantı yok",
      renewLink: "Yeni davet bağlantısı",
      addBack: "Yeniden ekle",
      done: "Tamam",
      chooseRole: "Bir rol seçin",
      diffAdded: "Eklenen izinler:",
      diffRemoved: "Kaldırılan izinler:",
      showHolders: "Bu role sahip kişileri göster",
      holdersMore: "ve {count} kişi daha",
      rolesWithheld: "Sizin rolünüzün üstündeki roller (Sahip gibi) sunulmaz.",
      reachWithheld:
        "“Her Tesis” sunulmaz: yalnızca ulaştığınız Tesisler listelenir.",
      everyProperty: "Bu Kuruluştaki her Tesis, sonradan eklenenler dahil",
      reachesNothingWarning:
        "Bu kişi hiçbir Tesise ulaşamayacak. Oturum açabilir ama siz bir Tesis atayana kadar hiçbir şey göremez.",
      roleDescriptions: {
        owner:
          "Her şey, Kuruluşun markası dahil. Özenle verin: bir Sahip herkesin rolünü değiştirebilir.",
        manager:
          "Bir Tesisi günlük yönetir: rezervasyonlar, odalar, fiyatlar, ekip, İK ve bordro, defter. Kuruluşun markasını değiştiremez.",
        front_desk:
          "Rezervasyonlar, giriş ve çıkış, ödeme alma ve günü kapatma. Bordro, defter ve ekip değişikliği yok.",
        housekeeping:
          "Oda durumunu günceller ve bakım bildirir. Başka bir şey yok.",
        finance:
          "Masraflar, ödemeler ve iptalleri, defter ve veri dışa aktarımları. Rezervasyon yok.",
      },
      copyLink: "Bağlantıyı kopyala",
      linkCopied: "Kopyalandı",
      copyFailed: "Kopyalanamadı. Bağlantıyı seçip elle kopyalayın.",
      linkNotSent:
        "E-posta gönderilmedi. Bağlantıyı kopyalayıp kişiye kendiniz iletin.",
      linkEmailed:
        "Bağlantı ayrıca {email} adresine e-postayla gönderiliyor. Yalnızca e-posta ulaşmazsa kopyalayın.",
      showSection: "Bölümü göster",
      allSections: "Tüm bölümler",
      sections: {
        frontDesk: "Ön büro",
        money: "Para",
        rooms: "Odalar ve kat hizmetleri",
        work: "Görevler ve vardiya devri",
        guests: "Misafir hizmetleri",
        people: "Kişiler ve İK",
        setup: "Ayarlar ve kayıtlar",
      },
      revenueGateNote:
        "Analitik, Bugün ve Portföy’de ciroyu ve bakiyeleri de gösterir.",
      allowed: "İzinli",
      notAllowed: "İzinli değil",
      unsavedRoles:
        "{count, plural, one {# rolde kaydedilmemiş değişiklik var} other {# rolde kaydedilmemiş değişiklik var}}. {people, plural, =0 {Bu rolleri kimse tutmuyor.} other {Kaydetmek # kişinin oturumunu kapatır.}}",
      discardChanges: "Değişiklikleri at",
      saveChanges: "Değişiklikleri kaydet",
      confirmSaveTitle: "Bu rol değişiklikleri kaydedilsin mi?",
      confirmSaveRoles: "{roles} rollerinin yapabileceklerini değiştirdiniz.",
      confirmSaveNobody:
        "Bu rolleri henüz kimse tutmuyor, kimsenin oturumu kapanmaz.",
      confirmSavePeople:
        "Bu rolleri {people} kişi tutuyor. Kaydetmek oturumlarını kapatır; yeni izinleri yeniden oturum açtıklarında alırlar.",
      confirmRetireTitle: "{role} sunulmayı bıraksın mı?",
      retireBody:
        "{role} artık birini davet ederken ya da rol değiştirirken sunulmaz. Kimse tutmadığı için kimse etkilenmez. İstediğiniz zaman yeniden sunabilirsiniz.",
      retireHeld:
        "{role} rolünü {count} kişi tutuyor. Önce onlara başka bir rol verin, sonra sunmayı bırakın.",
      startFrom: "Şundan başla",
      startFromPlaceholder: "Boş bir rol",
      confirmRoleGains: "Kazandıkları:",
      confirmRoleLosses: "Kaybettikleri:",
      cannotInvite:
        "Verebileceğiniz bir rol yok, bu yüzden kimseyi davet edemezsiniz.",
      hrPointer:
        "Bu liste, kimin oturum açabildiği ve neler yapabildiğidir. Maaş, vardiya ve izinler şurada tutulur:",
      hrPointerLink: "İK ve bordro",
      membership: {
        revoke: {
          title: "{member} için erişim kaldırılsın mı?",
          body: "{member} bu Kuruluşa erişimini hemen kaybeder. Tuttuğu her oturum, her cihazda bir anda sona erer.",
          keeps:
            "Hiçbir şey silinmez. Kişi bu listede erişimi kaldırılmış olarak durur, kaydettiği her şey geçmişte adıyla kalır ve kullanılmamış davet bağlantısı çalışmaz olur.",
          undo: "Bunu {hours} saat boyunca geri alabilirsiniz. Sonrasında yalnızca yeni bir bağlantıyla yeniden eklenebilir ve siz bir Tesis atayana kadar hiçbir Tesise ulaşamaz.",
          self: "Bu sizin kendi erişiminiz. Onayladığınız anda oturumunuz kapanır ve bunu kendiniz geri alamazsınız.",
          confirm: "Erişimi kaldır",
        },
        restore: {
          title: "{member} için erişim geri verilsin mi?",
          body: "{member} sahip olduğu rolü ve Tesisleri geri alır. Erişim kaldırılırken oturumları kapandığı için yeniden oturum açmalıdır.",
          until: "{until} saatine kadar geri verebilirsiniz.",
          confirm: "Erişimi geri ver",
        },
        renew: {
          title: "{member} için yeni bağlantı oluşturulsun mu?",
          body: "Eski bağlantı hemen çalışmaz olur. E-posta gönderilmez: yeni bağlantıyı kopyalayıp kendiniz iletirsiniz.",
          done: "Yeni bağlantı hazır. Eskisi artık çalışmıyor.",
          confirm: "Yeni bağlantı oluştur",
        },
        readd: {
          title: "{member} yeniden eklensin mi?",
          body: "{member} eski rolüyle ({role}) ekibe yeniden katılır. Siz bir Tesis atayana kadar hiçbir Tesise ulaşamaz. Yeni bir bağlantı oluşturulur; e-posta gönderilmez.",
          done: "Kişi ekibe geri döndü. Bağlantıyı iletin; henüz hiçbir Tesise ulaşamaz.",
          confirm: "Yeniden ekle",
        },
      },
      rosterOf: "Ekip —",
      screenSummary:
        "Burada kimler çalışıyor, hangi tesislere erişiyorlar ve her rol ne yapabilir.",
      readOnly:
        "Ekibi görebilirsiniz. Ekibi yönetme yetkisi olanlar değiştirebilir.",
      peopleTab: "Kişiler",
      rolesTab: "Her rol ne yapabilir",
      person: "Kişi",
      permission: "Yetki",
      heldByCount:
        "{count, plural, =0 {kimse tutmuyor} one {# kişi} other {# kişi}}",
      shippedGroup: "Ranza’nın gönderdikleri",
      authoredGroup: "Sizin tanımladıklarınız",
      invitationSent: "Bağlantı henüz kullanılmadı",
      inviteNotice:
        "E-posta gönderilmez. Bağlantıyı kopyalayıp kendiniz iletirsiniz. Bir kez çalışır ve yedi gün sonra geçerliliğini yitirir.",
      matrixNote:
        "Ranza’nın getirdiği roller bir sürümle gelir ve düzenlenemez. Kendi rollerinizdeki değişiklikler birlikte kaydedilir ve veritabanı bunları uygular.",
      cannotGrant:
        "{roles} için kaydedilemedi: kendi rolünüzde olmayan bir yetkiyi veremezsiniz. Diğer roller kaydedildi.",
      invite: "Davet et",
      inviteTitle: "Ekibe birini davet et",
      inviteDescription:
        "Üyelik hemen açılır. Davet bağlantısı yalnızca parola belirlemek içindir.",
      sendInvitation: "Davet bağlantısı oluştur",
      cancel: "Vazgeç",
      linkToPassOn: "Davet bağlantısı",
      linkExpires:
        "Bir kez çalışır, {date} tarihine kadar geçerlidir. Bu pencereyi kapatmak onu silmez: yenisi için listedeki “Yeni davet bağlantısı”nı kullanın.",
      email: "E-posta",
      role: "Rol",
      properties: "Tesisler",
      status: "Durum",
      actions: "İşlemler",
      aboveYou: "Rolü ya da erişimi sizinkinden geniş.",
      active: "Aktif",
      awaitingPassword: "Parola bekleniyor",
      revoked: "Erişim kaldırıldı",
      revoke: "Erişimi kaldır",
      undoRevoke: "Erişimi geri ver",
      changeProperties: "Tesisleri değiştir",
      assignProperty: "Tesis ata",
      allRoles: "Tüm roller",
      allProperties: "Tüm tesisler",
      filterByRole: "Role göre süz",
      filterByProperty: "Tesise göre süz",
      leftHr: "İstihdam {date} tarihinde bitti, hâlâ erişimi var",
      reach: {
        change: "Tesisleri değiştir",
        description: "{member} kişisinin çalıştığı Tesisleri seçin.",
        sessions:
          "Kaydettiğinizde {member} kişisinin tüm oturumları sona erer. Değişikliği görmek için yeniden oturum açması gerekir.",
        adds: "Eklenen: {names}.",
        removes: "Çıkarılan: {names}.",
        self: "Bu sizin kendi erişiminiz: kaydettiğinizde oturumunuz kapanır.",
        selfNone:
          "Hiçbir Tesise ulaşamayacak ve bu ekranı kaybedeceksiniz. Bunu kendiniz geri alamazsınız.",
        changedMeanwhile:
          "Bu pencere açıkken kişinin Tesisleri değişti. Güncel listeyi görmek için kapatıp yeniden açın.",
        hintNoChange: "Kaydetmek için seçimi değiştirin",
        save: "Tesisleri kaydet",
      },
      reachesNothing: "Henüz bir tesis atanmadı",
      reachesEverywhere: "Tüm tesisler",
      alreadyAMember: "Bu kişinin bu organizasyonda zaten bir üyeliği var.",
      refused: "Bu işlem reddedildi.",
      lastAdministrator:
        "Bir Kuruluşta ekip ekleyebilen biri kalmalı. Önce başka birine Sahip rolünü verin.",
      roleIsHeld: "Bu rolü tutan kişiler var; önce onları taşıyın.",
      confirmRoleChange: "{member}, {from} rolünden {to} rolüne geçecek.",
      confirmRoleSessions:
        "Sahip olduğu tüm oturumlar sona erecek ve yeniden giriş yapması gerekecek.",
      confirmRoleSelf: "Bu sizin kendi rolünüz; oturumunuz kapatılacak.",
      confirmRoleSelfLosesAccess:
        "{to} ekip yönetemez; bu nedenle artık kimsenin rolünü değiştiremez veya ekip daveti gönderemezsiniz.",
      confirmRoleConfirm: "Rolü değiştir",
      confirmRoleClose: "Kapat",
      inviteHintMissing: "Bir e-posta ekleyin ve rol seçin",
      defineRoleTicked: "{total} izinden {count} tanesi işaretli",
      defineRoleNothingTicked:
        "Hiçbir şey işaretli değil: bu role sahip kişiler yalnızca Bugün ekranını açabilir",
      defineRoleHintName: "Devam etmek için role bir ad verin",
      roleChangedMeanwhile:
        "Bu rol siz karar verirken değiştirildi. {member} artık {role} rolünde. Hiçbir şey değişmedi.",
      roleRetired: "Bu rol artık sunulmuyor. Hiçbir şey değişmedi.",
      rolesHeading: "Roller",
      defineRole: "Rol tanımla",
      defineRoleTitle: "Yeni bir rol tanımla",
      defineRoleDescription:
        "Bir rol, adı olan bir yetki kümesidir. Yalnızca kendi tuttuğunuz yetkileri verebilirsiniz.",
      roleName: "Rol adı",
      saveRole: "Rolü kaydet",
      mayDo: "Yapabilecekleri",
      heldBy: "Tutan kişi",
      shipped: "Ranza",
      retired: "Artık sunulmuyor",
      retire: "Sunmayı bırak",
      reinstate: "Yeniden sun",
      noCommands: "Henüz bir yetki yok",
      permissions: {
        book: "Rezervasyon alma",
        checkIn: "Giriş yapma",
        checkOut: "Çıkış yapma",
        cancel: "Rezervasyon iptali ve gelmedi kaydı",
        amend: "Rezervasyon ve konaklama değiştirme, oda taşıma",
        closeDay: "Günü kapatma (iş günü sonu)",
        reverseCheckOut: "Yapılmış bir çıkışı geri alma",
        reopenDay: "Kapatılmış son günü yeniden açma",
        manageFolio: "Folyo (misafir hesabı) açma ve kapatma",
        closeFolio:
          "Bakiyesi olan bir folyoyu kapatma, kapalı folyoyu yeniden açma",
        postCharge: "Folyoya ücret işleme",
        reverseCharge: "Folyodaki ücreti ters kaydetme",
        postPayment: "Ödeme kaydetme",
        reversePayment: "Folyodaki ödemeyi ters kaydetme",
        viewLedger: "Muhasebe defterini ve gelir raporlarını okuma",
        manageAccounting:
          "Muhasebe dönemlerini kapatma, düzeltme kaydı girme ve alacak/borç faturalarını işleme",
        administerStaff:
          "Ekibe kişi davet etme, rol ve erişimlerini değiştirme",
        defineRoles: "Rol tanımlama ve düzenleme",
        configureAccommodation: "Odaları ve yatakları yapılandırma",
        updateHousekeeping: "Oda durumunu güncelleme",
        reportMaintenance: "Bakım sorunu bildirme",
        manageMaintenance: "Bakım taleplerini yönetme",
        takeOutOfOrder: "Odaları hizmet dışı bırakma ve geri alma",
        manageEquipment: "Ekipman kaydını yönetme",
        viewInventory: "Stok miktarlarını ve hareketlerini görme",
        manageInventory:
          "Stok kalemlerini ve konumlarını tanımlama, giriş, çıkış, devir ve fire kaydetme, sayım yapma",
        adjustInventory:
          "Bir stok hareketini geri alma ve sayım farkını işleme",
        viewProcurement:
          "Satın alma belgelerini ve teslim alınan malları görme",
        manageProcurement:
          "Tedarikçi, talep ve sipariş oluşturup göndermeyi yönetme",
        approveProcurement:
          "Siparişleri ve talepleri onaylama, fatura farkını onaylama, onay eşiğini belirleme",
        receiveProcurement: "Mal kabul etme ve tedarikçiye iade kaydetme",
        readAudit: "Denetim kaydını okuma",
        manageConfiguration: "Tesis ve Kuruluş ayarlarını değiştirme",
        manageRates: "Gecelik fiyatları belirleme",
        readDataExports: "Veri dışa aktarımlarını görme ve indirme",
        createDataExports: "Veri dışa aktarımı isteme",
        runImports: "Dosyadan içe aktarma",
        createServiceRequests: "Misafir talebi oluşturma",
        manageServiceRequests: "Misafir taleplerini yönetme",
        viewHr: "Personel kayıtlarını ve bordroyu görme",
        manageHr: "Personel kayıtlarını ve bordroyu yönetme",
        manageHrPayroll:
          "Kesinti kurallarını düzenleme, ödemeleri kaydetme ve banka dosyasını alma",
        approveHrPayroll:
          "Onaylı bordroyu geri alma ve düzeltme bordrosu yazma",
        viewCompliance: "Uyum ekranını ve ayarlarını görme",
        manageKbs: "Emniyet kimlik bildirimlerini (KBS) hazırlama ve kaydetme",
        manageGib: "e-Arşiv ve e-Fatura belgesi düzenleme ve iptal etme",
        manageKvkk: "KVKK saklama sürelerini ve başvurularını yönetme",
        viewCrm: "Müşteri hesaplarını, onayları ve kampanyaları görme",
        manageCrm: "Müşteri hesaplarını, segmentleri ve etkileşimleri yönetme",
        sendCampaigns: "Kampanya gönderme",
        viewPayments: "Ödeme geçitlerini ve çevrimiçi ödemeleri görme",
        managePayments: "Ödeme geçitlerini ayarlama",
        chargePayments: "Folyodan çevrimiçi ödeme alma",
        viewDistribution:
          "Fiyat planlarını, kısıtları, kanalları ve gelir tahminini görme",
        manageDistribution: "Fiyat planlarını, kuralları ve kısıtları yönetme",
        manageChannels: "Kanal bağlantılarını ve eşitlemeyi yönetme",
        viewFoodAndBeverage:
          "Yiyecek ve içecek siparişlerini, menüleri ve planları görme",
        takeFoodOrders:
          "Sipariş açma, ürün ekleme, mutfağa gönderme ve siparişi kapatma",
        workTheKitchen:
          "Mutfak panosundaki fişleri hazırlama, hazır ve servis edildi diye işaretleme",
        manageFoodAndBeverage:
          "Satış noktalarını, menüleri, reçeteleri ve öğün planlarını yönetme",
        voidOrDiscountFood: "Sipariş ya da ürün iptal etme ve indirim uygulama",
        viewIntegrations: "Entegrasyonları görme",
        manageIntegrations: "Entegrasyonları yönetme",
        viewLoyalty: "Sadakat ve ek hizmetleri görme",
        manageLoyalty:
          "Kademeleri, puanları, teklifleri ve ek hizmet siparişlerini yönetme",
        viewResources:
          "Rezerve edilebilir kaynakları ve rezervasyonlarını görme",
        manageResources: "Rezerve edilebilir kaynakları tanımlama",
        bookResources: "Kaynak rezervasyonu yapma ve kapatma",
        manageApiKeys: "API anahtarı oluşturma ve iptal etme",
        manageBranding: "Organizasyonun markasını (renk ve logo) yönetme",
        readGuestParticulars:
          "Misafirlerin kişisel bilgilerini görme (doğum tarihi, öğrenim, veli, acil durum kişisi)",
        takeAttendance: "Yoklama alma (öğrenciyi var veya yok işaretleme)",
        grantLeave:
          "Öğrenciye izin verme, izni bitirme veya iptal etme ve izin nedenini görme",
        inviteGuestsToPortal: "Misafirleri portala davet etme",
        editGuests:
          "Misafir profillerini düzenleme (gerekçeyle, denetim kaydına işlenir)",
        mergeGuests: "Aynı kişiye ait iki misafir kaydını birleştirme",
        manageGuestPrivacy:
          "Pazarlama onayını, yasal tutmayı ve KVKK anonimleştirmesini yönetme",
        readManagementGuestNotes:
          "Yönetime özel misafir notlarını okuma ve yazma",
        viewTasks: "Görevleri ve devir notlarını görme",
        manageTasks: "Görev açma, yürütme, atama ve yorum yazma",
        handoverTasks: "Vardiya devri yazma ve onaylama",
      },
      emptyRosterTitle: "Henüz kimse yok",
      emptyRosterDescription:
        "Bu organizasyonda görünen bir ekip üyesi bulunmuyor.",
      roles: {
        owner: "Sahip",
        manager: "Müdür",
        front_desk: "Ön büro",
        housekeeping: "Kat hizmetleri",
        finance: "Finans",
      },
    },
    reservationsViews: "Rezervasyonları göster",
    reservationsTab: {
      all: "Tümü",
      arriving: "Bugün gelenler",
      inHouse: "Konaklayanlar",
      departing: "Bugün çıkanlar",
      overdue: "Gecikenler",
      upcoming: "Yaklaşanlar",
    },
    reservationsTabEmpty: {
      arriving: "Bugün gelecek kimse yok",
      inHouse: "Konaklayan kimse yok",
      departing: "Bugün ayrılacak kimse yok",
      overdue: "Geciken kimse yok",
      upcoming: "Daha sonrası için rezervasyon yok",
    },
    reservationsTabEmptyHint:
      "Tüm rezervasyonları görmek için Tümü sekmesine geçin.",
    noReservationsTitle: "İleri tarihli rezervasyon yok",
    noReservationsDescription:
      "Bu tesiste bugünden itibaren bir rezervasyon bulunmuyor.",
    newReservation: "Yeni rezervasyon",
    newReservationSummary:
      "Misafir, birim ve geceler. Kaydedildiği anda birim tutulur.",
    guestEmail: "E-posta",
    guestEmailHint:
      "İsteğe bağlı. Kayıtlı bir adres, ikinci bir kayıt açmak yerine aynı misafiri yeniden kullanır.",
    guestPhone: "Telefon",
    stayTypeLabel: "Konaklama türü",
    arrival: "Giriş",
    departureHint: "Açık uçlu bir rezervasyon için boş bırakın.",
    departureRequiredHint:
      "Misafir rezervasyonunun bir ayrılış tarihi olmalı. Yalnızca bir Sakinin rezervasyonu açık uçlu bırakılabilir.",
    noBookableUnit:
      "Burada rezerve edilebilecek birim yok — tüm birimler bloke, hizmet dışı ya da yatak bazında kiralanıyor.",
    openRooms: "Odalara git",
    quotePerNight: "Gecelik {price}",
    quoteStay: "{count, plural, one {# gece} other {# gece}}: toplam {total}",
    quoteUnpriced:
      "Bu tesiste {type} için fiyat belirlenmemiş; rezervasyon fiyatsız alınır ve geceleri ücretlendirilmez.",
    quoteResident:
      "Sakin gecelik ücretlendirilmez. Kirasını Finans folyoya işler.",
    bookedPerNight: "{price} / gece",
    bookedUnpriced: "Fiyat yok",
    bookedResident: "Gecelik ücretlendirilmez",
    priceColumn: "Fiyat",
    stayDates: "Konaklama tarihleri",
    bookingAddDate: "Tarih seçin",
    bookingOpenEnded: "Açık uçlu",
    bookingPickArrival: "Giriş gününü seçin",
    bookingPickDeparture: "Çıkış gününü seçin ya da açık bırakın",
    bookingPickDepartureRequired: "Çıkış gününü seçin",
    stayNights: "{count, plural, other {# gece}}",
    dateRangeClear: "Temizle",
    dateRangeDone: "Tamam",
    chooseUnit: "Birim seçin",
    takeBooking: "Rezervasyon oluştur",
    takingBooking: "Oluşturuluyor",
    discardBooking: "Vazgeç",
    discardBookingAsk: "Bu rezervasyon silinsin mi? Yazdıklarınız kaybolur.",
    discardNow: "Sil",
    keepEditing: "Düzenlemeye devam",
    guestLookupTitle: "Kayıtlı misafirler",
    guestLookupHint:
      "Aynı kişi olabilir mi? Birini seçerseniz rezervasyon, e-postası kayıtlı olmasa bile, o misafire eklenir.",
    guestPhoneHint:
      "İsteğe bağlı. Ülke koduyla ya da başında 0 ile yazılabilir. Aynı numaralı kayıtlı misafiri göstermek için kullanılır.",
    guestPicked: "Bu rezervasyon, kayıtlı misafir {name} adına eklenecek.",
    guestPickedClear: "Bu kişi değil",
    unitFreeCount:
      "Bu geceler için {total, plural, other {# birimden}} {free} tanesi boş",
    newReservationQuestion: "Kim kalıyor, ne zaman?",
    guestNameTitle: "Misafir adı",
    guestNamePlaceholder: "Ad soyad",
    guestEmailPlaceholder: "ad@ornek.com",
    guestPhonePlaceholder: "+90 …",
    bookingChooseDatesFirst: "Boş birimleri görmek için önce tarihleri seçin",
    newReservationHintMissing:
      "Devam etmek için ad, tarihler ve bir birim ekleyin",
    guestNoDetailsOnFile: "İletişim bilgisi kayıtlı değil",
    guestPhoneInvalid:
      "Telefon numarası yalnızca rakam, boşluk, + ( ) - ve . içerebilir.",
    bookingUnavailable: "Bu birim o geceler için zaten dolu.",
    unitBookedThoseNights: "Bu geceler dolu",
    unitOccupiedThoseNights: "Bu gecelerde konaklayan var",
    chosenUnitTakenThoseNights:
      "Bu birim seçtiğiniz geceler için dolu. Başka bir birim ya da başka tarihler seçin.",
    bookingAvailabilityUnknown:
      "Bu geceler için hangi birimlerin boş olduğu kontrol edilemedi. Yine de seçebilirsiniz; çakışma varsa kayıt reddedilir.",
    bookingOverOccupant:
      "Bu birimde o gecelerin bazısında konaklayan biri var.",
    bookingNotAdmitted:
      "Bu oda bu misafiri kabul etmiyor. Başka bir oda seçin ya da misafirin kaydındaki cinsiyeti kontrol edin.",
    genderTitle: "Cinsiyet",
    gender: { female: "Kadın", male: "Erkek" },
    genderHint:
      "{admits, select, female {Bu oda yalnızca kadınları kabul ediyor} other {Bu oda yalnızca erkekleri kabul ediyor}}; cinsiyet misafirin kaydına işlenir.",
    genderRecorded:
      "Misafirin kaydında: {gender, select, female {kadın} other {erkek}}.",
    genderRefused:
      "{admits, select, female {Bu oda yalnızca kadınları kabul ediyor} other {Bu oda yalnızca erkekleri kabul ediyor}}. Bu misafir için başka bir oda seçin.",
    roomAdmits: {
      female: "Yalnızca kadın",
      male: "Yalnızca erkek",
      anyone: "Herkes",
    },
    bedNarrowing: {
      groupLabel: "Yatakları daralt",
      blockLabel: "Bina",
      allBlocks: "Tüm binalar",
      admitsLabel: "Odalar",
      allAdmits: "Tümü",
    },
    bookingHistory: {
      title: "Geçmiş",
      count: "{count, plural, one {# değişiklik} other {# değişiklik}}",
      readFailed: "Rezervasyonun geçmişi okunamadı.",
      by: "{name}",
      worker: "Sistem",
      open: "açık uçlu",
      none: "yok",
      kind: {
        amended: "Rezervasyon değiştirildi",
        departure_changed: "Çıkış günü değiştirildi",
        moved: "Başka odaya taşındı",
        arrival_time_changed: "Beklenen geliş saati değiştirildi",
        reinstated: "Rezervasyon yeniden etkinleştirildi",
        checked_in: "Giriş yapıldı",
        checked_out: "Çıkış yapıldı",
        check_out_undone: "Çıkış geri alındı",
        check_in_undone: "Giriş geri alındı",
        stay_cancelled: "Konaklama iptal edildi",
        status_changed: "Konaklama durumu değişti",
      },
      arrival: "Geliş: {from} → {to}",
      departure: "Çıkış: {from} → {to}",
      room: "Oda: {from} → {to}",
      price: "Fiyat: {from} → {to} (gecelik)",
      expectedArrival: "Beklenen geliş saati: {from} → {to}",
      reason: "Neden: {reason}",
      statusFrom: "{from} → {to}",
    },
    paymentPlan: {
      title: "Ödeme planı",
      hint: "Ücreti taksitlere bölün. Her taksit, vade gününde folyoya işlenir.",
      show: "Taksitle öde",
      remove: "Ödeme planı olmasın",
      total: "Toplam ücret",
      totalFromPrice:
        "Fiyat listesinden: gecelik {price} × {count, plural, other {# gece}}",
      totalNoPrice: "Fiyat listesinde fiyatı yok. Toplamı kendiniz yazın.",
      instalment: "Taksit {number}",
      amount: "Tutar",
      dueOn: "Vade",
      add: "Taksit ekle",
      removeRow: "{number}. taksiti sil",
      resplit: "Aylara yeniden böl",
      sum: "Taksitler toplamı: {sum}",
      summary: "{count, plural, other {# taksitte}} ödenir, toplam {sum}",
      differs:
        "Toplam ücretten {difference} {direction, select, more {fazla} other {az}}.",
      needsDeparture:
        "Ödeme planı için bir ayrılış tarihi gerekir. Yukarıdan seçin.",
      needsTotal: "Taksitleri görmek için toplam ücreti yazın.",
      invalidAmount:
        "Her taksit için sıfırdan büyük bir tutar yazın, örneğin 4500,00.",
      invalid:
        "Ödeme planı geçerli değil. Taksit tutarlarını ve vade günlerini kontrol edin.",
      afterTerm:
        "Bir taksit ayrılış tarihinden sonraya düşemez. Vade günlerini kontrol edin.",
      notAllowed:
        "Bu kayda ödeme planı eklenemez. Planı kaldırıp yeniden deneyin.",
      state: {
        waived: "İptal edildi",
        paid: "Ödendi",
        overdue: "Gecikti",
        due: "Bugün vadesi geldi",
        upcoming: "Yaklaşıyor",
      },
      paid: "Ödenen",
      outstanding: "Ödenecek",
      onFolio: "Folyoya işlendi",
      count: "{count, plural, other {# taksit}}",
      empty: "Ödeme planı yok. Ücretler Finans işledikçe folyoya yazılır.",
      addPlan: "Ödeme planı ekle",
      addNeedsDeparture:
        "Ödeme planı için bir ayrılış tarihi gerekir. Kaydı değiştirip bir tarih verin.",
      addTitle: "Ödeme planı ekle",
      addSummary:
        "Ücreti taksitlere bölün. Her taksit, vade gününde folyoya işlenir.",
      save: "Planı kaydet",
      alreadyPlanned: "Bu kaydın zaten bir ödeme planı var.",
      readFailed:
        "Ödeme planı okunamadı. Kaydı kapatıp yeniden açmayı deneyin.",
      folioLine: "Taksit {number} / {count}",
      revise: {
        action: "Planı gözden geçir",
        title: "Ödeme planını değiştir",
        lead: "Folyoya işlenmiş taksitler olduğu gibi kalır. Henüz işlenmemiş olanlar aşağıda; burada belirlediğiniz taksitlerle değiştirilir.",
        charged: "Folyoya işlendi",
        notCharged: "Henüz işlenmedi",
        allCharged:
          "Tüm taksitler işlendi. Kalan tutarı bölmek için taksit ekleyin.",
        reason: "Plan neden değişiyor?",
        reasonHint:
          "Ödeme planını kimin, neden değiştirdiği denetim kaydında saklanır.",
        newTotal: "Yeni toplam {sum} (önceki {was})",
        hint: "Her taksit için tutar, vade günü ve bir gerekçe yazın",
        submit: "Değişikliği kaydet",
        submitting: "Kaydediliyor…",
        removeRow: "{number}. taksiti kaldır",
        reasonInvalid: "3 ila 2000 karakterlik bir gerekçe yazın.",
        notAllowed:
          "Bu rezervasyonun planı artık değiştirilemez: rezervasyon sona ermiş olabilir.",
        departureNotice:
          "Bu rezervasyonun bir ödeme planı var. Yeni ayrılış tarihinden sonra vadesi gelen taksitler çıkışta geri çekilir; kaydettikten sonra planı gözden geçirin.",
        departureReview: "Ödeme planını aç",
      },
    },
    particulars: {
      title: "Kişisel bilgiler",
      hint: "İsteğe bağlı. Bunları yalnızca rolü misafirlerin kişisel bilgilerini görmeye izin veren çalışanlar yeniden görür.",
      show: "Kişisel bilgi ekle",
      dateOfBirth: "Doğum tarihi",
      institution: "Üniversite veya okul",
      studyYear: "Sınıf",
      guardianName: "Veli",
      guardianPhone: "Velinin telefonu",
      guardianEmail: "Velinin e-postası",
      guardianAlerts: "Veliye bildirim gönder",
      guardianAlertsHint:
        "Geciken taksit, onaylanan veya reddedilen izin ve izinsiz yoklama dışı kalma durumlarında veliye e-posta veya SMS gönderilir.",
      guardianAlertsOff: "Bildirimler kapalı",
      guardianAlertsOn: "Bildirimler açık",
      guardianAlertsTurnOff: "Kapat",
      guardianAlertsTurnOn: "Aç",
      guardianAlertsFailed:
        "Değiştirilemedi. Bu bilgileri değiştirme izniniz olmayabilir; hiçbir şey kaydedilmedi.",
      emergencyName: "Acil durumda aranacak kişi",
      emergencyPhone: "Acil durum telefonu",
      nationality: "Uyruk",
      nationalityPlaceholder: "Ülke seçin",
      documentType: "Kimlik belgesi",
      documentTypes: {
        tc_kimlik: "T.C. kimlik",
        passport: "Pasaport",
        residence_permit: "İkamet izni",
        other: "Diğer",
      },
      documentNumber: "Belge numarası",
      documentProblems: {
        tcKimlik:
          "T.C. kimlik numarası 11 haneli olmalı ve son iki hanesi doğrulanmalı.",
        other: "Belge numarası {min} ile {max} harf ve rakamdan oluşmalı.",
        type: "Numaranın hangi belgeye ait olduğunu seçin.",
      },
      documentShow: "Göster",
      documentHide: "Gizle",
      documentRecorded: "Gösterilmesi denetim kaydına yazıldı.",
      documentRevealFailed: "Numara şu anda gösterilemedi. Yeniden deneyin.",
      invalid:
        "Kişisel bilgilerden biri yazıldığı gibi kaydedilemiyor: doğum tarihi 1900'den sonra ve gelecekte olmayan bir gün, sınıf 1 ile 8 arası, adlar en az iki karakter olmalı, kimlik numarası belge türüne uygun olmalı.",
      unavailable:
        "Kişisel bilgiler şu anda okunamadı. Rezervasyonu yeniden açın.",
    },
    portalInvite: {
      title: "Misafir portalı",
      hint: "Misafire kendi girişini verin; odasını ve bakiyesini telefonundan görsün.",
      invite: "Portala davet et",
      waiting: "Davet edildi. Bağlantı {date} tarihine kadar geçerli.",
      waitingNote:
        "Bağlantı yalnızca oluşturulduğunda gösterilir. Kaybolduysa yenisini oluşturun.",
      newLink: "Yeni bağlantı oluştur",
      newLinkNote: "Önceki bağlantı çalışmaz hale gelir.",
      withdraw: "Bağlantıyı geri çek",
      withdrawn: "Bağlantı geri çekildi.",
      expired: "Bağlantının süresi {date} tarihinde doldu.",
      connected:
        "{date} tarihinde bağlandı. Misafir kalışını portaldan görüyor.",
      linkLabel: "Teslim edilecek bağlantı",
      copy: "Bağlantıyı kopyala",
      copied: "Kopyalandı",
      copyFailed: "Bağlantı kopyalanamadı. Seçip elle kopyalayın.",
      qrLabel: "Bağlantının karekodu. Telefonla okutulur.",
      qrHint:
        "Bunu gösterin ya da bağlantıyı paylaşın. Buradan hiçbir şey gönderilmez.",
      emailBeingSent:
        "Bağlantı ayrıca {email} adresine e-postayla gönderiliyor.",
      emailFailed:
        "E-posta sıraya alınamadı. Bağlantıyı ya da QR kodu misafire kendiniz iletin.",
      noEmailOnFile:
        "Bu misafirin kayıtlı e-postası yok, bu yüzden e-posta gönderilmedi.",
      expiresNote: "{date} tarihine kadar, tek kullanımlık.",
      replaced: "Önceki bağlantı artık çalışmıyor.",
      portalOff: "Portal bu tesis için kapalı; davet edilecek bir şey yok.",
      unavailable: "Portal daveti okunamadı. Rezervasyonu yeniden açın.",
      failed: "Bağlantı oluşturulamadı. Yeniden deneyin.",
      addressMissing:
        "Bu çalışma alanı portalın adresini bilmiyor, bu yüzden bağlantı oluşturulamıyor. Bir yöneticiye bildirin.",
      notAllowed: "Rolünüz portala davet etmeye izin vermiyor.",
      alreadyConnected: "Bu kişi zaten bağlı.",
      nothingToWithdraw:
        "Geri çekilecek geçerli bir bağlantı yoktu. Sayfa eskimişti; yenilendi.",
    },
    bookingPeriodInvalid:
      "Bu tarihler geçerli bir dönem değil. Rezervasyon en az bir gece sürer ve bugünden önce başlayamaz.",
    guestRequired: "Misafirin adını girin.",
    guestEmailInvalid:
      "Geçerli bir e-posta adresi girin (ad@ornek.com gibi) ya da boş bırakın.",
    bookingGuestInvalid:
      "Misafirin adını, e-postasını ve telefonunu kontrol edin.",
    bookingArrivalInvalid: "Beklenen varışı bir saat olarak girin.",
    expectedArrival: "Beklenen varış",
    expectedAt: "Beklenen {time}",
    expectedArrivalHint:
      "İsteğe bağlı. Misafirin gelmeyi beklediği saat, tesisin saatine göre.",
    expectedArrivalNone: "Beklenen saat yok",
    expectedNoTime: "Saat verilmedi",
    expectedArrivalPassed: "Beklenen saat geçti",
    bookingPriceChanged:
      "Bu birimin fiyatı siz rezervasyon yaparken değişti. Yeni fiyatı kontrol edip rezervasyonu yeniden alın.",
    bookingRefused: "Bu rezervasyon oluşturulamıyor.",
    changeBooking: "Rezervasyonu değiştir",
    changeBookingSummary:
      "Başka gecelere veya başka bir birime taşıyın. Birim başka türdense fiyatı değişir; aksi hâlde alındığı fiyat kalır.",
    changeBookingChecking: "O geceler kontrol ediliyor…",
    changeBookingLoadFailed:
      "O geceler kontrol edilemedi. Tarihleri yeniden seçin.",
    changeBookingUnitFree: "Bu geceler boş",
    changeBookingUnitBooked: "Bu geceler dolu · {reference}",
    changeBookingUnitOccupied: "Bu gecelerde konaklayan var",
    changeBookingUnitNotTaking: "Şu anda rezervasyon almıyor",
    changeBookingCurrentNotTaking:
      "Bu birim hizmet dışı ya da yatak yatak kiralanıyor. Rezervasyonun tarihleri burada değişebilir; başka bir birime de taşınabilir.",
    changeBookingBlockedBooked:
      "O gecelerin bir kısmı {reference} rezervasyonuna ait. İki rezervasyonun yerini değiştirmek için önce birini boş bir birime taşıyın.",
    changeBookingBlockedOccupied:
      "Bu birimde o gecelerin bir kısmında konaklayan biri var.",
    changeBookingBeforeToday: "Giriş bugün veya daha sonra olmalı.",
    changeBookingLate:
      "Bu rezervasyonun girişi {date} tarihindeydi ve misafir gelmedi. Gelmedi olarak işaretleyin ya da yeni tarih seçin.",
    changeBookingPriceKept: "Gecelik {price}, rezervasyondaki gibi",
    changeBookingPriceChanges: "Gecelik {from} → {to}",
    changeBookingPriceNone:
      "{type} için fiyat yok: rezervasyon fiyatsız kalır.",
    changeBookingAlreadyUnpriced:
      "{type} için fiyat tanımlı değil; bu rezervasyon zaten fiyatsız.",
    changeBookingNote: "Not (isteğe bağlı)",
    changeBookingNoteHint: "Değişiklik geçmişinde ve denetim kaydında görünür.",
    saveChange: "Değişikliği kaydet",
    keepAsItWas: "Olduğu gibi bırak",
    changeBookingChanged:
      "Bu rezervasyon az önce başka biri tarafından değiştirildi. Şimdiki hâli gösteriliyor.",
    changeBookingNotInService: "Bu birim şu anda bu rezervasyonu alamaz.",
    changeBookingNoteInvalid: "Not 3 ile 500 karakter arasında olmalı.",
    changeBookingNothing: "Tarihler ve birim aynı; değiştirilecek bir şey yok.",
    changeBookingHintUnit: "Devam etmek için boş bir birim seçin",
    changeBookingWhichUnit: "Hangi birim?",
    changeBookingRefused: "Bu rezervasyon değiştirilemiyor.",
    changeDeparture: "Çıkışı değiştir",
    changeDepartureSummary:
      "Konaklamayı uzatın ya da kısaltın. Misafirin ek geceleri rezervasyonun kendi fiyatından ücretlendirilir; bugün ayrılmak bir çıkıştır.",
    changeDepartureOverdue:
      "Bu misafir {date} tarihinden beri {count, plural, one {# gün} other {# gün}} gecikmiş durumda. Ayrılacakları gün olarak yarın dolduruldu; daha uzun kalacaklarsa değiştirin. O günden bu yana geçen geceler rezervasyonun fiyatıyla kapanışta ya da çıkışta ücretlendirilir.",
    extendUnpricedWarning:
      "Bu rezervasyonun fiyatı yok; bu yüzden eklenen geceler ücretlendirilmez.",
    changeDepartureLonger:
      "{count, plural, other {# gece daha}}, gecelik {price} üzerinden",
    changeDepartureLongerUnpriced:
      "{count, plural, other {# gece daha}}; rezervasyon fiyatsız alındığı için ücretlendirilmez",
    changeDepartureLongerResident:
      "{count, plural, other {# gece daha}}; sakinin kirasını gecelik değil, Finans işler",
    changeDepartureShorter: "{count, plural, other {# gece daha az}}",
    changeDepartureOpen: "Çıkış tarihi yok: konaklama açık uçlu kalır.",
    changeDepartureStayTitle: "Konaklama",
    changeDepartureNewTitle: "Yeni çıkış günü",
    changeDepartureCurrent: "Mevcut çıkış günü",
    changeDepartureChange: "Değişiklik",
    changeDepartureRulerHint: "Bugün {today}. Mevcut çıkış günü {date}.",
    changeDepartureRulerLabel: "{from} ile {to} arası konaklama",
    changeDepartureTodayMark: "Bugün",
    changeDepartureHintDate: "Devam etmek için yeni çıkış gününü seçin",
    changeDepartureNeedsEnd:
      "Misafirin konaklamasının bir çıkış tarihi olmalı; yalnızca sakinin konaklaması açık uçlu olabilir.",
    changeDepartureBlocked:
      "O gecelerin bir kısmı {reference} rezervasyonuna ait. Önce misafiri ya da o rezervasyonu taşıyın.",
    changeDepartureNothing: "Çıkış zaten bu gün.",
    changeDepartureRefused: "Bu konaklama değiştirilemiyor.",
    saveDeparture: "Çıkışı kaydet",
    extendStay: "Uzat",
    moveGuest: "Misafiri taşı",
    moveResident: "Sakini taşı",
    moveGuestSummary:
      "Bu geceden itibaren başka bir odaya taşıyın. Konaklama, folyosu ve fiyatı onunla gider; ayrılan oda temizliğe işaretlenir.",
    moveGuestReason: "Neden",
    moveReason: {
      fault: "Odada arıza var",
      upgrade: "Oda yükseltmesi",
      guest_request: "Misafir istedi",
      other: "Başka bir neden",
    },
    moveGuestUnitNotReady: "Hazır değil",
    moveGuestPriceKept:
      "Gecelik {price}, rezervasyondaki gibi: taşımak fiyatı değiştirmez",
    moveGuestUnpriced: "Rezervasyonun fiyatı yok; taşımak bunu değiştirmez.",
    moveGuestNoteRequired: "Başka bir neden için notta açıklayın.",
    moveGuestNotReady:
      "O oda henüz hazır değil. Başka birini seçin ya da önce temizletin.",
    moveGuestRefused: "Bu misafir taşınamıyor.",
    unitChipFree: "Boş",
    unitChipBooked: "Rezerve · {reference}",
    unitChipOccupied: "Dolu",
    unitChipGender:
      "{admits, select, female {Yalnızca kadınlar} other {Yalnızca erkekler}} · bu misafir için değil",
    moveGuestWhichUnit: "Hangi odaya taşınıyor?",
    moveGuestWhy: "Neden taşınıyor?",
    unitSearch: "Birim numarası veya türüne göre ara",
    unitMore: "{count} birim daha var. Bulmak için yazın.",
    unitNoMatches: "Eşleşen birim yok.",
    moveGuestNotePlaceholder: "Sonraki vardiyanın bilmesi gereken bir şey",
    moveGuestHintUnit: "Devam etmek için bir oda seçin",
    moveGuestHintReason: "Devam etmek için nedenini seçin",
    moveGuestBlockedBooked:
      "{guest} bu odada {from} – {to} arası rezervasyon yapmış (rezervasyon {reference}). Başka bir oda seçin ya da önce o rezervasyonu değiştirin.",
    moveGuestSomeone: "Başka bir misafir",
    moveGuestHintTaken: "Devam etmek için boş bir oda seçin",
    moveGuestHintNotReady: "Hazır bir oda seçin ya da bu odayı önce temizletin",
    moveGuestShowTaken: "Dolu odaları göster ({count})",
    moveGuestHideTaken: "Dolu odaları gizle",
    moveGuestRoomFact: "Oda {room}",
    moveGuestHintNote: "Devam etmek için bir not yazın",
    folios: "Folyolar",
    foliosAt: "Folyolar —",
    noFoliosTitle: "Henüz folyo yok",
    noFoliosDescription:
      "Bu tesiste açık bir folyo bulunmuyor. Bir misafir giriş yaptığında folyosu açılır.",
    folioStatus: { open: "Açık", closed: "Kapalı" },
    folioLines: "Folyo satırları",
    balance: "Bakiye",
    amount: "Tutar",
    description: "Açıklama",
    posted: "İşlendi",
    noLines: "Bu folyoya henüz bir şey işlenmedi.",
    addCharge: "Ücret ekle",
    post: "İşle",
    posting: "İşleniyor…",
    chargeRefused: "Bu ücret işlenemedi.",
    addPayment: "Ödeme kaydet",
    paymentMethod: "Ödeme yöntemi",
    paymentMethods: {
      cash: "Nakit",
      card: "Kredi kartı",
      bank_transfer: "Banka havalesi",
      deposit: "Deposit",
      other: "Diğer",
    },
    reverse: "Ters kaydet",
    reversing: "Kaydediliyor…",
    reversed: "ters kaydedildi",
    roomNightLine: "Oda gecesi · {date}",
    reverseReason: "Gerekçe",
    closeFolio: "Folyoyu kapat",
    closing: "Kapatılıyor…",
    folioInHouseNote:
      "Misafir hâlâ konaklıyor, bu yüzden folyo açık kalır: kalan geceleri buraya ücretlendirilir. Çıkıştan sonra kapatılabilir.",
    folioInHouseNoteResident:
      "Sakin hâlâ konaklıyor, bu yüzden folyo açık kalır. Gecelik ücretlendirilmez: taksitleri vade günlerinde ve eklenen ücretler buraya işlenir. Çıkıştan sonra kapatılabilir.",
    folioClosedNote:
      "Bu folyo kapalı. Satırlar olduğu gibi kalır; kapalı bir folyoya yeni satır işlenemez.",
    billing: {
      catalogue: {
        title: "Katalogdan ücret ekle",
        item: "Kalem",
        custom: "Başka bir şey (yazın)",
        description: "Ne için",
        amount: "Tutar",
        tax: "Vergi",
        noTax: "Vergisiz",
        previewInclusive: "Toplam {total}, bunun {tax} kadarı vergi.",
        previewExclusive: "{net} artı {tax} vergi, toplam {total}.",
        inclusiveRate: "%{rate, number} dahil",
        exclusiveRate: "%{rate, number} eklenir",
        refused: "Ücret kaydedilmedi.",
        submit: "Ücreti kaydet",
        submitting: "Kaydediliyor…",
      },
      adjust: {
        title: "İndirim veya alacak",
        kind: "Hangisi",
        discount: "İndirim",
        credit: "Alacak",
        amount: "Tutar",
        reason: "Gerekçe",
        reasonHint: "Kayıtla birlikte saklanır. En az 3 karakter.",
        appliesTo: "Uygulanacağı satır",
        wholeBill: "Hesabın tamamı",
        refused: "Düzeltme kaydedilmedi.",
        submit: "Düzeltmeyi kaydet",
        submitting: "Kaydediliyor…",
      },
      refund: {
        title: "Ödemeyi iade et",
        amount: "Tutar",
        upTo: "En fazla {amount} iade edilebilir.",
        method: "İade yöntemi",
        reason: "Gerekçe",
        refused: "İade kaydedilmedi.",
        submit: "İadeyi kaydet",
        submitting: "Kaydediliyor…",
      },
      split: {
        title: "Hesabı böl",
        heading: "İkinci bir hesap aç",
        label: "Hesabın adı",
        party: "Fatura edilecek",
        taxId: "Vergi numarası (isteğe bağlı)",
        taxIdHint: "Makbuzunda yazdırılır.",
        refused: "İkinci hesap açılmadı.",
        submit: "Hesap aç",
        submitting: "Açılıyor…",
      },
      transfer: {
        title: "Ücreti taşı",
        charge: "Taşınacak ücret",
        target: "Taşınacağı hesap",
        reason: "Gerekçe",
        refused: "Ücret taşınmadı.",
        submit: "Ücreti taşı",
        submitting: "Taşınıyor…",
      },
      undoTransfer: {
        title: "Taşımayı geri al",
        refused: "Taşıma geri alınmadı.",
        submit: "Taşımayı geri al",
        submitting: "Geri alınıyor…",
      },
      switcher: {
        label: "Bu konaklamanın hesapları",
        primary: "Ana hesap",
      },
      lineTypes: {
        tax: "Vergi",
        discount: "İndirim",
        credit: "Alacak",
        refund: "İade",
        transfer_out: "Başka hesaba taşındı",
        transfer_in: "Buraya taşındı",
        reversal: "Ters kayıt",
      },
      receipt: {
        open: "Makbuz",
        title: "Makbuz",
        number: "No.",
        billedTo: "Fatura edilen",
        issued: "Düzenlenme",
        room: "Oda",
        charges: "Ücretler",
        tax: "Vergi",
        discounts: "İndirim ve alacaklar",
        paid: "Ödenen",
        refunded: "İade edilen",
        balance: "Bakiye",
        print: "Yazdır",
      },
      deposit: {
        title: "Güvence bedeli",
        note: "Hasara karşı tutulur. Hesaba uygulanana kadar konaklamanın ödemesi sayılmaz.",
        held: "{amount} tutuluyor",
        none: "Güvence bedeli alınmadı.",
        event: "Ne oldu",
        record: "Güvence hareketi kaydet",
        method: "Yöntem",
        reason: "Gerekçe",
        deductionHint:
          "Kesinti için, karşıladığı hasar gibi bir gerekçe gerekir.",
        refused: "Hareket kaydedilmedi.",
        submit: "Kaydet",
        submitting: "Kaydediliyor…",
        types: {
          captured: "Alındı",
          deducted: "Kesildi",
          refunded: "İade edildi",
          applied_to_folio: "Hesaba uygulandı",
        },
      },
      shift: {
        title: "Kasa vardiyası",
        intro:
          "Vardiyanın başında ve sonunda kasayı sayın. Fark kaydedilir, silinmez.",
        note: "Not",
        openSince: "{time} tarihinden beri açık",
        expectedNow: "Kasada {amount} olmalı",
        expectedHint: "Kasada {amount} olmalı.",
        close: "Vardiyayı kapat",
        closeSubmit: "Vardiyayı kapat",
        closing: "Kapatılıyor…",
        counted: "Sayılan nakit",
        noteHint: "Tutmuyorsa nedenini yazın.",
        none: "Henüz kapatılmış vardiya yok.",
        open: "Vardiya aç",
        openSubmit: "Vardiya aç",
        opening: "Açılıyor…",
        float: "Açılış nakdi",
        floatHint: "Kasada hâlihazırda bulunan nakit.",
        refused: "Vardiya kaydedilmedi.",
        history: "Kapatılan vardiyalar",
        closedAt: "Kapanış",
        expected: "Beklenen",
        variance: "Fark",
      },
      config: {
        title: "Vergiler ve ücret kataloğu",
        hint: "Bu Tesisin uyguladığı vergi kuralları ve resepsiyonun adıyla ücretlendirebileceği kalemler.",
        rules: "Vergi kuralları",
        items: "Ücret kataloğu",
        noRules: "Henüz vergi kuralı yok. Ücretler vergisiz kaydedilir.",
        noItems: "Katalogda henüz kalem yok.",
        name: "Ad",
        code: "Kod",
        codeHint:
          "Harf, rakam ve alt çizgi (2–32 karakter); büyük harfe çevrilir. Sonradan değiştirilemez.",
        rate: "Oran (%)",
        rateHint: "İki ondalığa kadar, örneğin 10 veya 7,5.",
        type: "Vergi türü",
        appliesTo: "Uygulandığı yer",
        category: "Kategori",
        amount: "Varsayılan tutar",
        off: "kapalı",
        edit: "Düzenle",
        addRule: "Vergi kuralı ekle",
        editRule: "Vergi kuralını düzenle",
        addItem: "Kalem ekle",
        editItem: "Kalemi düzenle",
        inclusive: "Fiyata dahil",
        inclusiveHint: "Fiyat bu vergiyi zaten içeriyor.",
        active: "Kullanımda",
        activeHint:
          "Kullanımdan kaldırmak için kapatın. Kaydedilmiş satırlar korunur.",
        save: "Kaydet",
        saving: "Kaydediliyor…",
        refused: "Kaydedilmedi.",
        taxTypes: {
          vat: "KDV",
          accommodation_tax: "Konaklama vergisi",
          city_tax: "Şehir vergisi",
          other: "Diğer",
        },
        appliesToValues: {
          room: "Oda geceleri",
          incidental: "Ek ücretler",
          all: "Her şey",
        },
        categories: {
          minibar: "Minibar",
          laundry: "Çamaşırhane",
          parking: "Otopark",
          extra_bed: "Ek yatak",
          key_card: "Anahtar kart",
          dining: "Yemek",
          other: "Diğer",
        },
      },
      onboarding: {
        title: "Canlıya geçiş listesi",
        hint: "Tesis canlıya geçmeden önce sistemin görebildikleri ve bir kişinin onayladıkları.",
        progress: "{total} adımın {done} tanesi onaylandı",
        detectedYes: "Sistemde bulundu",
        detectedNo: "Henüz bir şey bulunamadı",
        detectedNone: "Bunu yalnızca bir kişi değerlendirebilir",
        signedOff: "{who} tarafından {date} tarihinde onaylandı",
        status: "Durum",
        blocker: "Neyin engellediği",
        evidence: "Kanıt veya not",
        save: "Adımı kaydet",
        saving: "Kaydediliyor…",
        steps: {
          org_identity: "Organizasyon kimliği",
          units_configured: "Odalar ve yataklar",
          staff_and_roles: "Ekip ve roller",
          branding: "Marka",
          rates_and_taxes: "Fiyatlar ve vergiler",
          business_day_cutoff: "İş günü kesim saati",
          data_imported: "Veriler aktarıldı",
          integrations_tested: "Entegrasyonlar denendi",
          go_live_approved: "Canlıya geçiş onayı",
        },
        stepHints: {
          org_identity: "Makbuz ve faturalarda yazan resmî ad.",
          units_configured: "Kiralanabilecek her oda veya yatak tanımlı.",
          staff_and_roles:
            "Sahibi dışında bir kişi, bir rolle giriş yapabiliyor.",
          branding: "Misafirlerin ve ekibin gördüğü renk ve logo.",
          rates_and_taxes:
            "Gecelik fiyatlar ve en az bir vergi kuralı tanımlı.",
          business_day_cutoff: "Günün devrildiği saat bu tesise uygun.",
          data_imported: "Eski sistemdeki kişiler ve rezervasyonlar içeride.",
          integrations_tested:
            "E-posta, ödeme ve diğer bağlantılar bir kez denendi.",
          go_live_approved: "Ancak diğer tüm adımlar onaylandıktan sonra.",
        },
        statuses: {
          not_started: "Başlanmadı",
          in_progress: "Sürüyor",
          blocked: "Engelli",
          completed: "Onaylandı",
        },
        outcome: {
          refused: "Adım kaydedilmedi.",
          prerequisites:
            "Canlıya geçiş onaylanmadan önce diğer tüm adımlar onaylanmış olmalı.",
          blockerRequired: "Neyin engellediğini en az 3 karakterle yazın.",
        },
      },
      invite: {
        action: "Kişileri Portal'a davet et",
        running: "Davet ediliyor…",
        hint: "Bu içe aktarmanın oluşturduğu her kişiye e-postayla bir Portal bağlantısı gönderir.",
        done: "{invited, plural, one {# davet oluşturuldu} other {# davet oluşturuldu}}; {emailed} tanesi e-postayla gönderildi.",
        withoutEmail:
          "{count, plural, one {# kişinin} other {# kişinin}} e-posta adresi yok; bağlantı başka yoldan verilmeli.",
        remaining: "{count} kişi daha davet edilecek. Yeniden basın.",
        refused: "Davetler oluşturulmadı.",
        noAddress: "Bu çalışma alanı için Portal adresi tanımlı değil.",
        none: "Bu içe aktarmanın oluşturduğu herkese ulaşıldı.",
      },
    },
    finance: {
      cancel: "Vazgeç",
      reload: "Yenile",
      tabsLabel: "Gösterilen folyolar",
      tabs: {
        all: "Tümü",
        owing: "Borçlu",
        open: "Açık",
        closed: "Kapalı",
      },
      owingSummary:
        "{count, plural, one {# folyoda} other {# folyoda}} toplam {amount} ödenmemiş tutar var",
      owingSummaryLater:
        "{count, plural, one {# folyoda} other {# folyoda}} toplam {amount} borç var: {now} folyolarda, {later} çıkışta ücretlendirilecek gecelerden",
      showAll: "Tümünü göster",
      overdueNotice:
        "Taksit tarihi geçmiş {count, plural, other {# sakin}}. Toplam borç değil, yalnızca geciken tutar.",
      overdueResident: "Sakin",
      overdueInstalments: "Taksit",
      overdueAmount: "Geciken",
      overdueSince: "En eski vade",
      overdueNameHidden: "Ad gösterilmiyor",
      overdueEmptyTitle: "Geciken taksit yok",
      overdueEmptyDescription: "Vadesi geçmiş taksit bulunmuyor.",
      empty: {
        owingTitle: "Kimsenin borcu yok",
        owingDescription:
          "Hiçbir folyoda bakiye yok ve konaklayan hiçbir misafirin henüz ücretlendirilmemiş gecesi yok. Ödenmiş folyolar Tümü sekmesinde.",
        openTitle: "Açık folyo yok",
        openDescription:
          "Bu tesisteki tüm folyolar kapalı. Tümü sekmesinde görebilirsiniz.",
        closedTitle: "Kapalı folyo yok",
        closedDescription:
          "Misafir çıkış yaptıktan sonra folyosu kapanır. Henüz kapanan olmadı.",
      },
      stayDates: "{from} – {to}",
      stayFrom: "{from} tarihinden",
      billedPlusPending:
        "{billed} işlendi + çıkışta {count, plural, one {# gece} other {# gece}} için {amount}",
      balanceNow: "Folyodaki bakiye",
      lastPosted: "Son işlem {date}",
      nothingPosted: "Henüz bir şey işlenmedi",
      reservationLink: "Rezervasyon {reference}",
      charged: "Ücretlendirilen",
      paid: "Ödenen",
      stillToCharge: "Henüz ücretlendirilmedi",
      pendingNights: "{count, plural, one {# gece} other {# gece}} · {amount}",
      owesAtCheckOut: "Çıkışta borç",
      nightsUnpriced:
        "Bu rezervasyonun fiyatı yok, bu yüzden bu folyoya hiçbir gece ücretlendirilmez. Rezervasyonlar ekranından rezervasyona fiyat ekleyin.",
      nightsUnpricedAsk:
        "Bu rezervasyonun fiyatı yok, bu yüzden bu folyoya hiçbir gece ücretlendirilmez. Fiyat eklemesi için ön büro veya bir yöneticiye başvurun.",
      nightsNoneYet:
        "Henüz hiçbir gece ücretlendirilmedi. Geceler her gün kapatıldığında ve çıkışta bu folyoya ücretlendirilir. Bu tesiste henüz kapatılmış bir gün yok.",
      nightsNoneYetSince:
        "Henüz hiçbir gece ücretlendirilmedi. Geceler her gün kapatıldığında ve çıkışta bu folyoya ücretlendirilir. Son kapatılan gün {closed}.",
      nightsSoFar:
        "Şimdiye kadar {charged} ücretlendirildi. Sonraki geceler her gün kapatıldığında ve çıkışta ücretlendirilir.",
      reversalOf: "{description} ters kaydı",
      reversalReason: "Gerekçe: {reason}",
      correctionsNote:
        "Düzeltme hiçbir satırı silmez. Asıl satır ters kaydedildi olarak işaretli kalır ve ardından ters tutarlı bir satır eklenir.",
      chargeHint: "Bir ücret gerekçesiyle ters kaydedilebilir, silinemez.",
      chargeSummary: "{who}, {unit} folyosuna {amount} ekler.",
      chargeSummaryIncomplete:
        "Neyin ücreti olduğunu ve tutarı yazın; kaydedilecek olan burada görünür.",
      chargeConfirmTitle: "Bu ücret kaydedilsin mi?",
      chargeConfirmEffect:
        "Ücret misafirin borcuna eklenir ve hemen folyoda görünür. Gerekçesiyle ters kaydedilebilir, silinemez.",
      postCharge: "Ücreti kaydet",
      whatCharge: "Ücret ekleme",
      whatPayment: "Ödeme kaydı",
      whatReverse: "Ters kayıt",
      whatClose: "Folyoyu kapatma",
      refusedNext:
        "{what} yapılamadı ve hiçbir şey kaydedilmedi. Folyo kapatılmış ya da satır başka biri tarafından ters kaydedilmiş olabilir. Son durumu görmek için yenileyin.",
      outcome: {
        amountFormat:
          "Bu bir tutar değil. Rakamları ondalık virgülle yazın, örneğin 1.250,00 veya 450,50.",
        amountDecimals:
          "{currency} tutarında en fazla {digits, plural, one {# ondalık basamak} other {# ondalık basamak}} olabilir.",
        amountSize: "Bu tutar çok büyük.",
        amountZero:
          "Tutar sıfırdan büyük olmalı. Para düşmek için bir satırı ters kaydedin.",
        descriptionRequired: "Bunun ne için olduğunu yazın.",
        descriptionTooLong: "Açıklama en fazla 200 karakter olabilir.",
        methodRequired: "Ödemenin nasıl yapıldığını seçin.",
        reasonTooShort:
          "En az 3 karakterlik bir gerekçe yazın. Ters kayıtla birlikte saklanır.",
        reasonTooLong: "Gerekçe en fazla 200 karakter olabilir.",
        overCap: "Bu, alınabilecek tutardan fazla.",
        unavailable: "Bu kalem veya vergi kuralı burada kullanılamıyor.",
        alreadyDone: "Bu zaten yapılmış.",
        hasDependents:
          "Bu satıra bağlı vergi, indirim veya aktarım var. Önce onları ters kaydedin, sonra bu satırı.",
        shiftState:
          "Kapatılacak açık vardiya yok ya da zaten bir vardiya açık.",
        labelRequired: "Hesaba bir ad verin.",
        partyRequired: "Hesabın kime fatura edileceğini yazın.",
        codeFormat:
          "Yalnızca harf, rakam ve alt çizgi kullanın (2–32 karakter).",
        nameRequired: "Bir ad verin.",
        kindRequired: "Türünü seçin.",
      },
      paymentFor: "{who}, {unit} için alınan parayı kaydedin.",
      owesNow: "Bu misafirin şu an {amount} borcu var.",
      owesNowLater:
        "Bu misafirin şu an {amount} borcu var; çıkışta ücretlendirilecek geceler dahil.",
      owesNothing:
        "Bu folyoda şu an borç yok. Buraya kaydedilen her tutar alacak olarak kalır.",
      chooseMethod: "Ödeme yöntemini seçin",
      paymentNote: "Referans veya not (isteğe bağlı)",
      paymentNoteHint: "Makbuz numarası, kart fişi…",
      paymentDefaultDescription: "Ödeme",
      paymentSummary:
        "{who}, {unit} için {method} ile ödenen {amount} kaydedilecek.",
      paymentSummaryIncomplete:
        "Kaydedilecek olanı görmek için tutarı yazın ve yöntemi seçin.",
      paymentRecord:
        "Bu, alınan paranın kaydıdır; karttan çekim yapılmaz. Yanlış ödeme gerekçesiyle ters kaydedilir, silinmez.",
      paymentExtra:
        "Bu, borç olan {owed} tutarından {extra} fazla. Fazlasını folyoda alacak olarak kaydet.",
      reversePaymentTitle: "Bu ödeme ters kaydedilsin mi?",
      reverseChargeTitle: "Bu ücret ters kaydedilsin mi?",
      reversePaymentSummary: "{who}, {unit} için {method} ile ödenen {amount}.",
      reverseChargeSummary:
        "{who} folyosundaki ({unit}) {description} · {amount}.",
      reversePaymentEffect:
        "Ödeme folyoda ters kaydedildi olarak işaretli kalır ve {amount} tutarında bir satır eklenir: bakiye {amount} artar. Geri alınamaz.",
      reverseChargeEffect:
        "Ücret folyoda ters kaydedildi olarak işaretli kalır ve −{amount} tutarında bir satır eklenir: bakiye {amount} azalır. Geri alınamaz.",
      reverseRefundTitle: "Bu iade ters kaydedilsin mi?",
      reverseRefundSummary:
        "{who}, {unit} için {method} ile iade edilen {amount}.",
      reverseRefundEffect:
        "İade folyoda ters kaydedildi olarak işaretli kalır ve −{amount} tutarında bir satır eklenir: bakiye {amount} azalır. Geri alınamaz.",
      closeTitle: "Bu folyo kapatılsın mı?",
      closeSummary: "{who}, {unit}.",
      closeSettled: "Bakiye sıfır.",
      closeOwing: "{amount} hâlâ ödenmemiş ve folyoyu kapatmak bunu kapatmaz.",
      closeCredit: "{amount} folyoda alacak olarak kalır.",
      closeFinal:
        "Satırlar olduğu gibi kalır, daha fazla satır işlenemez ve kapalı bir folyo yeniden açılamaz.",
      paymentHintMissing: "Tutarı girin ve nasıl ödendiğini seçin.",
      paymentHintExtra: "Borçtan fazlasını almak için kutuyu işaretleyin.",
      reverseHintMissing: "Nedenini en az 3 karakterle yazın.",
      lackNote:
        "Rolünüzde olmayanlar: {actions}. Bunu yapabilen bir meslektaşınıza başvurun.",
      lackAddCharge: "ücret ekleme",
      lackReverse: "satır ters kaydı",
      folioNotFound:
        "Bu folyo burada açılamıyor: bu tesiste değil, artık yok ya da rolünüz göremiyor. Liste aşağıda.",
      history: "Geçmiş",
    },

    rooms: "Odalar ve yataklar",
    roomsSubtitle: "Bu tesisteki her oda ve yatak, ve her birinde kim kalıyor.",
    roomsSubtitleWholeRooms: "Bu tesisteki her oda ve her birinde kim kalıyor.",
    noRoomsTitle: "Henüz oda yok",
    noRoomsDescription:
      "Bu tesise henüz oda eklenmemiş. 'Oda ekle' düğmesini kullanarak odaları toplu ekleyebilirsiniz.",
    addRooms: "Oda ekle",
    addingRooms: "Ekleniyor...",
    firstNumber: "İlk oda numarası",
    roomCount: "Oda sayısı",
    capacityPerRoom: "Oda kapasitesi (kişi)",
    building: "Bina (isteğe bağlı)",
    floor: "Kat (isteğe bağlı)",
    buildingColumn: "Bina",
    floorColumn: "Kat",
    floorNumber: "{floor}. kat",
    noFloor: "Katı belirtilmemiş",
    bedsTaken: "{taken}/{beds} yatak dolu",
    sleeps: "{count} kişilik",
    tonightColumn: "Bu gece",
    unitActions: "İşlemler",
    letByTheBed: "Yatak bazında kirala",
    letByTheBedHint:
      "Her yatak A, B, C... olarak ayrı ayrı kiralanabilir birim olur.",
    blockBed: "Yatağı kapat",
    blockingBed: "Kapatılıyor...",
    unblockBed: "Yatağı aç",
    unblockingBed: "Açılıyor...",
    blockReason: "Kapatma nedeni",
    blockReasonHint:
      "Odanın neden kapalı olduğunu belirten en az 3 karakterlik açıklama.",
    blockReasonHintBed:
      "Yatağın neden kapalı olduğunu belirten en az 3 karakterlik açıklama.",
    blockRoom: "Odayı kapat",
    unblockRoom: "Odayı aç",
    manageUnit: "Bildir veya kapat",
    unblockUnit: "Aç",
    blockNotifiesNobody:
      "Kapatmak yalnızca satışa çıkmasını engeller. Bakım talebi değildir; bakım ekibine haber verilmez.",
    unitStateInHouse: "{guest} bu gece bu odada.",
    unitStateReserved: "Bir misafir {date} tarihinde buraya geliyor.",
    unitStateFree: "Bu gece boş.",
    blockOccupied:
      "Odada biri var, bu yüzden kapatılamaz. Önce çıkışını yapın.",
    blockInvalid:
      "Bu kapatma geçerli değil. 3 ile 200 karakter arasında bir neden yazın.",
    blockRefused:
      "Reddedildi. Oda kapatma izniniz olmayabilir ya da oda değişmiş olabilir. Sayfa şimdi güncel durumu gösteriyor.",
    unblockRefused: "Bu oda açılamadı. Sayfa şimdi güncel durumu gösteriyor.",
    reportInsteadOfBlock:
      "Bir şey mi bozuk? Bunun yerine sorun olarak bildirin: bakım ekibi haberdar olur ve aynı adımda odayı hizmet dışı bırakabilirsiniz.",
    statRooms: "Oda",
    statBeds: "Yatak",
    statOccupied: "Dolu",
    statEmpty: "Boş yatak bu gece",
    statBlocked: "Kapalı",
    bedMap: "Yatak haritası",
    bedList: "Yatak listesi",
    freeTonight: "Boş",
    inHouseTonight: "Konaklamada",
    reservedTonight: "Rezervasyonlu",
    statReserved: "Bu gece rezervasyonlu",
    nextArrivalOn: "Sonraki varış {date}",
    outOfOrderBeds: "{count, number} hizmet dışı",
    blockedStatus: "Kapalı",
    roomCalendar: {
      subtitle: "Odalar ve yataklar, iş gününe göre.",
      previous: "Önceki 7 gün",
      next: "Sonraki 7 gün",
      today: "Bugün",
      from: "Başlangıç",
      to: "Bitiş",
      emptyFrom: "Tarih ekle",
      emptyTo: "Tarih ekle",
      pickFrom: "Başlangıç gününü seçin",
      pickTo: "Bitiş gününü seçin",
      chosenDay: "Seçtiğiniz tarih",
      length: "Gösterilen gün",
      lengthOption: "{days, plural, other {# gün}}",
      lengthTerm: "Dönem",
      freeRowTerm: "Ay boyunca boş",
      previousTerm: "Önceki dönem",
      nextTerm: "Sonraki dönem",
      termHint:
        "Bir kaydı taşımak ya da çıkış tarihini değiştirmek için açın. Sürükleme 30 güne kadar çalışır.",
      freeRowTermHint:
        "Ayın her gecesi boş kalan yerler: ayın en dolu gecesindeki boş sayısı. Geceleri tek tek görmek için 30 güne geçin.",
      freeAllMonth:
        "{month}: {of, number} yerin {n, number} tanesi her gece boş",
      bedsPeakLabel:
        "{month}: {of, number} yatağın en çok {n, number} tanesi dolu",
      floorFilter: "Kat",
      allFloors: "Tüm katlar",
      floorOption: "Kat {floor}",
      noFloor: "Katsız",
      noBuilding: "Binasız",
      search: "Ad veya oda ara",
      searchPlaceholder: "Ad veya oda",
      filters: "Filtreler",
      filtersCount: "Filtreler ({count})",
      filtersHint: "Kat, tür, durum ve işaretlerin anlamı",
      showRequested: "Göster: Talep",
      showDeparted: "Göster: Ayrıldı",
      collapseAll: "Tüm yatakları daralt",
      expandAll: "Tüm yatakları göster",
      overlapCount: "{count, plural, other {# çakışma}}",
      bookedWhileBlockedCount:
        "{count, plural, other {# kapalı odada rezervasyon}}",
      legend: "İşaretlerin anlamı",
      requested: "Talep",
      confirmed: "Onaylı",
      inHouse: "Konaklıyor",
      overdue: "Gecikmiş",
      departed: "Ayrıldı",
      overlap: "Çakışma",
      clashes: "Bir rezervasyonla çakışıyor",
      bookedWhileBlocked: "Kapalı odada rezervasyon",
      blocked: "Kapalı",
      outOfService: "Hizmet dışı",
      gridLabel: "Gecelere göre odalar ve yataklar",
      roomColumn: "Oda",
      freeRow: "O gece boş",
      freeRowHint:
        "O gece hiçbir şeyin tutmadığı odalar. O gün çıkacak misafir odasını bırakmış sayılır; gecikmiş misafir yalnızca bu gece kalıyor sayılır.",
      freeOn: "{date}: {of, number} içinden {n, plural, other {# boş}}",
      expand: "{room} yataklarını göster",
      collapse: "{room} yataklarını daralt",
      bedsTakenLabel: "{of, number} yatağın {n, number} tanesi dolu",
      barLabel: "{guest}, {status}, {from} – {to}",
      barLabelOverdue:
        "{guest}, gecikmiş, geliş {from}, planlanan çıkış {to}, bu gece hâlâ odada",
      barOverdueCard: "Gecikmiş · bu geceye kadar odada (planlanan çıkış {to})",
      barLabelLate:
        "{guest}, {status}, henüz gelmedi: {from} tarihinde gelecekti, {to} tarihinde ayrılacak",
      barLabelGone:
        "{guest}, gelmedi: {from} tarihinde gelecekti, geceler {to} tarihinde bitti",
      barLateCard: "Gelmedi · {from} tarihinde gelecekti",
      barGoneCard: "Gelmedi · {from} tarihinde gelecekti, geceler bitti",
      openBooking: "Rezervasyonu Rezervasyonlar sayfasında aç",
      noGuestRecorded: "Kayıtlı misafir yok",
      noEndDate: "Bitiş tarihi yok",
      refreshFailed: "Yenilenemedi. Takvim {time} itibarıyla gösteriliyor.",
      noRoomsTitle: "Henüz oda yok",
      noRoomsDescription:
        "Oda ve yatak eklediğinizde burada günlere göre görünür.",
      goToRooms: "Odalara git",
      noMatchTitle: "Eşleşen oda yok",
      noMatchDescription:
        "Seçilen kat, arama veya filtrelerle eşleşen bir şey yok.",
      clearFilters: "Filtreleri temizle",
      filteredNote:
        "Filtrelendi. Boş ve çakışma sayıları yine tüm odaları kapsar.",
      nothingBooked: "{from} – {to} arasında rezervasyon yok.",
      failedTitle: "Oda takvimi gösterilemedi",
      failedDescription: "Hiçbir şey değiştirilmedi. Birazdan tekrar deneyin.",
      retry: "Tekrar dene",
      loading: "Oda takvimi yükleniyor",
      goneTitle: "Artık takvimde değil",
      goneNote:
        "Bu rezervasyon, açtığınızdan beri iptal edildi, çıkış yaptı ya da bu aralığın dışına çıktı.",
      changedNote: "Bu rezervasyon, açtığınızdan beri değişti.",
      overlapNote:
        "Bu odada bu gecelerin bir kısmını başka bir rezervasyon tutuyor. Misafir gelmeden çözün.",
      clashNote:
        "Bu talep onaylı bir rezervasyonla çakışıyor; bu haliyle onaylanırsa reddedilir.",
      clashStayNote:
        "Bu talep bu gecelerde konaklayan bir misafirle çakışıyor; bu haliyle onaylanırsa reddedilir.",
      clashesStay: "Konaklayan bir misafirle çakışıyor",
      windowFailed:
        "Bu aralık açılamadı. {time} itibarıyla önceki aralık gösteriliyor.",
      blockedNote:
        "Bu oda kullanım dışı ({reason}); serbest bırakılana kadar girişi reddedilir.",
      overdueNote:
        "Hâlâ odada: planlanan çıkış tarihi {date}, {days} gün geçti. Çıkış işlemini Çıkışlar sayfasında yapın ya da çıkış tarihini buradan değiştirin.",
      notArrivedLate: "Gelmedi · {days} gün gecikti",
      lateNote:
        "{date} tarihinde gelmesi bekleniyordu ve giriş yapmadı. Girişler sayfasından giriş yaptırın ya da rezervasyonu Rezervasyonlar sayfasında gelmedi olarak işaretleyin.",
      didNotArriveNote:
        "Bu geceler için kimse giriş yapmadı, bu yüzden oda tutulmuyor. Rezervasyon, gelmedi olarak işaretlenene ya da iptal edilene kadar Rezervasyonlar listesinde kalır.",
      wasDueToArrive: "Planlanan geliş",
      arrives: "Geliş",
      arrived: "Geldi",
      inRoomSince: "Bu odada şu tarihten beri",
      leaves: "Ayrılış",
      wasDue: "Planlanan çıkış",
      daysLate: "{days} gün",
      left: "Ayrıldı",
      booked: "Rezervasyon",
      nightsLabel: "Gece",
      nightsSoFar: "Bu geceye kadar geceler",
      nights: "{count, plural, other {# gece}}",
      stayType: "Kayıt türü",
      reservationCode: "Rezervasyon",
      roomStatus: "Oda durumu",
      roomReadiness: {
        ready: "Hazır",
        awaiting_inspection: "Temiz, kontrol bekliyor",
        dirty: "Kirli",
        occupied: "İçinde misafir var",
      },
      guest: "Misafir",
      resident: "Sakin",
      balance: "Bakiye",
      balanceAsOfCharge: "Son ücrete göre bakiye",
      laterNightsPost: "Sonraki geceler gün kapanışında ya da çıkışta işlenir.",
      laterNightsPostResident:
        "Gecelik ücretlendirilmez: taksitler vade günlerinde, eklenen ücretlerle birlikte işlenir.",
      folioClosed: "Folyo kapalı",
      open: {
        arrivals: "Girişlerde aç",
        departures: "Çıkışlarda aç",
        reservations: "Rezervasyonlarda aç",
      },
      barWord: {
        overlap: "Çakışma",
        bookedWhileBlocked: "Kapalı",
        clashes: "Çakışıyor",
      },
      typeFilter: "Oda türü",
      allTypes: "Tüm türler",
      stateFilter: "Oda durumu",
      allStates: "Tüm durumlar",
      unitState: {
        available: "Müsait",
        occupied: "Dolu",
        blocked: "Kapalı",
        out_of_service: "Hizmet dışı",
      },
      moveHint:
        "Bir rezervasyonu başka bir odaya ya da güne sürükleyerek taşıyın, ucunu çekerek çıkış gününü değiştirin.",
      moveHintTouch:
        "Bir rezervasyona dokunun, ardından odasını ya da tarihlerini değiştirmek için Taşı… düğmesine basın.",
      dragHint:
        "Taşımak için sürükleyin ya da ayrıntılarındaki Taşı… düğmesini kullanın.",
      dragHintTouch:
        "Açmak için dokunun, ardından ayrıntılarındaki Taşı… düğmesini kullanın.",
      resizeHint: "Çıkış gününü değiştirmek için sürükleyin",
      dropBlocked: "Buraya taşınamaz",
      bookHint: "Rezervasyon almak için boş gecelerin üzerinden sürükleyin.",
      moveAndBookHint:
        "Taşımak için rezervasyonu, çıkışı değiştirmek için ucunu, rezervasyon almak için boş geceleri sürükleyin.",
      quickDeparture: "Çıkış {to} (önceden {from}) · toplam {nights}",
      quickMore: "Diğer seçenekler",
      quickSave: "Kaydet",
      moveAction: "Taşı…",
      moveBooking: "Rezervasyonu taşı",
      moveBookingSummary:
        "Hiçbir şey kaydedilmeden önce nereye gideceğine bakın. Oda başka türdeyse fiyat değişir, değilse korunur.",
      confirmMove: "Rezervasyonu taşı",
      moveFrom: "Nereden",
      moveTo: "Nereye",
      cannotMoveTitle: "Bu taşınamaz",
      moveConflict: {
        past: "Giriş bugün ya da daha sonra olmalı.",
        notSellable:
          "{unit} yatak yatak kiralanıyor: yataklarından birini seçin.",
        blocked: "{unit} bu gecelerin bir kısmında kapalı.",
        outOfService: "{unit} bu gecelerin bir kısmında hizmet dışı.",
        booked:
          "{guest} bu gecelerin bir kısmını rezerve etmiş ({from} – {to}). Başka bir oda ya da başka tarihler seçin.",
        occupied:
          "{guest} o odada konaklıyor ({from} – {to}). Başka bir oda seçin.",
        leavesToday:
          "Bugün ayrılmak bir çıkış işlemidir. Yarını ya da daha sonrasını seçin.",
        ended: "Sona ermiş bir konaklama taşınamaz.",
        noBooking: "Rezervasyonu olmayan bir konaklama buradan taşınamaz.",
      },
    },

    todayLayouts: todayLayoutsMessages.tr,
    imports: importsMessages.tr,
    inventory: inventoryMessages.tr,
    procurement: procurementMessages.tr,
    portalDesk: portalDeskMessages.tr,
    brandingPresentation: brandingPresentationMessages.tr,
    featureConfig: featureConfigMessages.tr,
    storefront: storefrontMessages.tr,
    palette: paletteMessages.tr,
    guests: guestsMessages.tr,
    crm: crmMessages.tr,
    distributionScreen: distributionMessages.tr,
    payments: paymentsMessages.tr,
    loyalty: loyaltyMessages.tr,
    resources: resourcesMessages.tr,
    analyticsCrossModule: crossModuleMessages.tr,
    tasks: tasksMessages.tr,
    hrProduction: hrProductionMessages.tr,
    compliance: complianceMessages.tr,
    foodAndBeverage: foodAndBeverageMessages.tr,
    dashboard: {
      greetingMorning: "Günaydın,",
      greetingAfternoon: "İyi günler,",
      greetingEvening: "İyi akşamlar,",
      updated: "Güncellendi {time}",
      stale: "Yenilenemedi · {time} verisi",
      workingDayStill: "Saat {date}; tesis {time} itibarıyla yeni güne geçer.",
      newBooking: "Yeni rezervasyon",
      attentionTitle: "Dikkat gerekiyor",
      nothingNeedsAttention: "Dikkat gerektiren bir şey yok.",
      attentionIncomplete: "Bazı bölümler okunamadı; bu liste eksik olabilir.",
      attentionMore: "{count, plural, one {# tane daha} other {# tane daha}}",
      notReady: "Oda hazır değil",
      notReadyDetail: "Bugün geliş var; oda henüz hazır değil.",
      notReadyDirty: "Bugün geliş var; oda henüz temizlenmedi.",
      notReadyAwaitingInspection:
        "Bugün geliş var; oda temiz, kontrol bekliyor.",
      notReadyOccupied: "Bugün geliş var; odada hâlâ biri var.",
      notReadyOutOfService: "Bugün geliş var; oda kapalı ya da hizmet dışı.",
      blocked: "Giriş yapılamaz",
      blockerNotConfirmed: "Rezervasyon henüz onaylanmadı.",
      blockerUnitBlocked: "Birim satışa kapalı.",
      blockerUnitOutOfService: "Birim hizmet dışı.",
      blockerUnitOccupied: "Birimde hâlâ bir konuk var.",
      overdue: "Gecikmiş çıkış",
      overdueDetail: "{days} gün gecikmiş · {date} tarihinde ayrılacaktı.",
      overdueLabel: "Gecikmiş · {days} gün",
      leavesOwing: "Bakiyeyle ayrılıyor",
      leavesOwingDetail: "Bugün ayrılıyor · bakiye {balance}",
      outOfService: "Hizmet dışı",
      outOfServiceDetail: "Satışa kapalı.",
      openArrivals: "Gelişleri aç",
      openDepartures: "Çıkışları aç",
      openFolio: "Folyoyu aç",
      openBoard: "Panoyu aç",
      openRooms: "Odaları aç",
      urgentRepair: "Acil onarım",
      dueBack: "Dönüşü gecikti",
      dueBackDetail: "{date} tarihinde dönmesi gerekiyordu.",
      requestReference: "MT-{number}",
      openMaintenance: "Bakımı aç",
      daysWaiting: "Kapatılmamış günler",
      daysWaitingCount: "{count} gün kapatılmayı bekliyor",
      daysWaitingDetail:
        "En eskisi {date}. Bir günün geceleri, gün kapatılınca ücretlendirilir.",
      openCloseDay: "Günü kapatmayı aç",
      maintenanceTitle: "Bakım",
      openRequests: "Açık talepler",
      statusNew: "Yeni",
      statusInProgress: "Sürüyor",
      statusWaitingForParts: "Parça bekleniyor",
      roomsOutOfOrder: "Bakımda",
      arrivals: "Gelişler",
      checkedIn: "Giriş yapıldı",
      departures: "Çıkışlar",
      checkedOut: "Çıkış yapıldı",
      leaveOverdue:
        "{count, plural, one {# kişi ayrılmadı, {days} gün gecikmiş} other {# kişi ayrılmadı, en uzun {days} gün gecikmiş}}",
      occupancy: "Doluluk",
      inHouseOf: "Konaklayan · {count} / {of}",
      expectedTonight: "Bu gece beklenen {count} / {of} uygun oda ({value})",
      tonightOverdue:
        "{count, plural, other {# gecikmiş misafir}} çıkış yapana kadar konaklıyor sayılır.",
      ofSeparator: "/",
      noUnits: "Kiralanacak birim yok",
      roomsReadyForArrivals: "Bekleyen gelişe hazır oda",
      roomsNotReadyYet:
        "{count, plural, one {# oda henüz hazır değil} other {# oda henüz hazır değil}}",
      toClean: "Temizlenecek",
      waitingOnGuestsCount:
        "{count, plural, other {# oda daha misafirin çıkmasını bekliyor}}",
      waitingOnGuests: "Misafirin çıkmasını bekleyenler",
      awaitingInspection: "Kontrol bekliyor",
      readyRooms: "Hazır oda",
      arrivalsWaiting: "Oda bekleyen geliş",
      arrivalRooms: "Geliş odaları",
      owedOnDepartures: "Ayrılan ve gecikmiş misafirlerin borcu",
      guests: "{count, plural, one {# misafir} other {# misafir}}",
      openFolios: "Açık folyo",
      openFoliosOwed: "Borç {amount}",
      openFoliosOwedLater: "Borç {amount}; {later} çıkışta eklenecek",
      openFoliosOwedNothing: "Borç yok",
      overdueOwing: "Gecikmiş, bakiyeli",
      movements: "Bugünkü hareket",
      tabArrivals: "Gelişler · {count}",
      tabDepartures: "Çıkışlar · {count}",
      stateReady: "Hazır",
      stateNotReady: "Hazır değil",
      stateBlocked: "Giriş yapılamaz",
      nights: "{count, plural, one {# gece} other {# gece}}",
      openEnded: "Açık uçlu",
      leavesToday: "Bugün",
      allArrivals: "{count, plural, one {Gelişi aç} other {# gelişin tümü}}",
      allDepartures: "{count, plural, one {Çıkışı aç} other {# çıkışın tümü}}",
      noArrivalsTitle: "Bugün kimse gelmiyor",
      noArrivalsDescription:
        "Gelecek rezervasyonlar ve yenileri Rezervasyonlar ekranında.",
      noDeparturesTitle: "Bugün kimse ayrılmıyor",
      noDeparturesDescription: "Konaklayanların tümü Çıkışlar ekranında.",
      openReservations: "Rezervasyonları aç",
      cleanFirst: "Önce bunları temizleyin",
      roomCount: "{count, plural, one {# oda} other {# oda}}",
      priorityArrival: "Bugün geliş",
      priorityInspect: "Geliş · kontrol",
      priorityLeaving: "Bugün boşalıyor",
      priorityQueue: "Sırada",
      floor: "{floor}. kat",
      noFloor: "Katsız",
      nothingToClean: "Temizlenecek oda yok.",
      rooms: "Odalar",
      ready: "Hazır",
      awaiting: "Temiz, kontrol bekliyor",
      dirty: "Kirli",
      roomsByFloor: "Katlara göre hazır odalar",
      roomsEmptyOnly:
        "Kirli ve kontrol bekleyen sayıları yalnızca boş odaları sayar.",
      floorReady: "{count} / {of}",
      owing: "Bakiyesiyle ayrılanlar",
      largestBalances: "En çok borcu olan açık folyolar",
      allFolios: "Tüm folyolar",
      noBalances: "Açık folyolarda borç yok.",
      noOwingTitle: "Bakiyeyle ayrılan yok",
      noOwingDescription:
        "Bugün ya da daha önce ayrılması gerekenlerin bakiyesi kapalı.",
      sectionUnavailable: "Bu bölüm okunamadı",
      sectionUnavailableDescription:
        "Diğer bölümler güncel. Yeniden deneyin ya da ekranı açın.",
      retry: "Yeniden dene",
      nothingForRole:
        "Bu tesiste rolünüz için burada gösterilecek bir şey henüz yok.",
      filterArrivalsToCome:
        "{count, plural, one {# geliş bekleniyor} other {# geliş bekleniyor}}",
      filterOwing:
        "{count, plural, one {# misafir bakiyeyle ayrılıyor} other {# misafir bakiyeyle ayrılıyor}}",
      filterOverdueOwing:
        "{count, plural, one {# gecikmiş çıkış, bakiyeli} other {# gecikmiş çıkış, bakiyeli}}",
      filterInService:
        "{count, plural, one {# hizmetteki oda} other {# hizmetteki oda}}",
      filterReady: "{count, plural, one {# hazır oda} other {# hazır oda}}",
      filterAwaitingInspection:
        "{count, plural, one {# temiz oda, kontrol bekliyor} other {# temiz oda, kontrol bekliyor}}",
      filterDirty: "{count, plural, one {# kirli oda} other {# kirli oda}}",
      filterOutOfService:
        "{count, plural, one {# hizmet dışı oda} other {# hizmet dışı oda}}",
      filterForArrival:
        "{count, plural, one {Gelenin beklediği # oda} other {Gelenlerin beklediği # oda}}",
      filterCleanFirst:
        "{count, plural, one {Önce temizlenecek # oda} other {Önce temizlenecek # oda}}",
      filterFloor:
        "{count, plural, one {{floor}. katta # oda} other {{floor}. katta # oda}}",
      filterNoFloor: "{count, plural, one {Katsız # oda} other {Katsız # oda}}",
      filterOpenFolios:
        "{count, plural, one {# açık folyo} other {# açık folyo}}",
      filterFreeFemale:
        "Yalnızca kadınlara ayrılan odalarda bu gece {count, number} boş yer",
      filterFreeMale:
        "Yalnızca erkeklere ayrılan odalarda bu gece {count, number} boş yer",
      filterFreeAnyone: "Herkese açık odalarda bu gece {count, number} boş yer",
      emptyBedsTitle:
        "{unit, select, bed {Bu gece boş yatak} other {Bu gece boş oda}}",
      emptyBedsHint:
        "Odanın kimi kabul ettiğine göre. Her sayı o odaları haritada açar.",
      emptyBedsAllBlocks: "Tüm bloklar",
      filterFreeInBlock:
        "{block} içinde {admits, select, female {yalnızca kadınlara ayrılan} male {yalnızca erkeklere ayrılan} other {herkese açık}} odalarda bu gece {count, number} boş yer",
      filterBlock: "{block}: {count, plural, other {# oda}}",
      openWorkTitle: "Talepler ve bakım",
      openWorkHint:
        "Hâlâ biri tarafından beklenenler. Her sayı kendi listesini açar.",
      openWorkRequests: "Talep",
      openWorkMaintenance: "Bakım",
      openWorkRequestsLink: "{count, plural, other {# açık talep}}",
      openWorkMaintenanceLink: "{count, plural, other {# açık bakım talebi}}",
      openWorkOutOfOrderLink:
        "{count, plural, other {# oda ya da yatak bakımda}}",
      openWorkUrgent: "{count, plural, other {# acil}}",
      overdueTitle: "Geciken taksitler",
      overdueHint: "Taksit tarihi geçmiş sakinler. Rakam onları açar.",
      overdueResidents: "{count, plural, other {sakin gecikmiş}}",
      overdueSummary:
        "{instalments, plural, other {# taksit}} · {amount} gecikmiş",
      overdueLink: "Taksidi geciken {count, plural, other {# sakin}}, {amount}",
      rollCallTitle: "Bu geceki yoklama",
      rollCallHint:
        "{count, plural, other {# sakin}} konaklıyor. Her rakam yoklamayı açar.",
      rollCallLink: "{label}: {count, number}",
      filterShowAll: "Tümünü göster",
      filterReadyCount: "{count, plural, one {# hazır} other {# hazır}}",
      roomOccupiedNoMark: "İçinde misafir var; ayrılınca temizlenir.",
      activityTitle: "Son hareketler",
      activityEmpty: "Dünden bu yana kayıt yok.",
      openAuditLog: "Denetim kaydını aç",
      chargesTitle: "Bugünkü ücretler",
      chargesNote: "Bugün işlenen ücretler, iadeler düşülmüş",
      openFinance: "Finansı aç",
      bookedTitle: "Önümüzdeki doluluk",
      bookedNote: "Rezervasyonlar ve konaklamalar; tahmin değil",
      bookedColNight: "Gece",
      bookedColUnits: "Tutulan birim",
      bookedColShare: "Doluluk",
      bookedOf: "{count} / {of}",
      openCalendar: "Oda takvimini aç",
      stripTitle: "Tesisleriniz",
      stripAttention:
        "{count, plural, =0 {Dikkat gerektiren bir şey yok} one {# şey dikkat gerektiriyor} other {# şey dikkat gerektiriyor}}",
      stripUnread: "Okunamadı",
      stripPartial: "bazı bölümler okunamadı",
      allRoomsToClean:
        "{count, plural, one {Temizlenecek odayı aç} other {Temizlenecek # odanın tümü}}",
      allOpenFolios:
        "{count, plural, one {Açık folyoyu aç} other {# açık folyonun tümü}}",
      allOwing:
        "{count, plural, one {Bakiyeyle ayrılan misafiri aç} other {Bakiyeyle ayrılan # misafirin tümü}}",
    },
    rates: {
      title: "Gecelik fiyatlar",
      hint: "Bir gecenin, konaklanan birimin türüne göre fiyatı. Bir rezervasyon, alındığı andaki fiyatı korur.",
      perNight: "gecelik",
      units:
        "{count, plural, =0 {Bu tesiste henüz yok} one {# birim} other {# birim}}",
      noPrice: "Fiyat yok",
      unpricedHint:
        "Bu türdeki rezervasyonlar fiyatsız alınır ve geceleri ücretlendirilmez.",
      unpricedCount: "{count, plural, one {# fiyatsız} other {# fiyatsız}}",
      noUnitsHint:
        "Burada henüz yok. Şimdi girilen fiyat, eklediğiniz ilk birimden itibaren geçerli olur.",
      stale:
        "{currency} olarak girildi. Tesis artık {property} kullanıyor; bu fiyat yeniden kaydedilene kadar hiçbir rezervasyona uygulanmaz.",
      invalid: "Bu, {currency} cinsinden geçerli bir fiyat değil.",
      priceFor: "{type} için gecelik fiyat",
      bedInRoom:
        "{count, plural, =1 {Tek kişilik odada yatak} other {# yataklı odada yatak}}",
      beds: "{count, plural, =0 {Bu tesiste henüz yok} one {# yatak} other {# yatak}}",
      bedAnyRoomHint:
        "Aşağıda kendi fiyatı olmayan her oda büyüklüğü için geçerlidir.",
      sizeFallbackHint:
        "Kendi fiyatı yok: bu yataklar yukarıdaki yatak fiyatını alır.",
    },
    configuration: {
      subtitle: "{property} ve organizasyonu için ayarlar",
      sections: "Bu sayfada",
      organizationTitle: "Organizasyon",
      organizationHint:
        "Ekibinizin gördüğü ad. Organizasyonunuzun tüm tesisleri için geçerlidir.",
      organizationName: "Organizasyon adı",
      organizationNeedsReach:
        "Bu, tüm tesisler için geçerlidir; bu yüzden yalnızca Sahip veya tüm tesislere erişimi olan bir rol değiştirebilir.",
      propertyTitle: "Tesis",
      propertyHint: "Bu tesisin adı ve hesap tuttuğu para birimi.",
      propertyName: "Tesis adı",
      currency: "Para birimi",
      currencyFixed:
        "Burada bir folyo açıldığından ya da fiyatlı bir rezervasyon alındığından beri sabit; değiştirilemez. Her folyo ve rezervasyon, yapıldığı para birimini korur; başka bir para birimi için ayrı bir tesis gerekir.",
      currencyChoice:
        "İşlem yapmadan önce seçin. Burada bir folyo açıldığında ya da fiyatlı bir rezervasyon alındığında para birimi kalıcı olarak sabitlenir ve her folyo ve rezervasyon yapıldığı para birimini korur.",
      searchCurrency: "Para birimi ara",
      noCurrency: "Eşleşen para birimi yok.",
      timeTitle: "Saat ve iş günü",
      timeHint:
        "Bu tesisin hangi saate göre çalıştığı ve gününün ne zaman değiştiği. Bitiş saatinden önceki her şey hâlâ dünün sayılır: gelişler, çıkışlar, günün kapatılması ve gecelik oda ücreti buna uyar.",
      timezone: "Saat dilimi",
      searchTimezone: "Saat dilimi ara",
      noTimezone: "Eşleşen saat dilimi yok.",
      cutoff: "Bugün şu saatte değişir",
      businessDateNow: "Şu anki iş günü",
      businessDateAfter: "Kaydettikten sonra",
      businessDateForward: "Bugün {date} tarihine ilerler.",
      businessDateBack:
        "Bugün {date} tarihine geri döner. Kaydettikten sonra girişleri ve çıkışları kontrol edin.",
      modelTitle: "Tesis nasıl çalışıyor",
      modelHint:
        "Ekranların neyle başladığını ve nelere ne dendiğini belirler. Hiçbir kuralı ve kaydı değiştirmez; istediğiniz zaman geri dönebilirsiniz.",
      operatingModels: { hotel: "Otel", dormitory: "Öğrenci yurdu" },
      operatingModelHints: {
        hotel:
          "Gecelik misafirler. Rezervasyonlar misafir konaklaması olarak başlar.",
        dormitory:
          "Dönemlik öğrenciler. Ekranlar Öğrenci ve Kayıt der; yeni kayıtlar sakin konaklaması olarak başlar.",
      },
      housekeepingTitle: "Kat hizmetleri",
      modulesTitle: "Bu tesiste açık olanlar",
      modulesHint: "Ekibinizin bu tesiste kullanabildikleri.",
      modulesCount:
        "{count, plural, one {# ekran kullanımda} other {# ekran kullanımda}}",
      elsewhereTitle: "Kendi ekranlarında yönetilenler",
      elsewhereHint: "Bu ayarların her birinin tek bir yeri var.",
      roomsHint: "Oda ve yatak ekleyin, bir birimi gerekçesiyle kapatın.",
      peopleHint:
        "Personel davet edin, rollerini ve erişecekleri tesisleri seçin.",
      save: "Değişiklikleri kaydet",
      discard: "Vazgeç",
      saveForProperty: "Bu tesis için kaydet",
      saveForOrganization: "Tüm tesisler için kaydet",
      discardChanges: "Değişiklikleri at",
      draftNote: "Henüz kaydedilmedi.",
      confirmOrgTitle: "Organizasyon varsayılanı değiştirilsin mi?",
      orgChangeLine:
        "{setting} için Organizasyon varsayılanı “{from}” iken “{to}” olur.",
      reachFollowing:
        "{count, plural, =0 {Varsayılanı izleyen tesis yok; hiçbiri değişmez.} other {Varsayılanı izleyen # tesis değişecek.}}",
      reachKeeping:
        "{count, plural, other {Kendi yanıtı olan # tesis değişmez: {names}.}}",
      reachMore: "{names} ve {count} tesis daha",
      confirmOrgChange: "Varsayılanı değiştir",
      keepEditing: "Düzenlemeye devam et",
      saving: "Kaydediliyor…",
      saved: "Kaydedildi",
      unchanged: "Kaydedilecek bir değişiklik yok.",
      refused: "Bu ayarlar değiştirilemedi. Şu an gördüğünüz, geçerli olandır.",
      stale:
        "Biri bu ayarları az önce kaydetti. Şimdi onun kaydettiğini görüyorsunuz; gerekiyorsa değişikliğinizi yeniden yapın.",
      currencyFixedRefused:
        "Siz düzenlerken bu tesiste bir folyo açıldı ya da fiyatlı bir rezervasyon alındı; para birimi artık sabit.",
      closedDay:
        "Bu değişiklik bugünü zaten kapatılmış bir iş gününe çevirirdi. Başka bir bitiş saati ya da saat dilimi seçin.",
      invalid: "Değerleri kontrol edip yeniden deneyin.",
      invalidName: "Ad 2 ile 120 karakter arasında olmalı.",
      invalidTimezone: "Listeden bir saat dilimi seçin.",
      invalidCurrency: "Listeden bir para birimi seçin.",
      invalidCutoff: "03:00 ile 11:45 arasında bir saat seçin.",
      invalidOperatingModel: "Otel ya da öğrenci yurdu seçin.",
      readOnly:
        "Bu ayarları görebilirsiniz. Değiştirmek için rolünüzün “{permission}” yetkisi gerekir.",
      fields: {
        name: "Ad",
        timezone: "Saat dilimi",
        currency: "Para birimi",
        businessDateCutoff: "İş gününün bitişi",
        operatingModel: "Çalışma şekli",
      },
    },
    integrations: {
      subtitle:
        "{organization} olaylarını nereye gönderiyor ve nelerin ulaşmadığı.",
      endpointsCount: "Uç nokta",
      deliveringCount: "İleten uç nokta",
      failingCount: "Hata veren uç nokta",
      openFailuresCount: "Ulaşmayan gönderim",
      endpointsTitle: "Webhook uç noktaları",
      endpointsDescription:
        "Ranza seçtiğiniz olayları, gerçekleştikçe imzalayarak bu adreslere gönderir.",
      noEndpointsTitle: "Henüz webhook uç noktası yok",
      noEndpointsDescription:
        "Bir HTTPS adresi ekleyin ve ona gönderilecek olayları seçin. Her gönderim imzalanır; her birine ne olduğu burada görünür.",
      noEndpointsReadOnly: "Bu kuruluş için kayıtlı webhook uç noktası yok.",
      readOnly:
        "Bu uç noktaları görebilirsiniz. Eklemek, düzenlemek, sırrını yenilemek, denemek ve kaldırmak için tüm kuruluşa erişimle birlikte integrations.manage yetkisi gerekir.",
      addEndpoint: "Uç nokta ekle",
      addTitle: "Webhook uç noktası ekle",
      addDescription:
        "Ranza seçtiğiniz her olayı bu adrese imzalı JSON olarak gönderecek.",
      nameLabel: "Ad",
      namePlaceholder: "Kanal yöneticisi",
      urlLabel: "HTTPS adresi",
      urlPlaceholder: "https://example.com/ranza/webhooks",
      urlHint:
        "https:// ile başlamalıdır. Özel ağlardaki ve bu makinedeki adresler reddedilir.",
      eventsLabel: "Gönderilecek olaylar",
      events: {
        reservation_created: "Rezervasyon alınır",
        reservation_cancelled: "Rezervasyon iptal edilir",
        reservation_no_show: "Misafir gelmez",
        stay_checked_in: "Misafir giriş yapar",
        stay_checked_out: "Misafir çıkış yapar",
        folio_line_posted: "Folyoya masraf veya ödeme işlenir",
      },
      register: "Uç nokta ekle",
      registering: "Ekleniyor...",
      secretTitle: "İmza anahtarı",
      secretWarning:
        "Bu anahtarı şimdi kopyalayın. Yalnızca bir kez gösterilir ve bir daha okunamaz. Kaybederseniz uç noktayı kaldırıp yeniden ekleyin.",
      secretUse:
        "Her gönderim X-Ranza-Timestamp ve X-Ranza-Signature başlıklarını taşır. İmza, sha256= ifadesinin ardından zaman damgası, bir nokta ve ham istek gövdesinin bu anahtarla hesaplanan HMAC-SHA256 değeridir.",
      secretCopy: "Anahtarı kopyala",
      secretCopied: "Kopyalandı",
      secretDone: "Kaydettim",
      endpointHeading: "Olaylar nereye gitsin?",
      endpointHintMissing:
        "Bir ad yazın, HTTPS adresi girin ve en az bir olay seçin.",
      operationHeading: "Ulaşmayan bir gönderim",
      retryAllHeading: "Durmuş tüm gönderimler",
      invalid: {
        name: {
          empty: "Uç noktaya bir ad verin.",
          too_long: "Ad 80 karakteri geçmemeli.",
        },
        url: {
          invalid: "Bu bir adres değil.",
          too_long: "Adres 2.048 karakteri geçmemeli.",
          not_https: "Adres https:// ile başlamalıdır.",
          has_credentials: "Adres kullanıcı adı veya parola içermemelidir.",
          blocked_host:
            "Bu adres özel bir ağda veya bu makinede; Ranza oraya göndermez.",
        },
        events: {
          none: "En az bir olay seçin.",
          unknown: "Bu olaylardan biri gönderilemez.",
        },
      },
      refused: {
        not_permitted:
          "Bunu burada yapamazsınız. Tüm kuruluşa erişimle birlikte integrations.manage yetkisi gerekir.",
        duplicate_url: "Bu adreste zaten bir uç nokta var.",
        too_many_endpoints: "Bir kuruluşun en fazla on uç noktası olabilir.",
        test_in_flight: "Bu uç noktaya zaten bir deneme olayı gidiyor.",
        unavailable: "Bu zaten kapatılmış ya da uç noktası kaldırılmış.",
        reason_required: "Nedenini en az 3 karakterle yazın.",
      },
      failed: "Bu işlem yapılamadı ve bildirildi. Tekrar deneyin.",
      health: {
        delivering: "İletiyor",
        failing: "Hata veriyor",
        unused: "Henüz gönderim yok",
      },
      lastDelivered: "Son ulaşan",
      neverDelivered: "Henüz hiçbir şey ulaşmadı",
      queued: "Sırada",
      openFailures: "Açık hata",
      showFailuresOf: "{name} uç noktasının açık hatalarını göster",
      narrowedToEndpoint:
        "Yalnızca {name} uç noktasının hataları gösteriliyor: {count}.",
      narrowedToUnknownEndpoint:
        "Yalnızca seçilen uç noktanın hataları gösteriliyor: {count}.",
      allEndpoints: "Tüm uç noktalar",
      sends: "Gönderir",
      sendTest: "Deneme olayı gönder",
      testEvent: "Deneme olayı",
      sendingTest: "Sıraya alınıyor...",
      testQueued:
        "Deneme olayı sıraya alındı. Birkaç saniye içinde gönderilir; sonuç burada görünür.",
      remove: "Kaldır",
      removing: "Kaldırılıyor...",
      removeTitle: "Bu uç nokta kaldırılsın mı?",
      removeDescription:
        "{name} artık olay almaz ve yoldaki gönderimler iptal edilir. Geçmişi kalır.",
      removeConfirm: "Uç noktayı kaldır",
      dismiss: "Şimdi değil",
      failedOperationsTitle: "Ulaşmayan gönderimler",
      failedOperationsDescription:
        "Başarısız bir gönderim 1 dakika, 5 dakika, 30 dakika, 2 saat ve 12 saat sonra yeniden denenir, sonra durur. Yeniden dene onu hemen tekrar gönderir.",
      noFailedOperations: "Bu tesiste hiçbir şey başarısız olmadı.",
      columns: {
        endpoint: "Uç nokta",
        whatHappened: "Ne oldu",
        attempts: "Deneme",
        nextAttempt: "Sonraki deneme",
        actions: "İşlemler",
        closed: "Kapatıldı",
        reason: "Neden",
      },
      lastAttemptAt: "Son: {when}",
      operationStatuses: {
        failed: "Durdu",
        retrying: "Deneniyor",
        resolved: "Çözüldü",
        cancelled: "İptal edildi",
      },
      dueNow: "Şimdi",
      noMoreAttempts: "Başka deneme yok",
      failures: {
        http_error: "Alıcı hata ile yanıt verdi",
        timeout: "Alıcı 10 saniyede yanıt vermedi",
        connection_failed: "Alıcıya bağlanılamadı",
        tls_failed: "Alıcının sertifikası kabul edilmedi",
        blocked_address: "Adres özel bir ağa veya bu makineye çıkıyor",
        invalid_target: "Bu adrese gönderilemez",
        redirect_refused: "Alıcı yönlendirdi; yönlendirmeler izlenmez",
        secret_unreadable:
          "Kayıtlı imza sırrı okunamadı; bu yüzden gönderilmedi",
        source_mismatch:
          "Olay, adını verdiği kayıtla uyuşmadı; bu yüzden gönderilmedi",
      },
      httpStatus: "HTTP {code}",
      receiverSaid: "Yanıtı: {excerpt}",
      retry: "Yeniden dene",
      retrying: "Deneniyor...",
      cancelOperation: "Denemeyi bırak",
      resolveOperation: "Çözüldü olarak işaretle",
      reasonLabel: "Neden",
      reasonPlaceholder: "Ne olduğunu birkaç sözcükle yazın",
      reasonHint: "En az 3 karakter. Adınızla birlikte kaydedilir.",
      reasonInvalid: {
        reason_too_short: "Nedenini en az 3 karakterle yazın.",
        reason_too_long: "Neden 500 karakteri geçmemeli.",
      },
      cancelTitle: "Bu gönderimin denenmesi bırakılsın mı?",
      cancelDescription:
        "Başka deneme yapılmaz. Olay bu uç noktaya gönderilmez.",
      cancelConfirm: "Denemeyi bırak",
      resolveTitle: "Bu hata çözüldü olarak işaretlensin mi?",
      resolveDescription:
        "Gönderim başarısız kalır. Başka bir yolla halledildiğini kaydediyorsunuz.",
      resolveConfirm: "Çözüldü olarak işaretle",
      failureAdvice: {
        http_error:
          "Alıcının günlüklerinde reddetme nedenine bakın, sonra Yeniden dene.",
        timeout:
          "Alıcı yavaş ya da kapalı. Otomatik yeniden denenir; Yeniden dene şimdi dener.",
        connection_failed: "Alıcıya internetten ulaşılabildiğini kontrol edin.",
        tls_failed: "Alıcının HTTPS sertifikasını düzeltin ya da yenileyin.",
        blocked_address:
          "Bu uç noktayı kaldırın ve herkese açık bir adresle yenisini ekleyin.",
        invalid_target:
          "Bu uç noktayı kaldırın ve geçerli bir https:// adresiyle yenisini ekleyin.",
        redirect_refused: "Yönlendirdiği adresi kaydedin.",
        secret_unreadable:
          "Webhook şifreleme anahtarını denetleyin ve Yeniden dene; olmazsa uç noktayı kaldırıp yenisini ekleyin.",
        source_mismatch:
          "Yeniden denenecek bir şey yok. İnceledikten sonra çözüldü olarak işaretleyin.",
      },
      othersNotAvailable:
        "Bugün kullanılabilen tek entegrasyon webhook'tur. Kanal yöneticileri, KBS bildirimi, e-fatura ve ödeme sağlayıcıları henüz kullanılamıyor.",
      addressPartHidden: "Bu adresin bir kısmı sizden gizlidir.",
      overdue:
        "{count, plural, one {# gönderim 5 dakikadan uzun süredir gönderilmeyi bekliyor. Bu sürerse gönderim durmuş olabilir.} other {# gönderim 5 dakikadan uzun süredir gönderilmeyi bekliyor. Bu sürerse gönderim durmuş olabilir.}}",
      technicalDetails: "Teknik ayrıntılar",
      closedFailuresTitle: "Kapatılan hatalar",
      closedFailuresDescription:
        "Sonunda ulaşan, bir kişi tarafından durdurulan ya da çözüldü işaretlenen hatalar. En yenisi üstte.",
      noClosedFailures: "Bu tesiste henüz kapatılmış hata yok.",
      tabOpen: "Açık ({count})",
      tabClosed: "Kapatılan",
      failuresViewLabel: "Hangi hatalar",
      pagesLabel: "Sayfalar",
      showing: "{from}–{to} / {total}",
      newer: "Daha yeni",
      older: "Daha eski",
      closedByRanza: "Otomatik",
      closedByYou: "Siz",
      closedByColleague: "Bir çalışma arkadaşı",
      closedReasonDelivered: "Gönderim ulaştı.",
      closedReasonEndpointRemoved: "Uç nokta kaldırıldı.",
      retryAll: "Durananların hepsini yeniden dene",
      retryAllTitle: "Durmuş tüm gönderimler yeniden gönderilsin mi?",
      retryAllDescription:
        "Bu tesiste durmuş her gönderim şimdi yeniden denenir. Yeniden başarısız olanlar olağan takvimi izler. Kaydıyla uyuşmadığı için gönderilmeyen olaylara dokunulmaz. Her yeniden deneme adınızla kaydedilir.",
      retryAllConfirm: "Hepsini yeniden dene",
      retriedAll:
        "{count, plural, one {# durmuş gönderim yeniden gönderildi.} other {# durmuş gönderim yeniden gönderildi.}}",
      apiKeys: apiKeysMessages.tr,
      endpointEdit: endpointEditMessages.tr,
      notificationQueue: notificationQueueMessages.tr,
    },
    branding: {
      subtitle: "{organization} misafirlerine nasıl görünüyor",
      colorTitle: "Marka rengi",
      colorHint:
        "Misafir portalındaki birincil düğmeler, bağlantılar, etkin menü öğesi ve üst çubuk bu renkle çizilir. Başarı, uyarı ve hata renkleri değişmez.",
      colorLabel: "Renk (#rrggbb)",
      colorPicker: "Rengi seç",
      colorEmpty: "Renk seçilmedi: Ranza'nın kendi teması kullanılır.",
      defaultTheme: "Varsayılan tema",
      colorInvalid: "Rengi #0f5132 gibi, # ile ve altı hanede yazın.",
      colorReadable:
        "Düğmeler ve dolgulu alanlar bu rengi {foreground} yazıyla kullanır.",
      colorTextSame: "Bağlantılar ve yazılar rengin kendisini kullanır.",
      colorTextDarker:
        "Bağlantılar ve yazılar, beyaz zeminde okunabilsin diye biraz daha koyu bir tonu ({shade}) kullanır.",
      colorDetails: "Karşıtlık ayrıntıları",
      colorDetailsFill:
        "Dolgulu alanlardaki yazı {foreground}, karşıtlık {ratio} : 1.",
      colorDetailsText: "Beyaz zeminde bağlantı ve yazı: {ratio} : 1.",
      swatchFill: "Düğmeler ve dolgular",
      swatchText: "Bağlantılar ve yazı",
      foreground: { white: "beyaz", black: "siyah" },
      logoTitle: "Logo",
      logoHint:
        "PNG, JPEG veya WebP; en fazla 512 KB, en az 128 piksel yüksekliğinde. SVG kabul edilmez, çünkü kod taşıyabilir.",
      logoLabel: "Logo dosyası",
      logoChoose: "Dosya seç",
      logoChange: "Başka dosya seç",
      logoNoFile: "Dosya seçilmedi",
      logoReading: "Görsel denetleniyor…",
      logoFacts: "{name}, {width} × {height} piksel, {size}",
      logoUsable: "Bu görsel kullanılabilir.",
      logoBlocksSave:
        "Kaydetmek için başka bir logo seçin veya seçtiğiniz dosyadan vazgeçin.",
      logoChosenErrors: {
        too_large: "Bu dosya {size}; logo en fazla {maximum} olabilir.",
        too_small:
          "Bu görsel {height} piksel yüksekliğinde; logo en az {minimum} piksel yüksekliğinde olmalı.",
        dimensions_too_large:
          "Bu görsel {width} × {height} piksel; hiçbir kenarı {maximum} pikseli geçemez.",
      },
      logoCurrent: "Geçerli logo",
      logoNone: "Logo yok: Ranza'nın işareti gösterilir.",
      logoRemove: "Logoyu kaldır",
      logoKeep: "Logoyu koru",
      logoWillBeRemoved: "Kaydettiğinizde logo kaldırılacak.",
      logoErrors: {
        empty: "Dosya boş.",
        too_large: "Dosya 512 KB'tan büyük.",
        svg: "SVG kabul edilmez, çünkü kod taşıyabilir. PNG, JPEG veya WebP kullanın.",
        unsupported_type:
          "Bu bir PNG, JPEG veya WebP görseli değil. Dosya adı değil, içeriği denetlenir.",
        corrupt: "Görsel okunamadı. Dosya bozuk olabilir.",
        too_small: "Görsel en az 128 piksel yüksekliğinde olmalı.",
        dimensions_too_large:
          "Görselin genişliği ve yüksekliği 4096 pikseli geçemez.",
      },
      previewTitle: "Önizleme",
      previewHint: "Misafir portalı misafirlerinize böyle görünür.",
      previewStay: "Konaklamam",
      previewWhere:
        "Renginiz yan menüyü ve düğmeleri boyar, logonuz üst çubukta durur. Yan menünün başındaki işaret Ranza'nın kalır. Misafirler değişikliği portalı bir sonraki açışlarında görür; portalın giriş sayfası Ranza'nın kalır.",
      previewButton: "Birincil düğme",
      previewLink: "Bir bağlantı",
      save: "Kaydet",
      discard: "Vazgeç",
      saving: "Kaydediliyor…",
      saved: "Kaydedildi. Misafirler sayfayı bir sonraki açışlarında görür.",
      reset: "Varsayılana döndür",
      resetDone: "Varsayılan tema geri geldi.",
      resetTitle: "Ranza temasına dönülsün mü?",
      resetConsequence:
        "Tüm tesislerdeki misafirler, portalı bir sonraki açışlarında Ranza'nın işaretini ve yeşil temasını görür.",
      resetLogoLine:
        "Kayıtlı logo kaldırılır; yeniden kullanmak için tekrar yüklemeniz gerekir.",
      resetColorLine: "Kayıtlı renk {color} kaldırılır.",
      resetConfirm: "Markayı sıfırla",
      resetKeep: "Markayı koru",
      resetDraftLine: "Kaydedilmemiş değişiklikler de silinir.",
      refused:
        "Bu değişiklik yapılamadı. Yetkiniz değişmiş olabilir; sayfayı yenileyin.",
      error: "Bir şeyler ters gitti. Yeniden deneyin.",
      needsReachTitle: "Markayı yalnızca tüm tesislere erişen biri değiştirir",
      needsReach:
        "Marka bütün Organizasyonun markasıdır. Değiştirmek, yetkiye ek olarak tüm tesislere erişimi gerektirir.",
      failedTitle: "Marka ekranı açılamadı",
      failedDescription:
        "Marka okunamadı. Yeniden deneyin; sürerse destek ekibine bildirin.",
      retry: "Yeniden dene",
    },
    dataExport: {
      tabs: {
        exports: "Geçmiş",
        schedules: "Zamanlamalar",
        newExport: "Dışa aktarma iste",
        newSchedule: "Yeni zamanlama",
      },
      unavailable:
        "Bu dosya artık mevcut değil. Dosyalar {days} gün saklanır ve indirmek için rolünüzün içindeki verileri hâlâ kapsaması gerekir. Hâlâ gerekiyorsa yeniden isteyin.",
      exportsTitle: "Son dışa aktarmalar",
      exportsDescription:
        "{organization} için son 50 talep, en yenisi başta. Hazır bir dosya {days} gün boyunca indirilebilir.",
      noExports: "{organization} için henüz bir şey dışa aktarılmadı.",
      noExportsAction: "Dışa aktarma iste",
      noExportsDescription:
        "Bir tane isteyin; hazırlanırken burada görünür, sonra {days} gün kalır.",
      newExportTitle: "Dışa aktarma iste",
      newExportDescription:
        "{organization} içinden neyi çıkaracağınızı ve dosya türünü seçin.",
      scope:
        "Dışa aktarma, seçilen veri setlerinde {organization} içinde okuyabildiğiniz her şeyi içerir: erişiminiz olan her tesis ve aşağıda bir aralık seçmediğiniz sürece her tarih.",
      datasetsTitle: "Neler aktarılsın",
      datasetsDescription: "En az bir veri seti seçin.",
      datasets: {
        residents_guests: "Konuklar ve sakinler",
        reservations_stays: "Rezervasyonlar ve konaklamalar",
        rooms_beds: "Odalar ve yataklar",
        folios_payments: "Folyolar ve ödemeler",
        audit_log: "Denetim kaydı",
      },
      datasetDescriptions: {
        residents_guests: "Adlar, e-posta adresleri ve telefon numaraları",
        reservations_stays: "Rezervasyon tarihleri, durumları ve odalar",
        rooms_beds: "Oda numaraları, katlar, türler ve kapasite",
        folios_payments:
          "Her folyodaki her ücret ve ödeme satırı. Tutarlar küçük birimle yazılır: 5000, 50,00 demektir",
        audit_log: "Ne yapıldı, kim yaptı, nerede ve neden",
      },
      datasetNeeds:
        "Bunu dışa aktarmak için rolünüzün “{permission}” yetkisi gerekir.",
      datasetNeedsFrontDesk:
        "Bunu dışa aktarmak için rolünüzün “{permission}” gibi bir ön büro yetkisi olmalıdır.",
      cannotRequest:
        "Rolünüz dışa aktarmaları görebilir ama isteyemez. Rolleri yöneten kişiden “{permission}” yetkisini vermesini isteyin.",
      personalData:
        "Bu dosya kişisel veri içerecek: adlar, iletişim bilgileri, rezervasyonlar, ücretler veya denetim kaydındaki personel işlemleri. Kayıt defteri kadar özenle saklayın.",
      whoCanDownload:
        "Dosyayı {days} gün boyunca siz ve rolü her tesise erişen ve bu veri setlerini dışa aktarabilen çalışma arkadaşlarınız indirebilir. Her indirme denetim kaydına yazılır.",
      notIncluded:
        "Kapsam dışı: personel ve bordro, fiyatlar, yiyecek ve içecek, envanter, bakım talepleri, kat hizmetleri geçmişi ve konuk talepleri henüz dışa aktarılamaz. Modülü kapalı olan bir tesis ilgili veri setinin dışında kalır.",
      rangeTitle: "Tarihler (isteğe bağlı)",
      rangeDescription:
        "Rezervasyonları ve konaklamaları, folyo satırlarını ve denetim kaydını bu günlere göre keser; iki uç gün de dahildir. Konuklar ve odalar listedir, her zaman bütün gelir. Her tarih için boş bırakın.",
      rangeFrom: "Başlangıç",
      rangeTo: "Bitiş",
      rangeEmptyFrom: "En eski",
      rangeEmptyTo: "En yeni",
      rangePickFrom: "İlk günü seçin",
      rangePickTo: "Son günü seçin",
      rangeClear: "Temizle",
      rangeDone: "Tamam",
      rangeSpan: "{count, plural, one {# gün} other {# gün}}",
      rangeClock:
        "Günler {property} saatine göre okunur (bugün {offset}), UTC’ye göre değil: orada ayın 1’inde 00:30’da olan bir kayıt 1’indedir.",
      rangeMoot:
        "Bu tarihler burada hiçbir şeyi kesmez: konuklar ve odalar tarihe göre hiçbir zaman kesilmez.",
      presetLast30: "Son 30 gün",
      presetThisMonth: "Bu ay",
      presetLastMonth: "Geçen ay",
      presetThisYear: "Bu yıl",
      formatTitle: "Dosya türü",
      formatDescription:
        "CSV bir e-tabloda açılır. JSON her veri setini ayrı tutar, başka yazılımlar içindir.",
      formats: {
        csv: { title: "CSV (e-tablo)" },
        json: {
          title: "JSON (yapılandırılmış)",
          hint: "Başka yazılımlar için",
        },
      },
      stackedWarning:
        "CSV’de birkaç veri seti tek dosyayı paylaşır: her biri “# dataset: ad” satırıyla başlar ve bir e-tablo hepsini tek sayfa olarak açar. Her veri seti için temiz bir tablo isterseniz tek tek isteyin ya da JSON seçin.",
      columnsNote:
        "Sütunlar sistemin kendi adlarını taşır. Tutarlar küçük birimle yazılır (5000, 50,00 demektir). Dosyadaki saatler UTC’dir; {property} bugün {offset} saatindedir.",
      requestNeedsDataset: "Önce bir veri seti seçin.",
      requestNeedsPermission: "Rolünüz dışa aktarma isteyemez.",
      requestButton: "Dışa aktarmayı iste",
      requesting: "İsteniyor…",
      cancel: "Vazgeç",
      requestSuccess: "Dışa aktarma istendi. Hazırlanırken aşağıda görünür.",
      requestFailed:
        "İstek gönderilemedi ve hiçbir şey dışa aktarılmadı. Yeniden deneyin; sürerse yöneticinize söyleyin.",
      refusedDatasets: "Rolünüz şunları dışa aktaramaz: {datasets}.",
      invalid: {
        no_datasets: "En az bir veri seti seçin.",
        unknown_dataset: "Bu veri setlerinden biri sunulmuyor.",
        unknown_format: "Bu dosya türü sunulmuyor.",
        range_not_a_day: "Tarihlerden biri gerçek bir gün değil.",
        range_backwards: "Son gün ilk günden önce.",
        name_missing: "Zamanlamaya bir ad verin.",
      },
      scheduleTitle: "Yeni zamanlama",
      scheduleDescription:
        "Bir dışa aktarmayı kendiliğinden tekrarlar. Her çalışma, çalıştığı andaki sizin yetkilerinize göre denetlenir: bir veri setine hakkınızı kaybederseniz zamanlama durur.",
      scheduleName: "Ad",
      scheduleNamePlaceholder: "Örn: Haftalık muhasebe dışa aktarması",
      frequencyTitle: "Ne sıklıkla",
      frequencies: {
        daily: "Günlük",
        weekly: "Haftalık",
        monthly: "Aylık",
      },
      frequencyEvery: {
        daily: "her gün",
        weekly: "her hafta",
        monthly: "her ay",
      },
      firstRun:
        "İlk çalışma yaklaşık {when} olacak, sonra {every} tekrarlanır.",
      scheduleKeeps:
        "Her çalışma Geçmiş’te görünür ve {days} gün kalır. Kimseye e-posta gitmez; birinin gelip indirmesi gerekir.",
      scheduleNoRange:
        "Zamanlama her tarihi dışa aktarır. Tarih aralığı yalnızca tek seferlik dışa aktarmalar içindir.",
      createScheduleButton: "Zamanlamayı oluştur",
      creatingSchedule: "Oluşturuluyor…",
      scheduleSuccess: "Zamanlama oluşturuldu.",
      scheduleFailed:
        "Zamanlama kaydedilemedi. Yeniden deneyin; sürerse yöneticinize söyleyin.",
      schedulesTitle: "Zamanlamalar",
      schedulesDescription:
        "{organization} için tekrarlanan dışa aktarmalar, çalışan ya da durdurulmuş. Zamanlama, onu oluşturan kişi olarak çalışır. Durdurulabilir ya da sürdürülebilir; başka bir şeyi değiştirmek için yenisini oluşturun.",
      noSchedules: "Henüz zamanlama yok.",
      noSchedulesDescription:
        "Zamanlama bir dışa aktarmayı kendiliğinden tekrarlar; her çalışma Geçmiş’te görünür.",
      scheduleHeaders: {
        name: "Ad",
        datasets: "Veri setleri",
        status: "Durum",
        nextRun: "Sonraki çalışma",
      },
      lastRun: "Son çalışma: {when}",
      neverRun: "Henüz çalışmadı",
      showInHistory: "Geçmiş’te göster",
      scheduleStatuses: {
        active: "Etkin",
        paused: "Durduruldu",
      },
      madeBy: "Oluşturan: {name}",
      pausedBecauseCreatorCannot:
        "{name} artık bu veri setlerini dışa aktaramadığı için durduruldu. O yapabilir hale gelince sürdürün ya da yapabilecek birinden yeniden oluşturmasını isteyin.",
      pausedByHand: "Durduruldu. Yeniden çalıştırmak için sürdürün.",
      pause: "Durdur",
      resume: "Sürdür",
      tableHeaders: {
        datasets: "Veri setleri",
        status: "Durum",
        requestedAt: "Talep zamanı",
      },
      statuses: {
        pending: "Bekliyor",
        processing: "Hazırlanıyor",
        ready: "Hazır",
        failed: "Başarısız",
        expired: "Süresi doldu",
      },
      waitingFor: "{duration} bekliyor",
      preparingFor: "{duration} süredir hazırlanıyor",
      slowNote:
        "Bu her zamankinden uzun sürüyor. Birkaç dakika içinde değişmezse dışa aktarmaları hazırlayan hizmet durmuş olabilir: yöneticinize söyleyin.",
      failures: {
        requester_not_permitted:
          "Talep eden artık bu veri setlerini dışa aktaramıyor.",
        too_large:
          "Dışa aktarılamayacak kadar büyük: bir veri setinde {rows} satırdan fazla var ya da dosya {megabytes} MB’ı aşıyor. Bir seferde daha az veri seti isteyin ya da bir tarih aralığı seçin.",
        worker_stopped: "Bitmeden durdu. Yeniden isteyin.",
        internal_error:
          "Tamamlanamadı. Yeniden isteyin; yine olursa yöneticinize söyleyin.",
      },
      requestAgain: "Yeniden iste",
      download: "İndir",
      downloadNotRequester:
        "Bu dosyayı yalnızca {name} ya da rolü her tesise erişen biri indirebilir.",
      downloadRoleLacks:
        "Rolünüz bu veri setlerini dışa aktaramaz, bu yüzden bu dosyayı indiremez.",
      expiresOn: "{date} tarihine kadar indirilebilir",
      personalBadge: "Kişisel veri",
      rangeBetween: "{from} – {to}",
      rangeSince: "{from} tarihinden",
      rangeUntil: "{to} tarihine kadar",
      recordCount: "{count, plural, one {# kayıt} other {# kayıt}}",
      failedTitle: "Veri dışa aktarma açılamadı",
      failedDescription: "Dışa aktarmalar okunamadı. Yeniden deneyin.",
      retry: "Yeniden dene",
    },
    hr: {
      heading: "İnsan kaynakları ve bordro",
      peoplePointer:
        "İstihdam, vardiya, izin ve maaş burada tutulur. Kimin oturum açabildiği ve neler yapabildiği şurada:",
      peoplePointerLink: "Kişiler",
      subtitle:
        "Personel sözleşmeleri, haftalık vardiya çizelgesi, izinler ve bordro.",
      tabs: {
        employees: "Personel",
        rota: "Vardiya",
        leave: "İzinler",
        payroll: "Bordro",
        rules: "Kesinti kuralları",
        timeClock: "Mesai kaydı",
      },
      employees: {
        filterDepartment: "Departmana göre filtrele",
        person: "Kişi",
        property: "Tesis",
        actions: "İşlemler",
        search: "Ad, pozisyon veya departmana göre ara",
        allDepartments: "Tüm departmanlar",
        counts:
          "{employed, plural, one {# kişi çalışıyor} other {# kişi çalışıyor}}{left, plural, =0 {} other {, # kişi ayrıldı}}",
        showLeft: "Ayrılan {count} kişiyi göster",
        noMatch: "Bu aramayla eşleşen kimse yok.",
        allLeft: "Kayıtlı herkes ayrılmış.",
        showAll: "Herkesi göster",
        hasLogin: "Oturum açabilir",
        wholeOrganization: "Tüm Kuruluş",
        anotherProperty: "Başka bir Tesis",
        noEmployeesReadOnly:
          "Henüz kayıtlı personel yok. İK’yı yönetenler ekleyebilir.",
        startDateHint:
          "Bugün veya daha önceki bir gün. Daha sonra başlayacak biri için ilk gününde kaydedin.",
        startDate: "Başlangıç tarihi",
        registersAt: "{property} için kaydedilir.",
        edit: "Düzenle",
        editTitle: "{name} kaydını düzenle",
        editDescription:
          "Kim olduğunu ve ne iş yaptığını şimdi değiştirin. Maaş aşağıdan, bir aydan itibaren değiştirilir; böylece ödenmiş aylar olduğu gibi kalır.",
        detailsSaved: "Bilgiler kaydedildi.",
        saveDetails: "Bilgileri kaydet",
        ibanKeepHint:
          "Kayıttaki IBAN’ı korumak için boş bırakın. Yeni bir IBAN eskisinin yerine geçer.",
        payHeading: "Maaş",
        payNow: "Bu ay brüt {amount} ödeniyor.",
        payFrom: "{month} itibarıyla: {amount}",
        newGrossPay: "Yeni brüt maaş ({currency})",
        effectiveFrom: "Başlangıç ayı",
        payHint:
          "Yeni maaş, o ayın ilk gününden itibaren geçerlidir. Önceki aylar ödendiği gibi kalır ve bordrosu onaylanmış bir ay değiştirilemez.",
        changePay: "Maaşı değiştir",
        wageSaved: "Maaş değişikliği kaydedildi.",
        raiseFrom: "{month} itibarıyla {amount}",
        terminatePeople: "Erişimini kaldırmak için Kişiler’i açın",
        title: "Personel listesi",
        register: "Personel ekle",
        registerTitle: "Yeni personel kaydı",
        registerHeading: "Ekibe kim katılıyor?",
        registerWhoTitle: "Kimdir?",
        registerJobTitle: "Görevi nedir?",
        registerPayTitle: "Ücret ve başlangıç tarihi",
        registerContactTitle: "İletişim bilgileri",
        registerHintMissing: "Devam etmek için adı, görevi ve ücreti girin",
        editTabDetails: "Bilgiler",
        editStartTitle: "Ne zaman başladı?",
        editContactBankTitle: "İletişim ve banka",
        editPayNowTitle: "Şu an ne kadar ücret alıyor?",
        editPayFromTitle: "Hangi aydan itibaren?",
        editHintNewPay: "Yeni brüt ücreti girin",
        registerDescription:
          "Personelin sözleşme, görev ve maaş bilgilerini girin.",
        firstName: "Ad",
        lastName: "Soyad",
        email: "E-posta",
        phone: "Telefon",
        department: "Departman",
        position: "Görev",
        contract: "Sözleşme türü",
        since: "Başlangıç",
        grossPay: "Brüt maaş",
        grossPayIn: "Brüt maaş ({currency})",
        iban: "IBAN",
        ibanHint: "Kaydedildikten sonra maskelenmiş gösterilir.",
        status: "Durum",
        noEmployeesTitle: "Kayıtlı personel yok",
        noEmployeesDescription:
          "Personel kayıtları giriş yetkisinden ayrı tutulur; bu yüzden Ekip ekranından eklenen kişiler siz kaydedene kadar burada görünmez.",
        unregisteredTitle: "Personel kaydı olmayan ekip üyeleri",
        unregisteredDescription:
          "Bu kişiler sisteme girebilir, ancak personel olarak kaydedilene kadar vardiya listesinde ve bordroda yer almazlar. “Personel olarak kaydet” kaydı kişinin girişine bağlar; “Personel ekle” girişi olmayan bir kayıt oluşturur.",
        registerAsEmployee: "Personel olarak kaydet",
        registerForLogin: "{email} girişine bağlanacak.",
        submit: "Kaydet",
        submitting: "Kaydediliyor...",
        cancel: "Vazgeç",
        contracts: {
          full_time: "Tam zamanlı",
          part_time: "Yarı zamanlı",
          seasonal: "Sezonluk",
          fixed_term: "Belirli süreli",
        },
        statuses: {
          active: "Çalışıyor",
          terminated: "Ayrıldı",
        },
        leftOn: "{date} tarihinde ayrıldı",
        terminate: "İşten ayrılışı kaydet",
        terminateTitle: "{name} için işten ayrılışı kaydet",
        terminateDescription:
          "Kaydı, vardiyaları, izinleri ve bordroları kalır. İstihdamı bitirmek sisteme erişimini kaldırmaz.",
        terminateDate: "Son çalışma günü",
        terminateConfirm: "Ayrılışı kaydet",
        terminating: "Kaydediliyor...",
      },
      rota: {
        previousWeek: "Önceki hafta",
        nextWeek: "Sonraki hafta",
        thisWeek: "Bu hafta",
        emptyTitle: "Vardiya verilecek kimse yok",
        registerFirst: "Önce personeli kaydedin, sonra buradan vardiya verin.",
        nobodyHereTitle: "Bu Tesiste henüz kimse çalışmıyor",
        nobodyHere:
          "Kayıtlı kişiler başka Tesislerde çalışıyor. Tesisi olmayan personel her vardiya çizelgesinde görünür.",
        goToEmployees: "Personele git",
        hintReadOnly: "Vardiyaları İK’yı yönetenler belirler.",
        title: "Haftalık vardiya çizelgesi",
        hint: "Her gün için bir vardiya seçin; seçtiğiniz anda kaydedilir. Ön büroda her sabah ve akşam en az bir kişi olmalı.",
        staffMember: "Personel",
        today: "bugün",
        shifts: {
          morning: "Sabah",
          evening: "Akşam",
          day: "Gündüz",
          off: "İzinli",
        },
        shiftTimes: {
          morning: "07:00–15:00",
          evening: "15:00–23:00",
          day: "09:00–18:00",
          off: "İzin günü",
        },
      },
      leave: {
        incomplete: "Kimin için olduğunu ve iki tarihi de seçin.",
        chooseStaffMember: "Bir kişi seçin",
        nobodyHereToRequest: "Burada henüz kimse çalışmıyor: Personele bakın",
        registerFirstToRequest: "Önce bir personel kaydedin",
        showRequests: "Talepleri göster",
        filterAll: "Tümü",
        emptyTitle: "Henüz izin talebi yok",
        noneWithStatus: "{status} talep yok.",
        showAll: "Tüm talepleri göster",
        confirmApproveTitle: "{name} için izin onaylansın mı?",
        confirmDeclineTitle: "{name} için izin reddedilsin mi?",
        confirmDates: "{type}, {from} – {to}.",
        confirmApproveEffect:
          "Onaylamak bu izni onaylı olarak kaydeder. Kişi çalışmaya devam eder ve maaşı düşmez.",
        confirmDeclineEffect: "Reddetmek talebi reddedilmiş olarak kaydeder.",
        confirmFinal:
          "Karar kesindir: sonradan değiştirilemez ve çalışana buradan bildirilmez; kendiniz haber verin.",
        title: "İzin talepleri",
        requestLeave: "İzin talebi oluştur",
        requestLeaveTitle: "Yeni izin talebi",
        leaveWhoTitle: "Kimin için?",
        leaveSearch: "Ada veya bölüme göre ara",
        leaveMore: "{count} kişi daha var. Bulmak için yazın.",
        leaveNoMatches: "Eşleşen kişi yok.",
        leaveWhatTitle: "Ne tür izin?",
        leaveWhenTitle: "Hangi günler?",
        leaveHintMissing: "Kimin için olduğunu ve iki tarihi seçin",
        staffMember: "Personel",
        type: "Tür",
        dates: "Tarihler",
        days: "gün",
        status: "Durum",
        actions: "İşlemler",
        approve: "Onayla",
        decline: "Reddet",
        clashWarning:
          "Aynı departmandan başka bir personelin izniyle çakışıyor",
        noLeaves: "Bekleyen veya geçmiş izin talebi bulunmuyor.",
        startsOn: "Başlangıç tarihi",
        endsOn: "Bitiş tarihi",
        notes: "Açıklama",
        notesPlaceholder: "İsteğe bağlı açıklama",
        submit: "Talebi ilet",
        submitting: "İletiliyor...",
        cancel: "Vazgeç",
        employeeLeft: "İşten ayrıldı",
        types: {
          annual: "Yıllık izin",
          sick: "Hastalık izni",
          unpaid: "Ücretsiz izin",
          emergency: "Mazeret izni",
          maternity: "Doğum izni",
        },
        statuses: {
          pending: "Bekliyor",
          approved: "Onaylandı",
          rejected: "Reddedildi",
        },
      },
      payroll: {
        notApproved: "Henüz onaylanmadı",
        blockedBadge: {
          period_not_ended: "Ay bitmedi",
          no_employees: "Ödenecek kimse yok",
          no_deduction_rules: "Kural yok",
        },
        goToEmployees: "Personele git",
        confirmPlaceholders:
          "Kesinti oranları Kesinti kuralları sekmesindeki kurallardan gelir. Varsayılan Türkiye oranları doğrulanmamıştır: onaylamadan önce bir mali müşavire gösterin.",
        confirmUnderstood:
          "Kesinti kurallarını kontrol ettim ve onaylanan bordronun kilitleneceğini, ancak ters kayıtla geri alınabileceğini anlıyorum.",
        confirmHintMissing: "Onaylamak için kutuyu işaretleyin.",
        payslipDeductionsTitle: "Brüt ve kesintiler",
        print: "Yazdır",
        period: "Dönem",
        summaryGrossNet: "Brüt {amount}, net {total}",
        gross: "Brüt",
        net: "Net maaş",
        socialSecurity: "SGK kesintisi",
        incomeTax: "Gelir vergisi",
        stampDuty: "Damga vergisi",
        approve: "Bordroyu onayla",
        approving: "Onaylanıyor...",
        approved: "Onaylandı",
        previousPeriod: "Önceki dönem",
        nextPeriod: "Sonraki dönem",
        confirmTitle: "{period} bordrosu onaylansın mı?",
        confirmBody:
          "{count, plural, one {# çalışan} other {# çalışan}} için {currency} cinsinden bordro kaydedilecek: {amount} brüt ve {total} net. Buradan ödeme yapılmaz.",
        confirmLocked:
          "Onay bordroyu kilitler. Değiştirilemez; hata varsa ters kayıt oluşturulur ve gerekirse düzeltme bordrosu yazılır.",
        confirm: "Onayla ve kilitle",
        cancel: "Vazgeç",
        approvedOn:
          "{date} tarihinde onaylandı. Onaylanan bordro değiştirilemez.",
        organizationWide:
          "Onay, organizasyondaki tüm tesislerin tüm aktif personelini kapsar.",
        payslip: "Bordro eki",
        payslipTitle: "Maaş bordrosu",
        paidTo: "Ödeme hesabı",
        noBankAccount: "Kayıtlı banka hesabı yok",
        actions: "İşlemler",
        placeholderTitle: "Kesinti oranları doğrulanmadı",
        placeholderBody:
          "Varsayılan Türkiye oranları bir mali müşavir tarafından doğrulanmamıştır. Kurallar Kesinti kuralları sekmesinde düzenlenir ve her bordro, hesaplandığı andaki kesintilerin bir kopyasını saklar.",
        needsReach: {
          title: "Bordro tüm organizasyon için yapılır",
          description:
            "Tüm tesisleri kapsadığı için hepsine erişim gerekir. Tüm organizasyona erişimi olan birinden isteyin.",
        },
        blocked: {
          period_not_ended:
            "Bu dönem henüz bitmedi, bu yüzden onaylanamaz. Bordro, ayın son gününden sonra onaylanır.",
          no_employees: "Bu dönem için ödeme yapılacak aktif personel yok.",
          no_deduction_rules:
            "Bu para birimi için, dönemin son gününde geçerli bir kesinti kuralı yok. Kesinti kuralları sekmesinden kuralları kontrol edin, sonra dönün.",
        },
      },
      outcomes: {
        invalid: {
          effectiveFrom:
            "Ayı kontrol edin: maaş, kişinin işe başladığı aydan önce başlayamaz.",
          name: "Ad ve soyad girin.",
          department: "Bir departman girin.",
          position: "Bir görev girin.",
          email: "Bu e-posta adresi geçerli görünmüyor.",
          grossPay:
            "Brüt maaşı sayı olarak girin; para biriminin izin verdiğinden fazla ondalık yazmayın.",
          currency: "Bu para birimi tanınmıyor.",
          iban: "Bu IBAN geçerli görünmüyor.",
          period: "Bu bordro dönemi geçerli değil.",
          dates:
            "Tarihleri kontrol edin: bitiş başlangıçtan önce olamaz ve başlangıç gelecekte olamaz.",
          terminatedOn:
            "Son çalışma gününü kontrol edin: işe başladığı günden önce olamaz.",
          shiftTime: "Bu vardiya saati geçerli değil.",
          request: "İstek okunamadı. Sayfayı yenileyip tekrar deneyin.",
          reason: "Nedeni yazın (en az 3 karakter).",
          rule: "Bu kural geçerli değil: oranlar 0 ile 100% arasında, dilimler artan ve sonuncusu açık olmalı.",
          idempotencyKey:
            "Bu ödeme girişimi tanınmadı. Sayfayı yenileyip tekrar deneyin.",
          status: "Bu ödeme durumu geçerli değil.",
          breakMinutes: "Mola dakikasını tam sayı olarak girin.",
        },
        refused: {
          wage_period_approved:
            "O ayın bordrosu zaten onaylı; maaş o ayda ya da öncesinde başlayamaz. Daha sonraki bir ay seçin.",
          not_permitted:
            "Bunu burada yapamazsınız ya da sayfa yüklendikten sonra durum değişti.",
          employee_terminated:
            "Bu personel işten ayrıldı; onun için yeni bir kayıt girilemez.",
          already_terminated: "Bu personel zaten işten ayrıldı.",
          already_registered:
            "Bu kişinin bu Organizasyonda zaten bir personel kaydı var.",
          other_property: "Bu personel başka bir tesise atanmış.",
          leave_overlap:
            "Bu personelin bu günlerin bir kısmında zaten onaylı izni var.",
          leave_decided: "Bu talep için zaten karar verildi.",
          payroll_needs_organization_reach:
            "Bordro tüm tesisleri kapsar; yalnızca hepsine erişimi olan biri onaylayabilir.",
          payroll_no_employees:
            "Bu dönem için ödeme yapılacak aktif personel yok.",
          payroll_mixed_currency:
            "Çalışanlar birden fazla para biriminde ödeniyor, bir bordro ise tek para birimindedir. Kimin hangi para biriminde ödendiğini Bordro sekmesi listeler.",
          payroll_period_not_ended:
            "Bu dönem henüz bitmedi; henüz onaylanamaz.",
          payroll_draft_exists:
            "Bu dönem için bir taslak bordro var ve bu ekrandan silinemez. Onaylamadan önce Prizic desteğinden kaldırmasını isteyin.",
          payroll_currency_required:
            "Bu dönemde birden fazla para biriminde ödenen personel var. Bordro her seferinde tek para birimi için onaylanır: önce bir para birimi seçin.",
          payroll_no_deduction_rules:
            "Bu para birimi için, dönemin son gününde geçerli kesinti kuralı yok. Kesinti kuralları sekmesine bakın.",
          payroll_run_not_reversible:
            "Bu bordro geri alınamaz: yalnızca onaylı, normal ya da düzeltme bordroları geri alınır.",
          payroll_already_reversed: "Bu bordro zaten geri alındı.",
          payroll_not_reversed:
            "Düzeltme bordrosu yalnızca geri alınmış bir bordronun yerine yazılabilir.",
          payroll_already_adjusted:
            "Bu dönem ve para birimi için geçerli bir bordro zaten var.",
          payout_key_reused:
            "Bu ödeme anahtarı başka bir ödeme için kullanıldı.",
          payout_already_paid: "Bu bordro zaten ödendi olarak kaydedildi.",
          payout_not_payable:
            "Bu bordro için ödeme kaydedilemez: geri alınmış, ters kayıt ya da ödenecek tutar yok.",
          payout_order:
            "Bu ödeme bu sırayla kaydedilemez: ödendi olarak kaydedilen ödeme değiştirilmez.",
          clock_no_employee:
            "Oturumunuza bağlı bir personel kaydı yok. Personel kaydınızın oturumunuzla eşleştirilmesini isteyin.",
          clock_no_property:
            "Personel kaydınız bir tesise atanmamış, bu yüzden mesai başlatılamaz.",
          clock_ambiguous:
            "Birden fazla organizasyonda çalışıyorsunuz: hangisi olduğunu belirtin.",
          clock_already_in: "Zaten mesaidesiniz. Önce çıkış yapın.",
          clock_not_in: "Açık bir mesai kaydınız yok.",
          clock_break_too_long: "Mola, çalışılan süreden uzun olamaz.",
          time_entry_own_hours: "Kendi mesainizi onaylayamazsınız.",
          rule_overlaps:
            "Bu kural, aynı kodlu ve çakışan başka bir kuralla yan yana duramaz.",
          rule_not_found:
            "Kural bulunamadı ya da artık geçerli değil. Sayfayı yenileyin.",
        },
        error:
          "Bir şeyler ters gitti ve bildirildi. Biraz sonra tekrar deneyin.",
      },
    },
    roomsPage: {
      otherRooms: "Diğer odalar",
      addDescription:
        "Odaları tek seferde oluşturun. Sırayla numaralandırılırlar.",
      admitsTitle: "Kimleri kabul eder",
      admitsHint:
        "Eklenen her oda için geçerlidir. Yalnızca kadın ya da yalnızca erkek odası, rezervasyonda başkasını reddeder.",
      admitsChange: "{room} odasının kimleri kabul ettiğini değiştir",
      admitsHeading: "{room} kimleri kabul eder",
      admitsChangeHint:
        "Oda ve içindeki her yatak için geçerlidir. İçinde kalan ya da rezervasyonu olan birini reddedecek bir değişiklik reddedilir.",
      admitsSave: "Kaydet",
      admitsSaving: "Kaydediliyor…",
      admitsStillHeld:
        "Bu odada rezervasyonu olan ya da kalan biri artık kabul edilmeyecek. Önce onu taşıyın ya da odayı herkese açın.",
      admitsRefused: "Bu odanın kimleri kabul ettiğini değiştiremezsiniz.",
      roomTypeLabel: "Oda türü",
      firstNumberHint:
        "Yalnızca rakam, en çok 8 hane, örneğin 101. Odalar bu numaradan başlayarak sırayla numaralandırılır.",
      previewRange:
        "{count, plural, one {{first} numaralı oda eklenir} other {# oda eklenir: {first} – {last}}}",
      previewFloor: "{floor}. kat",
      previewSleeps: "{count} kişilik",
      previewBeds:
        "{count, plural, one {odada 1 yatak} other {odada # yatak, A – {last}}}",
      previewIncomplete:
        "Ne oluşturulacağını görmek için ilk oda numarasını girin.",
      addHeading: "Hangi odaları ekliyorsunuz?",
      addWhatTitle: "Bunlar nedir?",
      addNumbersTitle: "Hangi numaralar?",
      addWhereTitle: "Neredeler?",
      addCount: "{count, plural, other {# oda ekle}}",
      firstNumberInvalid:
        "Yalnızca rakam kullanın (en çok 8 hane), örneğin 101. Harf ve tire kabul edilmez.",
      countInvalid: "Eklenecek oda sayısını girin, 1 ile 60 arasında.",
      capacityInvalid: "1 ile {max} arasında bir sayı girin.",
      floorInvalid: "-20 ile 200 arasında bir kat girin ya da boş bırakın.",
      buildingInvalid: "En fazla 60 karakter kullanın.",
      taken:
        "{name} numaralı oda bu tesiste zaten var, bu yüzden hiçbir oda eklenmedi. Hiçbir numara tekrar etmesin diye ilk numarayı veya eklenecek oda sayısını değiştirin.",
      notPermitted:
        "Oda eklemek “{permission}” iznini gerektirir ve rolünüzde bu izin yok. Organizasyonunuzda personeli yöneten birinden — Sahipler ve Yöneticiler yapabilir — rolünüze eklemesini isteyin.",
      refused:
        "Bu odalar şu anda eklenemiyor. Sayfayı yenileyin; sorun sürerse Sahibinize veya bir Yöneticiye söyleyin.",
      bedsOnlyRoom:
        "Yalnızca bir oda yatak yatak kiralanabilir. Tür olarak Oda seçin.",
      invalidGeneric: "Sayıları kontrol edip yeniden deneyin.",
      discardDraft: "Eklemek üzere olduğunuz odalardan vazgeçilsin mi?",
      discardDraftHint:
        "Henüz hiçbir oda oluşturulmadı. Yazdığınız numaralar kaybolur.",
      discardConfirm: "Vazgeç",
      discardKeep: "Düzenlemeye devam et",
      alreadyInUse: "Zaten kullanımda: {names}",
      addLargeConfirm:
        "Bu {count, number} oda, {first} ile {last} arası; eklendikten sonra bir oda yeniden adlandırılamaz ya da kaldırılamaz. Eklemek için bir kez daha basın.",
      addCountSure: "Evet, {count, number} oda ekle",
      added:
        "{count, plural, one {{first} numaralı oda eklendi.} other {# oda eklendi: {first} – {last}.}}",
      statFree: "Bu gece boş",
      statFreeHint:
        "Şu an boş olan ve bu gece için rezervasyonu bulunmayan odalar. Oda takviminin Boş satırı, misafiri bugün çıkacak odaları da sayar.",
      roomMap: "Oda haritası",
      roomColumn: "Odalar",
      roomList: "Oda listesi",
      roomDetails: "Oda ayrıntıları",
      blockNeedsPermission:
        "Bir odayı kapatmak ya da açmak “{permission}” iznini gerektirir ve rolünüzde yok. Organizasyonunuzda personeli yöneten kişiden bunu rolünüze eklemesini isteyin.",
      reportStillOpen:
        "Yine de sorun bildirebilirsiniz; bakım ekibine haber verir.",
      occupiedCannotBlock:
        "Odada bir misafir var, bu yüzden kapatılamaz. Önce misafiri oda takviminden taşıyın ya da çıkışını yapın.",
      showOnCalendar: "Oda takviminde göster",
      openStay: "Konaklamayı aç",
      unitStateReservedLate:
        "Burada {date} tarihinde gelmesi beklenen bir rezervasyon var ve kimse giriş yapmadı. Giriş yaptırın ya da Rezervasyonlar sayfasında gelmedi olarak işaretleyin.",
      reservedLateBadge: "Gelmedi · {date} tarihinde gelecekti",
      findRoom: "Oda veya misafir bul",
      showStates: "Şu durumdaki odaları göster",
      showAll: "Tüm odaları göster",
      noMatchTitle: "Eşleşen oda yok",
      noMatchDescription:
        "Bu arama ve bu filtrelerle eşleşen oda yok. Tesisinizin odaları yerinde duruyor.",
      targetHidden: "{room} odası, ayarladığınız filtreler yüzünden gizli.",
      noRoomsReadOnly:
        "Bu tesise henüz oda eklenmedi. Rolünde “{permission}” bulunan biri ekleyebilir.",
      housekeepingLink:
        "Hangileri temiz, hangileri kirli? Kat hizmetlerine bakın",
      refresh: "Yenile",
    },
    housekeeping: {
      subtitle: "{property} — tüm odalar",
      noRoomsTitle: "Henüz oda yok",
      noRoomsDescription:
        "Odalar ekranında eklenen odalar, temizlik durumlarıyla birlikte burada görünür.",
      statRooms: "Odalar",
      statDirty: "Kirli",
      statClean: "Temiz",
      statInspected: "Kontrol edildi",
      statReady: "Satışa hazır",
      room: "Oda",
      location: "Konum",
      status: "Durum",
      changed: "Son değişiklik",
      occupancy: "Doluluk",
      dirty: "Kirli",
      clean: "Temiz",
      inspected: "Kontrol edildi",
      notRecorded: "Henüz kaydedilmedi",
      inHouse: "Misafir konaklıyor",
      vacant: "Boş",
      outOfService: "Hizmet dışı",
      beds: "{count, plural, other {# yatak}}",
      floorNumber: "{floor}. kat",
      markClean: "Temiz olarak işaretle",
      markInspected: "Kontrol edildi olarak işaretle",
      markDirty: "Kirli olarak işaretle",
      saving: "Kaydediliyor…",
      marked: "{count, plural, other {# oda güncellendi}}",
      refused:
        "Bu odalar güncellenemedi. Pano, şu anda değiştirebildiklerinizi gösteriyor.",
      invalid: "Bir ile altmış arasında oda seçin.",
      readOnly:
        "Buradaki tüm odaları görebilirsiniz ancak değiştiremezsiniz. Bir yönetici, rolünüze oda durumunu güncelleme izni verebilir.",
      roomActions: "{room} için işlemler",
      actions: "İşlemler",
      inspectionTitle: "Temizlikten sonra odaları kontrol et",
      inspectionHint:
        "Açıkken, temizlenen bir oda yeniden satılmadan önce birinin onu kontrol edildi olarak işaretlemesini bekler. Bunu değiştirmek hiçbir odanın durumunu değiştirmez.",
      organizationDefault: "Tüm organizasyon için",
      thisProperty: "Bu tesis için",
      useDefault: "Organizasyon ayarını kullan ({value})",
      on: "Açık",
      off: "Kapalı",
      flow: "Bir odanın geçtiği adımlar",
      flowReady: "Satışa hazır",
      saved: "Kaydedildi",
      settingRefused:
        "Bu ayar değiştirilemedi. Şu an gördüğünüz, geçerli olandır.",
      defaultNeedsReach:
        "Bu, tüm tesisler için geçerlidir; bu yüzden yalnızca Sahip veya tüm tesislere erişimi olan bir rol değiştirebilir.",
      awaitingInspection: "Kontrol bekliyor",
      inspectionReadOnlyOn:
        "Bu tesiste temizlenen bir oda, satışa hazır sayılmadan önce kontrol bekler. Bunu bir yönetici değiştirebilir.",
      inspectionReadOnlyOff:
        "Bu tesiste temizlenen bir oda, kontrol edilmeden satışa hazır sayılır. Bunu bir yönetici değiştirebilir.",
      todayColumn: "Bugün",
      priorityArrival: "Bugün geliş",
      priorityInspect: "Geliş · kontrol",
      priorityLeaving: "Bugün boşalıyor",
      floorFilter: "Kat",
      selectAllRooms: "Bu filtredeki tüm {count, number} odayı seç",
      noFloor: "Katsız",
      neverMarked: "Hiç işaretlenmedi",
      reportProblem: "Sorun bildir",
      reportFault: {
        eyebrow: "Sorun bildir",
        lead: "Bu odadaki arıza için bakım panosunda bir iş emri açılır. Oda burada kalır, yeni bir ekrana geçmezsiniz.",
        outOfOrder: "Oda hizmet dışı bırakılacaksa",
        fullReport: "tam bildirim formunu kullanın.",
        hint: "Sorunu en az 3 karakterle yazın",
        submit: "Bildir",
        submitting: "Bildiriliyor…",
        raised: "MT-{number} olarak bildirildi.",
        done: "Tamam",
        invalid:
          "Sorunu 3 ila 200 karakterle yazın; ayrıntılar en fazla 2000 karakter olabilir.",
        refused:
          "Bu odada sorun bildirmek için hem kat hizmetleri hem de bakım izniniz olmalı.",
      },
      turnoverTab: "Çıkış sonrası",
      stayoverTab: "Dolu oda temizliği · {count}",
      stayoverTile: "Dolu oda",
      stayoverDue: "Bekleyen",
      stayoverDone: "Bugün temizlenen",
      stayoverSchedule: "Düzen",
      stayoverAllDone: "Kullanımdaki tüm odalar bugün için temizlendi.",
      stayoverReadOnly:
        "Bu odaları görebilirsiniz ama temizlendi olarak işaretleyemezsiniz. Bir yönetici rolünüze oda durumunu güncelleme izni verebilir.",
      stayoverBlockFilter: "Blok",
      stayoverAllBlocks: "Tüm bloklar",
      stayoverAllFloors: "Tüm katlar",
      noBlock: "Blok yok",
      stayoverGroupProgress: "{done} / {total} temizlendi",
      stayoverPeople:
        "{count, plural, one {Odada # kişi var} other {Odada # kişi var}}",
      stayoverCleanedToday: "Bugün temizlendi",
      stayoverOverdue:
        "{count, plural, one {# gün gecikti} other {# gün gecikti}}",
      stayoverDueToday: "Bugün temizlenecek",
      stayoverLastCleaned: "Son temizlik {date}",
      stayoverSince: "{date} tarihinden beri içeride",
      stayoverUndoRoom: "{room} temizliğini geri al",
      stayoverUndo: "Geri al",
      stayoverMarkRoom: "{room} temizlendi olarak işaretle",
      stayoverMark: "Temizlendi",
      stayoverRefused:
        "Bu kaydedilemedi. Liste şimdi güncel durumu gösteriyor.",
      stayoverEmptyTitle: "Temizliği gelen dolu oda yok",
      stayoverEmptyDescription:
        "İçinde kalan olan bir oda, temizliği geldiği gün burada görünür. Bu tesiste: {schedule}.",
      cadenceNone: "Düzenli temizlik yok",
      cadenceEvery: "{count, plural, one {Her gün} other {Her # günde bir}}",
      cadenceWeekly: "Her hafta {day}",
      stayoverSettingsTitle: "Dolu odaların temizliği",
      stayoverSettingsHint:
        "İçinde kalan olan bir odanın ne sıklıkla temizleneceği. Odalar bu düzene göre sıraya girer ve Kat hizmetleri ekranında Dolu oda temizliği altında görünür. Çıkış sonrası temizlik etkilenmez.",
      stayoverKindDefault: "Varsayılanı izle ({value})",
      stayoverFollowsDefault: "Varsayılanı izliyor",
      stayoverKindNone: "Hiçbir zaman",
      stayoverKindInterval: "Birkaç günde bir",
      stayoverKindWeekly: "Haftada bir",
      stayoverEvery: "Her",
      stayoverOn: "Gün",
      stayoverApplies: "Bu tesiste geçerli olan: {schedule}.",
      stayoverSave: "Düzeni kaydet",
    },
    maintenance: {
      heading:
        "Burada bildirilen sorunlar, odaları hizmet dışı bırakan talepler ve planlı bakımı yapılan ekipman.",
      newRequest: "Yeni talep",
      requestsTab: "Talepler",
      settingsTab: "Bakım ayarları",
      statOpen: "Açık",
      statUrgent: "Acil",
      statOutOfOrder: "Hizmet dışı",
      statDone: "30 günde biten",
      reference: "MT-{number}",
      bedInRoom: "Yatak {bed} · {room}",
      outOfOrder: "Hizmet dışı",
      backOn: "Dönüş {date}",
      overdueSince: "{date} tarihinde dönmesi gerekiyordu",
      notAssigned: "Atanmadı",
      noLongerHere: "{name} (artık bu tesiste değil)",
      formerStaff: "Eski bir çalışan",
      emptyColumn: "Burada bir şey yok",
      noRequestsTitle: "{property} için talep yok",
      noRequestsDescription:
        "Bir şey bozulduğunda buradan ya da Odalar ekranından bildirin. Tesisteki herkes bildirebilir.",
      readOnly:
        "Tüm talepleri görebilirsiniz. Taşımak, atamak ve iptal etmek için bakım yönetme yetkisi gerekir.",
      sheetReadOnly:
        "Bu talebi okuyabilirsiniz ama değiştiremezsiniz. Değiştirmek için bakım yönetme yetkisi gerekir.",
      attachments: {
        title: "Fotoğraflar ve belgeler",
        empty: "Bu talebe henüz dosya eklenmedi.",
        add: "Fotoğraf veya PDF ekle",
        sending: "Yükleniyor…",
        caption: "Açıklama (isteğe bağlı)",
        hint: "JPEG, PNG, WebP veya PDF; her biri en fazla {max}. Dosyaları buraya sürükleyebilirsiniz.",
        open: "{name} dosyasını aç",
        by: "{who} tarafından, {when} · {size}",
        added:
          "{count, plural, one {# dosya eklendi.} other {# dosya eklendi.}}",
        tooLarge: "Dosya en fazla {max} olabilir.",
        wrongType: "Yalnızca JPEG, PNG, WebP ve PDF eklenebilir.",
        refused:
          "Bu talebe dosya ekleme yetkiniz yok ya da talep artık erişiminizde değil.",
        invalid:
          "Dosya kabul edilmedi: içeriği söylediği türde değil ya da boş.",
        unavailable: "Bu kurulumda dosya depolama açık değil.",
        failed: "Dosya yüklenemedi. Bağlantınızı kontrol edip yeniden deneyin.",
        loadFailed: "Dosyalar okunamadı. Sayfayı yenileyin.",
      },
      filterPriority: "Öncelik",
      filterAssignee: "Atanan",
      allPriorities: "Tüm öncelikler",
      everyone: "Herkes",
      unassigned: "Atanmamış",
      outOfOrderOnly: "Yalnızca hizmet dışı",
      showCancelled: "İptal edilenleri göster",
      moveTo: "{state} durumuna taşı",
      cardActions: "MT-{number} işlemleri",
      openRequest: "MT-{number} aç",
      reportedBy: "Bildiren: {who}",
      reportedByPlan: "Servis planı tarafından açıldı",
      reportedOn: "Bildirim: {when}",
      where: "Nerede",
      details: "Ayrıntılar",
      noDetails: "Ayrıntı verilmedi.",
      assignee: "Atanan kişi",
      priority: "Öncelik",
      state: "Durum",
      cancelReason: "İptal nedeni",
      outOfOrderSince: "{when} tarihinden beri",
      heldAfterDone:
        "Tamamlandı; oda biri hizmete döndürene kadar hizmet dışı kalır.",
      assign: "Ata",
      reopen: "Yeniden aç",
      cancelRequest: "Talebi iptal et",
      cancelTitle: "MT-{number} iptal edilsin mi?",
      cancelHint:
        "Yalnızca yanlışlıkla bildirilen ya da arıza olmayan talepleri iptal edin. Onarılan bir şeyi Tamamlandı'ya taşıyın.",
      reason: "Neden",
      reasonPlaceholder: "İki kez bildirildi",
      keep: "Vazgeç",
      takeOutOfOrder: "Odayı hizmet dışı bırak",
      takeOutHint:
        "Hizmete dönene kadar kimse bu odayı satamaz ya da bu odaya misafir yerleştiremez.",
      expectedBack: "Beklenen dönüş (isteğe bağlı)",
      returnToService: "Hizmete döndür",
      returnHint:
        "Oda yeniden kullanılabilir olur. Olduğundan daha temiz geri dönmez.",
      note: "Not (isteğe bağlı)",
      notePlaceholder: "Kontrol edildi, çalışıyor",
      reportTitle: "Sorun bildir",
      reportDescription:
        "Tesisteki herkes bildirebilir. Kimseye bildirim gitmez: talep bu panoda görünür ve panoya her dönüldüğünde yenilenir.",
      searchRequests: "Talepleri ara",
      searchPlaceholder: "Numara, başlık, oda veya kişi",
      mine: "Bana atanan",
      assignToMe: "Bana ata",
      reportedAge: "Bildirildi: {age}",
      movedAge: "Buraya taşındı: {age}",
      doneReturnsRoom:
        "Tamamlandı, {room} odasını da {state} olarak satışa geri verir.",
      doneKeepsRoomOut:
        "Tamamlandı, {room} odasını odaları hizmete döndürme yetkisi olan biri onaylayana kadar hizmet dışı bırakır.",
      doneHoldsRoom:
        "Tamamlandı, biri hizmete döndürene kadar {room} odasını hizmet dışı bırakır.",
      noMatchTitle: "Eşleşen talep yok",
      noMatchDescription: "Ayarladığınız filtrelere uyan bir şey yok.",
      showAllRequests: "Tüm talepleri göster",
      alreadyOpenForRoom: "Bu oda için zaten açık",
      saveForProperty: "Bu tesis için kaydet",
      saveForOrganization: "Tüm tesisler için kaydet",
      unsavedChanges: "Henüz kaydedilmemiş değişiklikleriniz var.",
      discardChanges: "Değişiklikleri at",
      confirmOrgTitle: "Organizasyon varsayılanı değiştirilsin mi?",
      orgChangeLine:
        "{setting} için Organizasyon varsayılanı “{from}” yerine “{to}” olur.",
      orgChangeNote:
        "Değişiklik bir sonraki harekete uygulanır; zaten hizmet dışı olan odalara asla uygulanmaz.",
      confirmOrgChange: "Varsayılanı değiştir",
      keepEditing: "Düzenlemeye devam et",
      whatIsWrong: "Sorun ne?",
      whatPlaceholder: "Duş gideri tıkalı",
      moreDetails: "Ayrıntılar (isteğe bağlı)",
      unit: "Oda ya da yatak",
      chooseUnit: "Oda ya da yatak seçin",
      howUrgent: "Ne kadar acil?",
      assignTo: "Ata",
      decideLater: "Sonra karar ver",
      outOfOrderSwitch: "Onarılana kadar hizmet dışı bırak",
      unitBlocked: "Bu oda bloke; zaten satılmıyor.",
      alreadyOut: "Zaten hizmet dışı",
      send: "Talebi gönder",
      saving: "Kaydediliyor…",
      save: "Kaydet",
      close: "Kapat",
      impactTitle: "Etkilenen biri var",
      impactInHouse: "{guest}, {date} tarihine kadar {unit} biriminde kalıyor.",
      impactInHouseOpen: "{guest}, {unit} biriminde kalıyor.",
      impactBooking: "{guest}, {from} tarihinden itibaren {unit} için rezerve.",
      impactChangeBooking: "Rezervasyonu değiştir",
      impactOpenBooking: "Rezervasyonu aç",
      aGuest: "Bir misafir",
      impactHint:
        "Hiçbir şey iptal edilmez ya da taşınmaz. Ön büronun onları taşıması gerekecek.",
      confirmOutOfOrder: "Yine de hizmet dışı bırak",
      reportHeading: "Neyin onarılması gerekiyor?",
      reportHintMissing:
        "Bir oda ya da ekipman seçin ve neyin bozuk olduğunu yazın.",
      reported: "MT-{number} talebi gönderildi.",
      saved: "Kaydedildi.",
      returned: "Oda yeniden hizmette.",
      heldElsewhere:
        "Bırakıldı. Oda başka bir talep nedeniyle hizmet dışı kalıyor.",
      stillOut:
        "Tamamlandı. Oda, odaları hizmete döndürme yetkisi olan biri onaylayana kadar hizmet dışı kalır.",
      refused: "Bu işlem gerçekleşmedi. Sayfa şu anki durumu gösteriyor.",
      invalid: "Formda doğru olmayan bir şey var.",
      stale: "Bu talebi önce başka biri taşıdı. Şimdi {state} durumunda.",
      blocked: "Bu oda bloke; hizmet dışı bırakılamaz.",
      needsAssignee:
        "Önce birini atayın. Bu tesis iş başlamadan önce bir atama ister.",
      outOfReach: "Bu kişi bu tesiste çalışmıyor.",
      needsReturnPermission:
        "Odayı hizmete döndürmek için odaları hizmet dışı bırakma yetkisi gerekir.",
      settingsTitle: "Burada bakım nasıl işler",
      settingsHint:
        "Bir tesis, aksini söylemedikçe Organizasyonunu izler. Kaydet'e basana kadar hiçbir şey değişmez; değişiklik bir sonraki harekete uygulanır, zaten hizmet dışı olana asla.",
      assigneeRequired: "İş başlamadan önce biri atanır",
      whenReturns: "Oda hizmete döner",
      onDone: "Talebi tamamlandığında",
      onConfirmation: "Yalnızca biri onayladığında",
      returnsAs: "Şu durumda döner",
      organizationDefault: "Organizasyon varsayılanı",
      thisProperty: "Bu tesis",
      useDefault: "Organizasyonunkini kullan ({value})",
      yes: "Evet",
      no: "Hayır",
      settingRefused: "Ayar kaydedilmedi.",
      defaultNeedsReach:
        "Bu, tüm tesisler için geçerlidir; bu yüzden yalnızca Sahip veya tüm tesislere erişimi olan bir rol değiştirebilir.",
      settingReadOnly: "Bunu değiştirmek için bakım yönetme yetkisi gerekir.",
      reportProblem: "Sorun bildir",
      equipmentTab: "Ekipman",
      planTab: "Bakım planı",
      addEquipment: "Ekipman ekle",
      editEquipment: "Ekipmanı değiştir",
      equipmentName: "Ad",
      equipmentNamePlaceholder: "Çamaşır makineleri",
      category: "Kategori",
      categoryPlaceholder: "Çamaşırhane",
      whereIs: "Nerede",
      atRoom: "Bir odada",
      atPlace: "Başka bir yerde",
      place: "Yer",
      placePlaceholder: "Çamaşır odası",
      interval: "Bakım sıklığı (ay)",
      intervalHint: "Düzenli bakımı yoksa boş bırakın.",
      equipmentHeading: "Neyin kaydını tutuyoruz?",
      equipmentHintMissing:
        "Bir ad ve kategori yazın, nerede olduğunu belirtin.",
      lastServiced: "Son bakım",
      nextService: "Sonraki bakım",
      notScheduled: "Planlanmadı",
      neverServiced: "Henüz bakım yapılmadı",
      retire: "Kullanımdan kaldır",
      restore: "Geri al",
      retired: "Kullanımda değil",
      showRetired: "Kullanımda olmayanları göster",
      noEquipmentTitle: "{property} için ekipman yok",
      noEquipmentDescription:
        "Bakımı yapılan ve bozulabilen şeyleri — kazanlar, asansörler, makineler — kaydedin ve bakımlarını planlayın.",
      equipmentReadOnly:
        "Kaydı değiştirmek için ekipman yönetme yetkisi gerekir.",
      noPlanTitle: "Planlanmış bir şey yok",
      noPlanDescription:
        "Ekipman altında bir kaleme bakım sıklığı verin; sonraki bakım tarihine göre burada görünür.",
      daysOverdue: "{count, plural, other {# gün gecikti}}",
      dueToday: "Bugün",
      inDays: "{count, plural, other {# gün içinde}}",
      everyMonths: "{count, plural, one {her ay} other {her # ayda bir}}",
      createWorkOrder: "İş emri oluştur",
      workOrderOpen: "MT-{number} iş emri açık",
      workOrderTitle: "Bakım: {name}",
      service: "Periyodik bakım",
      equipment: "Ekipman",
      noEquipmentChosen: "Ekipman yok",
      noRoomChosen: "Oda yok",
      chooseRoomOrEquipment: "Bir oda, ekipman ya da ikisini seçin.",
      costTitle: "Maliyet",
      cost: "Tutar",
      vendor: "Yapan",
      vendorPlaceholder: "Boğaz Teknik",
      noCost: "Maliyet girilmedi",
      chargeTitle: "Konuğa ücret yansıt",
      chargeHint:
        "Konuğun folyosuna bir satır. Hata olursa folyoda iptal edilir.",
      guest: "Misafir",
      chooseGuest: "Misafir seçin",
      amount: "Tutar",
      charge: "Yansıt",
      noChargeable: "Bu odada kalan kimsenin açık folyosu yok.",
      reversedCharge: "iptal edildi",
      inHouseNow: "konaklıyor",
      leftOn: "{date} tarihinde ayrıldı",
      loading: "Yükleniyor…",
      chargeUnavailable: "Misafirler şu anda yüklenemedi. Tekrar deneyin.",
      actions: "İşlemler",
      change: "Değiştir",
      conditions: {
        working: "Çalışıyor",
        due: "Bakım zamanı",
        overdue: "Bakım gecikti",
        fault: "Arızalı",
      },
      states: {
        new: "Yeni",
        in_progress: "Sürüyor",
        waiting_for_parts: "Parça bekleniyor",
        done: "Tamamlandı",
        cancelled: "İptal edildi",
      },
      priorities: {
        urgent: "Acil",
        this_week: "Bu hafta",
        can_wait: "Bekleyebilir",
      },
      returnAs: {
        dirty: "Kirli",
        clean: "Temiz",
        inspected: "Kontrol edildi",
      },
    },

    analytics: {
      rangeToday: "Bugün",
      range7d: "Son 7 gün",
      range30d: "Son 30 gün",
      rangeMonth: "Ay",
      rangeSelectorLabel: "Zaman aralığı",
      financialsMaskedNotice:
        "Gelir rakamları yalnızca parayı yöneten personele gösterilir. İhtiyacınız varsa yöneticinize sorun.",
      cash: "Nakit",
      card: "Kredi Kartı",
      bankTransfer: "Havale / EFT",
      other: "Diğer",
      month: {
        navigation: "Rapor ayı",
        previousMonth: "Önceki ay",
        nextMonth: "Sonraki ay",
        monthToDate: "Ay başından bugüne · {total} günün {closed} günü kapandı",
        openNote:
          "Doluluk, şimdiye kadarki her günü sayar. Gelir ve onu bölen oranlar yalnızca kapanan günleri kapsar: bir gece gün kapanınca ücretlendirilir, bugünküler henüz ücretlendirilmedi.",
        asOf: "{date} itibarıyla. Bir düzeltme, düzelttiği gecenin gününe yazılır; bu yüzden geçmiş bir ay da değişebilir.",
        noActivityTitle: "{month} ayında hiçbir şey olmadı",
        noActivityDescription:
          "Tesiste o tarihe kadar hiçbir konaklama ve hiçbir ücret kaydı yoktu; bu yüzden gösterilecek bir oran yok. Hiçbir şey olmaması sıfır anlamına gelmez.",
        notFoundTitle: "Bu Tesis için analitik gösterilemiyor",
        notFoundDescription:
          "Analitik bu Tesiste açık olmayabilir ya da bu Tesise erişiminiz olmayabilir.",
        headline: "Öne çıkan göstergeler",
        occupancy: "Doluluk",
        occupancyArithmetic: "{occupied} dolu ÷ {available} mevcut geceleme",
        occupancyNone: "Mevcut geceleme yok, bölünecek bir şey yok.",
        adr: "Ortalama günlük fiyat (ADR)",
        adrArithmetic:
          "{revenue} oda geliri ÷ {nights} ücretlendirilen Misafir gecelemesi",
        adrNone:
          "Henüz ücretlendirilen Misafir gecelemesi yok, bölünecek bir şey yok.",
        revPar: "Mevcut geceleme başına gelir (RevPAR)",
        revParArithmetic: "{revenue} oda geliri ÷ {nights} mevcut geceleme",
        revParNone: "Henüz kapanan gün yok, bölünecek bir şey yok.",
        againstPrior: "{month} ayında: {value}",
        pointsChange: "{value} puan",
        sameElapsedDays:
          "{month} ayının aynı geçen günleriyle karşılaştırılır.",
        noPrior:
          "{month} ayında hiçbir şey olmadı, karşılaştırılacak bir şey yok.",
        noPriorWithin:
          "{month} ayının ilk {days, plural, other {# gününde}} (bu ayın şimdiye kadarki günlerine denk gelen günler) hiçbir şey olmadı, karşılaştırılacak bir şey yok.",
        revenue: "Gelir",
        roomNightsCharged: "Ücretlendirilen oda geceleri",
        corrections: "Düzeltmeler (iptal edilen geceler)",
        netRoomRevenue: "Net oda geliri",
        otherRevenue: "Diğer gelir (net)",
        totalRevenue: "Toplam gelir",
        collected: "Tahakkuk ve tahsilat",
        revenueBooked: "Tahakkuk eden gelir",
        moneyCollected: "Tahsil edilen tutar",
        owedChange: "Misafirlerin borcundaki değişim",
        owedChangeNote:
          "Tahakkuk eden gelirden tahsilat çıkarılır: artı değer, Misafirlerin ay başına göre daha fazla borçlu olduğunu gösterir. Bu bir alacak raporu değildir.",
        collectedByMethod: "Yönteme göre tahsilat",
        nights: "Geceleme",
        availableNights: "Mevcut geceleme",
        occupiedNights: "Dolu geceleme",
        guestNights: "Misafir geceleri",
        residentNights: "Sakin geceleri",
        residentNote:
          "Sakin geceleri oda gecesi olarak ücretlendirilmez; bu yüzden çok sayıda Sakin gecelemesi olan bir Tesiste oda geliri burada düşük görünür.",
        days: "Gün gün",
        dayCol: "Gün",
        occupiedCol: "Dolu geceleme",
        occupancyCol: "Doluluk",
        revenueCol: "Oda geliri",
        openDay: "Açık gün",
        notYetCharged: "Henüz ücretlendirilmedi",
        monthTotal: "Toplam",
        unitTypes: "Birim türüne göre",
        unitTypeCol: "Birim türü",
        unitTypeNote:
          "Her gece, kalındığı birimin türüne yazılır. Satırların toplamı yukarıdaki rakamlara eşittir.",
        adrCol: "ADR",
        uncharged: "Ücretlendirilmeyen geceler",
        unchargedNote:
          "Kapanan günlerde dolu olup hiçbir oda gecesi ücretiyle karşılanmayan geceler ve nedenleri. Yalnızca sayılar: tutar gösterilmez.",
        unchargedNone: "Kapanan günlerin her dolu gecesi ücretlendirildi.",
        unchargedNights: "{n, plural, one {# gece} other {# gece}}",
        unchargedReason: {
          resident: "Sakin konaklaması, gecelik ücretlendirilmez",
          unpriced: "Rezervasyonda fiyat yok",
          billing_unavailable: "Burada faturalama kullanılamıyor",
          no_folio: "Folyo yok",
          folio_closed: "Folyo kapalı",
          currency: "Başka bir para biriminde fiyatlanmış",
          not_yet_charged: "Henüz ücretlendirilmedi",
        },
        showDay: "{date} ayrıntıları",
        dayDescription: "O gece bir birimi tutan konaklamalar.",
        dayOpenNote:
          "Bu gün henüz kapanmadı. Geceleri gün kapanınca ücretlendirilir.",
        dayStays: "Konaklamalar",
        dayNoStays: "O gece kimse konaklamadı.",
        dayCharged: "Ücretlendirilen Misafir geceleri",
        nightCharged: "Ücretlendirildi",
        noGuestName: "Ad gösterilmiyor",
        dayCorrections: "Bu günün gecelerine yapılan düzeltmeler",
        correctionPosted: "{date} tarihinde işlendi",
        dayNavigation: "Gün",
        previousDay: "Önceki gün",
        nextDay: "Sonraki gün",
        closedOf: "{total} günün {closed} günü kapandı",
        closedOfOne: "1 günün {closed} günü kapandı",
        monthToDateOne: "Ay başından bugüne · 1 günün {closed} günü kapandı",
        openNoteNoMoney:
          "Doluluk, kapanmış ya da kapanmamış, şimdiye kadarki her günü sayar.",
        incompleteBadge:
          "Eksik · {since} tarihinden beri {total} günün {unclosed} günü hiç kapatılmadı",
        incompleteNote:
          "Doluluk her günü sayar. Gelir ve onu bölen oranlar yalnızca kapanan günleri kapsar, bu yüzden olduğundan düşüktür.",
        incompleteNoteNoMoney:
          "Doluluk, hiç kapatılmayan günler dahil her günü sayar.",
        waiting:
          "{count, plural, one {# gün} other {# gün}} kapatılmayı bekliyor.",
        noFiguresYet: "Henüz hiçbir gün kapanmadı, bu yüzden gelir rakamı yok.",
        closeDayLink: "Günü kapat",
        closeDayWho: "Ön büro ya da bir yönetici kapatır.",
        beforeOpening: "Açılıştan önce",
        understated:
          "{count, plural, one {# dolu gece} other {# dolu gece}} ücretsiz kaldı, bu yüzden bu rakam olduğundan düşük.",
        seeUncharged: "Ücretlendirilmeyen geceler",
        revenueUnknown:
          "{count, plural, one {# dolu gecenin} other {# dolu gecenin}} ücreti yok, bu yüzden hesaplanacak bir gelir yok.",
        noClosedDays:
          "Henüz hiçbir gün kapanmadı, bu yüzden gösterilecek gelir yok.",
        showDays: "{count} günü göster",
        hideDays: "Günleri gizle",
        openBooking: "{reference} rezervasyonunu aç",
        openFolio: "Folyoyu aç",
        unchargedAction:
          "Hangi rezervasyonlar olduğunu görmek için ilk günü açın, sonra fiyatını eklemek için rezervasyonu açın.",
        unchargedFirstDay: "İlk gün: {date}",
      },
      window: {
        today: "Bugün",
        "7d": "Son 7 gün",
        "30d": "Son 30 gün",
        span: "{from} – {to}",
        noActivityTitle: "Bu dönemde hiçbir şey olmadı",
      },
    },

    portfolio: {
      subtitle: "{organization}: tüm Tesisler yan yana.",
      asOf: "Rakamlar {when} itibarıyla",
      listLabel: "Yan yana Tesisler",
      occupancyTitle: "Tesisler genelinde doluluk",
      coverage: "{total} Tesisin {reporting} tanesinde sayıldı",
      notReporting: "Hiçbir Tesiste mevcut değil",
      moneyOwedTitle: "Tahsil edilecek tutar",
      moneyOwedNote: "Açık folyo bakiyeleri, para birimi başına bir satır",
      maintenanceTitle: "Açık bakım",
      maintenanceNote: "Henüz tamamlanmamış talepler",
      cardOccupancy: "Doluluk",
      businessDate: "İş günü {date}",
      noSellableUnits: "Satılabilir birim yok",
      arrivals: "Bugün kalan girişler",
      departures: "Bugün kalan çıkışlar",
      maintenance: "Açık bakım talepleri",
      moneyOwed: "Tahsil edilecek tutar",
      hidden: "Gizli",
      unavailable: "Mevcut değil",
      withheld:
        "Bu Tesiste Analitik açık olmadığı için rakamlar gösterilmiyor.",
      moneyHiddenNotice:
        "Tahsil edilecek tutar gizli. Yalnızca folyo yönetebilenlere, faturalamanın açık olduğu Tesislerde gösterilir.",
      open: "{property} Tesisini aç",
      oneTitle: "Karşılaştıracak bir şey yok",
      oneDescription:
        "Tek bir Tesisiniz var: {property}. Birden fazla Tesise atandığınızda burada yan yana görünürler. Başka bir Tesise atanmanız gerekiyorsa bir Sahip'e sorun.",
      oneDescriptionStaffAdmin:
        "Erişebildiğiniz tek Tesis {property}. Organizasyonunuzda başka bir Tesis varsa hesabınıza erişimi Ekip sayfasından verin; ikiye eriştiğiniz anda burada yan yana görünürler.",
      openPeople: "Ekibi aç",
      noneTitle: "Gösterilecek Tesis yok",
      noneDescription: "Bu Organizasyonda erişebildiğiniz bir Tesis yok.",
      goToToday: "Bugün'e git",
      tooLargeTitle: "Karşılaştırmak için çok fazla Tesis var",
      tooLargeDescription:
        "{count} Tesise erişiliyor ve bu sayfa en fazla {max} Tesisi karşılaştırır. Sessizce kesilen bir karşılaştırma yanıltıcı olacağından hiçbiri gösterilmiyor.",
      failedTitle: "Portföy gösterilemedi",
      failedDescription:
        "Tesisleriniz okunurken bir şeyler ters gitti. Tekrar deneyin; sürerse yöneticinize bildirin.",
      retry: "Tekrar dene",
      sort: {
        label: "Sırala",
        name: "Ad",
        occupancy: "En düşük doluluk",
        money: "En çok tahsil edilecek",
        maintenance: "En çok açık bakım",
        arrivals: "En çok kalan giriş",
      },
      view: {
        label: "Görünüm",
        cards: "Kartlar",
        table: "Tablo",
      },
      refresh: "Yenile",
      refreshing: "Yenileniyor…",
      unitsInUse: "{sellable} birimin {occupied} tanesi dolu",
      openList: "{property} için {label}: listeyi aç",
      colProperty: "Tesis",
    },

    guestExperience: {
      heading: "Misafir Deneyimi ve Talepler",
      subheading:
        "Misafir ve konaklayanlardan gelen talepler: kimde olduğu, ne kadar acil olduğu ve ne kadardır beklediği.",
      newRequest: "Yeni talep",
      allRequests: "Tüm talepler",
      tabOpen: "Açık",
      tabAll: "Tümü",
      openRequests: "Açık talepler",
      resolvedRequests: "Kapanan",
      cancelRequest: "Talebi iptal et",
      keepRequest: "Talebi koru",
      close: "Kapat",
      cancelConsequence:
        "Talep bu gerekçeyle iptal edilmiş olarak kapatılır. Misafire hiçbir şey gönderilmez. Daha sonra yeniden açılabilir.",
      resolveConsequence:
        "Talep çözümlenmiş olarak kapatılır. Misafire hiçbir şey gönderilmez. Daha sonra yeniden açılabilir.",
      searchPlaceholder: "Numara, başlık, oda veya misafir ara",
      title: "Başlık",
      details: "Açıklama",
      category: "Kategori",
      priority: "Öncelik",
      status: "Durum",
      room: "Oda",
      guest: "Misafir",
      assignee: "Atanan kişi",
      unassigned: "Atanmadı",
      reportedAt: "Oluşturulma",
      resolvedAt: "Çözümlenme",
      actions: "İşlemler",
      categories: {
        housekeeping: "Kat Hizmetleri",
        maintenance: "Teknik Bakım",
        amenities: "Oda İhtiyaçları",
        front_desk: "Resepsiyon",
        other: "Diğer",
      },
      priorities: {
        low: "Düşük",
        normal: "Normal",
        high: "Yüksek",
        urgent: "Acil",
      },
      statuses: {
        new: "Yeni",
        in_progress: "Sürüyor",
        resolved: "Çözümlendi",
        cancelled: "İptal edildi",
      },
      markInProgress: "Başlat",
      resolve: "Çözümle",
      reopen: "Yeniden aç",
      cancelReason: "İptal gerekçesi",
      cancelReasonPlaceholder: "Neden iptal edildiğini belirtin...",
      resolutionNotes: "Çözüm notları",
      resolutionNotesPlaceholder: "Yapılan işlemi belirtin...",
      createDialogTitle: "Yeni talep",
      createDialogDesc:
        "Misafir veya oda için yeni bir operasyonel hizmet talebi kaydedin.",
      createHeading: "Misafirin neye ihtiyacı var?",
      createHintMissing:
        "Misafirin neye ihtiyacı olduğunu birkaç sözcükle yazın.",
      reasonHintMissing: "Nedenini en az 3 karakterle yazın.",
      titlePlaceholder: "Örn. Ekstra havlu veya yastık talebi",
      detailsPlaceholder: "Talep detaylarını yazınız...",
      selectCategory: "Kategori seçin",
      selectPriority: "Öncelik seçin",
      selectRoom: "Oda seçin (opsiyonel)",
      noRoom: "Oda seçilmedi",
      submit: "Talebi kaydet",
      cancelling: "İptal ediliyor...",
      saving: "Kaydediliyor...",
      emptyTitle: "Henüz talep yok",
      nothingOpenTitle: "Açık talep yok",
      nothingOpenDesc:
        "{count, plural, one {# talep çözümlendi ya da iptal edildi} other {# talep çözümlendi ya da iptal edildi}}.",
      showClosed: "Kapanan talepleri göster",
      noMatchTitle: "Eşleşen talep yok",
      noMatchDesc: "Girdiğiniz arama ve filtrelere uyan bir şey yok.",
      showAll: "Tüm talepleri göster",
      filterAssignee: "Atanan",
      filterCategory: "Kategori",
      everyone: "Herkes",
      mine: "Bana atanan",
      allCategories: "Tüm kategoriler",
      urgentOpen: "Acil, açık",
      urgentFilterHint: "Yalnızca acil talepleri göster",
      requestLogged: "#{number} numaralı talep kaydedildi.",
      showOpenRequests: "Açık talepleri göster",
      urgentFilterOn:
        "Yalnızca acil talepler gösteriliyor. Tümünü görmek için yeniden seçin.",
      assignTo: "Ata",
      assignToMe: "Bana ata",
      invalidRequest:
        "Formda bir sorun var. Başlık ya da gerekçe en az 3 karakter olmalı.",
      refusedRequest: "Burada bunu yapma izniniz yok.",
      unavailableRequest:
        "Bu talep değişti ya da artık erişiminizde değil. Liste şimdi güncel durumu gösteriyor.",
      resolvedCannotCancel:
        "Çözümlenmiş bir talep iptal edilemez. Önce yeniden açın.",
      cancelledReopensToNew:
        "İptal edilmiş bir talep yalnızca Yeni olarak yeniden açılabilir.",
      manageNotice:
        "Burada yeni talep kaydedebilirsiniz. Talepler üzerinde çalışmak (işleme almak, atamak, çözümlemek ya da iptal etmek) misafir taleplerini yönetme izni gerektirir.",
      viewOnlyNotice:
        "Misafir taleplerini burada görebilirsiniz ancak kaydedemez ya da işleyemezsiniz.",
      occupantInRoom: "Odada: {guest}. Talep onun için kaydedilir.",
      roomEmptyNow: "Şu anda bu odada konaklayan yok.",
      emptyDesc: "Bu tesis için kayıtlı herhangi bir hizmet talebi bulunmuyor.",
    },

    auditLog: "Denetim kaydı",
    auditLogFor: "Son işlemler:",
    noAuditTitle: "Henüz kayıt yok",
    auditNotPermittedTitle: "Denetim kaydını okuyamıyorsunuz",
    auditNotPermittedDescription:
      "Denetim kaydını okumak ayrı bir izindir ve atandığınız tesislerde geçerlidir. Ekibi yöneten biri, Ekip ekranından size bu izni içeren bir rol verebilir, rolünüz organizasyonunuzun oluşturduğu bir rolse ona “Denetim kaydını okuma” iznini ekleyebilir ya da hiçbir tesise atanmadıysanız sizi bir tesise atayabilir.",
    auditNotHereTitle: "Bu tesiste denetim kaydını okuyamıyorsunuz",
    auditNotHereDescription: "Rolünüz buradan okuyabiliyor:",
    noAuditDescription:
      "Bir giriş, çıkış, ücret veya ters kayıt yapıldığında burada görünür.",
    when: "Ne zaman",
    what: "Ne",
    who: "Kim",
    why: "Neden",
    subject: "Konu",
    context: "Ayrıntılar",
    contextKey: "Alan",
    contextValue: "Değer",
    noContext: "Bu kaydın ek ayrıntısı yok.",
    you: "Siz",
    noReason: "Gerekçe gerekmiyor",
    actorUnnamed: "Kimliğiyle kayıtlı ekip üyesi",
    auditWhere: "Nerede",
    auditOrganizationWide: "Tüm organizasyon",
    auditFilters: "Denetim kaydını filtrele",
    auditActionFilter: "İşlem",
    auditAnyAction: "Tüm işlemler",
    auditProperty: "Tesis",
    auditEveryProperty: "Erişebildiğiniz tüm tesisler",
    auditFrom: "Başlangıç",
    auditTo: "Bitiş",
    auditPeriod: "Dönem",
    auditFromEmpty: "En eski",
    auditToEmpty: "En yeni",
    auditPickFrom: "İlk günü seçin",
    auditPickTo: "Son günü seçin",
    auditSpanDays: "{count, plural, other {# gün}}",
    auditPresetLast7: "Son 7 gün",
    auditPresetLast30: "Son 30 gün",
    auditPresetThisMonth: "Bu ay",
    auditSearch: "Ara",
    auditSearchHint: "Misafir, oda, ekip arkadaşı, gerekçe veya yapılan işlem",
    auditSearchTooShort: "Aramak için en az iki karakter yazın.",
    auditApply: "Uygula",
    auditClearFilters: "Filtreleri temizle",
    auditOlder: "Daha eski kayıtlar",
    auditNewest: "En yenilere dön",
    auditMatching: "{n, plural, other {# kayıt}}",
    auditNoMatchesTitle: "Bu filtrelere uyan kayıt yok",
    auditNoMatchesDescription:
      "Tarih aralığını genişletin, başka bir işlem seçin veya filtreleri temizleyin. Arama misafirleri, odaları, ekip arkadaşlarını, gerekçeleri ve yapılan işlemin adını bulur.",
    auditRecordMissingTitle: "Bu kayıt açılamıyor",
    auditRecordMissingDescription:
      "Kayıt yok ya da okuma yetkiniz olan bir kayıt değil.",
    auditLocalTime:
      "Her saat, işlemin yapıldığı tesisin saatine göredir; tüm organizasyonla ilgili kayıtlar bu tesisin saatini kullanır.",
    auditYes: "Evet",
    auditNo: "Hayır",
    auditNone: "Yok",
    auditNotSet: "Ayarlanmamış",
    auditFromTo: "{from} → {to}",
    auditSearchCapped:
      "Aramanız {max} kişiden, odadan veya ekip arkadaşından fazlasını adlandırıyor; bu yüzden geri kalanlarla ilgili kayıtlar gösterilmiyor. Bulacağınızdan emin olmak için daha belirli bir şey arayın.",
    auditSubjectOnly: "{subject} ile ilgili her kayıt gösteriliyor",
    auditSubjectAlso: "ve birlikte olduğu rezervasyon, konaklama ve folyo.",
    auditShowAll: "Tüm kayıtları göster",
    auditHistoryLink: "Buna ait tüm kayıtlar",
    auditExportLink: "Denetim kaydını dışa aktar",
    auditWhenIn: "Zaman ({clock})",
    auditClockOf: "{place} saati",
    auditReasonMissing: "Gerekçe yazılmamış",
    auditWhenEach: "Zaman (her yerin kendi saati)",
    auditChangedTo: "yeni değer",
    auditInspectionFollowsOrganization: "Organizasyonun ayarı",
    auditContext: {
      returnNumber: "İade numarası",
      valueMinor: "Değer",
      taxVarianceMinor: "Vergi farkı",
      thresholdMinor: "Onay eşiği",
      beforeMinor: "Önceki değer",
      afterMinor: "Sonraki değer",
      paymentTermsDays: "Ödeme vadesi (gün)",
      closedShort: "Eksik kapatıldı",
      matchStatus: "Eşleşme sonucu",
      orderStatus: "Sipariş durumu",
      movementType: "Hareket türü",
      deltaMilli: "Miktar değişimi (birimin binde biri)",
      quantityMilli: "Taşınan miktar (birimin binde biri)",
      priceMinor: "Fiyat",
      lineTotalMinor: "Kalemin tutarı",
      discountMinor: "İndirim",
      wasDiscountMinor: "Önceki indirim",
      qtyMilli: "Porsiyon başına miktar (birimin binde biri)",
      lines: "Kalemler",
      context: "Servis",
      available: "Satışta",
      tracksStock: "Stoktan düşer",
      priceChanged: "Fiyat değişti",
      stockTracked: "Stok izlendi",
      stockWasIssued: "Stok düşülmüştü",
      stockIssues: "Yazılan stok hareketleri",
      counted: "Sayılan kalem sayısı",
      uom: "Ölçü birimi",
      locationType: "Konum türü",
      adjustments: "Düzeltme sayısı",
      active: "Kullanımda",
      amountMinor: "Tutar",
      balanceMinor: "Kapanıştaki bakiye",
      totalGrossMinor: "Toplam brüt",
      totalNetMinor: "Toplam net",
      employeeId: "Personel",
      workedMinutes: "Çalışılan süre (dakika)",
      leaveFrom: "İznin başlangıcı",
      leaveTo: "İznin bitişi",
      contractType: "Sözleşme türü",
      hasSystemAccess: "Sistem erişimi var",
      terminatedOn: "Son çalışma günü",
      period: "Bordro dönemi",
      employeeCount: "Ödenen personel sayısı",
      included: "Dosyadaki bordro sayısı",
      employerCostMinor: "İşveren maliyeti",
      unpaidLeaveDays: "Ücretsiz izin günleri",
      runKind: "Bordro türü",
      grossMinor: "Brüt",
      method: "Ödeme yöntemi",
      payslipsAlreadyPaid: "Ödenmiş bordro sayısı",
      description: "Açıklama",
      stayId: "Konaklama",
      folioId: "Folyo",
      accommodationUnitId: "Birim",
      guestId: "Misafir",
      guestCreated: "Yeni misafir kaydı",
      guestChosen: "Resepsiyonun seçtiği misafir",
      startsOn: "Giriş",
      endsOn: "Çıkış",
      from: "Önceki",
      to: "Yeni",
      role: "Rol",
      added: "Eklenen izinler",
      removed: "Kaldırılan izinler",
      permissions: "İzinler",
      propertyIds: "Tesisler",
      properties: "Tesisler",
      propertyId: "Tesis",
      userId: "Ekip üyesi",
      name: "Ad",
      names: "Adlar",
      key: "Rol anahtarı",
      holders: "Bu role sahip kişiler",
      unitIds: "Birimler",
      unitType: "Birim türü",
      capacity: "Kapasite",
      building: "Bina",
      floor: "Kat",
      admits: "Kabul ettiği",
      letByTheBed: "Yatak bazında kiralanır",
      hadBeenBlockedFor: "Kapatılma gerekçesi",
      status: "Durum",
      previousStatus: "Önceki durum",
      assigneeId: "Atanan",
      bedCount: "Yatak sayısı",
      businessDate: "İş günü",
      bytes: "Dosya boyutu",
      contentType: "Dosya türü",
      departmentKey: "Bölüm",
      shiftLabel: "Vardiya",
      openTaskCount: "Aktarılan görev sayısı",
      earlyDeparture: "Planlanan günden önce ayrıldı",
      effectiveFrom: "Geçerlilik başlangıcı",
      equipmentId: "Ekipman",
      source: "Kaynak",
      trade: "Uzmanlık",
      severity: "Önem derecesi",
      requiresAcknowledgment: "Onay istendi",
      quantity: "Adet",
      expectedBackOn: "Dönmesi beklenen gün",
      fields: "Değişen alanlar",
      folioClosed: "Folyo kapatıldı",
      folioReopened: "Folyo yeniden açıldı",
      format: "Dosya türü",
      fromAmountMinor: "Önceki fiyat",
      fromStartsOn: "Önceki giriş",
      toStartsOn: "Yeni giriş",
      fromEndsOn: "Önceki çıkış",
      toEndsOn: "Yeni çıkış",
      fromUnitId: "Önceki oda",
      toUnitId: "Yeni oda",
      fromTime: "Önceki beklenen varış",
      toTime: "Yeni beklenen varış",
      grossPayMinor: "Brüt ücret",
      kind: "Tür",
      number: "Numara",
      paymentMethod: "Ödeme yöntemi",
      plannedEndsOn: "Planlanan çıkış",
      priority: "Öncelik",
      rangeFrom: "Tarih aralığı başı",
      rangeTo: "Tarih aralığı sonu",
      reasonKind: "Gerekçe türü",
      reservationId: "Rezervasyon",
      resourceTypes: "Veri setleri",
      returnAs: "Odanın dönüş durumu",
      nightsCharged: "Çıkışta ücretlendirilen geceler",
      code: "Kod",
      rateBps: "Oran (baz puan)",
      isInclusive: "Fiyata dahil",
      appliesToCategory: "Uygulandığı yer",
      isActive: "Kullanımda",
      category: "Kategori",
      defaultAmountMinor: "Varsayılan tutar",
      netMinor: "Net tutar",
      taxMinor: "Vergi",
      receiptNumber: "Makbuz numarası",
      label: "Ad",
      openingFloatMinor: "Açılış nakdi",
      expectedCashMinor: "Beklenen nakit",
      countedCashMinor: "Sayılan nakit",
      varianceMinor: "Fark",
      stepKey: "Adım",
      brandName: "Marka adı",
      typography: "Yazı tipi",
      terminology: "Terimler",
      labels: "Değişen terimler",
      emailSender: "E-posta göndereni",
      domain: "Alan adı",
      hostname: "Ana makine adı",
      accentColor: "Vurgu rengi",
      moduleKey: "Modül",
      capabilityKey: "Özellik",
      configKey: "Ayar",
      scopeType: "Kapsam",
      scopeKey: "Kapsam anahtarı",
      facilityType: "Tesis türü",
      endpointMode: "Gönderim yolu",
      enabled: "Açık",
      eventKind: "Bildirim türü",
      documentType: "Kimlik belgesi türü",
      documentKind: "Belge türü",
      documentNumber: "Belge numarası",
      fiscalYear: "Mali yıl",
      seriesPrefix: "Seri öneki",
      wasStatus: "Önceki durum",
      recordCategory: "Kayıt kategorisi",
      retentionDays: "Saklama süresi (gün)",
      wasRetentionDays: "Önceki süre (gün)",
      requestType: "Başvuru türü",
      dueOn: "Yanıt tarihi",
      anonymized: "Anonimleştirildi",
      minPoints: "Gereken puan",
      entryKind: "Kayıt türü",
      pointsDelta: "Puan",
      viaPortal: "Misafir Portal'dan talep etti",
      resourceKind: "Kaynak türü",
      resourceId: "Kaynak",
      charged: "Folyoya yansıtıldı",
      reversed: "Ücret iptal edildi",
      scopeCount: "Yetki sayısı",
      instalments: "Taksitler",
      instalmentsAdded: "Yazılan taksitler",
      instalmentsWithdrawn: "Geri çekilen taksitler",
      revision: "Revizyon",
      totalMinor: "Toplam",
      fileName: "Dosya",
      adults: "Yetişkin",
      children: "Çocuk",
      bookingSource: "Kaynak",
      rooms: "Oda sayısı",
      ready: "Hazır satırlar",
      wrong: "Düzeltilecek satırlar",
      skipped: "Zaten var olanlar",
      imported: "İçe aktarılanlar",
      refused: "Reddedilenler",
      left: "İçe aktarılmayanlar",
      roomNightsCharged: "Ücretlendirilen oda geceleri",
      roomNightsNotCharged: "Ücretlendirilmeyen oda geceleri",
      roomWasNotReady: "Giriş yapılırken oda hazır değildi",
      night: "Gece",
      present: "Var",
      absent: "Yok",
      fromNight: "İznin ilk gecesi",
      toNight: "İznin son gecesi",
      setting: "Ayar",
      servicedOn: "Bakım günü",
      title: "Başlık",
      unitId: "Oda",
      unitName: "Oda adı",
    },
    auditAction: {
      reservation: {
        created: "Rezervasyon alındı",
        checked_in: "Giriş yapıldı",
        check_in_reversed: "Giriş geri alındı",
        cancelled: "Rezervasyon iptal edildi",
        no_show: "Gelmedi olarak işaretlendi",
        amended: "Rezervasyon değiştirildi",
        arrival_time_changed: "Beklenen varış saati değiştirildi",
        reinstated: "Rezervasyon yeniden etkinleştirildi",
        quote_confirmed: "Teklif rezervasyona dönüştürüldü",
        quote_lapsed: "Süresi dolan teklif bırakıldı",
      },
      booking_group: {
        created: "Grup rezervasyonu alındı",
      },
      guest: {
        identity_document_revealed: "Kimlik belgesi numarası gösterildi",
        guardian_alerts_turned_off: "Veli bildirimleri kapatıldı",
        guardian_alerts_turned_on: "Veli bildirimleri açıldı",
        updated: "Misafir profili düzenlendi",
        legal_hold_set: "Misafire yasal tutma uygulandı",
        legal_hold_released: "Misafirin yasal tutması kaldırıldı",
        anonymized: "Misafir kaydı anonimleştirildi",
        merged: "İki misafir kaydı birleştirildi",
      },
      stay: {
        checked_out: "Çıkış yapıldı",
        check_out_reversed: "Çıkış geri alındı",
        departure_changed: "Çıkış tarihi değiştirildi",
        moved: "Misafir taşındı",
      },
      folio: {
        charge_posted: "Ücret işlendi",
        payment_posted: "Ödeme kaydedildi",
        line_reversed: "Satır ters kaydedildi",
        closed: "Folyo kapatıldı",
        reopened: "Folyo yeniden açıldı",
        refund_posted: "Refund recorded",
        discount_posted: "Discount applied",
        credit_posted: "Credit applied",
        split_opened: "Second bill opened",
        charge_transferred: "Charge moved to another bill",
        transfer_reversed: "Charge move undone",
        receipt_issued: "Receipt issued",
      },
      staff: {
        invited: "Ekip üyesi davet edildi",
        invitation_renewed: "Davet bağlantısı yenilendi",
        invitation_accepted: "Davet kabul edildi",
        readded: "Üye geri eklendi",
        role_changed: "Rol değiştirildi",
        role_permissions_changed: "Rol izinleri değiştirildi",
        property_assigned: "Tesise atandı",
        property_unassigned: "Tesis ataması kaldırıldı",
        revoked: "Üyelik iptal edildi",
        revoke_undone: "Üyelik iptali geri alındı",
        role_defined: "Rol tanımlandı",
        role_retired: "Rol kaldırıldı",
        role_reinstated: "Rol geri getirildi",
      },
      unit: {
        added: "Oda veya yatak eklendi",
        blocked: "Oda veya yatak kapatıldı",
        unblocked: "Oda veya yatak açıldı",
        admits_changed: "Odanın kimleri kabul ettiği değiştirildi",
        taken_out_of_order: "Oda hizmet dışı bırakıldı",
        returned_to_service: "Oda hizmete döndü",
      },
      housekeeping: {
        status_changed: "Oda durumu değiştirildi",
        inspection_set: "Temizlik sonrası kontrol ayarı değiştirildi",
        stayover_cleaned: "Dolu oda temizlendi",
        stayover_undone: "Dolu oda temizliği geri alındı",
        stayover_set: "Dolu oda temizlik düzeni değiştirildi",
      },
      business_day: { closed: "Gün kapatıldı", reopened: "Gün yeniden açıldı" },
      property: { configured: "Tesis ayarları değiştirildi" },
      organization: { configured: "Organizasyon yeniden adlandırıldı" },
      price_list: { changed: "Gecelik fiyatlar değiştirildi" },
      data_export: {
        requested: "Veri dışa aktarma istendi",
        downloaded: "Veri dışa aktarma indirildi",
      },
      import: {
        started: "İçe aktarma başlatıldı",
        finished: "İçe aktarma tamamlandı",
        stopped: "İçe aktarma durduruldu",
        discarded: "İçe aktarma önizlemesi atıldı",
      },
      maintenance_request: {
        reported: "Sorun bildirildi",
        moved: "Talep taşındı",
        cancelled: "Talep iptal edildi",
        assigned: "Talep atandı",
        prioritised: "Öncelik değişti",
        hold_released: "Oda bırakıldı, başka bir talep tutuyor",
        costed: "Maliyet girildi",
        guest_charged: "Hasar konuğa yansıtıldı",
        escalated: "Talep bakım işine dönüştürüldü",
        vendor_assigned: "İş emri bir tedarikçiye verildi",
        part_recorded: "Parça kaydedildi",
        attachment_added: "Talebe dosya eklendi",
      },
      announcement: {
        published: "Duyuru yayımlandı",
        ended: "Duyuru sonlandırıldı",
      },
      portal_info: {
        changed: "Konuk portalı bilgileri değişti",
      },
      maintenance_vendor: {
        added: "Tedarikçi eklendi",
        changed: "Tedarikçi değiştirildi",
        retired: "Tedarikçi listeden kaldırıldı",
        reinstated: "Tedarikçi listeye geri alındı",
      },
      task: {
        created: "Görev oluşturuldu",
        status_changed: "Görev durumu değişti",
        updated: "Görev düzenlendi",
        assigned: "Görev atandı",
        commented: "Göreve yorum eklendi",
      },
      shift_handover: {
        created: "Vardiya devir notu yazıldı",
        acknowledged: "Vardiya devir notu onaylandı",
      },
      maintenance_setting: {
        changed: "Bakım ayarı değişti",
      },
      maintenance_equipment: {
        added: "Ekipman eklendi",
        changed: "Ekipman değiştirildi",
        retired: "Ekipman kullanımdan kaldırıldı",
        restored: "Ekipman geri alındı",
        serviced: "Ekipmana bakım yapıldı",
      },
      employee: {
        registered: "Personel kaydedildi",
        updated: "Personel kaydı güncellendi",
        wage_changed: "Maaş değişikliği kaydedildi",
        terminated: "İşten ayrılış kaydedildi",
      },
      leave: {
        approved: "İzin onaylandı",
        declined: "İzin reddedildi",
      },
      payroll_run: {
        approved: "Bordro onaylandı",
        adjusted: "Düzeltme bordrosu yazıldı",
        bank_file_exported: "Banka transfer dosyası alındı",
        statutory_exported: "Yasal özet alındı",
      },
      payroll: {
        reversed: "Bordro geri alındı",
      },
      payroll_payout: {
        pending: "Ödeme beklemede olarak kaydedildi",
        paid: "Ödeme yapıldı olarak kaydedildi",
        failed: "Ödeme başarısız olarak kaydedildi",
      },
      deduction_rule: {
        revised: "Kesinti kuralı güncellendi",
      },
      kbs_settings: {
        saved: "KBS ayarları kaydedildi",
      },
      kbs_identity: {
        revealed: "KBS bildirimi için kimlik numarası okundu",
      },
      kbs_dispatch: {
        recorded: "KBS bildirimi hazırlandı",
        moved: "KBS bildiriminin durumu değişti",
      },
      gib_series: {
        configured: "Belge serisi tanımlandı",
      },
      gib_document: {
        issued: "e-Arşiv/e-Fatura belgesi düzenlendi",
        moved: "Belgenin durumu değişti",
        cancelled: "Belge iptal edildi",
      },
      kvkk_retention: {
        set: "Saklama süresi belirlendi",
      },
      kvkk_request: {
        opened: "KVKK başvurusu kaydedildi",
        resolved: "KVKK başvurusu yanıtlandı",
      },
      fnb: {
        outlet_created: "Satış noktası eklendi",
        outlet_changed: "Satış noktası değişti",
        menu_item_created: "Menü ürünü eklendi",
        menu_item_changed: "Menü ürünü değişti",
        modifier_created: "Menü seçeneği eklendi",
        modifier_changed: "Menü seçeneği değişti",
        recipe_line_set: "Reçeteye malzeme tanımlandı",
        recipe_line_removed: "Reçeteden malzeme çıkarıldı",
        meal_plan_created: "Öğün planı eklendi",
        meal_plan_changed: "Öğün planı değişti",
        stay_meal_plan_assigned: "Misafire öğün planı verildi",
        stay_meal_plan_ended: "Misafirin öğün planı bitti",
        order_opened: "Sipariş açıldı",
        line_added: "Siparişe ürün eklendi",
        line_voided: "Siparişte ürün iptal edildi",
        order_fired: "Sipariş mutfağa gönderildi",
        discount_applied: "Siparişe indirim uygulandı",
        order_settled: "Sipariş kapatıldı",
        order_voided: "Sipariş iptal edildi",
      },
      time_entry: {
        approved: "Mesai kaydı onaylandı",
        recorded: "Mesai kaydı girildi",
        corrected: "Mesai kaydı düzeltildi",
      },
      branding: {
        changed: "Marka değiştirildi",
        reset: "Marka varsayılana döndürüldü",
        domain_added: "Özel alan adı eklendi",
        domain_verified: "Özel alan adı doğrulandı",
        domain_disabled: "Özel alan adı devre dışı bırakıldı",
        property_override_changed: "Mülk markası değiştirildi",
      },
      storefront: {
        listing_saved: "Vitrin sayfası kaydedildi",
      },
      configuration: {
        default_locale_changed: "Varsayılan dil değiştirildi",
        capability_changed: "Mülk özelliği açıldı veya kapatıldı",
        setting_changed: "Yapılandırma değeri değiştirildi",
      },
      webhook_endpoint: {
        registered: "Webhook uç noktası eklendi",
        updated: "Webhook uç noktası düzenlendi",
        secret_rotated: "Webhook imza sırrı yenilendi",
        removed: "Webhook uç noktası kaldırıldı",
        test_sent: "Deneme olayı gönderildi",
      },
      failed_operation: {
        retried: "Başarısız gönderim yeniden denendi",
        cancelled: "Başarısız gönderimin denenmesi bırakıldı",
        resolved: "Başarısız gönderim çözüldü olarak işaretlendi",
      },
      resident_leave: {
        granted: "İzin verildi",
        ended: "İzin erken sona erdi",
        cancelled: "İzin iptal edildi",
        request_declined: "İzin talebi reddedildi",
      },
      roll_call: {
        recorded: "Yoklama alındı",
        corrected: "Yoklama cevabı düzeltildi",
      },
      attendance_setting: { changed: "Yurda giriş saati değişti" },
      tax_rule: {
        created: "Tax rule added",
        changed: "Tax rule changed",
      },
      charge_item: {
        created: "Catalogue item added",
        changed: "Catalogue item changed",
      },
      deposit: {
        captured: "Security deposit taken",
        deducted: "Deducted from the deposit",
        refunded: "Security deposit returned",
        applied_to_folio: "Deposit applied to the bill",
      },
      cashier_shift: {
        opened: "Cashier shift opened",
        closed: "Cashier shift closed",
      },
      onboarding: {
        step_saved: "Go-live step saved",
      },
      ledger: {
        entry_reversed: "Yevmiye kaydı ters kaydedildi",
        manual_entry_posted: "Düzeltme kaydı girildi",
        period_created: "Muhasebe dönemi açıldı",
        period_closed: "Muhasebe dönemi kapatıldı",
        period_reopened: "Muhasebe dönemi yeniden açıldı",
      },
      ar: {
        invoice_recorded: "Alacak faturası kaydedildi",
        payment_recorded: "Tahsilat kaydedildi",
        invoice_voided: "Alacak faturası iptal edildi",
      },
      ap: {
        bill_recorded: "Borç faturası kaydedildi",
        payment_recorded: "Ödeme kaydedildi",
        bill_voided: "Borç faturası iptal edildi",
      },
      crm: {
        account_created: "Müşteri hesabı açıldı",
        account_updated: "Müşteri hesabı değiştirildi",
        account_guest_linked: "Misafir hesaba bağlandı",
        account_guest_unlinked: "Misafirin hesapla bağlantısı kaldırıldı",
        account_group_linked: "Grup rezervasyonu hesaba bağlandı",
        account_group_unlinked:
          "Grup rezervasyonunun hesapla bağlantısı kaldırıldı",
        consent_recorded: "Pazarlama onayı kaydedildi",
        segment_created: "Segment oluşturuldu",
        segment_updated: "Segment değiştirildi",
        campaign_created: "Kampanya oluşturuldu",
        campaign_updated: "Kampanya değiştirildi",
        campaign_cancelled: "Kampanya iptal edildi",
        campaign_sent: "Kampanya gönderildi",
        interaction_recorded: "Etkileşim kaydedildi",
        feedback_recorded: "Geri bildirim kaydedildi",
        feedback_answered: "Geri bildirime yanıt verildi",
      },
      payments: {
        gateway_configured: "Ödeme ağ geçidi ayarlandı",
        intent_created: "Çevrimiçi ödeme istendi",
        intent_checkout_opened: "Ödeme sayfası açıldı",
        intent_succeeded: "Çevrimiçi ödeme başarılı",
        intent_failed: "Çevrimiçi ödeme başarısız",
        intent_cancelled: "Çevrimiçi ödeme iptal edildi",
        intent_reconciled: "Çevrimiçi ödeme folyoya işlendi",
        intent_refunded: "Çevrimiçi ödeme iade edildi",
        intent_unposted: "Çevrimiçi ödeme folyodan geri alındı",
        refund_unposted: "İade folyodan geri alındı",
        webhook_rejected: "Ödeme bildirimi reddedildi",
        webhook_unmatched: "Ödeme bildirimi hiçbir şeyle eşleşmedi",
        webhook_failed: "Ödeme bildirimi başarısız oldu",
      },
      distribution: {
        rate_plan_created: "Fiyat planı oluşturuldu",
        rate_plan_updated: "Fiyat planı değiştirildi",
        rate_rule_created: "Fiyat kuralı oluşturuldu",
        rate_rule_updated: "Fiyat kuralı değiştirildi",
        restriction_created: "Kısıt eklendi",
        restriction_updated: "Kısıt değiştirildi",
        restriction_removed: "Kısıt kaldırıldı",
        channel_connected: "Kanal bağlandı",
        channel_updated: "Kanal bağlantısı değiştirildi",
        channel_synced: "Kanal eşitlendi",
        channel_sync_failed: "Kanal eşitlemesi başarısız oldu",
        booking_imported: "Kanal rezervasyonu içe aktarıldı",
        booking_conflicted: "Kanal rezervasyonu alınamadı",
      },
      loyalty: {
        tier_saved: "Sadakat kademesi kaydedildi",
        tier_removed: "Sadakat kademesi kaldırıldı",
        points_recorded: "Sadakat puanı kaydedildi",
        offer_saved: "Ek hizmet teklifi kaydedildi",
      },
      upsell: {
        order_requested: "Ek hizmet talep edildi",
        order_decided: "Ek hizmet siparişi karara bağlandı",
      },
      resources: {
        resource_saved: "Rezerve edilebilir kaynak kaydedildi",
        booking_made: "Kaynak rezerve edildi",
        booking_closed: "Kaynak rezervasyonu kapatıldı",
      },
      api_key: {
        created: "API anahtarı oluşturuldu",
        revoked: "API anahtarı iptal edildi",
      },
      notification: {
        retried: "Gönderilemeyen mesaj yeniden kuyruğa alındı",
      },
      payment_plan: {
        created: "Ödeme planı oluşturuldu",
        revised: "Ödeme planı revize edildi",
      },
      inventory: {
        location_created: "Stok konumu eklendi",
        location_changed: "Stok konumu değiştirildi",
        item_created: "Stok kalemi eklendi",
        item_changed: "Stok kalemi değiştirildi",
        movement_posted: "Stok hareketi kaydedildi",
        movement_reversed: "Stok hareketi geri alındı",
        stock_transferred: "Stok konumlar arasında aktarıldı",
        stock_count_started: "Stok sayımı başlatıldı",
        stock_count_posted: "Stok sayımı işlendi",
        stock_count_cancelled: "Stok sayımı iptal edildi",
      },
      procurement: {
        supplier_created: "Tedarikçi eklendi",
        supplier_changed: "Tedarikçi değiştirildi",
        approval_threshold_set: "Onay eşiği belirlendi",
        requisition_created: "Satın alma talebi oluşturuldu",
        requisition_submitted: "Satın alma talebi karara gönderildi",
        requisition_approved: "Satın alma talebi onaylandı",
        requisition_rejected: "Satın alma talebi reddedildi",
        requisition_converted: "Talep siparişe dönüştürüldü",
        purchase_order_created: "Satın alma siparişi oluşturuldu",
        purchase_order_submitted: "Satın alma siparişi gönderildi",
        purchase_order_approved: "Satın alma siparişi onaylandı",
        purchase_order_cancelled: "Satın alma siparişi iptal edildi",
        purchase_order_closed: "Satın alma siparişi kapatıldı",
        goods_received: "Mal teslim alınıp stoğa girdi",
        goods_returned: "Mal tedarikçiye iade edildi",
        invoice_recorded: "Tedarikçi faturası kaydedildi",
        invoice_approved: "Tedarikçi faturası onaylandı",
        invoice_disputed: "Tedarikçi faturasına itiraz edildi",
        invoice_voided: "Tedarikçi faturası geçersiz kılındı",
        invoice_booked_to_ap: "Tedarikçi faturası ödemelere gönderildi",
      },
    },
    auditArea: {
      bookings: "Rezervasyonlar ve konaklamalar",
      money: "Folyolar ve fiyatlar",
      rooms: "Odalar ve kat hizmetleri",
      maintenance: "Bakım",
      work: "Görevler ve vardiya notları",
      inventory: "Stok",
      procurement: "Satın alma",
      staff: "Ekip ve roller",
      hr: "İK ve bordro",
      customers: "Müşteriler ve pazarlama",
      settings: "Ayarlar ve sistem",
    },
    auditSubject: {
      reservation: "Rezervasyon",
      stay: "Konaklama",
      folio: "Folyo",
      membership: "Üyelik",
      role: "Rol",
      property: "Tesis",
      accommodation_unit: "Oda veya yatak",
      organization: "Organizasyon",
      maintenance_request: "Bakım talebi",
      maintenance_equipment: "Ekipman",
      maintenance_vendor: "Tedarikçi",
      announcement: "Duyuru",
      task: "Görev",
      shift_handover: "Vardiya devir notu",
      business_day_close: "İş günü",
      data_export: "Veri dışa aktarma",
      import: "İçe aktarma",
      employee: "Personel",
      leave_request: "İzin talebi",
      payroll_run: "Bordro",
      payslip: "Maaş bordrosu",
      deduction_rule: "Kesinti kuralı",
      time_entry: "Mesai kaydı",
      organization_brand: "Organizasyon markası",
      webhook_endpoint: "Webhook uç noktası",
      failed_operation: "Başarısız gönderim",
      attendance_leave: "İzin",
      payment_plan: "Ödeme planı",
      guest: "Misafir",
      booking_group: "Grup rezervasyonu",
      tax_rule: "Vergi kuralı",
      charge_item: "Katalog kalemi",
      folio_transfer: "Ücret taşıma",
      cashier_shift: "Kasa vardiyası",
      onboarding_step: "Canlıya geçiş adımı",
      journal_entry: "Yevmiye kaydı",
      accounting_period: "Muhasebe dönemi",
      ar_invoice: "Alacak faturası",
      ap_bill: "Borç faturası",
      brand_custom_domain: "Özel alan adı",
      feature_configuration: "Yapılandırma değeri",
      inventory_location: "Stok konumu",
      inventory_item: "Stok kalemi",
      inventory_movement: "Stok hareketi",
      inventory_stock_count: "Stok sayımı",
      kbs_dispatch: "KBS bildirimi",
      gib_series: "Belge serisi",
      gib_document: "e-Arşiv/e-Fatura belgesi",
      kvkk_retention_policy: "Saklama süresi",
      kvkk_request: "KVKK başvurusu",
      crm_account: "Müşteri hesabı",
      crm_segment: "Segment",
      crm_campaign: "Kampanya",
      crm_interaction: "Etkileşim",
      crm_feedback: "Geri bildirim",
      procurement_supplier: "Tedarikçi",
      procurement_approval_rule: "Onay eşiği",
      procurement_requisition: "Satın alma talebi",
      procurement_purchase_order: "Satın alma siparişi",
      procurement_goods_receipt: "Mal kabul",
      procurement_supplier_return: "Tedarikçi iadesi",
      procurement_supplier_invoice: "Tedarikçi faturası",
      payment_gateway_config: "Ödeme ağ geçidi",
      payment_intent: "Çevrimiçi ödeme",
      payment_webhook_event: "Ödeme bildirimi",
      rate_plan: "Fiyat planı",
      rate_rule: "Fiyat kuralı",
      rate_restriction: "Kısıt",
      channel_connection: "Kanal bağlantısı",
      channel_booking_import: "Kanal rezervasyonu",
      fnb_outlet: "Satış noktası",
      fnb_menu_item: "Menü ürünü",
      fnb_menu_modifier: "Menü seçeneği",
      fnb_recipe: "Reçete",
      fnb_meal_plan: "Öğün planı",
      fnb_stay_meal_plan: "Misafirin öğün planı",
      fnb_order: "Yiyecek siparişi",
      fnb_order_line: "Sipariş ürünü",
      loyalty_tier: "Sadakat kademesi",
      loyalty_point_entry: "Sadakat puan kaydı",
      upsell_offer: "Ek hizmet teklifi",
      upsell_order: "Ek hizmet siparişi",
      bookable_resource: "Rezerve edilebilir kaynak",
      resource_booking: "Kaynak rezervasyonu",
      public_api_key: "API anahtarı",
      notification_message: "Gönderilemeyen mesaj",
    },
    attendance: {
      tonight: "Bu gece, {date}",
      curfew: "Yoklama saati {time}",
      curfewNone: "Yoklama saati yok",
      curfewDefault: "varsayılan",
      curfewPassed: "Yoklama saati geçti",
      curfewChange: "Saati değiştir",
      curfewTitle: "Yoklama saati",
      curfewHint:
        "Bu saatten sonra yoklaması alınmayanlar eksik sayılır. Saat istemiyorsanız boş bırakın.",
      curfewLabel: "Saat",
      curfewSave: "Kaydet",
      curfewClear: "Saat olmasın",
      curfewInvalid: "23:00 gibi bir saat yazın.",
      figuresLabel: "Bu gecenin sayıları",
      figures: {
        inHouse: "Kalan",
        onLeave: "İzinli",
        present: "Var",
        missing: "Eksik",
        notCalled: "Henüz okunmadı",
      },
      figureHint: "Bir sayıya basın, kimleri saydığını görün.",
      afterCurfew: "saatten sonra",
      showEveryone: "Herkesi göster",
      search: "Ad veya oda ara",
      floor: "{n}. kat",
      noFloor: "Katsız",
      otherRooms: "Diğer odalar",
      present: "Var",
      absent: "Yok",
      onLeave: "İzinli",
      notCalled: "Okunmadı",
      presentFor: "{name} var",
      absentFor: "{name} yok",
      markRest: "{count, plural, other {Kalan # kişiyi var işaretle}}",
      keyboardHint:
        "Ok tuşları satırlar arasında gezinir. P var, A yok işaretler.",
      saving: "Kaydediliyor…",
      leaveUntil: "{date} gecesine kadar izinli",
      giveLeave: "İzin ver",
      giveLeaveFor: "{name} için izin ver",
      backFromLeave: "Döndü",
      backFromLeaveFor: "{name} döndü",
      cancelLeave: "İzni iptal et",
      cancelLeaveFor: "{name} için izni iptal et",
      leaveDialogEyebrow: "İzin ver",
      leaveWho: "Kim gidiyor?",
      leaveWhoHint: "Yurtta kalanlardan biri.",
      leaveWhoPlaceholder: "Ad ara",
      leaveNights: "Hangi geceler?",
      leaveNightsHint:
        "İlk ve son gece yurtta olunmayacak geceler. Son geceyi izleyen sabah döner.",
      leaveNightsCount: "{count, plural, other {# gece}}",
      leaveFirst: "İlk gece",
      leaveLast: "Son gece",
      leaveEmptyFrom: "Seçin",
      leaveEmptyTo: "Seçin",
      leavePickFrom: "İlk geceyi seçin",
      leavePickTo: "Son geceyi seçin",
      leaveReason: "Neden?",
      leaveReasonHint:
        "Yalnızca izin verebilen kişiler okur. Sağlık ve aile ayrıntıları gerekmedikçe yazılmaz.",
      leaveReasonExample: "Hafta sonu ailesinin yanında",
      leaveSubmit: "İzin ver",
      leaveSubmitting: "Veriliyor…",
      leavesTitle: "İzinler",
      leavesEmpty: "Verilmiş ya da yaklaşan izin yok.",
      leaveResidentUnknown: "Bir sakin",
      leaveRange: "{from} – {to}",
      emptyTitle: "Bu gece yurtta kimse yok",
      emptyHint: "Giriş yapılanlar burada görünür.",
      noMatches: "Eşleşen kimse yok.",
      problem: {
        failed: "Kaydedilemedi. Hiçbir şey değişmedi; yeniden deneyin.",
        refused:
          "Bu işlem yapılamadı. Sayfa eskimiş olabilir; yenileyip yeniden deneyin.",
        overlaps: "Bu geceler için zaten izin verilmiş.",
        invalidNights: "Geceleri ve nedeni kontrol edin.",
        closed: "Bu izin artık bu şekilde kapatılamaz.",
      },
    },
    closeDay: {
      at: "Günün kapatıldığı tesis:",
      dueTitle: "{date} kapatılmayı bekliyor",
      dueDescription:
        "Gün {time} saatinde bitti. Hâlâ açık olanları çözün ya da bir gerekçeyle kapatın.",
      waiting:
        "{n, plural, one {Kapatılmayı bekleyen # gün var.} other {Kapatılmayı bekleyen # gün var, {from} – {to}.}}",
      waitingBadge: "{n, plural, other {# gün bekliyor}}",
      businessDateNow:
        "İşletmenin iş günü tarihi {date} ({zone}). Bir gün {time} saatinde biter.",
      oldestAgo:
        "En eski gün, {date}, {n, plural, one {# gün} other {# gün}} önceydi ve ilk o kapatılır.",
      holdsEveryDay:
        "{n, plural, one {Bu günlerin hepsini aynı kayıt açık tutuyor:} other {Bu günlerin hepsini aynı # kayıt açık tutuyor:}} {names}",
      holdsByDay: "Her günü açık tutan kayıtlar",
      dayOpen:
        "{date}: {n, plural, =0 {açık bir şey yok} other {# kayıt açık}}",
      moreDays: "ve {n, plural, other {# gün daha}}",
      whatHolds:
        "Burada hiçbir şey kapatmayı engellemez. Hâlâ açık olan girişler ve çıkışlar için, kapanışla birlikte kaydedilen bir gerekçe gerekir. Oda geceleri ve folyolar için gerekçe gerekmez.",
      closeAll: "{n} günün hepsini kapat",
      closeOnly: "Yalnızca {date} gününü kapat",
      dialogAllTitle: "{n} gün kapatılsın mı, {from} – {to}?",
      dialogAllQuiet:
        "Bu günlerin hiçbirinde açık bir şey yok. Her biri kendi başına, en eskiden başlayarak kapatılır.",
      dialogAllOpen:
        "{n, plural, one {Bu günlerin hepsinde # kayıt açık.} other {Bu günlerin hepsinde # kayıt açık.}} Her gün kendi başına, en eskiden başlayarak kapatılır ve gerekçeniz her birine kaydedilir.",
      dialogItems: "Hâlâ açık olanlar:",
      dialogCharges:
        "Kapanış, rezervasyonu fiyatlı her misafirin gecesini ücretlendirir; fiyatsız rezervasyon ücretlendirilmez.",
      partial:
        "Bazı günler kapatıldı, sonra biri kapatılamadı. Tamam'a bastığınızda sayfa son durumu gösterecek.",
      departuresViewOnly:
        "Hâlâ konaklayanları görebilirsiniz. Çıkış yapmak için Ön büro, Yönetici ya da Sahip rolü gerekir.",
      expectedToday: "Beklenen · henüz geç değil",
      openBooking: "Rezervasyonu aç",
      unpricedNote:
        "Fiyatsız bir gece, günü kapandığında ücretlendirilmedi olarak kaydedilir; çıkışta da ücretlendirilmez.",
      preparingTitle: "{date} hâlâ açık",
      preparingDescription:
        "{time} saatinden sonra kapatılabilir. Aşağıda açık kalan her şey için gün kapanırken bir gerekçe gerekir.",
      automatic:
        "Açık hiçbir şey kalmayan bir gün, bitişinden kısa süre sonra kendiliğinden kapanır.",
      notArrivedTitle: "Giriş yapmamış rezervasyonlar",
      notArrivedHelp:
        "Gelmedi olarak işaretleyin, rezervasyonu iptal edin ya da hâlâ geliyorlarsa girişlerini yapın.",
      notDepartedTitle: "Çıkış günü geçmiş konaklayanlar",
      notDepartedHelp:
        "Çıkışlarını buradan yapın ya da hâlâ konaklıyorlarsa konaklamalarını uzatın.",
      roomNightsTitle: "Oda geceleri",
      roomNightsHelp:
        "Günü kapatmak, o gece konaklayan her misafire rezervasyonunun alındığı fiyatla bir gece ücreti işler. Ücretlendirilemeyen geceler burada listelenir ve kapatmayı bekletmez.",
      foliosTitle: "Açık bırakılan folyolar",
      foliosHelp:
        "Hesabı açıkken ayrılan misafirler. Kapanışla birlikte kaydedilir; kapatmayı bekletmez.",
      nothingOpen: "Açık bir şey kalmadı.",
      stepDone: "Tamam",
      stepOpen: "{n, plural, other {# açık}}",
      notBlocking: "Kapatmayı bekletmez",
      roomNightsTodayHelp:
        "Bu gecenin ücretleri bugün kapandığında işlenir. Çıkış yapan misafirin henüz işlenmemiş geceleri çıkışta işlenir.",
      roomNightsToCharge:
        "{n, plural, =0 {Ücretlendirilecek gece yok} one {# gece ücretlendirilecek} other {# gece ücretlendirilecek}}",
      roomNightsAllCharged: "Her misafir gecesi ücretlendirilecek.",
      notChargedReason: {
        unpriced: "Rezervasyonda fiyat yok",
        no_folio: "Folyo yok",
        folio_closed: "Folyo kapalı",
        currency: "Başka bir para biriminde fiyatlanmış",
        billing_unavailable: "Burada faturalama kullanılamıyor",
      },
      roomNightsColumn: "Oda geceleri",
      roomNightsNotCharged:
        "{n, plural, one {# gece ücretlendirilmedi} other {# gece ücretlendirilmedi}}",
      nightsHint:
        "Geceler, Sakinler dahil konaklayan herkesi sayar. Oda geceleri yalnızca misafirlerindir; Sakinler gecelik ücretlendirilmez.",
      dueOn: "Beklenen giriş {date}",
      dueOutOn: "Beklenen çıkış {date}",
      leftOn: "Ayrıldı {date}",
      openArrivals: "Girişleri aç",
      openDepartures: "Çıkışları aç",
      openFolio: "Folyoyu aç",
      close: "{date} gününü kapat",
      closing: "Kapatılıyor…",
      dialogTitle: "{date} kapatılsın mı?",
      dialogHeading: "Bu gün kapatılsın mı?",
      dialogAllHeading: "{n} gün kapatılsın mı?",
      itemsOpenTitle:
        "{n, plural, one {# kalem hâlâ açık} other {# kalem hâlâ açık}}",
      itemsOpenHint: "Kapanışla birlikte, gerekçenizle kaydedilir.",
      reasonQuestion: "Açık kalemlerle neden kapatılıyor?",
      reasonExample: "Örneğin: Gece denetiminde halledildi",
      quietTitle: "Açık kalan bir şey yok",
      dialogQuiet:
        "Açık bir şey kalmadı. Kapanış, günün girişlerini, çıkışlarını ve dolu gecelerini kaydeder.",
      dialogOpen:
        "{n, plural, one {# kayıt hâlâ açık. Gerekçenizle birlikte kapanışa kaydedilir.} other {# kayıt hâlâ açık. Gerekçenizle birlikte kapanışa kaydedilir.}}",
      final:
        "Kapatılmış bir günü yalnızca sahip ya da yönetici, en son kapatılan gün olduğu sürece yeniden açabilir; kapatmadan önce tarihi kontrol edin.",
      keepOpen: "Şimdi değil",
      dismissed: "Tamam",
      reasonHint:
        "Günün neden açık kayıtlarla kapandığını yazın. Kapanışla birlikte saklanır.",
      noPermission:
        "Bu günü görebilirsiniz; kapatmak için Günü kapatma yetkisi gerekir. Bu yetki Sahip, Yönetici ve Ön büro rollerinde var; onlardan birine başvurun.",
      alreadyClosed:
        "Bu gün zaten kapatıldı; başka bir masa ya da otomatik kapanış tarafından.",
      reasonRequired:
        "Hâlâ açık kayıtlar var, bu yüzden bir gerekçe gerekiyor.",
      refused:
        "Bu gün şu anda kapatılamıyor. Bu pencereyi kapattığınızda sayfa kapatılabilecek günü gösterecek.",
      recentTitle: "Son kapatılan günler",
      recentEmpty: "Bu tesiste henüz kapatılmış bir gün yok.",
      reopenHint:
        "En son kapatılan gün, {date}, yanlışlıkla kapatıldıysa yeniden açılabilir.",
      reopenAction: "{date} gününü yeniden aç",
      reopening: "Yeniden açılıyor",
      reopenTitle: "Bu gün yeniden açılsın mı?",
      reopenSummary:
        "Gün yeniden açık sayılır: o güne kayıt girilebilir ve gün tekrar kapatılabilir. Önceki kapanış silinmez, kayıtta kalır; gecelik ücretler geri alınmaz, yeniden kapatmada yalnızca eksik olanlar işlenir. Otomatik kapanış bu günü kendiliğinden kapatmaz.",
      reopenWhy: "Gün neden yeniden açılıyor?",
      reopenReasonExample:
        "Örneğin: Kapanıştan sonra bir çıkış düzeltilmeliydi",
      keepClosed: "Kapalı kalsın",
      reopenNotClosed: "Bu gün artık kapalı değil. Sayfayı yenileyin.",
      reopenNotLatest:
        "Bu, en son kapatılan gün değil; önce sonrakini yeniden açın. Sayfayı yenileyin.",
      reopenRefused: "Bu gün yeniden açılamıyor.",
      reopenFailed:
        "Gün yeniden açılamadı; bir sorun oluştu ve kaydedildi. Biraz sonra tekrar deneyin.",
      reopenDone:
        "Gün yeniden açıldı. Kapanış bekleyen günler arasında; hazır olduğunda yeniden kapatın.",
      day: "Gün",
      closedBy: "Kapatan",
      automatically: "Otomatik",
      arrived: "Girişler",
      departed: "Çıkışlar",
      nights: "Geceler",
      leftOpen: "Açık kalan",
      foliosOpen: "Açık folyolar",
    },
    picker: {
      search: "Ara…",
      noMatches: "Eşleşen seçenek yok.",
      clear: "Seçimi temizle",
      selectedCount: "{n, plural, other {# seçili}}",
      required: "Devam etmek için birini seçin.",
    },
    table: {
      results: "{n, plural, other {# sonuç}}",
      capped: "(son {n, number} / {of, number})",
      cappedHint: "Arama ve filtreler yalnızca yüklenen satırlarda çalışır.",
      perPage: "Sayfa başına",
      page: "Sayfa {n, number} / {of, number}",
      first: "İlk sayfa",
      previous: "Önceki",
      next: "Sonraki",
      last: "Son sayfa",
      clearFilters: "Filtreleri temizle",
      clearFilter: "Filtreyi kaldır",
      sortAscending: "Artan sırala",
      sortDescending: "Azalan sırala",
      clearSort: "Sıralamayı kaldır",
      columns: "Sütunlar",
      visibleColumns: "Görünen sütunlar",
      search: "Ara",
      searchBy: "{columns} ara",
      selectAllRows: "Tüm satırları seç",
      selectRow: "Satırı seç",
      selectRowNamed: "{name} satırını seç",
      selectHint:
        "Birkaç satırda birlikte işlem yapmak için satırları işaretleyin.",
      selectedCount: "{n, plural, other {# seçili}}",
      clearSelection: "Seçimi kaldır",
      selectAllInFilter: "Bu filtredeki tüm {n, number} satırı seç",
      noMatches: "Filtrelerle eşleşen sonuç yok.",
      noRows: "Henüz kayıt yok.",
    },
    navigation: {
      today: "Bugün",
      "front-office": "Ön büro",
      reservations: "Rezervasyonlar",
      guests: "Misafirler",
      "room-calendar": "Oda takvimi",
      rooms: "Odalar",
      arrivals: "Girişler",
      departures: "Çıkışlar",
      "close-day": "Günü kapat",
      "roll-call": "Yoklama",
      "guest-experience": "Misafir deneyimi",
      housekeeping: "Kat hizmetleri",
      maintenance: "Bakım",
      tasks: "Görevler",
      "food-and-beverage": "Yiyecek içecek",
      inventory: "Stok",
      procurement: "Satın alma",
      finance: "Finans",
      people: "Ekip",
      hr: "İnsan kaynakları",
      analytics: "Analitik",
      crm: "Müşteriler",
      distribution: "Dağıtım",
      loyalty: "Sadakat",
      resources: "Kaynaklar",
      portfolio: "Tüm Tesisler",
      configuration: "Ayarlar",
      integrations: "Entegrasyonlar",
      branding: "Marka",
      "data-export": "Veri dışa aktarma",
      compliance: "Uyum (Türkiye)",
      import: "İçe aktarma",
      ledger: "Defter",
      "audit-log": "Denetim kaydı",
    },
    screenSummary: {
      "guest-experience":
        "Konuk ve sakin talepleri, duyurular ve hizmet takibi.",
      housekeeping: "Oda durumu, temizlik planı ve görev atamaları.",
      "food-and-beverage":
        "Siparişler, mutfak panosu, menüler ve reçeteler, öğün planları; siparişi misafirin folyosuna yazma.",
      inventory:
        "Stok hareketleri, sayımlar ve satın alma sonraki bir sürümde yapılacak. Sizin tarafınızda önceden kurulması gereken bir şey yok.",
      procurement:
        "Tedarikçiler, satın alma talepleri, siparişler, mal kabul ve üçlü fatura eşleştirme.",
      people: "Personel kayıtları, vardiyalar ve yetkilendirme.",
      hr: "Personel sözleşmeleri, haftalık vardiya çizelgesi, izinler ve bordro.",
      analytics: "Doluluk, gelir ve operasyon raporları.",
      crm: "Şirket ve acenta hesapları, pazarlama onayı, segmentler, kampanyalar ve misafir geri bildirimi.",
      distribution:
        "Fiyat planları, kısıtlar, kanal bağlantıları ve 30-60-90 günlük gelir tahmini.",
      "data-export":
        "İsteğe bağlı ve zamanlanmış veri dışa aktarma kayıtları ve indirmeler.",
    },
    planned: "Daha sonra gelecek",
    plannedLead: "Henüz kullanılamıyor.",
    plannedBadge: "Yakında",
    notEntitledTitle: "Bu modül aboneliğinizde yok",
    notEntitledDescription:
      "Organizasyonunuz bu modüle abone olduğunda ve tesiste etkinleştirildiğinde burada görünür.",
    closeDialog: "Kapat",
    dialogNoteTitle: "Not",
    dialogTagRequired: "Zorunlu",
    dialogTagOptional: "İsteğe bağlı",
    dialogQuickPicks: "Hızlı seçim",
    denied: {
      notReachableTitle: "Bu tesisi açamazsınız",
      notReachableDescription:
        "Bağlantıdaki tesis mevcut değil ya da artık erişiminiz yok. Üstteki tesis menüsünden birini seçin veya Bugün'e dönün.",
      notSubscribedTitle: "Bu modül aboneliğinizde yok",
      notSubscribedDescription:
        "Organizasyonunuzun aboneliği bunu içermiyor, bu yüzden organizasyonda kimse açamaz. Organizasyonunuzun bir Sahibi, eklenmesi için Prizic ile görüşebilir.",
      notEnabledTitle: "Bu modül bu tesiste açık değil",
      notEnabledDescription:
        "Organizasyonunuzda var, ancak bu tesiste açılmamış. Birden fazla tesiste çalışıyorsanız üstteki menüden başka bir tesis seçin. Organizasyonunuzun bir Sahibi, bu tesiste açılması için Prizic'ten isteyebilir.",
      noPermissionTitle: "Rolünüz bu sayfayı açamıyor",
      noPermissionDescription:
        "{page} için “{permission}” yetkisi gerekiyor ve rolünüzde yok. Organizasyonunuzda personeli yöneten kişiden bunu rolünüze eklemesini isteyin.",
      noPermissionAnyDescription:
        "{page}, {permissions} yetkilerinden herhangi birine sahip bir rol için açılır; rolünüzde bunların hiçbiri yok. Gerekiyorsa Organizasyonunuzda personeli yöneten kişiden rolünüze bunlardan birini eklemesini isteyin.",
      permissionQuoted: "“{name}”",
      openTitle: "Bu sayfa şu anda kullanılamıyor",
      openDescription:
        "Artık sizi engelleyen bir şey yok. Sayfayı yenileyin; yine açılmazsa Sahibinize veya bir Müdüre bildirin.",
      notOrganizationWideTitle: "Defter, Organizasyonun tamamını gerektirir",
      notOrganizationWideDescription:
        "Defter kayıtları bir tesise değil Organizasyona aittir; bu yüzden yalnızca deftere okuma yetkisi taşıyan ve tüm tesislere erişimi olan bir rolde açılır. Sizin erişiminiz bazı tesislerle sınırlı. Organizasyonunuzda personeli yöneten kişiye danışın.",
      goToToday: "Bugün'e git",
      goToPage: "{page} sayfasına git",
      thisPage: "Bu sayfa",
    },
    ledger: {
      for: "{organization} defteri",
      lag: "Kayıtlar, Folio'ya bir ücret ya da ödeme işlendikten kısa süre sonra deftere geçer.",
      viewsLabel: "Defter görünümleri",
      journalTab: "Yevmiye",
      accountsTab: "Hesaplar",
      filtersLabel: "Defteri filtrele",
      account: "Hesap",
      allAccounts: "Tüm hesaplar",
      source: "Kaynak",
      allSources: "Tüm kaynaklar",
      currency: "Para birimi",
      allCurrencies: "Tüm para birimleri",
      number: "No",
      date: "Tarih",
      description: "Açıklama",
      amount: "Tutar",
      sourceFolioLine: "Folio satırı",
      emptyTitle: "Henüz kayıt yok",
      emptyDescription:
        "Bir Folio'ya ücret ya da ödeme işlendikten sonra kayıtlar burada görünür.",
      noMatchTitle: "Eşleşen kayıt yok",
      noMatchDescription:
        "Tarih aralığını genişletin ya da bir filtreyi kaldırın.",
      older: "Daha eski kayıtlar",
      newest: "En yeni kayıtlar",
      entryTitle: "Kayıt {number}",
      entryDate: "Kayıt tarihi",
      postedAt: "Deftere geçirildi",
      entrySource: "Kaynak",
      debit: "Borç",
      credit: "Alacak",
      accountColumn: "Hesap",
      balanced: "Borç ve alacak eşit: {amount}",
      openFolio: "Folio'yu aç",
      folioNotOpenable: "Bu kaydın geldiği Folio'yu açma yetkiniz yok.",
      entryMissingTitle: "Bu kayıt burada yok",
      entryMissingDescription:
        "Kayıt mevcut değil ya da okuyabileceğiniz bir kayıt değil.",
      accountCode: "Kod",
      accountName: "Hesap",
      accountType: "Tür",
      debits: "Borç",
      credits: "Alacak",
      balance: "Bakiye",
      types: {
        asset: "Varlık",
        liability: "Yükümlülük",
        equity: "Özkaynak",
        revenue: "Gelir",
        expense: "Gider",
      },
      accountsEmptyTitle: "Henüz hesap yok",
      accountsEmptyDescription:
        "Hesap planı, ilk Folio satırı işlendiğinde oluşturulur.",
      inCurrency:
        "Tutarlar {currency} cinsindendir. Farklı para birimleri hiçbir zaman toplanmaz.",
      statementsTab: "Raporlar",
      periodsTab: "Dönemler",
      receivablesTab: "Alacaklar",
      payablesTab: "Borçlar",
      cancel: "Vazgeç",
      saving: "Kaydediliyor…",
      reason: "Gerekçe",
      reasonHint: "Adınızla birlikte denetim kaydına yazılır.",
      report: "Rapor",
      from: "Başlangıç",
      to: "Bitiş",
      asOf: "Tarihi itibarıyla",
      showReport: "Göster",
      status: "Durum",
      allStatuses: "Tüm durumlar",
      total: "Toplam",
      opening: "Açılış",
      period: "Dönem",
      closing: "Kapanış",
      revenue: "Gelirler",
      expenses: "Giderler",
      totalRevenue: "Toplam gelir",
      totalExpenses: "Toplam gider",
      netIncome: "Net kâr",
      assets: "Varlıklar",
      liabilities: "Borçlar",
      equity: "Özkaynak",
      currentEarnings: "Özkaynağa henüz kapatılmamış kazanç",
      totalAssets: "Toplam varlıklar",
      totalLiabilities: "Toplam borçlar",
      totalEquity: "Toplam özkaynak",
      totalLiabilitiesAndEquity: "Toplam borç ve özkaynak",
      customer: "Müşteri",
      supplier: "Tedarikçi",
      paid: "Ödenen",
      outstanding: "Kalan",
      overdue: "Vadesi geçti",
      paymentSubmit: "Ödemeyi kaydet",
      method: "Yöntem",
      reference: "Referans",
      paidOn: "Ödeme tarihi",
      taxId: "Vergi numarası (isteğe bağlı)",
      dueOn: "Vade tarihi",
      issuedOn: "Düzenlenme tarihi",
      billedOn: "Fatura tarihi",
      invoiceNumber: "Fatura numarası",
      billNumber: "Fatura numarası",
      perCurrencyNote:
        "Her para birimi kendi tutarlarıyla listelenir, birbirine eklenmez.",
      pickAccount: "Hesap seçin",
      statementsEmptyTitle: "Henüz raporlanacak bir şey yok",
      statementsEmptyDescription: "Defterde bir kayıt olunca raporlar görünür.",
      trialBalanced: "Her sütunda borç ve alacak eşit.",
      trialUnbalanced:
        "Borç ve alacak farklı. Bu hiç olmamalı: destekle iletişime geçin.",
      sheetBalanced: "Varlıklar, borçlar ile özkaynağın toplamına eşit.",
      sheetUnbalanced:
        "Varlıklar ile borç ve özkaynak toplamı farklı. Bu hiç olmamalı: destekle iletişime geçin.",
      agingEmptyTitle: "Borç yok",
      agingEmptyDescription: "{day} tarihinde kalan bir tutar yoktu.",
      reports: {
        trial: "Mizan",
        profit: "Gelir tablosu",
        balance: "Bilanço",
        receivablesAging: "Alacak yaşlandırma",
        payablesAging: "Borç yaşlandırma",
      },
      bucket: {
        current: "Vadesi gelmedi",
        days1to30: "1–30 gün",
        days31to60: "31–60 gün",
        days61to90: "61–90 gün",
        over90: "90 günden fazla",
      },
      adjustTrigger: "Yeni düzeltme kaydı",
      adjustEyebrow: "Düzeltme kaydı",
      adjustTitle: "Düzeltme kaydı gir",
      adjustDebit: "Borç hesabı",
      adjustCredit: "Alacak hesabı",
      adjustDate: "Kayıt tarihi",
      adjustMemo: "Ne ve neden",
      adjustMemoHint: "En az üç karakter. Kayıtta kalıcı olarak durur.",
      adjustSubmit: "Kaydı gir",
      reverseTrigger: "Bu kaydı ters çevir",
      reverseEyebrow: "Kaydı ters çevir",
      reverseTitle: "Bu kaydı ters çevir",
      reverseEffect:
        "Aşağıdaki tarihe ayna bir kayıt girilir. İkisi de yevmiyede kalır; hiçbir şey silinmez.",
      reverseDate: "Ters kaydın tarihi",
      reverseSubmit: "Ters kaydı gir",
      reversalOf: "Bu kayıt önceki bir kaydı ters çeviriyor.",
      reversedBy: "Bu kayıt ters çevrildi.",
      redatedFrom:
        "{day} için girildi; o gün kapalı bir dönemde olduğundan ilk açık günü taşıyor.",
      reversedMarker: "Ters çevrildi",
      reversalMarker: "Ters kayıt",
      sources: {
        manual_adjustment: "Düzeltme kaydı",
        journal_reversal: "Ters kayıt",
        payroll_run: "Bordro",
        ar_invoice: "Müşteri faturası",
        ar_allocation: "Müşteri tahsilatı",
        ar_invoice_void: "Müşteri faturası iptali",
        ap_bill: "Tedarikçi faturası",
        ap_allocation: "Tedarikçi ödemesi",
        ap_bill_void: "Tedarikçi faturası iptali",
      },
      periodNew: "Yeni dönem",
      periodNewTitle: "Muhasebe dönemi oluştur",
      periodEyebrow: "Muhasebe dönemi",
      periodCreate: "Dönemi oluştur",
      periodCode: "Kod",
      periodCodeHint: "Yalnızca harf, rakam ve . _ -; örneğin 2026-10.",
      periodName: "Ad",
      periodStarts: "İlk gün",
      periodEnds: "Son gün",
      periodSpan: "Tarihler",
      periodSnapshot: "Kapandığında",
      periodsEmptyTitle: "Henüz dönem yok",
      periodsEmptyDescription:
        "Kapattığınız her ay ya da yıl için bir dönem oluşturun. Biri kapanana kadar kayıtlar her güne tarihlenebilir.",
      periodStatus: {
        open: "Açık",
        closed: "Kapalı",
      },
      reopenedBecause: "Yeniden açıldı: {reason}",
      snapshotLine:
        "{count, plural, one {# kayıt} other {# kayıt}} · {amount} borçlandırıldı",
      close: "Kapat",
      closeEyebrow: "Dönemi kapat",
      closeTitle: "{name} dönemini kapat",
      closeEffect:
        "Bundan sonra kimse bu dönem içine tarihli kayıt giremez. Sistemin bu günler için yaptığı kayıtlar ilk açık güne tarihlenir.",
      closeNotEnded: "Bu dönem henüz bitmedi, bu yüzden kapatılamaz.",
      closeNote: "Not (isteğe bağlı)",
      closeSubmit: "Dönemi kapat",
      reopen: "Yeniden aç",
      reopenEyebrow: "Dönemi yeniden aç",
      reopenTitle: "{name} dönemini yeniden aç",
      reopenEffect:
        "Bu döneme yeniden kayıt girilebilir. Girilmiş hiçbir şey değişmez ve yeniden açma kaydedilir.",
      reopenSubmit: "Dönemi yeniden aç",
      invoiceNew: "Yeni fatura",
      invoiceNewTitle: "Müşteri faturası kaydet",
      invoiceEyebrow: "Alacak",
      invoiceCreate: "Faturayı kaydet",
      billNew: "Yeni fatura",
      billNewTitle: "Tedarikçi faturası kaydet",
      billEyebrow: "Borç",
      billCreate: "Faturayı kaydet",
      invoicesEmptyTitle: "Müşteri faturası yok",
      invoicesEmptyDescription:
        "Şirket ve acentelere kesilen faturalar, her birine karşı yapılan ödemelerle burada görünür.",
      billsEmptyTitle: "Tedarikçi faturası yok",
      billsEmptyDescription:
        "Tedarikçilerden gelen faturalar, her birine karşı yapılan ödemelerle burada görünür.",
      documentStatus: {
        open: "Açık",
        partially_paid: "Kısmen ödendi",
        paid: "Ödendi",
        voided: "İptal edildi",
      },
      paymentReceived: "Alınan ödeme",
      paymentMade: "Yapılan ödeme",
      receivePayment: "Ödeme kaydet",
      makePayment: "Ödeme kaydet",
      outstandingHint: "{amount} hâlâ kalan tutar.",
      void: "İptal et",
      voidEyebrow: "Belgeyi iptal et",
      voidTitle: "{number} belgesini iptal et",
      voidEffect:
        "Ayna bir kayıt girilir. Yalnızca hiç ödeme yapılmamış bir belge iptal edilebilir.",
      voidDate: "İptal tarihi",
      voidSubmit: "İptal et",
      methods: {
        cash: "Nakit",
        bank_transfer: "Havale / EFT",
        card: "Kart",
      },
      outcome: {
        periodClosed:
          "Bu tarih kapalı bir dönemin içinde. Daha geç bir tarih seçin ya da dönemi yeniden açın.",
        invalidInput:
          "Formdaki bir şey kabul edilemiyor. Tarihleri, tutarı ve adları kontrol edin.",
        notReversible:
          "Bu kayıt bir belgeden geliyor ve yapıldığı yerde düzeltilir.",
        alreadyDone:
          "Bu zaten yapılmış ya da aynı ödeme anahtarı farklı bilgilerle kullanılmış.",
        wrongState:
          "Bu işlem şu anki durumunda yapılamaz: kapatılmış, ödenmiş ya da iptal edilmiş olabilir.",
        overOutstanding: "Bu, kalan tutardan fazla.",
        unbalanced: "Borç ve alacak eşit değil.",
        notAllowed: "Bunu burada yapamazsınız ya da artık yok.",
        amountFormat: "Tutarı sayı olarak yazın, örneğin 250,00.",
        amountDecimals:
          "Bu para biriminde yazdığınızdan az ondalık basamak var.",
        amountSize: "Bu tutar çok büyük.",
        amountZero: "Tutar sıfırdan büyük olmalı.",
        fieldMissing: "Zorunlu tüm alanları doldurun.",
        dayInvalid: "Tarihlerden biri gerçek bir tarih değil.",
        currencyInvalid: "Para birimi üç büyük harftir, örneğin TRY.",
        sameAccount: "İki farklı hesap seçin.",
        failed:
          "Bir şeyler ters gitti ve hiçbir şey kaydedilmedi. Tekrar deneyin; sürerse destekle iletişime geçin.",
      },
      accountNames: {
        "1000": "Kasa",
        "1010": "Banka hesabı",
        "1020": "Kart tahsilat hesabı",
        "1200": "Müşteri alacakları",
        "4000": "Konaklama gelirleri",
        "4100": "Diğer gelirler",
        "1210": "Ticari alacaklar",
        "1250": "Folyo devir hesabı",
        "2000": "Ticari borçlar",
        "2100": "Ödenecek maaşlar",
        "2110": "Ödenecek vergi ve sigorta primleri",
        "2200": "Ödenecek vergiler",
        "2300": "Alınan depozitolar",
        "3000": "Sermaye",
        "4900": "İndirimler",
        "5000": "Genel giderler",
        "5100": "Maaş ve ücret giderleri",
      },
    },
    notFound: {
      pageTitle: "Sayfa bulunamadı",
      title: "Böyle bir sayfa yok",
      description:
        "Bu adres bir sayfaya çıkmıyor. Yazım hatası olup olmadığına bakın veya Bugün'e dönün.",
    },
    sessionEnded: {
      title: "Oturumunuz kapandı",
      description:
        "Oturumunuz sona erdi, yeniden oturum açana kadar burada hiçbir şey kaydedilmez. Oturum açtığınızda bu sayfaya dönersiniz.",
    },
    signInThrottledAfter:
      "Çok fazla deneme yapıldı. {seconds} saniye sonra tekrar deneyin.",
    signInContinue: "Kaldığınız yerden devam etmek için oturum açın.",
    useAnotherAccount: "Başka bir hesap kullan",
    signOut: "Oturumu kapat",
    signingOut: "Oturum kapatılıyor",
    signOutFailed: "Oturum kapatılamadı. Yeniden deneyin.",
    requestUnavailable:
      "İşlem tamamlanamadı. Bağlantınızı kontrol edip yeniden deneyin.",
    openAuthenticator: "Kimlik doğrulama uygulamasında aç",
    copyCodes: "Kodları kopyala",
    copiedCodes: "Kopyalandı",
    copyFailed: "Kopyalanamadı. Kodları elle seçin.",
    downloadCodes: "Kodları indir",
    codesSaved: "Bu kodları sakladım",
    backupCodesLeave:
      "Yedek kodlarınız henüz kaydedilmedi ve tekrar gösterilmeyecek. Yine de ayrılmak istiyor musunuz?",
    twoFactorTurnedOn:
      "İki adımlı doğrulama açık. Artık giriş yaparken kod istenecek.",
    twoFactorTurnedOff:
      "İki adımlı doğrulama kapalı. Giriş yaparken yalnızca parolanız istenir.",
    twoFactorOffConsequence:
      "Kapatırsanız parolanızı bilen herkes sizin adınıza giriş yapabilir.",
    unsavedChanges:
      "Kaydedilmemiş değişiklikleriniz var. Kaydetmeden ayrılmak istiyor musunuz?",
    errorBoundary: errorBoundary.tr,
    auditFiltersToggle:
      "{count, plural, =0 {Filtreler} other {Filtreler ({count})}}",
  },
  en: {
    productName: "Ranza",
    skip: "Skip to content",
    languageLabel: "Language",
    today: "Today",
    propertySwitcher: "Properties",
    chooseProperty: "Choose a Property",
    billingNotice: {
      title: "Payment for {organization} is overdue",
      description:
        "Everything in the Workspace keeps working for now. Please settle the payment.",
    },
    mainNavigation: "Main navigation",
    navigationSections: {
      operations: "Operations",
      management: "Management",
      system: "System",
    },
    sections: "Sections",
    breadcrumb: "Breadcrumb",
    back: "Back",
    collapse: "Collapse sidebar",
    expand: "Expand sidebar",
    workspaceBadge: "Workspace",
    account: "Account",
    organization: "Organization",
    property: "Property",
    noPropertyTitle: "You are not assigned to a Property yet",
    noPropertyDescription:
      "A manager in your Organization assigns you to a Property, and it appears here.",
    signInSummary: "Sign in to run your Properties.",
    authSlogan: "Hospitality, refined.",
    authSubSlogan:
      "Dedicated workspace for properties, residents, reservations, and folios.",
    welcomeBack: "Welcome back",
    email: "Email",
    password: "Password",
    showPassword: "Show password",
    hidePassword: "Hide password",
    signIn: "Sign in",
    signingIn: "Signing in",
    signInFailed:
      "That email and password did not match. Check both and try again. Forgotten your password? Contact Prizic support.",
    signInThrottled: "Too many attempts. Try again shortly.",
    signInUnavailable: "Signing in isn't working right now. Try again shortly.",
    signInHelp:
      "Forgot your password, or can't sign in? Contact Prizic support.",
    forgotPassword: "Forgot password?",
    suspendedTitle: "Your account is suspended",
    suspendedSummary:
      "A Prizic administrator has suspended this account, so it cannot reach anything at the moment. If you think this is a mistake, contact your Organization or Prizic support.",
    forgotTitle: "Reset your password",
    forgotSummary:
      "Enter the email address you sign in with. If it belongs to an account, we will send a link to choose a new password.",
    forgotSubmit: "Send reset link",
    forgotSubmitting: "Sending…",
    forgotSent:
      "If an account exists for that address, a reset link is on its way. It works for {minutes} minutes. Check your spam folder if it does not arrive.",
    forgotUnavailable:
      "We can't send reset links right now. Try again shortly.",
    recoveryEmailMissing: "Enter your email address.",
    resetTitle: "Choose a new password",
    resetSummary:
      "Pick a password you have not used elsewhere. Signing in on other devices will end when you save it.",
    newPassword: "New password",
    confirmPassword: "Repeat the new password",
    resetSubmit: "Save new password",
    resetSubmitting: "Saving…",
    resetMismatch: "The two passwords are not the same.",
    resetTooShort: "Use at least {min} characters.",
    resetInvalidLink:
      "This link has expired or has already been used. Ask for a new one.",
    resetUnavailable: "We couldn't save the new password. Try again shortly.",
    requestNewLink: "Ask for a new link",
    resetDone: "Your password was changed. Sign in with the new one.",
    backToSignIn: "Back to sign in",

    challengeTitle: "Second step",
    challengeSummary: "Enter the 6-digit code from your authenticator app.",
    challengeBackupSummary: "Enter one of your backup codes.",
    useBackupCode: "Use a backup code instead",
    useAuthenticatorCode: "Use the code from your authenticator app",
    code: "Code",
    verify: "Verify",
    challengeFailed: "That code is not valid.",
    challengeExpired:
      "Too many codes were tried, or too much time passed. Sign in again to enter a new code.",

    security: "Security",
    securitySummary: "Manage how you sign in.",
    twoFactor: "Two-step verification",
    twoFactorOn: "On",
    twoFactorOff: "Off",
    twoFactorSummary:
      "When on, signing in asks for a code from your authenticator app as well as your password.",
    securityForgotten:
      "Forgotten your password? Sign out and use “Forgot password?” on the sign-in page.",
    changePassword: "Password",
    changePasswordSummary:
      "Changing your password signs you out on every device except this one.",
    currentPassword: "Current password",
    changePasswordSubmit: "Change password",
    changePasswordSubmitting: "Changing…",
    passwordChanged:
      "Your password was changed. Your other devices were signed out.",
    currentPasswordWrong: "The current password is not right.",
    passwordTooLong: "Use at most {max} characters.",
    enable: "Turn on",
    disable: "Turn off",
    confirmWithPassword: "Confirm with your password",
    scanHint:
      "Scan this code with your authenticator app, or type the setup key below by hand, then enter the code the app shows.",
    scanQrLabel: "QR code for your authenticator app",
    mfaRequiredTitle: "Turn on two-step verification to continue",
    mfaRequiredBody:
      "Accounts that hold the Owner role must use two-step verification before they can use the workspace. Turn it on below; the rest of the workspace opens as soon as it is on.",
    mfaContinue: "Two-step verification is on. Continue to the workspace",
    secretLabel: "Setup key",
    backupCodes: "Backup codes",
    backupCodesWarning:
      "Save these now. Each one works once, and they are not shown again.",
    enrolFailed: "That password did not match.",

    frontOffice: "Front Office",
    arrivalsAt: "Arriving today at",
    departuresAt: "Leaving today at",
    noFinanceTitle: "Finance is not open at this Property",
    noFinanceDescription:
      "It appears here once your Organization's Subscription includes it and the Property has it enabled.",
    noArrivalsTitle: "No arrivals today",
    noArrivalsDescription: "Nobody is booked to arrive at this Property today.",
    arrivalsElsewhere:
      "Looking for a booking that is not here? Search all reservations.",
    newBooking: "New booking",
    arrivalNightsUntil:
      "{count, plural, one {# night} other {# nights}}, until {date}",
    openEnded: "Open-ended",
    checkIn: "Check in",
    checkingIn: "Checking in",
    checkedIn: "Checked in",
    unitUnavailable: "That Unit is occupied for those nights.",
    unitOccupied:
      "Somebody is still staying in that Unit. Check them out first, or put this Guest in another Unit.",
    unitNotInService:
      "That Unit is blocked or out of order. Unblock it or return it to service, or put this Guest in another Unit.",
    blockReasonPlaceholder: "For example: held for a group",
    roomNotReady:
      "This room isn't ready yet — it hasn't been cleaned, or it's waiting for inspection.",
    roomNotReadyDirty: "{room} has not been cleaned yet.",
    roomNotReadyInspection: "{room} is clean and waiting for inspection.",
    checkInFor: "Check in {guest}",
    checkInAnyway: "Check in anyway",
    notNow: "Not now",
    ready: "Ready",
    notReady: "Not ready",
    refusalUnreachable:
      "This is no longer available to you. Reload the list to see where it stands.",
    refusalNotPermitted:
      "Your role does not include this action. Ask a manager to do it, or to change your access.",
    refusalAlreadyCheckedIn:
      "This Guest is already checked in. Reload the list to see them in house.",
    refusalAlreadyCheckedOut:
      "This Guest has already checked out. Reload the list.",
    refusalWithdrawn:
      "This booking was cancelled or marked a no-show, so there is nothing to do here. Reload the list.",
    refusalNotConfirmed:
      "This booking has not been confirmed, so the Guest cannot be checked in yet. Ask a manager to confirm it first.",
    refusalNightsPassed:
      "Every night of this booking has passed, so the Guest cannot be checked in. Mark it a no-show, or change the dates if they are still coming.",
    refusalNotStarted:
      "This booking's first night has not come, so it cannot be marked a no-show. Cancel it with a reason instead.",
    refusalDayClosed:
      "The business day closed while you were doing this, and nothing was changed. Press the button again to do it on the new day.",
    refusalBookingMismatch:
      "The booking behind this stay is not checked in, so the stay cannot be checked out from here. Ask a manager to correct it.",
    refusalSignedOut:
      "Your session has ended. Sign in again to continue; nothing was changed.",
    refusalFailed:
      "Something went wrong on our side and nothing was changed. Try again; if it keeps happening, tell a manager.",
    checkInTooEarly:
      "This booking hasn't started yet — its first night is a later business day. Check the Guest in on that day, or change the booking to start today.",
    undoCheckIn: "Undo check-in",
    undoingCheckIn: "Undoing",
    undoCheckInFor: "Undo check-in for {guest}",
    undoCheckInTitle: "Undo this check-in?",
    undoCheckInSummary:
      "The Stay is cancelled and the Reservation becomes arrivable again. Nothing is deleted — the withdrawn check-in stays on the record.",
    keepCheckIn: "Keep check-in",
    reason: "Reason",
    reasonHint: "Recorded with the withdrawal and kept.",
    reasonTooShort:
      "{min, plural, one {A reason of at least # character is needed.} other {A reason of at least # characters is needed.}}",
    reasonTooLong:
      "{max, plural, one {A reason cannot be longer than # character.} other {A reason cannot be longer than # characters.}}",
    undoCheckInRefused: "That check-in cannot be withdrawn.",
    undoCheckInWhy: "Why is it being undone?",
    undoCheckInReasonExample: "For example: Checked in to the wrong room",
    stayHasCharges:
      "Charges have been posted to this Stay, so it counts as having happened and the check-in can't be undone. Correct the charges in Finance.",
    checkInDayClosed:
      "The business day this check-in was made on has been closed, so it can't be withdrawn. If the Guest is not staying, check them out on the departures screen.",
    checkInMoved:
      "The Guest has been moved to another room since they checked in, so it can't be withdrawn. If they are not staying, check them out on the departures screen.",
    undoCheckOut: "Undo check-out",
    undoingCheckOut: "Undoing",
    undoCheckOutFor: "Undo check-out for {guest}",
    undoCheckOutTitle: "Undo this check-out?",
    undoCheckOutSummary:
      "The Guest is in house again, due out on their planned day. The Folio the check-out closed is opened again; no line is removed. The reversal and its reason stay on the record. Any payment-plan instalments the check-out withdrew do not come back; a plan is set up again by a person, once the Guest is in house.",
    keepCheckOut: "Keep check-out",
    undoCheckOutWhy: "Why is the check-out being undone?",
    undoCheckOutReasonExample: "For example: Checked out the wrong Guest",
    undoCheckOutRefused: "That check-out cannot be undone.",
    undoCheckOutNotDeparted:
      "That Guest already shows as in house. Refresh the page.",
    undoCheckOutDayClosed:
      "The day the Guest left on has been closed, so the check-out cannot be undone. Reopen the day first.",
    undoCheckOutUnitTaken:
      "The room now has another Guest, or is promised to another booking, so this Guest cannot come back for those nights. Free the room or move the Guest first.",
    undoCheckOutFolioClosedSince:
      "Finance closed this Folio after the check-out, and undoing does not open it. Open the Folio in Finance, then try again.",
    undoCheckOutFailed:
      "The check-out could not be undone: something went wrong, and it was recorded. Try again in a moment.",
    stayType: { guest: "Guest stay", resident: "Resident stay" },
    unitType: {
      room: "Room",
      bed: "Bed",
      apartment: "Apartment",
      suite: "Suite",
    },
    reservationStatus: {
      requested: "Requested",
      confirmed: "Confirmed",
      cancelled: "Cancelled",
      no_show: "No show",
      checked_in: "Checked in",
      checked_out: "Checked out",
    },
    arrivals: "Arrivals",
    departures: "Departures",
    guest: "Guest",
    period: "Stay",
    unit: "Unit",
    roomWord: "Room",
    action: "Action",
    status: "Status",
    departure: "Departure",
    overdue: "Overdue",
    onTime: "Today",
    checkOut: "Check out",
    checkingOut: "Checking out",
    awaitingConfirmation: "Awaiting confirmation",
    occupiedDueOut: "Occupied — due out today",
    occupied: "Occupied",
    occupiedOverstay: "Occupied — overstaying",
    cancelBooking: "Cancel booking",
    cancelBookingTitle: "Cancel this booking",
    cancelBookingSummary:
      "The nights are freed and can be sold again. Cancelling charges nothing and refunds nothing. It cannot be taken back: to restore it, make a new booking, which has a new reference.",
    noShowTitle: "Mark as a no-show",
    noShowSummary:
      "The Guest did not come. The nights are freed and nothing is charged. This cannot be taken back: to restore the booking, make a new one, which has a new reference.",
    cancelReasonGuest: "Guest asked to cancel",
    cancelReasonUnconfirmed: "Guest did not confirm",
    cancelReasonError: "Booked in error",
    cancelReasonDuplicate: "Duplicate booking",
    cancelReasonRoom: "Room not available",
    noShowExpectedPassed: "Their expected arrival, {time}, has passed.",
    noShowExpectedPending:
      "They said they would arrive at {time}, which has not passed yet.",
    noShowExpectedGiven: "Their expected arrival was {time}.",
    endBookingReasonHint: "Recorded with the booking and kept.",
    cancelReasonExample: "For example: Guest asked to cancel by phone",
    markNoShow: "Mark as no-show",
    keepBooking: "Keep the booking",
    checkOutTakePayment: "Take payment",
    checkOutTakePaymentNow: "Take payment",
    checkOutPaymentHint:
      "Settle it here, then check out. The payment goes on the Folio.",
    checkOutPaymentChooseMethod: "Choose how it was paid",
    checkOutPaymentTooMuch:
      "That is more than is owed. Record a deposit from the Folio instead.",
    checkOutPaymentTaken: "Payment of {amount} recorded.",
    checkOutPaymentDescription: "Payment at check-out",
    reinstateBooking: "Reinstate booking",
    reinstateBookingTitle: "Reinstate booking",
    reinstateBookingSummary:
      "The booking is confirmed again on the same nights, in the same room, at the same price. Instalments of a payment plan that the cancellation withdrew do not come back.",
    reinstateBookingWhy: "Why is it being reinstated?",
    reinstateBookingReasonExample:
      "The Guest rang back and still wants the room",
    reinstatingBooking: "Reinstating…",
    keepWithdrawn: "Leave it as it is",
    reinstateRefused: "You cannot reinstate this booking.",
    reinstateNotWithdrawn:
      "That booking is no longer cancelled. Refresh the page.",
    reinstateNightsPassed:
      "Every night of this booking has passed, so it cannot be reinstated. Make a new booking instead.",
    reinstateUnitTaken:
      "The room has been given to somebody else over those nights. Make a new booking in another room.",
    reinstateUnitNotInService:
      "The room is out of service or blocked. Make a new booking in another room.",
    reinstateNotAdmitted:
      "The room no longer admits this Guest, so the booking cannot be reinstated.",
    reinstateFailed:
      "The booking could not be reinstated: something went wrong, and it was recorded. Try again in a moment.",
    saving: "Saving…",
    checkInBlocked: {
      not_confirmed: "Only a request. Cancel it and take the booking again.",
      unit_blocked: "The Unit is blocked. Unblock it or choose another.",
      unit_out_of_service: "The Unit is out of order. Choose another.",
      unit_occupied: "Somebody is still in the room. Check them out first.",
    },
    arrivalNightsPassedHint:
      "Every night has passed. Mark it a no-show or cancel it; if the Guest has come after all, change the booking first.",
    checkOutFor: "Check {guest} out",
    checkOutInDepartures: "Check out (opens Departures)",
    checkOutTitle: "Check out",
    checkOutSummary: "Review the bill, then confirm the check-out.",
    checkOutFinal: "A check-out cannot be taken back.",
    checkOutFinalDirty:
      "A check-out cannot be taken back. The room is marked dirty and can be let again once housekeeping has cleaned it.",
    checkOutOverdue:
      "This Guest is {count, plural, one {# day} other {# days}} overdue, since {date}. The departure is recorded as today, and the nights since then are charged to the bill.",
    checkOutOverdueUnpriced:
      "This Guest is {count, plural, one {# day} other {# days}} overdue, since {date}. The departure is recorded as today. The booking has no price, so nothing is charged for the extra nights.",
    checkOutOwesFirst:
      "{balance} is owed. Collect payment on the Folio first, or leave it open with a reason.",
    checkOutStatusEarly: "Leaving early",
    checkOutStatusOnSchedule: "On schedule",
    checkOutStatusOwed: "Owed",
    checkOutStatusSettled: "Nothing owed",
    reviewFolioNewTab: "Open the Folio in a new tab",
    confirmCheckOut: "Confirm check-out",
    keepInHouse: "Keep in house",
    plannedDeparture: "Planned departure",
    plannedFor: "Planned {date}",
    noFolio: "No Folio",
    reviewFolio: "Open the Folio",
    checkOutEarlyAcknowledge:
      "The Guest is leaving before their planned departure on {date}.",
    checkOutEarlyRequired: "Confirm that the Guest is leaving early.",
    checkOutBalanceReason: "Why the balance stays open",
    checkOutNightsToCharge: "Charged at check-out",
    checkOutPendingNights:
      "{count, plural, one {# night} other {# nights}} · {amount}",
    checkOutUnpriced:
      "This booking was taken without a price, so its nights are not charged.",
    balanceAfterCheckOut: "Balance after check-out",
    checkOutBalanceHint:
      "The Folio stays open with {balance} on it, and your reason is recorded. A payment is recorded on the Folio.",
    checkOutBalanceReasonRequired:
      "The Folio has a balance. Say why it stays open.",
    checkOutFolioChanged:
      "Something was posted to the bill while you were looking. Review it again and try once more.",
    checkOutHintTickAndReason: "Tick the box and add a reason",
    checkOutHintTick: "Tick the box to continue",
    dialogHintReason: "Add a reason to continue",
    checkOutCreditLabel: "Credit on the Folio",
    checkOutDueLabel: "Due at check-out",
    checkOutNothingOwedTitle: "Nothing to pay",
    checkOutNothingOwedBody:
      "Their Folio is settled. One press and they are checked out.",
    checkOutNothingChargedTitle: "Nothing was charged",
    checkOutNothingChargedBody:
      "The Folio holds no charge. One press and they are checked out.",
    checkOutNoFolioBody:
      "There is no Folio for this stay, so there is nothing to settle.",
    checkOutReasonPlaceholder:
      "For example: Guest will pay by transfer tomorrow",
    checkOutReasonWillPayLater: "Will pay later",
    checkOutReasonCompanyInvoice: "Company invoice",
    checkOutReasonDisputed: "Disputed",
    departuresFilters: "Departure filters",
    inHouseAt: "In house at",
    departuresInHouse: "Everybody in house",
    nobodyInHouseTitle: "Nobody is in house",
    nobodyInHouseDescription:
      "No Guest is checked in at this Property right now.",
    noGuestRecorded: "No Guest recorded",
    walkIn: "No Reservation",
    showOnRoomMap: "Show on the room map",
    openReservation: "Open reservation",
    noDeparturesTitle: "No departures today",
    noDeparturesDescription: "Nobody is due to leave this Property today.",
    departuresFilteredEmptyTitle: "Nobody on this list owes anything",
    departuresFilteredEmptyHint:
      "{others, plural, =0 {Nobody else is due out either.} one {# other Guest is due out or overdue.} other {# other Guests are due out or overdue.}}",
    departuresShowAll: "Show all",
    departuresNoMatchesDue:
      "Nobody due matches. A Guest who is in house but not leaving today is under “{inHouse}”.",
    departuresChipAll: "Due and overdue",
    departuresChipOwing: "Owing",
    departuresChipOverdueOwing: "Overdue and owing",
    viewOnlyDepartures:
      "You can see who is leaving. Checking out needs the Front desk, Manager or Owner role.",
    viewOnlyArrivals:
      "You can see who is expected. Checking in needs the Front desk, Manager or Owner role.",
    earlyArrivalsTitle: "Arriving next business day",
    earlyArrivalsHint:
      "These bookings start on today's calendar date, but the business day has not turned over yet, so check-in is not open for them. To take the Guest in now, change the booking to start today.",
    earlyArrivalsChange: "Change to start today",
    earlyArrivalsChangeFor: "Change the booking of {guest} to start today",
    listUpdatedAt: "Updated {time}",
    listStale:
      "The list could not be refreshed, so what you see may be out of date.",
    roomDirty: "Dirty",
    roomAwaitingInspection: "Awaiting inspection",
    roomNeedsCleaning: "Needs cleaning",
    openInHousekeeping: "Open in Housekeeping",
    roomRowHeading: "Room",
    searchGuestRoomReference: "Search guest, room or reference",
    searchReservations: "Name, room, phone, date",
    leftToday: "Left today",
    leftAt: "Left at",
    nobodyLeftYet: "Nobody has left yet today.",
    readiness: "Readiness",
    reservation: "Reservation",
    roomAndBed: "Room and bed",
    notAssigned: "Not assigned",
    outOfOrder: "Out of order",
    outOfOrderNoReturnDate: "No return date set",
    daysLate: "{n, plural, one {# day late} other {# days late}}",
    credit: "credit",
    moreActionsFor: "More actions for {guest}",
    openFolio: "Open folio",
    leaves: "Leaves",
    overdueSince: "Overdue since {date}",
    includesNights:
      "{count, plural, one {includes # night charged at check-out} other {includes # nights charged at check-out}}",
    wasDueOn: "Was due {date}",
    overdueDays: "Overdue · {count, plural, one {# day} other {# days}}",
    bookingNotOnList:
      "That booking is not on this list: it may have ended or been withdrawn.",
    bookingNoLongerChangeable: "That booking can no longer be changed.",
    didNotArriveDays:
      "Did not arrive · {count, plural, one {# day} other {# days}}",
    wasDueToArriveOn: "Was due to arrive {date}",
    overdueNightsNote:
      "Nights up to now post at the close or at check-out, and so will the nights after.",
    untilDate: "until {date}",

    reservations: "Reservations",
    reservationsAt: "Bookings at",
    copyReference: "Copy reference",
    referenceCopied: "Copied",
    dueToday: "Due today",
    viewDetails: "View details",
    reservationDetails: "Reservation details",
    reservationHistory: "History",
    stayTimeline: "Stay timeline",
    contactDetails: "Contact details",
    financialDetails: "Billing & rate details",

    acceptInvitation: {
      summary: "{organization} has invited you to join as {role}.",
      title: {
        set_password: "Choose your password",
        sign_in: "Sign in to accept",
        accept: "Accept your invitation",
      },
      name: "Your name",
      passwordHint: "At least 8 characters. You will use it to sign in.",
      signInHint: "You already have an account for this address.",
      working: "One moment...",
      signOutAndContinue: "Sign out and continue",
      signOutFailed: "Could not sign out. Try again.",
      goToSignIn: "Go to sign in",
      submit: {
        set_password: "Set password and join",
        sign_in: "Sign in and accept",
        accept: "Accept invitation",
      },
      errors: {
        weak_password:
          "That password is too short or too long. Use 8 to 128 characters.",
        throttled: "Too many attempts. Try again in a moment.",
        account_exists:
          "An account with this address already exists. Enter the password you chose for it.",
        unavailable:
          "This did not work. Try again, and tell whoever invited you if it keeps failing.",
        secondStep:
          "This account asks for a second step that cannot be done here.",
      },
      refused: {
        unknown: {
          title: "This link does not work",
          body: "It was copied incompletely or it is not an invitation.",
          next: "Ask whoever invited you to send the whole link again.",
        },
        expired: {
          title: "This invitation has expired",
          body: "An invitation link stands for seven days.",
          next: "Ask whoever invited you for a new link. Nothing else is needed from you.",
        },
        accepted: {
          title: "This invitation was already used",
          body: "A link works once, and this one has been used.",
          next: "If that was you, sign in. If it was not, tell whoever invited you.",
        },
        withdrawn: {
          title: "This invitation was withdrawn",
          body: "The person who sent it cancelled it, or sent a newer link.",
          next: "Ask whoever invited you for a current link.",
        },
        membership_revoked: {
          title: "This access was removed",
          body: "Your place in this Organization was removed before you used the link.",
          next: "Ask an administrator of the Organization to restore it and send a new link.",
        },
        other_account: {
          title: "This invitation is for someone else",
          body: "You are signed in as a different person than the one invited.",
          next: "Sign out and this same link opens for you.",
        },
      },
    },
    staff: {
      search: "Search the team",
      showRevoked:
        "{count, plural, one {Show # person whose access was removed} other {Show # people whose access was removed}}",
      noMatch: "Nobody on the list matches “{query}”.",
      showAll: "Show everyone",
      undoUntil: "Can be undone until {until}",
      undoOver: "The {hours}-hour undo window is over",
      linkNoLonger: "No working link",
      renewLink: "New invitation link",
      addBack: "Add back",
      done: "Done",
      chooseRole: "Choose a role",
      diffAdded: "Permissions added:",
      diffRemoved: "Permissions removed:",
      showHolders: "Show the people who hold it",
      holdersMore: "and {count} more",
      rolesWithheld: "Roles above your own, such as Owner, are not offered.",
      reachWithheld:
        "“Every Property” is not offered: only the Properties you reach are listed.",
      everyProperty:
        "Every Property in this Organization, including ones added later",
      reachesNothingWarning:
        "This person will reach no Property. They can sign in, but they will see nothing until you assign one.",
      roleDescriptions: {
        owner:
          "Everything, including the Organization’s brand. Give it sparingly: an Owner can change anyone’s role.",
        manager:
          "Runs a Property day to day: bookings, rooms, rates, staff, HR and payroll, and the ledger. Cannot change the Organization’s brand.",
        front_desk:
          "Bookings, check-in and check-out, taking payments and closing the day. No payroll, ledger or staff changes.",
        housekeeping:
          "Updates room status and reports maintenance. Nothing else.",
        finance:
          "Charges, payments and their reversals, the ledger and data exports. No bookings.",
      },
      copyLink: "Copy link",
      linkCopied: "Copied",
      copyFailed: "Could not copy. Select the link and copy it by hand.",
      linkNotSent:
        "No email was sent. Copy the link and send it to the person yourself.",
      linkEmailed:
        "The link is also being emailed to {email}. Copy it only if the email does not arrive.",
      showSection: "Show section",
      allSections: "All sections",
      sections: {
        frontDesk: "Front desk",
        money: "Money",
        rooms: "Rooms and housekeeping",
        work: "Tasks and shift handover",
        guests: "Guest services",
        people: "People and HR",
        setup: "Setup and records",
      },
      revenueGateNote:
        "Also shows revenue and balances on Analytics, Today and Portfolio.",
      allowed: "Allowed",
      notAllowed: "Not allowed",
      unsavedRoles:
        "{count, plural, one {# role has unsaved changes} other {# roles have unsaved changes}}. {people, plural, =0 {Nobody holds them.} one {Saving signs out 1 person.} other {Saving signs out # people.}}",
      discardChanges: "Discard changes",
      saveChanges: "Save changes",
      confirmSaveTitle: "Save these role changes?",
      confirmSaveRoles: "You changed what {roles} may do.",
      confirmSaveNobody: "Nobody holds them yet, so nobody is signed out.",
      confirmSavePeople:
        "{people, plural, one {1 person holds} other {# people hold}} them. Saving signs them out, and they get the new permissions when they sign in again.",
      confirmRetireTitle: "Stop offering {role}?",
      retireBody:
        "{role} will no longer be offered when inviting someone or changing a role. Nobody holds it, so nobody is affected. You can offer it again at any time.",
      retireHeld:
        "{count, plural, one {1 person holds} other {# people hold}} {role}. Give them another role first, then stop offering it.",
      startFrom: "Start from",
      startFromPlaceholder: "A blank role",
      confirmRoleGains: "They gain:",
      confirmRoleLosses: "They lose:",
      cannotInvite:
        "No role is within yours to hand out, so you cannot invite anyone.",
      hrPointer:
        "This list is who can sign in and what they may do. Pay, rota and leave are kept in",
      hrPointerLink: "HR & payroll",
      membership: {
        revoke: {
          title: "Remove access for {member}?",
          body: "{member} loses access to this Organization now. Every session they hold ends at once, on every device.",
          keeps:
            "Nothing is deleted. They stay on this list as removed, anything they recorded stays in the history under their name, and an unused invitation link stops working.",
          undo: "You can undo this for {hours} hours. After that they can only be added back with a new link, and they reach no Property until you assign one.",
          self: "This is your own access. You will be signed out as soon as you confirm, and you cannot undo it yourself.",
          confirm: "Remove access",
        },
        restore: {
          title: "Restore access for {member}?",
          body: "{member} gets back the role and the Properties they had. They must sign in again, because their sessions ended when access was removed.",
          until: "You can restore until {until}.",
          confirm: "Restore access",
        },
        renew: {
          title: "Make a new link for {member}?",
          body: "The old link stops working at once. Nothing is emailed: you copy the new link and pass it on yourself.",
          done: "The new link is ready. The old one no longer works.",
          confirm: "Make new link",
        },
        readd: {
          title: "Add {member} back?",
          body: "{member} joins the team again with their old role ({role}). They reach no Property until you assign one. A new link is made; nothing is emailed.",
          done: "They are back on the team. Pass the link on; they reach no Property yet.",
          confirm: "Add back",
        },
      },
      rosterOf: "The team at",
      screenSummary:
        "Who works here, which Properties they reach, and what each role may do.",
      readOnly: "You can see the team. People who manage staff can change it.",
      peopleTab: "People",
      rolesTab: "What each role can do",
      person: "Person",
      permission: "Permission",
      heldByCount:
        "{count, plural, =0 {nobody holds it} one {# person} other {# people}}",
      shippedGroup: "Ranza ships these",
      authoredGroup: "You defined these",
      invitationSent: "Link not yet used",
      inviteNotice:
        "Nothing is emailed. You copy the link and pass it on yourself. It works once and lapses after seven days.",
      matrixNote:
        "The roles Ranza ships arrive in a release and cannot be edited. Changes to your own roles are saved together, and the database enforces them.",
      cannotGrant:
        "Not saved for {roles}: you cannot grant a permission your own role does not hold. The other roles were saved.",
      invite: "Invite",
      inviteTitle: "Invite somebody to the team",
      inviteDescription:
        "The membership opens immediately. The link is only the way to a password.",
      sendInvitation: "Create invitation link",
      cancel: "Cancel",
      linkToPassOn: "Invitation link",
      linkExpires:
        "Works once, until {date}. Closing this window does not delete it: use “New invitation link” on the list to make another.",
      email: "Email",
      role: "Role",
      properties: "Properties",
      status: "Status",
      actions: "Actions",
      aboveYou: "Their role or reach is above yours.",
      active: "Active",
      awaitingPassword: "Awaiting a password",
      revoked: "Access removed",
      revoke: "Remove access",
      undoRevoke: "Restore access",
      changeProperties: "Change Properties",
      assignProperty: "Assign a Property",
      allRoles: "All roles",
      allProperties: "All Properties",
      filterByRole: "Filter by role",
      filterByProperty: "Filter by Property",
      leftHr: "Employment ended {date}, still has access",
      reach: {
        change: "Change Properties",
        description: "Choose the Properties {member} works at.",
        sessions:
          "Saving ends every session {member} holds. They must sign in again before the change shows.",
        adds: "Adds: {names}.",
        removes: "Removes: {names}.",
        self: "This is your own reach: your session ends when you save.",
        selfNone:
          "You would reach no Property and lose this screen. You could not undo that yourself.",
        changedMeanwhile:
          "Their Properties changed while this was open. Close it and open it again to see the current list.",
        hintNoChange: "Change the selection to save",
        save: "Save Properties",
      },
      reachesNothing: "No Property yet",
      reachesEverywhere: "Every Property",
      alreadyAMember:
        "That person already has a membership in this Organization.",
      refused: "That was refused.",
      lastAdministrator:
        "An Organization must keep somebody who can add staff. Give another person the Owner role first.",
      roleIsHeld: "Somebody holds this role. Move them first.",
      confirmRoleChange: "{member} will go from {from} to {to}.",
      confirmRoleSessions:
        "Every session they hold will end, and they will need to sign in again.",
      confirmRoleSelf: "This is your own role, so you will be signed out.",
      confirmRoleSelfLosesAccess:
        "{to} cannot manage staff, so you will no longer be able to change anyone’s role or invite staff.",
      confirmRoleConfirm: "Change role",
      confirmRoleClose: "Close",
      inviteHintMissing: "Add an email and choose a role",
      defineRoleTicked: "{count} of {total} permissions ticked",
      defineRoleNothingTicked:
        "Nothing ticked: people with this role will open only Today",
      defineRoleHintName: "Name the role to continue",
      roleChangedMeanwhile:
        "Somebody changed this role while you were deciding. {member} now holds {role}. Nothing was changed.",
      roleRetired: "That role is no longer offered. Nothing was changed.",
      rolesHeading: "Roles",
      defineRole: "Define a role",
      defineRoleTitle: "Define a new role",
      defineRoleDescription:
        "A role is a named set of permissions. You may only grant what your own role holds.",
      roleName: "Role name",
      saveRole: "Save the role",
      mayDo: "May do",
      heldBy: "Held by",
      shipped: "Ranza",
      retired: "No longer offered",
      retire: "Stop offering",
      reinstate: "Offer again",
      noCommands: "Nothing yet",
      permissions: {
        book: "Take a booking",
        checkIn: "Check somebody in",
        checkOut: "Check somebody out",
        cancel: "Cancel a booking or record a no-show",
        amend: "Change bookings and stays, and move Guests",
        closeDay: "Close the day (end of the business day)",
        reverseCheckOut: "Undo a check-out that was made",
        reopenDay: "Reopen the latest closed day",
        manageFolio: "Open and close a Folio (a guest’s bill)",
        closeFolio:
          "Close a Folio that still has a balance, and reopen a closed one",
        postCharge: "Post a charge to a Folio",
        reverseCharge: "Reverse a charge on a Folio",
        postPayment: "Record a payment on a Folio",
        reversePayment: "Reverse a payment on a Folio",
        viewLedger: "Read the ledger and revenue reports",
        manageAccounting:
          "Close accounting periods, post adjusting entries and keep customer and supplier invoices",
        administerStaff: "Invite staff and change their role or reach",
        defineRoles: "Define and edit roles",
        configureAccommodation: "Configure rooms & beds",
        updateHousekeeping: "Update room status",
        reportMaintenance: "Report a maintenance problem",
        manageMaintenance: "Work maintenance requests",
        takeOutOfOrder: "Take rooms out of order and back",
        manageEquipment: "Keep the equipment register",
        viewInventory: "See stock levels and movements",
        manageInventory:
          "Set up items and locations, and record receipts, issues, transfers, wastage and counts",
        adjustInventory:
          "Reverse a stock movement and post a count's differences",
        viewProcurement:
          "See purchase orders, goods received and supplier invoices",
        manageProcurement:
          "Raise requisitions and purchase orders, and keep suppliers",
        approveProcurement:
          "Approve requisitions and orders that wait, approve a supplier invoice with a variance, and set the approval threshold",
        receiveProcurement:
          "Receive goods into stock and send them back to the supplier",
        readAudit: "Reading the audit log",
        manageConfiguration: "Change Property and Organization settings",
        manageRates: "Set nightly rates",
        readDataExports: "See and download data exports",
        createDataExports: "Request a data export",
        runImports: "Import from a file",
        createServiceRequests: "Raise a guest request",
        manageServiceRequests: "Manage guest requests",
        viewHr: "See staff records and payroll",
        manageHr: "Manage staff records and payroll",
        manageHrPayroll:
          "Edit deduction rules, record payouts and export the bank file",
        approveHrPayroll:
          "Reverse an approved payroll run and pay a period again",
        viewCompliance: "See the compliance screen and its settings",
        manageKbs: "Prepare and record police identity reports (KBS)",
        manageGib: "Issue and cancel e-Arşiv and e-Fatura documents",
        manageKvkk: "Manage KVKK retention periods and requests",
        viewCrm: "See customer accounts, consent and campaigns",
        manageCrm: "Manage customer accounts, segments and interactions",
        sendCampaigns: "Send campaigns",
        viewPayments: "See payment gateways and online payments",
        managePayments: "Set up payment gateways",
        chargePayments: "Collect an online payment on a Folio",
        viewDistribution:
          "See rate plans, restrictions, channels and the forecast",
        manageDistribution: "Manage rate plans, rules and restrictions",
        manageChannels: "Manage channel connections and sync",
        viewFoodAndBeverage: "See food and beverage orders, menus and plans",
        takeFoodOrders:
          "Open orders, add items, send them to the kitchen and settle them",
        workTheKitchen:
          "Move tickets on the kitchen board: preparing, ready and served",
        manageFoodAndBeverage: "Manage outlets, menus, recipes and meal plans",
        voidOrDiscountFood: "Void an order or an item and apply a discount",
        viewIntegrations: "See integrations",
        manageIntegrations: "Manage integrations",
        viewLoyalty: "See loyalty and add-ons",
        manageLoyalty: "Manage tiers, points, offers and add-on orders",
        viewResources: "See bookable resources and their bookings",
        manageResources: "Set up bookable resources",
        bookResources: "Book resources and close bookings",
        manageApiKeys: "Issue and revoke API keys",
        manageBranding: "Manage the Organization's brand (colour and logo)",
        readGuestParticulars:
          "Read Guests' personal details (date of birth, studies, guardian, emergency contact)",
        takeAttendance:
          "Call the nightly roll (mark Residents present or absent)",
        grantLeave:
          "Give, end and cancel Residents' leave, and read why it was given",
        inviteGuestsToPortal: "Invite Guests to the Portal",
        editGuests:
          "Edit Guest profiles (with a reason, recorded in the audit log)",
        mergeGuests: "Merge two Guest records that are the same person",
        manageGuestPrivacy:
          "Manage marketing consent, legal holds and KVKK anonymization",
        readManagementGuestNotes: "Read and write management-only Guest notes",
        viewTasks: "See tasks and handover notes",
        manageTasks: "Raise, work, assign and comment on tasks",
        handoverTasks: "Write and acknowledge shift handovers",
      },
      emptyRosterTitle: "Nobody here yet",
      emptyRosterDescription: "This Organization has no Staff Member to show.",
      roles: {
        owner: "Owner",
        manager: "Manager",
        front_desk: "Front desk",
        housekeeping: "Housekeeping",
        finance: "Finance",
      },
    },
    reservationsViews: "Show bookings",
    reservationsTab: {
      all: "All",
      arriving: "Arriving today",
      inHouse: "In house",
      departing: "Departing today",
      overdue: "Overdue",
      upcoming: "Upcoming",
    },
    reservationsTabEmpty: {
      arriving: "Nobody is due to arrive",
      inHouse: "Nobody is in house",
      departing: "Nobody is due to depart",
      overdue: "Nobody is overdue",
      upcoming: "Nothing booked for later",
    },
    reservationsTabEmptyHint: "Switch to All to see every booking.",
    noReservationsTitle: "Nothing booked ahead",
    noReservationsDescription:
      "Nothing is booked at this Property from today onwards.",
    newReservation: "New reservation",
    newReservationSummary:
      "The Guest, the Unit and the nights. The Unit is held as soon as this is saved.",
    guestEmail: "Email",
    guestEmailHint:
      "Optional. An address already on file books that same Guest again instead of opening a second record.",
    guestPhone: "Telephone",
    stayTypeLabel: "Stay type",
    arrival: "Arrival",
    departureHint: "Leave empty for an open-ended Reservation.",
    departureRequiredHint:
      "A Guest booking needs a departure date. Only a Resident's may be left open-ended.",
    noBookableUnit:
      "No Unit can be booked here — every Unit is blocked, out of service, or let by the bed.",
    openRooms: "Go to Rooms",
    quotePerNight: "{price} a night",
    quoteStay:
      "{count, plural, one {# night} other {# nights}}: {total} in total",
    quoteUnpriced:
      "No price is set for {type} here, so this booking is taken without one and its nights are not charged.",
    quoteResident:
      "A Resident is not charged by the night. Finance posts their rent to the Folio.",
    bookedPerNight: "{price} / night",
    bookedUnpriced: "No price",
    bookedResident: "Not charged by the night",
    priceColumn: "Price",
    stayDates: "Stay dates",
    bookingAddDate: "Add date",
    bookingOpenEnded: "Open-ended",
    bookingPickArrival: "Choose the arrival day",
    bookingPickDeparture: "Choose the departure, or leave it open",
    bookingPickDepartureRequired: "Choose the departure day",
    stayNights: "{count, plural, one {# night} other {# nights}}",
    dateRangeClear: "Clear",
    dateRangeDone: "Done",
    chooseUnit: "Choose a Unit",
    takeBooking: "Create reservation",
    takingBooking: "Creating",
    discardBooking: "Cancel",
    discardBookingAsk:
      "Discard this booking? What you have typed will be lost.",
    discardNow: "Discard it",
    keepEditing: "Keep editing",
    guestLookupTitle: "Guests already on file",
    guestLookupHint:
      "Could this be the same person? Pick one and the booking is added to that Guest, even if they have no email on file.",
    guestPhoneHint:
      "Optional. With the country code or a leading 0. Used to show a Guest already on file with the same number.",
    guestPicked:
      "This booking will be added to {name}, who is already on file.",
    guestPickedClear: "Not this person",
    unitFreeCount:
      "{free} of {total, plural, one {# unit} other {# units}} free for these nights",
    newReservationQuestion: "Who is staying, and when?",
    guestNameTitle: "Guest name",
    guestNamePlaceholder: "Full name",
    guestEmailPlaceholder: "name@example.com",
    guestPhonePlaceholder: "+90 …",
    bookingChooseDatesFirst: "Choose dates first to see free units",
    newReservationHintMissing: "Add a name, dates and a unit to continue",
    guestNoDetailsOnFile: "no contact details on file",
    guestPhoneInvalid:
      "A telephone number has only digits, spaces and + ( ) - .",
    bookingUnavailable: "That Unit is already booked for those nights.",
    unitBookedThoseNights: "Booked for these nights",
    unitOccupiedThoseNights: "Someone is staying then",
    chosenUnitTakenThoseNights:
      "This Unit is taken for the nights you chose. Pick another Unit or other dates.",
    bookingAvailabilityUnknown:
      "Could not check which Units are free for these nights. You can still choose one; saving will refuse a clash.",
    bookingOverOccupant:
      "Somebody is staying in that Unit for some of those nights.",
    bookingNotAdmitted:
      "That room does not admit this Guest. Choose another room, or check the gender recorded on their file.",
    genderTitle: "Gender",
    gender: { female: "Female", male: "Male" },
    genderHint:
      "{admits, select, female {This room admits women only} other {This room admits men only}}, so the gender is recorded on the Guest's file.",
    genderRecorded:
      "On the Guest's file: {gender, select, female {female} other {male}}.",
    genderRefused:
      "{admits, select, female {This room admits women only} other {This room admits men only}}. Choose another room for this Guest.",
    roomAdmits: { female: "Women only", male: "Men only", anyone: "Anyone" },
    bedNarrowing: {
      groupLabel: "Narrow the beds",
      blockLabel: "Building",
      allBlocks: "All buildings",
      admitsLabel: "Rooms for",
      allAdmits: "All",
    },
    bookingHistory: {
      title: "History",
      count: "{count, plural, one {# change} other {# changes}}",
      readFailed: "The booking's history could not be read.",
      by: "{name}",
      worker: "System",
      open: "open-ended",
      none: "none",
      kind: {
        amended: "Booking changed",
        departure_changed: "Departure changed",
        moved: "Moved to another room",
        arrival_time_changed: "Expected arrival changed",
        reinstated: "Booking reinstated",
        checked_in: "Checked in",
        checked_out: "Checked out",
        check_out_undone: "Check-out undone",
        check_in_undone: "Check-in undone",
        stay_cancelled: "Stay cancelled",
        status_changed: "Stay status changed",
      },
      arrival: "Arrival: {from} → {to}",
      departure: "Departure: {from} → {to}",
      room: "Room: {from} → {to}",
      price: "Price: {from} → {to} a night",
      expectedArrival: "Expected arrival: {from} → {to}",
      reason: "Reason: {reason}",
      statusFrom: "{from} → {to}",
    },
    paymentPlan: {
      title: "Payment plan",
      hint: "Split the fees into instalments. Each one is charged to the Folio on the day it falls due.",
      show: "Pay by instalments",
      remove: "No payment plan",
      total: "Total fees",
      totalFromPrice:
        "From the price list: {price} a night for {count, plural, one {# night} other {# nights}}",
      totalNoPrice: "No price on the price list. Type the total yourself.",
      instalment: "Instalment {number}",
      amount: "Amount",
      dueOn: "Due on",
      add: "Add an instalment",
      removeRow: "Remove instalment {number}",
      resplit: "Split by month again",
      sum: "Instalments add up to {sum}",
      summary:
        "Paid in {count, plural, one {# instalment} other {# instalments}}, {sum} in all",
      differs:
        "That is {difference} {direction, select, more {more} other {less}} than the total fees.",
      needsDeparture:
        "A payment plan needs a departure date. Choose one above.",
      needsTotal: "Type the total fees to see the instalments.",
      invalidAmount:
        "Type an amount above zero for every instalment, such as 4500.00.",
      invalid:
        "The payment plan is not valid. Check each instalment's amount and due day.",
      afterTerm:
        "An instalment cannot fall due after the departure. Check the due days.",
      notAllowed:
        "This booking cannot take a payment plan. Remove the plan and try again.",
      state: {
        waived: "Waived",
        paid: "Paid",
        overdue: "Overdue",
        due: "Due today",
        upcoming: "Upcoming",
      },
      paid: "Paid",
      outstanding: "Still to pay",
      onFolio: "On the Folio",
      count: "{count, plural, one {# instalment} other {# instalments}}",
      empty: "No payment plan. Fees are charged as Finance posts them.",
      addPlan: "Add a payment plan",
      addNeedsDeparture:
        "A payment plan needs a departure date. Change the booking to give it one.",
      addTitle: "Add a payment plan",
      addSummary:
        "Split the fees into instalments. Each one is charged to the Folio on the day it falls due.",
      save: "Save the plan",
      alreadyPlanned: "This booking already has a payment plan.",
      readFailed:
        "The payment plan could not be read. Try closing the booking and opening it again.",
      folioLine: "Instalment {number} of {count}",
      revise: {
        action: "Revise the plan",
        title: "Revise the payment plan",
        lead: "Instalments already charged to the Folio stay as they are. The ones not charged yet are below; they are replaced by the instalments you set here.",
        charged: "Charged to the Folio",
        notCharged: "Not charged yet",
        allCharged:
          "Every instalment has been charged. Add instalments to schedule more.",
        reason: "Why is the plan changing?",
        reasonHint:
          "Who changed the payment plan, and why, is kept in the audit record.",
        newTotal: "New total {sum} (was {was})",
        hint: "Give each instalment an amount and a due day, and a reason",
        submit: "Save the revision",
        submitting: "Saving…",
        removeRow: "Remove instalment {number}",
        reasonInvalid: "Give a reason of 3 to 2000 characters.",
        notAllowed:
          "This booking's plan can no longer be revised: the booking may have ended.",
        departureNotice:
          "This booking has a payment plan. Instalments due after the new departure are withdrawn at check-out; review the plan after saving.",
        departureReview: "Open the payment plan",
      },
    },
    particulars: {
      title: "Personal details",
      hint: "Optional. Only staff whose role may read Guests' personal details see them again.",
      show: "Add personal details",
      dateOfBirth: "Date of birth",
      institution: "University or school",
      studyYear: "Year of study",
      guardianName: "Guardian",
      guardianPhone: "Guardian's telephone",
      guardianEmail: "Guardian's email",
      guardianAlerts: "Tell the guardian",
      guardianAlertsHint:
        "The guardian is written to, by email or SMS, about an overdue instalment, a leave that was approved or declined, and a night they were not in without leave.",
      guardianAlertsOff: "Alerts off",
      guardianAlertsOn: "Alerts on",
      guardianAlertsTurnOff: "Turn off",
      guardianAlertsTurnOn: "Turn on",
      guardianAlertsFailed:
        "That could not be changed. You may not be allowed to change these details; nothing was saved.",
      emergencyName: "Emergency contact",
      emergencyPhone: "Emergency telephone",
      nationality: "Nationality",
      nationalityPlaceholder: "Choose a country",
      documentType: "Identity document",
      documentTypes: {
        tc_kimlik: "Turkish ID (T.C. kimlik)",
        passport: "Passport",
        residence_permit: "Residence permit",
        other: "Other",
      },
      documentNumber: "Document number",
      documentProblems: {
        tcKimlik:
          "A T.C. kimlik number is 11 digits and its last two digits must check out.",
        other: "A document number is {min} to {max} letters and digits.",
        type: "Choose which kind of document the number is.",
      },
      documentShow: "Show",
      documentHide: "Hide",
      documentRecorded: "Showing it was recorded in the audit log.",
      documentRevealFailed:
        "The number could not be shown just now. Try again.",
      invalid:
        "A personal detail cannot be recorded as typed: a date of birth from 1900 and not in the future, a year of study from 1 to 8, names of at least two characters, and a document number that fits its kind.",
      unavailable:
        "The personal details could not be read just now. Open the booking again.",
    },
    portalInvite: {
      title: "Guest portal",
      hint: "Give the guest their own login to see their room and balance on their phone.",
      invite: "Invite to the portal",
      waiting: "Invited. The link works until {date}.",
      waitingNote:
        "The link is only shown when it is made. Make a new one if it was lost.",
      newLink: "Make a new link",
      newLinkNote: "The earlier link stops working.",
      withdraw: "Withdraw the link",
      withdrawn: "The link was withdrawn.",
      expired: "The link expired on {date}.",
      connected:
        "Connected on {date}. The guest sees their stay on the portal.",
      linkLabel: "Link to hand over",
      copy: "Copy link",
      copied: "Copied",
      copyFailed:
        "The link could not be copied. Select it and copy it by hand.",
      qrLabel: "QR code for the link. Scan it with a phone.",
      qrHint: "Show this, or share the link. Nothing is sent from here.",
      emailBeingSent: "The link is also being emailed to {email}.",
      emailFailed:
        "The email could not be queued. Give the guest the link or the QR code yourself.",
      noEmailOnFile: "This guest has no email on file, so nothing was emailed.",
      expiresNote: "Works until {date}, once.",
      replaced: "The earlier link no longer works.",
      portalOff:
        "The portal is switched off for this property, so there is nothing to invite them to.",
      unavailable:
        "The portal invitation could not be read. Reopen the booking.",
      failed: "The link could not be made. Try again.",
      addressMissing:
        "This workspace does not know the portal's address, so no link can be made. Tell an administrator.",
      notAllowed: "Your role may not invite people to the portal.",
      alreadyConnected: "This person is already connected.",
      nothingToWithdraw:
        "There was no live link to withdraw. The page was out of date and has been refreshed.",
    },
    bookingPeriodInvalid:
      "Those dates are not a period a Reservation can have. It covers at least one night and cannot start before today.",
    guestRequired: "Enter the Guest's name.",
    guestEmailInvalid:
      "Enter a valid email address, such as name@example.com, or leave it empty.",
    bookingGuestInvalid:
      "Check the Guest's name, email address and telephone number.",
    bookingArrivalInvalid: "Enter the expected arrival as a time of day.",
    expectedArrival: "Expected arrival",
    expectedAt: "Expected {time}",
    expectedArrivalHint:
      "Optional. When the Guest expects to arrive, on the Property's clock.",
    expectedArrivalNone: "No expected time",
    expectedNoTime: "No time given",
    expectedArrivalPassed: "Past the expected time",
    bookingPriceChanged:
      "The price for this Unit changed while you were booking. Check the new price and take the booking again.",
    bookingRefused: "That booking cannot be taken.",
    changeBooking: "Change booking",
    changeBookingSummary:
      "Move it to other nights or another Unit. Its price is kept unless the Unit is of another kind.",
    changeBookingChecking: "Checking those nights…",
    changeBookingLoadFailed:
      "Those nights could not be checked. Choose the dates again.",
    changeBookingUnitFree: "Free for these nights",
    changeBookingUnitBooked: "Booked for these nights · {reference}",
    changeBookingUnitOccupied: "Someone is staying then",
    changeBookingUnitNotTaking: "Not taking bookings now",
    changeBookingCurrentNotTaking:
      "This Unit is out of service or let by the bed. The booking's dates can still change here, or it can move to another Unit.",
    changeBookingBlockedBooked:
      "Booking {reference} holds some of those nights. To swap two bookings, move one of them to a free Unit first.",
    changeBookingBlockedOccupied:
      "Somebody is staying in that Unit for some of those nights.",
    changeBookingBeforeToday: "The arrival must be today or later.",
    changeBookingLate:
      "This booking was due on {date} and the Guest has not arrived. Mark it a no-show, or pick new dates.",
    changeBookingPriceKept: "{price} a night, as booked",
    changeBookingPriceChanges: "{from} → {to} a night",
    changeBookingPriceNone:
      "{type} has no price: the booking will be unpriced.",
    changeBookingAlreadyUnpriced:
      "No rate is set for {type}; this booking is already unpriced.",
    changeBookingNote: "Note (optional)",
    changeBookingNoteHint: "Kept on the booking's history and the audit log.",
    saveChange: "Save change",
    keepAsItWas: "Keep as it was",
    changeBookingChanged:
      "Somebody changed this booking a moment ago. It is shown as it now stands.",
    changeBookingNotInService: "That Unit cannot take this booking now.",
    changeBookingNoteInvalid: "A note is between 3 and 500 characters.",
    changeBookingNothing:
      "The dates and the Unit are the same: there is nothing to change.",
    changeBookingHintUnit: "Pick a free unit to continue",
    changeBookingWhichUnit: "Which unit?",
    changeBookingRefused: "This booking cannot be changed.",
    changeDeparture: "Change departure",
    changeDepartureSummary:
      "Extend or shorten the stay. A Guest's extra nights are charged at the booking's own price; leaving today is a check-out.",
    changeDepartureOverdue:
      "This Guest is {count, plural, one {# day} other {# days}} past {date}. Tomorrow is filled in as the day they now leave; change it if they stay longer. The nights since then are charged at the booking's price, at the close or at check-out.",
    extendUnpricedWarning:
      "This booking has no price, so the nights an extension adds will not be charged.",
    changeDepartureLonger:
      "{count, plural, one {# more night} other {# more nights}} at {price} each",
    changeDepartureLongerUnpriced:
      "{count, plural, one {# more night} other {# more nights}}, not charged: the booking was taken without a price",
    changeDepartureLongerResident:
      "{count, plural, one {# more night} other {# more nights}}; Finance posts a Resident's rent, not by the night",
    changeDepartureShorter:
      "{count, plural, one {# night fewer} other {# nights fewer}}",
    changeDepartureOpen: "No departure: the stay stays open-ended.",
    changeDepartureStayTitle: "Stay",
    changeDepartureNewTitle: "New departure",
    changeDepartureCurrent: "Current departure",
    changeDepartureChange: "Change",
    changeDepartureRulerHint:
      "Today is {today}. The current departure is {date}.",
    changeDepartureRulerLabel: "The stay from {from} to {to}",
    changeDepartureTodayMark: "Today",
    changeDepartureHintDate: "Pick the new departure to continue",
    changeDepartureNeedsEnd:
      "A Guest's stay needs a departure; only a Resident's may be open-ended.",
    changeDepartureBlocked:
      "Booking {reference} holds some of those nights. Move the Guest or that booking first.",
    changeDepartureNothing: "That is already the departure.",
    changeDepartureRefused: "This stay cannot be changed.",
    saveDeparture: "Save departure",
    extendStay: "Extend",
    moveGuest: "Move Guest",
    moveResident: "Move Resident",
    moveGuestSummary:
      "Move them to another room from tonight. The stay, its folio and its price go with them; the room left is marked for cleaning.",
    moveGuestReason: "Reason",
    moveReason: {
      fault: "The room has a fault",
      upgrade: "An upgrade",
      guest_request: "The Guest asked",
      other: "Another reason",
    },
    moveGuestUnitNotReady: "Not ready",
    moveGuestPriceKept:
      "{price} a night, as booked: a move does not change the price",
    moveGuestUnpriced: "The booking has no price; a move does not change that.",
    moveGuestNoteRequired: "For another reason, say why in the note.",
    moveGuestNotReady:
      "That room is not ready yet. Choose another, or have it cleaned first.",
    moveGuestRefused: "This Guest cannot be moved.",
    unitChipFree: "Free",
    unitChipBooked: "Booked · {reference}",
    unitChipOccupied: "Occupied",
    unitChipGender:
      "{admits, select, female {Women only} other {Men only}} · not for this Guest",
    moveGuestWhichUnit: "Which room are they moving to?",
    moveGuestWhy: "Why are they moving?",
    unitSearch: "Search by unit number or type",
    unitMore:
      "{count, plural, one {# more unit} other {# more units}}. Type to find one.",
    unitNoMatches: "No unit matches.",
    moveGuestNotePlaceholder: "Anything the next shift should know",
    moveGuestHintUnit: "Choose a room to continue",
    moveGuestHintReason: "Say why to continue",
    moveGuestBlockedBooked:
      "{guest} has a booking in this room from {from} to {to} (booking {reference}). Choose another room, or change that booking first.",
    moveGuestSomeone: "Another guest",
    moveGuestHintTaken: "Choose a free room to continue",
    moveGuestHintNotReady:
      "Choose a room that is ready, or have this one cleaned first",
    moveGuestShowTaken: "Show the rooms that are taken ({count})",
    moveGuestHideTaken: "Hide the rooms that are taken",
    moveGuestRoomFact: "Room {room}",
    moveGuestHintNote: "Add a note to continue",
    folios: "Folios",
    foliosAt: "Folios at",
    noFoliosTitle: "No folios yet",
    noFoliosDescription:
      "Nothing has been opened at this Property. A folio opens when a Guest checks in.",
    folioStatus: { open: "Open", closed: "Closed" },
    folioLines: "Folio lines",
    balance: "Balance",
    amount: "Amount",
    description: "Description",
    posted: "Posted",
    noLines: "Nothing has been posted to this folio yet.",
    addCharge: "Add a charge",
    post: "Post",
    posting: "Posting…",
    chargeRefused: "That charge could not be posted.",
    addPayment: "Record payment",
    paymentMethod: "Payment method",
    paymentMethods: {
      cash: "Cash",
      card: "Credit card",
      bank_transfer: "Bank transfer",
      deposit: "Güvence bedeli",
      other: "Other",
    },
    reverse: "Reverse",
    reversing: "Reversing…",
    reversed: "reversed",
    roomNightLine: "Room night · {date}",
    reverseReason: "Reason",
    closeFolio: "Close folio",
    closing: "Closing…",
    folioInHouseNote:
      "The Guest is still in house, so the Folio stays open: their remaining nights are charged to it. It can be closed after check-out.",
    folioInHouseNoteResident:
      "The Resident is still in house, so the Folio stays open. They are not charged by the night: their instalments are posted here on each due date, with any charge added. It can be closed after check-out.",
    folioClosedNote:
      "This folio is closed. Its lines stay exactly as they are, and nothing further can be posted to it.",
    billing: {
      catalogue: {
        title: "Charge from the catalogue",
        item: "Item",
        custom: "Something else (type it)",
        description: "What it is for",
        amount: "Amount",
        tax: "Tax",
        noTax: "No tax",
        previewInclusive: "{total} in all, of which {tax} is tax.",
        previewExclusive: "{net} plus {tax} tax is {total}.",
        inclusiveRate: "{rate, number}% included",
        exclusiveRate: "{rate, number}% added",
        refused: "That charge was not posted.",
        submit: "Post charge",
        submitting: "Posting…",
      },
      adjust: {
        title: "Discount or credit",
        kind: "Which",
        discount: "Discount",
        credit: "Credit",
        amount: "Amount",
        reason: "Reason",
        reasonHint: "Kept with the entry. At least 3 characters.",
        appliesTo: "Applies to",
        wholeBill: "The bill as a whole",
        refused: "That adjustment was not posted.",
        submit: "Post adjustment",
        submitting: "Posting…",
      },
      refund: {
        title: "Refund a payment",
        amount: "Amount",
        upTo: "Up to {amount} can still be refunded.",
        method: "Paid back by",
        reason: "Reason",
        refused: "That refund was not recorded.",
        submit: "Record refund",
        submitting: "Recording…",
      },
      split: {
        title: "Split the bill",
        heading: "Open a second bill",
        label: "Name of the bill",
        party: "Billed to",
        taxId: "Tax number (optional)",
        taxIdHint: "Printed on its receipt.",
        refused: "The second bill was not opened.",
        submit: "Open bill",
        submitting: "Opening…",
      },
      transfer: {
        title: "Move a charge",
        charge: "Charge to move",
        target: "Move it to",
        reason: "Reason",
        refused: "That charge was not moved.",
        submit: "Move charge",
        submitting: "Moving…",
      },
      undoTransfer: {
        title: "Undo move",
        refused: "The move was not undone.",
        submit: "Undo move",
        submitting: "Undoing…",
      },
      switcher: {
        label: "Bills of this stay",
        primary: "Main bill",
      },
      lineTypes: {
        tax: "Tax",
        discount: "Discount",
        credit: "Credit",
        refund: "Refund",
        transfer_out: "Moved out",
        transfer_in: "Moved in",
        reversal: "Reversal",
      },
      receipt: {
        open: "Receipt",
        title: "Receipt",
        number: "No.",
        billedTo: "Billed to",
        issued: "Issued",
        room: "Room",
        charges: "Charges",
        tax: "Tax",
        discounts: "Discounts and credits",
        paid: "Paid",
        refunded: "Refunded",
        balance: "Balance",
        print: "Print",
      },
      deposit: {
        title: "Security deposit",
        note: "Held against damage. It never counts as payment for the stay until it is applied to the bill.",
        held: "{amount} held",
        none: "No deposit has been taken.",
        event: "What happened",
        record: "Record a deposit movement",
        method: "Method",
        reason: "Reason",
        deductionHint:
          "A deduction needs a reason, such as the damage it covers.",
        refused: "That movement was not recorded.",
        submit: "Record",
        submitting: "Recording…",
        types: {
          captured: "Taken",
          deducted: "Deducted",
          refunded: "Returned",
          applied_to_folio: "Applied to the bill",
        },
      },
      shift: {
        title: "Cashier shift",
        intro:
          "Count the drawer at the start and the end of a shift. The difference is recorded, never corrected away.",
        note: "Note",
        openSince: "Open since {time}",
        expectedNow: "{amount} should be in the drawer",
        expectedHint: "The drawer should hold {amount}.",
        close: "Close shift",
        closeSubmit: "Close shift",
        closing: "Closing…",
        counted: "Cash counted",
        noteHint: "Say why, if it does not match.",
        none: "No shift has been closed yet.",
        open: "Open shift",
        openSubmit: "Open shift",
        opening: "Opening…",
        float: "Opening float",
        floatHint: "Cash already in the drawer.",
        refused: "The shift was not saved.",
        history: "Closed shifts",
        closedAt: "Closed",
        expected: "Expected",
        variance: "Difference",
      },
      config: {
        title: "Taxes and charge catalogue",
        hint: "The tax rules this Property applies and the things the desk can charge for by name.",
        rules: "Tax rules",
        items: "Charge catalogue",
        noRules: "No tax rules yet. Charges are posted without tax.",
        noItems: "Nothing in the catalogue yet.",
        name: "Name",
        code: "Code",
        codeHint:
          "Letters, digits and underscores (2–32 characters), saved in capitals. It cannot be changed later.",
        rate: "Rate (%)",
        rateHint: "To two decimals, for example 10 or 7.5.",
        type: "Kind of tax",
        appliesTo: "Applies to",
        category: "Category",
        amount: "Default amount",
        off: "switched off",
        edit: "Edit",
        addRule: "Add a tax rule",
        editRule: "Edit tax rule",
        addItem: "Add an item",
        editItem: "Edit item",
        inclusive: "Included in the price",
        inclusiveHint: "The price already contains this tax.",
        active: "In use",
        activeHint:
          "Switch off to stop using it. Lines already posted keep it.",
        save: "Save",
        saving: "Saving…",
        refused: "That was not saved.",
        taxTypes: {
          vat: "VAT",
          accommodation_tax: "Accommodation tax",
          city_tax: "City tax",
          other: "Other",
        },
        appliesToValues: {
          room: "Room nights",
          incidental: "Extra charges",
          all: "Everything",
        },
        categories: {
          minibar: "Minibar",
          laundry: "Laundry",
          parking: "Parking",
          extra_bed: "Extra bed",
          key_card: "Key card",
          dining: "Dining",
          other: "Other",
        },
      },
      onboarding: {
        title: "Go-live checklist",
        hint: "What the system can see, and what a person has signed off before this Property goes live.",
        progress: "{done} of {total} steps signed off",
        detectedYes: "Found in the system",
        detectedNo: "Nothing found yet",
        detectedNone: "Only a person can judge this",
        signedOff: "Signed off by {who} on {date}",
        status: "Status",
        blocker: "What is blocking it",
        evidence: "Evidence or note",
        save: "Save step",
        saving: "Saving…",
        steps: {
          org_identity: "Organization identity",
          units_configured: "Rooms and beds",
          staff_and_roles: "Staff and roles",
          branding: "Branding",
          rates_and_taxes: "Rates and taxes",
          business_day_cutoff: "Business-day cut-off",
          data_imported: "Data imported",
          integrations_tested: "Integrations tested",
          go_live_approved: "Go-live approved",
        },
        stepHints: {
          org_identity: "The legal name the receipts and invoices carry.",
          units_configured: "Every room or bed that can be let exists.",
          staff_and_roles:
            "Somebody besides the owner can sign in, with a role.",
          branding: "The colour and logo guests and staff see.",
          rates_and_taxes: "Nightly prices and at least one tax rule are set.",
          business_day_cutoff: "The hour the day turns over suits this house.",
          data_imported: "People and bookings from the old system are in.",
          integrations_tested:
            "Email, payments and other connections were tried once.",
          go_live_approved: "Only once every other step is signed off.",
        },
        statuses: {
          not_started: "Not started",
          in_progress: "In progress",
          blocked: "Blocked",
          completed: "Signed off",
        },
        outcome: {
          refused: "That step was not saved.",
          prerequisites:
            "Every other step must be signed off before go-live is approved.",
          blockerRequired: "Say what is blocking it, in at least 3 characters.",
        },
      },
      invite: {
        action: "Invite people to the Portal",
        running: "Inviting…",
        hint: "Emails a Portal link to each person this import created.",
        done: "{invited, plural, one {# invitation made} other {# invitations made}}; {emailed} emailed.",
        withoutEmail:
          "{count, plural, one {# person has} other {# people have}} no email address and must be given the link another way.",
        remaining: "{count} more to invite. Press again.",
        refused: "The invitations were not made.",
        noAddress: "The Portal address is not set for this workspace.",
        none: "Everyone this import created has been reached.",
      },
    },
    finance: {
      cancel: "Cancel",
      reload: "Reload",
      tabsLabel: "Folios shown",
      tabs: {
        all: "All",
        owing: "Owing",
        open: "Open",
        closed: "Closed",
      },
      owingSummary:
        "{count, plural, one {# folio owes} other {# folios owe}} {amount} in all",
      owingSummaryLater:
        "{count, plural, one {# folio owes} other {# folios owe}} {amount} in all: {now} already on the bills and {later} for nights check-out will charge",
      showAll: "Show all",
      overdueNotice:
        "{count, plural, one {# resident has} other {# residents have}} an instalment past its date. This is the money overdue, not the money owed in all.",
      overdueResident: "Resident",
      overdueInstalments: "Instalments",
      overdueAmount: "Overdue",
      overdueSince: "Oldest due",
      overdueNameHidden: "Name not shown",
      overdueEmptyTitle: "No instalment is overdue",
      overdueEmptyDescription: "Nothing is past its date.",
      empty: {
        owingTitle: "Nobody owes anything",
        owingDescription:
          "No folio has a balance, and no Guest in house has nights still to be charged. Settled folios are under All.",
        openTitle: "No open folios",
        openDescription:
          "Every folio at this Property is closed. They are under All.",
        closedTitle: "No closed folios",
        closedDescription:
          "A folio closes after its Guest has checked out. None has yet.",
      },
      stayDates: "{from} – {to}",
      stayFrom: "From {from}",
      billedPlusPending:
        "{billed} billed + {amount} for {count, plural, one {# night} other {# nights}} at check-out",
      balanceNow: "Balance on the bill",
      lastPosted: "Last posted {date}",
      nothingPosted: "Nothing posted yet",
      reservationLink: "Booking {reference}",
      charged: "Charged",
      paid: "Paid",
      stillToCharge: "Still to charge",
      pendingNights:
        "{count, plural, one {# night} other {# nights}} · {amount}",
      owesAtCheckOut: "Owes at check-out",
      nightsUnpriced:
        "This booking has no price, so no nights are charged to this folio. Add a price to the booking from the Reservations screen.",
      nightsUnpricedAsk:
        "This booking has no price, so no nights are charged to this folio. Ask the front desk or a manager to add a price to the booking.",
      nightsNoneYet:
        "No nights charged yet. They are charged to this folio when each day is closed, and at check-out. No day has been closed at this Property yet.",
      nightsNoneYetSince:
        "No nights charged yet. They are charged to this folio when each day is closed, and at check-out. The last day closed was {closed}.",
      nightsSoFar:
        "{charged} charged so far. Later nights are charged when each day is closed, and at check-out.",
      reversalOf: "Reversal of {description}",
      reversalReason: "Reason: {reason}",
      correctionsNote:
        "A correction never removes a line. The original stays, marked reversed, and a line with the opposite amount is added after it.",
      chargeHint: "A charge can be reversed with a reason, never deleted.",
      chargeSummary: "Adds {amount} to the folio of {who}, {unit}.",
      chargeSummaryIncomplete:
        "Say what it is for and type the amount to see what will be posted.",
      chargeConfirmTitle: "Post this charge?",
      chargeConfirmEffect:
        "The charge is added to what they owe and shows on the folio at once. It can be reversed with a reason, never deleted.",
      postCharge: "Post charge",
      whatCharge: "The charge",
      whatPayment: "The payment",
      whatReverse: "The reversal",
      whatClose: "Closing the folio",
      refusedNext:
        "{what} did not go through and nothing was recorded. The folio may have been closed, or the line already reversed, by someone else. Reload to see how it stands now.",
      outcome: {
        amountFormat:
          "That is not an amount. Type digits with a decimal point, for example 1,250.00 or 450.50.",
        amountDecimals:
          "A {currency} amount has at most {digits, plural, one {# decimal place} other {# decimal places}}.",
        amountSize: "That amount is too large.",
        amountZero:
          "An amount must be more than zero. To take money off, reverse a line.",
        descriptionRequired: "Say what this is for.",
        descriptionTooLong: "Keep the description to 200 characters or fewer.",
        methodRequired: "Choose how it was paid.",
        reasonTooShort:
          "Give a reason of at least 3 characters. It is kept with the reversal.",
        reasonTooLong: "Keep the reason to 200 characters or fewer.",
        overCap: "That is more than can be taken.",
        unavailable: "That item or tax rule is not available here.",
        alreadyDone: "That was already done.",
        hasDependents:
          "A tax, discount or transfer still hangs off this line. Reverse that first, then this line.",
        shiftState: "There is no open shift to close, or one is already open.",
        labelRequired: "Give the bill a name.",
        partyRequired: "Say who the bill is for.",
        codeFormat:
          "Use letters, digits and underscores only (2–32 characters).",
        nameRequired: "Give it a name.",
        kindRequired: "Choose which kind.",
      },
      paymentFor: "Record money received from {who}, {unit}.",
      owesNow: "This Guest owes {amount} now.",
      owesNowLater:
        "This Guest owes {amount} now, counting the nights check-out will still charge.",
      owesNothing:
        "Nothing is owed on this folio now. Anything recorded here stays as a credit.",
      chooseMethod: "Choose how it was paid",
      paymentNote: "Reference or note (optional)",
      paymentNoteHint: "Receipt number, card slip…",
      paymentDefaultDescription: "Payment",
      paymentSummary: "Records {amount} paid by {method} for {who}, {unit}.",
      paymentSummaryIncomplete:
        "Type the amount and choose the method to see what will be recorded.",
      paymentRecord:
        "It is a record of money received; no card is charged. A wrong payment is reversed with a reason, never deleted.",
      paymentExtra:
        "This is {extra} more than the {owed} owed. Record the extra as a credit on the folio.",
      reversePaymentTitle: "Reverse this payment?",
      reverseChargeTitle: "Reverse this charge?",
      reversePaymentSummary: "{amount} paid by {method} for {who}, {unit}.",
      reverseChargeSummary:
        "{description} · {amount} on the folio of {who}, {unit}.",
      reversePaymentEffect:
        "The payment stays on the folio, marked reversed, and a line of {amount} is added: the balance goes up by {amount}. This cannot be undone.",
      reverseChargeEffect:
        "The charge stays on the folio, marked reversed, and a line of −{amount} is added: the balance goes down by {amount}. This cannot be undone.",
      reverseRefundTitle: "Reverse this refund?",
      reverseRefundSummary: "{amount} refunded by {method} for {who}, {unit}.",
      reverseRefundEffect:
        "The refund stays on the folio, marked reversed, and a line of −{amount} is added: the balance goes down by {amount}. This cannot be undone.",
      closeTitle: "Close this folio?",
      closeSummary: "{who}, {unit}.",
      closeSettled: "The balance is zero.",
      closeOwing: "{amount} is still owed, and closing does not settle it.",
      closeCredit: "{amount} is a credit left on the folio.",
      closeFinal:
        "Its lines stay exactly as they are, nothing more can be posted, and a closed folio cannot be reopened.",
      paymentHintMissing: "Enter the amount and choose how it was paid.",
      paymentHintExtra: "Tick the box to take more than is owed.",
      reverseHintMissing: "Say why, in at least 3 characters.",
      lackNote:
        "Not part of your role: {actions}. Ask a colleague whose role includes it.",
      lackAddCharge: "adding a charge",
      lackReverse: "reversing a line",
      folioNotFound:
        "That folio can't be opened here: it is not at this Property, it no longer exists, or your role can't see it. The list is below.",
      history: "History",
    },

    rooms: "Rooms & beds",
    roomsSubtitle:
      "Every room and bed at this Property, and who is in each one.",
    roomsSubtitleWholeRooms:
      "Every room at this Property, and who is in each one.",
    noRoomsTitle: "No rooms yet",
    noRoomsDescription:
      "No rooms have been added to this Property yet. Use 'Add rooms' to create a batch.",
    addRooms: "Add rooms",
    addingRooms: "Adding...",
    firstNumber: "First room number",
    roomCount: "Number of rooms",
    capacityPerRoom: "Capacity per room (guests)",
    building: "Building (optional)",
    floor: "Floor (optional)",
    buildingColumn: "Building",
    floorColumn: "Floor",
    floorNumber: "Floor {floor}",
    noFloor: "No floor set",
    bedsTaken: "{taken}/{beds, plural, one {# bed} other {# beds}} taken",
    sleeps: "Sleeps {count}",
    tonightColumn: "Tonight",
    unitActions: "Actions",
    letByTheBed: "Let by the bed",
    letByTheBedHint: "Each bed becomes a separate unit named A, B, C...",
    blockBed: "Block bed",
    blockingBed: "Blocking...",
    unblockBed: "Unblock bed",
    unblockingBed: "Unblocking...",
    blockReason: "Reason for block",
    blockReasonHint:
      "A brief reason (at least 3 characters) why this room is unavailable.",
    blockReasonHintBed:
      "A brief reason (at least 3 characters) why this bed is unavailable.",
    blockRoom: "Block room",
    unblockRoom: "Unblock room",
    manageUnit: "Report or block",
    unblockUnit: "Unblock",
    blockNotifiesNobody:
      "Blocking only keeps it from being sold. It is not a maintenance request, and maintenance is not told.",
    unitStateInHouse: "{guest} is in this room tonight.",
    unitStateReserved: "A guest arrives here on {date}.",
    unitStateFree: "Empty tonight.",
    blockOccupied:
      "Somebody is in this room, so it cannot be blocked. Check them out first.",
    blockInvalid:
      "That block is not valid. Give a reason of 3 to 200 characters.",
    blockRefused:
      "That was refused. You may not have permission to block rooms, or the room has changed. The page now shows what is true.",
    unblockRefused:
      "That room could not be unblocked. The page now shows what is true.",
    reportInsteadOfBlock:
      "Something broken? Report it as a problem instead: maintenance is told, and you can hold the room out of order in the same step.",
    statRooms: "Rooms",
    statBeds: "Beds",
    statOccupied: "Occupied",
    statEmpty: "Empty beds tonight",
    statBlocked: "Blocked",
    bedMap: "Bed map",
    bedList: "Bed list",
    freeTonight: "Free",
    inHouseTonight: "In house",
    reservedTonight: "Reserved",
    statReserved: "Reserved tonight",
    nextArrivalOn: "Next arrival {date}",
    outOfOrderBeds: "{count, number} out of order",
    blockedStatus: "Blocked",
    roomCalendar: {
      subtitle: "Rooms and beds by business day.",
      previous: "Previous 7 days",
      next: "Next 7 days",
      today: "Today",
      from: "From",
      to: "To",
      emptyFrom: "Add date",
      emptyTo: "Add date",
      pickFrom: "Choose start day",
      pickTo: "Choose end day",
      chosenDay: "The date you chose",
      length: "Days shown",
      lengthOption: "{days, plural, one {# day} other {# days}}",
      lengthTerm: "Term",
      freeRowTerm: "Free all month",
      previousTerm: "Previous term",
      nextTerm: "Next term",
      termHint:
        "Open a booking to move it or change its departure. Dragging works at 30 days or fewer.",
      freeRowTermHint:
        "Places free on every night of the month: the number free on its fullest night. Switch to 30 days for night-by-night counts.",
      freeAllMonth: "{month}: {n, number} of {of, number} free every night",
      bedsPeakLabel: "{month}: up to {n, number} of {of, number} beds taken",
      floorFilter: "Floor",
      allFloors: "All floors",
      floorOption: "Floor {floor}",
      noFloor: "No floor",
      noBuilding: "No building",
      search: "Search by name or room",
      searchPlaceholder: "Name or room",
      filters: "Filters",
      filtersCount: "Filters ({count})",
      filtersHint: "Floor, type, state and what the marks mean",
      showRequested: "Show requested",
      showDeparted: "Show departed",
      collapseAll: "Fold all beds",
      expandAll: "Show all beds",
      overlapCount: "{count, plural, one {# overlap} other {# overlaps}}",
      bookedWhileBlockedCount:
        "{count, plural, one {# booked while blocked} other {# booked while blocked}}",
      legend: "What the marks mean",
      requested: "Requested",
      confirmed: "Confirmed",
      inHouse: "In house",
      overdue: "Overdue",
      departed: "Departed",
      overlap: "Overlap",
      clashes: "Clashes with a booking",
      bookedWhileBlocked: "Booked while blocked",
      blocked: "Blocked",
      outOfService: "Out of order",
      gridLabel: "Rooms and beds by night",
      roomColumn: "Room",
      freeRow: "Free that night",
      freeRowHint:
        "Rooms nothing holds that night. A Guest due out that day has already handed theirs back, and an overdue Guest counts as staying tonight only.",
      freeOn:
        "{date}: {n, plural, one {# of {of, number} free} other {# of {of, number} free}}",
      expand: "Show the beds of {room}",
      collapse: "Fold the beds of {room}",
      bedsTakenLabel: "{n, number} of {of, number} beds taken",
      barLabel: "{guest}, {status}, {from} to {to}",
      barLabelOverdue:
        "{guest}, in house and overdue, arrived {from}, was due to leave {to}, still in the room tonight",
      barOverdueCard: "Overdue · in the room through tonight (was due {to})",
      barLabelLate:
        "{guest}, {status}, has not arrived: was due {from}, leaves {to}",
      barLabelGone:
        "{guest}, did not arrive: was due {from}, nights ended {to}",
      barLateCard: "Not arrived · was due {from}",
      barGoneCard: "Did not arrive · was due {from}, nights ended",
      openBooking: "Open this booking in Reservations",
      noGuestRecorded: "No Guest recorded",
      noEndDate: "No end date",
      refreshFailed:
        "Couldn't refresh. Showing the calendar as it was at {time}.",
      noRoomsTitle: "No rooms yet",
      noRoomsDescription:
        "Add rooms and beds, and they appear here against the days.",
      goToRooms: "Go to Rooms",
      noMatchTitle: "No rooms match",
      noMatchDescription:
        "Nothing on this calendar matches the floor, search or filters chosen.",
      clearFilters: "Clear filters",
      filteredNote:
        "Filtered. The free and overlap counts still cover every room.",
      nothingBooked: "Nothing is booked from {from} to {to}.",
      failedTitle: "The room calendar could not be shown",
      failedDescription: "Nothing was changed. Try again in a moment.",
      retry: "Try again",
      loading: "Loading the room calendar",
      goneTitle: "No longer on the calendar",
      goneNote:
        "This booking was cancelled, checked out or moved out of this window since you opened it.",
      changedNote: "This booking has changed since you opened it.",
      overlapNote:
        "Another booking holds some of these nights in this room. Resolve it before the Guest arrives.",
      clashNote:
        "This request clashes with a confirmed booking; confirming it as it stands would be refused.",
      clashStayNote:
        "This request clashes with a Guest in house on these nights; confirming it as it stands would be refused.",
      clashesStay: "Clashes with a Guest in house",
      windowFailed:
        "That window couldn't be opened. Still showing the one before, as it was at {time}.",
      blockedNote:
        "This room is out of use ({reason}), so its check-in will be refused until it is released.",
      overdueNote:
        "Still in the room: {days, plural, one {# day} other {# days}} past their date of {date}. Check them out in Departures, or change their departure here.",
      notArrivedLate:
        "Not arrived · {days, plural, one {# day} other {# days}} late",
      lateNote:
        "Due to arrive on {date} and not checked in. Check them in from Arrivals, or mark the booking a no-show in Reservations.",
      didNotArriveNote:
        "Nobody checked in for these nights, so the room is not held. The booking stays on the Reservations list until it is marked a no-show or cancelled.",
      wasDueToArrive: "Was due to arrive",
      arrives: "Arrives",
      arrived: "Arrived",
      inRoomSince: "In this room since",
      leaves: "Leaves",
      wasDue: "Was due to leave",
      daysLate: "{days, plural, one {# day} other {# days}}",
      left: "Left",
      booked: "Booked",
      nightsLabel: "Nights",
      nightsSoFar: "Nights through tonight",
      nights: "{count, plural, one {# night} other {# nights}}",
      stayType: "Booked as",
      reservationCode: "Reservation",
      roomStatus: "Room status",
      roomReadiness: {
        ready: "Ready",
        awaiting_inspection: "Clean, awaiting inspection",
        dirty: "Dirty",
        occupied: "A Guest is in it",
      },
      guest: "Guest",
      resident: "Resident",
      balance: "Balance",
      balanceAsOfCharge: "Balance as of the last charge",
      laterNightsPost:
        "Later nights post at the close of the day, or at check-out.",
      laterNightsPostResident:
        "Not charged by the night: instalments post on each due date, with any charge added.",
      folioClosed: "Folio closed",
      open: {
        arrivals: "Open in Arrivals",
        departures: "Open in Departures",
        reservations: "Open in Reservations",
      },
      barWord: {
        overlap: "Overlap",
        bookedWhileBlocked: "Blocked",
        clashes: "Clash",
      },
      typeFilter: "Room type",
      allTypes: "All types",
      stateFilter: "Room state",
      allStates: "All states",
      unitState: {
        available: "Available",
        occupied: "Occupied",
        blocked: "Blocked",
        out_of_service: "Out of order",
      },
      moveHint:
        "Drag a booking to another room or day to move it, or pull its end to change the departure.",
      moveHintTouch: "Tap a booking, then Move… to change its room or dates.",
      dragHint: "Drag to move it, or use Move… in its details.",
      dragHintTouch: "Tap to open it, then use Move… in its details.",
      resizeHint: "Drag to change the departure",
      dropBlocked: "It cannot go here",
      bookHint: "Drag across free nights to book them.",
      moveAndBookHint:
        "Drag a booking to move it or its end to change the departure, or drag across free nights to book.",
      quickDeparture: "Leaves {to} (was {from}) · {nights} in all",
      quickMore: "More options",
      quickSave: "Save",
      moveAction: "Move…",
      moveBooking: "Move booking",
      moveBookingSummary:
        "Check where it would go before anything is saved. Its price is kept unless the room is of another kind.",
      confirmMove: "Move booking",
      moveFrom: "From",
      moveTo: "To",
      cannotMoveTitle: "This cannot be moved",
      moveConflict: {
        past: "The arrival must be today or later.",
        notSellable: "{unit} is let by the bed: choose one of its beds.",
        blocked: "{unit} is blocked for some of those nights.",
        outOfService: "{unit} is out of order for some of those nights.",
        booked:
          "{guest} has booked some of those nights ({from} to {to}). Choose another room or other dates.",
        occupied:
          "{guest} is staying in that room ({from} to {to}). Choose another room.",
        leavesToday: "Leaving today is a check-out. Choose tomorrow or later.",
        ended: "A stay that has ended cannot be moved.",
        noBooking: "A stay with no booking cannot be moved from here.",
      },
    },

    todayLayouts: todayLayoutsMessages.en,
    imports: importsMessages.en,
    inventory: inventoryMessages.en,
    procurement: procurementMessages.en,
    portalDesk: portalDeskMessages.en,
    brandingPresentation: brandingPresentationMessages.en,
    featureConfig: featureConfigMessages.en,
    storefront: storefrontMessages.en,
    palette: paletteMessages.en,
    guests: guestsMessages.en,
    crm: crmMessages.en,
    distributionScreen: distributionMessages.en,
    payments: paymentsMessages.en,
    loyalty: loyaltyMessages.en,
    resources: resourcesMessages.en,
    analyticsCrossModule: crossModuleMessages.en,
    tasks: tasksMessages.en,
    hrProduction: hrProductionMessages.en,
    compliance: complianceMessages.en,
    foodAndBeverage: foodAndBeverageMessages.en,
    dashboard: {
      greetingMorning: "Good morning,",
      greetingAfternoon: "Good afternoon,",
      greetingEvening: "Good evening,",
      updated: "Updated {time}",
      stale: "Couldn't refresh · showing {time}",
      workingDayStill:
        "It is {date} on the clock; the Property moves to the new day at {time}.",
      newBooking: "New booking",
      attentionTitle: "Needs attention",
      nothingNeedsAttention: "Nothing needs attention.",
      attentionIncomplete:
        "Some sections could not be read; this list may be incomplete.",
      attentionMore: "{count, plural, one {# more} other {# more}}",
      notReady: "Room not ready",
      notReadyDetail: "Arriving today; the room is not ready yet.",
      notReadyDirty: "Arriving today; the room has not been cleaned yet.",
      notReadyAwaitingInspection:
        "Arriving today; the room is clean and waiting for inspection.",
      notReadyOccupied: "Arriving today; someone is still in the room.",
      notReadyOutOfService:
        "Arriving today; the room is blocked or out of service.",
      blocked: "Can't check in",
      blockerNotConfirmed: "The booking is not confirmed yet.",
      blockerUnitBlocked: "The unit is blocked.",
      blockerUnitOutOfService: "The unit is out of service.",
      blockerUnitOccupied: "Someone is still in the unit.",
      overdue: "Overdue departure",
      overdueDetail:
        "{days, plural, one {# day} other {# days}} overdue · was due to leave on {date}.",
      overdueLabel: "Overdue · {days, plural, one {# day} other {# days}}",
      leavesOwing: "Leaving with a balance",
      leavesOwingDetail: "Leaves today · balance {balance}",
      outOfService: "Out of service",
      outOfServiceDetail: "Not for sale.",
      openArrivals: "Open arrivals",
      openDepartures: "Open departures",
      openFolio: "Open Folio",
      openBoard: "Open the board",
      openRooms: "Open rooms",
      urgentRepair: "Urgent repair",
      dueBack: "Overdue return",
      dueBackDetail: "Was due back on {date}.",
      requestReference: "MT-{number}",
      openMaintenance: "Open maintenance",
      daysWaiting: "Days not closed",
      daysWaitingCount:
        "{count, plural, one {# day} other {# days}} waiting to be closed",
      daysWaitingDetail:
        "The oldest is {date}. A day's nights are charged when it is closed.",
      openCloseDay: "Open Close the day",
      maintenanceTitle: "Maintenance",
      openRequests: "Open requests",
      statusNew: "New",
      statusInProgress: "In progress",
      statusWaitingForParts: "Waiting for parts",
      roomsOutOfOrder: "Out of order",
      arrivals: "Arrivals",
      checkedIn: "Checked in",
      departures: "Departures",
      checkedOut: "Checked out",
      leaveOverdue:
        "{count, plural, one {# to leave, overdue {days, plural, one {# day} other {# days}}} other {# to leave, longest overdue {days, plural, one {# day} other {# days}}}}",
      occupancy: "Occupancy",
      inHouseOf: "In house · {count} / {of}",
      expectedTonight:
        "Expected tonight {count} / {of} available rooms ({value})",
      tonightOverdue:
        "Counts {count, plural, one {# overdue Guest} other {# overdue Guests}} as staying until checked out.",
      ofSeparator: "/",
      noUnits: "No units to let",
      roomsReadyForArrivals: "Rooms ready for waiting arrivals",
      roomsNotReadyYet:
        "{count, plural, one {# room not ready yet} other {# rooms not ready yet}}",
      toClean: "To clean",
      waitingOnGuestsCount:
        "{count, plural, one {# more waiting on a Guest} other {# more waiting on Guests}}",
      waitingOnGuests: "Waiting for the Guest to leave",
      awaitingInspection: "Awaiting inspection",
      readyRooms: "Ready rooms",
      arrivalsWaiting: "Arrivals waiting on a room",
      arrivalRooms: "Arrival rooms",
      owedOnDepartures: "Owed by Guests leaving or overdue",
      guests: "{count, plural, one {# Guest} other {# Guests}}",
      openFolios: "Open Folios",
      openFoliosOwed: "Owed {amount}",
      openFoliosOwedLater: "Owed {amount}, {later} of it at check-out",
      openFoliosOwedNothing: "Nothing owed",
      overdueOwing: "Overdue with a balance",
      movements: "Today's movements",
      tabArrivals: "Arrivals · {count}",
      tabDepartures: "Departures · {count}",
      stateReady: "Ready",
      stateNotReady: "Not ready",
      stateBlocked: "Can't check in",
      nights: "{count, plural, one {# night} other {# nights}}",
      openEnded: "Open-ended",
      leavesToday: "Today",
      allArrivals:
        "{count, plural, one {Open arrivals} other {All # arrivals}}",
      allDepartures:
        "{count, plural, one {Open departures} other {All # departures}}",
      noArrivalsTitle: "Nobody arrives today",
      noArrivalsDescription:
        "Upcoming and new bookings are on the Reservations screen.",
      noDeparturesTitle: "Nobody leaves today",
      noDeparturesDescription: "Everyone in house is on the Departures screen.",
      openReservations: "Open Reservations",
      cleanFirst: "Clean these first",
      roomCount: "{count, plural, one {# room} other {# rooms}}",
      priorityArrival: "Arrival today",
      priorityInspect: "Arrival · inspect",
      priorityLeaving: "Leaving today",
      priorityQueue: "Queued",
      floor: "Floor {floor}",
      noFloor: "No floor",
      nothingToClean: "No room needs cleaning.",
      rooms: "Rooms",
      ready: "Ready",
      awaiting: "Clean, awaiting inspection",
      dirty: "Dirty",
      roomsByFloor: "Ready rooms by floor",
      roomsEmptyOnly: "Dirty and awaiting inspection count empty rooms only.",
      floorReady: "{count} / {of}",
      owing: "Leaving with a balance",
      largestBalances: "Open Folios owing the most",
      allFolios: "All Folios",
      noBalances: "No open Folio owes anything.",
      noOwingTitle: "Nobody leaves with a balance",
      noOwingDescription:
        "Everyone due to leave today or before has a closed balance.",
      sectionUnavailable: "This section could not be read",
      sectionUnavailableDescription:
        "The rest is current. Try again, or open the screen.",
      retry: "Try again",
      nothingForRole:
        "There is nothing here for your role at this Property yet.",
      filterArrivalsToCome:
        "{count, plural, one {# arrival still to come} other {# arrivals still to come}}",
      filterOwing:
        "{count, plural, one {# Guest leaving with a balance} other {# Guests leaving with a balance}}",
      filterOverdueOwing:
        "{count, plural, one {# overdue departure with a balance} other {# overdue departures with a balance}}",
      filterInService:
        "{count, plural, one {# room in service} other {# rooms in service}}",
      filterReady: "{count, plural, one {# ready room} other {# ready rooms}}",
      filterAwaitingInspection:
        "{count, plural, one {# clean room awaiting inspection} other {# clean rooms awaiting inspection}}",
      filterDirty: "{count, plural, one {# dirty room} other {# dirty rooms}}",
      filterOutOfService:
        "{count, plural, one {# room out of service} other {# rooms out of service}}",
      filterForArrival:
        "{count, plural, one {# room an arrival is waiting on} other {# rooms arrivals are waiting on}}",
      filterCleanFirst:
        "{count, plural, one {# room to clean first} other {# rooms to clean first}}",
      filterFloor:
        "{count, plural, one {# room on floor {floor}} other {# rooms on floor {floor}}}",
      filterNoFloor:
        "{count, plural, one {# room with no floor} other {# rooms with no floor}}",
      filterOpenFolios:
        "{count, plural, one {# open Folio} other {# open Folios}}",
      filterFreeFemale: "{count, number} free tonight in rooms for women only",
      filterFreeMale: "{count, number} free tonight in rooms for men only",
      filterFreeAnyone: "{count, number} free tonight in rooms for anyone",
      emptyBedsTitle:
        "{unit, select, bed {Empty beds tonight} other {Free rooms tonight}}",
      emptyBedsHint:
        "By whom the room admits. Each figure opens those rooms on the map.",
      emptyBedsAllBlocks: "All blocks",
      filterFreeInBlock:
        "{count, number} free tonight in {block}, in rooms for {admits, select, female {women only} male {men only} other {anyone}}",
      filterBlock:
        "{count, plural, one {# room in {block}} other {# rooms in {block}}}",
      openWorkTitle: "Requests and maintenance",
      openWorkHint: "Still waiting on somebody. Each figure opens its list.",
      openWorkRequests: "Requests",
      openWorkMaintenance: "Maintenance",
      openWorkRequestsLink:
        "{count, plural, one {# open request} other {# open requests}}",
      openWorkMaintenanceLink:
        "{count, plural, one {# open maintenance request} other {# open maintenance requests}}",
      openWorkOutOfOrderLink:
        "{count, plural, one {# room or bed out of order} other {# rooms or beds out of order}}",
      openWorkUrgent: "{count} urgent",
      overdueTitle: "Instalments overdue",
      overdueHint:
        "Residents with an instalment past its date. The figure opens them.",
      overdueResidents:
        "{count, plural, one {resident overdue} other {residents overdue}}",
      overdueSummary:
        "{instalments, plural, one {# instalment} other {# instalments}} · {amount} overdue",
      overdueLink:
        "{count, plural, one {# resident} other {# residents}} with an overdue instalment, {amount}",
      rollCallTitle: "Tonight's roll call",
      rollCallHint:
        "{count, plural, one {# resident is} other {# residents are}} in house. Each figure opens the roll call.",
      rollCallLink: "{label}: {count, number}",
      filterShowAll: "Show all",
      filterReadyCount: "{count, plural, one {# ready} other {# ready}}",
      roomOccupiedNoMark:
        "A Guest is still in it; it is cleaned once they leave.",
      activityTitle: "Recent activity",
      activityEmpty: "Nothing recorded since yesterday.",
      openAuditLog: "Open the audit log",
      chargesTitle: "Charges today",
      chargesNote: "Charges less reversals posted today",
      openFinance: "Open Finance",
      bookedTitle: "Booked ahead",
      bookedNote: "Bookings and Stays, not a forecast",
      bookedColNight: "Night",
      bookedColUnits: "Units held",
      bookedColShare: "Booked",
      bookedOf: "{count} of {of}",
      openCalendar: "Open the room calendar",
      stripTitle: "Your Properties",
      stripAttention:
        "{count, plural, =0 {Nothing needs attention} one {# thing needs attention} other {# things need attention}}",
      stripUnread: "Could not be read",
      stripPartial: "some sections unread",
      allRoomsToClean:
        "{count, plural, one {Open the room to clean} other {All # rooms to clean}}",
      allOpenFolios:
        "{count, plural, one {Open the open Folio} other {All # open Folios}}",
      allOwing:
        "{count, plural, one {Open the Guest leaving with a balance} other {All # Guests leaving with a balance}}",
    },
    rates: {
      title: "Nightly rates",
      hint: "What a night costs, by the kind of Unit it is spent in. A booking keeps the price it was taken at.",
      perNight: "per night",
      units:
        "{count, plural, =0 {None at this Property yet} one {# Unit} other {# Units}}",
      noPrice: "No price",
      unpricedHint:
        "Bookings of this kind are taken without a price, and their nights are not charged.",
      unpricedCount: "{count, plural, one {# unpriced} other {# unpriced}}",
      noUnitsHint:
        "None here yet. A price set now applies from the first one you add.",
      stale:
        "Set in {currency}. This Property now trades in {property}, so this price applies to no booking until it is saved again.",
      invalid: "That is not a price in {currency}.",
      priceFor: "Price per night for {type}",
      bedInRoom:
        "{count, plural, =1 {Bed in a single room} other {Bed in a #-bed room}}",
      beds: "{count, plural, =0 {None at this Property yet} one {# bed} other {# beds}}",
      bedAnyRoomHint:
        "Used for every size of room below that has no price of its own.",
      sizeFallbackHint:
        "No price of its own: these beds take the bed price above.",
    },
    configuration: {
      subtitle: "Settings for {property} and its Organization",
      sections: "On this page",
      organizationTitle: "Organization",
      organizationHint:
        "The name your team sees. It applies to every Property in your Organization.",
      organizationName: "Organization name",
      organizationNeedsReach:
        "This applies to every Property, so only an Owner, or a role with access to every Property, can change it.",
      propertyTitle: "Property",
      propertyHint:
        "What this Property is called and the currency it trades in.",
      propertyName: "Property name",
      currency: "Currency",
      currencyFixed:
        "Fixed since a folio was opened or a priced booking was taken here, and it cannot be changed. Every folio and booking keeps the currency it was made in; a different currency needs a Property of its own.",
      currencyChoice:
        "Choose it before you trade. Once a folio is opened or a priced booking is taken here the currency is fixed for good, and every folio and booking keeps the one it was made in.",
      searchCurrency: "Search currencies",
      noCurrency: "No currency matches.",
      timeTitle: "Time and the business day",
      timeHint:
        "Which clock this Property runs on, and when its day rolls over. Anything before the end time still counts to yesterday: arrivals, departures, closing the day and the nightly room charge all follow it.",
      timezone: "Time zone",
      searchTimezone: "Search time zones",
      noTimezone: "No time zone matches.",
      cutoff: "Today rolls over at",
      businessDateNow: "Business date now",
      businessDateAfter: "After saving",
      businessDateForward: "Today moves forward to {date}.",
      businessDateBack:
        "Today moves back to {date}. Check arrivals and departures after saving.",
      modelTitle: "How this Property works",
      modelHint:
        "Sets what the screens start with and what they call things. It changes no rule and no record, so you can switch back at any time.",
      operatingModels: { hotel: "Hotel", dormitory: "Student dormitory" },
      operatingModelHints: {
        hotel: "Guests by the night. Bookings start as a Guest stay.",
        dormitory:
          "Students for a term. The screens say Student and Registration, and new bookings start as a Resident stay.",
      },
      housekeepingTitle: "Housekeeping",
      modulesTitle: "Switched on here",
      modulesHint: "What your team can use at this Property.",
      modulesCount:
        "{count, plural, one {# screen in use} other {# screens in use}}",
      elsewhereTitle: "Managed on their own screens",
      elsewhereHint: "Each of these settings has one home.",
      roomsHint: "Add rooms and beds, and block a unit with a reason.",
      peopleHint:
        "Invite staff, and choose their roles and the Properties they reach.",
      save: "Save changes",
      discard: "Discard",
      saveForProperty: "Save for this Property",
      saveForOrganization: "Save for every Property",
      discardChanges: "Discard changes",
      draftNote: "Not saved yet.",
      confirmOrgTitle: "Change the Organization's default?",
      orgChangeLine:
        "The Organization's default for {setting} changes from “{from}” to “{to}”.",
      reachFollowing:
        "{count, plural, =0 {No Property follows the default, so none of them changes.} one {# Property follows the default and will change.} other {# Properties follow the default and will change.}}",
      reachKeeping:
        "{count, plural, one {# Property keeps its own answer and does not change: {names}.} other {# Properties keep their own answer and do not change: {names}.}}",
      reachMore: "{names} and {count} more",
      confirmOrgChange: "Change the default",
      keepEditing: "Keep editing",
      saving: "Saving…",
      saved: "Saved",
      unchanged: "Nothing to save — these are already the settings.",
      refused:
        "These settings could not be changed. What you see now is what is in effect.",
      stale:
        "Someone saved these settings a moment ago. You are now seeing what they saved; make your change again if it is still needed.",
      currencyFixedRefused:
        "A folio was opened or a priced booking was taken here while you were editing, so the currency is now fixed.",
      closedDay:
        "This would make today a business day that has already been closed. Choose a different end time or time zone.",
      invalid: "Check the values and try again.",
      invalidName: "A name is 2 to 120 characters.",
      invalidTimezone: "Choose a time zone from the list.",
      invalidCurrency: "Choose a currency from the list.",
      invalidCutoff: "Choose a time between 03:00 and 11:45.",
      invalidOperatingModel: "Choose hotel or student dormitory.",
      readOnly:
        "You can see these settings. To change them, your role needs “{permission}”.",
      fields: {
        name: "Name",
        timezone: "Time zone",
        currency: "Currency",
        businessDateCutoff: "Business day ends at",
        operatingModel: "Operating model",
      },
    },
    integrations: {
      subtitle:
        "Where {organization} sends its events, and what has failed to arrive.",
      endpointsCount: "Endpoints",
      deliveringCount: "Endpoints delivering",
      failingCount: "Endpoints failing",
      openFailuresCount: "Deliveries not arrived",
      endpointsTitle: "Webhook endpoints",
      endpointsDescription:
        "Ranza posts the events you choose to these addresses, signed, as they happen.",
      noEndpointsTitle: "No webhook endpoint yet",
      noEndpointsDescription:
        "Add an HTTPS address and choose the events to send to it. Every delivery is signed, and what happened to each one is shown here.",
      noEndpointsReadOnly:
        "No webhook endpoint is registered for this Organization.",
      readOnly:
        "You can see these endpoints. Adding, editing, rotating the secret of, testing and removing them needs integrations.manage with access to the whole Organization.",
      addEndpoint: "Add endpoint",
      addTitle: "Add a webhook endpoint",
      addDescription:
        "Ranza will send each event you choose to this address as signed JSON.",
      nameLabel: "Name",
      namePlaceholder: "Channel manager",
      urlLabel: "HTTPS address",
      urlPlaceholder: "https://example.com/ranza/webhooks",
      urlHint:
        "Must start with https://. Addresses on private networks and this machine are refused.",
      eventsLabel: "Events to send",
      events: {
        reservation_created: "A booking is taken",
        reservation_cancelled: "A booking is cancelled",
        reservation_no_show: "A guest does not arrive",
        stay_checked_in: "A guest checks in",
        stay_checked_out: "A guest checks out",
        folio_line_posted: "A charge or payment is posted to a folio",
      },
      register: "Add endpoint",
      registering: "Adding...",
      secretTitle: "Signing secret",
      secretWarning:
        "Copy this secret now. It is shown only once and cannot be read again. If you lose it, remove this endpoint and add it again.",
      secretUse:
        "Each delivery carries X-Ranza-Timestamp and X-Ranza-Signature. The signature is sha256= followed by the HMAC-SHA256, keyed with this secret, of the timestamp, a full stop and the raw request body.",
      secretCopy: "Copy secret",
      secretCopied: "Copied",
      secretDone: "I have saved it",
      endpointHeading: "Where should events go?",
      endpointHintMissing:
        "Give it a name, an HTTPS address and at least one event.",
      operationHeading: "A delivery that did not arrive",
      retryAllHeading: "Every stopped delivery",
      invalid: {
        name: {
          empty: "Give the endpoint a name.",
          too_long: "Keep the name under 80 characters.",
        },
        url: {
          invalid: "That is not an address.",
          too_long: "Keep the address under 2,048 characters.",
          not_https: "The address must start with https://.",
          has_credentials:
            "The address must not carry a user name or password.",
          blocked_host:
            "That address is on a private network or this machine, which Ranza will not send to.",
        },
        events: {
          none: "Choose at least one event.",
          unknown: "One of those events cannot be sent.",
        },
      },
      refused: {
        not_permitted:
          "You cannot do that here. It needs integrations.manage with access to the whole Organization.",
        duplicate_url: "An endpoint with that address already exists.",
        too_many_endpoints: "An Organization can have ten endpoints.",
        test_in_flight: "A test event is already on its way to this endpoint.",
        unavailable: "That is already closed, or its endpoint was removed.",
        reason_required: "Say why, in at least 3 characters.",
      },
      failed: "That did not work and has been reported. Try again.",
      health: {
        delivering: "Delivering",
        failing: "Failing",
        unused: "No delivery yet",
      },
      lastDelivered: "Last delivered",
      neverDelivered: "Nothing delivered yet",
      queued: "Queued",
      openFailures: "Open failures",
      showFailuresOf: "Show the open failures of {name}",
      narrowedToEndpoint: "Showing only the failures of {name}: {count}.",
      narrowedToUnknownEndpoint:
        "Showing only the failures of the endpoint you chose: {count}.",
      allEndpoints: "All endpoints",
      sends: "Sends",
      sendTest: "Send test event",
      testEvent: "Test event",
      sendingTest: "Queuing...",
      testQueued:
        "Test event queued. It is sent within a few seconds; the result appears here.",
      remove: "Remove",
      removing: "Removing...",
      removeTitle: "Remove this endpoint?",
      removeDescription:
        "{name} stops receiving events and deliveries still on their way are cancelled. Its history stays.",
      removeConfirm: "Remove endpoint",
      dismiss: "Not now",
      failedOperationsTitle: "Deliveries that did not arrive",
      failedOperationsDescription:
        "A failed delivery is retried after 1 minute, 5 minutes, 30 minutes, 2 hours and 12 hours, and then stops. Retry sends it again now.",
      noFailedOperations: "Nothing has failed at this Property.",
      columns: {
        endpoint: "Endpoint",
        whatHappened: "What happened",
        attempts: "Attempts",
        nextAttempt: "Next attempt",
        actions: "Actions",
        closed: "Closed",
        reason: "Reason",
      },
      lastAttemptAt: "Last {when}",
      operationStatuses: {
        failed: "Stopped",
        retrying: "Retrying",
        resolved: "Resolved",
        cancelled: "Cancelled",
      },
      dueNow: "Due now",
      noMoreAttempts: "No more attempts",
      failures: {
        http_error: "The receiver answered with an error",
        timeout: "The receiver did not answer in 10 seconds",
        connection_failed: "Could not connect to the receiver",
        tls_failed: "The receiver's certificate was not accepted",
        blocked_address:
          "The address leads to a private network or this machine",
        invalid_target: "The address cannot be sent to",
        redirect_refused:
          "The receiver redirected, and redirects are not followed",
        secret_unreadable:
          "The stored signing secret could not be read, so nothing was sent",
        source_mismatch:
          "The event did not match the record it named, so it was not sent",
      },
      httpStatus: "HTTP {code}",
      receiverSaid: "It said: {excerpt}",
      retry: "Retry",
      retrying: "Retrying...",
      cancelOperation: "Stop retrying",
      resolveOperation: "Mark resolved",
      reasonLabel: "Reason",
      reasonPlaceholder: "What happened, in a few words",
      reasonHint: "At least 3 characters. It is recorded with your name.",
      reasonInvalid: {
        reason_too_short: "Say why, in at least 3 characters.",
        reason_too_long: "Keep the reason under 500 characters.",
      },
      cancelTitle: "Stop retrying this delivery?",
      cancelDescription:
        "No further attempts are made. The event is not sent to this endpoint.",
      cancelConfirm: "Stop retrying",
      resolveTitle: "Mark this failure resolved?",
      resolveDescription:
        "The delivery stays failed. You are recording that it was dealt with another way.",
      resolveConfirm: "Mark resolved",
      failureAdvice: {
        http_error:
          "Look in the receiver's logs for why it refused, then Retry.",
        timeout:
          "The receiver is slow or down. It is retried automatically; Retry tries now.",
        connection_failed:
          "Check that the receiver is reachable from the internet.",
        tls_failed: "Fix or renew the receiver's HTTPS certificate.",
        blocked_address:
          "Remove this endpoint and add one with a public address.",
        invalid_target:
          "Remove this endpoint and add one with a valid https:// address.",
        redirect_refused: "Register the address it redirects to.",
        secret_unreadable:
          "Check the webhook encryption key and retry, or remove this endpoint and add it again.",
        source_mismatch:
          "Nothing to retry. Mark it resolved once you have looked into it.",
      },
      othersNotAvailable:
        "A webhook is the only integration available today. Channel managers, KBS reporting, e-invoicing and payment providers are not available yet.",
      addressPartHidden: "Part of this address is hidden from you.",
      overdue:
        "{count, plural, one {# delivery has waited more than 5 minutes to be sent. If this stays, sending may have stopped.} other {# deliveries have waited more than 5 minutes to be sent. If this stays, sending may have stopped.}}",
      technicalDetails: "Technical details",
      closedFailuresTitle: "Closed failures",
      closedFailuresDescription:
        "Failures that arrived after all, were stopped by a person, or were marked resolved. Newest first.",
      noClosedFailures: "No failure has been closed at this Property yet.",
      tabOpen: "Open ({count})",
      tabClosed: "Closed",
      failuresViewLabel: "Which failures",
      pagesLabel: "Pages",
      showing: "{from}–{to} of {total}",
      newer: "Newer",
      older: "Older",
      closedByRanza: "Automatic",
      closedByYou: "You",
      closedByColleague: "A colleague",
      closedReasonDelivered: "It was delivered.",
      closedReasonEndpointRemoved: "The endpoint was removed.",
      retryAll: "Retry all stopped",
      retryAllTitle: "Send every stopped delivery again?",
      retryAllDescription:
        "Every delivery at this Property that has stopped is tried again now. Those that fail again follow the usual schedule. Events that were not sent because they did not match their record are left as they are. Each retry is recorded with your name.",
      retryAllConfirm: "Retry all",
      retriedAll:
        "{count, plural, one {# stopped delivery was sent again.} other {# stopped deliveries were sent again.}}",
      apiKeys: apiKeysMessages.en,
      endpointEdit: endpointEditMessages.en,
      notificationQueue: notificationQueueMessages.en,
    },
    branding: {
      subtitle: "How {organization} looks to its guests",
      colorTitle: "Brand colour",
      colorHint:
        "Primary buttons, links, the active menu item and the header accent in the Guest Portal are drawn in this colour. Success, warning and error colours do not change.",
      colorLabel: "Colour (#rrggbb)",
      colorPicker: "Pick the colour",
      colorEmpty: "No colour set: Ranza's own theme is used.",
      defaultTheme: "Default theme",
      colorInvalid: "Write the colour like #0f5132, with the # and six digits.",
      colorReadable:
        "Buttons and filled areas use this colour with {foreground} text.",
      colorTextSame: "Links and text use the colour itself.",
      colorTextDarker:
        "Links and text use a slightly darker shade ({shade}) so they stay readable on white.",
      colorDetails: "Contrast details",
      colorDetailsFill: "Text on filled areas is {foreground}, at {ratio} : 1.",
      colorDetailsText: "Links and text on white: {ratio} : 1.",
      swatchFill: "Buttons and fills",
      swatchText: "Links and text",
      foreground: { white: "white", black: "black" },
      logoTitle: "Logo",
      logoHint:
        "PNG, JPEG or WebP, up to 512 KB and at least 128 px tall. SVG is not accepted because it can carry code.",
      logoLabel: "Logo file",
      logoChoose: "Choose a file",
      logoChange: "Choose another file",
      logoNoFile: "No file chosen",
      logoReading: "Checking the image…",
      logoFacts: "{name}, {width} × {height} px, {size}",
      logoUsable: "This image can be used.",
      logoBlocksSave:
        "To save, choose a different logo or discard the one you chose.",
      logoChosenErrors: {
        too_large: "This file is {size}; a logo can be at most {maximum}.",
        too_small:
          "This image is {height} px tall; a logo must be at least {minimum} px tall.",
        dimensions_too_large:
          "This image is {width} × {height} px; neither side can be over {maximum} px.",
      },
      logoCurrent: "Current logo",
      logoNone: "No logo: Ranza's mark is shown.",
      logoRemove: "Remove the logo",
      logoKeep: "Keep the logo",
      logoWillBeRemoved: "The logo will be removed when you save.",
      logoErrors: {
        empty: "The file is empty.",
        too_large: "The file is larger than 512 KB.",
        svg: "SVG is not accepted because it can carry code. Use PNG, JPEG or WebP.",
        unsupported_type:
          "That is not a PNG, JPEG or WebP image. The contents are checked, not the file name.",
        corrupt: "The image could not be read. The file may be damaged.",
        too_small: "The image must be at least 128 px tall.",
        dimensions_too_large:
          "The image cannot be wider or taller than 4096 px.",
      },
      previewTitle: "Preview",
      previewHint: "How the Guest Portal looks to your guests.",
      previewStay: "My stay",
      previewWhere:
        "Your colour paints the side menu and the buttons, and your logo sits in the top bar. The mark at the top of the side menu stays Ranza's. Guests see a change the next time they open the Portal; its sign-in page stays Ranza's.",
      previewButton: "Primary button",
      previewLink: "A link",
      save: "Save",
      discard: "Discard",
      saving: "Saving…",
      saved: "Saved. Guests see it the next time they open a page.",
      reset: "Reset to default",
      resetDone: "Back to the default theme.",
      resetTitle: "Go back to Ranza's theme?",
      resetConsequence:
        "Guests at every Property will see Ranza's mark and green theme the next time they open the Portal.",
      resetLogoLine:
        "The saved logo is removed. To use it again you would have to upload it again.",
      resetColorLine: "The saved colour {color} is removed.",
      resetConfirm: "Reset the brand",
      resetKeep: "Keep the brand",
      resetDraftLine: "Changes you have not saved are discarded too.",
      refused:
        "That change could not be made. Your access may have changed; refresh the page.",
      error: "Something went wrong. Try again.",
      needsReachTitle:
        "Only someone who reaches every Property changes the brand",
      needsReach:
        "The brand is the whole Organization's. Changing it takes the permission and access to every Property.",
      failedTitle: "The Branding screen could not open",
      failedDescription:
        "The brand could not be read. Try again; if it keeps happening, tell support.",
      retry: "Try again",
    },
    dataExport: {
      tabs: {
        exports: "History",
        schedules: "Schedules",
        newExport: "Request an export",
        newSchedule: "New schedule",
      },
      unavailable:
        "That file is no longer available. Files are kept for {days} days, and a download also needs your role to still cover the data in it. Request it again if you still need it.",
      exportsTitle: "Recent exports",
      exportsDescription:
        "The 50 most recent requests for {organization}, newest first. A ready file can be downloaded for {days} days.",
      noExports: "Nothing has been exported from {organization} yet.",
      noExportsAction: "Request an export",
      noExportsDescription:
        "Request one and it appears here while it is prepared, then stays for {days} days.",
      newExportTitle: "Request an export",
      newExportDescription:
        "Choose what to take out of {organization}, and the kind of file.",
      scope:
        "An export holds everything in the chosen datasets that you can read in {organization}: every Property you reach, and every date unless you choose a range below.",
      datasetsTitle: "What to export",
      datasetsDescription: "Choose at least one dataset.",
      datasets: {
        residents_guests: "Guests and residents",
        reservations_stays: "Reservations and stays",
        rooms_beds: "Rooms and beds",
        folios_payments: "Folios and payments",
        audit_log: "Audit log",
      },
      datasetDescriptions: {
        residents_guests: "Names, email addresses and phone numbers",
        reservations_stays: "Booking dates, statuses and rooms",
        rooms_beds: "Room numbers, floors, kinds and capacities",
        folios_payments:
          "Every charge and payment line on every Folio. Amounts are whole minor units: 5000 is 50.00",
        audit_log: "What was done, by whom, where and why",
      },
      datasetNeeds: "Your role needs “{permission}” to export this.",
      datasetNeedsFrontDesk:
        "Your role needs a front-desk permission, such as “{permission}”, to export this.",
      cannotRequest:
        "Your role can see exports but not request them. Ask whoever manages roles to give it “{permission}”.",
      personalData:
        "This file will hold personal data: names, contact details, bookings, charges or the staff actions in the audit log. Keep it as carefully as the register itself.",
      whoCanDownload:
        "It can be downloaded for {days} days by you, and by colleagues whose role reaches every Property and may export these datasets. Every download is recorded in the audit log.",
      notIncluded:
        "Not included: staff and payroll, rates, food and beverage, inventory, maintenance requests, housekeeping history and guest requests cannot be exported yet. A Property whose module is switched off leaves that dataset out.",
      rangeTitle: "Dates (optional)",
      rangeDescription:
        "Cuts reservations and stays, folio lines and the audit log to these days, both included. Guests and rooms are lists and always come whole. Leave it empty for every date.",
      rangeFrom: "From",
      rangeTo: "To",
      rangeEmptyFrom: "Earliest",
      rangeEmptyTo: "Latest",
      rangePickFrom: "Choose the first day",
      rangePickTo: "Choose the last day",
      rangeClear: "Clear",
      rangeDone: "Done",
      rangeSpan: "{count, plural, one {# day} other {# days}}",
      rangeClock:
        "Days are read on the clock of {property} ({offset} today), not UTC: something there at 00:30 on the 1st is on the 1st.",
      rangeMoot:
        "These dates cut nothing here: guests and rooms are never cut by date.",
      presetLast30: "Last 30 days",
      presetThisMonth: "This month",
      presetLastMonth: "Last month",
      presetThisYear: "This year",
      formatTitle: "File type",
      formatDescription:
        "CSV opens in a spreadsheet. JSON keeps each dataset apart, for other software.",
      formats: {
        csv: { title: "CSV (spreadsheet)" },
        json: { title: "JSON (structured)", hint: "For other software" },
      },
      stackedWarning:
        "In CSV, several datasets share one file: each starts under a “# dataset: name” line, and a spreadsheet opens them as a single sheet. For one clean table per dataset, request them one at a time, or choose JSON.",
      columnsNote:
        "Columns carry the system’s own names. Amounts are whole minor units (5000 is 50.00). Times in the file are UTC; {property} is {offset} today.",
      requestNeedsDataset: "Choose a dataset first.",
      requestNeedsPermission: "Your role cannot request exports.",
      requestButton: "Request export",
      requesting: "Requesting…",
      cancel: "Cancel",
      requestSuccess:
        "Export requested. It appears below while it is prepared.",
      requestFailed:
        "The request could not be made, and nothing was exported. Try again; if it keeps failing, tell your administrator.",
      refusedDatasets: "Your role cannot export: {datasets}.",
      invalid: {
        no_datasets: "Choose at least one dataset.",
        unknown_dataset: "One of those datasets is not offered.",
        unknown_format: "That file type is not offered.",
        range_not_a_day: "One of the dates is not a real day.",
        range_backwards: "The last day is before the first.",
        name_missing: "Give the schedule a name.",
      },
      scheduleTitle: "New schedule",
      scheduleDescription:
        "Repeats an export on its own. Each run is checked as you are when it runs: if you lose the right to a dataset, the schedule pauses.",
      scheduleName: "Name",
      scheduleNamePlaceholder: "e.g. Weekly accounting export",
      frequencyTitle: "How often",
      frequencies: {
        daily: "Daily",
        weekly: "Weekly",
        monthly: "Monthly",
      },
      frequencyEvery: {
        daily: "every day",
        weekly: "every week",
        monthly: "every month",
      },
      firstRun: "The first run is about {when}, then it repeats {every}.",
      scheduleKeeps:
        "Each run appears under History and stays for {days} days. Nobody is emailed, so someone has to come and download it.",
      scheduleNoRange:
        "A schedule exports every date. A range of dates is only for a one-off export.",
      createScheduleButton: "Create schedule",
      creatingSchedule: "Creating…",
      scheduleSuccess: "Schedule created.",
      scheduleFailed:
        "The schedule could not be saved. Try again; if it keeps failing, tell your administrator.",
      schedulesTitle: "Schedules",
      schedulesDescription:
        "Repeating exports for {organization}, running or paused. A schedule runs as the person who made it. It can be paused or resumed; to change anything else, make a new one.",
      noSchedules: "No schedules yet.",
      noSchedulesDescription:
        "A schedule repeats an export on its own, and each run appears under History.",
      scheduleHeaders: {
        name: "Name",
        datasets: "Datasets",
        status: "Status",
        nextRun: "Next run",
      },
      lastRun: "Last run: {when}",
      neverRun: "Not run yet",
      showInHistory: "Show in History",
      scheduleStatuses: {
        active: "Active",
        paused: "Paused",
      },
      madeBy: "Made by {name}",
      pausedBecauseCreatorCannot:
        "Paused because {name} can no longer export these datasets. Resume it once they can, or ask someone who can to make it again.",
      pausedByHand: "Paused. Resume it to run it again.",
      pause: "Pause",
      resume: "Resume",
      tableHeaders: {
        datasets: "Datasets",
        status: "Status",
        requestedAt: "Requested",
      },
      statuses: {
        pending: "Pending",
        processing: "Processing",
        ready: "Ready",
        failed: "Failed",
        expired: "Expired",
      },
      waitingFor: "Waiting {duration}",
      preparingFor: "Preparing for {duration}",
      slowNote:
        "This is taking longer than usual. If it does not change in a few minutes, the service that prepares exports may be stopped: tell your administrator.",
      failures: {
        requester_not_permitted:
          "The requester can no longer export these datasets.",
        too_large:
          "Too large to export: a dataset has more than {rows} rows, or the file is over {megabytes} MB. Request fewer datasets at a time, or choose a range of dates.",
        worker_stopped: "Stopped before it finished. Request it again.",
        internal_error:
          "Could not be completed. Request it again; if it fails again, tell your administrator.",
      },
      requestAgain: "Request again",
      download: "Download",
      downloadNotRequester:
        "Only {name}, or someone whose role reaches every Property, can download this file.",
      downloadRoleLacks:
        "Your role cannot export these datasets, so it cannot download this file.",
      expiresOn: "Available until {date}",
      personalBadge: "Personal data",
      rangeBetween: "{from} to {to}",
      rangeSince: "From {from}",
      rangeUntil: "Until {to}",
      recordCount: "{count, plural, one {# record} other {# records}}",
      failedTitle: "The data export could not be opened",
      failedDescription: "The exports could not be read. Try again.",
      retry: "Try again",
    },
    hr: {
      heading: "HR & Payroll",
      peoplePointer:
        "Employment, rota, leave and pay are kept here. Who can sign in, and what they may do, is on",
      peoplePointerLink: "People",
      subtitle: "Staff contracts, the weekly rota, leave and monthly pay.",
      tabs: {
        employees: "Employees",
        rota: "Rota",
        leave: "Leave",
        payroll: "Payroll",
        rules: "Deduction rules",
        timeClock: "Time clock",
      },
      employees: {
        filterDepartment: "Filter by department",
        person: "Person",
        property: "Property",
        actions: "Actions",
        search: "Search by name, position or department",
        allDepartments: "All departments",
        counts:
          "{employed, plural, one {# person employed} other {# people employed}}{left, plural, =0 {} other {, # left}}",
        showLeft:
          "{count, plural, one {Show # person who left} other {Show # people who left}}",
        noMatch: "Nobody matches that search.",
        allLeft: "Everyone on record has left.",
        showAll: "Show everyone",
        hasLogin: "Has a login",
        wholeOrganization: "Whole Organization",
        anotherProperty: "Another Property",
        noEmployeesReadOnly:
          "No employees are registered yet. People who manage HR can add them.",
        startDateHint:
          "Today or earlier. For someone who starts later, register them on their first day.",
        startDate: "Start date",
        registersAt: "Registers at {property}.",
        edit: "Edit",
        editTitle: "Edit {name}",
        editDescription:
          "Change who they are and what they do now. Pay is changed from a month on, below, so the months already paid stay as they were.",
        detailsSaved: "Details saved.",
        saveDetails: "Save details",
        ibanKeepHint:
          "Leave blank to keep the IBAN on record. A new one replaces it.",
        payHeading: "Pay",
        payNow: "Paid {amount} gross this month.",
        payFrom: "From {month}: {amount}",
        newGrossPay: "New gross pay ({currency})",
        effectiveFrom: "From month",
        payHint:
          "The new pay applies from the first day of that month. Earlier months keep what they were paid, and a month whose payroll is already approved cannot be changed.",
        changePay: "Change pay",
        wageSaved: "Pay change saved.",
        raiseFrom: "{amount} from {month}",
        terminatePeople: "Open People to remove their access",
        title: "Employee Directory",
        register: "Add employee",
        registerTitle: "Register employee",
        registerHeading: "Who is joining the team?",
        registerWhoTitle: "Who are they?",
        registerJobTitle: "What is the job?",
        registerPayTitle: "Pay and start date",
        registerContactTitle: "How to reach them",
        registerHintMissing: "Add the name, the job and the pay to continue",
        editTabDetails: "Details",
        editStartTitle: "When did they start?",
        editContactBankTitle: "Contact and bank",
        editPayNowTitle: "What are they paid now?",
        editPayFromTitle: "From which month?",
        editHintNewPay: "Enter the new gross pay",
        registerDescription:
          "Enter the employee's contract, position and salary details.",
        firstName: "First name",
        lastName: "Last name",
        email: "Email",
        phone: "Phone",
        department: "Department",
        position: "Position",
        contract: "Contract",
        since: "Since",
        grossPay: "Gross pay",
        grossPayIn: "Gross pay ({currency})",
        iban: "IBAN",
        ibanHint: "Shown masked once saved.",
        status: "Status",
        noEmployeesTitle: "No employees registered",
        noEmployeesDescription:
          "Employment records are kept apart from sign-in access, so people added under People do not appear here until you register them.",
        unregisteredTitle: "Staff without an employment record",
        unregisteredDescription:
          "These people can sign in, but they are not on the rota or in payroll until you register them as employees. “Register as employee” links the record to their sign-in; “Add employee” creates a record with no sign-in.",
        registerAsEmployee: "Register as employee",
        registerForLogin: "Linked to the sign-in {email}.",
        submit: "Save employee",
        submitting: "Saving...",
        cancel: "Cancel",
        contracts: {
          full_time: "Full time",
          part_time: "Part time",
          seasonal: "Seasonal",
          fixed_term: "Fixed term",
        },
        statuses: {
          active: "Active",
          terminated: "Left",
        },
        leftOn: "Left {date}",
        terminate: "End employment",
        terminateTitle: "End employment for {name}",
        terminateDescription:
          "Their record, shifts, leave and payslips stay. Ending employment does not remove their access to the system.",
        terminateDate: "Last day of employment",
        terminateConfirm: "End employment",
        terminating: "Ending...",
      },
      rota: {
        previousWeek: "Previous week",
        nextWeek: "Next week",
        thisWeek: "This week",
        emptyTitle: "Nobody to roster yet",
        registerFirst: "Register employees first, then give them shifts here.",
        nobodyHereTitle: "Nobody works at this Property yet",
        nobodyHere:
          "The people on record work at other Properties. Employees with no Property appear on every rota.",
        goToEmployees: "Go to Employees",
        hintReadOnly: "Shifts are set by people who manage HR.",
        title: "Weekly shift rota",
        hint: "Choose a shift for each day; it is saved as you choose. Front desk needs at least one person on every morning and evening.",
        staffMember: "Staff member",
        today: "today",
        shifts: {
          morning: "Morning",
          evening: "Evening",
          day: "Day",
          off: "Off",
        },
        shiftTimes: {
          morning: "07:00–15:00",
          evening: "15:00–23:00",
          day: "09:00–18:00",
          off: "Day off",
        },
      },
      leave: {
        incomplete: "Choose who it is for and both dates.",
        chooseStaffMember: "Choose a person",
        nobodyHereToRequest: "Nobody works here yet: see Employees",
        registerFirstToRequest: "Register an employee first",
        showRequests: "Show requests",
        filterAll: "All",
        emptyTitle: "No leave requests yet",
        noneWithStatus: "No {status} requests.",
        showAll: "Show all requests",
        confirmApproveTitle: "Approve leave for {name}?",
        confirmDeclineTitle: "Decline leave for {name}?",
        confirmDates: "{type}, {from} to {to}.",
        confirmApproveEffect:
          "Approving records this leave as approved. They stay employed and their pay is not reduced.",
        confirmDeclineEffect: "Declining records the request as declined.",
        confirmFinal:
          "A decision is final: it cannot be changed afterwards, and the employee is not told from here, so tell them yourself.",
        title: "Leave requests",
        requestLeave: "Request leave",
        requestLeaveTitle: "Submit leave request",
        leaveWhoTitle: "Who is it for?",
        leaveSearch: "Search by name or department",
        leaveMore:
          "{count, plural, one {# more person} other {# more people}}. Type to find one.",
        leaveNoMatches: "Nobody matches.",
        leaveWhatTitle: "What kind of leave?",
        leaveWhenTitle: "Which days?",
        leaveHintMissing: "Choose who it is for and both dates",
        staffMember: "Staff member",
        type: "Type",
        dates: "Dates",
        days: "days",
        status: "Status",
        actions: "Actions",
        approve: "Approve",
        decline: "Decline",
        clashWarning: "Clashes with another colleague in the same department",
        noLeaves: "No pending or historical leave requests.",
        startsOn: "Starts on",
        endsOn: "Ends on",
        notes: "Notes",
        notesPlaceholder: "Optional notes",
        submit: "Submit request",
        submitting: "Submitting...",
        cancel: "Cancel",
        employeeLeft: "Has left",
        types: {
          annual: "Annual leave",
          sick: "Sick leave",
          unpaid: "Unpaid leave",
          emergency: "Emergency leave",
          maternity: "Maternity leave",
        },
        statuses: {
          pending: "Pending",
          approved: "Approved",
          rejected: "Rejected",
        },
      },
      payroll: {
        notApproved: "Not approved yet",
        blockedBadge: {
          period_not_ended: "Month not ended",
          no_employees: "Nobody to pay",
          no_deduction_rules: "No rules",
        },
        goToEmployees: "Go to Employees",
        confirmPlaceholders:
          "The deduction rates come from the rules on the Deduction rules tab. The Turkish defaults have not been verified: have an accountant check them before approving.",
        confirmUnderstood:
          "I have checked the deduction rules, and I understand an approved run is locked and can only be undone by a reversal.",
        confirmHintMissing: "Tick the box to approve this run.",
        payslipDeductionsTitle: "Pay and deductions",
        print: "Print",
        period: "Period",
        summaryGrossNet: "Gross {amount}, net {total}",
        gross: "Gross",
        net: "Net pay",
        socialSecurity: "Social security",
        incomeTax: "Income tax",
        stampDuty: "Stamp duty",
        approve: "Approve payroll",
        approving: "Approving...",
        approved: "Approved",
        previousPeriod: "Previous period",
        nextPeriod: "Next period",
        confirmTitle: "Approve payroll for {period}?",
        confirmBody:
          "{count, plural, one {# employee} other {# employees}} will be recorded as the payroll for {currency}: {amount} gross and {total} net. Nothing is paid from here.",
        confirmLocked:
          "Approving locks the run. It cannot be changed: a mistake is undone by a reversal, and the month can then be paid again with an adjustment run.",
        confirm: "Approve and lock",
        cancel: "Cancel",
        approvedOn: "Approved {date}. An approved run cannot be changed.",
        organizationWide:
          "Approving covers every active employee of the Organization, at every Property.",
        payslip: "Payslip",
        payslipTitle: "Payslip",
        paidTo: "Paid to",
        noBankAccount: "No bank account on file",
        actions: "Actions",
        placeholderTitle: "Deduction rates are not verified",
        placeholderBody:
          "The default Turkish rates have not been verified by an accountant. The rules are edited on the Deduction rules tab, and each payslip keeps a copy of the deductions as they were when it was calculated.",
        needsReach: {
          title: "Payroll is run for the whole Organization",
          description:
            "It covers every Property, so it needs access to all of them. Ask someone with Organization-wide access.",
        },
        blocked: {
          period_not_ended:
            "This period has not ended yet, so it cannot be approved. Payroll is approved after the last day of the month.",
          no_employees: "There are no active employees to pay in this period.",
          no_deduction_rules:
            "There is no deduction rule for this currency in force on the last day of the period. Check the rules on the Deduction rules tab, then come back.",
        },
      },
      outcomes: {
        invalid: {
          effectiveFrom:
            "Check the month: pay cannot start before the month the person was hired.",
          name: "Enter a first and last name.",
          department: "Enter a department.",
          position: "Enter a position.",
          email: "That email address does not look right.",
          grossPay:
            "Enter the gross pay as a number, with no more decimals than the currency has.",
          currency: "That currency is not recognised.",
          iban: "That IBAN does not look right.",
          period: "That payroll period is not valid.",
          dates:
            "Check the dates: an end cannot be before the start, and a start cannot be in the future.",
          terminatedOn:
            "Check the last day: it cannot be before the day they started.",
          shiftTime: "That shift time is not valid.",
          request:
            "That request could not be read. Reload the page and try again.",
          reason: "Say why (at least 3 characters).",
          rule: "That rule is not valid: rates run from 0 to 100%, brackets must climb, and the last one is open.",
          idempotencyKey:
            "That payment attempt was not recognised. Reload the page and try again.",
          status: "That payment status is not valid.",
          breakMinutes: "Enter the break in whole minutes.",
        },
        refused: {
          wage_period_approved:
            "That month's payroll is already approved, so pay cannot start in it or before it. Choose a later month.",
          not_permitted:
            "You cannot do that here, or it has changed since this page loaded.",
          employee_terminated:
            "That employee has left, so nothing new can be recorded for them.",
          already_terminated: "That employee has already left.",
          already_registered:
            "That person already has an employment record in this Organization.",
          other_property: "That employee is assigned to a different Property.",
          leave_overlap:
            "That employee already has approved leave over some of these days.",
          leave_decided: "That request has already been decided.",
          payroll_needs_organization_reach:
            "Payroll covers every Property, so it can only be approved with access to all of them.",
          payroll_no_employees:
            "There are no active employees to pay in this period.",
          payroll_mixed_currency:
            "Employees are paid in more than one currency, and a payroll run is in one. The Payroll tab lists who is paid in what.",
          payroll_period_not_ended:
            "That period has not ended, so it cannot be approved yet.",
          payroll_draft_exists:
            "A draft run for this period already exists and cannot be cleared from this screen. Ask Prizic support to remove it before approving.",
          payroll_currency_required:
            "This period has employees paid in more than one currency. A run covers one currency at a time: choose one first.",
          payroll_no_deduction_rules:
            "There is no deduction rule for this currency in force on the last day of the period. See the Deduction rules tab.",
          payroll_run_not_reversible:
            "That run cannot be reversed: only an approved regular or adjustment run can.",
          payroll_already_reversed: "That run has already been reversed.",
          payroll_not_reversed:
            "An adjustment run can only replace a run that has been reversed.",
          payroll_already_adjusted:
            "This period and currency already has a run in force.",
          payout_key_reused:
            "That payment key was already used for a different payment.",
          payout_already_paid: "That payslip is already recorded as paid.",
          payout_not_payable:
            "No payment can be recorded for that payslip: it is reversed, is a reversal, or has nothing to pay.",
          payout_order:
            "That payment cannot be recorded in that order: a payment recorded as paid does not change.",
          clock_no_employee:
            "No employee record is linked to your login. Ask for yours to be matched to it.",
          clock_no_property:
            "Your employee record has no Property, so the clock cannot start.",
          clock_ambiguous:
            "You are employed in more than one Organization: say which.",
          clock_already_in: "You are already clocked in. Clock out first.",
          clock_not_in: "You have no open time entry.",
          clock_break_too_long:
            "The break cannot be longer than the time worked.",
          time_entry_own_hours: "You cannot approve your own hours.",
          rule_overlaps:
            "That rule cannot sit beside another one with the same code over the same days.",
          rule_not_found:
            "That rule was not found, or is no longer in force. Reload the page.",
        },
        error:
          "Something went wrong, and it has been reported. Try again in a moment.",
      },
    },
    roomsPage: {
      otherRooms: "Other rooms",
      addDescription: "Create rooms in one go. They are numbered in sequence.",
      admitsTitle: "Who it admits",
      admitsHint:
        "For every room added. A room for women or men only refuses anybody else when they are booked.",
      admitsChange: "Change who {room} admits",
      admitsHeading: "Who {room} admits",
      admitsChangeHint:
        "For the room and every bed in it. A change that would refuse somebody booked into it, or staying in it, is refused.",
      admitsSave: "Save",
      admitsSaving: "Saving…",
      admitsStillHeld:
        "Somebody booked into this room, or staying in it, would no longer be admitted. Move them first, or open the room to anyone.",
      admitsRefused: "You cannot change who this room admits.",
      roomTypeLabel: "Room type",
      firstNumberHint:
        "Digits only, 1 to 8 of them, for example 101. Rooms are numbered in sequence from here.",
      previewRange:
        "{count, plural, one {Adds room {first}} other {Adds # rooms: {first} to {last}}}",
      previewFloor: "floor {floor}",
      previewSleeps: "sleeps {count}",
      previewBeds:
        "{count, plural, one {1 bed per room} other {# beds per room, A to {last}}}",
      previewIncomplete:
        "Enter the first room number to see what will be created.",
      addHeading: "Which rooms are you adding?",
      addWhatTitle: "What are they?",
      addNumbersTitle: "Which numbers?",
      addWhereTitle: "Where are they?",
      addCount: "{count, plural, one {Add # room} other {Add # rooms}}",
      firstNumberInvalid:
        "Use digits only, 1 to 8 of them, for example 101. Letters and dashes are not accepted.",
      countInvalid: "Enter how many rooms to add, from 1 to 60.",
      capacityInvalid: "Enter a number from 1 to {max}.",
      floorInvalid: "Enter a floor from -20 to 200, or leave it empty.",
      buildingInvalid: "Use at most 60 characters.",
      taken:
        "Room {name} already exists at this Property, so no rooms were added. Change the first number or how many to add so that no number repeats.",
      notPermitted:
        "Adding rooms needs the permission “{permission}”, and your role doesn't include it. Ask someone who manages staff in your Organization — Owners and Managers can — to add it to your role.",
      refused:
        "Those rooms can't be added right now. Reload the page; if it keeps happening, tell your Owner or a Manager.",
      bedsOnlyRoom:
        "Only a room can be let by the bed. Choose Room as the type.",
      invalidGeneric: "Check the numbers and try again.",
      discardDraft: "Discard the rooms you were about to add?",
      discardDraftHint:
        "Nothing has been created yet. The numbers you typed will be lost.",
      discardConfirm: "Discard",
      discardKeep: "Keep editing",
      alreadyInUse: "Already in use: {names}",
      addLargeConfirm:
        "That is {count, number} rooms, {first} to {last}, and a room cannot be renamed or removed afterwards. Press again to add them.",
      addCountSure: "Yes, add {count, number} rooms",
      added:
        "{count, plural, one {Added room {first}.} other {Added # rooms: {first} to {last}.}}",
      statFree: "Free tonight",
      statFreeHint:
        "Empty now and with no booking for tonight. The room calendar's Free row also counts rooms whose Guest leaves today.",
      roomMap: "Room map",
      roomColumn: "Rooms",
      roomList: "Room list",
      roomDetails: "Room details",
      blockNeedsPermission:
        "Blocking or unblocking a room needs “{permission}”, which your role doesn't include. Ask whoever manages staff in your Organization to add it to your role.",
      reportStillOpen:
        "You can still report a problem, which tells maintenance.",
      occupiedCannotBlock:
        "A Guest is in this room, so it can't be blocked. Move the Guest from the room calendar, or check them out, first.",
      showOnCalendar: "Show on the room calendar",
      openStay: "Open stay",
      unitStateReservedLate:
        "A booking here was due on {date} and nobody has checked in. Check them in, or mark it a no-show in Reservations.",
      reservedLateBadge: "Not arrived · due {date}",
      findRoom: "Find a room or a guest",
      showStates: "Show rooms that are",
      showAll: "Show all rooms",
      noMatchTitle: "No rooms match",
      noMatchDescription:
        "No room matches this search with these filters. Your Property still has its rooms.",
      targetHidden: "Room {room} is hidden by the filters you set.",
      noRoomsReadOnly:
        "No rooms have been added to this Property yet. Someone whose role holds “{permission}” can add them.",
      housekeepingLink: "Which are clean or dirty? See Housekeeping",
      refresh: "Refresh",
    },
    housekeeping: {
      subtitle: "Every room at {property}",
      noRoomsTitle: "No rooms here yet",
      noRoomsDescription:
        "Rooms added on the Rooms page appear here, with whether each one needs cleaning.",
      statRooms: "Rooms",
      statDirty: "Dirty",
      statClean: "Clean",
      statInspected: "Inspected",
      statReady: "Ready to let",
      room: "Room",
      location: "Where",
      status: "Status",
      changed: "Last changed",
      occupancy: "Occupancy",
      dirty: "Dirty",
      clean: "Clean",
      inspected: "Inspected",
      notRecorded: "Not recorded yet",
      inHouse: "Guest in house",
      vacant: "Vacant",
      outOfService: "Out of service",
      beds: "{count, plural, one {# bed} other {# beds}}",
      floorNumber: "Floor {floor}",
      markClean: "Mark clean",
      markInspected: "Mark inspected",
      markDirty: "Mark dirty",
      saving: "Saving…",
      marked: "{count, plural, one {# room updated} other {# rooms updated}}",
      refused:
        "Those rooms couldn't be updated. The board now shows what you can change.",
      invalid: "Choose between one and sixty rooms.",
      readOnly:
        "You can see every room here but not change it. A manager can give your role permission to update room status.",
      roomActions: "Actions for {room}",
      actions: "Actions",
      inspectionTitle: "Check rooms after cleaning",
      inspectionHint:
        "When on, a cleaned room waits for someone to mark it inspected before it can be let again. Switching this never changes what any room is marked.",
      organizationDefault: "For the whole Organization",
      thisProperty: "For this Property",
      useDefault: "Use the Organization's setting ({value})",
      on: "On",
      off: "Off",
      flow: "What a room goes through",
      flowReady: "Ready to let",
      saved: "Saved",
      settingRefused:
        "That setting couldn't be changed. What you see now is what applies.",
      defaultNeedsReach:
        "This applies to every Property, so only an Owner, or a role with access to every Property, can change it.",
      awaitingInspection: "Awaiting inspection",
      inspectionReadOnlyOn:
        "A cleaned room at this Property waits for an inspection before it is ready to let. A manager can change this.",
      inspectionReadOnlyOff:
        "A cleaned room at this Property is ready to let without an inspection. A manager can change this.",
      todayColumn: "Today",
      priorityArrival: "Arrival today",
      priorityInspect: "Arrival · inspect",
      priorityLeaving: "Leaving today",
      floorFilter: "Floor",
      selectAllRooms:
        "Select all {count, plural, one {# room} other {# rooms}} in this filter",
      noFloor: "No floor",
      neverMarked: "Never marked",
      reportProblem: "Report a problem",
      reportFault: {
        eyebrow: "Report a problem",
        lead: "This opens a work order on the maintenance board for the fault in this room. You stay on the board.",
        outOfOrder: "If the room has to come out of service,",
        fullReport: "use the full report.",
        hint: "Describe the problem in at least 3 characters",
        submit: "Report",
        submitting: "Reporting…",
        raised: "Reported as MT-{number}.",
        done: "Done",
        invalid:
          "Describe the problem in 3 to 200 characters; details can be up to 2000.",
        refused:
          "Reporting a problem in a room needs both housekeeping and maintenance permission.",
      },
      turnoverTab: "Turnover",
      stayoverTab: "Stayover due · {count}",
      stayoverTile: "Stayover due",
      stayoverDue: "Due",
      stayoverDone: "Cleaned today",
      stayoverSchedule: "Schedule",
      stayoverAllDone: "Every room in use is cleaned for today.",
      stayoverReadOnly:
        "You can see these rooms but not mark them cleaned. A manager can give your role permission to update room status.",
      stayoverBlockFilter: "Block",
      stayoverAllBlocks: "All blocks",
      stayoverAllFloors: "All floors",
      noBlock: "No block",
      stayoverGroupProgress: "{done} of {total} cleaned",
      stayoverPeople:
        "{count, plural, one {# person in the room} other {# people in the room}}",
      stayoverCleanedToday: "Cleaned today",
      stayoverOverdue:
        "{count, plural, one {Overdue by # day} other {Overdue by # days}}",
      stayoverDueToday: "Due today",
      stayoverLastCleaned: "Last cleaned {date}",
      stayoverSince: "In since {date}",
      stayoverUndoRoom: "Undo cleaning of {room}",
      stayoverUndo: "Undo",
      stayoverMarkRoom: "Mark {room} cleaned",
      stayoverMark: "Mark cleaned",
      stayoverRefused:
        "That couldn't be recorded. The list now shows what is true.",
      stayoverEmptyTitle: "No rooms in use are due",
      stayoverEmptyDescription:
        "A room somebody is staying in appears here on the day it is due. At this Property: {schedule}.",
      cadenceNone: "No schedule",
      cadenceEvery: "{count, plural, one {Every day} other {Every # days}}",
      cadenceWeekly: "Every week on {day}",
      stayoverSettingsTitle: "Cleaning rooms in use",
      stayoverSettingsHint:
        "How often a room somebody is staying in is cleaned. Rooms fall due on this schedule and appear under Stayover due on the Housekeeping screen. Cleaning after a departure is not affected.",
      stayoverKindDefault: "Follow the default ({value})",
      stayoverFollowsDefault: "Follows the default",
      stayoverKindNone: "Never",
      stayoverKindInterval: "Every few days",
      stayoverKindWeekly: "Once a week",
      stayoverEvery: "Every",
      stayoverOn: "On",
      stayoverApplies: "Applies at this Property: {schedule}.",
      stayoverSave: "Save schedule",
    },
    maintenance: {
      heading:
        "Problems reported here, the rooms they hold out of order, and the equipment serviced on a plan.",
      newRequest: "New request",
      requestsTab: "Requests",
      settingsTab: "Settings",
      statOpen: "Open",
      statUrgent: "Urgent",
      statOutOfOrder: "Out of order",
      statDone: "Done in 30 days",
      reference: "MT-{number}",
      bedInRoom: "Bed {bed} · {room}",
      outOfOrder: "Out of order",
      backOn: "Back {date}",
      overdueSince: "Was due back {date}",
      notAssigned: "Not assigned",
      noLongerHere: "{name} (no longer at this Property)",
      formerStaff: "A former Staff Member",
      emptyColumn: "Nothing here",
      noRequestsTitle: "No requests at {property}",
      noRequestsDescription:
        "When something breaks, report it here or from Rooms. Anyone at the Property can.",
      readOnly:
        "You can see every request. Moving, assigning and cancelling them needs the permission to manage maintenance.",
      sheetReadOnly:
        "You can read this request but not change it. Changing it needs the permission to manage maintenance.",
      attachments: {
        title: "Photos and documents",
        empty: "Nothing has been attached to this request yet.",
        add: "Add a photo or PDF",
        sending: "Uploading…",
        caption: "Caption (optional)",
        hint: "JPEG, PNG, WebP or PDF, up to {max} each. You can drop files here.",
        open: "Open {name}",
        by: "{who}, {when} · {size}",
        added: "{count, plural, one {# file added.} other {# files added.}}",
        tooLarge: "A file can be at most {max}.",
        wrongType: "Only JPEG, PNG, WebP and PDF files can be attached.",
        refused:
          "You may not attach files to this request, or it is no longer within your reach.",
        invalid:
          "The file was not accepted: it is empty or is not the type it says it is.",
        unavailable: "File storage is not switched on for this installation.",
        failed:
          "The file could not be uploaded. Check your connection and try again.",
        loadFailed: "The files could not be read. Reload the page.",
      },
      filterPriority: "Priority",
      filterAssignee: "Assignee",
      allPriorities: "Any priority",
      everyone: "Anyone",
      unassigned: "Not assigned",
      outOfOrderOnly: "Out of order only",
      showCancelled: "Show cancelled",
      moveTo: "Move to {state}",
      cardActions: "Actions for MT-{number}",
      openRequest: "Open MT-{number}",
      reportedBy: "Reported by {who}",
      reportedByPlan: "Raised by the service plan",
      reportedOn: "Reported {when}",
      where: "Where",
      details: "Details",
      noDetails: "No details given.",
      assignee: "Assigned to",
      priority: "Priority",
      state: "State",
      cancelReason: "Why it was cancelled",
      outOfOrderSince: "Since {when}",
      heldAfterDone:
        "Done, and the room stays out of order until someone returns it to service.",
      assign: "Assign",
      reopen: "Reopen",
      cancelRequest: "Cancel request",
      cancelTitle: "Cancel MT-{number}?",
      cancelHint:
        "Cancel only what was reported by mistake or is not a fault. When something is fixed, move it to Done instead.",
      reason: "Reason",
      reasonPlaceholder: "Reported twice",
      keep: "Keep it",
      takeOutOfOrder: "Take room out of order",
      takeOutHint:
        "Nobody will be able to sell it or check anyone into it until it returns to service.",
      expectedBack: "Expected back (optional)",
      returnToService: "Return to service",
      returnHint:
        "The room becomes available again. It comes back no cleaner than it was.",
      note: "Note (optional)",
      notePlaceholder: "Checked and working",
      reportTitle: "Report a problem",
      reportDescription:
        "Anyone at the Property can report. Nobody is notified: the request appears on this board, which refreshes whenever someone comes back to it.",
      searchRequests: "Search requests",
      searchPlaceholder: "Number, title, room or person",
      mine: "Assigned to me",
      assignToMe: "Assign to me",
      reportedAge: "Reported {age}",
      movedAge: "Moved here {age}",
      doneReturnsRoom: "Done also puts {room} back on sale, as {state}.",
      doneKeepsRoomOut:
        "Done leaves {room} out of order until someone who may return rooms confirms it.",
      doneHoldsRoom:
        "Done leaves {room} out of order until someone returns it to service.",
      noMatchTitle: "No request matches",
      noMatchDescription: "Nothing fits the filters you set.",
      showAllRequests: "Show all requests",
      alreadyOpenForRoom: "Already open for this room",
      saveForProperty: "Save for this Property",
      saveForOrganization: "Save for every Property",
      unsavedChanges: "You have changes that are not saved yet.",
      discardChanges: "Discard changes",
      confirmOrgTitle: "Change the Organization's default?",
      orgChangeLine:
        "The Organization's default for {setting} changes from “{from}” to “{to}”.",
      orgChangeNote:
        "A change applies to the next move, never to a room already out of order.",
      confirmOrgChange: "Change the default",
      keepEditing: "Keep editing",
      whatIsWrong: "What is wrong?",
      whatPlaceholder: "The shower drain is blocked",
      moreDetails: "Details (optional)",
      unit: "Room or bed",
      chooseUnit: "Choose a room or bed",
      howUrgent: "How urgent?",
      assignTo: "Assign to",
      decideLater: "Decide later",
      outOfOrderSwitch: "Take it out of order until it is fixed",
      unitBlocked: "This room is blocked, so it is already not sold.",
      alreadyOut: "Already out of order",
      send: "Send request",
      saving: "Saving…",
      save: "Save",
      close: "Close",
      impactTitle: "Somebody is affected",
      impactInHouse: "{guest} is staying in {unit} until {date}.",
      impactInHouseOpen: "{guest} is staying in {unit}.",
      impactBooking: "{guest} is booked into {unit} from {from}.",
      impactChangeBooking: "Change booking",
      impactOpenBooking: "Open booking",
      aGuest: "A Guest",
      impactHint:
        "Nothing will be cancelled or moved. The front desk will need to move them.",
      confirmOutOfOrder: "Take it out of order anyway",
      reportHeading: "What needs fixing?",
      reportHintMissing: "Choose a room or equipment and say what is wrong.",
      reported: "Request MT-{number} sent.",
      saved: "Saved.",
      returned: "The room is back in service.",
      heldElsewhere:
        "Let go. Another request still keeps the room out of order.",
      stillOut:
        "Done. The room stays out of order until someone who may return rooms confirms it.",
      refused: "That did not go through. The page now shows what is true.",
      invalid: "Something in the form is not right.",
      stale: "Someone else moved this request first. It is now {state}.",
      blocked: "This room is blocked, so it cannot be taken out of order.",
      needsAssignee:
        "Assign someone first. This Property asks for an assignee before work starts.",
      outOfReach: "That person does not work at this Property.",
      needsReturnPermission:
        "Returning the room needs the permission to take rooms out of order.",
      settingsTitle: "How maintenance works here",
      settingsHint:
        "A Property follows its Organization unless it says otherwise. Nothing changes until you press Save, and a change applies to the next move, never to what is already out of order.",
      assigneeRequired: "Somebody is assigned before work starts",
      whenReturns: "A room comes back into service",
      onDone: "When its request is done",
      onConfirmation: "Only when someone confirms",
      returnsAs: "It comes back as",
      organizationDefault: "Organization default",
      thisProperty: "This Property",
      useDefault: "Use the Organization's ({value})",
      yes: "Yes",
      no: "No",
      settingRefused: "The setting was not saved.",
      defaultNeedsReach:
        "This applies to every Property, so only an Owner, or a role with access to every Property, can change it.",
      settingReadOnly:
        "Changing this needs the permission to manage maintenance.",
      reportProblem: "Report a problem",
      equipmentTab: "Equipment",
      planTab: "Service plan",
      addEquipment: "Add equipment",
      editEquipment: "Change equipment",
      equipmentName: "Name",
      equipmentNamePlaceholder: "Washing machines",
      category: "Category",
      categoryPlaceholder: "Laundry",
      whereIs: "Where it is",
      atRoom: "In a room",
      atPlace: "Somewhere else",
      place: "Place",
      placePlaceholder: "Laundry room",
      interval: "Serviced every (months)",
      intervalHint: "Leave it empty if it is not serviced on a schedule.",
      equipmentHeading: "What are we keeping track of?",
      equipmentHintMissing:
        "Give it a name and a category, and say where it is.",
      lastServiced: "Last serviced",
      nextService: "Next service",
      notScheduled: "Not scheduled",
      neverServiced: "Not serviced yet",
      retire: "Retire",
      restore: "Restore",
      retired: "Retired",
      showRetired: "Show retired",
      noEquipmentTitle: "No equipment at {property}",
      noEquipmentDescription:
        "Register what is serviced and can break — boilers, lifts, machines — and plan its servicing.",
      equipmentReadOnly:
        "Changing the register needs the permission to keep equipment.",
      noPlanTitle: "Nothing is scheduled",
      noPlanDescription:
        "Give an item a service interval under Equipment and it appears here by its next service date.",
      daysOverdue:
        "{count, plural, one {# day overdue} other {# days overdue}}",
      dueToday: "Due today",
      inDays: "{count, plural, one {in # day} other {in # days}}",
      everyMonths: "{count, plural, one {every month} other {every # months}}",
      createWorkOrder: "Create work order",
      workOrderOpen: "Work order MT-{number} open",
      workOrderTitle: "Service: {name}",
      service: "Service",
      equipment: "Equipment",
      noEquipmentChosen: "No equipment",
      noRoomChosen: "No room",
      chooseRoomOrEquipment: "Choose a room, equipment or both.",
      costTitle: "What it cost",
      cost: "Cost",
      vendor: "Done by",
      vendorPlaceholder: "Boğaz Teknik",
      noCost: "No cost recorded",
      chargeTitle: "Charge a Guest",
      chargeHint:
        "A line on the Guest's Folio. A mistake is reversed on the Folio.",
      guest: "Guest",
      chooseGuest: "Choose a Guest",
      amount: "Amount",
      charge: "Charge",
      noChargeable: "Nobody who stayed in this room has an open Folio.",
      reversedCharge: "reversed",
      inHouseNow: "in house",
      leftOn: "left {date}",
      loading: "Loading…",
      chargeUnavailable: "The Guests could not be loaded just now. Try again.",
      actions: "Actions",
      change: "Change",
      conditions: {
        working: "Working",
        due: "Service due",
        overdue: "Service overdue",
        fault: "Fault",
      },
      states: {
        new: "New",
        in_progress: "In progress",
        waiting_for_parts: "Waiting for parts",
        done: "Done",
        cancelled: "Cancelled",
      },
      priorities: {
        urgent: "Urgent",
        this_week: "This week",
        can_wait: "Can wait",
      },
      returnAs: {
        dirty: "Dirty",
        clean: "Clean",
        inspected: "Inspected",
      },
    },

    analytics: {
      rangeToday: "Today",
      range7d: "Last 7 days",
      range30d: "Last 30 days",
      rangeMonth: "Month",
      rangeSelectorLabel: "Reporting period",
      financialsMaskedNotice:
        "Revenue figures are shown only to staff who manage money. Ask your manager if you need them.",
      cash: "Cash",
      card: "Card",
      bankTransfer: "Bank Transfer",
      other: "Other",
      month: {
        navigation: "Reporting month",
        previousMonth: "Previous month",
        nextMonth: "Next month",
        monthToDate: "Month to date · {closed} of {total} days closed",
        openNote:
          "Occupancy counts every day so far. Revenue and the rates that divide it cover the closed days only: a night is charged when its day closes, and today's has not.",
        asOf: "As of {date}. A correction counts on the night it corrects, so an earlier month can still change.",
        noActivityTitle: "Nothing happened in {month}",
        noActivityDescription:
          "The Property had no Stay and no charge by then, so there are no rates to show. Nothing happening is not the same as zero.",
        notFoundTitle: "Analytics are not available for this Property",
        notFoundDescription:
          "Analytics may not be switched on at this Property, or you may not have access to it.",
        headline: "Headline figures",
        occupancy: "Occupancy",
        occupancyArithmetic:
          "{occupied} occupied ÷ {available} available nights",
        occupancyNone: "No available nights, so there is nothing to divide.",
        adr: "Average daily rate (ADR)",
        adrArithmetic: "{revenue} room revenue ÷ {nights} charged Guest nights",
        adrNone: "No charged Guest nights yet, so there is nothing to divide.",
        revPar: "Revenue per available night (RevPAR)",
        revParArithmetic: "{revenue} room revenue ÷ {nights} available nights",
        revParNone: "No day has closed yet, so there is nothing to divide.",
        againstPrior: "vs {month}: {value}",
        pointsChange: "{value} points",
        sameElapsedDays: "Compared with the same elapsed days of {month}.",
        noPrior:
          "{month} had no activity, so there is nothing to compare with.",
        noPriorWithin:
          "{month} had no activity in its first {days, plural, one {day} other {# days}}, the days that match this month so far, so there is nothing to compare with.",
        revenue: "Revenue",
        roomNightsCharged: "Room nights charged",
        corrections: "Corrections (reversed nights)",
        netRoomRevenue: "Net room revenue",
        otherRevenue: "Other revenue (net)",
        totalRevenue: "Total revenue",
        collected: "Booked and collected",
        revenueBooked: "Revenue booked",
        moneyCollected: "Money collected",
        owedChange: "The change in what Guests owe",
        owedChangeNote:
          "Revenue booked less money collected: positive means Guests owe more than at the start of the month. This is not a receivables report.",
        collectedByMethod: "Collected by method",
        nights: "Nights",
        availableNights: "Available nights",
        occupiedNights: "Occupied nights",
        guestNights: "Guest nights",
        residentNights: "Resident nights",
        residentNote:
          "A Resident's nights are not charged as room nights, so a Property with many Resident nights shows low room revenue here.",
        days: "Day by day",
        dayCol: "Day",
        occupiedCol: "Occupied nights",
        occupancyCol: "Occupancy",
        revenueCol: "Room revenue",
        openDay: "Open day",
        notYetCharged: "Not yet charged",
        monthTotal: "Total",
        unitTypes: "By unit type",
        unitTypeCol: "Unit type",
        unitTypeNote:
          "Each night belongs to the type of the unit it was slept in. The rows add up to the figures above.",
        adrCol: "ADR",
        uncharged: "Nights with no charge",
        unchargedNote:
          "Occupied nights of the closed days that no room night charge covers, and why. Counts only: no amounts.",
        unchargedNone: "Every occupied night of the closed days has a charge.",
        unchargedNights: "{n, plural, one {# night} other {# nights}}",
        unchargedReason: {
          resident: "Resident Stay, not charged by the night",
          unpriced: "No price on the booking",
          billing_unavailable: "Billing is not available here",
          no_folio: "No Folio",
          folio_closed: "Folio closed",
          currency: "Priced in another currency",
          not_yet_charged: "Not charged yet",
        },
        showDay: "Details for {date}",
        dayDescription: "The Stays that held a unit this night.",
        dayOpenNote:
          "This day has not closed. Its nights are charged when it does.",
        dayStays: "Stays",
        dayNoStays: "Nobody was in house this night.",
        dayCharged: "Charged Guest nights",
        nightCharged: "Charged",
        noGuestName: "No name shown",
        dayCorrections: "Corrections to this day's nights",
        correctionPosted: "Posted {date}",
        dayNavigation: "Day",
        previousDay: "Previous day",
        nextDay: "Next day",
        closedOf: "{closed} of {total} days closed",
        closedOfOne: "{closed} of 1 day closed",
        monthToDateOne: "Month to date · {closed} of 1 day closed",
        openNoteNoMoney: "Occupancy counts every day so far, closed or not.",
        incompleteBadge:
          "Incomplete · {unclosed} of {total} days since {since} were never closed",
        incompleteNote:
          "Occupancy counts every day. Revenue and the rates that divide it cover only the days that closed, so they are understated.",
        incompleteNoteNoMoney:
          "Occupancy counts every day, including the days that were never closed.",
        waiting:
          "{count, plural, one {# day is} other {# days are}} waiting to be closed.",
        noFiguresYet: "No day has closed yet, so there are no revenue figures.",
        closeDayLink: "Close the day",
        closeDayWho: "The front desk or a manager closes them.",
        beforeOpening: "Before opening",
        understated:
          "{count, plural, one {# occupied night earned} other {# occupied nights earned}} no charge, so this is understated.",
        seeUncharged: "Nights with no charge",
        revenueUnknown:
          "{count, plural, one {# occupied night has} other {# occupied nights have}} no charge, so there is no revenue to work out.",
        noClosedDays: "No day has closed yet, so there is no revenue to show.",
        showDays: "Show the {count} days",
        hideDays: "Hide the days",
        openBooking: "Open booking {reference}",
        openFolio: "Open Folio",
        unchargedAction:
          "Open the first day to see which bookings, then open a booking to add its price.",
        unchargedFirstDay: "First on {date}",
      },
      window: {
        today: "Today",
        "7d": "Last 7 days",
        "30d": "Last 30 days",
        span: "{from} – {to}",
        noActivityTitle: "Nothing happened in this period",
      },
    },

    portfolio: {
      subtitle: "{organization}: every Property side by side.",
      asOf: "Figures as of {when}",
      listLabel: "Properties side by side",
      occupancyTitle: "Occupancy across Properties",
      coverage: "Counted at {reporting} of {total} Properties",
      notReporting: "Not available at any Property",
      moneyOwedTitle: "Money owed",
      moneyOwedNote: "Open folio balances, one line per currency",
      maintenanceTitle: "Open maintenance",
      maintenanceNote: "Requests not yet done",
      cardOccupancy: "Occupancy",
      businessDate: "Business date {date}",
      noSellableUnits: "No sellable units",
      arrivals: "Arrivals still to come",
      departures: "Departures still to come",
      maintenance: "Open maintenance",
      moneyOwed: "Money owed",
      hidden: "Hidden",
      unavailable: "Not available",
      withheld:
        "Figures are not shown for this Property because Analytics is not switched on there.",
      moneyHiddenNotice:
        "Money owed is hidden. It is shown only to people who can manage Folios, at Properties with billing switched on.",
      open: "Open {property}",
      oneTitle: "Nothing to compare yet",
      oneDescription:
        "You have one Property, {property}. Properties line up side by side here once you are assigned to more than one. Ask an Owner if you should be assigned to another.",
      oneDescriptionStaffAdmin:
        "{property} is the only Property you reach. If your Organization has another, give your account access to it in People; the two appear side by side here as soon as you reach both.",
      openPeople: "Open People",
      noneTitle: "No Property to show",
      noneDescription: "You do not reach any Property in this Organization.",
      goToToday: "Go to Today",
      tooLargeTitle: "Too many Properties to compare",
      tooLargeDescription:
        "{count} Properties are reached and this page compares at most {max}. Nothing is cut off silently, so no comparison is shown.",
      failedTitle: "The portfolio could not be shown",
      failedDescription:
        "Something went wrong reading your Properties. Try again, and if it keeps happening tell your administrator.",
      retry: "Try again",
      sort: {
        label: "Sort by",
        name: "Name",
        occupancy: "Lowest occupancy",
        money: "Most owed",
        maintenance: "Most open maintenance",
        arrivals: "Most arrivals to come",
      },
      view: {
        label: "Show as",
        cards: "Cards",
        table: "Table",
      },
      refresh: "Refresh",
      refreshing: "Refreshing…",
      unitsInUse: "{occupied} of {sellable} units in use",
      openList: "{label} at {property}: open the list",
      colProperty: "Property",
    },

    guestExperience: {
      heading: "Guest Experience & Requests",
      subheading:
        "Requests from guests and residents: who has them, how urgent they are and how long they have waited.",
      newRequest: "New request",
      allRequests: "All requests",
      tabOpen: "Open",
      tabAll: "All",
      openRequests: "Open requests",
      resolvedRequests: "Closed",
      cancelRequest: "Cancel request",
      keepRequest: "Keep request",
      close: "Close",
      cancelConsequence:
        "The request is closed as cancelled, with this reason. Nothing is sent to the guest. It can be reopened later.",
      resolveConsequence:
        "The request is closed as resolved. Nothing is sent to the guest. It can be reopened later.",
      searchPlaceholder: "Search number, title, room or guest",
      title: "Title",
      details: "Details",
      category: "Category",
      priority: "Priority",
      status: "Status",
      room: "Room",
      guest: "Guest",
      assignee: "Assigned to",
      unassigned: "Unassigned",
      reportedAt: "Reported",
      resolvedAt: "Resolved",
      actions: "Actions",
      categories: {
        housekeeping: "Housekeeping",
        maintenance: "Maintenance",
        amenities: "Amenities",
        front_desk: "Front desk",
        other: "Other",
      },
      priorities: {
        low: "Low",
        normal: "Normal",
        high: "High",
        urgent: "Urgent",
      },
      statuses: {
        new: "New",
        in_progress: "In progress",
        resolved: "Resolved",
        cancelled: "Cancelled",
      },
      markInProgress: "Start",
      resolve: "Resolve",
      reopen: "Reopen",
      cancelReason: "Cancellation reason",
      cancelReasonPlaceholder: "Provide a reason for cancellation...",
      resolutionNotes: "Resolution notes",
      resolutionNotesPlaceholder: "Action taken to resolve request...",
      createDialogTitle: "New request",
      createDialogDesc:
        "Log a new service request on behalf of a guest or accommodation unit.",
      createHeading: "What does the guest need?",
      createHintMissing: "Say what the guest needs, in a few words.",
      reasonHintMissing: "Say why, in at least 3 characters.",
      titlePlaceholder: "e.g. Extra towels requested",
      detailsPlaceholder: "Add any specific instructions or details...",
      selectCategory: "Select category",
      selectPriority: "Select priority",
      selectRoom: "Select unit (optional)",
      noRoom: "No unit",
      submit: "Create request",
      cancelling: "Cancelling...",
      saving: "Saving...",
      emptyTitle: "No requests yet",
      nothingOpenTitle: "Nothing is open",
      nothingOpenDesc:
        "{count, plural, one {# request is} other {# requests are}} resolved or cancelled.",
      showClosed: "Show closed requests",
      noMatchTitle: "No request matches",
      noMatchDesc: "Nothing fits the search and filters you set.",
      showAll: "Show all requests",
      filterAssignee: "Assigned to",
      filterCategory: "Category",
      everyone: "Anyone",
      mine: "Assigned to me",
      allCategories: "Any category",
      urgentOpen: "Urgent, open",
      urgentFilterHint: "Show urgent requests only",
      requestLogged: "Request #{number} logged.",
      showOpenRequests: "Show open requests",
      urgentFilterOn: "Showing urgent requests only. Select again to show all.",
      assignTo: "Assign to",
      assignToMe: "Assign to me",
      invalidRequest:
        "Something in the form is not right. A title or a reason needs at least 3 characters.",
      refusedRequest: "You don't have permission to do that here.",
      unavailableRequest:
        "This request has changed or is no longer open to you. The list now shows what is true.",
      resolvedCannotCancel:
        "A resolved request cannot be cancelled. Reopen it first.",
      cancelledReopensToNew: "A cancelled request can only be reopened to New.",
      manageNotice:
        "You can log new requests here. Working on them — starting, assigning, resolving or cancelling — needs the permission to manage guest requests.",
      viewOnlyNotice:
        "You can see guest requests here but not log or work on them.",
      occupantInRoom: "In house: {guest}. The request is logged for them.",
      roomEmptyNow: "Nobody is in house in this room now.",
      emptyDesc:
        "No guest service requests have been logged for this property.",
    },

    auditLog: "Audit log",
    auditLogFor: "Recent actions at",
    noAuditTitle: "Nothing recorded yet",
    auditNotPermittedTitle: "You can't read the audit log",
    auditNotPermittedDescription:
      "Reading the audit log is a permission of its own, used at the Properties you're assigned to. Under People, someone who administers staff can give you a role that has it, add “Reading the audit log” to your role if it is one your Organization created, or assign you a Property if you have none.",
    auditNotHereTitle: "The audit log isn't open to you at this Property",
    auditNotHereDescription: "Your role can read it here:",
    noAuditDescription:
      "A check-in, check-out, charge or reversal appears here once it happens.",
    when: "When",
    what: "What",
    who: "Who",
    why: "Why",
    subject: "Subject",
    context: "Details",
    contextKey: "Field",
    contextValue: "Value",
    noContext: "This record carries no further details.",
    you: "You",
    noReason: "No reason required",
    actorUnnamed: "Staff Member, identified by id",
    auditWhere: "Where",
    auditOrganizationWide: "Whole Organization",
    auditFilters: "Filter the audit log",
    auditActionFilter: "Action",
    auditAnyAction: "Any action",
    auditProperty: "Property",
    auditEveryProperty: "Every Property you reach",
    auditFrom: "From",
    auditTo: "To",
    auditPeriod: "Period",
    auditFromEmpty: "Earliest",
    auditToEmpty: "Latest",
    auditPickFrom: "Choose the first day",
    auditPickTo: "Choose the last day",
    auditSpanDays: "{count, plural, one {# day} other {# days}}",
    auditPresetLast7: "Last 7 days",
    auditPresetLast30: "Last 30 days",
    auditPresetThisMonth: "This month",
    auditSearch: "Search",
    auditSearchHint: "Guest, room, colleague, reason or what was done",
    auditSearchTooShort: "Type at least two characters to search.",
    auditApply: "Apply",
    auditClearFilters: "Clear filters",
    auditOlder: "Older records",
    auditNewest: "Back to the newest",
    auditMatching: "{n, plural, one {# record} other {# records}}",
    auditNoMatchesTitle: "Nothing matches these filters",
    auditNoMatchesDescription:
      "Widen the dates, choose another action, or clear the filters. Search finds Guests, rooms, colleagues, reasons and the words for what was done.",
    auditRecordMissingTitle: "That record cannot be opened",
    auditRecordMissingDescription:
      "It does not exist, or it is not one you may read.",
    auditLocalTime:
      "Each time is on the clock of the Property where it happened; records about the whole Organization use this Property's.",
    auditYes: "Yes",
    auditNo: "No",
    auditNone: "None",
    auditNotSet: "Not set",
    auditFromTo: "{from} → {to}",
    auditSearchCapped:
      "Your search names more than {max} Guests, rooms or colleagues, so records about the rest are not shown. Search for something more specific to be sure of finding one.",
    auditSubjectOnly: "Showing every record about {subject}",
    auditSubjectAlso:
      "and the reservation, stay and folio that belong with it.",
    auditShowAll: "Show every record",
    auditHistoryLink: "Every record about this",
    auditExportLink: "Export the audit log",
    auditWhenIn: "When ({clock})",
    auditClockOf: "{place} time",
    auditReasonMissing: "No reason recorded",
    auditWhenEach: "When (each place’s own clock)",
    auditChangedTo: "changed to",
    auditInspectionFollowsOrganization: "The Organization's setting",
    auditContext: {
      returnNumber: "Return number",
      valueMinor: "Value",
      taxVarianceMinor: "Tax difference",
      thresholdMinor: "Approval threshold",
      beforeMinor: "Before",
      afterMinor: "After",
      paymentTermsDays: "Payment terms (days)",
      closedShort: "Closed short",
      matchStatus: "Match result",
      orderStatus: "Order status",
      movementType: "Movement type",
      deltaMilli: "Change in quantity (thousandths of the unit)",
      quantityMilli: "Quantity moved (thousandths of the unit)",
      priceMinor: "Price",
      lineTotalMinor: "What the item came to",
      discountMinor: "Discount",
      wasDiscountMinor: "Discount before",
      qtyMilli: "Quantity per portion (thousandths of the unit)",
      lines: "Items",
      context: "Service",
      available: "On sale",
      tracksStock: "Draws on stock",
      priceChanged: "Price changed",
      stockTracked: "Stock tracked",
      stockWasIssued: "Stock had been taken",
      stockIssues: "Stock movements written",
      counted: "Items counted",
      uom: "Unit of measure",
      locationType: "Location type",
      adjustments: "Adjustments made",
      active: "In use",
      amountMinor: "Amount",
      balanceMinor: "Balance at closing",
      totalGrossMinor: "Total gross",
      totalNetMinor: "Total net",
      employeeId: "Employee",
      workedMinutes: "Time worked (minutes)",
      leaveFrom: "Leave from",
      leaveTo: "Leave until",
      contractType: "Contract",
      hasSystemAccess: "Has system access",
      terminatedOn: "Last day of employment",
      period: "Payroll period",
      employeeCount: "Employees paid",
      included: "Payslips in the file",
      employerCostMinor: "Employer cost",
      unpaidLeaveDays: "Unpaid leave days",
      runKind: "Kind of run",
      grossMinor: "Gross",
      method: "Paid by",
      payslipsAlreadyPaid: "Payslips already paid",
      description: "Description",
      stayId: "Stay",
      folioId: "Folio",
      accommodationUnitId: "Unit",
      guestId: "Guest",
      guestCreated: "New guest record",
      guestChosen: "Guest picked by the desk",
      startsOn: "Arrival",
      endsOn: "Departure",
      from: "From",
      to: "To",
      role: "Role",
      added: "Permissions added",
      removed: "Permissions removed",
      permissions: "Permissions",
      propertyIds: "Properties",
      properties: "Properties",
      propertyId: "Property",
      userId: "Staff Member",
      name: "Name",
      names: "Names",
      key: "Role key",
      holders: "People holding it",
      unitIds: "Units",
      unitType: "Unit type",
      capacity: "Capacity",
      building: "Building",
      floor: "Floor",
      admits: "Admits",
      letByTheBed: "Let by the bed",
      hadBeenBlockedFor: "Had been blocked for",
      status: "Status",
      previousStatus: "Previous status",
      assigneeId: "Assigned to",
      bedCount: "Beds",
      businessDate: "Business day",
      bytes: "File size",
      contentType: "File type",
      departmentKey: "Department",
      shiftLabel: "Shift",
      openTaskCount: "Tasks carried",
      earlyDeparture: "Left before the planned day",
      effectiveFrom: "Effective from",
      equipmentId: "Equipment",
      source: "Where it came from",
      trade: "Trade",
      severity: "Severity",
      requiresAcknowledgment: "Asked for an answer",
      quantity: "Quantity",
      expectedBackOn: "Expected back",
      fields: "Fields changed",
      folioClosed: "Folio closed",
      folioReopened: "Folio reopened",
      format: "File type",
      fromAmountMinor: "Price before",
      fromStartsOn: "Arrival before",
      toStartsOn: "Arrival after",
      fromEndsOn: "Departure before",
      toEndsOn: "Departure after",
      fromUnitId: "Room before",
      toUnitId: "Room after",
      fromTime: "Expected arrival before",
      toTime: "Expected arrival after",
      grossPayMinor: "Gross pay",
      kind: "Kind",
      number: "Number",
      paymentMethod: "Payment method",
      plannedEndsOn: "Planned departure",
      priority: "Priority",
      rangeFrom: "Dates from",
      rangeTo: "Dates to",
      reasonKind: "Kind of reason",
      reservationId: "Reservation",
      resourceTypes: "Datasets",
      returnAs: "Room returns as",
      nightsCharged: "Nights charged at check-out",
      code: "Code",
      rateBps: "Rate (basis points)",
      isInclusive: "Included in the price",
      appliesToCategory: "Applies to",
      isActive: "In use",
      category: "Category",
      defaultAmountMinor: "Default amount",
      netMinor: "Net amount",
      taxMinor: "Tax",
      receiptNumber: "Receipt number",
      label: "Name",
      openingFloatMinor: "Opening float",
      expectedCashMinor: "Expected cash",
      countedCashMinor: "Counted cash",
      varianceMinor: "Difference",
      stepKey: "Step",
      brandName: "Brand name",
      typography: "Typography",
      terminology: "Wording",
      labels: "Words changed",
      emailSender: "Mail sender",
      domain: "Domain",
      hostname: "Hostname",
      accentColor: "Accent colour",
      moduleKey: "Module",
      capabilityKey: "Capability",
      configKey: "Setting",
      scopeType: "Scope",
      scopeKey: "Scope key",
      facilityType: "Facility type",
      endpointMode: "How reports leave",
      enabled: "Turned on",
      eventKind: "Report kind",
      documentType: "Identity document type",
      documentKind: "Document kind",
      documentNumber: "Document number",
      fiscalYear: "Fiscal year",
      seriesPrefix: "Series prefix",
      wasStatus: "Status before",
      recordCategory: "Record category",
      retentionDays: "Retention (days)",
      wasRetentionDays: "Retention before (days)",
      requestType: "Request type",
      dueOn: "Due on",
      anonymized: "Anonymized",
      minPoints: "Points needed",
      entryKind: "Kind of entry",
      pointsDelta: "Points",
      viaPortal: "Asked for by the guest in the Portal",
      resourceKind: "Kind of resource",
      resourceId: "Resource",
      charged: "Charged to a folio",
      reversed: "Charge reversed",
      scopeCount: "Number of scopes",
      instalments: "Instalments",
      instalmentsAdded: "Instalments written",
      instalmentsWithdrawn: "Instalments withdrawn",
      revision: "Revision",
      totalMinor: "Total",
      fileName: "File",
      adults: "Adults",
      children: "Children",
      bookingSource: "Source",
      rooms: "Rooms",
      ready: "Rows ready",
      wrong: "Rows to fix",
      skipped: "Already there",
      imported: "Imported",
      refused: "Refused",
      left: "Not imported",
      roomNightsCharged: "Room nights charged",
      roomNightsNotCharged: "Room nights not charged",
      roomWasNotReady: "Room was not ready at check-in",
      night: "Night",
      present: "Present",
      absent: "Absent",
      fromNight: "First night of leave",
      toNight: "Last night of leave",
      setting: "Setting",
      servicedOn: "Serviced on",
      title: "Title",
      unitId: "Room",
      unitName: "Room name",
    },
    auditAction: {
      reservation: {
        created: "Reservation taken",
        checked_in: "Checked in",
        check_in_reversed: "Check-in withdrawn",
        cancelled: "Reservation cancelled",
        no_show: "Marked as a no-show",
        amended: "Reservation changed",
        arrival_time_changed: "Expected arrival time changed",
        reinstated: "Reservation reinstated",
        quote_confirmed: "Quote turned into a booking",
        quote_lapsed: "Lapsed quote released",
      },
      booking_group: {
        created: "Group booking taken",
      },
      guest: {
        identity_document_revealed: "Identity document number shown",
        guardian_alerts_turned_off: "Guardian alerts turned off",
        guardian_alerts_turned_on: "Guardian alerts turned on",
        updated: "Guest profile edited",
        legal_hold_set: "Legal hold placed on a Guest",
        legal_hold_released: "Legal hold released from a Guest",
        anonymized: "Guest record anonymized",
        merged: "Two Guest records merged",
      },
      stay: {
        checked_out: "Checked out",
        check_out_reversed: "Check-out undone",
        departure_changed: "Departure changed",
        moved: "Guest moved",
      },
      folio: {
        charge_posted: "Charge posted",
        payment_posted: "Payment posted",
        line_reversed: "Line reversed",
        closed: "Folio closed",
        reopened: "Folio reopened",
        refund_posted: "İade kaydedildi",
        discount_posted: "İndirim uygulandı",
        credit_posted: "Alacak uygulandı",
        split_opened: "İkinci hesap açıldı",
        charge_transferred: "Ücret başka hesaba taşındı",
        transfer_reversed: "Ücret taşıma geri alındı",
        receipt_issued: "Makbuz düzenlendi",
      },
      staff: {
        invited: "Staff Member invited",
        invitation_renewed: "Invitation link renewed",
        invitation_accepted: "Invitation accepted",
        readded: "Staff Member added back",
        role_changed: "Role changed",
        role_permissions_changed: "Role permissions changed",
        property_assigned: "Assigned to a Property",
        property_unassigned: "Unassigned from a Property",
        revoked: "Membership revoked",
        revoke_undone: "Revocation undone",
        role_defined: "Role defined",
        role_retired: "Role retired",
        role_reinstated: "Role reinstated",
      },
      unit: {
        added: "Room or bed added",
        blocked: "Room or bed blocked",
        unblocked: "Room or bed unblocked",
        admits_changed: "Who a room admits changed",
        taken_out_of_order: "Room taken out of order",
        returned_to_service: "Room returned to service",
      },
      housekeeping: {
        status_changed: "Room status changed",
        inspection_set: "Room check after cleaning changed",
        stayover_cleaned: "Room in use cleaned",
        stayover_undone: "Cleaning of a room in use taken back",
        stayover_set: "Schedule for cleaning rooms in use changed",
      },
      business_day: { closed: "Day closed", reopened: "Day reopened" },
      property: { configured: "Property settings changed" },
      organization: { configured: "Organization renamed" },
      price_list: { changed: "Nightly rates changed" },
      data_export: {
        requested: "Data export requested",
        downloaded: "Data export downloaded",
      },
      import: {
        started: "Import started",
        finished: "Import finished",
        stopped: "Import stopped",
        discarded: "Import preview discarded",
      },
      maintenance_request: {
        reported: "Problem reported",
        moved: "Request moved",
        cancelled: "Request cancelled",
        assigned: "Request assigned",
        prioritised: "Priority changed",
        hold_released: "Room let go, still held by another request",
        costed: "Cost recorded",
        guest_charged: "Guest charged for damage",
        escalated: "Raised to a work order",
        vendor_assigned: "Work order sent to a vendor",
        part_recorded: "Part recorded",
        attachment_added: "File attached to a request",
      },
      announcement: {
        published: "Notice published",
        ended: "Notice ended",
      },
      portal_info: {
        changed: "Portal information changed",
      },
      maintenance_vendor: {
        added: "Vendor added",
        changed: "Vendor changed",
        retired: "Vendor retired",
        reinstated: "Vendor reinstated",
      },
      task: {
        created: "Task raised",
        status_changed: "Task moved",
        updated: "Task changed",
        assigned: "Task assigned",
        commented: "Comment added to a task",
      },
      shift_handover: {
        created: "Shift handover written",
        acknowledged: "Shift handover acknowledged",
      },
      maintenance_setting: {
        changed: "Maintenance setting changed",
      },
      maintenance_equipment: {
        added: "Equipment added",
        changed: "Equipment changed",
        retired: "Equipment retired",
        restored: "Equipment restored",
        serviced: "Equipment serviced",
      },
      employee: {
        registered: "Employee registered",
        updated: "Employee record updated",
        wage_changed: "Wage change recorded",
        terminated: "Employment ended",
      },
      leave: {
        approved: "Leave approved",
        declined: "Leave declined",
      },
      payroll_run: {
        approved: "Payroll approved",
        adjusted: "Adjustment run written",
        bank_file_exported: "Bank transfer file exported",
        statutory_exported: "Statutory summary exported",
      },
      payroll: {
        reversed: "Payroll reversed",
      },
      payroll_payout: {
        pending: "Payment recorded as pending",
        paid: "Payment recorded as paid",
        failed: "Payment recorded as failed",
      },
      deduction_rule: {
        revised: "Deduction rule revised",
      },
      kbs_settings: {
        saved: "KBS settings saved",
      },
      kbs_identity: {
        revealed: "Identity number read to build a KBS report",
      },
      kbs_dispatch: {
        recorded: "KBS report prepared",
        moved: "KBS report status changed",
      },
      gib_series: {
        configured: "Document series set up",
      },
      gib_document: {
        issued: "e-Arşiv/e-Fatura document issued",
        moved: "Document status changed",
        cancelled: "Document cancelled",
      },
      kvkk_retention: {
        set: "Retention period set",
      },
      kvkk_request: {
        opened: "KVKK request registered",
        resolved: "KVKK request answered",
      },
      fnb: {
        outlet_created: "Outlet added",
        outlet_changed: "Outlet changed",
        menu_item_created: "Menu item added",
        menu_item_changed: "Menu item changed",
        modifier_created: "Menu option added",
        modifier_changed: "Menu option changed",
        recipe_line_set: "Ingredient set on a recipe",
        recipe_line_removed: "Ingredient removed from a recipe",
        meal_plan_created: "Meal plan added",
        meal_plan_changed: "Meal plan changed",
        stay_meal_plan_assigned: "Meal plan given to a Guest",
        stay_meal_plan_ended: "Guest's meal plan ended",
        order_opened: "Order opened",
        line_added: "Item added to an order",
        line_voided: "Item voided on an order",
        order_fired: "Order sent to the kitchen",
        discount_applied: "Discount applied to an order",
        order_settled: "Order settled",
        order_voided: "Order voided",
      },
      time_entry: {
        approved: "Time entry approved",
        recorded: "Time entry recorded",
        corrected: "Time entry corrected",
      },
      branding: {
        changed: "Brand changed",
        reset: "Brand reset to the default",
        domain_added: "Custom domain added",
        domain_verified: "Custom domain verified",
        domain_disabled: "Custom domain disabled",
        property_override_changed: "Property brand changed",
      },
      storefront: {
        listing_saved: "Storefront page saved",
      },
      configuration: {
        default_locale_changed: "Default language changed",
        capability_changed: "Property capability switched",
        setting_changed: "Configuration value changed",
      },
      webhook_endpoint: {
        registered: "Webhook endpoint added",
        updated: "Webhook endpoint edited",
        secret_rotated: "Webhook signing secret rotated",
        removed: "Webhook endpoint removed",
        test_sent: "Test event sent",
      },
      failed_operation: {
        retried: "Failed delivery retried",
        cancelled: "Failed delivery cancelled",
        resolved: "Failed delivery marked resolved",
      },
      resident_leave: {
        granted: "Leave given",
        ended: "Leave ended early",
        cancelled: "Leave cancelled",
        request_declined: "Leave request declined",
      },
      roll_call: {
        recorded: "Roll call taken",
        corrected: "Roll call answer corrected",
      },
      attendance_setting: { changed: "Curfew changed" },
      tax_rule: {
        created: "Vergi kuralı eklendi",
        changed: "Vergi kuralı değiştirildi",
      },
      charge_item: {
        created: "Katalog kalemi eklendi",
        changed: "Katalog kalemi değiştirildi",
      },
      deposit: {
        captured: "Güvence bedeli alındı",
        deducted: "Güvence bedelinden kesildi",
        refunded: "Güvence bedeli iade edildi",
        applied_to_folio: "Güvence bedeli hesaba uygulandı",
      },
      cashier_shift: {
        opened: "Kasa vardiyası açıldı",
        closed: "Kasa vardiyası kapatıldı",
      },
      onboarding: {
        step_saved: "Canlıya geçiş adımı kaydedildi",
      },
      ledger: {
        entry_reversed: "Journal entry reversed",
        manual_entry_posted: "Adjusting entry posted",
        period_created: "Accounting period created",
        period_closed: "Accounting period closed",
        period_reopened: "Accounting period reopened",
      },
      ar: {
        invoice_recorded: "Customer invoice recorded",
        payment_recorded: "Customer payment recorded",
        invoice_voided: "Customer invoice voided",
      },
      ap: {
        bill_recorded: "Supplier bill recorded",
        payment_recorded: "Supplier payment recorded",
        bill_voided: "Supplier bill voided",
      },
      crm: {
        account_created: "Customer account opened",
        account_updated: "Customer account changed",
        account_guest_linked: "Guest linked to an account",
        account_guest_unlinked: "Guest unlinked from an account",
        account_group_linked: "Group booking linked to an account",
        account_group_unlinked: "Group booking unlinked from an account",
        consent_recorded: "Marketing consent recorded",
        segment_created: "Segment created",
        segment_updated: "Segment changed",
        campaign_created: "Campaign created",
        campaign_updated: "Campaign changed",
        campaign_cancelled: "Campaign cancelled",
        campaign_sent: "Campaign sent",
        interaction_recorded: "Interaction recorded",
        feedback_recorded: "Feedback recorded",
        feedback_answered: "Feedback answered",
      },
      payments: {
        gateway_configured: "Payment gateway configured",
        intent_created: "Online payment requested",
        intent_checkout_opened: "Payment page opened",
        intent_succeeded: "Online payment succeeded",
        intent_failed: "Online payment failed",
        intent_cancelled: "Online payment cancelled",
        intent_reconciled: "Online payment recorded on the Folio",
        intent_refunded: "Online payment refunded",
        intent_unposted: "Online payment withdrawn from the Folio",
        refund_unposted: "Refund withdrawn from the Folio",
        webhook_rejected: "Payment notification rejected",
        webhook_unmatched: "Payment notification matched nothing",
        webhook_failed: "Payment notification failed",
      },
      distribution: {
        rate_plan_created: "Rate plan created",
        rate_plan_updated: "Rate plan changed",
        rate_rule_created: "Rate rule created",
        rate_rule_updated: "Rate rule changed",
        restriction_created: "Restriction added",
        restriction_updated: "Restriction changed",
        restriction_removed: "Restriction removed",
        channel_connected: "Channel connected",
        channel_updated: "Channel connection changed",
        channel_synced: "Channel synced",
        channel_sync_failed: "Channel sync failed",
        booking_imported: "Channel booking imported",
        booking_conflicted: "Channel booking could not be taken",
      },
      loyalty: {
        tier_saved: "Loyalty tier saved",
        tier_removed: "Loyalty tier removed",
        points_recorded: "Loyalty points recorded",
        offer_saved: "Add-on offer saved",
      },
      upsell: {
        order_requested: "Add-on requested",
        order_decided: "Add-on order decided",
      },
      resources: {
        resource_saved: "Bookable resource saved",
        booking_made: "Resource booked",
        booking_closed: "Resource booking closed",
      },
      api_key: {
        created: "API key issued",
        revoked: "API key revoked",
      },
      notification: {
        retried: "Undelivered message queued again",
      },
      payment_plan: {
        created: "Payment plan made",
        revised: "Payment plan revised",
      },
      inventory: {
        location_created: "Stock location added",
        location_changed: "Stock location changed",
        item_created: "Stock item added",
        item_changed: "Stock item changed",
        movement_posted: "Stock movement recorded",
        movement_reversed: "Stock movement reversed",
        stock_transferred: "Stock transferred between locations",
        stock_count_started: "Stock count started",
        stock_count_posted: "Stock count posted",
        stock_count_cancelled: "Stock count cancelled",
      },
      procurement: {
        supplier_created: "Supplier added",
        supplier_changed: "Supplier changed",
        approval_threshold_set: "Approval threshold set",
        requisition_created: "Requisition raised",
        requisition_submitted: "Requisition submitted",
        requisition_approved: "Requisition approved",
        requisition_rejected: "Requisition rejected",
        requisition_converted: "Requisition made into an order",
        purchase_order_created: "Purchase order raised",
        purchase_order_submitted: "Purchase order submitted",
        purchase_order_approved: "Purchase order approved",
        purchase_order_cancelled: "Purchase order cancelled",
        purchase_order_closed: "Purchase order closed",
        goods_received: "Goods received into stock",
        goods_returned: "Goods returned to the supplier",
        invoice_recorded: "Supplier invoice recorded",
        invoice_approved: "Supplier invoice approved",
        invoice_disputed: "Supplier invoice disputed",
        invoice_voided: "Supplier invoice voided",
        invoice_booked_to_ap: "Supplier invoice sent to payables",
      },
    },
    auditArea: {
      bookings: "Bookings and stays",
      money: "Folios and rates",
      rooms: "Rooms and housekeeping",
      maintenance: "Maintenance",
      work: "Tasks and handovers",
      inventory: "Inventory",
      procurement: "Procurement",
      staff: "Staff and roles",
      hr: "HR and payroll",
      customers: "Customers and marketing",
      settings: "Settings and system",
    },
    auditSubject: {
      reservation: "Reservation",
      stay: "Stay",
      folio: "Folio",
      membership: "Membership",
      role: "Role",
      property: "Property",
      accommodation_unit: "Room or bed",
      organization: "Organization",
      maintenance_request: "Maintenance request",
      maintenance_equipment: "Equipment",
      maintenance_vendor: "Vendor",
      announcement: "Notice",
      task: "Task",
      shift_handover: "Shift handover",
      data_export: "Data export",
      import: "Import",
      business_day_close: "Business day",
      employee: "Employee",
      leave_request: "Leave request",
      payroll_run: "Payroll run",
      payslip: "Payslip",
      deduction_rule: "Deduction rule",
      time_entry: "Time entry",
      organization_brand: "Organization brand",
      webhook_endpoint: "Webhook endpoint",
      failed_operation: "Failed delivery",
      attendance_leave: "Leave",
      payment_plan: "Payment plan",
      guest: "Guest",
      booking_group: "Group booking",
      tax_rule: "Tax rule",
      charge_item: "Catalogue item",
      folio_transfer: "Charge move",
      cashier_shift: "Cashier shift",
      onboarding_step: "Go-live step",
      journal_entry: "Journal entry",
      accounting_period: "Accounting period",
      ar_invoice: "Customer invoice",
      ap_bill: "Supplier bill",
      brand_custom_domain: "Custom domain",
      feature_configuration: "Configuration value",
      inventory_location: "Stock location",
      inventory_item: "Stock item",
      inventory_movement: "Stock movement",
      inventory_stock_count: "Stock count",
      kbs_dispatch: "KBS report",
      gib_series: "Document series",
      gib_document: "e-Arşiv/e-Fatura document",
      kvkk_retention_policy: "Retention period",
      kvkk_request: "KVKK request",
      crm_account: "Customer account",
      crm_segment: "Segment",
      crm_campaign: "Campaign",
      crm_interaction: "Interaction",
      crm_feedback: "Feedback",
      procurement_supplier: "Supplier",
      procurement_approval_rule: "Approval threshold",
      procurement_requisition: "Requisition",
      procurement_purchase_order: "Purchase order",
      procurement_goods_receipt: "Goods receipt",
      procurement_supplier_return: "Supplier return",
      procurement_supplier_invoice: "Supplier invoice",
      payment_gateway_config: "Payment gateway",
      payment_intent: "Online payment",
      payment_webhook_event: "Payment notification",
      rate_plan: "Rate plan",
      rate_rule: "Rate rule",
      rate_restriction: "Restriction",
      channel_connection: "Channel connection",
      channel_booking_import: "Channel booking",
      fnb_outlet: "Outlet",
      fnb_menu_item: "Menu item",
      fnb_menu_modifier: "Menu option",
      fnb_recipe: "Recipe",
      fnb_meal_plan: "Meal plan",
      fnb_stay_meal_plan: "Guest's meal plan",
      fnb_order: "Food order",
      fnb_order_line: "Order item",
      loyalty_tier: "Loyalty tier",
      loyalty_point_entry: "Loyalty points entry",
      upsell_offer: "Add-on offer",
      upsell_order: "Add-on order",
      bookable_resource: "Bookable resource",
      resource_booking: "Resource booking",
      public_api_key: "API key",
      notification_message: "Undelivered message",
    },
    attendance: {
      tonight: "Tonight, {date}",
      curfew: "Curfew {time}",
      curfewNone: "No curfew",
      curfewDefault: "default",
      curfewPassed: "Curfew has passed",
      curfewChange: "Change curfew",
      curfewTitle: "Curfew",
      curfewHint:
        "After this time, anyone not yet called counts as missing. Leave it empty for no curfew.",
      curfewLabel: "Time",
      curfewSave: "Save",
      curfewClear: "No curfew",
      curfewInvalid: "Enter a time like 23:00.",
      figuresLabel: "Tonight's figures",
      figures: {
        inHouse: "In house",
        onLeave: "On leave",
        present: "Present",
        missing: "Missing",
        notCalled: "Not yet called",
      },
      figureHint: "Press a figure to see who it counts.",
      afterCurfew: "after curfew",
      showEveryone: "Show everyone",
      search: "Search by name or room",
      floor: "Floor {n}",
      noFloor: "No floor",
      otherRooms: "Other rooms",
      present: "Present",
      absent: "Absent",
      onLeave: "On leave",
      notCalled: "Not called",
      presentFor: "{name} is present",
      absentFor: "{name} is absent",
      markRest:
        "{count, plural, one {Mark the other one present} other {Mark the other # present}}",
      keyboardHint:
        "Arrow keys move between rows. P marks present, A marks absent.",
      saving: "Saving…",
      leaveUntil: "On leave through {date}",
      giveLeave: "Give leave",
      giveLeaveFor: "Give {name} leave",
      backFromLeave: "Back",
      backFromLeaveFor: "{name} is back",
      cancelLeave: "Cancel leave",
      cancelLeaveFor: "Cancel leave for {name}",
      leaveDialogEyebrow: "Give leave",
      leaveWho: "Who is going?",
      leaveWhoHint: "Anyone in house tonight.",
      leaveWhoPlaceholder: "Search by name",
      leaveNights: "Which nights?",
      leaveNightsHint:
        "The first and last night away. They are back the morning after the last night.",
      leaveNightsCount: "{count, plural, one {# night} other {# nights}}",
      leaveFirst: "First night",
      leaveLast: "Last night",
      leaveEmptyFrom: "Choose",
      leaveEmptyTo: "Choose",
      leavePickFrom: "Choose the first night",
      leavePickTo: "Choose the last night",
      leaveReason: "Why?",
      leaveReasonHint:
        "Only people who may give leave can read this. Leave out medical and family detail unless it is needed.",
      leaveReasonExample: "Weekend with family",
      leaveSubmit: "Give leave",
      leaveSubmitting: "Giving…",
      leavesTitle: "Leave",
      leavesEmpty: "No leave is given or coming up.",
      leaveResidentUnknown: "A Resident",
      leaveRange: "{from} – {to}",
      emptyTitle: "Nobody is in house tonight",
      emptyHint: "People who have checked in appear here.",
      noMatches: "Nobody matches.",
      problem: {
        failed: "That did not save. Nothing changed; try again.",
        refused:
          "That could not be done. The page may be out of date; refresh and try again.",
        overlaps: "That person is already on leave for some of those nights.",
        invalidNights: "Check the nights and the reason.",
        closed: "That leave can no longer be closed that way.",
      },
    },
    closeDay: {
      at: "Closing the day at",
      dueTitle: "{date} is ready to close",
      dueDescription:
        "The day ended at {time}. Clear what is still open, or close it with a reason.",
      waiting:
        "{n, plural, one {# day is waiting to be closed.} other {# days are waiting to be closed, {from} to {to}.}}",
      waitingBadge: "{n, plural, one {# day waiting} other {# days waiting}}",
      businessDateNow:
        "The Property's business date is {date} ({zone}). A day ends at {time}.",
      oldestAgo:
        "The oldest, {date}, was {n, plural, one {# day} other {# days}} ago and closes first.",
      holdsEveryDay:
        "{n, plural, one {The same item holds every one of these days:} other {The same # items hold every one of these days:}} {names}",
      holdsByDay: "What holds each day",
      dayOpen:
        "{date}: {n, plural, =0 {nothing open} one {# item open} other {# items open}}",
      moreDays: "and {n, plural, one {# more day} other {# more days}}",
      whatHolds:
        "Nothing here stops a close. Arrivals and departures still open need a reason, which is recorded with the close. Room nights and folios never need one.",
      closeAll: "Close all {n} days",
      closeOnly: "Close only {date}",
      dialogAllTitle: "Close {n} days, {from} to {to}?",
      dialogAllQuiet:
        "Nothing is left open on any of these days. Each is closed on its own, oldest first.",
      dialogAllOpen:
        "{n, plural, one {# item is open on every one of these days.} other {# items are open on every one of these days.}} Each day is closed on its own, oldest first, with your reason recorded on each.",
      dialogItems: "Still open:",
      dialogCharges:
        "The close charges the night of every Guest whose booking has a price; a booking with no price is not charged.",
      partial:
        "Some days were closed, and then one could not be. Press Done and the page shows where it stands.",
      departuresViewOnly:
        "You can see who is still in house. Checking out needs the Front desk, Manager or Owner role.",
      expectedToday: "Expected · not late yet",
      openBooking: "Open booking",
      unpricedNote:
        "A night with no price is recorded as not charged when its day closes, and it is not charged at check-out either.",
      preparingTitle: "{date} is still open",
      preparingDescription:
        "It can be closed after {time}. Anything still open below will need a reason when the day closes.",
      automatic:
        "A day with nothing left open closes by itself shortly after it ends.",
      notArrivedTitle: "Arrivals not checked in",
      notArrivedHelp:
        "Mark a no-show, cancel the booking, or check them in if they are still coming.",
      notDepartedTitle: "Departures still in house",
      notDepartedHelp:
        "Check them out here, or extend their stay if they are still staying.",
      roomNightsTitle: "Room nights",
      roomNightsHelp:
        "Closing the day charges every Guest in house that night at the price their booking was taken at. A night that cannot be charged is listed here and never holds the close up.",
      foliosTitle: "Folios left open",
      foliosHelp:
        "Guests who left with their bill still open. They are recorded with the close and do not hold it up.",
      nothingOpen: "Nothing left open.",
      stepDone: "Done",
      stepOpen: "{n, plural, other {# open}}",
      notBlocking: "Does not hold up the close",
      roomNightsTodayHelp:
        "Tonight is charged when today closes. A departing Guest's nights that no close has reached are charged at check-out.",
      roomNightsToCharge:
        "{n, plural, =0 {No nights to charge} one {# night to charge} other {# nights to charge}}",
      roomNightsAllCharged: "Every Guest night will be charged.",
      notChargedReason: {
        unpriced: "No price on the booking",
        no_folio: "No Folio",
        folio_closed: "Folio closed",
        currency: "Priced in another currency",
        billing_unavailable: "Billing is not available here",
      },
      roomNightsColumn: "Room nights",
      roomNightsNotCharged:
        "{n, plural, one {# not charged} other {# not charged}}",
      nightsHint:
        "Nights counts every Stay in house, Residents included. Room nights are Guests' only: a Resident is not charged by the night.",
      dueOn: "Due {date}",
      dueOutOn: "Due out {date}",
      leftOn: "Left {date}",
      openArrivals: "Open arrivals",
      openDepartures: "Open departures",
      openFolio: "Open Folio",
      close: "Close {date}",
      closing: "Closing…",
      dialogTitle: "Close {date}?",
      dialogHeading: "Close this day?",
      dialogAllHeading: "Close {n} days?",
      itemsOpenTitle:
        "{n, plural, one {# item is still open} other {# items are still open}}",
      itemsOpenHint: "They are recorded with the close, with your reason.",
      reasonQuestion: "Why close with items open?",
      reasonExample: "For example: Handled by the night audit",
      quietTitle: "Nothing is left open",
      dialogQuiet:
        "Nothing is left open. The close records the day's arrivals, departures and nights occupied.",
      dialogOpen:
        "{n, plural, one {# item is still open. It is recorded with the close, with your reason.} other {# items are still open. They are recorded with the close, with your reason.}}",
      final:
        "Only an owner or manager can reopen a closed day, and only while it is the latest closed day, so check the date before you close it.",
      keepOpen: "Not now",
      dismissed: "Done",
      reasonHint:
        "Say why the day closes with items open. It is kept with the close.",
      noPermission:
        "You can see this day, but closing it needs the Close the day permission, which the Owner, Manager and Front desk roles hold. Ask one of them.",
      alreadyClosed:
        "This day has already been closed, by another desk or automatically.",
      reasonRequired: "Items are still open, so a reason is needed.",
      refused:
        "This day cannot be closed right now. Dismiss this and the page will show the day that can be closed.",
      recentTitle: "Recently closed",
      recentEmpty: "No day has been closed here yet.",
      reopenHint:
        "The latest closed day, {date}, can be reopened if it was closed by mistake.",
      reopenAction: "Reopen {date}",
      reopening: "Reopening",
      reopenTitle: "Reopen this day?",
      reopenSummary:
        "The day counts as open again: it takes entries and can be closed again. The earlier close is not deleted and stays on the record; room nights are not taken back, and closing again charges only the ones still missing. The automatic close will not close this day by itself.",
      reopenWhy: "Why is the day being reopened?",
      reopenReasonExample:
        "For example: A check-out had to be corrected after the close",
      keepClosed: "Keep it closed",
      reopenNotClosed: "That day is no longer closed. Refresh the page.",
      reopenNotLatest:
        "That is not the latest closed day; reopen the later one first. Refresh the page.",
      reopenRefused: "That day cannot be reopened.",
      reopenFailed:
        "The day could not be reopened: something went wrong, and it was recorded. Try again in a moment.",
      reopenDone:
        "The day is open again. It is among the days waiting to close; close it again when it is ready.",
      day: "Day",
      closedBy: "Closed by",
      automatically: "Automatically",
      arrived: "Arrivals",
      departed: "Departures",
      nights: "Nights",
      leftOpen: "Left open",
      foliosOpen: "Folios open",
    },
    picker: {
      search: "Search…",
      noMatches: "No options match.",
      clear: "Clear selection",
      selectedCount: "{n, plural, other {# selected}}",
      required: "Choose one to continue.",
    },
    table: {
      results: "{n, plural, one {# result} other {# results}}",
      capped: "(latest {n, number} of {of, number})",
      cappedHint: "Search and filters run over the loaded rows only.",
      perPage: "Per page",
      page: "Page {n, number} of {of, number}",
      first: "First page",
      previous: "Previous",
      next: "Next",
      last: "Last page",
      clearFilters: "Clear filters",
      clearFilter: "Remove filter",
      sortAscending: "Sort ascending",
      sortDescending: "Sort descending",
      clearSort: "Clear sort",
      columns: "Columns",
      visibleColumns: "Visible columns",
      search: "Search",
      searchBy: "Search {columns}",
      selectAllRows: "Select all rows",
      selectRow: "Select row",
      selectRowNamed: "Select {name}",
      selectHint: "Tick rows to act on several at once.",
      selectedCount: "{n, plural, other {# selected}}",
      clearSelection: "Clear selection",
      selectAllInFilter: "Select all {n, number} in this filter",
      noMatches: "Nothing matches these filters.",
      noRows: "Nothing here yet.",
    },
    navigation: {
      today: "Today",
      "front-office": "Front Office",
      reservations: "Reservations",
      guests: "Guests",
      "room-calendar": "Room calendar",
      rooms: "Rooms",
      arrivals: "Arrivals",
      departures: "Departures",
      "close-day": "Close the day",
      "roll-call": "Roll call",
      "guest-experience": "Guest Experience",
      housekeeping: "Housekeeping",
      maintenance: "Maintenance",
      tasks: "Tasks",
      "food-and-beverage": "Food & Beverage",
      inventory: "Inventory",
      procurement: "Procurement",
      finance: "Finance",
      people: "People",
      hr: "HR & Payroll",
      analytics: "Analytics",
      crm: "Customers",
      distribution: "Distribution",
      loyalty: "Loyalty",
      resources: "Resources",
      portfolio: "All Properties",
      configuration: "Configuration",
      integrations: "Integrations",
      branding: "Branding",
      "data-export": "Data export",
      compliance: "Compliance (Turkey)",
      import: "Import",
      ledger: "Ledger",
      "audit-log": "Audit log",
    },
    screenSummary: {
      "guest-experience":
        "Guest and Resident requests, announcements and service tracking.",
      housekeeping: "Unit readiness, cleaning schedule and task assignment.",
      "food-and-beverage":
        "Orders, the kitchen board, menus and recipes, and meal plans; settling an order onto a Guest's Folio.",
      inventory:
        "Stock movements, counts and procurement are built in a later release. Nothing needs to be set up on your side first.",
      procurement:
        "Suppliers, requisitions, purchase orders, goods receiving and three-way invoice matching.",
      people: "Staff records, shifts and permissions.",
      hr: "Staff contracts, weekly shift rota, leave and monthly payroll.",
      analytics: "Occupancy, revenue and operational reporting.",
      crm: "Corporate and agency accounts, marketing consent, segments, campaigns and guest feedback.",
      distribution:
        "Rate plans, restrictions, channel connections and the 30, 60 and 90 day revenue forecast.",
      "data-export":
        "On-demand and scheduled data exports, records and downloads.",
    },
    planned: "Coming later",
    plannedLead: "Not available yet.",
    plannedBadge: "Soon",
    notEntitledTitle: "This module is not in your Subscription",
    notEntitledDescription:
      "It appears here once your Organization subscribes to it and the Property has it enabled.",
    closeDialog: "Close",
    dialogNoteTitle: "Note",
    dialogTagRequired: "Required",
    dialogTagOptional: "Optional",
    dialogQuickPicks: "Quick picks",
    denied: {
      notReachableTitle: "That Property isn't one you can open",
      notReachableDescription:
        "The link names a Property that doesn't exist or that you no longer have access to. Pick one from the Property menu at the top, or go back to Today.",
      notSubscribedTitle: "This module is not in your Subscription",
      notSubscribedDescription:
        "Your Organization's Subscription doesn't include it, so nobody in the Organization can open it. An Owner of your Organization can ask Prizic about adding it.",
      notEnabledTitle: "This module isn't switched on at this Property",
      notEnabledDescription:
        "Your Organization has it, but it isn't switched on at this Property. If you work at more than one Property, choose another from the menu at the top. An Owner of your Organization can ask Prizic to switch it on for this Property.",
      noPermissionTitle: "Your role can't open this page",
      noPermissionDescription:
        "{page} needs “{permission}”, and your role doesn't include it. Ask whoever manages staff in your Organization to add it to your role.",
      noPermissionAnyDescription:
        "{page} opens for a role that holds any of {permissions}, and yours holds none of them. If you need it, ask whoever manages staff in your Organization to add one to your role.",
      permissionQuoted: "“{name}”",
      openTitle: "This page isn't available right now",
      openDescription:
        "Nothing is blocking you any more. Reload the page; if it still doesn't open, tell your Owner or a Manager.",
      notOrganizationWideTitle: "The ledger needs the whole Organization",
      notOrganizationWideDescription:
        "Ledger entries belong to the Organization, not to a Property, so it opens only for a role that can read the ledger and reaches every Property. Yours reaches some of them. Ask whoever manages staff in your Organization.",
      goToToday: "Go to Today",
      goToPage: "Go to {page}",
      thisPage: "This page",
    },
    ledger: {
      for: "Ledger of {organization}",
      lag: "Entries are posted a moment after a charge or payment is recorded on a Folio.",
      viewsLabel: "Ledger views",
      journalTab: "Journal",
      accountsTab: "Accounts",
      filtersLabel: "Filter the ledger",
      account: "Account",
      allAccounts: "All accounts",
      source: "Source",
      allSources: "All sources",
      currency: "Currency",
      allCurrencies: "All currencies",
      number: "No.",
      date: "Date",
      description: "Description",
      amount: "Amount",
      sourceFolioLine: "Folio line",
      emptyTitle: "No entries yet",
      emptyDescription:
        "Entries appear here after a charge or payment is posted to a Folio.",
      noMatchTitle: "No entries match",
      noMatchDescription: "Widen the dates or clear a filter.",
      older: "Older entries",
      newest: "Newest entries",
      entryTitle: "Entry {number}",
      entryDate: "Entry date",
      postedAt: "Posted",
      entrySource: "Source",
      debit: "Debit",
      credit: "Credit",
      accountColumn: "Account",
      balanced: "Debits equal credits: {amount}",
      openFolio: "Open the Folio",
      folioNotOpenable: "The Folio this came from isn't one you can open.",
      entryMissingTitle: "That entry isn't here",
      entryMissingDescription:
        "It doesn't exist, or it isn't one you can read.",
      accountCode: "Code",
      accountName: "Account",
      accountType: "Type",
      debits: "Debits",
      credits: "Credits",
      balance: "Balance",
      types: {
        asset: "Asset",
        liability: "Liability",
        equity: "Equity",
        revenue: "Revenue",
        expense: "Expense",
      },
      accountsEmptyTitle: "No accounts yet",
      accountsEmptyDescription:
        "The chart of accounts is created when the first Folio line is posted.",
      inCurrency:
        "Amounts are in {currency}. Different currencies are never added together.",
      statementsTab: "Statements",
      periodsTab: "Periods",
      receivablesTab: "Receivables",
      payablesTab: "Payables",
      cancel: "Cancel",
      saving: "Saving…",
      reason: "Reason",
      reasonHint: "Written to the audit log with your name.",
      report: "Report",
      from: "From",
      to: "To",
      asOf: "As of",
      showReport: "Show",
      status: "Status",
      allStatuses: "All statuses",
      total: "Total",
      opening: "Opening",
      period: "Period",
      closing: "Closing",
      revenue: "Revenue",
      expenses: "Expenses",
      totalRevenue: "Total revenue",
      totalExpenses: "Total expenses",
      netIncome: "Net income",
      assets: "Assets",
      liabilities: "Liabilities",
      equity: "Equity",
      currentEarnings: "Earnings not yet closed to equity",
      totalAssets: "Total assets",
      totalLiabilities: "Total liabilities",
      totalEquity: "Total equity",
      totalLiabilitiesAndEquity: "Total liabilities and equity",
      customer: "Customer",
      supplier: "Supplier",
      paid: "Paid",
      outstanding: "Outstanding",
      overdue: "Overdue",
      paymentSubmit: "Record payment",
      method: "Method",
      reference: "Reference",
      paidOn: "Paid on",
      taxId: "Tax number (optional)",
      dueOn: "Due on",
      issuedOn: "Issued on",
      billedOn: "Billed on",
      invoiceNumber: "Invoice number",
      billNumber: "Bill number",
      perCurrencyNote:
        "Each currency is listed in its own amounts and never added to another.",
      pickAccount: "Choose an account",
      statementsEmptyTitle: "Nothing to report yet",
      statementsEmptyDescription:
        "Statements appear once the ledger holds an entry.",
      trialBalanced: "Debits equal credits in every column.",
      trialUnbalanced:
        "Debits and credits differ. This should never happen: tell support.",
      sheetBalanced: "Assets equal liabilities plus equity.",
      sheetUnbalanced:
        "Assets and liabilities plus equity differ. This should never happen: tell support.",
      agingEmptyTitle: "Nothing is owed",
      agingEmptyDescription: "Nothing was outstanding on {day}.",
      reports: {
        trial: "Trial balance",
        profit: "Profit and loss",
        balance: "Balance sheet",
        receivablesAging: "Receivables aging",
        payablesAging: "Payables aging",
      },
      bucket: {
        current: "Not yet due",
        days1to30: "1–30 days",
        days31to60: "31–60 days",
        days61to90: "61–90 days",
        over90: "Over 90 days",
      },
      adjustTrigger: "New adjusting entry",
      adjustEyebrow: "Adjusting entry",
      adjustTitle: "Post an adjusting entry",
      adjustDebit: "Debit account",
      adjustCredit: "Credit account",
      adjustDate: "Entry date",
      adjustMemo: "What and why",
      adjustMemoHint:
        "Three characters at least. It stays on the entry for good.",
      adjustSubmit: "Post entry",
      reverseTrigger: "Reverse this entry",
      reverseEyebrow: "Reverse an entry",
      reverseTitle: "Reverse this entry",
      reverseEffect:
        "A mirror entry is posted on the date below. Both stay in the journal; nothing is deleted.",
      reverseDate: "Date of the reversal",
      reverseSubmit: "Post reversal",
      reversalOf: "This entry reverses an earlier entry.",
      reversedBy: "This entry has been reversed.",
      redatedFrom:
        "Posted for {day}, which was in a closed period, so it carries the first open day.",
      reversedMarker: "Reversed",
      reversalMarker: "Reversal",
      sources: {
        manual_adjustment: "Adjusting entry",
        journal_reversal: "Reversal",
        payroll_run: "Payroll",
        ar_invoice: "Customer invoice",
        ar_allocation: "Customer payment",
        ar_invoice_void: "Customer invoice voided",
        ap_bill: "Supplier bill",
        ap_allocation: "Supplier payment",
        ap_bill_void: "Supplier bill voided",
      },
      periodNew: "New period",
      periodNewTitle: "Create an accounting period",
      periodEyebrow: "Accounting period",
      periodCreate: "Create period",
      periodCode: "Code",
      periodCodeHint: "Letters, digits and . _ - only, such as 2026-10.",
      periodName: "Name",
      periodStarts: "First day",
      periodEnds: "Last day",
      periodSpan: "Dates",
      periodSnapshot: "When it closed",
      periodsEmptyTitle: "No periods yet",
      periodsEmptyDescription:
        "Create a period for each month or year you close. Until one is closed, entries can be dated any day.",
      periodStatus: {
        open: "Open",
        closed: "Closed",
      },
      reopenedBecause: "Reopened: {reason}",
      snapshotLine:
        "{count, plural, one {# entry} other {# entries}} · {amount} debited",
      close: "Close",
      closeEyebrow: "Close a period",
      closeTitle: "Close {name}",
      closeEffect:
        "From now on nobody can post an entry dated inside this period. Postings the system makes for these days are dated the first open day.",
      closeNotEnded: "This period has not ended, so it cannot be closed yet.",
      closeNote: "Note (optional)",
      closeSubmit: "Close period",
      reopen: "Reopen",
      reopenEyebrow: "Reopen a period",
      reopenTitle: "Reopen {name}",
      reopenEffect:
        "Entries can be posted inside this period again. Nothing already posted changes, and the reopening is recorded.",
      reopenSubmit: "Reopen period",
      invoiceNew: "New invoice",
      invoiceNewTitle: "Record a customer invoice",
      invoiceEyebrow: "Receivable",
      invoiceCreate: "Record invoice",
      billNew: "New bill",
      billNewTitle: "Record a supplier bill",
      billEyebrow: "Payable",
      billCreate: "Record bill",
      invoicesEmptyTitle: "No customer invoices",
      invoicesEmptyDescription:
        "Invoices to companies and agencies appear here, with what has been paid against each.",
      billsEmptyTitle: "No supplier bills",
      billsEmptyDescription:
        "Bills from suppliers appear here, with what has been paid against each.",
      documentStatus: {
        open: "Open",
        partially_paid: "Partly paid",
        paid: "Paid",
        voided: "Voided",
      },
      paymentReceived: "Payment received",
      paymentMade: "Payment made",
      receivePayment: "Record payment",
      makePayment: "Record payment",
      outstandingHint: "{amount} is still outstanding.",
      void: "Void",
      voidEyebrow: "Void a document",
      voidTitle: "Void {number}",
      voidEffect:
        "A mirror entry is posted. Only a document with nothing paid against it can be voided.",
      voidDate: "Date of the void",
      voidSubmit: "Void",
      methods: {
        cash: "Cash",
        bank_transfer: "Bank transfer",
        card: "Card",
      },
      outcome: {
        periodClosed:
          "That date is inside a closed period. Pick a later date, or reopen the period.",
        invalidInput:
          "Something in the form is not acceptable. Check the dates, the amount and the names.",
        notReversible:
          "This entry comes from a document and is corrected where it was made.",
        alreadyDone:
          "This was already done, or the same payment key was used for different details.",
        wrongState:
          "This cannot be done in its current state: check whether it has already been closed, paid or voided.",
        overOutstanding: "That is more than is still outstanding.",
        unbalanced: "Debits and credits are not equal.",
        notAllowed: "You cannot do this here, or it no longer exists.",
        amountFormat: "Type the amount as a number, for example 250.00.",
        amountDecimals: "That currency has fewer decimals than you typed.",
        amountSize: "That amount is too large.",
        amountZero: "The amount must be more than zero.",
        fieldMissing: "Fill in every required field.",
        dayInvalid: "One of the dates is not a real date.",
        currencyInvalid: "The currency is three capital letters, such as TRY.",
        sameAccount: "Choose two different accounts.",
        failed:
          "Something went wrong and nothing was saved. Try again; if it repeats, tell support.",
      },
      accountNames: {
        "1000": "Cash on hand",
        "1010": "Bank account",
        "1020": "Payment card clearing",
        "1200": "Guest receivables",
        "4000": "Accommodation revenue",
        "4100": "Other revenue",
        "1210": "Trade receivables",
        "1250": "Folio transfer clearing",
        "2000": "Accounts payable",
        "2100": "Salaries payable",
        "2110": "Payroll taxes and social security payable",
        "2200": "Tax payable",
        "2300": "Guest deposits held",
        "3000": "Owner equity",
        "4900": "Discounts and allowances",
        "5000": "General expenses",
        "5100": "Salaries and wages",
      },
    },
    notFound: {
      pageTitle: "Page not found",
      title: "That page doesn't exist",
      description:
        "The address doesn't lead to a page. Check it for a typing mistake, or go back to Today.",
    },
    sessionEnded: {
      title: "You were signed out",
      description:
        "Your session ended, so nothing here will save until you sign in again. You will come back to this page.",
    },
    signInThrottledAfter:
      "Too many attempts. Try again in {seconds, plural, one {# second} other {# seconds}}.",
    signInContinue: "Sign in to carry on where you were.",
    useAnotherAccount: "Use a different account",
    signOut: "Sign out",
    signingOut: "Signing out",
    signOutFailed: "Couldn't sign out. Try again.",
    requestUnavailable:
      "That didn't go through. Check your connection and try again.",
    openAuthenticator: "Open in your authenticator app",
    copyCodes: "Copy codes",
    copiedCodes: "Copied",
    copyFailed: "Couldn't copy. Select the codes by hand.",
    downloadCodes: "Download codes",
    codesSaved: "I have saved these codes",
    backupCodesLeave:
      "Your backup codes are not saved yet and are not shown again. Leave anyway?",
    twoFactorTurnedOn:
      "Two-step verification is on. Signing in now asks for a code.",
    twoFactorTurnedOff:
      "Two-step verification is off. Signing in asks for your password only.",
    twoFactorOffConsequence:
      "Turning it off means anyone with your password can sign in as you.",
    unsavedChanges:
      "You have changes that are not saved. Leave without saving them?",
    errorBoundary: errorBoundary.en,
    auditFiltersToggle:
      "{count, plural, =0 {Filters} other {Filters ({count})}}",
  },
  ar: {
    productName: "Ranza",
    skip: "تخطَّ إلى المحتوى",
    languageLabel: "اللغة",
    today: "اليوم",
    propertySwitcher: "المنشآت",
    chooseProperty: "اختر منشأة",
    billingNotice: {
      title: "تأخّر سداد اشتراك {organization}",
      description:
        "تستمر مساحة العمل في العمل بالكامل في الوقت الحالي. يُرجى تسوية الدفعة.",
    },
    mainNavigation: "التنقل الرئيسي",
    navigationSections: {
      operations: "العمليات",
      management: "الإدارة",
      system: "النظام",
    },
    sections: "الأقسام",
    breadcrumb: "مسار التنقل",
    back: "رجوع",
    collapse: "طي القائمة",
    expand: "توسيع القائمة",
    workspaceBadge: "مساحة العمل",
    account: "الحساب",
    organization: "المؤسسة",
    property: "المنشأة",
    noPropertyTitle: "لم يتم تعيينك إلى منشأة بعد",
    noPropertyDescription:
      "يقوم أحد المديرين في مؤسستك بتعيينك إلى منشأة، فتظهر هنا.",
    signInSummary: "سجّل الدخول لإدارة عقاراتك.",
    authSlogan: "إدارة الإقامة والضيافة المتكاملة.",
    authSubSlogan:
      "مساحة العمل الموحدة للعقارات والمقيمين والحجوزات والسجلات المالية.",
    welcomeBack: "مرحبًا بك من جديد",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    showPassword: "إظهار كلمة المرور",
    hidePassword: "إخفاء كلمة المرور",
    signIn: "تسجيل الدخول",
    signingIn: "جارٍ الدخول",
    signInFailed:
      "البريد الإلكتروني أو كلمة المرور غير صحيحة. تحقّق منهما وحاول مجددًا. نسيت كلمة المرور؟ تواصل مع دعم Prizic.",
    signInThrottled: "محاولات كثيرة جدًا. حاول مرة أخرى بعد قليل.",
    signInUnavailable: "تسجيل الدخول لا يعمل الآن. حاول مرة أخرى بعد قليل.",
    signInHelp: "نسيت كلمة المرور أو لا تستطيع الدخول؟ تواصل مع دعم Prizic.",
    forgotPassword: "نسيت كلمة المرور؟",
    suspendedTitle: "حسابك معلّق",
    suspendedSummary:
      "علّق أحد مسؤولي Prizic هذا الحساب، لذا لا يمكنه الوصول إلى أي شيء حاليًا. إن كنت تظن أن هذا خطأ، فتواصل مع منشأتك أو مع دعم Prizic.",
    forgotTitle: "إعادة تعيين كلمة المرور",
    forgotSummary:
      "أدخل البريد الإلكتروني الذي تسجّل به الدخول. إذا كان مرتبطًا بحساب، سنرسل إليك رابطًا لاختيار كلمة مرور جديدة.",
    forgotSubmit: "إرسال رابط إعادة التعيين",
    forgotSubmitting: "جارٍ الإرسال…",
    forgotSent:
      "إذا كان هناك حساب بهذا البريد، فرابط إعادة التعيين في طريقه إليك. يعمل الرابط لمدة {minutes} دقيقة. تحقّق من مجلد الرسائل غير المرغوب فيها إن لم يصل.",
    forgotUnavailable:
      "لا يمكننا إرسال روابط إعادة التعيين الآن. حاول مرة أخرى بعد قليل.",
    recoveryEmailMissing: "أدخل بريدك الإلكتروني.",
    resetTitle: "اختر كلمة مرور جديدة",
    resetSummary:
      "اختر كلمة مرور لم تستخدمها في مكان آخر. ستنتهي جلسات تسجيل الدخول على الأجهزة الأخرى عند الحفظ.",
    newPassword: "كلمة المرور الجديدة",
    confirmPassword: "أعد كتابة كلمة المرور الجديدة",
    resetSubmit: "حفظ كلمة المرور الجديدة",
    resetSubmitting: "جارٍ الحفظ…",
    resetMismatch: "كلمتا المرور غير متطابقتين.",
    resetTooShort: "استخدم {min} أحرف على الأقل.",
    resetInvalidLink:
      "انتهت صلاحية هذا الرابط أو سبق استخدامه. اطلب رابطًا جديدًا.",
    resetUnavailable: "تعذّر حفظ كلمة المرور الجديدة. حاول مرة أخرى بعد قليل.",
    requestNewLink: "اطلب رابطًا جديدًا",
    resetDone: "تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.",
    backToSignIn: "العودة إلى تسجيل الدخول",

    challengeTitle: "الخطوة الثانية",
    challengeSummary: "أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة.",
    challengeBackupSummary: "أدخل أحد رموز النسخ الاحتياطي.",
    useBackupCode: "استخدم رمز نسخ احتياطي بدلًا من ذلك",
    useAuthenticatorCode: "استخدم الرمز من تطبيق المصادقة",
    code: "الرمز",
    verify: "تحقّق",
    challengeFailed: "هذا الرمز غير صالح.",
    challengeExpired:
      "جُرّبت رموز كثيرة جدًا أو انتهت المهلة. سجّل الدخول مرة أخرى لإدخال رمز جديد.",

    security: "الأمان",
    securitySummary: "تحكّم في طريقة تسجيل الدخول إلى حسابك.",
    twoFactor: "التحقّق بخطوتين",
    twoFactorOn: "مفعّل",
    twoFactorOff: "غير مفعّل",
    twoFactorSummary:
      "عند تفعيله يُطلب رمز من تطبيق المصادقة إلى جانب كلمة المرور.",
    securityForgotten:
      "نسيت كلمة المرور؟ سجّل الخروج واستخدم «نسيت كلمة المرور؟» في صفحة تسجيل الدخول.",
    changePassword: "كلمة المرور",
    changePasswordSummary:
      "تغيير كلمة المرور يُنهي جلساتك على كل الأجهزة عدا هذا الجهاز.",
    currentPassword: "كلمة المرور الحالية",
    changePasswordSubmit: "تغيير كلمة المرور",
    changePasswordSubmitting: "جارٍ التغيير…",
    passwordChanged: "تم تغيير كلمة المرور. أُنهيت جلساتك على الأجهزة الأخرى.",
    currentPasswordWrong: "كلمة المرور الحالية غير صحيحة.",
    passwordTooLong: "استخدم {max} حرفًا على الأكثر.",
    enable: "تفعيل",
    disable: "إيقاف",
    confirmWithPassword: "أكّد بكلمة المرور",
    scanHint:
      "امسح هذا الرمز بتطبيق المصادقة، أو اكتب مفتاح الإعداد أدناه يدويًا، ثم أدخل الرمز الذي يعرضه التطبيق.",
    scanQrLabel: "رمز QR لتطبيق المصادقة",
    mfaRequiredTitle: "فعّل التحقّق بخطوتين للمتابعة",
    mfaRequiredBody:
      "يجب أن تستخدم الحسابات التي تحمل دور المالك التحقّق بخطوتين قبل استخدام مساحة العمل. فعّله أدناه، وتُفتح بقية مساحة العمل فور تفعيله.",
    mfaContinue: "التحقّق بخطوتين مفعّل. تابع إلى مساحة العمل",
    secretLabel: "مفتاح الإعداد",
    backupCodes: "رموز النسخ الاحتياطي",
    backupCodesWarning:
      "احفظ هذه الرموز الآن. يُستخدم كل رمز مرة واحدة ولن تُعرض مجددًا.",
    enrolFailed: "كلمة المرور غير صحيحة.",

    frontOffice: "المكتب الأمامي",
    arrivalsAt: "الوصول اليوم في",
    departuresAt: "المغادرة اليوم في",
    noFinanceTitle: "المالية غير مفعّلة في هذه المنشأة",
    noFinanceDescription:
      "تظهر هنا عندما يشملها اشتراك مؤسستك ويتم تفعيلها في المنشأة.",
    noArrivalsTitle: "لا يوجد وصول اليوم",
    noArrivalsDescription: "لا توجد حجوزات وصول لهذه المنشأة اليوم.",
    arrivalsElsewhere: "تبحث عن حجز غير موجود هنا؟ ابحث في كل الحجوزات.",
    newBooking: "حجز جديد",
    arrivalNightsUntil:
      "{count, plural, one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}، حتى {date}",
    openEnded: "مفتوح المدة",
    checkIn: "تسجيل الوصول",
    checkingIn: "جارٍ التسجيل",
    checkedIn: "تم تسجيل الوصول",
    unitUnavailable: "هذه الوحدة محجوزة في تلك الليالي.",
    unitOccupied:
      "لا يزال هناك ضيف في هذه الوحدة. سجّل مغادرته أولًا أو ضع هذا الضيف في وحدة أخرى.",
    unitNotInService:
      "هذه الوحدة محظورة أو خارج الخدمة. ارفع الحظر أو أعدها إلى الخدمة، أو ضع هذا الضيف في وحدة أخرى.",
    blockReasonPlaceholder: "مثال: محجوزة لمجموعة",
    roomNotReady:
      "هذه الغرفة ليست جاهزة بعد — لم تُنظَّف أو أنها بانتظار الفحص.",
    roomNotReadyDirty: "لم تُنظَّف {room} بعد.",
    roomNotReadyInspection: "{room} نظيفة وبانتظار الفحص.",
    checkInFor: "تسجيل وصول {guest}",
    checkInAnyway: "تسجيل الدخول على أي حال",
    notNow: "ليس الآن",
    ready: "جاهزة",
    notReady: "غير جاهزة",
    refusalUnreachable:
      "لم يعد هذا متاحًا لك. أعد تحميل القائمة لترى وضعه الحالي.",
    refusalNotPermitted:
      "دورك لا يتضمن هذا الإجراء. اطلب من مدير تنفيذه أو تغيير صلاحياتك.",
    refusalAlreadyCheckedIn:
      "هذا الضيف مسجَّل الوصول بالفعل. أعد تحميل القائمة لتراه بين المقيمين.",
    refusalAlreadyCheckedOut: "غادر هذا الضيف بالفعل. أعد تحميل القائمة.",
    refusalWithdrawn:
      "أُلغي هذا الحجز أو سُجّل كعدم حضور، فلا شيء يُنفَّذ هنا. أعد تحميل القائمة.",
    refusalNotConfirmed:
      "لم يُؤكَّد هذا الحجز بعد، فلا يمكن تسجيل وصول الضيف الآن. اطلب من مدير تأكيده أولًا.",
    refusalNightsPassed:
      "مرّت كل ليالي هذا الحجز، فلا يمكن تسجيل وصول الضيف. سجّله كعدم حضور، أو غيّر التواريخ إن كان لا يزال قادمًا.",
    refusalNotStarted:
      "لم تحِن ليلة هذا الحجز الأولى، فلا يمكن تسجيله كعدم حضور. ألغِه مع ذكر السبب بدلًا من ذلك.",
    refusalDayClosed:
      "أُغلق يوم العمل أثناء تنفيذك هذا ولم يتغيّر شيء. اضغط الزر مجددًا لتنفيذه في اليوم الجديد.",
    refusalBookingMismatch:
      "الحجز الذي تعود إليه هذه الإقامة غير مسجَّل الوصول، فلا يمكن تسجيل المغادرة من هنا. اطلب من مدير تصحيحه.",
    refusalSignedOut:
      "انتهت جلستك. سجّل الدخول مجددًا للمتابعة؛ لم يتغيّر شيء.",
    refusalFailed:
      "حدث خلل من جانبنا ولم يتغيّر شيء. حاول مجددًا، وإن تكرر فأبلغ مديرًا.",
    checkInTooEarly:
      "لم يبدأ هذا الحجز بعد — ليلته الأولى في يوم عمل لاحق. سجّل وصول الضيف في ذلك اليوم، أو غيّر الحجز ليبدأ اليوم.",
    undoCheckIn: "التراجع عن تسجيل الوصول",
    undoingCheckIn: "جارٍ التراجع",
    undoCheckInFor: "التراجع عن تسجيل الوصول لـ {guest}",
    undoCheckInTitle: "هل تريد التراجع عن تسجيل الوصول؟",
    undoCheckInSummary:
      "تُلغى الإقامة ويعود الحجز قابلاً لتسجيل الوصول من جديد. لا يُحذف شيء — يبقى تسجيل الوصول المسحوب في السجل.",
    keepCheckIn: "إبقاء تسجيل الوصول",
    reason: "السبب",
    reasonHint: "يُحفَظ مع سجل التراجع.",
    reasonTooShort:
      "{min, plural, zero {يلزم سبب من حرف واحد على الأقل.} one {يلزم سبب من حرف واحد على الأقل.} two {يلزم سبب من حرفين على الأقل.} few {يلزم سبب من # أحرف على الأقل.} many {يلزم سبب من # حرفًا على الأقل.} other {يلزم سبب من # حرف على الأقل.}}",
    reasonTooLong:
      "{max, plural, zero {لا يمكن أن يزيد السبب على حرف واحد.} one {لا يمكن أن يزيد السبب على حرف واحد.} two {لا يمكن أن يزيد السبب على حرفين.} few {لا يمكن أن يزيد السبب على # أحرف.} many {لا يمكن أن يزيد السبب على # حرفًا.} other {لا يمكن أن يزيد السبب على # حرف.}}",
    undoCheckInRefused: "لا يمكن التراجع عن تسجيل الوصول هذا.",
    undoCheckInWhy: "لماذا يُلغى تسجيل الوصول؟",
    undoCheckInReasonExample: "مثال: سُجّل الوصول في الغرفة الخطأ",
    stayHasCharges:
      "سُجِّلت مبالغ على هذه الإقامة، لذلك تُعدّ قد حدثت فعلًا ولا يمكن التراجع عن تسجيل الوصول. صحِّح المبالغ من قسم المالية.",
    checkInDayClosed:
      "أُغلق يوم العمل الذي سُجِّل فيه هذا الوصول، لذلك لا يمكن التراجع عنه. إن لم يكن الضيف مقيمًا، فسجّل مغادرته من شاشة المغادرة.",
    checkInMoved:
      "نُقل الضيف إلى غرفة أخرى بعد تسجيل وصوله، لذلك لا يمكن التراجع عنه. إن لم يكن مقيمًا، فسجّل مغادرته من شاشة المغادرة.",
    undoCheckOut: "التراجع عن المغادرة",
    undoingCheckOut: "جارٍ التراجع",
    undoCheckOutFor: "التراجع عن مغادرة {guest}",
    undoCheckOutTitle: "هل تريد التراجع عن هذه المغادرة؟",
    undoCheckOutSummary:
      "يعود الضيف مقيمًا ويستحق المغادرة في يومه المخطط. يُعاد فتح الفوليو الذي أُغلق عند المغادرة، ولا يُحذف أي سطر. يبقى التراجع وسببه في السجل. أقساط خطة الدفع التي سُحبت عند المغادرة، إن وُجدت، لا تعود؛ تُنشأ الخطة من جديد بقرار شخص، بعد عودة الضيف مقيمًا.",
    keepCheckOut: "إبقاء المغادرة",
    undoCheckOutWhy: "لماذا يُتراجع عن المغادرة؟",
    undoCheckOutReasonExample: "مثال: سُجّلت مغادرة الضيف الخطأ",
    undoCheckOutRefused: "لا يمكن التراجع عن هذه المغادرة.",
    undoCheckOutNotDeparted: "هذا الضيف يظهر مقيمًا بالفعل. حدّث الصفحة.",
    undoCheckOutDayClosed:
      "أُغلق يوم العمل الذي غادر فيه الضيف، لذلك لا يمكن التراجع عن المغادرة. أعد فتح اليوم أولًا.",
    undoCheckOutUnitTaken:
      "الغرفة مشغولة الآن بضيف آخر أو موعودة لحجز آخر، فلا يمكن إعادة هذا الضيف لتلك الليالي. أخلِ الغرفة أو انقل الضيف أولًا.",
    undoCheckOutFolioClosedSince:
      "أغلقت المالية هذا الفوليو بعد المغادرة، والتراجع لا يفتحه. افتح الفوليو من المالية ثم أعد المحاولة.",
    undoCheckOutFailed:
      "تعذّر التراجع عن المغادرة: حدث خطأ وتم تسجيله. حاول مجددًا بعد قليل.",
    stayType: { guest: "إقامة ضيف", resident: "إقامة مقيم" },
    unitType: {
      room: "غرفة",
      bed: "سرير",
      apartment: "شقة",
      suite: "جناح",
    },
    reservationStatus: {
      requested: "مطلوب",
      confirmed: "مؤكّد",
      cancelled: "ملغى",
      no_show: "لم يحضر",
      checked_in: "تم تسجيل الوصول",
      checked_out: "تمت المغادرة",
    },
    arrivals: "الوصول",
    departures: "المغادرة",
    guest: "الضيف",
    period: "الإقامة",
    unit: "الوحدة",
    roomWord: "الغرفة",
    action: "إجراء",
    status: "الحالة",
    departure: "المغادرة",
    overdue: "متأخرة",
    onTime: "اليوم",
    checkOut: "تسجيل المغادرة",
    checkingOut: "جارٍ التسجيل",
    awaitingConfirmation: "بانتظار التأكيد",
    occupiedDueOut: "مشغولة — مغادرة اليوم",
    occupied: "مشغولة",
    occupiedOverstay: "مشغولة — تجاوز موعد المغادرة",
    cancelBooking: "إلغاء الحجز",
    cancelBookingTitle: "إلغاء هذا الحجز",
    cancelBookingSummary:
      "تتحرر الليالي ويمكن بيعها من جديد. الإلغاء لا يحتسب شيئًا ولا يردّ شيئًا. ولا يمكن التراجع عنه: لاستعادته أنشئ حجزًا جديدًا برقم مرجعي جديد.",
    noShowTitle: "تسجيل عدم الحضور",
    noShowSummary:
      "لم يحضر الضيف. تتحرر الليالي ولا يُحتسب شيء. ولا يمكن التراجع عن ذلك: لاستعادة الحجز أنشئ حجزًا جديدًا برقم مرجعي جديد.",
    cancelReasonGuest: "طلب الضيف الإلغاء",
    cancelReasonUnconfirmed: "لم يؤكد الضيف",
    cancelReasonError: "حُجز عن طريق الخطأ",
    cancelReasonDuplicate: "حجز مكرر",
    cancelReasonRoom: "الغرفة غير متاحة",
    noShowExpectedPassed: "مرّ وقت الوصول المتوقع ({time}).",
    noShowExpectedPending:
      "قالوا إنهم سيصلون عند {time}، ولم يمرّ هذا الوقت بعد.",
    noShowExpectedGiven: "وقت الوصول المتوقع: {time}.",
    endBookingReasonHint: "تُسجَّل مع الحجز وتُحفظ.",
    cancelReasonExample: "مثال: طلب النزيل الإلغاء هاتفيًا",
    markNoShow: "تسجيل عدم الحضور",
    keepBooking: "إبقاء الحجز",
    checkOutTakePayment: "استلام دفعة",
    checkOutTakePaymentNow: "استلام الدفعة",
    checkOutPaymentHint:
      "سدِّد الحساب هنا ثم سجّل المغادرة. تُسجَّل الدفعة على الفاتورة.",
    checkOutPaymentChooseMethod: "اختر طريقة الدفع",
    checkOutPaymentTooMuch:
      "هذا المبلغ أكبر من المستحق. سجّل العربون من الفاتورة بدلًا من ذلك.",
    checkOutPaymentTaken: "سُجِّلت دفعة بقيمة {amount}.",
    checkOutPaymentDescription: "دفعة عند المغادرة",
    reinstateBooking: "إعادة تفعيل الحجز",
    reinstateBookingTitle: "إعادة تفعيل الحجز",
    reinstateBookingSummary:
      "يعود الحجز مؤكَّدًا في الليالي نفسها والغرفة نفسها وبالسعر نفسه. لا تعود أقساط خطة الدفع التي سحبها الإلغاء.",
    reinstateBookingWhy: "لماذا يُعاد تفعيل الحجز؟",
    reinstateBookingReasonExample: "عاود الضيف الاتصال ولا يزال يريد الغرفة",
    reinstatingBooking: "جارٍ إعادة التفعيل…",
    keepWithdrawn: "تركه كما هو",
    reinstateRefused: "لا يمكن إعادة تفعيل هذا الحجز.",
    reinstateNotWithdrawn: "لم يعد هذا الحجز ملغى. حدّث الصفحة.",
    reinstateNightsPassed:
      "مضت جميع ليالي هذا الحجز فلا يمكن إعادة تفعيله. أنشئ حجزًا جديدًا بدلًا منه.",
    reinstateUnitTaken:
      "حُجزت الغرفة لهذه الليالي لشخص آخر. أنشئ حجزًا جديدًا في غرفة أخرى.",
    reinstateUnitNotInService:
      "الغرفة خارج الخدمة أو محجوبة. أنشئ حجزًا جديدًا في غرفة أخرى.",
    reinstateNotAdmitted:
      "لم تعد الغرفة تستقبل هذا الضيف، فلا يمكن إعادة تفعيل الحجز.",
    reinstateFailed:
      "تعذّرت إعادة تفعيل الحجز: حدث خطأ وتم تسجيله. حاول مجددًا بعد قليل.",
    saving: "جارٍ الحفظ…",
    checkInBlocked: {
      not_confirmed: "طلب فقط. ألغِه وأنشئ الحجز من جديد.",
      unit_blocked: "الوحدة محظورة. ارفع الحظر أو اختر وحدة أخرى.",
      unit_out_of_service: "الوحدة خارج الخدمة. اختر وحدة أخرى.",
      unit_occupied: "لا يزال هناك ضيف في الغرفة. سجّل مغادرته أولًا.",
    },
    arrivalNightsPassedHint:
      "انقضت كل الليالي. سجّله كعدم حضور أو ألغِه؛ وإن حضر الضيف بعد كل شيء فعدّل الحجز أولًا.",
    checkOutFor: "تسجيل مغادرة {guest}",
    checkOutInDepartures: "تسجيل المغادرة (يفتح صفحة المغادرة)",
    checkOutTitle: "تسجيل المغادرة",
    checkOutSummary: "راجع الحساب، ثم أكّد المغادرة.",
    checkOutFinal: "لا يمكن التراجع عن المغادرة.",
    checkOutFinalDirty:
      "لا يمكن التراجع عن المغادرة. تُعلَّم الغرفة كغرفة متسخة، ويمكن تأجيرها من جديد بعد أن ينظّفها التدبير الفندقي.",
    checkOutOverdue:
      "تأخر هذا الضيف {count, plural, one {يومًا واحدًا} two {يومين} few {# أيام} many {# يومًا} other {# يوم}} عن موعد {date}. تُسجَّل المغادرة اليوم، وتُحتسب الليالي منذ ذلك الحين على الحساب.",
    checkOutOverdueUnpriced:
      "تأخر هذا الضيف {count, plural, one {يومًا واحدًا} two {يومين} few {# أيام} many {# يومًا} other {# يوم}} عن موعد {date}. تُسجَّل المغادرة اليوم. الحجز بلا سعر، لذا لا تُحتسب أي ليالٍ إضافية.",
    checkOutOwesFirst:
      "هناك {balance} مستحق. حصّل الدفعة على الحساب أولًا، أو اتركه مفتوحًا مع ذكر السبب.",
    checkOutStatusEarly: "مغادرة مبكرة",
    checkOutStatusOnSchedule: "حسب الموعد",
    checkOutStatusOwed: "مستحق",
    checkOutStatusSettled: "لا مبالغ مستحقة",
    reviewFolioNewTab: "فتح الحساب في تبويب جديد",
    confirmCheckOut: "تأكيد المغادرة",
    keepInHouse: "إبقاء الإقامة",
    plannedDeparture: "المغادرة المخططة",
    plannedFor: "مخطط لها في {date}",
    noFolio: "لا يوجد حساب",
    reviewFolio: "فتح الحساب",
    checkOutEarlyAcknowledge: "يغادر الضيف قبل موعد مغادرته المخطط في {date}.",
    checkOutEarlyRequired: "أكّد أن الضيف يغادر مبكرًا.",
    checkOutBalanceReason: "سبب إبقاء الرصيد مفتوحًا",
    checkOutNightsToCharge: "يُحتسب عند المغادرة",
    checkOutPendingNights:
      "{count, plural, zero {# ليلة} one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}} · {amount}",
    checkOutUnpriced: "أُخذ هذا الحجز بلا سعر، لذا لا تُحتسب لياليه.",
    balanceAfterCheckOut: "الرصيد بعد المغادرة",
    checkOutBalanceHint:
      "يبقى الحساب مفتوحًا برصيد {balance}، ويُسجَّل السبب الذي تكتبه. تُسجَّل الدفعة على الحساب.",
    checkOutBalanceReasonRequired: "على الحساب رصيد. اكتب سبب إبقائه مفتوحًا.",
    checkOutFolioChanged:
      "أُضيف قيد إلى الحساب أثناء مراجعتك. راجعه مرة أخرى ثم أعد المحاولة.",
    checkOutHintTickAndReason: "ضع علامة في المربع واكتب السبب",
    checkOutHintTick: "ضع علامة في المربع للمتابعة",
    dialogHintReason: "اكتب السبب للمتابعة",
    checkOutCreditLabel: "رصيد لصالح النزيل",
    checkOutDueLabel: "المستحق عند المغادرة",
    checkOutNothingOwedTitle: "لا شيء للدفع",
    checkOutNothingOwedBody: "الحساب مسدد. بضغطة واحدة تتم المغادرة.",
    checkOutNothingChargedTitle: "لم يُحتسب أي مبلغ",
    checkOutNothingChargedBody: "لا مبلغ على الحساب. بضغطة واحدة تتم المغادرة.",
    checkOutNoFolioBody: "لا يوجد حساب لهذه الإقامة، فلا شيء للتسوية.",
    checkOutReasonPlaceholder: "مثال: سيدفع النزيل بالتحويل غدًا",
    checkOutReasonWillPayLater: "سيدفع لاحقًا",
    checkOutReasonCompanyInvoice: "فاتورة للشركة",
    checkOutReasonDisputed: "معترض عليه",
    departuresFilters: "مرشحات المغادرة",
    inHouseAt: "المقيمون حاليًا في",
    departuresInHouse: "جميع الضيوف المقيمين",
    nobodyInHouseTitle: "لا يوجد نزلاء مقيمون",
    nobodyInHouseDescription: "لا يوجد ضيف مسجَّل الوصول في هذا العقار حاليًا.",
    noGuestRecorded: "لا يوجد ضيف مسجَّل",
    walkIn: "بلا حجز",
    showOnRoomMap: "عرض على خريطة الغرف",
    openReservation: "فتح الحجز",
    noDeparturesTitle: "لا توجد مغادرات اليوم",
    noDeparturesDescription: "لا أحد من المقرر أن يغادر هذه المنشأة اليوم.",
    departuresFilteredEmptyTitle: "لا أحد في هذه القائمة عليه مستحقات",
    departuresFilteredEmptyHint:
      "{others, plural, =0 {ولا أحد غيرهم مستحق المغادرة.} one {هناك ضيف آخر حان موعد مغادرته أو تأخر.} two {هناك ضيفان آخران حان موعد مغادرتهما أو تأخرا.} few {هناك # ضيوف آخرون حان موعد مغادرتهم أو تأخروا.} many {هناك # ضيفًا آخر حان موعد مغادرتهم أو تأخروا.} other {هناك # ضيف آخر حان موعد مغادرتهم أو تأخروا.}}",
    departuresShowAll: "عرض الكل",
    departuresNoMatchesDue:
      "لا يطابق أحد ممن حان موعد مغادرتهم. الضيف المقيم الذي لا يغادر اليوم تجده ضمن «{inHouse}».",
    departuresChipAll: "المستحقون والمتأخرون",
    departuresChipOwing: "عليهم مستحقات",
    departuresChipOverdueOwing: "متأخرون وعليهم مستحقات",
    viewOnlyDepartures:
      "يمكنك رؤية من سيغادر. تسجيل المغادرة يتطلب دور مكتب الاستقبال أو المدير أو المالك.",
    viewOnlyArrivals:
      "يمكنك رؤية من هو متوقع. تسجيل الوصول يتطلب دور مكتب الاستقبال أو المدير أو المالك.",
    earlyArrivalsTitle: "الوصول في يوم العمل التالي",
    earlyArrivalsHint:
      "تبدأ هذه الحجوزات في تاريخ اليوم، لكن يوم العمل لم ينقلب بعد، لذلك لا يُفتح تسجيل الوصول لها. لاستقبال الضيف الآن، غيّر الحجز ليبدأ اليوم.",
    earlyArrivalsChange: "ليبدأ اليوم",
    earlyArrivalsChangeFor: "تغيير حجز {guest} ليبدأ اليوم",
    listUpdatedAt: "آخر تحديث {time}",
    listStale: "تعذّر تحديث القائمة، فقد لا يكون ما تراه محدّثًا.",
    roomDirty: "متسخة",
    roomAwaitingInspection: "بانتظار الفحص",
    roomNeedsCleaning: "تحتاج تنظيفًا",
    openInHousekeeping: "فتح في التدبير الفندقي",
    roomRowHeading: "الغرفة",
    searchGuestRoomReference: "ابحث عن ضيف أو غرفة أو رقم حجز",
    searchReservations: "اسم، غرفة، هاتف، تاريخ",
    leftToday: "غادروا اليوم",
    leftAt: "وقت المغادرة",
    nobodyLeftYet: "لم يغادر أحد بعد اليوم.",
    readiness: "الجاهزية",
    reservation: "الحجز",
    roomAndBed: "الغرفة والسرير",
    notAssigned: "غير محدد",
    outOfOrder: "خارج الخدمة",
    outOfOrderNoReturnDate: "لم يُحدَّد تاريخ العودة",
    daysLate:
      "{n, plural, one {متأخر يوم واحد} two {متأخر يومان} few {متأخر # أيام} many {متأخر # يوماً} other {متأخر # يوم}}",
    credit: "رصيد دائن",
    moreActionsFor: "مزيد من الإجراءات لـ {guest}",
    openFolio: "فتح الحساب",
    leaves: "المغادرة",
    overdueSince: "متأخر منذ {date}",
    includesNights:
      "{count, plural, one {يشمل ليلة واحدة تُحتسب عند المغادرة} two {يشمل ليلتين تُحتسبان عند المغادرة} few {يشمل # ليالٍ تُحتسب عند المغادرة} many {يشمل # ليلة تُحتسب عند المغادرة} other {يشمل # ليلة تُحتسب عند المغادرة}}",
    wasDueOn: "كان موعد المغادرة {date}",
    overdueDays:
      "متأخر · {count, plural, one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}",
    bookingNotOnList: "هذا الحجز ليس في هذه القائمة: ربما انتهى أو سُحب.",
    bookingNoLongerChangeable: "لم يعد تعديل هذا الحجز ممكنًا.",
    didNotArriveDays:
      "لم يصل · {count, plural, one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}",
    wasDueToArriveOn: "كان موعد الوصول {date}",
    overdueNightsNote:
      "تُرحَّل الليالي حتى الآن عند الإغلاق أو عند المغادرة، وكذلك الليالي التي بعدها.",
    untilDate: "حتى {date}",

    reservations: "الحجوزات",
    reservationsAt: "الحجوزات في",
    copyReference: "نسخ رقم الحجز",
    referenceCopied: "تم النسخ",
    dueToday: "مغادرة اليوم",
    viewDetails: "عرض التفاصيل",
    reservationDetails: "تفاصيل الحجز",
    reservationHistory: "السجل",
    stayTimeline: "الجدول الزمني للإقامة",
    contactDetails: "بيانات الاتصال",
    financialDetails: "تفاصيل الفاتورة والأسعار",

    acceptInvitation: {
      summary: "دعتك {organization} للانضمام بدور {role}.",
      title: {
        set_password: "اختر كلمة المرور",
        sign_in: "سجّل الدخول لقبول الدعوة",
        accept: "اقبل دعوتك",
      },
      name: "اسمك",
      passwordHint: "8 أحرف على الأقل. ستستخدمها لتسجيل الدخول.",
      signInHint: "لديك حساب بالفعل لهذا العنوان.",
      working: "لحظة...",
      signOutAndContinue: "سجّل الخروج وتابع",
      signOutFailed: "تعذّر تسجيل الخروج. حاول مرة أخرى.",
      goToSignIn: "الذهاب إلى تسجيل الدخول",
      submit: {
        set_password: "تعيين كلمة المرور والانضمام",
        sign_in: "تسجيل الدخول وقبول الدعوة",
        accept: "قبول الدعوة",
      },
      errors: {
        weak_password:
          "كلمة المرور قصيرة جدًا أو طويلة جدًا. استخدم من 8 إلى 128 حرفًا.",
        throttled: "محاولات كثيرة. أعد المحاولة بعد قليل.",
        account_exists:
          "يوجد حساب بهذا العنوان بالفعل. أدخل كلمة المرور التي اخترتها له.",
        unavailable: "لم ينجح ذلك. أعد المحاولة، وأخبر من دعاك إن استمر الفشل.",
        secondStep: "يطلب هذا الحساب خطوة ثانية لا يمكن إجراؤها هنا.",
      },
      refused: {
        unknown: {
          title: "هذا الرابط لا يعمل",
          body: "ربما نُسخ ناقصًا أو أنه ليس دعوة.",
          next: "اطلب ممن دعاك إعادة إرسال الرابط كاملًا.",
        },
        expired: {
          title: "انتهت صلاحية هذه الدعوة",
          body: "يبقى رابط الدعوة صالحًا سبعة أيام.",
          next: "اطلب ممن دعاك رابطًا جديدًا. لا يلزمك شيء آخر.",
        },
        accepted: {
          title: "استُخدمت هذه الدعوة من قبل",
          body: "يعمل الرابط مرة واحدة، وقد استُخدم هذا الرابط.",
          next: "إن كنت أنت من استخدمه فسجّل الدخول. وإن لم تكن أنت فأخبر من دعاك.",
        },
        withdrawn: {
          title: "سُحبت هذه الدعوة",
          body: "ألغى مرسلها الدعوة أو أرسل رابطًا أحدث.",
          next: "اطلب ممن دعاك رابطًا حاليًا.",
        },
        membership_revoked: {
          title: "أُزيلت هذه الصلاحية",
          body: "أُزيل مكانك في هذه المؤسسة قبل أن تستخدم الرابط.",
          next: "اطلب من أحد مديري المؤسسة استعادته وإرسال رابط جديد.",
        },
        other_account: {
          title: "هذه الدعوة لشخص آخر",
          body: "سجّلت الدخول بصفة شخص غير المدعو.",
          next: "سجّل الخروج وسيُفتح هذا الرابط نفسه لك.",
        },
      },
    },
    staff: {
      search: "ابحث في الفريق",
      showRevoked: "إظهار {count} ممن أُزيل وصولهم",
      noMatch: "لا أحد في القائمة يطابق «{query}».",
      showAll: "إظهار الجميع",
      undoUntil: "يمكن التراجع حتى {until}",
      undoOver: "انتهت مهلة التراجع البالغة {hours} ساعة",
      linkNoLonger: "لا رابط صالح",
      renewLink: "رابط دعوة جديد",
      addBack: "إعادة الإضافة",
      done: "تم",
      chooseRole: "اختر دورًا",
      diffAdded: "الأذونات المضافة:",
      diffRemoved: "الأذونات المزالة:",
      showHolders: "اعرض من يحملون هذا الدور",
      holdersMore: "و{count} آخرين",
      rolesWithheld: "الأدوار الأعلى من دورك، مثل المالك، لا تُعرض.",
      reachWithheld:
        "خيار «كل المنشآت» غير معروض: تُعرض المنشآت التي تصل إليها فقط.",
      everyProperty: "كل منشأة في هذه المؤسسة، بما فيها ما يُضاف لاحقًا",
      reachesNothingWarning:
        "لن يصل هذا الشخص إلى أي منشأة. يمكنه تسجيل الدخول لكنه لن يرى شيئًا حتى تعيّن له منشأة.",
      roleDescriptions: {
        owner:
          "كل شيء، بما فيه هوية المؤسسة. امنحه بحذر: يستطيع المالك تغيير دور أي شخص.",
        manager:
          "يدير المنشأة يوميًا: الحجوزات والغرف والأسعار والفريق والموارد البشرية والرواتب ودفتر الحسابات. لا يغيّر هوية المؤسسة.",
        front_desk:
          "الحجوزات وتسجيل الوصول والمغادرة وقبض المدفوعات وإغلاق اليوم. بلا رواتب ولا دفتر حسابات ولا تغيير للفريق.",
        housekeeping: "يحدّث حالة الغرف ويبلّغ عن الصيانة. لا شيء غير ذلك.",
        finance:
          "الرسوم والمدفوعات وعكسها ودفتر الحسابات وتصدير البيانات. بلا حجوزات.",
      },
      copyLink: "نسخ الرابط",
      linkCopied: "تم النسخ",
      copyFailed: "تعذّر النسخ. حدّد الرابط وانسخه يدويًا.",
      linkNotSent:
        "لم يُرسل أي بريد إلكتروني. انسخ الرابط وأرسله إلى الشخص بنفسك.",
      linkEmailed:
        "يجري إرسال الرابط أيضًا إلى {email} بالبريد الإلكتروني. انسخه فقط إن لم تصل الرسالة.",
      showSection: "إظهار قسم",
      allSections: "كل الأقسام",
      sections: {
        frontDesk: "الاستقبال",
        money: "المال",
        rooms: "الغرف والتدبير",
        work: "المهام وتسليم الورديات",
        guests: "خدمات النزلاء",
        people: "الأشخاص والموارد البشرية",
        setup: "الإعداد والسجلات",
      },
      revenueGateNote:
        "يُظهر أيضًا الإيرادات والأرصدة في التحليلات واليوم والمحفظة.",
      allowed: "مسموح",
      notAllowed: "غير مسموح",
      unsavedRoles:
        "{count, plural, one {دور واحد فيه تغييرات غير محفوظة} two {دوران فيهما تغييرات غير محفوظة} few {# أدوار فيها تغييرات غير محفوظة} many {# دورًا فيها تغييرات غير محفوظة} other {# دور فيها تغييرات غير محفوظة}}. {people, plural, =0 {لا أحد يحمل هذه الأدوار.} one {الحفظ يُنهي جلسة شخص واحد.} two {الحفظ يُنهي جلستي شخصين.} few {الحفظ يُنهي جلسات # أشخاص.} many {الحفظ يُنهي جلسات # شخصًا.} other {الحفظ يُنهي جلسات # شخص.}}",
      discardChanges: "تجاهل التغييرات",
      saveChanges: "حفظ التغييرات",
      confirmSaveTitle: "حفظ تغييرات الأدوار هذه؟",
      confirmSaveRoles: "غيّرت ما يمكن لـ {roles} فعله.",
      confirmSaveNobody: "لا أحد يحمل هذه الأدوار بعد، فلا تنتهي جلسة أحد.",
      confirmSavePeople:
        "يحمل هذه الأدوار {people, plural, one {شخص واحد} two {شخصان} few {# أشخاص} many {# شخصًا} other {# شخص}}. الحفظ يُنهي جلساتهم ويحصلون على الصلاحيات الجديدة عند تسجيل الدخول مجددًا.",
      confirmRetireTitle: "إيقاف عرض {role}؟",
      retireBody:
        "لن يُعرض {role} بعد الآن عند دعوة شخص أو تغيير دور. لا أحد يحمله فلا يتأثر أحد. يمكنك إعادة عرضه في أي وقت.",
      retireHeld:
        "يحمل {role} {count, plural, one {شخص واحد} two {شخصان} few {# أشخاص} many {# شخصًا} other {# شخص}}. أعطهم دورًا آخر أولًا ثم أوقف عرضه.",
      startFrom: "ابدأ من",
      startFromPlaceholder: "دور فارغ",
      confirmRoleGains: "يكتسب:",
      confirmRoleLosses: "يفقد:",
      cannotInvite: "لا يوجد دور ضمن صلاحياتك لمنحه، لذا لا يمكنك دعوة أحد.",
      hrPointer:
        "هذه القائمة هي من يستطيع تسجيل الدخول وما يحق له فعله. الرواتب والمناوبات والإجازات في",
      hrPointerLink: "الموارد البشرية والرواتب",
      membership: {
        revoke: {
          title: "إزالة الوصول عن {member}؟",
          body: "يفقد {member} وصوله إلى هذه المؤسسة الآن. تنتهي كل جلسة يحملها فورًا على كل جهاز.",
          keeps:
            "لا يُحذف شيء. يبقى في هذه القائمة بصفة أُزيل وصوله، وكل ما سجّله يبقى في السجل باسمه، ويتوقف رابط الدعوة غير المستخدم عن العمل.",
          undo: "يمكنك التراجع خلال {hours} ساعة. بعد ذلك لا يمكن إعادته إلا برابط جديد، ولا يصل إلى أي منشأة حتى تعيّن له واحدة.",
          self: "هذا وصولك أنت. سيُنهى تسجيل دخولك فور التأكيد، ولا يمكنك التراجع عن ذلك بنفسك.",
          confirm: "إزالة الوصول",
        },
        restore: {
          title: "استعادة الوصول لـ {member}؟",
          body: "يستعيد {member} دوره والمنشآت التي كان يصل إليها. عليه تسجيل الدخول من جديد لأن جلساته انتهت عند إزالة وصوله.",
          until: "يمكنك الاستعادة حتى {until}.",
          confirm: "استعادة الوصول",
        },
        renew: {
          title: "إنشاء رابط جديد لـ {member}؟",
          body: "يتوقف الرابط القديم عن العمل فورًا. لا يُرسل بريد إلكتروني: تنسخ الرابط الجديد وتمرره بنفسك.",
          done: "الرابط الجديد جاهز. لم يعد القديم يعمل.",
          confirm: "إنشاء رابط جديد",
        },
        readd: {
          title: "إعادة إضافة {member}؟",
          body: "يعود {member} إلى الفريق بدوره السابق ({role}). لا يصل إلى أي منشأة حتى تعيّن له واحدة. يُنشأ رابط جديد؛ لا يُرسل بريد إلكتروني.",
          done: "عاد الشخص إلى الفريق. مرّر الرابط؛ لا يصل بعد إلى أي منشأة.",
          confirm: "إعادة الإضافة",
        },
      },
      rosterOf: "فريق",
      screenSummary: "من يعمل هنا، وأي المنشآت يصلها، وما الذي يستطيعه كل دور.",
      readOnly: "يمكنك رؤية الفريق. يستطيع من يدير الفريق تغييره.",
      peopleTab: "الأشخاص",
      rolesTab: "ما يستطيعه كل دور",
      person: "الشخص",
      permission: "الصلاحية",
      heldByCount:
        "{count, plural, =0 {لا أحد} one {شخص واحد} two {شخصان} few {# أشخاص} many {# شخصًا} other {# شخص}}",
      shippedGroup: "ترسلها رانزا",
      authoredGroup: "عرَّفتها أنت",
      invitationSent: "لم يُستخدم الرابط بعد",
      inviteNotice:
        "لا يُرسل بريد إلكتروني. تنسخ الرابط وتمرره بنفسك. يعمل مرة واحدة وتنتهي صلاحيته بعد سبعة أيام.",
      matrixNote:
        "الأدوار التي ترسلها رانزا تأتي مع الإصدار ولا تُعدَّل. تُحفظ تغييرات أدوارك معًا، وتفرضها قاعدة البيانات.",
      cannotGrant:
        "لم يُحفظ لـ {roles}: لا يمكنك منح صلاحية لا يحملها دورك. حُفظت الأدوار الأخرى.",
      invite: "دعوة",
      inviteTitle: "دعوة شخص إلى الفريق",
      inviteDescription:
        "تُفتح العضوية فورًا. الرابط ليس إلا وسيلة لتعيين كلمة المرور.",
      sendInvitation: "إنشاء رابط الدعوة",
      cancel: "إلغاء",
      linkToPassOn: "رابط الدعوة",
      linkExpires:
        "يعمل مرة واحدة وحتى {date}. إغلاق هذه النافذة لا يحذفه: استخدم «رابط دعوة جديد» في القائمة لإنشاء آخر.",
      email: "البريد الإلكتروني",
      role: "الدور",
      properties: "المنشآت",
      status: "الحالة",
      actions: "الإجراءات",
      aboveYou: "دور هذا الشخص أو نطاق وصوله أوسع من صلاحياتك.",
      active: "نشط",
      awaitingPassword: "بانتظار كلمة المرور",
      revoked: "أُزيل الوصول",
      revoke: "إزالة الوصول",
      undoRevoke: "استعادة الوصول",
      changeProperties: "تغيير المنشآت",
      assignProperty: "تعيين منشأة",
      allRoles: "كل الأدوار",
      allProperties: "كل المنشآت",
      filterByRole: "تصفية حسب الدور",
      filterByProperty: "تصفية حسب المنشأة",
      leftHr: "انتهى التوظيف في {date}، ولا يزال لديه وصول",
      reach: {
        change: "تغيير المنشآت",
        description: "اختر المنشآت التي يعمل فيها {member}.",
        sessions:
          "عند الحفظ تنتهي كل جلسات {member}. عليه تسجيل الدخول من جديد حتى يظهر التغيير.",
        adds: "المُضافة: {names}.",
        removes: "المُزالة: {names}.",
        self: "هذا نطاق وصولك أنت: تنتهي جلستك عند الحفظ.",
        selfNone:
          "لن تصل إلى أي منشأة وستفقد هذه الشاشة، ولا يمكنك التراجع عن ذلك بنفسك.",
        changedMeanwhile:
          "تغيّرت منشآت هذا الشخص أثناء فتح النافذة. أغلقها وافتحها من جديد لترى القائمة الحالية.",
        hintNoChange: "غيّر الاختيار لتتمكن من الحفظ",
        save: "حفظ المنشآت",
      },
      reachesNothing: "لا منشأة بعد",
      reachesEverywhere: "كل المنشآت",
      alreadyAMember: "لهذا الشخص عضوية في هذه المؤسسة بالفعل.",
      refused: "رُفض هذا الإجراء.",
      lastAdministrator:
        "يجب أن يبقى في المؤسسة من يستطيع إضافة الفريق. أعطِ شخصًا آخر دور المالك أولًا.",
      roleIsHeld: "هذا الدور يحمله أحدهم. انقلهم أولًا.",
      confirmRoleChange: "سينتقل {member} من {from} إلى {to}.",
      confirmRoleSessions:
        "ستنتهي جميع جلساته وسيحتاج إلى تسجيل الدخول من جديد.",
      confirmRoleSelf: "هذا دورك أنت، لذا سيتم تسجيل خروجك.",
      confirmRoleSelfLosesAccess:
        "لا يستطيع دور {to} إدارة الفريق، لذلك لن تتمكن بعد الآن من تغيير دور أي شخص أو دعوة أعضاء جدد.",
      confirmRoleConfirm: "تغيير الدور",
      confirmRoleClose: "إغلاق",
      inviteHintMissing: "أضف بريدًا إلكترونيًا واختر دورًا",
      defineRoleTicked: "تم تحديد {count} من {total} صلاحية",
      defineRoleNothingTicked:
        "لا شيء محدد: من يحمل هذا الدور سيفتح شاشة اليوم فقط",
      defineRoleHintName: "سمِّ الدور للمتابعة",
      roleChangedMeanwhile:
        "غُيّر هذا الدور أثناء اتخاذك القرار. يحمل {member} الآن دور {role}. لم يتغير شيء.",
      roleRetired: "لم يعد هذا الدور متاحًا. لم يتغير شيء.",
      rolesHeading: "الأدوار",
      defineRole: "تعريف دور",
      defineRoleTitle: "تعريف دور جديد",
      defineRoleDescription:
        "الدور مجموعة صلاحيات لها اسم. لا يمكنك منح ما لا يحمله دورك.",
      roleName: "اسم الدور",
      saveRole: "حفظ الدور",
      mayDo: "ما يستطيعه",
      heldBy: "يحمله",
      shipped: "رانزا",
      retired: "لم يعد معروضًا",
      retire: "إيقاف العرض",
      reinstate: "إعادة العرض",
      noCommands: "لا شيء بعد",
      permissions: {
        book: "أخذ حجز",
        checkIn: "تسجيل الدخول",
        checkOut: "تسجيل المغادرة",
        cancel: "إلغاء حجز أو تسجيل عدم الحضور",
        amend: "تعديل الحجوزات والإقامات ونقل النزلاء",
        closeDay: "إغلاق اليوم (نهاية يوم العمل)",
        reverseCheckOut: "التراجع عن مغادرة سُجّلت",
        reopenDay: "إعادة فتح آخر يوم مغلق",
        manageFolio: "فتح وإغلاق الحساب (فاتورة النزيل)",
        closeFolio: "إغلاق حساب لا يزال عليه رصيد، وإعادة فتح حساب مغلق",
        postCharge: "تسجيل رسم على الحساب",
        reverseCharge: "عكس رسم مسجَّل على الحساب",
        postPayment: "تسجيل دفعة على الحساب",
        reversePayment: "عكس دفعة مسجَّلة على الحساب",
        viewLedger: "قراءة دفتر الأستاذ وتقارير الإيرادات",
        manageAccounting:
          "إقفال الفترات المحاسبية وتسجيل قيود التسوية وإدارة فواتير العملاء والموردين",
        administerStaff: "دعوة الموظفين وتغيير دورهم ونطاق وصولهم",
        defineRoles: "تعريف الأدوار وتعديلها",
        configureAccommodation: "تهيئة الغرف والأسرّة",
        updateHousekeeping: "تحديث حالة الغرف",
        reportMaintenance: "الإبلاغ عن مشكلة صيانة",
        manageMaintenance: "إدارة طلبات الصيانة",
        takeOutOfOrder: "إخراج الغرف من الخدمة وإعادتها",
        manageEquipment: "إدارة سجل المعدات",
        viewInventory: "الاطلاع على كميات المخزون وحركاته",
        manageInventory:
          "تعريف الأصناف والمواقع، وتسجيل الاستلام والصرف والنقل والهالك والجرد",
        adjustInventory: "عكس حركة مخزون وترحيل فروقات الجرد",
        viewProcurement:
          "الاطلاع على أوامر الشراء والبضائع المستلمة وفواتير الموردين",
        manageProcurement: "رفع طلبات الشراء وأوامر الشراء وإدارة الموردين",
        approveProcurement:
          "الموافقة على الطلبات والأوامر المنتظرة وعلى فاتورة مورد بها فرق وتحديد حد الموافقة",
        receiveProcurement: "استلام البضائع إلى المخزون وإعادتها إلى المورد",
        readAudit: "قراءة سجل التدقيق",
        manageConfiguration: "تغيير إعدادات المنشأة والمؤسسة",
        manageRates: "تحديد أسعار الليلة",
        readDataExports: "عرض عمليات التصدير وتنزيلها",
        createDataExports: "طلب تصدير البيانات",
        runImports: "الاستيراد من ملف",
        createServiceRequests: "إنشاء طلب نزيل",
        manageServiceRequests: "إدارة طلبات النزلاء",
        viewHr: "عرض سجلات الموظفين وكشوف الرواتب",
        manageHr: "إدارة سجلات الموظفين وكشوف الرواتب",
        manageHrPayroll: "تعديل قواعد الخصم وتسجيل الدفعات وتصدير ملف البنك",
        approveHrPayroll: "عكس كشف رواتب معتمد ودفع الفترة من جديد",
        viewCompliance: "عرض شاشة الامتثال وإعداداتها",
        manageKbs: "إعداد بلاغات هوية النزلاء للشرطة (KBS) وتسجيلها",
        manageGib: "إصدار مستندات e-Arşiv وe-Fatura وإلغاؤها",
        manageKvkk: "إدارة مدد الاحتفاظ وطلبات KVKK",
        viewCrm: "عرض حسابات العملاء والموافقات والحملات",
        manageCrm: "إدارة حسابات العملاء والشرائح والتفاعلات",
        sendCampaigns: "إرسال الحملات",
        viewPayments: "عرض بوابات الدفع والمدفوعات عبر الإنترنت",
        managePayments: "إعداد بوابات الدفع",
        chargePayments: "تحصيل دفعة عبر الإنترنت على الفاتورة",
        viewDistribution: "عرض خطط الأسعار والقيود والقنوات والتوقعات",
        manageDistribution: "إدارة خطط الأسعار والقواعد والقيود",
        manageChannels: "إدارة اتصالات القنوات والمزامنة",
        viewFoodAndBeverage: "عرض طلبات الأطعمة والمشروبات والقوائم والخطط",
        takeFoodOrders:
          "فتح الطلبات وإضافة الأصناف وإرسالها إلى المطبخ وتسديدها",
        workTheKitchen:
          "نقل التذاكر في لوحة المطبخ: قيد التحضير وجاهز ومُقدَّم",
        manageFoodAndBeverage:
          "إدارة نقاط البيع والقوائم والوصفات وخطط الوجبات",
        voidOrDiscountFood: "إلغاء طلب أو صنف وتطبيق خصم",
        viewIntegrations: "عرض عمليات التكامل",
        manageIntegrations: "إدارة عمليات التكامل",
        viewLoyalty: "عرض الولاء والخدمات الإضافية",
        manageLoyalty:
          "إدارة المستويات والنقاط والعروض وطلبات الخدمات الإضافية",
        viewResources: "عرض الموارد القابلة للحجز وحجوزاتها",
        manageResources: "إعداد الموارد القابلة للحجز",
        bookResources: "حجز الموارد وإغلاق الحجوزات",
        manageApiKeys: "إصدار مفاتيح API وإلغاؤها",
        manageBranding: "إدارة هوية المؤسسة البصرية (اللون والشعار)",
        readGuestParticulars:
          "قراءة البيانات الشخصية للضيوف (تاريخ الميلاد، الدراسة، وليّ الأمر، جهة الطوارئ)",
        takeAttendance: "أخذ التحضير الليلي (تسجيل حضور المقيمين أو غيابهم)",
        grantLeave: "منح المقيمين إجازات وإنهاؤها وإلغاؤها وقراءة سبب منحها",
        inviteGuestsToPortal: "دعوة الضيوف إلى البوابة",
        editGuests: "تعديل ملفات الضيوف (مع ذكر السبب وتسجيله في سجل التدقيق)",
        mergeGuests: "دمج سجلي ضيف هما شخص واحد",
        manageGuestPrivacy:
          "إدارة الموافقة التسويقية والحجز القانوني وتجهيل البيانات وفق KVKK",
        readManagementGuestNotes: "قراءة وكتابة ملاحظات الضيوف الخاصة بالإدارة",
        viewTasks: "عرض المهام وملاحظات التسليم",
        manageTasks: "إنشاء المهام والعمل عليها وإسنادها والتعليق عليها",
        handoverTasks: "كتابة تسليم الورديات وتأكيده",
      },
      emptyRosterTitle: "لا أحد هنا بعد",
      emptyRosterDescription: "لا يوجد في هذه المؤسسة موظف لعرضه.",
      roles: {
        owner: "المالك",
        manager: "المدير",
        front_desk: "الاستقبال",
        housekeeping: "التدبير الفندقي",
        finance: "المالية",
      },
    },
    reservationsViews: "عرض الحجوزات",
    reservationsTab: {
      all: "الكل",
      arriving: "وصول اليوم",
      inHouse: "المقيمون",
      departing: "مغادرة اليوم",
      overdue: "المتأخرون",
      upcoming: "القادمة",
    },
    reservationsTabEmpty: {
      arriving: "لا أحد متوقع وصوله اليوم",
      inHouse: "لا أحد مقيم حالياً",
      departing: "لا أحد متوقع مغادرته اليوم",
      overdue: "لا أحد متأخر",
      upcoming: "لا حجوزات لاحقة",
    },
    reservationsTabEmptyHint: "انتقل إلى «الكل» لعرض كل الحجوزات.",
    noReservationsTitle: "لا توجد حجوزات قادمة",
    noReservationsDescription: "لا يوجد حجز في هذه المنشأة من اليوم فصاعدًا.",
    newReservation: "حجز جديد",
    newReservationSummary: "الضيف والوحدة والليالي. تُحجز الوحدة فور الحفظ.",
    guestEmail: "البريد الإلكتروني",
    guestEmailHint:
      "اختياري. العنوان المسجَّل يعيد استخدام الضيف نفسه بدل فتح سجل ثانٍ.",
    guestPhone: "الهاتف",
    stayTypeLabel: "نوع الإقامة",
    arrival: "الوصول",
    departureHint: "اتركه فارغًا لحجز مفتوح المدة.",
    departureRequiredHint:
      "يحتاج حجز الضيف إلى تاريخ مغادرة. يمكن ترك حجز المقيم وحده مفتوح المدة.",
    noBookableUnit:
      "لا توجد وحدة يمكن حجزها هنا — كل الوحدات محجوبة أو خارج الخدمة أو تُؤجَّر بالسرير.",
    openRooms: "انتقل إلى الغرف",
    quotePerNight: "{price} لليلة",
    quoteStay:
      "{count, plural, zero {# ليلة} one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}: الإجمالي {total}",
    quoteUnpriced:
      "لم يُحدَّد سعر لـ{type} هنا، لذا يُؤخذ هذا الحجز بلا سعر ولا تُحتسب لياليه.",
    quoteResident:
      "لا يُحاسَب المقيم بسعر الليلة. يقيّد قسم المالية إيجاره في الفوليو.",
    bookedPerNight: "{price} / ليلة",
    bookedUnpriced: "بلا سعر",
    bookedResident: "لا يُحتسب بسعر الليلة",
    priceColumn: "السعر",
    stayDates: "تواريخ الإقامة",
    bookingAddDate: "أضف تاريخًا",
    bookingOpenEnded: "مفتوحة المدة",
    bookingPickArrival: "اختر يوم الوصول",
    bookingPickDeparture: "اختر يوم المغادرة أو اتركه مفتوحًا",
    bookingPickDepartureRequired: "اختر يوم المغادرة",
    stayNights:
      "{count, plural, one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}",
    dateRangeClear: "مسح",
    dateRangeDone: "تم",
    chooseUnit: "اختر وحدة",
    takeBooking: "إنشاء الحجز",
    takingBooking: "جارٍ الإنشاء",
    discardBooking: "إلغاء",
    discardBookingAsk: "تجاهل هذا الحجز؟ سيضيع ما كتبته.",
    discardNow: "تجاهله",
    keepEditing: "متابعة التحرير",
    guestLookupTitle: "ضيوف مسجلون من قبل",
    guestLookupHint:
      "هل قد يكون الشخص نفسه؟ اختر أحدهم فيُضاف الحجز إلى ذلك الضيف حتى لو لم يكن له بريد مسجل.",
    guestPhoneHint:
      "اختياري. برمز الدولة أو بصفر في البداية. يُستخدم لإظهار ضيف مسجل بالرقم نفسه.",
    guestPicked: "سيُضاف هذا الحجز إلى {name}، وهو مسجل من قبل.",
    guestPickedClear: "ليس هذا الشخص",
    unitFreeCount: "{free} من {total} وحدة متاحة لهذه الليالي",
    newReservationQuestion: "من سيقيم ومتى؟",
    guestNameTitle: "اسم الضيف",
    guestNamePlaceholder: "الاسم الكامل",
    guestEmailPlaceholder: "name@example.com",
    guestPhonePlaceholder: "+90 …",
    bookingChooseDatesFirst: "اختر التواريخ أولًا لرؤية الوحدات المتاحة",
    newReservationHintMissing: "أضف اسمًا وتواريخ ووحدة للمتابعة",
    guestNoDetailsOnFile: "لا بيانات تواصل مسجلة",
    guestPhoneInvalid:
      "يتكون رقم الهاتف من أرقام ومسافات والرموز + ( ) - . فقط.",
    bookingUnavailable: "هذه الوحدة محجوزة بالفعل لتلك الليالي.",
    unitBookedThoseNights: "محجوزة لهذه الليالي",
    unitOccupiedThoseNights: "يوجد ضيف مقيم في هذه الليالي",
    chosenUnitTakenThoseNights:
      "هذه الوحدة غير متاحة لليالي التي اخترتها. اختر وحدة أخرى أو تواريخ أخرى.",
    bookingAvailabilityUnknown:
      "تعذر التحقق من الوحدات المتاحة لهذه الليالي. يمكنك الاختيار، وسيُرفض الحفظ عند وجود تعارض.",
    bookingOverOccupant: "هناك ضيف يقيم في هذه الوحدة خلال بعض تلك الليالي.",
    bookingNotAdmitted:
      "هذه الغرفة لا تقبل هذا الضيف. اختر غرفة أخرى، أو تحقق من الجنس المسجل في ملفه.",
    genderTitle: "الجنس",
    gender: { female: "أنثى", male: "ذكر" },
    genderHint:
      "{admits, select, female {هذه الغرفة للنساء فقط} other {هذه الغرفة للرجال فقط}}، لذا يُسجَّل الجنس في ملف الضيف.",
    genderRecorded:
      "في ملف الضيف: {gender, select, female {أنثى} other {ذكر}}.",
    genderRefused:
      "{admits, select, female {هذه الغرفة للنساء فقط} other {هذه الغرفة للرجال فقط}}. اختر غرفة أخرى لهذا الضيف.",
    roomAdmits: {
      female: "للنساء فقط",
      male: "للرجال فقط",
      anyone: "للجميع",
    },
    bedNarrowing: {
      groupLabel: "تضييق الأسرّة",
      blockLabel: "المبنى",
      allBlocks: "كل المباني",
      admitsLabel: "الغرف",
      allAdmits: "الكل",
    },
    bookingHistory: {
      title: "السجل",
      count:
        "{count, plural, one {تغيير واحد} two {تغييران} few {# تغييرات} many {# تغييرًا} other {# تغيير}}",
      readFailed: "تعذّرت قراءة سجل الحجز.",
      by: "{name}",
      worker: "النظام",
      open: "مفتوحة المدة",
      none: "لا شيء",
      kind: {
        amended: "عُدّل الحجز",
        departure_changed: "تغيّر يوم المغادرة",
        moved: "نُقل إلى غرفة أخرى",
        arrival_time_changed: "تغيّر وقت الوصول المتوقع",
        reinstated: "أُعيد تفعيل الحجز",
        checked_in: "سُجّل الوصول",
        checked_out: "سُجّلت المغادرة",
        check_out_undone: "أُلغيت المغادرة",
        check_in_undone: "أُلغي تسجيل الوصول",
        stay_cancelled: "أُلغيت الإقامة",
        status_changed: "تغيّرت حالة الإقامة",
      },
      arrival: "الوصول: {from} ← {to}",
      departure: "المغادرة: {from} ← {to}",
      room: "الغرفة: {from} ← {to}",
      price: "السعر: {from} ← {to} لليلة",
      expectedArrival: "الوصول المتوقع: {from} ← {to}",
      reason: "السبب: {reason}",
      statusFrom: "{from} ← {to}",
    },
    paymentPlan: {
      title: "خطة الدفع",
      hint: "قسّم الرسوم إلى أقساط. يُسجَّل كل قسط على الفوليو في يوم استحقاقه.",
      show: "الدفع بالأقساط",
      remove: "بلا خطة دفع",
      total: "إجمالي الرسوم",
      totalFromPrice:
        "من قائمة الأسعار: {price} لليلة الواحدة لمدة {count, plural, one {ليلة واحدة} two {ليلتين} few {# ليالٍ} many {# ليلة} other {# ليلة}}",
      totalNoPrice: "لا سعر لها في قائمة الأسعار. اكتب الإجمالي بنفسك.",
      instalment: "القسط {number}",
      amount: "المبلغ",
      dueOn: "الاستحقاق",
      add: "إضافة قسط",
      removeRow: "حذف القسط {number}",
      resplit: "التقسيم شهريًا من جديد",
      sum: "مجموع الأقساط: {sum}",
      summary:
        "تُدفع على {count, plural, one {قسط واحد} two {قسطين} few {# أقساط} many {# قسطًا} other {# قسط}}، الإجمالي {sum}",
      differs:
        "هذا {direction, select, more {أكثر} other {أقل}} من إجمالي الرسوم بمقدار {difference}.",
      needsDeparture: "تحتاج خطة الدفع إلى تاريخ مغادرة. اختر واحدًا أعلاه.",
      needsTotal: "اكتب إجمالي الرسوم لتظهر الأقساط.",
      invalidAmount: "اكتب مبلغًا أكبر من صفر لكل قسط، مثل 4500.00.",
      invalid: "خطة الدفع غير صالحة. راجع مبلغ كل قسط ويوم استحقاقه.",
      afterTerm:
        "لا يمكن أن يستحق قسط بعد تاريخ المغادرة. راجع أيام الاستحقاق.",
      notAllowed:
        "لا يمكن إضافة خطة دفع إلى هذا الحجز. أزل الخطة وحاول مجددًا.",
      state: {
        waived: "أُلغي",
        paid: "مدفوع",
        overdue: "متأخر",
        due: "مستحق اليوم",
        upcoming: "قادم",
      },
      paid: "المدفوع",
      outstanding: "المتبقي",
      onFolio: "مسجَّل على الفوليو",
      count:
        "{count, plural, one {قسط واحد} two {قسطان} few {# أقساط} many {# قسطًا} other {# قسط}}",
      empty: "لا خطة دفع. تُسجَّل الرسوم على الفوليو كما يقيّدها قسم المالية.",
      addPlan: "إضافة خطة دفع",
      addNeedsDeparture:
        "تحتاج خطة الدفع إلى تاريخ مغادرة. عدّل الحجز لتحدد تاريخًا.",
      addTitle: "إضافة خطة دفع",
      addSummary:
        "قسّم الرسوم إلى أقساط. يُسجَّل كل قسط على الفوليو في يوم استحقاقه.",
      save: "حفظ الخطة",
      alreadyPlanned: "لهذا الحجز خطة دفع بالفعل.",
      readFailed: "تعذّرت قراءة خطة الدفع. أغلق الحجز ثم افتحه من جديد.",
      folioLine: "القسط {number} من {count}",
      revise: {
        action: "مراجعة الخطة",
        title: "تعديل خطة الدفع",
        lead: "الأقساط التي قُيّدت على الحساب تبقى كما هي. الأقساط التي لم تُقيَّد بعد أدناه، وسيُستبدل بها ما تحدده هنا.",
        charged: "قُيّد على الحساب",
        notCharged: "لم يُقيَّد بعد",
        allCharged: "قُيّدت كل الأقساط. أضف أقساطًا لجدولة المزيد.",
        reason: "لماذا تتغير الخطة؟",
        reasonHint: "يُحفظ في سجل التدقيق من عدّل خطة الدفع ولماذا.",
        newTotal: "الإجمالي الجديد {sum} (كان {was})",
        hint: "أدخل لكل قسط مبلغًا وتاريخ استحقاق، مع سبب",
        submit: "حفظ التعديل",
        submitting: "جارٍ الحفظ…",
        removeRow: "إزالة القسط {number}",
        reasonInvalid: "اكتب سببًا من ٣ إلى ٢٠٠٠ حرف.",
        notAllowed: "لم يعد تعديل خطة هذا الحجز ممكنًا، فقد يكون الحجز انتهى.",
        departureNotice:
          "لهذا الحجز خطة دفع. تُسحب الأقساط المستحقة بعد تاريخ المغادرة الجديد عند المغادرة، فراجع الخطة بعد الحفظ.",
        departureReview: "فتح خطة الدفع",
      },
    },
    particulars: {
      title: "البيانات الشخصية",
      hint: "اختياري. لا يراها لاحقًا إلا الموظفون الذين يسمح لهم دورهم بقراءة البيانات الشخصية للضيوف.",
      show: "إضافة بيانات شخصية",
      dateOfBirth: "تاريخ الميلاد",
      institution: "الجامعة أو المدرسة",
      studyYear: "السنة الدراسية",
      guardianName: "وليّ الأمر",
      guardianPhone: "هاتف وليّ الأمر",
      guardianEmail: "البريد الإلكتروني لوليّ الأمر",
      guardianAlerts: "إبلاغ وليّ الأمر",
      guardianAlertsHint:
        "يُراسَل وليّ الأمر بالبريد الإلكتروني أو الرسائل النصية عند تأخر قسط، أو عند الموافقة على إجازة أو رفضها، أو عند غياب ليلة دون إجازة.",
      guardianAlertsOff: "التنبيهات متوقفة",
      guardianAlertsOn: "التنبيهات مفعّلة",
      guardianAlertsTurnOff: "إيقاف",
      guardianAlertsTurnOn: "تفعيل",
      guardianAlertsFailed:
        "تعذّر التغيير. قد لا يكون مسموحًا لك بتغيير هذه البيانات؛ لم يُحفظ شيء.",
      emergencyName: "جهة الاتصال في الطوارئ",
      emergencyPhone: "هاتف الطوارئ",
      nationality: "الجنسية",
      nationalityPlaceholder: "اختر دولة",
      documentType: "وثيقة الهوية",
      documentTypes: {
        tc_kimlik: "الهوية التركية (T.C. kimlik)",
        passport: "جواز سفر",
        residence_permit: "إقامة",
        other: "أخرى",
      },
      documentNumber: "رقم الوثيقة",
      documentProblems: {
        tcKimlik:
          "رقم الهوية التركية مكوّن من 11 رقمًا ويجب أن يتطابق رقماه الأخيران مع الفحص.",
        other: "رقم الوثيقة من {min} إلى {max} حرفًا ورقمًا.",
        type: "اختر نوع الوثيقة التي يخصها الرقم.",
      },
      documentShow: "إظهار",
      documentHide: "إخفاء",
      documentRecorded: "سُجّل إظهار الرقم في سجل التدقيق.",
      documentRevealFailed: "تعذّر إظهار الرقم الآن. حاول مرة أخرى.",
      invalid:
        "لا يمكن تسجيل إحدى البيانات الشخصية كما كُتبت: تاريخ ميلاد من عام 1900 وليس في المستقبل، وسنة دراسية من 1 إلى 8، وأسماء من حرفين على الأقل، ورقم وثيقة يوافق نوعها.",
      unavailable: "تعذّرت قراءة البيانات الشخصية الآن. افتح الحجز مرة أخرى.",
    },
    portalInvite: {
      title: "بوابة الضيف",
      hint: "امنح الضيف حسابه الخاص ليرى غرفته ورصيده من هاتفه.",
      invite: "ادعُه إلى البوابة",
      waiting: "تمت الدعوة. الرابط صالح حتى {date}.",
      waitingNote: "يُعرض الرابط عند إنشائه فقط. أنشئ رابطًا جديدًا إن ضاع.",
      newLink: "أنشئ رابطًا جديدًا",
      newLinkNote: "يتوقف الرابط السابق عن العمل.",
      withdraw: "اسحب الرابط",
      withdrawn: "تم سحب الرابط.",
      expired: "انتهت صلاحية الرابط في {date}.",
      connected: "تم الربط في {date}. يرى الضيف إقامته على البوابة.",
      linkLabel: "الرابط المراد تسليمه",
      copy: "انسخ الرابط",
      copied: "تم النسخ",
      copyFailed: "تعذّر نسخ الرابط. حدّده وانسخه يدويًا.",
      qrLabel: "رمز QR للرابط. يُمسح بالهاتف.",
      qrHint: "اعرض هذا أو شارك الرابط. لا يُرسل شيء من هنا.",
      emailBeingSent: "يجري إرسال الرابط أيضًا إلى {email} بالبريد الإلكتروني.",
      emailFailed:
        "تعذّر إدراج الرسالة في قائمة الإرسال. سلّم الضيف الرابط أو رمز QR بنفسك.",
      noEmailOnFile:
        "لا يوجد بريد إلكتروني مسجّل لهذا الضيف، لذلك لم تُرسل أي رسالة.",
      expiresNote: "صالح حتى {date}، لمرة واحدة.",
      replaced: "لم يعد الرابط السابق يعمل.",
      portalOff: "البوابة معطّلة لهذا السكن، فلا شيء يُدعى إليه.",
      unavailable: "تعذّرت قراءة دعوة البوابة. أعد فتح الحجز.",
      failed: "تعذّر إنشاء الرابط. حاول مرة أخرى.",
      addressMissing:
        "لا يعرف مكان العمل عنوان البوابة، لذا لا يمكن إنشاء رابط. أبلغ المسؤول.",
      notAllowed: "دورك لا يسمح بدعوة الأشخاص إلى البوابة.",
      alreadyConnected: "هذا الشخص مرتبط بالفعل.",
      nothingToWithdraw:
        "لم يكن هناك رابط صالح للسحب. كانت الصفحة قديمة وقد حُدّثت.",
    },
    bookingPeriodInvalid:
      "هذه التواريخ ليست مدة صالحة. يغطي الحجز ليلة واحدة على الأقل ولا يبدأ قبل اليوم.",
    guestRequired: "أدخل اسم الضيف.",
    guestEmailInvalid:
      "أدخل بريدًا إلكترونيًا صالحًا مثل name@example.com، أو اتركه فارغًا.",
    bookingGuestInvalid: "تحقق من اسم الضيف وبريده الإلكتروني وهاتفه.",
    bookingArrivalInvalid: "أدخل الوصول المتوقع كوقت من اليوم.",
    expectedArrival: "الوصول المتوقع",
    expectedAt: "المتوقع {time}",
    expectedArrivalHint:
      "اختياري. الوقت الذي يتوقع الضيف الوصول فيه، بتوقيت المنشأة.",
    expectedArrivalNone: "لا يوجد وقت متوقع",
    expectedNoTime: "لم يُذكر وقت",
    expectedArrivalPassed: "تجاوز وقت الوصول المتوقع",
    bookingPriceChanged:
      "تغيّر سعر هذه الوحدة أثناء الحجز. راجع السعر الجديد ثم أعد أخذ الحجز.",
    bookingRefused: "لا يمكن إنشاء هذا الحجز.",
    changeBooking: "تعديل الحجز",
    changeBookingSummary:
      "انقله إلى ليالٍ أخرى أو إلى وحدة أخرى. يبقى سعره كما هو ما لم تكن الوحدة من نوع آخر.",
    changeBookingChecking: "جارٍ التحقق من تلك الليالي…",
    changeBookingLoadFailed:
      "تعذّر التحقق من تلك الليالي. اختر التواريخ مرة أخرى.",
    changeBookingUnitFree: "متاحة لهذه الليالي",
    changeBookingUnitBooked: "محجوزة لهذه الليالي · {reference}",
    changeBookingUnitOccupied: "يوجد ضيف مقيم في هذه الليالي",
    changeBookingUnitNotTaking: "لا تستقبل حجوزات حاليًا",
    changeBookingCurrentNotTaking:
      "هذه الوحدة خارج الخدمة أو تُؤجَّر بالسرير. يمكن تغيير تواريخ الحجز هنا، أو نقله إلى وحدة أخرى.",
    changeBookingBlockedBooked:
      "الحجز {reference} يشغل بعض تلك الليالي. لتبديل حجزين، انقل أحدهما إلى وحدة متاحة أولًا.",
    changeBookingBlockedOccupied:
      "هناك ضيف يقيم في هذه الوحدة خلال بعض تلك الليالي.",
    changeBookingBeforeToday: "يجب أن يكون الوصول اليوم أو بعده.",
    changeBookingLate:
      "كان موعد وصول هذا الحجز في {date} ولم يصل الضيف. سجّله كعدم حضور أو اختر تواريخ جديدة.",
    changeBookingPriceKept: "{price} لليلة، كما في الحجز",
    changeBookingPriceChanges: "{from} ← {to} لليلة",
    changeBookingPriceNone: "لا يوجد سعر لـ{type}: سيبقى الحجز بلا سعر.",
    changeBookingAlreadyUnpriced:
      "لا سعر مُحدَّد لـ{type}؛ هذا الحجز بلا سعر أصلًا.",
    changeBookingNote: "ملاحظة (اختيارية)",
    changeBookingNoteHint: "تُحفظ في سجل تعديلات الحجز وسجل التدقيق.",
    saveChange: "حفظ التعديل",
    keepAsItWas: "إبقاؤه كما كان",
    changeBookingChanged: "عدّل أحدهم هذا الحجز قبل لحظات. يظهر الآن كما هو.",
    changeBookingNotInService: "لا يمكن لهذه الوحدة استقبال هذا الحجز الآن.",
    changeBookingNoteInvalid: "يجب أن تتراوح الملاحظة بين 3 و500 حرف.",
    changeBookingNothing: "التواريخ والوحدة كما هي: لا يوجد ما يُعدَّل.",
    changeBookingHintUnit: "اختر وحدة متاحة للمتابعة",
    changeBookingWhichUnit: "أي وحدة؟",
    changeBookingRefused: "لا يمكن تعديل هذا الحجز.",
    changeDeparture: "تغيير موعد المغادرة",
    changeDepartureSummary:
      "مدّد الإقامة أو قصّرها. تُحتسب ليالي الضيف الإضافية بسعر الحجز نفسه؛ والمغادرة اليوم تسجيل مغادرة.",
    changeDepartureOverdue:
      "تجاوز هذا الضيف موعد {date} بـ{count, plural, one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}. عُبّئ الغد كيوم مغادرته الآن؛ غيّره إن كان سيبقى أطول. تُحتسب الليالي منذ ذلك الحين بسعر الحجز عند الإغلاق أو عند المغادرة.",
    extendUnpricedWarning:
      "هذا الحجز بلا سعر، لذا لن تُحتسب الليالي التي يضيفها التمديد.",
    changeDepartureLonger:
      "{count, plural, one {ليلة إضافية واحدة} two {ليلتان إضافيتان} few {# ليالٍ إضافية} many {# ليلة إضافية} other {# ليلة إضافية}} بسعر {price} لكل ليلة",
    changeDepartureLongerUnpriced:
      "{count, plural, one {ليلة إضافية واحدة} two {ليلتان إضافيتان} few {# ليالٍ إضافية} many {# ليلة إضافية} other {# ليلة إضافية}} دون رسوم: أُخذ الحجز بلا سعر",
    changeDepartureLongerResident:
      "{count, plural, one {ليلة إضافية واحدة} two {ليلتان إضافيتان} few {# ليالٍ إضافية} many {# ليلة إضافية} other {# ليلة إضافية}}؛ يقيّد قسم المالية إيجار المقيم، لا بسعر الليلة",
    changeDepartureShorter:
      "{count, plural, one {ليلة واحدة أقل} two {ليلتان أقل} few {# ليالٍ أقل} many {# ليلة أقل} other {# ليلة أقل}}",
    changeDepartureOpen: "لا موعد مغادرة: تبقى الإقامة مفتوحة.",
    changeDepartureStayTitle: "الإقامة",
    changeDepartureNewTitle: "موعد المغادرة الجديد",
    changeDepartureCurrent: "موعد المغادرة الحالي",
    changeDepartureChange: "التغيير",
    changeDepartureRulerHint: "اليوم هو {today}. موعد المغادرة الحالي {date}.",
    changeDepartureRulerLabel: "الإقامة من {from} إلى {to}",
    changeDepartureTodayMark: "اليوم",
    changeDepartureHintDate: "اختر موعد المغادرة الجديد للمتابعة",
    changeDepartureNeedsEnd:
      "تحتاج إقامة الضيف إلى موعد مغادرة؛ الإقامة المفتوحة للمقيم وحده.",
    changeDepartureBlocked:
      "الحجز {reference} يشغل بعض تلك الليالي. انقل الضيف أو ذلك الحجز أولًا.",
    changeDepartureNothing: "هذا هو موعد المغادرة بالفعل.",
    changeDepartureRefused: "لا يمكن تعديل هذه الإقامة.",
    saveDeparture: "حفظ موعد المغادرة",
    extendStay: "تمديد",
    moveGuest: "نقل الضيف",
    moveResident: "نقل المقيم",
    moveGuestSummary:
      "انقله إلى غرفة أخرى بدءًا من الليلة. تنتقل معه الإقامة وحسابها وسعرها؛ وتُعلَّم الغرفة التي غادرها للتنظيف.",
    moveGuestReason: "السبب",
    moveReason: {
      fault: "في الغرفة عطل",
      upgrade: "ترقية",
      guest_request: "طلب الضيف",
      other: "سبب آخر",
    },
    moveGuestUnitNotReady: "غير جاهزة",
    moveGuestPriceKept: "{price} لليلة، كما في الحجز: النقل لا يغيّر السعر",
    moveGuestUnpriced: "الحجز بلا سعر؛ والنقل لا يغيّر ذلك.",
    moveGuestNoteRequired: "لسبب آخر، اذكره في الملاحظة.",
    moveGuestNotReady: "هذه الغرفة ليست جاهزة بعد. اختر غيرها أو نظّفها أولًا.",
    moveGuestRefused: "لا يمكن نقل هذا الضيف.",
    unitChipFree: "متاحة",
    unitChipBooked: "محجوزة · {reference}",
    unitChipOccupied: "مشغولة",
    unitChipGender:
      "{admits, select, female {للنساء فقط} other {للرجال فقط}} · لا تناسب هذا الضيف",
    moveGuestWhichUnit: "إلى أي غرفة سينتقل؟",
    moveGuestWhy: "لماذا ينتقل؟",
    unitSearch: "ابحث برقم الوحدة أو نوعها",
    unitMore:
      "{count, plural, one {وحدة أخرى} other {# وحدات أخرى}}. اكتب للعثور عليها.",
    unitNoMatches: "لا توجد وحدة مطابقة.",
    moveGuestNotePlaceholder: "أي شيء يجب أن تعرفه الوردية التالية",
    moveGuestHintUnit: "اختر غرفة للمتابعة",
    moveGuestHintReason: "اذكر السبب للمتابعة",
    moveGuestBlockedBooked:
      "لدى {guest} حجز في هذه الغرفة من {from} إلى {to} (الحجز {reference}). اختر غرفة أخرى، أو غيّر ذلك الحجز أولًا.",
    moveGuestSomeone: "ضيف آخر",
    moveGuestHintTaken: "اختر غرفة شاغرة للمتابعة",
    moveGuestHintNotReady: "اختر غرفة جاهزة، أو نظّف هذه الغرفة أولًا",
    moveGuestShowTaken: "إظهار الغرف المشغولة ({count})",
    moveGuestHideTaken: "إخفاء الغرف المشغولة",
    moveGuestRoomFact: "الغرفة {room}",
    moveGuestHintNote: "اكتب ملاحظة للمتابعة",
    folios: "الحسابات",
    foliosAt: "الحسابات في",
    noFoliosTitle: "لا توجد حسابات بعد",
    noFoliosDescription:
      "لم يُفتح أي حساب في هذه المنشأة. يُفتح الحساب عند تسجيل دخول ضيف.",
    folioStatus: { open: "مفتوح", closed: "مغلق" },
    folioLines: "بنود الحساب",
    balance: "الرصيد",
    amount: "المبلغ",
    description: "الوصف",
    posted: "تاريخ القيد",
    noLines: "لم يُقيَّد شيء على هذا الحساب بعد.",
    addCharge: "إضافة رسم",
    post: "قيد",
    posting: "جارٍ القيد…",
    chargeRefused: "تعذّر قيد هذا الرسم.",
    addPayment: "تسجيل دفعة",
    paymentMethod: "طريقة الدفع",
    paymentMethods: {
      cash: "نقداً",
      card: "بطاقة ائتمان",
      bank_transfer: "تحويل بنكي",
      deposit: "مبلغ التأمين",
      other: "أخرى",
    },
    reverse: "عكس القيد",
    reversing: "جارٍ العكس…",
    reversed: "معكوس",
    roomNightLine: "ليلة إقامة · {date}",
    reverseReason: "السبب",
    closeFolio: "إغلاق الحساب",
    closing: "جارٍ الإغلاق…",
    folioInHouseNote:
      "الضيف ما زال في المنشأة، لذا يبقى الحساب مفتوحًا: تُحتسب عليه لياليه المتبقية. يمكن إغلاقه بعد المغادرة.",
    folioInHouseNoteResident:
      "المقيم ما زال في المنشأة، لذا يبقى الحساب مفتوحًا. لا يُحاسب بالليلة: تُسجَّل أقساطه هنا في موعد استحقاق كل منها، مع أي رسوم تُضاف. يمكن إغلاقه بعد المغادرة.",
    folioClosedNote:
      "هذا الحساب مغلق. تبقى بنوده كما هي، ولا يمكن قيد أي شيء جديد عليه.",
    billing: {
      catalogue: {
        title: "إضافة رسم من الكتالوج",
        item: "البند",
        custom: "شيء آخر (اكتبه)",
        description: "سبب الرسم",
        amount: "المبلغ",
        tax: "الضريبة",
        noTax: "بلا ضريبة",
        previewInclusive: "الإجمالي {total}، منه {tax} ضريبة.",
        previewExclusive: "{net} زائد {tax} ضريبة يساوي {total}.",
        inclusiveRate: "{rate, number}٪ شاملة",
        exclusiveRate: "{rate, number}٪ تُضاف",
        refused: "لم يُسجَّل الرسم.",
        submit: "تسجيل الرسم",
        submitting: "جارٍ التسجيل…",
      },
      adjust: {
        title: "خصم أو رصيد",
        kind: "النوع",
        discount: "خصم",
        credit: "رصيد",
        amount: "المبلغ",
        reason: "السبب",
        reasonHint: "يُحفظ مع القيد. ٣ أحرف على الأقل.",
        appliesTo: "ينطبق على",
        wholeBill: "الفاتورة كاملة",
        refused: "لم يُسجَّل التعديل.",
        submit: "تسجيل التعديل",
        submitting: "جارٍ التسجيل…",
      },
      refund: {
        title: "استرداد دفعة",
        amount: "المبلغ",
        upTo: "يمكن استرداد {amount} كحدٍّ أقصى.",
        method: "طريقة الإرجاع",
        reason: "السبب",
        refused: "لم يُسجَّل الاسترداد.",
        submit: "تسجيل الاسترداد",
        submitting: "جارٍ التسجيل…",
      },
      split: {
        title: "تقسيم الفاتورة",
        heading: "فتح فاتورة ثانية",
        label: "اسم الفاتورة",
        party: "تُحرَّر باسم",
        taxId: "الرقم الضريبي (اختياري)",
        taxIdHint: "يُطبع على إيصالها.",
        refused: "لم تُفتح الفاتورة الثانية.",
        submit: "فتح الفاتورة",
        submitting: "جارٍ الفتح…",
      },
      transfer: {
        title: "نقل رسم",
        charge: "الرسم المراد نقله",
        target: "نقله إلى",
        reason: "السبب",
        refused: "لم يُنقل الرسم.",
        submit: "نقل الرسم",
        submitting: "جارٍ النقل…",
      },
      undoTransfer: {
        title: "التراجع عن النقل",
        refused: "لم يُتراجع عن النقل.",
        submit: "التراجع عن النقل",
        submitting: "جارٍ التراجع…",
      },
      switcher: {
        label: "فواتير هذه الإقامة",
        primary: "الفاتورة الرئيسية",
      },
      lineTypes: {
        tax: "ضريبة",
        discount: "خصم",
        credit: "رصيد",
        refund: "استرداد",
        transfer_out: "نُقل إلى فاتورة أخرى",
        transfer_in: "نُقل إلى هنا",
        reversal: "قيد عكسي",
      },
      receipt: {
        open: "الإيصال",
        title: "إيصال",
        number: "رقم",
        billedTo: "صادر باسم",
        issued: "تاريخ الإصدار",
        room: "الغرفة",
        charges: "الرسوم",
        tax: "الضريبة",
        discounts: "الخصومات والأرصدة",
        paid: "المدفوع",
        refunded: "المسترد",
        balance: "الرصيد",
        print: "طباعة",
      },
      deposit: {
        title: "مبلغ التأمين",
        note: "يُحتجز تحسبًا للتلف. لا يُعدّ دفعًا للإقامة حتى يُطبَّق على الفاتورة.",
        held: "{amount} محتجز",
        none: "لم يُؤخذ أي مبلغ تأمين.",
        event: "ما الذي حدث",
        record: "تسجيل حركة تأمين",
        method: "الطريقة",
        reason: "السبب",
        deductionHint: "الخصم من التأمين يحتاج إلى سبب، مثل التلف الذي يغطيه.",
        refused: "لم تُسجَّل الحركة.",
        submit: "تسجيل",
        submitting: "جارٍ التسجيل…",
        types: {
          captured: "مأخوذ",
          deducted: "مخصوم",
          refunded: "مُعاد",
          applied_to_folio: "مطبَّق على الفاتورة",
        },
      },
      shift: {
        title: "وردية الصندوق",
        intro:
          "عُدّ النقد في الدرج في بداية الوردية ونهايتها. يُسجَّل الفرق ولا يُمحى.",
        note: "ملاحظة",
        openSince: "مفتوحة منذ {time}",
        expectedNow: "يجب أن يكون في الدرج {amount}",
        expectedHint: "يجب أن يحتوي الدرج على {amount}.",
        close: "إغلاق الوردية",
        closeSubmit: "إغلاق الوردية",
        closing: "جارٍ الإغلاق…",
        counted: "النقد المعدود",
        noteHint: "اذكر السبب إن لم يتطابق.",
        none: "لم تُغلق أي وردية بعد.",
        open: "فتح وردية",
        openSubmit: "فتح وردية",
        opening: "جارٍ الفتح…",
        float: "النقد الافتتاحي",
        floatHint: "النقد الموجود في الدرج مسبقًا.",
        refused: "لم تُحفظ الوردية.",
        history: "الورديات المغلقة",
        closedAt: "وقت الإغلاق",
        expected: "المتوقع",
        variance: "الفرق",
      },
      config: {
        title: "الضرائب وكتالوج الرسوم",
        hint: "قواعد الضريبة التي تطبّقها هذه المنشأة والبنود التي يستطيع المكتب تحميلها بالاسم.",
        rules: "قواعد الضريبة",
        items: "كتالوج الرسوم",
        noRules: "لا توجد قواعد ضريبة بعد. تُسجَّل الرسوم بلا ضريبة.",
        noItems: "لا توجد بنود في الكتالوج بعد.",
        name: "الاسم",
        code: "الرمز",
        codeHint:
          "أحرف وأرقام وشرطة سفلية (٢–٣٢ حرفًا)، وتُحفظ بأحرف كبيرة. لا يمكن تغييره لاحقًا.",
        rate: "النسبة (٪)",
        rateHint: "حتى منزلتين عشريتين، مثل 10 أو 7.5.",
        type: "نوع الضريبة",
        appliesTo: "تنطبق على",
        category: "الفئة",
        amount: "المبلغ الافتراضي",
        off: "موقوفة",
        edit: "تعديل",
        addRule: "إضافة قاعدة ضريبة",
        editRule: "تعديل قاعدة الضريبة",
        addItem: "إضافة بند",
        editItem: "تعديل البند",
        inclusive: "شاملة في السعر",
        inclusiveHint: "السعر يتضمن هذه الضريبة أصلًا.",
        active: "قيد الاستخدام",
        activeHint: "أوقفها لإنهاء استخدامها. تبقى السطور المسجلة كما هي.",
        save: "حفظ",
        saving: "جارٍ الحفظ…",
        refused: "لم يُحفظ.",
        taxTypes: {
          vat: "ضريبة القيمة المضافة",
          accommodation_tax: "ضريبة الإقامة",
          city_tax: "ضريبة المدينة",
          other: "أخرى",
        },
        appliesToValues: {
          room: "ليالي الغرف",
          incidental: "الرسوم الإضافية",
          all: "كل شيء",
        },
        categories: {
          minibar: "الميني بار",
          laundry: "الغسيل",
          parking: "موقف السيارات",
          extra_bed: "سرير إضافي",
          key_card: "بطاقة المفتاح",
          dining: "الطعام",
          other: "أخرى",
        },
      },
      onboarding: {
        title: "قائمة الجاهزية للتشغيل",
        hint: "ما يستطيع النظام رؤيته وما اعتمده شخص قبل تشغيل هذه المنشأة.",
        progress: "اعتُمدت {done} من {total} خطوات",
        detectedYes: "موجود في النظام",
        detectedNo: "لم يُعثر على شيء بعد",
        detectedNone: "لا يحكم على هذا إلا شخص",
        signedOff: "اعتمده {who} بتاريخ {date}",
        status: "الحالة",
        blocker: "ما الذي يعيقه",
        evidence: "دليل أو ملاحظة",
        save: "حفظ الخطوة",
        saving: "جارٍ الحفظ…",
        steps: {
          org_identity: "هوية المؤسسة",
          units_configured: "الغرف والأسرّة",
          staff_and_roles: "الفريق والأدوار",
          branding: "الهوية البصرية",
          rates_and_taxes: "الأسعار والضرائب",
          business_day_cutoff: "موعد انتهاء يوم العمل",
          data_imported: "استيراد البيانات",
          integrations_tested: "اختبار التكاملات",
          go_live_approved: "اعتماد التشغيل",
        },
        stepHints: {
          org_identity: "الاسم القانوني الذي تحمله الإيصالات والفواتير.",
          units_configured: "كل غرفة أو سرير يمكن تأجيره موجود.",
          staff_and_roles: "يستطيع شخص غير المالك تسجيل الدخول بدور.",
          branding: "اللون والشعار اللذان يراهما النزلاء والفريق.",
          rates_and_taxes:
            "الأسعار الليلية وقاعدة ضريبة واحدة على الأقل محددة.",
          business_day_cutoff: "ساعة تبدّل اليوم تناسب هذا المكان.",
          data_imported: "الأشخاص والحجوزات من النظام القديم موجودون.",
          integrations_tested: "جُرّب البريد والدفع وغيرهما مرة واحدة.",
          go_live_approved: "لا يكون إلا بعد اعتماد كل الخطوات الأخرى.",
        },
        statuses: {
          not_started: "لم تبدأ",
          in_progress: "قيد التنفيذ",
          blocked: "معطّلة",
          completed: "معتمدة",
        },
        outcome: {
          refused: "لم تُحفظ الخطوة.",
          prerequisites: "يجب اعتماد كل الخطوات الأخرى قبل اعتماد التشغيل.",
          blockerRequired: "اذكر ما يعيقها في ٣ أحرف على الأقل.",
        },
      },
      invite: {
        action: "دعوة الأشخاص إلى البوابة",
        running: "جارٍ الإرسال…",
        hint: "يرسل بالبريد رابط البوابة إلى كل شخص أنشأه هذا الاستيراد.",
        done: "{invited, plural, one {أُنشئت # دعوة} other {أُنشئت # دعوات}}؛ أُرسلت {emailed} بالبريد.",
        withoutEmail:
          "{count, plural, one {شخص واحد ليس لديه} other {# أشخاص ليس لديهم}} عنوان بريد، ويجب تسليمهم الرابط بطريقة أخرى.",
        remaining: "بقي {count} للدعوة. اضغط مرة أخرى.",
        refused: "لم تُنشأ الدعوات.",
        noAddress: "عنوان البوابة غير مضبوط لمساحة العمل هذه.",
        none: "وصلنا إلى كل من أنشأهم هذا الاستيراد.",
      },
    },
    finance: {
      cancel: "إلغاء",
      reload: "إعادة التحميل",
      tabsLabel: "الحسابات المعروضة",
      tabs: {
        all: "الكل",
        owing: "عليها رصيد",
        open: "مفتوحة",
        closed: "مغلقة",
      },
      owingSummary:
        "{count, plural, zero {لا حسابات} one {حساب واحد} two {حسابان} few {# حسابات} many {# حسابًا} other {# حساب}} عليها رصيد، مجموعه {amount}",
      owingSummaryLater:
        "{count, plural, zero {لا حسابات} one {حساب واحد} two {حسابان} few {# حسابات} many {# حسابًا} other {# حساب}} عليها رصيد، مجموعه {amount}: {now} على الحسابات و{later} عن ليالٍ ستُحتسب عند المغادرة",
      showAll: "اعرض الكل",
      overdueNotice:
        "{count, plural, one {مقيم واحد فات موعد قسطه} two {مقيمان فات موعد قسطهما} few {# مقيمين فات موعد قسطهم} many {# مقيمًا فات موعد قسطهم} other {# مقيم فات موعد قسطهم}}. هذا هو المبلغ المتأخر لا ما يُستحق في المجمل.",
      overdueResident: "المقيم",
      overdueInstalments: "الأقساط",
      overdueAmount: "المتأخر",
      overdueSince: "أقدم استحقاق",
      overdueNameHidden: "الاسم غير معروض",
      overdueEmptyTitle: "لا قسط متأخر",
      overdueEmptyDescription: "لا شيء فات موعده.",
      empty: {
        owingTitle: "لا أحد مدين بشيء",
        owingDescription:
          "لا رصيد على أي حساب، ولا ليالي لم تُحتسب بعد على نزلاء الإقامة. الحسابات المسدَّدة في تبويب «الكل».",
        openTitle: "لا حسابات مفتوحة",
        openDescription: "كل حسابات هذه المنشأة مغلقة. تجدها في تبويب «الكل».",
        closedTitle: "لا حسابات مغلقة",
        closedDescription:
          "يُغلق الحساب بعد مغادرة النزيل. لم يُغلق أي حساب بعد.",
      },
      stayDates: "{from} – {to}",
      stayFrom: "من {from}",
      billedPlusPending:
        "{billed} مقيَّد + {amount} عن {count, plural, zero {لا ليالٍ} one {ليلة واحدة} two {ليلتين} few {# ليالٍ} many {# ليلة} other {# ليلة}} عند المغادرة",
      balanceNow: "الرصيد على الحساب",
      lastPosted: "آخر قيد {date}",
      nothingPosted: "لم يُقيَّد شيء بعد",
      reservationLink: "الحجز {reference}",
      charged: "المحتسب",
      paid: "المدفوع",
      stillToCharge: "لم يُحتسب بعد",
      pendingNights:
        "{count, plural, zero {لا ليالٍ} one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}} · {amount}",
      owesAtCheckOut: "المستحق عند المغادرة",
      nightsUnpriced:
        "هذا الحجز بلا سعر، لذا لا تُحتسب أي ليلة على هذا الحساب. أضف سعرًا للحجز من شاشة الحجوزات.",
      nightsUnpricedAsk:
        "هذا الحجز بلا سعر، لذا لا تُحتسب أي ليلة على هذا الحساب. اطلب من الاستقبال أو أحد المديرين إضافة سعر للحجز.",
      nightsNoneYet:
        "لم تُحتسب أي ليلة بعد. تُحتسب الليالي على هذا الحساب عند إغلاق كل يوم وعند المغادرة. لم يُغلق أي يوم في هذه المنشأة بعد.",
      nightsNoneYetSince:
        "لم تُحتسب أي ليلة بعد. تُحتسب الليالي على هذا الحساب عند إغلاق كل يوم وعند المغادرة. آخر يوم أُغلق هو {closed}.",
      nightsSoFar:
        "احتُسب {charged} حتى الآن. تُحتسب الليالي اللاحقة عند إغلاق كل يوم وعند المغادرة.",
      reversalOf: "عكس {description}",
      reversalReason: "السبب: {reason}",
      correctionsNote:
        "التصحيح لا يحذف أي بند. يبقى البند الأصلي معلَّمًا بأنه معكوس، ويُضاف بعده بند بالمبلغ المقابل.",
      chargeHint: "يمكن عكس الرسم بذكر السبب، ولا يُحذف.",
      chargeSummary: "يضيف {amount} إلى حساب {who}، {unit}.",
      chargeSummaryIncomplete: "اكتب سبب الرسم والمبلغ لترى هنا ما سيُسجَّل.",
      chargeConfirmTitle: "تسجيل هذا الرسم؟",
      chargeConfirmEffect:
        "يُضاف الرسم إلى ما على النزيل ويظهر في الحساب فورًا. يمكن عكسه بذكر السبب، ولا يُحذف.",
      postCharge: "سجّل الرسم",
      whatCharge: "إضافة الرسم",
      whatPayment: "تسجيل الدفعة",
      whatReverse: "عكس البند",
      whatClose: "إغلاق الحساب",
      refusedNext:
        "تعذّر: {what}. لم يُسجَّل شيء. ربما أُغلق الحساب أو عُكس البند من قبل شخص آخر. أعد التحميل لترى حالته الآن.",
      outcome: {
        amountFormat:
          "هذا ليس مبلغًا. اكتب أرقامًا مع فاصلة عشرية، مثل ١٬٢٥٠٫٠٠ أو ٤٥٠٫٥٠.",
        amountDecimals:
          "لمبلغ {currency} على الأكثر {digits, plural, zero {لا خانات عشرية} one {خانة عشرية واحدة} two {خانتان عشريتان} few {# خانات عشرية} many {# خانة عشرية} other {# خانة عشرية}}.",
        amountSize: "هذا المبلغ كبير جدًا.",
        amountZero: "يجب أن يكون المبلغ أكبر من صفر. لخصم مبلغ، اعكس بندًا.",
        descriptionRequired: "اذكر سبب هذا القيد.",
        descriptionTooLong: "اجعل الوصف 200 حرف أو أقل.",
        methodRequired: "اختر طريقة الدفع.",
        reasonTooShort: "اكتب سببًا من 3 أحرف على الأقل. يُحفظ مع العكس.",
        reasonTooLong: "اجعل السبب 200 حرف أو أقل.",
        overCap: "هذا أكثر من المبلغ المسموح به.",
        unavailable: "هذا البند أو قاعدة الضريبة غير متاح هنا.",
        alreadyDone: "تم ذلك من قبل.",
        hasDependents:
          "ما زالت ضريبة أو خصم أو تحويل مرتبط بهذا البند. اعكسه أولًا ثم اعكس هذا البند.",
        shiftState:
          "لا توجد وردية مفتوحة لإغلاقها، أو توجد وردية مفتوحة بالفعل.",
        labelRequired: "أعطِ الفاتورة اسمًا.",
        partyRequired: "اذكر الجهة التي تُحرَّر الفاتورة باسمها.",
        codeFormat: "استخدم الأحرف والأرقام والشرطة السفلية فقط (٢–٣٢ حرفًا).",
        nameRequired: "أعطه اسمًا.",
        kindRequired: "اختر النوع.",
      },
      paymentFor: "سجّل المبلغ المستلم من {who}، {unit}.",
      owesNow: "على هذا النزيل الآن {amount}.",
      owesNowLater:
        "على هذا النزيل الآن {amount}، بما في ذلك الليالي التي ستُحتسب عند المغادرة.",
      owesNothing:
        "لا مستحقات على هذا الحساب الآن. أي مبلغ يُسجَّل هنا يبقى رصيدًا دائنًا.",
      chooseMethod: "اختر طريقة الدفع",
      paymentNote: "مرجع أو ملاحظة (اختياري)",
      paymentNoteHint: "رقم الإيصال، إيصال البطاقة…",
      paymentDefaultDescription: "دفعة",
      paymentSummary:
        "سيُسجَّل مبلغ {amount} من {who}، {unit} (طريقة الدفع: {method}).",
      paymentSummaryIncomplete:
        "اكتب المبلغ واختر طريقة الدفع لترى ما سيُسجَّل.",
      paymentRecord:
        "هذا تسجيل لمبلغ مستلم؛ لا يُخصم شيء من أي بطاقة. تُعكس الدفعة الخاطئة بذكر السبب ولا تُحذف.",
      paymentExtra:
        "هذا أكثر من المستحق {owed} بمقدار {extra}. سجّل الزيادة رصيدًا دائنًا على الحساب.",
      reversePaymentTitle: "عكس هذه الدفعة؟",
      reverseChargeTitle: "عكس هذا الرسم؟",
      reversePaymentSummary:
        "{amount} من {who}، {unit} (طريقة الدفع: {method}).",
      reverseChargeSummary: "{description} · {amount} على حساب {who}، {unit}.",
      reversePaymentEffect:
        "تبقى الدفعة على الحساب معلَّمة بأنها معكوسة، ويُضاف بند بمبلغ {amount}: يزيد الرصيد بمقدار {amount}. لا يمكن التراجع عن هذا.",
      reverseChargeEffect:
        "يبقى الرسم على الحساب معلَّمًا بأنه معكوس، ويُضاف بند بمبلغ −{amount}: ينقص الرصيد بمقدار {amount}. لا يمكن التراجع عن هذا.",
      reverseRefundTitle: "عكس هذا الاسترداد؟",
      reverseRefundSummary:
        "{amount} مُسترد من {who}، {unit} (طريقة الدفع: {method}).",
      reverseRefundEffect:
        "يبقى الاسترداد على الحساب معلَّمًا بأنه معكوس، ويُضاف بند بمبلغ −{amount}: ينقص الرصيد بمقدار {amount}. لا يمكن التراجع عن هذا.",
      closeTitle: "إغلاق هذا الحساب؟",
      closeSummary: "{who}، {unit}.",
      closeSettled: "الرصيد صفر.",
      closeOwing: "ما زال {amount} مستحقًا، والإغلاق لا يسدّده.",
      closeCredit: "{amount} رصيد دائن يبقى على الحساب.",
      closeFinal:
        "تبقى بنوده كما هي، ولا يمكن قيد أي شيء آخر عليه، ولا يمكن إعادة فتح الحساب بعد إغلاقه.",
      paymentHintMissing: "أدخل المبلغ واختر طريقة الدفع.",
      paymentHintExtra: "ضع علامة على المربع لقبول أكثر من المستحق.",
      reverseHintMissing: "اكتب السبب في 3 أحرف على الأقل.",
      lackNote: "ليس ضمن دورك: {actions}. اطلب ذلك من زميل يشمل دوره ذلك.",
      lackAddCharge: "إضافة رسم",
      lackReverse: "عكس سطر",
      folioNotFound:
        "تعذّر فتح هذا الحساب هنا: ليس في هذه المنشأة، أو لم يعد موجودًا، أو لا يظهر لدورك. القائمة أدناه.",
      history: "السجل",
    },

    rooms: "الغرف والأسرّة",
    roomsSubtitle: "كل غرفة وسرير في هذا العقار، ومن يشغل كلًّا منها.",
    roomsSubtitleWholeRooms: "كل غرفة في هذا العقار، ومن يشغل كلًّا منها.",
    noRoomsTitle: "لا توجد غرف بعد",
    noRoomsDescription:
      "لم تتم إضافة أي غرف إلى هذا العقار بعد. استخدم 'إضافة غرف' لإنشائها دفعة واحدة.",
    addRooms: "إضافة غرف",
    addingRooms: "جارٍ الإضافة...",
    firstNumber: "رقم الغرفة الأولى",
    roomCount: "عدد الغرف",
    capacityPerRoom: "سعة الغرفة (أشخاص)",
    building: "المبنى (اختياري)",
    floor: "الطابق (اختياري)",
    buildingColumn: "المبنى",
    floorColumn: "الطابق",
    floorNumber: "الطابق {floor}",
    noFloor: "بلا طابق محدد",
    bedsTaken: "الأسرّة المشغولة {taken}/{beds}",
    sleeps: "يتّسع لـ {count}",
    tonightColumn: "الليلة",
    unitActions: "الإجراءات",
    letByTheBed: "تأجير بالسرير",
    letByTheBedHint: "يصبح كل سرير وحدة منفصلة تسمى A، B، C...",
    blockBed: "إغلاق السرير",
    blockingBed: "جارٍ الإغلاق...",
    unblockBed: "فتح السرير",
    unblockingBed: "جارٍ الفتح...",
    blockReason: "سبب الإغلاق",
    blockReasonHint: "سبب موجز (لا يقل عن 3 أحرف) لعدم توفر هذه الغرفة.",
    blockReasonHintBed: "سبب موجز (لا يقل عن 3 أحرف) لعدم توفر هذا السرير.",
    blockRoom: "إغلاق الغرفة",
    unblockRoom: "فتح الغرفة",
    manageUnit: "إبلاغ أو إغلاق",
    unblockUnit: "فتح",
    blockNotifiesNobody:
      "الإغلاق يمنع البيع فقط. وهو ليس طلب صيانة، ولا يُبلَّغ فريق الصيانة به.",
    unitStateInHouse: "{guest} في هذه الغرفة الليلة.",
    unitStateReserved: "يصل نزيل إلى هنا في {date}.",
    unitStateFree: "فارغة الليلة.",
    blockOccupied:
      "هناك شخص في هذه الغرفة، لذا لا يمكن إغلاقها. سجّل مغادرته أولًا.",
    blockInvalid: "هذا الإغلاق غير صالح. اكتب سببًا من 3 إلى 200 حرف.",
    blockRefused:
      "تم الرفض. قد لا تملك صلاحية إغلاق الغرف، أو تغيّرت الغرفة. تعرض الصفحة الآن الوضع الحالي.",
    unblockRefused: "تعذّر فتح هذه الغرفة. تعرض الصفحة الآن الوضع الحالي.",
    reportInsteadOfBlock:
      "هل هناك عطل؟ بلّغ عنه كمشكلة بدلًا من ذلك: يُبلَّغ فريق الصيانة، ويمكنك إخراج الغرفة من الخدمة في الخطوة نفسها.",
    statRooms: "الغرف",
    statBeds: "الأسرّة",
    statOccupied: "مشغولة",
    statEmpty: "أسرّة فارغة الليلة",
    statBlocked: "مغلقة",
    bedMap: "خريطة الأسرّة",
    bedList: "قائمة الأسرّة",
    freeTonight: "فارغ",
    inHouseTonight: "في الإقامة",
    reservedTonight: "محجوز",
    statReserved: "محجوز الليلة",
    nextArrivalOn: "الوصول التالي {date}",
    outOfOrderBeds: "{count, number} خارج الخدمة",
    blockedStatus: "مغلق",
    roomCalendar: {
      subtitle: "الغرف والأسرّة حسب يوم العمل.",
      previous: "الأيام السبعة السابقة",
      next: "الأيام السبعة التالية",
      today: "اليوم",
      from: "من",
      to: "إلى",
      emptyFrom: "أضف تاريخًا",
      emptyTo: "أضف تاريخًا",
      pickFrom: "اختر يوم البدء",
      pickTo: "اختر يوم الانتهاء",
      chosenDay: "التاريخ الذي اخترته",
      length: "الأيام المعروضة",
      lengthOption:
        "{days, plural, zero {# يوم} one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}",
      lengthTerm: "الفصل",
      freeRowTerm: "شاغرة طوال الشهر",
      previousTerm: "الفصل السابق",
      nextTerm: "الفصل التالي",
      termHint:
        "افتح الحجز لنقله أو تغيير موعد مغادرته. السحب يعمل حتى 30 يومًا.",
      freeRowTermHint:
        "الأماكن الشاغرة في كل ليالي الشهر: عددها في أكثر لياليه ازدحامًا. انتقل إلى 30 يومًا لرؤية الأعداد ليلةً بليلة.",
      freeAllMonth: "{month}: {n, number} من {of, number} شاغرة في كل ليلة",
      bedsPeakLabel:
        "{month}: ما يصل إلى {n, number} من {of, number} أسرّة مشغولة",
      floorFilter: "الطابق",
      allFloors: "كل الطوابق",
      floorOption: "الطابق {floor}",
      noFloor: "بلا طابق",
      noBuilding: "بلا مبنى",
      search: "ابحث بالاسم أو الغرفة",
      searchPlaceholder: "الاسم أو الغرفة",
      filters: "التصفية",
      filtersCount: "التصفية ({count})",
      filtersHint: "الطابق والنوع والحالة ومعنى العلامات",
      showRequested: "إظهار: مطلوب",
      showDeparted: "إظهار: غادر",
      collapseAll: "طيّ كل الأسرّة",
      expandAll: "إظهار كل الأسرّة",
      overlapCount:
        "{count, plural, zero {لا تداخلات} one {تداخل واحد} two {تداخلان} few {# تداخلات} many {# تداخلًا} other {# تداخل}}",
      bookedWhileBlockedCount:
        "{count, plural, zero {لا حجوزات على غرف مغلقة} one {حجز واحد على غرفة مغلقة} two {حجزان على غرف مغلقة} few {# حجوزات على غرف مغلقة} many {# حجزًا على غرف مغلقة} other {# حجز على غرف مغلقة}}",
      legend: "معنى العلامات",
      requested: "مطلوب",
      confirmed: "مؤكد",
      inHouse: "مقيم",
      overdue: "متأخر",
      departed: "غادر",
      overlap: "تداخل",
      clashes: "يتعارض مع حجز",
      bookedWhileBlocked: "محجوز وهو مغلق",
      blocked: "مغلق",
      outOfService: "خارج الخدمة",
      gridLabel: "الغرف والأسرّة حسب الليلة",
      roomColumn: "الغرفة",
      freeRow: "شاغرة تلك الليلة",
      freeRowHint:
        "الغرف التي لا يحجزها شيء في تلك الليلة. الضيف المغادر في ذلك اليوم يُعدّ قد أخلى غرفته، والضيف المتأخر يُحسب مقيمًا هذه الليلة فقط.",
      freeOn:
        "{date}: {n, plural, zero {لا شيء متاح من {of, number}} one {واحد متاح من {of, number}} two {اثنان متاحان من {of, number}} few {# متاحة من {of, number}} many {# متاحًا من {of, number}} other {# متاح من {of, number}}}",
      expand: "إظهار أسرّة {room}",
      collapse: "طيّ أسرّة {room}",
      bedsTakenLabel: "{n, number} من {of, number} أسرّة مشغولة",
      barLabel: "{guest}، {status}، من {from} إلى {to}",
      barLabelOverdue:
        "{guest}، متأخر، وصل {from}، كان موعد مغادرته {to}، ما زال في الغرفة الليلة",
      barOverdueCard: "متأخر · في الغرفة حتى الليلة (كان موعد مغادرته {to})",
      barLabelLate:
        "{guest}، {status}، لم يصل بعد: كان موعد وصوله {from}، وتغادر في {to}",
      barLabelGone:
        "{guest}، لم يصل: كان موعد وصوله {from}، وانتهت الليالي في {to}",
      barLateCard: "لم يصل · كان موعد وصوله {from}",
      barGoneCard: "لم يصل · كان موعد وصوله {from}، وانتهت الليالي",
      openBooking: "فتح هذا الحجز في صفحة الحجوزات",
      noGuestRecorded: "لا ضيف مسجّل",
      noEndDate: "بلا تاريخ انتهاء",
      refreshFailed: "تعذّر التحديث. يُعرض التقويم كما كان في {time}.",
      noRoomsTitle: "لا غرف بعد",
      noRoomsDescription: "أضف الغرف والأسرّة لتظهر هنا مقابل الأيام.",
      goToRooms: "الانتقال إلى الغرف",
      noMatchTitle: "لا غرف مطابقة",
      noMatchDescription:
        "لا شيء في هذا التقويم يطابق الطابق أو البحث أو المرشحات المختارة.",
      clearFilters: "مسح المرشحات",
      filteredNote: "مُرشَّح. أعداد المتاح والتداخل ما زالت تشمل كل الغرف.",
      nothingBooked: "لا حجوزات من {from} إلى {to}.",
      failedTitle: "تعذّر عرض تقويم الغرف",
      failedDescription: "لم يتغير شيء. حاول مرة أخرى بعد قليل.",
      retry: "حاول مرة أخرى",
      loading: "جارٍ تحميل تقويم الغرف",
      goneTitle: "لم يعد في التقويم",
      goneNote:
        "أُلغي هذا الحجز أو سُجّلت مغادرته أو خرج من هذه الفترة منذ فتحته.",
      changedNote: "تغيّر هذا الحجز منذ فتحته.",
      overlapNote:
        "حجز آخر يشغل بعض هذه الليالي في هذه الغرفة. عالج ذلك قبل وصول الضيف.",
      clashNote: "هذا الطلب يتعارض مع حجز مؤكد؛ وتأكيده على حاله سيُرفض.",
      clashStayNote:
        "هذا الطلب يتعارض مع ضيف مقيم في هذه الليالي؛ وتأكيده على حاله سيُرفض.",
      clashesStay: "يتعارض مع ضيف مقيم",
      windowFailed:
        "تعذّر فتح هذه الفترة. تُعرض الفترة السابقة كما كانت في {time}.",
      blockedNote:
        "هذه الغرفة خارج الاستخدام ({reason})، لذا سيُرفض تسجيل الوصول حتى تُحرَّر.",
      overdueNote:
        "ما زال في الغرفة: مرّ {days, plural, one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}} على موعد {date}. سجّل مغادرته من صفحة المغادرة، أو غيّر موعد المغادرة من هنا.",
      notArrivedLate:
        "لم يصل · متأخر {days, plural, one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}",
      lateNote:
        "كان موعد وصوله {date} ولم يسجّل دخوله. سجّل دخوله من صفحة الوصول، أو سجّل الحجز «عدم حضور» من صفحة الحجوزات.",
      didNotArriveNote:
        "لم يسجّل أحد دخوله في هذه الليالي، لذا لا تُحجز الغرفة. يبقى الحجز في قائمة الحجوزات حتى يُسجَّل «عدم حضور» أو يُلغى.",
      wasDueToArrive: "كان موعد وصوله",
      arrives: "الوصول",
      arrived: "وصل",
      inRoomSince: "في هذه الغرفة منذ",
      leaves: "المغادرة",
      wasDue: "كان موعد مغادرته",
      daysLate:
        "{days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}",
      left: "غادر",
      booked: "الحجز",
      nightsLabel: "الليالي",
      nightsSoFar: "الليالي حتى الليلة",
      nights:
        "{count, plural, zero {لا ليالٍ} one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلةً} other {# ليلة}}",
      stayType: "نوع الحجز",
      reservationCode: "الحجز",
      roomStatus: "حالة الغرفة",
      roomReadiness: {
        ready: "جاهزة",
        awaiting_inspection: "نظيفة، تنتظر الفحص",
        dirty: "متسخة",
        occupied: "فيها ضيف",
      },
      guest: "ضيف",
      resident: "مقيم",
      balance: "الرصيد",
      balanceAsOfCharge: "الرصيد حتى آخر رسم",
      laterNightsPost:
        "تُرحَّل الليالي اللاحقة عند إغلاق اليوم أو عند المغادرة.",
      laterNightsPostResident:
        "لا يُحاسب بالليلة: تُسجَّل الأقساط في موعد استحقاق كل منها، مع أي رسوم تُضاف.",
      folioClosed: "الفوليو مغلق",
      open: {
        arrivals: "فتح في الوصول",
        departures: "فتح في المغادرة",
        reservations: "فتح في الحجوزات",
      },
      barWord: {
        overlap: "تداخل",
        bookedWhileBlocked: "مغلق",
        clashes: "تعارض",
      },
      typeFilter: "نوع الغرفة",
      allTypes: "كل الأنواع",
      stateFilter: "حالة الغرفة",
      allStates: "كل الحالات",
      unitState: {
        available: "متاحة",
        occupied: "مشغولة",
        blocked: "مغلقة",
        out_of_service: "خارج الخدمة",
      },
      moveHint:
        "اسحب حجزًا إلى غرفة أو يوم آخر لنقله، أو اسحب طرفه لتغيير موعد المغادرة.",
      moveHintTouch: "المس حجزًا ثم اضغط «نقل…» لتغيير غرفته أو تواريخه.",
      dragHint: "اسحبه لنقله، أو استخدم «نقل…» في تفاصيله.",
      dragHintTouch: "المسه لفتحه، ثم استخدم «نقل…» في تفاصيله.",
      resizeHint: "اسحب لتغيير موعد المغادرة",
      dropBlocked: "لا يمكن نقله إلى هنا",
      bookHint: "اسحب عبر الليالي الشاغرة لحجزها.",
      moveAndBookHint:
        "اسحب حجزًا لنقله أو طرفه لتغيير موعد المغادرة، أو اسحب عبر الليالي الشاغرة لحجزها.",
      quickDeparture: "المغادرة {to} (كانت {from}) · {nights} إجمالًا",
      quickMore: "خيارات أخرى",
      quickSave: "حفظ",
      moveAction: "نقل…",
      moveBooking: "نقل الحجز",
      moveBookingSummary:
        "تحقّق من وجهته قبل حفظ أي شيء. يبقى سعره كما هو ما لم تكن الغرفة من نوع آخر.",
      confirmMove: "نقل الحجز",
      moveFrom: "من",
      moveTo: "إلى",
      cannotMoveTitle: "لا يمكن نقل هذا",
      moveConflict: {
        past: "يجب أن يكون الوصول اليوم أو بعده.",
        notSellable: "{unit} تُؤجَّر بالسرير: اختر أحد أسرّتها.",
        blocked: "{unit} مغلقة في بعض هذه الليالي.",
        outOfService: "{unit} خارج الخدمة في بعض هذه الليالي.",
        booked:
          "لدى {guest} حجز في بعض هذه الليالي ({from} إلى {to}). اختر غرفة أخرى أو تواريخ أخرى.",
        occupied:
          "{guest} يقيم في تلك الغرفة ({from} إلى {to}). اختر غرفة أخرى.",
        leavesToday: "المغادرة اليوم هي تسجيل مغادرة. اختر الغد أو ما بعده.",
        ended: "لا يمكن نقل إقامة انتهت.",
        noBooking: "لا يمكن نقل إقامة بلا حجز من هنا.",
      },
    },

    todayLayouts: todayLayoutsMessages.ar,
    imports: importsMessages.ar,
    inventory: inventoryMessages.ar,
    procurement: procurementMessages.ar,
    portalDesk: portalDeskMessages.ar,
    brandingPresentation: brandingPresentationMessages.ar,
    featureConfig: featureConfigMessages.ar,
    storefront: storefrontMessages.ar,
    palette: paletteMessages.ar,
    guests: guestsMessages.ar,
    crm: crmMessages.ar,
    distributionScreen: distributionMessages.ar,
    payments: paymentsMessages.ar,
    loyalty: loyaltyMessages.ar,
    resources: resourcesMessages.ar,
    analyticsCrossModule: crossModuleMessages.ar,
    tasks: tasksMessages.ar,
    hrProduction: hrProductionMessages.ar,
    compliance: complianceMessages.ar,
    foodAndBeverage: foodAndBeverageMessages.ar,
    dashboard: {
      greetingMorning: "صباح الخير،",
      greetingAfternoon: "طاب يومك،",
      greetingEvening: "مساء الخير،",
      updated: "حُدِّث {time}",
      stale: "تعذّر التحديث · بيانات {time}",
      workingDayStill:
        "التاريخ على الساعة {date}؛ ينتقل المرفق إلى اليوم الجديد في {time}.",
      newBooking: "حجز جديد",
      attentionTitle: "يحتاج إلى انتباه",
      nothingNeedsAttention: "لا شيء يحتاج إلى انتباه.",
      attentionIncomplete:
        "تعذّرت قراءة بعض الأقسام؛ قد تكون هذه القائمة ناقصة.",
      attentionMore:
        "{count, plural, zero {# أخرى} one {واحدة أخرى} two {اثنتان أخريان} few {# أخرى} many {# أخرى} other {# أخرى}}",
      notReady: "الغرفة غير جاهزة",
      notReadyDetail: "وصول اليوم؛ الغرفة ليست جاهزة بعد.",
      notReadyDirty: "وصول اليوم؛ لم تُنظَّف الغرفة بعد.",
      notReadyAwaitingInspection: "وصول اليوم؛ الغرفة نظيفة وتنتظر الفحص.",
      notReadyOccupied: "وصول اليوم؛ ما زال أحدهم في الغرفة.",
      notReadyOutOfService: "وصول اليوم؛ الغرفة محجوبة أو خارج الخدمة.",
      blocked: "لا يمكن تسجيل الدخول",
      blockerNotConfirmed: "الحجز غير مؤكد بعد.",
      blockerUnitBlocked: "الوحدة محجوبة.",
      blockerUnitOutOfService: "الوحدة خارج الخدمة.",
      blockerUnitOccupied: "ما زال أحدهم في الوحدة.",
      overdue: "مغادرة متأخرة",
      overdueDetail:
        "متأخر {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}} · كان موعد مغادرته {date}.",
      overdueLabel:
        "متأخر · {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}",
      leavesOwing: "يغادر برصيد",
      leavesOwingDetail: "يغادر اليوم · الرصيد {balance}",
      outOfService: "خارج الخدمة",
      outOfServiceDetail: "غير معروضة للبيع.",
      openArrivals: "افتح الوصول",
      openDepartures: "افتح المغادرة",
      openFolio: "افتح الفاتورة",
      openBoard: "افتح اللوحة",
      openRooms: "افتح الغرف",
      urgentRepair: "إصلاح عاجل",
      dueBack: "تأخّرت العودة",
      dueBackDetail: "كان موعد العودة {date}.",
      requestReference: "MT-{number}",
      openMaintenance: "افتح الصيانة",
      daysWaiting: "أيام لم تُغلق",
      daysWaitingCount:
        "{count, plural, zero {لا أيام} one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}} بانتظار الإغلاق",
      daysWaitingDetail: "أقدمها {date}. تُحتسب ليالي اليوم عند إغلاقه.",
      openCloseDay: "افتح إغلاق اليوم",
      maintenanceTitle: "الصيانة",
      openRequests: "الطلبات المفتوحة",
      statusNew: "جديد",
      statusInProgress: "قيد التنفيذ",
      statusWaitingForParts: "بانتظار قطع الغيار",
      roomsOutOfOrder: "قيد الصيانة",
      arrivals: "الوصول",
      checkedIn: "تم تسجيل الدخول",
      departures: "المغادرة",
      checkedOut: "تم تسجيل الخروج",
      leaveOverdue:
        "{count, plural, one {مغادرة واحدة متأخرة منذ {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}} two {مغادرتان متأخرتان، الأطول منذ {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}} few {# مغادرات متأخرة، الأطول منذ {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}} many {# مغادرة متأخرة، الأطول منذ {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}} other {# مغادرة متأخرة، الأطول منذ {days, plural, zero {# يوم} one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}}}}",
      occupancy: "الإشغال",
      inHouseOf: "المقيمون · {count} من {of}",
      expectedTonight: "المتوقع الليلة {count} من {of} غرفة متاحة ({value})",
      tonightOverdue:
        "يُحتسب {count, plural, zero {لا ضيف متأخر} one {ضيف متأخر واحد} two {ضيفان متأخران} few {# ضيوف متأخرين} many {# ضيفًا متأخرًا} other {# ضيف متأخر}} مقيمًا حتى تسجيل خروجه.",
      ofSeparator: "من",
      noUnits: "لا وحدات للتأجير",
      roomsReadyForArrivals: "غرف جاهزة للقادمين",
      roomsNotReadyYet:
        "{count, plural, zero {كل الغرف جاهزة} one {غرفة واحدة غير جاهزة} two {غرفتان غير جاهزتين} few {# غرف غير جاهزة} many {# غرفة غير جاهزة} other {# غرفة غير جاهزة}}",
      toClean: "للتنظيف",
      waitingOnGuestsCount:
        "{count, plural, zero {لا غرف تنتظر نزلاء} one {غرفة أخرى تنتظر نزيلًا} two {غرفتان أخريان تنتظران نزيلين} few {# غرف أخرى تنتظر نزلاء} many {# غرفة أخرى تنتظر نزلاء} other {# غرفة أخرى تنتظر نزلاء}}",
      waitingOnGuests: "بانتظار مغادرة النزيل",
      awaitingInspection: "بانتظار الفحص",
      readyRooms: "غرف جاهزة",
      arrivalsWaiting: "قادمون بانتظار غرفة",
      arrivalRooms: "غرف الوصول",
      owedOnDepartures: "مستحق على المغادرين والمتأخرين",
      guests:
        "{count, plural, zero {لا ضيوف} one {ضيف واحد} two {ضيفان} few {# ضيوف} many {# ضيفًا} other {# ضيف}}",
      openFolios: "فواتير مفتوحة",
      openFoliosOwed: "المستحق {amount}",
      openFoliosOwedLater: "المستحق {amount}، منه {later} عند المغادرة",
      openFoliosOwedNothing: "لا مستحقات",
      overdueOwing: "متأخرون برصيد",
      movements: "حركة اليوم",
      tabArrivals: "الوصول · {count}",
      tabDepartures: "المغادرة · {count}",
      stateReady: "جاهزة",
      stateNotReady: "غير جاهزة",
      stateBlocked: "لا يمكن تسجيل الدخول",
      nights:
        "{count, plural, zero {لا ليالٍ} one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}",
      openEnded: "مفتوحة المدة",
      leavesToday: "اليوم",
      allArrivals:
        "{count, plural, one {افتح الوصول} other {كل حالات الوصول (#)}}",
      allDepartures:
        "{count, plural, one {افتح المغادرة} other {كل حالات المغادرة (#)}}",
      noArrivalsTitle: "لا أحد يصل اليوم",
      noArrivalsDescription: "الحجوزات القادمة والجديدة في شاشة الحجوزات.",
      noDeparturesTitle: "لا أحد يغادر اليوم",
      noDeparturesDescription: "جميع المقيمين في شاشة المغادرة.",
      openReservations: "افتح الحجوزات",
      cleanFirst: "نظّف هذه أولًا",
      roomCount:
        "{count, plural, zero {لا غرف} one {غرفة واحدة} two {غرفتان} few {# غرف} many {# غرفة} other {# غرفة}}",
      priorityArrival: "وصول اليوم",
      priorityInspect: "وصول · فحص",
      priorityLeaving: "تُخلى اليوم",
      priorityQueue: "في الدور",
      floor: "الطابق {floor}",
      noFloor: "بلا طابق",
      nothingToClean: "لا غرفة تحتاج إلى تنظيف.",
      rooms: "الغرف",
      ready: "جاهزة",
      awaiting: "نظيفة، بانتظار الفحص",
      dirty: "متسخة",
      roomsByFloor: "الغرف الجاهزة حسب الطابق",
      roomsEmptyOnly: "المتسخة وبانتظار الفحص تُحتسب من الغرف الشاغرة فقط.",
      floorReady: "{count} من {of}",
      owing: "يغادرون برصيد",
      largestBalances: "أكثر الفواتير المفتوحة استحقاقًا",
      allFolios: "كل الفواتير",
      noBalances: "لا مستحقات على أي فاتورة مفتوحة.",
      noOwingTitle: "لا أحد يغادر برصيد",
      noOwingDescription: "كل من يغادر اليوم أو قبله رصيده مغلق.",
      sectionUnavailable: "تعذّرت قراءة هذا القسم",
      sectionUnavailableDescription:
        "باقي الأقسام محدّثة. أعد المحاولة أو افتح الشاشة.",
      retry: "أعد المحاولة",
      nothingForRole: "لا يوجد هنا شيء لدورك في هذا المرفق بعد.",
      filterArrivalsToCome:
        "{count, plural, zero {لا قادمين بعد} one {قادم واحد بعد} two {قادمان بعد} few {# قادمين بعد} many {# قادمًا بعد} other {# قادم بعد}}",
      filterOwing:
        "{count, plural, zero {لا ضيوف يغادرون برصيد} one {ضيف واحد يغادر برصيد} two {ضيفان يغادران برصيد} few {# ضيوف يغادرون برصيد} many {# ضيفًا يغادرون برصيد} other {# ضيف يغادرون برصيد}}",
      filterOverdueOwing:
        "{count, plural, zero {لا مغادرات متأخرة برصيد} one {مغادرة متأخرة واحدة برصيد} two {مغادرتان متأخرتان برصيد} few {# مغادرات متأخرة برصيد} many {# مغادرة متأخرة برصيد} other {# مغادرة متأخرة برصيد}}",
      filterInService:
        "{count, plural, zero {لا غرف في الخدمة} one {غرفة واحدة في الخدمة} two {غرفتان في الخدمة} few {# غرف في الخدمة} many {# غرفة في الخدمة} other {# غرفة في الخدمة}}",
      filterReady:
        "{count, plural, zero {لا غرف جاهزة} one {غرفة واحدة جاهزة} two {غرفتان جاهزتان} few {# غرف جاهزة} many {# غرفة جاهزة} other {# غرفة جاهزة}}",
      filterAwaitingInspection:
        "{count, plural, zero {لا غرف نظيفة بانتظار الفحص} one {غرفة واحدة نظيفة بانتظار الفحص} two {غرفتان نظيفتان بانتظار الفحص} few {# غرف نظيفة بانتظار الفحص} many {# غرفة نظيفة بانتظار الفحص} other {# غرفة نظيفة بانتظار الفحص}}",
      filterDirty:
        "{count, plural, zero {لا غرف متسخة} one {غرفة واحدة متسخة} two {غرفتان متسختان} few {# غرف متسخة} many {# غرفة متسخة} other {# غرفة متسخة}}",
      filterOutOfService:
        "{count, plural, zero {لا غرف خارج الخدمة} one {غرفة واحدة خارج الخدمة} two {غرفتان خارج الخدمة} few {# غرف خارج الخدمة} many {# غرفة خارج الخدمة} other {# غرفة خارج الخدمة}}",
      filterForArrival:
        "{count, plural, zero {لا غرف ينتظرها قادمون} one {غرفة واحدة ينتظرها قادم} two {غرفتان ينتظرهما قادمون} few {# غرف ينتظرها قادمون} many {# غرفة ينتظرها قادمون} other {# غرفة ينتظرها قادمون}}",
      filterCleanFirst:
        "{count, plural, zero {لا غرف للتنظيف أولًا} one {غرفة واحدة للتنظيف أولًا} two {غرفتان للتنظيف أولًا} few {# غرف للتنظيف أولًا} many {# غرفة للتنظيف أولًا} other {# غرفة للتنظيف أولًا}}",
      filterFloor:
        "{count, plural, zero {لا غرف في الطابق {floor}} one {غرفة واحدة في الطابق {floor}} two {غرفتان في الطابق {floor}} few {# غرف في الطابق {floor}} many {# غرفة في الطابق {floor}} other {# غرفة في الطابق {floor}}}",
      filterNoFloor:
        "{count, plural, zero {لا غرف بلا طابق} one {غرفة واحدة بلا طابق} two {غرفتان بلا طابق} few {# غرف بلا طابق} many {# غرفة بلا طابق} other {# غرفة بلا طابق}}",
      filterOpenFolios:
        "{count, plural, zero {لا فواتير مفتوحة} one {فاتورة مفتوحة واحدة} two {فاتورتان مفتوحتان} few {# فواتير مفتوحة} many {# فاتورة مفتوحة} other {# فاتورة مفتوحة}}",
      filterFreeFemale: "شاغر الليلة في غرف النساء فقط: {count, number}",
      filterFreeMale: "شاغر الليلة في غرف الرجال فقط: {count, number}",
      filterFreeAnyone: "شاغر الليلة في الغرف المفتوحة للجميع: {count, number}",
      emptyBedsTitle:
        "{unit, select, bed {أسرّة فارغة الليلة} other {غرف شاغرة الليلة}}",
      emptyBedsHint:
        "حسب من تستقبله الغرفة. كل رقم يفتح تلك الغرف على الخريطة.",
      emptyBedsAllBlocks: "كل المباني",
      filterFreeInBlock:
        "شاغر الليلة في {block}، في غرف {admits, select, female {النساء فقط} male {الرجال فقط} other {الجميع}}: {count, number}",
      filterBlock:
        "{count, plural, zero {لا غرف في {block}} one {غرفة واحدة في {block}} two {غرفتان في {block}} few {# غرف في {block}} many {# غرفة في {block}} other {# غرفة في {block}}}",
      openWorkTitle: "الطلبات والصيانة",
      openWorkHint: "ما زال ينتظر من يتولاه. كل رقم يفتح قائمته.",
      openWorkRequests: "الطلبات",
      openWorkMaintenance: "الصيانة",
      openWorkRequestsLink:
        "{count, plural, zero {لا طلبات مفتوحة} one {طلب مفتوح واحد} two {طلبان مفتوحان} few {# طلبات مفتوحة} many {# طلبًا مفتوحًا} other {# طلب مفتوح}}",
      openWorkMaintenanceLink:
        "{count, plural, zero {لا طلبات صيانة مفتوحة} one {طلب صيانة مفتوح واحد} two {طلبا صيانة مفتوحان} few {# طلبات صيانة مفتوحة} many {# طلب صيانة مفتوحًا} other {# طلب صيانة مفتوح}}",
      openWorkOutOfOrderLink:
        "{count, plural, zero {لا غرف أو أسرّة خارج الخدمة} one {غرفة أو سرير واحد خارج الخدمة} two {غرفتان أو سريران خارج الخدمة} few {# غرف أو أسرّة خارج الخدمة} many {# غرفة أو سريرًا خارج الخدمة} other {# غرفة أو سرير خارج الخدمة}}",
      openWorkUrgent: "منها {count, number} عاجل",
      overdueTitle: "أقساط متأخرة",
      overdueHint: "مقيمون فات موعد قسط عليهم. يفتحهم الرقم.",
      overdueResidents: "{count, plural, other {مقيمون متأخرون}}",
      overdueSummary:
        "{instalments, plural, one {قسط واحد} two {قسطان} few {# أقساط} many {# قسطًا} other {# قسط}} · متأخر {amount}",
      overdueLink:
        "{count, plural, one {مقيم واحد} two {مقيمان} few {# مقيمين} many {# مقيمًا} other {# مقيم}} عليهم قسط متأخر، {amount}",
      rollCallTitle: "كشف الحضور الليلة",
      rollCallHint:
        "{count, plural, one {مقيم واحد في السكن} two {مقيمان في السكن} few {# مقيمين في السكن} many {# مقيمًا في السكن} other {# مقيم في السكن}}. كل رقم يفتح كشف الحضور.",
      rollCallLink: "{label}: {count, number}",
      filterShowAll: "اعرض الكل",
      filterReadyCount:
        "{count, plural, zero {لا جاهزة} one {واحدة جاهزة} two {اثنتان جاهزتان} few {# جاهزة} many {# جاهزة} other {# جاهزة}}",
      roomOccupiedNoMark: "ما زال فيها ضيف؛ تُنظَّف بعد مغادرته.",
      activityTitle: "آخر النشاط",
      activityEmpty: "لا شيء مسجَّل منذ أمس.",
      openAuditLog: "افتح سجل التدقيق",
      chargesTitle: "رسوم اليوم",
      chargesNote: "الرسوم المسجّلة اليوم بعد خصم عكوسها",
      openFinance: "افتح المالية",
      bookedTitle: "المحجوز قادمًا",
      bookedNote: "حجوزات وإقامات، لا توقّعات",
      bookedColNight: "الليلة",
      bookedColUnits: "وحدات محجوزة",
      bookedColShare: "الإشغال",
      bookedOf: "{count} من {of}",
      openCalendar: "افتح تقويم الغرف",
      stripTitle: "منشآتك",
      stripAttention:
        "{count, plural, zero {لا شيء يحتاج إلى انتباه} one {شيء واحد يحتاج إلى انتباه} two {شيئان يحتاجان إلى انتباه} few {# أشياء تحتاج إلى انتباه} many {# شيئًا يحتاج إلى انتباه} other {# شيء يحتاج إلى انتباه}}",
      stripUnread: "تعذّرت قراءتها",
      stripPartial: "تعذّرت قراءة بعض الأقسام",
      allRoomsToClean:
        "{count, plural, one {افتح الغرفة المطلوب تنظيفها} other {كل الغرف المطلوب تنظيفها (#)}}",
      allOpenFolios:
        "{count, plural, one {افتح الفاتورة المفتوحة} other {كل الفواتير المفتوحة (#)}}",
      allOwing:
        "{count, plural, one {افتح الضيف المغادر برصيد} other {كل المغادرين برصيد (#)}}",
    },
    rates: {
      title: "أسعار الليلة",
      hint: "سعر الليلة حسب نوع الوحدة التي تُقضى فيها. يحتفظ الحجز بالسعر الذي أُخذ به.",
      perNight: "لليلة",
      units:
        "{count, plural, =0 {لا يوجد بعد في هذه المنشأة} one {وحدة واحدة} two {وحدتان} few {# وحدات} many {# وحدة} other {# وحدة}}",
      noPrice: "بلا سعر",
      unpricedHint: "تُؤخذ حجوزات هذا النوع بلا سعر، ولا تُحتسب لياليها.",
      unpricedCount:
        "{count, plural, zero {# بلا سعر} one {واحد بلا سعر} two {اثنان بلا سعر} few {# بلا سعر} many {# بلا سعر} other {# بلا سعر}}",
      noUnitsHint:
        "لا يوجد هنا بعد. السعر المحدَّد الآن يسري من أول واحدة تضيفها.",
      stale:
        "حُدِّد بعملة {currency}. تتعامل هذه المنشأة الآن بعملة {property}، لذا لا يُطبَّق هذا السعر على أي حجز حتى يُحفظ من جديد.",
      invalid: "هذا ليس سعرًا صالحًا بعملة {currency}.",
      priceFor: "سعر الليلة لـ{type}",
      bedInRoom:
        "{count, plural, =1 {سرير في غرفة فردية} two {سرير في غرفة من سريرين} few {سرير في غرفة من # أسرّة} many {سرير في غرفة من # سريرًا} other {سرير في غرفة من # سرير}}",
      beds: "{count, plural, =0 {لا يوجد بعد في هذه المنشأة} one {سرير واحد} two {سريران} few {# أسرّة} many {# سريرًا} other {# سرير}}",
      bedAnyRoomHint: "يسري على كل حجم غرفة أدناه ليس له سعر خاص به.",
      sizeFallbackHint: "بلا سعر خاص: تأخذ هذه الأسرّة سعر السرير أعلاه.",
    },
    configuration: {
      subtitle: "إعدادات {property} ومؤسستها",
      sections: "في هذه الصفحة",
      organizationTitle: "المؤسسة",
      organizationHint: "الاسم الذي يراه فريقك. ينطبق على جميع منشآت مؤسستك.",
      organizationName: "اسم المؤسسة",
      organizationNeedsReach:
        "ينطبق هذا على جميع المنشآت، لذا لا يغيّره إلا المالك أو دور يصل إلى جميع المنشآت.",
      propertyTitle: "المنشأة",
      propertyHint: "اسم هذه المنشأة والعملة التي تتعامل بها.",
      propertyName: "اسم المنشأة",
      currency: "العملة",
      currencyFixed:
        "ثابتة منذ فُتح فوليو أو أُخذ حجز مسعَّر هنا، ولا يمكن تغييرها. يحتفظ كل فوليو وكل حجز بالعملة التي أُنشئ بها؛ وعملة أخرى تحتاج إلى منشأة خاصة بها.",
      currencyChoice:
        "اخترها قبل أن تبدأ التعامل. متى فُتح فوليو أو أُخذ حجز مسعَّر هنا تثبت العملة نهائيًا، ويحتفظ كل فوليو وكل حجز بالعملة التي أُنشئ بها.",
      searchCurrency: "ابحث عن عملة",
      noCurrency: "لا توجد عملة مطابقة.",
      timeTitle: "الوقت ويوم العمل",
      timeHint:
        "بأي ساعة تعمل هذه المنشأة، ومتى ينقلب يومها. كل ما يقع قبل وقت الانتهاء يُحسب على الأمس: الوصول والمغادرة وإغلاق اليوم ورسم الغرفة الليلي كلها تتبعه.",
      timezone: "المنطقة الزمنية",
      searchTimezone: "ابحث عن منطقة زمنية",
      noTimezone: "لا توجد منطقة زمنية مطابقة.",
      cutoff: "ينقلب اليوم عند",
      businessDateNow: "تاريخ العمل الآن",
      businessDateAfter: "بعد الحفظ",
      businessDateForward: "يتقدم اليوم إلى {date}.",
      businessDateBack:
        "يعود اليوم إلى {date}. راجع الوصول والمغادرة بعد الحفظ.",
      modelTitle: "طريقة عمل المنشأة",
      modelHint:
        "يحدد ما تبدأ به الشاشات وما تسمّي به الأشياء. لا يغيّر أي قاعدة ولا أي سجل، ويمكنك العودة في أي وقت.",
      operatingModels: { hotel: "فندق", dormitory: "سكن طلابي" },
      operatingModelHints: {
        hotel: "ضيوف بالليلة. يبدأ الحجز إقامةَ ضيف.",
        dormitory:
          "طلاب لفصل دراسي. تقول الشاشات طالب وتسجيل، ويبدأ الحجز الجديد إقامةَ مقيم.",
      },
      housekeepingTitle: "التدبير الفندقي",
      modulesTitle: "المفعّل هنا",
      modulesHint: "ما يستطيع فريقك استخدامه في هذه المنشأة.",
      modulesCount:
        "{count, plural, zero {# شاشة قيد الاستخدام} one {شاشة واحدة قيد الاستخدام} two {شاشتان قيد الاستخدام} few {# شاشات قيد الاستخدام} many {# شاشة قيد الاستخدام} other {# شاشة قيد الاستخدام}}",
      elsewhereTitle: "تُدار في شاشاتها الخاصة",
      elsewhereHint: "لكل من هذه الإعدادات مكان واحد.",
      roomsHint: "أضف الغرف والأسرّة، وأوقف وحدة مع ذكر السبب.",
      peopleHint: "ادعُ الموظفين، واختر أدوارهم والمنشآت التي يصلون إليها.",
      save: "حفظ التغييرات",
      discard: "تجاهل",
      saveForProperty: "حفظ لهذه المنشأة",
      saveForOrganization: "حفظ لكل المنشآت",
      discardChanges: "تجاهل التغييرات",
      draftNote: "لم يُحفظ بعد.",
      confirmOrgTitle: "هل تريد تغيير الإعداد الافتراضي للمؤسسة؟",
      orgChangeLine:
        "يتغيّر الإعداد الافتراضي للمؤسسة في {setting} من «{from}» إلى «{to}».",
      reachFollowing:
        "{count, plural, =0 {لا توجد منشأة تتبع الإعداد الافتراضي، فلن تتغيّر أي منشأة.} one {منشأة واحدة تتبع الإعداد الافتراضي وستتغيّر.} two {منشأتان تتبعان الإعداد الافتراضي وستتغيّران.} few {# منشآت تتبع الإعداد الافتراضي وستتغيّر.} many {# منشأة تتبع الإعداد الافتراضي وستتغيّر.} other {# منشأة تتبع الإعداد الافتراضي وستتغيّر.}}",
      reachKeeping:
        "{count, plural, one {منشأة واحدة لها إجابتها الخاصة ولن تتغيّر: {names}.} two {منشأتان لهما إجابتهما الخاصة ولن تتغيّرا: {names}.} few {# منشآت لها إجابتها الخاصة ولن تتغيّر: {names}.} many {# منشأة لها إجابتها الخاصة ولن تتغيّر: {names}.} other {# منشأة لها إجابتها الخاصة ولن تتغيّر: {names}.}}",
      reachMore: "{names} و{count} أخرى",
      confirmOrgChange: "تغيير الإعداد الافتراضي",
      keepEditing: "متابعة التحرير",
      saving: "جارٍ الحفظ…",
      saved: "تم الحفظ",
      unchanged: "لا شيء للحفظ — هذه هي الإعدادات الحالية.",
      refused: "تعذّر تغيير هذه الإعدادات. ما تراه الآن هو المعمول به.",
      stale:
        "حفظ أحدهم هذه الإعدادات للتو. أنت ترى الآن ما حفظه؛ أعد تغييرك إن كان لا يزال مطلوبًا.",
      currencyFixedRefused:
        "فُتح فوليو أو أُخذ حجز مسعَّر هنا أثناء تعديلك، لذا أصبحت العملة ثابتة الآن.",
      closedDay:
        "سيجعل هذا التغيير اليوم يوم عمل أُغلق بالفعل. اختر وقت انتهاء آخر أو منطقة زمنية أخرى.",
      invalid: "تحقّق من القيم وحاول مرة أخرى.",
      invalidName: "يتكوّن الاسم من 2 إلى 120 حرفًا.",
      invalidTimezone: "اختر منطقة زمنية من القائمة.",
      invalidCurrency: "اختر عملة من القائمة.",
      invalidCutoff: "اختر وقتًا بين 03:00 و11:45.",
      invalidOperatingModel: "اختر فندقًا أو سكنًا طلابيًا.",
      readOnly:
        "يمكنك رؤية هذه الإعدادات. لتغييرها يحتاج دورك إلى صلاحية «{permission}».",
      fields: {
        name: "الاسم",
        timezone: "المنطقة الزمنية",
        currency: "العملة",
        businessDateCutoff: "نهاية يوم العمل",
        operatingModel: "نموذج التشغيل",
      },
    },
    integrations: {
      subtitle: "إلى أين ترسل {organization} أحداثها، وما الذي لم يصل.",
      endpointsCount: "نقاط الاستقبال",
      deliveringCount: "نقاط تُسلِّم",
      failingCount: "نقاط تفشل",
      openFailuresCount: "عمليات إرسال لم تصل",
      endpointsTitle: "نقاط استقبال الويب هوك",
      endpointsDescription:
        "ترسل Ranza الأحداث التي تختارها إلى هذه العناوين موقَّعةً فور وقوعها.",
      noEndpointsTitle: "لا توجد نقطة استقبال بعد",
      noEndpointsDescription:
        "أضف عنوان HTTPS واختر الأحداث التي تُرسل إليه. كل عملية إرسال موقَّعة، وما حدث لكل منها يظهر هنا.",
      noEndpointsReadOnly: "لا توجد نقطة استقبال مسجَّلة لهذه المؤسسة.",
      readOnly:
        "يمكنك رؤية هذه النقاط. إضافتها وتعديلها وتدوير سرّها واختبارها وإزالتها تتطلب صلاحية integrations.manage مع الوصول إلى المؤسسة كلها.",
      addEndpoint: "إضافة نقطة استقبال",
      addTitle: "إضافة نقطة استقبال ويب هوك",
      addDescription:
        "سترسل Ranza كل حدث تختاره إلى هذا العنوان بصيغة JSON موقَّعة.",
      nameLabel: "الاسم",
      namePlaceholder: "مدير القنوات",
      urlLabel: "عنوان HTTPS",
      urlPlaceholder: "https://example.com/ranza/webhooks",
      urlHint:
        "يجب أن يبدأ بـ https://‎. تُرفض العناوين الواقعة على شبكات خاصة أو على هذا الجهاز.",
      eventsLabel: "الأحداث المراد إرسالها",
      events: {
        reservation_created: "يُؤخذ حجز",
        reservation_cancelled: "يُلغى حجز",
        reservation_no_show: "لا يصل الضيف",
        stay_checked_in: "يسجّل الضيف دخوله",
        stay_checked_out: "يسجّل الضيف مغادرته",
        folio_line_posted: "يُسجَّل رسم أو دفعة على الفاتورة",
      },
      register: "إضافة نقطة استقبال",
      registering: "جارٍ الإضافة...",
      secretTitle: "مفتاح التوقيع",
      secretWarning:
        "انسخ هذا المفتاح الآن. يظهر مرة واحدة فقط ولا يمكن قراءته مجددًا. إن فقدته فأزل نقطة الاستقبال وأضفها من جديد.",
      secretUse:
        "تحمل كل عملية إرسال الترويستين X-Ranza-Timestamp وX-Ranza-Signature. التوقيع هو sha256= يليه HMAC-SHA256 للطابع الزمني ثم نقطة ثم نص الطلب الخام، بهذا المفتاح.",
      secretCopy: "نسخ المفتاح",
      secretCopied: "تم النسخ",
      secretDone: "حفظته",
      endpointHeading: "إلى أين تُرسل الأحداث؟",
      endpointHintMissing:
        "اكتب اسمًا وعنوان HTTPS واختر حدثًا واحدًا على الأقل.",
      operationHeading: "إرسال لم يصل",
      retryAllHeading: "كل عمليات الإرسال المتوقفة",
      invalid: {
        name: {
          empty: "أعطِ نقطة الاستقبال اسمًا.",
          too_long: "يجب ألا يتجاوز الاسم 80 حرفًا.",
        },
        url: {
          invalid: "هذا ليس عنوانًا.",
          too_long: "يجب ألا يتجاوز العنوان 2048 حرفًا.",
          not_https: "يجب أن يبدأ العنوان بـ https://‎.",
          has_credentials: "يجب ألا يحمل العنوان اسم مستخدم أو كلمة مرور.",
          blocked_host:
            "هذا العنوان على شبكة خاصة أو على هذا الجهاز، ولن ترسل Ranza إليه.",
        },
        events: {
          none: "اختر حدثًا واحدًا على الأقل.",
          unknown: "أحد هذه الأحداث لا يمكن إرساله.",
        },
      },
      refused: {
        not_permitted:
          "لا يمكنك فعل ذلك هنا. يتطلب صلاحية integrations.manage مع الوصول إلى المؤسسة كلها.",
        duplicate_url: "توجد نقطة استقبال بهذا العنوان بالفعل.",
        too_many_endpoints: "يمكن للمؤسسة أن تملك عشر نقاط استقبال.",
        test_in_flight: "هناك حدث اختبار في طريقه بالفعل إلى هذه النقطة.",
        unavailable: "هذا مغلق بالفعل، أو أُزيلت نقطة استقباله.",
        reason_required: "اذكر السبب بثلاثة أحرف على الأقل.",
      },
      failed: "لم تنجح العملية وتم الإبلاغ عنها. حاول مرة أخرى.",
      health: {
        delivering: "تُسلِّم",
        failing: "تفشل",
        unused: "لا تسليم بعد",
      },
      lastDelivered: "آخر تسليم",
      neverDelivered: "لم يصل شيء بعد",
      queued: "في الانتظار",
      openFailures: "إخفاقات مفتوحة",
      showFailuresOf: "عرض الإخفاقات المفتوحة لـ {name}",
      narrowedToEndpoint: "تُعرض فقط إخفاقات {name}: {count}.",
      narrowedToUnknownEndpoint:
        "تُعرض فقط إخفاقات نقطة النهاية التي اخترتها: {count}.",
      allEndpoints: "كل نقاط النهاية",
      sends: "ترسل",
      sendTest: "إرسال حدث اختبار",
      testEvent: "حدث اختبار",
      sendingTest: "جارٍ الوضع في الانتظار...",
      testQueued:
        "وُضع حدث الاختبار في الانتظار. يُرسل خلال ثوانٍ وتظهر النتيجة هنا.",
      remove: "إزالة",
      removing: "جارٍ الإزالة...",
      removeTitle: "إزالة نقطة الاستقبال هذه؟",
      removeDescription:
        "تتوقف {name} عن استقبال الأحداث وتُلغى عمليات الإرسال التي ما زالت في الطريق. يبقى سجلها.",
      removeConfirm: "إزالة نقطة الاستقبال",
      dismiss: "ليس الآن",
      failedOperationsTitle: "عمليات إرسال لم تصل",
      failedOperationsDescription:
        "تُعاد محاولة الإرسال الفاشل بعد دقيقة، ثم 5 دقائق، ثم 30 دقيقة، ثم ساعتين، ثم 12 ساعة، ثم تتوقف. تعيد «إعادة المحاولة» إرساله الآن.",
      noFailedOperations: "لم يفشل شيء في هذه المنشأة.",
      columns: {
        endpoint: "نقطة الاستقبال",
        whatHappened: "ما الذي حدث",
        attempts: "المحاولات",
        nextAttempt: "المحاولة التالية",
        actions: "الإجراءات",
        closed: "أُغلق",
        reason: "السبب",
      },
      lastAttemptAt: "الأخيرة: {when}",
      operationStatuses: {
        failed: "توقفت",
        retrying: "تُعاد المحاولة",
        resolved: "تم الحل",
        cancelled: "أُلغيت",
      },
      dueNow: "الآن",
      noMoreAttempts: "لا محاولات أخرى",
      failures: {
        http_error: "ردّ المستقبِل بخطأ",
        timeout: "لم يردّ المستقبِل خلال 10 ثوانٍ",
        connection_failed: "تعذّر الاتصال بالمستقبِل",
        tls_failed: "لم تُقبل شهادة المستقبِل",
        blocked_address: "العنوان يؤدي إلى شبكة خاصة أو إلى هذا الجهاز",
        invalid_target: "لا يمكن الإرسال إلى هذا العنوان",
        redirect_refused: "أعاد المستقبِل التوجيه، ولا تُتَّبع إعادة التوجيه",
        secret_unreadable: "تعذّرت قراءة سرّ التوقيع المخزَّن، فلم يُرسل شيء",
        source_mismatch: "لم يطابق الحدث السجل الذي ذكره، فلم يُرسل",
      },
      httpStatus: "HTTP {code}",
      receiverSaid: "ردّه: {excerpt}",
      retry: "إعادة المحاولة",
      retrying: "جارٍ إعادة المحاولة...",
      cancelOperation: "إيقاف المحاولات",
      resolveOperation: "تعليم كمحلول",
      reasonLabel: "السبب",
      reasonPlaceholder: "ما الذي حدث، في كلمات قليلة",
      reasonHint: "3 أحرف على الأقل. يُسجَّل باسمك.",
      reasonInvalid: {
        reason_too_short: "اذكر السبب في 3 أحرف على الأقل.",
        reason_too_long: "يجب ألا يتجاوز السبب 500 حرف.",
      },
      cancelTitle: "إيقاف إعادة محاولة هذا الإرسال؟",
      cancelDescription:
        "لن تُجرى محاولات أخرى. لن يُرسل الحدث إلى نقطة الاستقبال هذه.",
      cancelConfirm: "إيقاف المحاولات",
      resolveTitle: "تعليم هذا الإخفاق كمحلول؟",
      resolveDescription:
        "يبقى الإرسال فاشلًا. أنت تسجّل أنه عولج بطريقة أخرى.",
      resolveConfirm: "تعليم كمحلول",
      failureAdvice: {
        http_error: "راجع سجلات المستقبِل لمعرفة سبب الرفض، ثم أعد المحاولة.",
        timeout:
          "المستقبِل بطيء أو متوقف. تُعاد المحاولة تلقائيًا، و«إعادة المحاولة» تجرّب الآن.",
        connection_failed: "تأكد أن المستقبِل متاح من الإنترنت.",
        tls_failed: "أصلح شهادة HTTPS للمستقبِل أو جدّدها.",
        blocked_address: "أزل نقطة الاستقبال هذه وأضف أخرى بعنوان عام.",
        invalid_target:
          "أزل نقطة الاستقبال هذه وأضف أخرى بعنوان https:// صالح.",
        redirect_refused: "سجّل العنوان الذي يعيد التوجيه إليه.",
        secret_unreadable:
          "تحقق من مفتاح تشفير الويب هوك ثم أعد المحاولة، أو أزل نقطة الاستقبال هذه وأضفها من جديد.",
        source_mismatch: "لا شيء لإعادته. علّمه محلولًا بعد أن تراجعه.",
      },
      othersNotAvailable:
        "الويب هوك هو التكامل الوحيد المتاح اليوم. مديرو القنوات والإبلاغ عبر KBS والفوترة الإلكترونية ومزوّدو الدفع غير متاحين بعد.",
      addressPartHidden: "جزء من هذا العنوان مخفي عنك.",
      overdue:
        "{count, plural, one {عملية إرسال واحدة تنتظر أكثر من 5 دقائق. إن استمر ذلك فقد يكون الإرسال توقف.} two {عمليتا إرسال تنتظران أكثر من 5 دقائق. إن استمر ذلك فقد يكون الإرسال توقف.} few {# عمليات إرسال تنتظر أكثر من 5 دقائق. إن استمر ذلك فقد يكون الإرسال توقف.} many {# عملية إرسال تنتظر أكثر من 5 دقائق. إن استمر ذلك فقد يكون الإرسال توقف.} other {# عملية إرسال تنتظر أكثر من 5 دقائق. إن استمر ذلك فقد يكون الإرسال توقف.}}",
      technicalDetails: "تفاصيل تقنية",
      closedFailuresTitle: "إخفاقات مغلقة",
      closedFailuresDescription:
        "إخفاقات وصلت في النهاية أو أوقفها شخص أو عُلِّمت كمحلولة. الأحدث أولًا.",
      noClosedFailures: "لم يُغلق أي إخفاق في هذه المنشأة بعد.",
      tabOpen: "مفتوحة ({count})",
      tabClosed: "مغلقة",
      failuresViewLabel: "أي الإخفاقات",
      pagesLabel: "الصفحات",
      showing: "{from}–{to} من {total}",
      newer: "الأحدث",
      older: "الأقدم",
      closedByRanza: "تلقائيًا",
      closedByYou: "أنت",
      closedByColleague: "زميل",
      closedReasonDelivered: "وصل الإرسال.",
      closedReasonEndpointRemoved: "أُزيلت نقطة الاستقبال.",
      retryAll: "إعادة محاولة كل ما توقف",
      retryAllTitle: "إعادة إرسال كل ما توقف؟",
      retryAllDescription:
        "تُعاد الآن محاولة كل عملية إرسال متوقفة في هذه المنشأة. ما يفشل مجددًا يتبع الجدول المعتاد. والأحداث التي لم تُرسل لأنها لم تطابق سجلها تُترك كما هي. تُسجَّل كل إعادة باسمك.",
      retryAllConfirm: "إعادة محاولة الكل",
      retriedAll:
        "{count, plural, zero {لم تُرسل أي عملية متوقفة.} one {أُعيد إرسال عملية متوقفة واحدة.} two {أُعيد إرسال عمليتين متوقفتين.} few {أُعيد إرسال # عمليات متوقفة.} many {أُعيد إرسال # عملية متوقفة.} other {أُعيد إرسال # عملية متوقفة.}}",
      apiKeys: apiKeysMessages.ar,
      endpointEdit: endpointEditMessages.ar,
      notificationQueue: notificationQueueMessages.ar,
    },
    branding: {
      subtitle: "كيف تظهر {organization} لضيوفها",
      colorTitle: "لون العلامة",
      colorHint:
        "تُرسم بهذا اللون الأزرار الرئيسية والروابط والعنصر النشط في القائمة ولمسة الشريط العلوي في بوابة الضيوف. ألوان النجاح والتحذير والخطأ لا تتغيّر.",
      colorLabel: "اللون (⁦#rrggbb⁩)",
      colorPicker: "اختر اللون",
      colorEmpty: "لم يُحدَّد لون: يُستخدم سمة Ranza الخاصة.",
      defaultTheme: "السمة الافتراضية",
      colorInvalid: "اكتب اللون بالشكل #0f5132، مع # وستة أرقام.",
      colorReadable:
        "تستخدم الأزرار والمساحات الملوّنة هذا اللون مع نص {foreground}.",
      colorTextSame: "تستخدم الروابط والنصوص اللون نفسه.",
      colorTextDarker:
        "تستخدم الروابط والنصوص ظلًّا أغمق قليلًا (\u2066{shade}\u2069) ليبقى مقروءًا على الأبيض.",
      colorDetails: "تفاصيل التباين",
      colorDetailsFill:
        "النص على المساحات الملوّنة {foreground}، بتباين \u2066{ratio} : 1\u2069.",
      colorDetailsText: "الروابط والنصوص على الأبيض: \u2066{ratio} : 1\u2069.",
      swatchFill: "الأزرار والتعبئة",
      swatchText: "الروابط والنص",
      foreground: { white: "أبيض", black: "أسود" },
      logoTitle: "الشعار",
      logoHint:
        "PNG أو JPEG أو WebP، بحجم أقصاه 512 كيلوبايت وارتفاع لا يقل عن 128 بكسل. لا يُقبل SVG لأنه قد يحمل شيفرة.",
      logoLabel: "ملف الشعار",
      logoChoose: "اختر ملفًا",
      logoChange: "اختر ملفًا آخر",
      logoNoFile: "لم يُختر ملف",
      logoReading: "جارٍ فحص الصورة…",
      logoFacts: "{name}، \u2066{width} × {height}\u2069 بكسل، {size}",
      logoUsable: "يمكن استخدام هذه الصورة.",
      logoBlocksSave: "للحفظ، اختر شعارًا آخر أو تجاهل الملف الذي اخترته.",
      logoChosenErrors: {
        too_large: "حجم هذا الملف {size}، والحد الأقصى للشعار {maximum}.",
        too_small:
          "ارتفاع هذه الصورة \u2066{height}\u2069 بكسل، ويجب ألا يقل ارتفاع الشعار عن \u2066{minimum}\u2069 بكسل.",
        dimensions_too_large:
          "أبعاد هذه الصورة \u2066{width} × {height}\u2069 بكسل، ولا يجوز أن يتجاوز أي بُعد \u2066{maximum}\u2069 بكسل.",
      },
      logoCurrent: "الشعار الحالي",
      logoNone: "لا شعار: تظهر علامة Ranza.",
      logoRemove: "إزالة الشعار",
      logoKeep: "الإبقاء على الشعار",
      logoWillBeRemoved: "سيُزال الشعار عند الحفظ.",
      logoErrors: {
        empty: "الملف فارغ.",
        too_large: "الملف أكبر من 512 كيلوبايت.",
        svg: "لا يُقبل SVG لأنه قد يحمل شيفرة. استخدم PNG أو JPEG أو WebP.",
        unsupported_type:
          "هذه ليست صورة PNG أو JPEG أو WebP. يُفحص المحتوى لا اسم الملف.",
        corrupt: "تعذّرت قراءة الصورة. قد يكون الملف تالفًا.",
        too_small: "يجب ألا يقل ارتفاع الصورة عن 128 بكسل.",
        dimensions_too_large:
          "لا يجوز أن يتجاوز عرض الصورة أو ارتفاعها 4096 بكسل.",
      },
      previewTitle: "معاينة",
      previewHint: "هكذا تظهر بوابة الضيوف لضيوفك.",
      previewStay: "إقامتي",
      previewWhere:
        "يلوّن لونك القائمة الجانبية والأزرار، ويظهر شعارك في الشريط العلوي. وتبقى العلامة في رأس القائمة الجانبية علامة Ranza. يرى الضيوف أي تغيير عند فتحهم البوابة في المرة القادمة، وتبقى صفحة تسجيل الدخول بهوية Ranza.",
      previewButton: "زر رئيسي",
      previewLink: "رابط",
      save: "حفظ",
      discard: "تجاهل",
      saving: "جارٍ الحفظ…",
      saved: "تم الحفظ. يراه الضيوف عند فتحهم الصفحة في المرة القادمة.",
      reset: "إعادة إلى الافتراضي",
      resetDone: "عادت السمة الافتراضية.",
      resetTitle: "العودة إلى سمة Ranza؟",
      resetConsequence:
        "سيرى الضيوف في جميع المنشآت علامة Ranza وسمتها الخضراء عند فتحهم البوابة في المرة القادمة.",
      resetLogoLine:
        "يُزال الشعار المحفوظ، وعليك رفعه من جديد إن أردت استخدامه مرة أخرى.",
      resetColorLine: "يُزال اللون المحفوظ \u2066{color}\u2069.",
      resetConfirm: "إعادة الهوية إلى الافتراضي",
      resetKeep: "الإبقاء على الهوية",
      resetDraftLine: "وتُتجاهل أيضًا التغييرات التي لم تحفظها.",
      refused: "تعذّر إجراء هذا التغيير. ربما تغيّرت صلاحياتك؛ حدّث الصفحة.",
      error: "حدث خطأ ما. حاول مرة أخرى.",
      needsReachTitle: "لا يغيّر الهوية البصرية إلا من يصل إلى جميع المنشآت",
      needsReach:
        "الهوية البصرية للمؤسسة كلها. تغييرها يتطلب الصلاحية مع الوصول إلى جميع المنشآت.",
      failedTitle: "تعذّر فتح شاشة الهوية البصرية",
      failedDescription:
        "تعذّرت قراءة الهوية البصرية. حاول مرة أخرى؛ وإن استمر ذلك فأبلغ الدعم.",
      retry: "حاول مرة أخرى",
    },
    dataExport: {
      tabs: {
        exports: "السجل",
        schedules: "الجداول الزمنية",
        newExport: "طلب تصدير",
        newSchedule: "جدول جديد",
      },
      unavailable:
        "هذا الملف لم يعد متاحًا. تُحفظ الملفات {days} أيام، ويحتاج التنزيل أيضًا إلى أن يظل دورك شاملًا للبيانات التي فيه. اطلبه من جديد إن كنت ما زلت تحتاجه.",
      exportsTitle: "أحدث عمليات التصدير",
      exportsDescription:
        "آخر 50 طلبًا لـ {organization}، الأحدث أولًا. يمكن تنزيل الملف الجاهز لمدة {days} أيام.",
      noExports: "لم يُصدَّر شيء من {organization} بعد.",
      noExportsAction: "طلب تصدير",
      noExportsDescription:
        "اطلب واحدًا فيظهر هنا أثناء تجهيزه ثم يبقى {days} أيام.",
      newExportTitle: "طلب تصدير",
      newExportDescription: "اختر ما تريد إخراجه من {organization} ونوع الملف.",
      scope:
        "يضم التصدير كل ما تستطيع قراءته في {organization} ضمن مجموعات البيانات المختارة: كل عقار تصل إليه، وكل التواريخ ما لم تختر نطاقًا أدناه.",
      datasetsTitle: "ما الذي يُصدَّر",
      datasetsDescription: "اختر مجموعة بيانات واحدة على الأقل.",
      datasets: {
        residents_guests: "الضيوف والمقيمون",
        reservations_stays: "الحجوزات والإقامات",
        rooms_beds: "الغرف والأسرة",
        folios_payments: "الحسابات والمدفوعات",
        audit_log: "سجل التدقيق",
      },
      datasetDescriptions: {
        residents_guests: "الأسماء وعناوين البريد الإلكتروني وأرقام الهاتف",
        reservations_stays: "تواريخ الحجز وحالاته والغرف",
        rooms_beds: "أرقام الغرف والطوابق والأنواع والسعة",
        folios_payments:
          "كل بند رسوم ودفعة في كل حساب. المبالغ بأصغر وحدة: 5000 تعني 50.00",
        audit_log: "ما الذي جرى، ومن فعله، وأين، ولماذا",
      },
      datasetNeeds: "يحتاج دورك إلى صلاحية «{permission}» لتصدير هذا.",
      datasetNeedsFrontDesk:
        "يحتاج دورك إلى صلاحية من صلاحيات مكتب الاستقبال، مثل «{permission}»، لتصدير هذا.",
      cannotRequest:
        "يستطيع دورك رؤية عمليات التصدير لكنه لا يستطيع طلبها. اطلب ممن يدير الأدوار أن يمنحه صلاحية «{permission}».",
      personalData:
        "سيحتوي هذا الملف على بيانات شخصية: أسماء وبيانات اتصال وحجوزات ورسومًا أو إجراءات الموظفين في سجل التدقيق. احفظه بعناية السجل نفسه.",
      whoCanDownload:
        "يمكنك تنزيله لمدة {days} أيام، ويمكن لزملائك الذين يصل دورهم إلى كل العقارات ويجوز له تصدير مجموعات البيانات هذه تنزيله. يُسجَّل كل تنزيل في سجل التدقيق.",
      notIncluded:
        "غير مشمول: لا يمكن تصدير الموظفين والرواتب والأسعار والأغذية والمشروبات والمخزون وطلبات الصيانة وسجل التدبير المنزلي وطلبات الضيوف بعد. العقار الذي أُوقفت وحدته تُستثنى منه مجموعة البيانات المعنية.",
      rangeTitle: "التواريخ (اختياري)",
      rangeDescription:
        "يقصر الحجوزات والإقامات وبنود الحسابات وسجل التدقيق على هذه الأيام، مع احتساب اليومين الأول والأخير. الضيوف والغرف قوائم وتأتي كاملة دائمًا. اتركه فارغًا لكل التواريخ.",
      rangeFrom: "من",
      rangeTo: "إلى",
      rangeEmptyFrom: "الأقدم",
      rangeEmptyTo: "الأحدث",
      rangePickFrom: "اختر اليوم الأول",
      rangePickTo: "اختر اليوم الأخير",
      rangeClear: "مسح",
      rangeDone: "تم",
      rangeSpan:
        "{count, plural, zero {# يوم} one {يوم} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}",
      rangeClock:
        "تُقرأ الأيام بتوقيت \u2068{property}\u2069 (\u2066{offset}\u2069 اليوم) لا بتوقيت UTC: ما يحدث هناك عند 00:30 من اليوم الأول يُحتسب في اليوم الأول.",
      rangeMoot:
        "هذه التواريخ لا تقصر شيئًا هنا: الضيوف والغرف لا تُقصر بالتاريخ أبدًا.",
      presetLast30: "آخر 30 يومًا",
      presetThisMonth: "هذا الشهر",
      presetLastMonth: "الشهر الماضي",
      presetThisYear: "هذه السنة",
      formatTitle: "نوع الملف",
      formatDescription:
        "يُفتح CSV في جدول بيانات. يُبقي JSON كل مجموعة بيانات على حدة لبرامج أخرى.",
      formats: {
        csv: { title: "CSV (جدول بيانات)" },
        json: { title: "JSON (بيانات منظمة)", hint: "لبرامج أخرى" },
      },
      stackedWarning:
        "في CSV تشترك عدة مجموعات بيانات في ملف واحد: تبدأ كل واحدة تحت سطر «# dataset: الاسم»، ويفتحها جدول البيانات كلها في ورقة واحدة. للحصول على جدول نظيف لكل مجموعة اطلبها كل واحدة على حدة أو اختر JSON.",
      columnsNote:
        "تحمل الأعمدة أسماء النظام نفسها. المبالغ بأصغر وحدة (5000 تعني 50.00). الأوقات في الملف بتوقيت UTC، و\u2068{property}\u2069 على \u2066{offset}\u2069 اليوم.",
      requestNeedsDataset: "اختر مجموعة بيانات أولًا.",
      requestNeedsPermission: "لا يستطيع دورك طلب عمليات التصدير.",
      requestButton: "طلب التصدير",
      requesting: "جارٍ الطلب…",
      cancel: "إلغاء",
      requestSuccess: "تم طلب التصدير. يظهر أدناه أثناء تجهيزه.",
      requestFailed:
        "تعذّر إرسال الطلب ولم يُصدَّر شيء. حاول مرة أخرى، وإن استمر الفشل فأخبر المسؤول.",
      refusedDatasets: "لا يستطيع دورك تصدير: {datasets}.",
      invalid: {
        no_datasets: "اختر مجموعة بيانات واحدة على الأقل.",
        unknown_dataset: "إحدى مجموعات البيانات هذه غير متاحة.",
        unknown_format: "نوع الملف هذا غير متاح.",
        range_not_a_day: "أحد التاريخين ليس يومًا حقيقيًا.",
        range_backwards: "اليوم الأخير يسبق اليوم الأول.",
        name_missing: "أعطِ الجدول اسمًا.",
      },
      scheduleTitle: "جدول جديد",
      scheduleDescription:
        "يكرّر تصديرًا من تلقاء نفسه. يُفحص كل تشغيل بصلاحياتك لحظة تشغيله: إن فقدت الحق في مجموعة بيانات يتوقف الجدول.",
      scheduleName: "الاسم",
      scheduleNamePlaceholder: "مثال: تصدير المحاسبة الأسبوعي",
      frequencyTitle: "كل كم",
      frequencies: {
        daily: "يومي",
        weekly: "أسبوعي",
        monthly: "شهري",
      },
      frequencyEvery: {
        daily: "كل يوم",
        weekly: "كل أسبوع",
        monthly: "كل شهر",
      },
      firstRun: "التشغيل الأول نحو {when}، ثم يتكرر {every}.",
      scheduleKeeps:
        "يظهر كل تشغيل في السجل ويبقى {days} أيام. لا يُرسل بريد إلى أحد، فلا بد أن يأتي أحدهم وينزّله.",
      scheduleNoRange:
        "يصدّر الجدول كل التواريخ. نطاق التواريخ للتصدير لمرة واحدة فقط.",
      createScheduleButton: "إنشاء الجدول",
      creatingSchedule: "جارٍ الإنشاء…",
      scheduleSuccess: "تم إنشاء الجدول.",
      scheduleFailed:
        "تعذّر حفظ الجدول. حاول مرة أخرى، وإن استمر الفشل فأخبر المسؤول.",
      schedulesTitle: "الجداول الزمنية",
      schedulesDescription:
        "عمليات تصدير متكررة لـ {organization}، تعمل أو متوقفة. يعمل الجدول بصفة من أنشأه. يمكن إيقافه واستئنافه؛ ولتغيير أي شيء آخر أنشئ جدولًا جديدًا.",
      noSchedules: "لا توجد جداول زمنية بعد.",
      noSchedulesDescription:
        "يكرّر الجدول تصديرًا من تلقاء نفسه، ويظهر كل تشغيل في السجل.",
      scheduleHeaders: {
        name: "الاسم",
        datasets: "مجموعات البيانات",
        status: "الحالة",
        nextRun: "التشغيل القادم",
      },
      lastRun: "آخر تشغيل: {when}",
      neverRun: "لم يُشغَّل بعد",
      showInHistory: "إظهاره في السجل",
      scheduleStatuses: {
        active: "نشط",
        paused: "متوقف مؤقتاً",
      },
      madeBy: "أنشأه {name}",
      pausedBecauseCreatorCannot:
        "توقف لأن {name} لم يعد يستطيع تصدير مجموعات البيانات هذه. استأنفه حين يستطيع، أو اطلب ممن يستطيع أن ينشئه من جديد.",
      pausedByHand: "متوقف. استأنفه ليعمل من جديد.",
      pause: "إيقاف مؤقت",
      resume: "استئناف",
      tableHeaders: {
        datasets: "مجموعات البيانات",
        status: "الحالة",
        requestedAt: "وقت الطلب",
      },
      statuses: {
        pending: "قيد الانتظار",
        processing: "جارٍ المعالجة",
        ready: "جاهز",
        failed: "فشل",
        expired: "منتهي الصلاحية",
      },
      waitingFor: "في الانتظار منذ {duration}",
      preparingFor: "قيد التجهيز منذ {duration}",
      slowNote:
        "يستغرق هذا أطول من المعتاد. إن لم يتغير خلال دقائق فقد تكون الخدمة التي تجهّز عمليات التصدير متوقفة: أخبر المسؤول.",
      failures: {
        requester_not_permitted:
          "لم يعد لدى مقدّم الطلب صلاحية تصدير هذه البيانات.",
        too_large:
          "أكبر من أن يُصدَّر: في إحدى مجموعات البيانات أكثر من {rows} صف، أو أن الملف يتجاوز {megabytes} ميغابايت. اطلب مجموعات بيانات أقل في المرة الواحدة، أو اختر نطاقًا من التواريخ.",
        worker_stopped: "توقّف قبل أن يكتمل. اطلبه من جديد.",
        internal_error:
          "تعذّر إكماله. اطلبه من جديد، وإن فشل ثانية فأخبر المسؤول.",
      },
      requestAgain: "اطلبه من جديد",
      download: "تنزيل",
      downloadNotRequester:
        "لا يستطيع تنزيل هذا الملف إلا \u2068{name}\u2069 أو من يصل دوره إلى كل العقارات.",
      downloadRoleLacks:
        "لا يستطيع دورك تصدير مجموعات البيانات هذه، فلا يمكنه تنزيل هذا الملف.",
      expiresOn: "متاح حتى {date}",
      personalBadge: "بيانات شخصية",
      rangeBetween: "{from} – {to}",
      rangeSince: "من {from}",
      rangeUntil: "حتى {to}",
      recordCount:
        "{count, plural, zero {# سجل} one {سجل واحد} two {سجلان} few {# سجلات} many {# سجلًا} other {# سجل}}",
      failedTitle: "تعذّر فتح تصدير البيانات",
      failedDescription: "تعذّرت قراءة عمليات التصدير. حاول مرة أخرى.",
      retry: "حاول مرة أخرى",
    },
    hr: {
      heading: "الموارد البشرية والرواتب",
      peoplePointer:
        "التوظيف والمناوبات والإجازات والرواتب تُحفظ هنا. من يستطيع تسجيل الدخول وما يحق له فعله موجود في",
      peoplePointerLink: "الأشخاص",
      subtitle:
        "عقود الموظفين وجدول الورديات الأسبوعي والإجازات والرواتب الشهرية.",
      tabs: {
        employees: "الموظفون",
        rota: "المناوبات",
        leave: "الإجازات",
        payroll: "الرواتب",
        rules: "قواعد الخصم",
        timeClock: "ساعات الحضور",
      },
      employees: {
        filterDepartment: "التصفية حسب القسم",
        person: "الشخص",
        property: "المنشأة",
        actions: "الإجراءات",
        search: "ابحث بالاسم أو المنصب أو القسم",
        allDepartments: "كل الأقسام",
        counts:
          "{employed, plural, one {موظف واحد} two {موظفان} few {# موظفين} many {# موظفًا} other {# موظف}} على رأس العمل{left, plural, =0 {} other {، وغادر #}}",
        showLeft: "إظهار {count} ممن غادروا",
        noMatch: "لا أحد يطابق هذا البحث.",
        allLeft: "كل المسجلين غادروا.",
        showAll: "إظهار الجميع",
        hasLogin: "لديه حساب دخول",
        wholeOrganization: "المؤسسة كلها",
        anotherProperty: "منشأة أخرى",
        noEmployeesReadOnly:
          "لا موظفين مسجلين بعد. يستطيع من يدير الموارد البشرية إضافتهم.",
        startDateHint: "اليوم أو قبله. لمن سيبدأ لاحقًا، سجّله في يومه الأول.",
        startDate: "تاريخ البدء",
        registersAt: "يُسجَّل في {property}.",
        edit: "تعديل",
        editTitle: "تعديل {name}",
        editDescription:
          "غيّر من هو وما يعمله الآن. يُغيَّر الأجر من شهر معيّن فصاعدًا أدناه، فتبقى الأشهر المدفوعة كما كانت.",
        detailsSaved: "حُفظت البيانات.",
        saveDetails: "حفظ البيانات",
        ibanKeepHint:
          "اتركه فارغًا للإبقاء على رقم الآيبان المسجّل. الرقم الجديد يحل محله.",
        payHeading: "الأجر",
        payNow: "يُدفع {amount} إجماليًا هذا الشهر.",
        payFrom: "ابتداءً من {month}: {amount}",
        newGrossPay: "الأجر الإجمالي الجديد ({currency})",
        effectiveFrom: "ابتداءً من شهر",
        payHint:
          "يسري الأجر الجديد من اليوم الأول من ذلك الشهر. تبقى الأشهر السابقة كما دُفعت، ولا يمكن تغيير شهر اعتُمدت رواتبه.",
        changePay: "تغيير الأجر",
        wageSaved: "حُفظ تغيير الأجر.",
        raiseFrom: "{amount} ابتداءً من {month}",
        terminatePeople: "افتح الأشخاص لإزالة وصوله",
        title: "دليل الموظفين",
        register: "إضافة موظف",
        registerTitle: "تسجيل موظف جديد",
        registerHeading: "من ينضم إلى الفريق؟",
        registerWhoTitle: "من هو؟",
        registerJobTitle: "ما هي الوظيفة؟",
        registerPayTitle: "الأجر وتاريخ البدء",
        registerContactTitle: "بيانات التواصل",
        registerHintMissing: "أدخل الاسم والوظيفة والأجر للمتابعة",
        editTabDetails: "البيانات",
        editStartTitle: "متى بدأ العمل؟",
        editContactBankTitle: "التواصل والحساب البنكي",
        editPayNowTitle: "كم يتقاضى الآن؟",
        editPayFromTitle: "اعتبارًا من أي شهر؟",
        editHintNewPay: "أدخل الأجر الإجمالي الجديد",
        registerDescription: "أدخل تفاصيل العقد والمنصب والراتب للموظف.",
        firstName: "الاسم الأول",
        lastName: "اسم العائلة",
        email: "البريد الإلكتروني",
        phone: "الهاتف",
        department: "القسم",
        position: "المنصب",
        contract: "نوع العقد",
        since: "تاريخ البدء",
        grossPay: "الراتب الإجمالي",
        grossPayIn: "الراتب الإجمالي ({currency})",
        iban: "رقم الآيبان (IBAN)",
        ibanHint: "يُعرض مخفيًا جزئيًا بعد الحفظ.",
        status: "الحالة",
        noEmployeesTitle: "لا يوجد موظفون مسجلون",
        noEmployeesDescription:
          "تُحفظ سجلات التوظيف بمعزل عن صلاحية الدخول، لذلك لا يظهر هنا من أُضيفوا من شاشة الفريق حتى تسجّلهم.",
        unregisteredTitle: "أعضاء الفريق بلا سجل توظيف",
        unregisteredDescription:
          "يستطيع هؤلاء تسجيل الدخول، لكنهم لا يظهرون في جدول المناوبات ولا في الرواتب حتى تسجّلهم موظفين. «تسجيل كموظف» يربط السجل بحساب دخولهم، و«إضافة موظف» ينشئ سجلًا بلا حساب دخول.",
        registerAsEmployee: "تسجيل كموظف",
        registerForLogin: "سيُربط بحساب الدخول {email}.",
        submit: "حفظ الموظف",
        submitting: "جارٍ الحفظ...",
        cancel: "إلغاء",
        contracts: {
          full_time: "دوام كامل",
          part_time: "دوام جزئي",
          seasonal: "موسمي",
          fixed_term: "محدد المدة",
        },
        statuses: {
          active: "على رأس العمل",
          terminated: "غادر",
        },
        leftOn: "غادر في {date}",
        terminate: "إنهاء الخدمة",
        terminateTitle: "إنهاء خدمة {name}",
        terminateDescription:
          "يبقى سجله ومناوباته وإجازاته وكشوف رواتبه. إنهاء التوظيف لا يزيل وصوله إلى النظام.",
        terminateDate: "آخر يوم عمل",
        terminateConfirm: "إنهاء الخدمة",
        terminating: "جارٍ الإنهاء...",
      },
      rota: {
        previousWeek: "الأسبوع السابق",
        nextWeek: "الأسبوع التالي",
        thisWeek: "هذا الأسبوع",
        emptyTitle: "لا أحد لتوزيع المناوبات عليه بعد",
        registerFirst: "سجّل الموظفين أولًا ثم أعطهم المناوبات هنا.",
        nobodyHereTitle: "لا أحد يعمل في هذه المنشأة بعد",
        nobodyHere:
          "المسجلون يعملون في منشآت أخرى. الموظفون بلا منشأة يظهرون في كل جدول.",
        goToEmployees: "الذهاب إلى الموظفين",
        hintReadOnly: "يحدد المناوبات من يدير الموارد البشرية.",
        title: "جدول الورديات الأسبوعي",
        hint: "اختر مناوبة لكل يوم؛ تُحفظ فور اختيارك. يحتاج الاستقبال إلى شخص واحد على الأقل في كل صباح ومساء.",
        staffMember: "الموظف",
        today: "اليوم",
        shifts: {
          morning: "صباحية",
          evening: "مسائية",
          day: "نهارية",
          off: "إجازة",
        },
        shiftTimes: {
          morning: "07:00–15:00",
          evening: "15:00–23:00",
          day: "09:00–18:00",
          off: "يوم إجازة",
        },
      },
      leave: {
        incomplete: "اختر لمن الطلب والتاريخين.",
        chooseStaffMember: "اختر شخصًا",
        nobodyHereToRequest: "لا أحد يعمل هنا بعد: انظر الموظفين",
        registerFirstToRequest: "سجّل موظفًا أولًا",
        showRequests: "إظهار الطلبات",
        filterAll: "الكل",
        emptyTitle: "لا طلبات إجازة بعد",
        noneWithStatus: "لا طلبات بحالة «{status}».",
        showAll: "إظهار كل الطلبات",
        confirmApproveTitle: "الموافقة على إجازة {name}؟",
        confirmDeclineTitle: "رفض إجازة {name}؟",
        confirmDates: "{type}، من {from} إلى {to}.",
        confirmApproveEffect:
          "تسجّل الموافقة هذه الإجازة معتمدة. يبقى الموظف على رأس عمله ولا يُخصم من أجره.",
        confirmDeclineEffect: "يسجّل الرفض الطلب مرفوضًا.",
        confirmFinal:
          "القرار نهائي: لا يمكن تغييره لاحقًا، ولا يُبلَّغ الموظف من هنا، فأخبره بنفسك.",
        title: "طلبات الإجازة",
        requestLeave: "طلب إجازة",
        requestLeaveTitle: "تقديم طلب إجازة",
        leaveWhoTitle: "لمن؟",
        leaveSearch: "ابحث بالاسم أو القسم",
        leaveMore: "{count} آخرين. اكتب للبحث.",
        leaveNoMatches: "لا أحد مطابق.",
        leaveWhatTitle: "ما نوع الإجازة؟",
        leaveWhenTitle: "أي أيام؟",
        leaveHintMissing: "اختر لمن الإجازة والتاريخين",
        staffMember: "الموظف",
        type: "النوع",
        dates: "التواريخ",
        days: "أيام",
        status: "الحالة",
        actions: "الإجراءات",
        approve: "الموافقة",
        decline: "الرفض",
        clashWarning: "يتعارض مع زميل آخر في نفس القسم",
        noLeaves: "لا توجد طلبات إجازة معلقة أو سابقة.",
        startsOn: "تاريخ البدء",
        endsOn: "تاريخ الانتهاء",
        notes: "ملاحظات",
        notesPlaceholder: "ملاحظات اختيارية",
        submit: "إرسال الطلب",
        submitting: "جارٍ الإرسال...",
        cancel: "إلغاء",
        employeeLeft: "غادر العمل",
        types: {
          annual: "إجازة سنوية",
          sick: "إجازة مرضية",
          unpaid: "إجازة غير مدفوعة",
          emergency: "إجازة طارئة",
          maternity: "إجازة أمومة",
        },
        statuses: {
          pending: "معلق",
          approved: "تمت الموافقة",
          rejected: "مرفوض",
        },
      },
      payroll: {
        notApproved: "لم يُعتمد بعد",
        blockedBadge: {
          period_not_ended: "لم ينتهِ الشهر",
          no_employees: "لا أحد للدفع له",
          no_deduction_rules: "لا قواعد",
        },
        goToEmployees: "الذهاب إلى الموظفين",
        confirmPlaceholders:
          "تأتي نسب الخصم من القواعد في تبويب قواعد الخصم. النسب التركية الافتراضية لم يتم التحقق منها: اعرضها على محاسب قبل الاعتماد.",
        confirmUnderstood:
          "راجعت قواعد الخصم، وأفهم أن الكشف المعتمد يُقفل ولا يُلغى إلا بقيد عكسي.",
        confirmHintMissing: "ضع علامة على المربع لاعتماد هذا التشغيل.",
        payslipDeductionsTitle: "الراتب والاستقطاعات",
        print: "طباعة",
        period: "الفترة",
        summaryGrossNet: "الإجمالي {amount}، الصافي {total}",
        gross: "الإجمالي",
        net: "صافي الراتب",
        socialSecurity: "التأمينات الاجتماعية",
        incomeTax: "ضريبة الدخل",
        stampDuty: "ضريبة الدمغة",
        approve: "اعتماد الرواتب",
        approving: "جارٍ الاعتماد...",
        approved: "معتمد",
        previousPeriod: "الفترة السابقة",
        nextPeriod: "الفترة التالية",
        confirmTitle: "اعتماد رواتب {period}؟",
        confirmBody:
          "سيُسجَّل كشف رواتب لـ {count, plural, one {موظف واحد} two {موظفين} few {# موظفين} many {# موظفًا} other {# موظف}} بعملة {currency}: {amount} إجمالي و{total} صافي. لا يُدفع شيء من هنا.",
        confirmLocked:
          "الاعتماد يقفل الكشف ولا يمكن تعديله: يُصحَّح الخطأ بقيد عكسي، ثم يمكن دفع الشهر مرة أخرى بكشف تسوية.",
        confirm: "اعتماد وقفل",
        cancel: "إلغاء",
        approvedOn: "اعتُمد في {date}. لا يمكن تعديل كشف الرواتب بعد اعتماده.",
        organizationWide:
          "يشمل الاعتماد كل موظف على رأس العمل في المؤسسة، في كل المنشآت.",
        payslip: "قسيمة الراتب",
        payslipTitle: "قسيمة الراتب",
        paidTo: "مدفوع إلى",
        noBankAccount: "لا يوجد حساب مصرفي مسجل",
        actions: "الإجراءات",
        placeholderTitle: "نسب الخصم غير موثقة",
        placeholderBody:
          "لم يتحقق محاسب من النسب التركية الافتراضية. تُعدَّل القواعد في تبويب قواعد الخصم، ويحتفظ كل كشف راتب بنسخة من الخصومات كما كانت وقت احتسابه.",
        needsReach: {
          title: "الرواتب تُدار للمؤسسة كاملة",
          description:
            "تشمل الرواتب كل المنشآت، لذا تحتاج إلى صلاحية الوصول إليها جميعًا. اطلب ذلك ممن لديه وصول على مستوى المؤسسة.",
        },
        blocked: {
          period_not_ended:
            "لم تنتهِ هذه الفترة بعد، لذا لا يمكن اعتمادها. تُعتمد الرواتب بعد آخر يوم في الشهر.",
          no_employees:
            "لا يوجد موظفون على رأس العمل ليُصرف لهم في هذه الفترة.",
          no_deduction_rules:
            "لا توجد قاعدة خصم سارية لهذه العملة في آخر يوم من الفترة. راجع القواعد في تبويب قواعد الخصم ثم عد.",
        },
      },
      outcomes: {
        invalid: {
          effectiveFrom:
            "راجع الشهر: لا يمكن أن يبدأ الأجر قبل شهر تعيين الشخص.",
          name: "أدخل الاسم الأول واسم العائلة.",
          department: "أدخل القسم.",
          position: "أدخل المنصب.",
          email: "عنوان البريد الإلكتروني هذا يبدو غير صحيح.",
          grossPay:
            "أدخل الراتب الإجمالي رقمًا، بعدد خانات عشرية لا يزيد على ما تسمح به العملة.",
          currency: "هذه العملة غير معروفة.",
          iban: "رقم الآيبان هذا يبدو غير صحيح.",
          period: "فترة الرواتب هذه غير صالحة.",
          dates:
            "راجع التواريخ: لا يمكن أن تسبق النهاية البداية، ولا أن تكون البداية في المستقبل.",
          terminatedOn: "راجع آخر يوم عمل: لا يمكن أن يسبق يوم التحاقه.",
          shiftTime: "وقت الوردية هذا غير صالح.",
          request: "تعذّرت قراءة الطلب. أعد تحميل الصفحة وحاول مرة أخرى.",
          reason: "اكتب السبب (٣ أحرف على الأقل).",
          rule: "هذه القاعدة غير صالحة: النسب بين 0 و100%، والشرائح تصاعدية، والأخيرة مفتوحة.",
          idempotencyKey:
            "لم يُعرف طلب الدفع هذا. أعد تحميل الصفحة وحاول مجددًا.",
          status: "حالة الدفع هذه غير صالحة.",
          breakMinutes: "أدخل الاستراحة بالدقائق الكاملة.",
        },
        refused: {
          wage_period_approved:
            "رواتب ذلك الشهر معتمدة بالفعل، فلا يمكن أن يبدأ الأجر فيه أو قبله. اختر شهرًا لاحقًا.",
          not_permitted:
            "لا يمكنك فعل ذلك هنا، أو تغيّر الوضع منذ تحميل الصفحة.",
          employee_terminated:
            "هذا الموظف غادر، فلا يمكن تسجيل أي شيء جديد له.",
          already_terminated: "هذا الموظف غادر بالفعل.",
          already_registered: "لدى هذا الشخص سجل توظيف في هذه المؤسسة بالفعل.",
          other_property: "هذا الموظف معيَّن في منشأة أخرى.",
          leave_overlap:
            "لدى هذا الموظف إجازة معتمدة بالفعل تغطي بعض هذه الأيام.",
          leave_decided: "تم البت في هذا الطلب بالفعل.",
          payroll_needs_organization_reach:
            "تشمل الرواتب كل المنشآت، فلا يعتمدها إلا من لديه وصول إليها جميعًا.",
          payroll_no_employees:
            "لا يوجد موظفون على رأس العمل ليُصرف لهم في هذه الفترة.",
          payroll_mixed_currency:
            "يُدفع للموظفين بأكثر من عملة، والكشف بعملة واحدة. يذكر تبويب الرواتب من يُدفع له بأي عملة.",
          payroll_period_not_ended:
            "لم تنتهِ هذه الفترة بعد، فلا يمكن اعتمادها الآن.",
          payroll_draft_exists:
            "يوجد كشف مسودة لهذه الفترة ولا يمكن مسحه من هذه الشاشة. اطلب من دعم بريزيك إزالته قبل الاعتماد.",
          payroll_currency_required:
            "في هذه الفترة موظفون يتقاضون بأكثر من عملة. يغطي الكشف عملة واحدة في كل مرة: اختر عملة أولًا.",
          payroll_no_deduction_rules:
            "لا توجد قاعدة خصم سارية لهذه العملة في آخر يوم من الفترة. راجع تبويب قواعد الخصم.",
          payroll_run_not_reversible:
            "لا يمكن عكس هذا الكشف: يُعكس فقط الكشف المعتمد العادي أو كشف التسوية.",
          payroll_already_reversed: "تم عكس هذا الكشف مسبقًا.",
          payroll_not_reversed: "لا يحل كشف التسوية إلا محل كشف تم عكسه.",
          payroll_already_adjusted: "لهذه الفترة والعملة كشف ساري بالفعل.",
          payout_key_reused: "استُخدم مفتاح الدفع هذا لدفعة أخرى.",
          payout_already_paid: "كشف الراتب هذا مسجَّل كمدفوع بالفعل.",
          payout_not_payable:
            "لا يمكن تسجيل دفعة لهذا الكشف: فهو معكوس أو قيد عكسي أو لا مبلغ فيه للدفع.",
          payout_order:
            "لا يمكن تسجيل هذه الدفعة بهذا الترتيب: الدفعة المسجلة كمدفوعة لا تتغير.",
          clock_no_employee: "لا يوجد سجل موظف مرتبط بحسابك. اطلب ربط سجلك به.",
          clock_no_property:
            "سجل الموظف الخاص بك غير مرتبط بمنشأة، لذا لا يمكن بدء الحضور.",
          clock_ambiguous: "أنت موظف في أكثر من منظمة: حدد أيًّا منها.",
          clock_already_in: "أنت مسجَّل حضور بالفعل. سجِّل الانصراف أولًا.",
          clock_not_in: "ليس لديك سجل حضور مفتوح.",
          clock_break_too_long: "لا يمكن أن تزيد الاستراحة على وقت العمل.",
          time_entry_own_hours: "لا يمكنك اعتماد ساعاتك بنفسك.",
          rule_overlaps:
            "لا يمكن لهذه القاعدة أن تجاور قاعدة أخرى بالرمز نفسه في الأيام نفسها.",
          rule_not_found: "لم تُوجد القاعدة أو لم تعد سارية. أعد تحميل الصفحة.",
        },
        error: "حدث خطأ ما وتم الإبلاغ عنه. حاول مرة أخرى بعد قليل.",
      },
    },
    roomsPage: {
      otherRooms: "غرف أخرى",
      addDescription: "أنشئ الغرف دفعة واحدة. تُرقَّم بالتسلسل.",
      admitsTitle: "من تقبل",
      admitsHint:
        "يسري على كل غرفة مضافة. ترفض غرفة النساء فقط أو الرجال فقط أي شخص آخر عند الحجز.",
      admitsChange: "غيّر من تقبل الغرفة {room}",
      admitsHeading: "من تقبل الغرفة {room}",
      admitsChangeHint:
        "يسري على الغرفة وكل سرير فيها. يُرفض أي تغيير يرفض شخصًا محجوزًا فيها أو مقيمًا بها.",
      admitsSave: "حفظ",
      admitsSaving: "جارٍ الحفظ…",
      admitsStillHeld:
        "شخص محجوز في هذه الغرفة أو مقيم بها لن يُقبل بعد الآن. انقله أولًا، أو افتح الغرفة للجميع.",
      admitsRefused: "لا يمكنك تغيير من تقبل هذه الغرفة.",
      roomTypeLabel: "نوع الغرفة",
      firstNumberHint:
        "أرقام فقط، من 1 إلى 8 خانات، مثل 101. تُرقَّم الغرف بالتسلسل بدءًا من هذا الرقم.",
      previewRange:
        "{count, plural, one {تُضاف الغرفة {first}} two {تُضاف غرفتان: {first} إلى {last}} few {تُضاف # غرف: {first} إلى {last}} many {تُضاف # غرفة: {first} إلى {last}} other {تُضاف # غرفة: {first} إلى {last}}}",
      previewFloor: "الطابق {floor}",
      previewSleeps: "تتسع لـ {count}",
      previewBeds:
        "{count, plural, one {سرير واحد في كل غرفة} two {سريران في كل غرفة} few {# أسرّة في كل غرفة، من A إلى {last}} many {# سريرًا في كل غرفة، من A إلى {last}} other {# سرير في كل غرفة، من A إلى {last}}}",
      previewIncomplete: "أدخل رقم أول غرفة لترى ما سيُنشأ.",
      addHeading: "ما الغرف التي تضيفها؟",
      addWhatTitle: "ما هي؟",
      addNumbersTitle: "أي أرقام؟",
      addWhereTitle: "أين توجد؟",
      addCount:
        "{count, plural, one {إضافة غرفة} two {إضافة غرفتين} few {إضافة # غرف} many {إضافة # غرفة} other {إضافة # غرفة}}",
      firstNumberInvalid:
        "استخدم أرقامًا فقط، من 1 إلى 8 خانات، مثل 101. لا تُقبل الحروف ولا الشرطات.",
      countInvalid: "أدخل عدد الغرف المراد إضافتها، من 1 إلى 60.",
      capacityInvalid: "أدخل رقمًا من 1 إلى {max}.",
      floorInvalid: "أدخل طابقًا من -20 إلى 200، أو اتركه فارغًا.",
      buildingInvalid: "استخدم 60 حرفًا على الأكثر.",
      taken:
        "الغرفة {name} موجودة بالفعل في هذا العقار، لذلك لم تُضف أي غرفة. غيّر الرقم الأول أو عدد الغرف حتى لا يتكرر أي رقم.",
      notPermitted:
        "إضافة الغرف تتطلب الصلاحية «{permission}» ودورك لا يتضمنها. اطلب ممن يدير الموظفين في مؤسستك — المالكون والمديرون يستطيعون — إضافتها إلى دورك.",
      refused:
        "تعذّرت إضافة هذه الغرف الآن. أعد تحميل الصفحة؛ وإن تكرر ذلك فأخبر المالك أو أحد المديرين.",
      bedsOnlyRoom: "الغرفة وحدها هي ما يُؤجَّر بالسرير. اختر «غرفة» نوعًا.",
      invalidGeneric: "تحقق من الأرقام وحاول مجددًا.",
      discardDraft: "هل تريد تجاهل الغرف التي كنت على وشك إضافتها؟",
      discardDraftHint: "لم يُنشأ شيء بعد. ستضيع الأرقام التي كتبتها.",
      discardConfirm: "تجاهل",
      discardKeep: "متابعة التعديل",
      alreadyInUse: "مستخدمة بالفعل: {names}",
      addLargeConfirm:
        "هذه {count, number} غرفة، من {first} إلى {last}، ولا يمكن إعادة تسمية الغرفة أو إزالتها بعد ذلك. اضغط مرة أخرى لإضافتها.",
      addCountSure: "نعم، أضف {count, number} غرفة",
      added:
        "{count, plural, one {أُضيفت الغرفة {first}.} two {أُضيفت غرفتان: {first} إلى {last}.} few {أُضيفت # غرف: {first} إلى {last}.} many {أُضيفت # غرفة: {first} إلى {last}.} other {أُضيفت # غرفة: {first} إلى {last}.}}",
      statFree: "شاغرة الليلة",
      statFreeHint:
        "غرف فارغة الآن وليس عليها حجز لهذه الليلة. يشمل صف «شاغرة» في تقويم الغرف أيضًا الغرف التي يغادرها ضيفها اليوم.",
      roomMap: "خريطة الغرف",
      roomColumn: "الغرف",
      roomList: "قائمة الغرف",
      roomDetails: "تفاصيل الغرفة",
      blockNeedsPermission:
        "إغلاق الغرفة أو إعادة فتحها يتطلب الإذن «{permission}» وليس في دورك. اطلب ممن يدير الموظفين في منظمتك إضافته إلى دورك.",
      reportStillOpen: "ما زال بإمكانك الإبلاغ عن مشكلة، فهذا يُعلم الصيانة.",
      occupiedCannotBlock:
        "يوجد ضيف في هذه الغرفة، لذا لا يمكن إغلاقها. انقل الضيف من تقويم الغرف أو سجّل مغادرته أولًا.",
      showOnCalendar: "عرض في تقويم الغرف",
      openStay: "فتح الإقامة",
      unitStateReservedLate:
        "كان هنا حجز موعد وصوله {date} ولم يسجّل أحد دخوله. سجّل دخوله، أو سجّل الحجز «عدم حضور» من صفحة الحجوزات.",
      reservedLateBadge: "لم يصل · موعده {date}",
      findRoom: "ابحث عن غرفة أو نزيل",
      showStates: "أظهر الغرف التي حالتها",
      showAll: "إظهار كل الغرف",
      noMatchTitle: "لا توجد غرف مطابقة",
      noMatchDescription:
        "لا توجد غرفة تطابق هذا البحث مع هذه المرشحات. غرف عقارك ما زالت موجودة.",
      targetHidden: "الغرفة {room} مخفية بسبب المرشحات التي حددتها.",
      noRoomsReadOnly:
        "لم تُضف أي غرف إلى هذا العقار بعد. يستطيع إضافتها من يحمل دوره الصلاحية «{permission}».",
      housekeepingLink: "أيها نظيفة وأيها متسخة؟ افتح التدبير الفندقي",
      refresh: "تحديث",
    },
    housekeeping: {
      subtitle: "كل الغرف في {property}",
      noRoomsTitle: "لا توجد غرف بعد",
      noRoomsDescription:
        "تظهر هنا الغرف المضافة من شاشة الغرف، مع ما إذا كانت كل غرفة تحتاج إلى تنظيف.",
      statRooms: "الغرف",
      statDirty: "متسخة",
      statClean: "نظيفة",
      statInspected: "تم فحصها",
      statReady: "جاهزة للتأجير",
      room: "الغرفة",
      location: "الموقع",
      status: "الحالة",
      changed: "آخر تغيير",
      occupancy: "الإشغال",
      dirty: "متسخة",
      clean: "نظيفة",
      inspected: "تم فحصها",
      notRecorded: "لم تُسجَّل بعد",
      inHouse: "نزيل مقيم",
      vacant: "شاغرة",
      outOfService: "خارج الخدمة",
      beds: "{count, plural, zero {لا أسرّة} one {سرير واحد} two {سريران} few {# أسرّة} many {# سريرًا} other {# سرير}}",
      floorNumber: "الطابق {floor}",
      markClean: "تعيين كنظيفة",
      markInspected: "تعيين كمفحوصة",
      markDirty: "تعيين كمتسخة",
      saving: "جارٍ الحفظ…",
      marked:
        "{count, plural, zero {لم تُحدَّث أي غرفة} one {تم تحديث غرفة واحدة} two {تم تحديث غرفتين} few {تم تحديث # غرف} many {تم تحديث # غرفة} other {تم تحديث # غرفة}}",
      refused: "تعذّر تحديث هذه الغرف. تعرض اللوحة الآن ما يمكنك تغييره.",
      invalid: "اختر ما بين غرفة واحدة وستين غرفة.",
      readOnly:
        "يمكنك رؤية جميع الغرف هنا دون تغييرها. يمكن للمدير منح دورك صلاحية تحديث حالة الغرف.",
      roomActions: "إجراءات {room}",
      actions: "الإجراءات",
      inspectionTitle: "فحص الغرف بعد التنظيف",
      inspectionHint:
        "عند التفعيل، تنتظر الغرفة المنظَّفة حتى يعلّمها أحدهم كمفحوصة قبل تأجيرها مجددًا. تغيير هذا الإعداد لا يغيّر حالة أي غرفة.",
      organizationDefault: "للمؤسسة بأكملها",
      thisProperty: "لهذه المنشأة",
      useDefault: "استخدام إعداد المؤسسة ({value})",
      on: "مفعّل",
      off: "معطّل",
      flow: "المراحل التي تمر بها الغرفة",
      flowReady: "جاهزة للتأجير",
      saved: "تم الحفظ",
      settingRefused: "تعذّر تغيير هذا الإعداد. ما تراه الآن هو المطبَّق.",
      defaultNeedsReach:
        "ينطبق هذا على جميع المنشآت، لذا لا يغيّره إلا المالك أو دور يصل إلى جميع المنشآت.",
      awaitingInspection: "بانتظار الفحص",
      inspectionReadOnlyOn:
        "الغرفة المنظَّفة في هذه المنشأة تنتظر الفحص قبل أن تصبح جاهزة للتأجير. يمكن للمدير تغيير هذا.",
      inspectionReadOnlyOff:
        "الغرفة المنظَّفة في هذه المنشأة جاهزة للتأجير دون فحص. يمكن للمدير تغيير هذا.",
      todayColumn: "اليوم",
      priorityArrival: "وصول اليوم",
      priorityInspect: "وصول · فحص",
      priorityLeaving: "تُخلى اليوم",
      floorFilter: "الطابق",
      selectAllRooms: "تحديد جميع الغرف ({count, number}) في هذا الفلتر",
      noFloor: "بلا طابق",
      neverMarked: "لم تُعلَّم بعد",
      reportProblem: "الإبلاغ عن مشكلة",
      reportFault: {
        eyebrow: "الإبلاغ عن مشكلة",
        lead: "يفتح هذا أمر عمل على لوحة الصيانة للعطل في هذه الغرفة، وتبقى في اللوحة نفسها.",
        outOfOrder: "إذا كان لا بد من إخراج الغرفة من الخدمة،",
        fullReport: "فاستخدم نموذج البلاغ الكامل.",
        hint: "صِف المشكلة بثلاثة أحرف على الأقل",
        submit: "إبلاغ",
        submitting: "جارٍ الإبلاغ…",
        raised: "تم الإبلاغ برقم MT-{number}.",
        done: "تم",
        invalid:
          "صِف المشكلة بين ٣ و٢٠٠ حرف، ويمكن أن تصل التفاصيل إلى ٢٠٠٠ حرف.",
        refused:
          "الإبلاغ عن مشكلة في الغرفة يحتاج إلى صلاحيتي خدمة الغرف والصيانة معًا.",
      },
      turnoverTab: "بعد المغادرة",
      stayoverTab: "تنظيف الغرف المشغولة · {count}",
      stayoverTile: "الغرف المشغولة",
      stayoverDue: "المستحقة",
      stayoverDone: "نُظّفت اليوم",
      stayoverSchedule: "الجدول",
      stayoverAllDone: "نُظّفت جميع الغرف المشغولة لهذا اليوم.",
      stayoverReadOnly:
        "يمكنك رؤية هذه الغرف دون تعليمها كمنظَّفة. يمكن للمدير منح دورك إذن تحديث حالة الغرف.",
      stayoverBlockFilter: "المبنى",
      stayoverAllBlocks: "كل المباني",
      stayoverAllFloors: "كل الطوابق",
      noBlock: "بلا مبنى",
      stayoverGroupProgress: "نُظّف {done} من {total}",
      stayoverPeople:
        "{count, plural, one {شخص واحد في الغرفة} two {شخصان في الغرفة} few {# أشخاص في الغرفة} many {# شخصًا في الغرفة} other {# شخص في الغرفة}}",
      stayoverCleanedToday: "نُظّفت اليوم",
      stayoverOverdue:
        "{count, plural, one {متأخرة يومًا واحدًا} two {متأخرة يومين} few {متأخرة # أيام} many {متأخرة # يومًا} other {متأخرة # يوم}}",
      stayoverDueToday: "مستحقة اليوم",
      stayoverLastCleaned: "آخر تنظيف {date}",
      stayoverSince: "مقيمون منذ {date}",
      stayoverUndoRoom: "التراجع عن تنظيف {room}",
      stayoverUndo: "تراجع",
      stayoverMarkRoom: "تعليم {room} كمنظَّفة",
      stayoverMark: "تعليم كمنظَّفة",
      stayoverRefused: "تعذّر تسجيل ذلك. تعرض القائمة الآن الحالة الصحيحة.",
      stayoverEmptyTitle: "لا غرف مشغولة مستحقة للتنظيف",
      stayoverEmptyDescription:
        "تظهر هنا الغرفة التي يقيم فيها شخص في اليوم الذي يحين فيه تنظيفها. في هذه المنشأة: {schedule}.",
      cadenceNone: "بلا جدول تنظيف",
      cadenceEvery:
        "{count, plural, one {كل يوم} two {كل يومين} few {كل # أيام} many {كل # يومًا} other {كل # يوم}}",
      cadenceWeekly: "كل أسبوع يوم {day}",
      stayoverSettingsTitle: "تنظيف الغرف المشغولة",
      stayoverSettingsHint:
        "كم مرة تُنظَّف غرفة يقيم فيها شخص. تستحق الغرف التنظيف وفق هذا الجدول وتظهر تحت «تنظيف الغرف المشغولة» في شاشة التدبير الفندقي. لا يتأثر التنظيف بعد المغادرة.",
      stayoverKindDefault: "اتباع الافتراضي ({value})",
      stayoverFollowsDefault: "يتبع الافتراضي",
      stayoverKindNone: "أبدًا",
      stayoverKindInterval: "كل بضعة أيام",
      stayoverKindWeekly: "مرة في الأسبوع",
      stayoverEvery: "كل",
      stayoverOn: "في يوم",
      stayoverApplies: "المطبَّق في هذه المنشأة: {schedule}.",
      stayoverSave: "حفظ الجدول",
    },
    maintenance: {
      heading:
        "المشكلات المُبلَّغ عنها هنا، والغرف التي تُخرجها من الخدمة، والمعدات التي تُصان وفق خطة.",
      newRequest: "طلب جديد",
      requestsTab: "الطلبات",
      settingsTab: "إعدادات الصيانة",
      statOpen: "مفتوحة",
      statUrgent: "عاجلة",
      statOutOfOrder: "خارج الخدمة",
      statDone: "منجزة خلال 30 يومًا",
      reference: "MT-{number}",
      bedInRoom: "السرير {bed} · {room}",
      outOfOrder: "خارج الخدمة",
      backOn: "يعود {date}",
      overdueSince: "كان يُفترض أن يعود {date}",
      notAssigned: "غير مُسنَد",
      noLongerHere: "{name} (لم يعد في هذا العقار)",
      formerStaff: "موظف سابق",
      emptyColumn: "لا شيء هنا",
      noRequestsTitle: "لا طلبات في {property}",
      noRequestsDescription:
        "عندما يتعطل شيء، أبلغ عنه هنا أو من شاشة الغرف. يمكن لأي شخص في العقار الإبلاغ.",
      readOnly:
        "يمكنك رؤية كل الطلبات. نقلها وإسنادها وإلغاؤها يتطلب صلاحية إدارة الصيانة.",
      sheetReadOnly:
        "يمكنك قراءة هذا الطلب لكن لا يمكنك تغييره. التغيير يتطلب صلاحية إدارة الصيانة.",
      attachments: {
        title: "الصور والمستندات",
        empty: "لم يُرفق أي ملف بهذا الطلب بعد.",
        add: "إضافة صورة أو ملف PDF",
        sending: "جارٍ الرفع…",
        caption: "وصف (اختياري)",
        hint: "JPEG أو PNG أو WebP أو PDF، بحد أقصى {max} لكل ملف. يمكنك إفلات الملفات هنا.",
        open: "فتح {name}",
        by: "{who}، {when} · {size}",
        added:
          "{count, plural, zero {لم يُضف أي ملف.} one {أُضيف ملف واحد.} two {أُضيف ملفان.} few {أُضيفت # ملفات.} many {أُضيف # ملفًا.} other {أُضيف # ملف.}}",
        tooLarge: "الحد الأقصى للملف {max}.",
        wrongType: "يمكن إرفاق ملفات JPEG وPNG وWebP وPDF فقط.",
        refused:
          "ليست لديك صلاحية إرفاق ملفات بهذا الطلب، أو لم يعد ضمن نطاقك.",
        invalid: "لم يُقبل الملف: إما فارغ أو ليس من النوع الذي يدّعيه.",
        unavailable: "تخزين الملفات غير مفعّل في هذا التثبيت.",
        failed: "تعذّر رفع الملف. تحقق من اتصالك وحاول مرة أخرى.",
        loadFailed: "تعذّرت قراءة الملفات. أعد تحميل الصفحة.",
      },
      filterPriority: "الأولوية",
      filterAssignee: "المُسنَد إليه",
      allPriorities: "كل الأولويات",
      everyone: "الجميع",
      unassigned: "غير مُسنَدة",
      outOfOrderOnly: "خارج الخدمة فقط",
      showCancelled: "إظهار الملغاة",
      moveTo: "نقل إلى {state}",
      cardActions: "إجراءات MT-{number}",
      openRequest: "فتح MT-{number}",
      reportedBy: "أبلغ عنه {who}",
      reportedByPlan: "أنشأته خطة الصيانة الدورية",
      reportedOn: "تاريخ الإبلاغ: {when}",
      where: "المكان",
      details: "التفاصيل",
      noDetails: "لم تُذكر تفاصيل.",
      assignee: "مُسنَد إلى",
      priority: "الأولوية",
      state: "الحالة",
      cancelReason: "سبب الإلغاء",
      outOfOrderSince: "منذ {when}",
      heldAfterDone:
        "تم الإنجاز، وتبقى الغرفة خارج الخدمة حتى يعيدها أحدهم إلى الخدمة.",
      assign: "إسناد",
      reopen: "إعادة فتح",
      cancelRequest: "إلغاء الطلب",
      cancelTitle: "إلغاء MT-{number}؟",
      cancelHint:
        "ألغِ فقط ما أُبلغ عنه خطأً أو ما ليس عطلًا. وإذا أُصلح شيء فانقله إلى «منجز» بدلًا من ذلك.",
      reason: "السبب",
      reasonPlaceholder: "أُبلغ عنه مرتين",
      keep: "الإبقاء عليه",
      takeOutOfOrder: "إخراج الغرفة من الخدمة",
      takeOutHint:
        "لن يتمكن أحد من بيعها أو تسجيل دخول أي نزيل إليها حتى تعود إلى الخدمة.",
      expectedBack: "العودة المتوقعة (اختياري)",
      returnToService: "إعادة إلى الخدمة",
      returnHint: "تصبح الغرفة متاحة مجددًا. ولا تعود أنظف مما كانت عليه.",
      note: "ملاحظة (اختيارية)",
      notePlaceholder: "تم الفحص ويعمل",
      reportTitle: "الإبلاغ عن مشكلة",
      reportDescription:
        "يمكن لأي شخص في المنشأة أن يبلّغ. لا يُرسَل إشعار لأحد: يظهر الطلب في هذه اللوحة، وتتحدّث اللوحة كلما عاد إليها أحد.",
      searchRequests: "ابحث في الطلبات",
      searchPlaceholder: "الرقم أو العنوان أو الغرفة أو الشخص",
      mine: "المُسندة إليّ",
      assignToMe: "أسندها إليّ",
      reportedAge: "أُبلِغ عنه {age}",
      movedAge: "نُقل إلى هنا {age}",
      doneReturnsRoom:
        "عند الإنجاز تعود {room} إلى البيع أيضًا، بحالة {state}.",
      doneKeepsRoomOut:
        "عند الإنجاز تبقى {room} خارج الخدمة حتى يؤكد ذلك من يملك صلاحية إعادة الغرف.",
      doneHoldsRoom:
        "عند الإنجاز تبقى {room} خارج الخدمة حتى يعيدها أحد إلى الخدمة.",
      noMatchTitle: "لا يوجد طلب مطابق",
      noMatchDescription: "لا شيء يطابق المرشحات التي حددتها.",
      showAllRequests: "عرض كل الطلبات",
      alreadyOpenForRoom: "مفتوح بالفعل لهذه الغرفة",
      saveForProperty: "حفظ لهذه المنشأة",
      saveForOrganization: "حفظ لكل المنشآت",
      unsavedChanges: "لديك تغييرات لم تُحفظ بعد.",
      discardChanges: "تجاهل التغييرات",
      confirmOrgTitle: "هل تريد تغيير الإعداد الافتراضي للمؤسسة؟",
      orgChangeLine:
        "يتغيّر الإعداد الافتراضي للمؤسسة في {setting} من «{from}» إلى «{to}».",
      orgChangeNote:
        "يسري التغيير على الإجراء التالي فقط، ولا يسري أبدًا على غرفة خارج الخدمة بالفعل.",
      confirmOrgChange: "تغيير الإعداد الافتراضي",
      keepEditing: "متابعة التعديل",
      whatIsWrong: "ما المشكلة؟",
      whatPlaceholder: "مصرف الدش مسدود",
      moreDetails: "التفاصيل (اختيارية)",
      unit: "الغرفة أو السرير",
      chooseUnit: "اختر غرفة أو سريرًا",
      howUrgent: "ما مدى الاستعجال؟",
      assignTo: "إسناد إلى",
      decideLater: "القرار لاحقًا",
      outOfOrderSwitch: "إخراجها من الخدمة حتى تُصلح",
      unitBlocked: "هذه الغرفة محجوبة، فهي لا تُباع أصلًا.",
      alreadyOut: "خارج الخدمة بالفعل",
      send: "إرسال الطلب",
      saving: "جارٍ الحفظ…",
      save: "حفظ",
      close: "إغلاق",
      impactTitle: "هناك من يتأثر",
      impactInHouse: "{guest} يقيم في {unit} حتى {date}.",
      impactInHouseOpen: "{guest} يقيم في {unit}.",
      impactBooking: "{guest} محجوز في {unit} ابتداءً من {from}.",
      impactChangeBooking: "تعديل الحجز",
      impactOpenBooking: "افتح الحجز",
      aGuest: "ضيف",
      impactHint: "لن يُلغى أو يُنقل أي شيء. سيحتاج المكتب الأمامي إلى نقلهم.",
      confirmOutOfOrder: "إخراجها من الخدمة على أي حال",
      reportHeading: "ما الذي يحتاج إلى إصلاح؟",
      reportHintMissing: "اختر غرفة أو معدّة واكتب ما العطل.",
      reported: "أُرسل الطلب MT-{number}.",
      saved: "تم الحفظ.",
      returned: "عادت الغرفة إلى الخدمة.",
      heldElsewhere: "أُفرج عنها، وما زال طلب آخر يبقي الغرفة خارج الخدمة.",
      stillOut:
        "تم الإنجاز. تبقى الغرفة خارج الخدمة حتى يؤكد ذلك من يملك صلاحية إعادة الغرف.",
      refused: "لم يتم ذلك. تعرض الصفحة الآن الوضع الحالي.",
      invalid: "هناك خطأ في النموذج.",
      stale: "نقل شخص آخر هذا الطلب أولًا. حالته الآن {state}.",
      blocked: "هذه الغرفة محجوبة، فلا يمكن إخراجها من الخدمة.",
      needsAssignee:
        "أسند الطلب إلى شخص أولًا. يطلب هذا العقار إسنادًا قبل بدء العمل.",
      outOfReach: "هذا الشخص لا يعمل في هذا العقار.",
      needsReturnPermission:
        "إعادة الغرفة إلى الخدمة تتطلب صلاحية إخراج الغرف من الخدمة.",
      settingsTitle: "كيف تعمل الصيانة هنا",
      settingsHint:
        "تتبع المنشأة مؤسستها ما لم تحدد غير ذلك. لا يتغير شيء حتى تضغط حفظ، ويسري التغيير على الإجراء التالي فقط، لا على ما هو خارج الخدمة بالفعل.",
      assigneeRequired: "يُسند الطلب إلى شخص قبل بدء العمل",
      whenReturns: "تعود الغرفة إلى الخدمة",
      onDone: "عند إنجاز طلبها",
      onConfirmation: "فقط عندما يؤكد أحدهم",
      returnsAs: "تعود بحالة",
      organizationDefault: "الإعداد الافتراضي للمؤسسة",
      thisProperty: "هذه المنشأة",
      useDefault: "استخدام إعداد المؤسسة ({value})",
      yes: "نعم",
      no: "لا",
      settingRefused: "لم يُحفظ الإعداد.",
      defaultNeedsReach:
        "ينطبق هذا على جميع المنشآت، لذا لا يغيّره إلا المالك أو دور يصل إلى جميع المنشآت.",
      settingReadOnly: "تغيير هذا يتطلب صلاحية إدارة الصيانة.",
      reportProblem: "الإبلاغ عن مشكلة",
      equipmentTab: "المعدات",
      planTab: "خطة الصيانة الدورية",
      addEquipment: "إضافة معدات",
      editEquipment: "تعديل المعدات",
      equipmentName: "الاسم",
      equipmentNamePlaceholder: "غسالات",
      category: "الفئة",
      categoryPlaceholder: "الغسيل",
      whereIs: "مكانها",
      atRoom: "في غرفة",
      atPlace: "في مكان آخر",
      place: "المكان",
      placePlaceholder: "غرفة الغسيل",
      interval: "الصيانة كل (أشهر)",
      intervalHint: "اتركه فارغًا إن لم تكن لها صيانة دورية.",
      equipmentHeading: "ما الذي نتتبعه؟",
      equipmentHintMissing: "اكتب اسمًا وفئة وحدّد مكانه.",
      lastServiced: "آخر صيانة",
      nextService: "الصيانة التالية",
      notScheduled: "غير مجدولة",
      neverServiced: "لم تُصَن بعد",
      retire: "إخراج من الاستخدام",
      restore: "إعادة إلى الاستخدام",
      retired: "خارج الاستخدام",
      showRetired: "إظهار ما هو خارج الاستخدام",
      noEquipmentTitle: "لا معدات في {property}",
      noEquipmentDescription:
        "سجّل ما يحتاج إلى صيانة ويمكن أن يتعطل — الغلايات والمصاعد والآلات — وخطط لصيانته.",
      equipmentReadOnly: "تعديل السجل يتطلب صلاحية إدارة المعدات.",
      noPlanTitle: "لا شيء مجدول",
      noPlanDescription:
        "حدّد فترة صيانة لعنصر في قسم المعدات فيظهر هنا حسب موعد صيانته التالية.",
      daysOverdue:
        "{count, plural, one {متأخرة يومًا واحدًا} two {متأخرة يومين} few {متأخرة # أيام} many {متأخرة # يومًا} other {متأخرة # يوم}}",
      dueToday: "مستحقة اليوم",
      inDays:
        "{count, plural, one {خلال يوم واحد} two {خلال يومين} few {خلال # أيام} many {خلال # يومًا} other {خلال # يوم}}",
      everyMonths:
        "{count, plural, one {كل شهر} two {كل شهرين} few {كل # أشهر} many {كل # شهرًا} other {كل # شهر}}",
      createWorkOrder: "إنشاء أمر عمل",
      workOrderOpen: "أمر العمل MT-{number} مفتوح",
      workOrderTitle: "صيانة: {name}",
      service: "صيانة دورية",
      equipment: "المعدات",
      noEquipmentChosen: "بدون معدات",
      noRoomChosen: "بدون غرفة",
      chooseRoomOrEquipment: "اختر غرفة أو معدات أو كليهما.",
      costTitle: "التكلفة",
      cost: "المبلغ",
      vendor: "المنفِّذ",
      vendorPlaceholder: "بوغاز تكنيك",
      noCost: "لم تُسجَّل تكلفة",
      chargeTitle: "تحميل الضيف التكلفة",
      chargeHint: "سطر في حساب الضيف. يُلغى الخطأ من الحساب نفسه.",
      guest: "الضيف",
      chooseGuest: "اختر ضيفًا",
      amount: "المبلغ",
      charge: "تحميل",
      noChargeable: "لا أحد ممن أقاموا في هذه الغرفة لديه حساب مفتوح.",
      reversedCharge: "أُلغي",
      inHouseNow: "مقيم",
      leftOn: "غادر {date}",
      loading: "جارٍ التحميل…",
      chargeUnavailable: "تعذّر تحميل الضيوف الآن. حاول مرة أخرى.",
      actions: "الإجراءات",
      change: "تعديل",
      conditions: {
        working: "تعمل",
        due: "حان موعد الصيانة",
        overdue: "الصيانة متأخرة",
        fault: "معطلة",
      },
      states: {
        new: "جديد",
        in_progress: "قيد التنفيذ",
        waiting_for_parts: "بانتظار قطع الغيار",
        done: "منجز",
        cancelled: "ملغى",
      },
      priorities: {
        urgent: "عاجل",
        this_week: "هذا الأسبوع",
        can_wait: "يمكن أن ينتظر",
      },
      returnAs: {
        dirty: "متسخة",
        clean: "نظيفة",
        inspected: "مفحوصة",
      },
    },

    analytics: {
      rangeToday: "اليوم",
      range7d: "آخر 7 أيام",
      range30d: "آخر 30 يومًا",
      rangeMonth: "الشهر",
      rangeSelectorLabel: "الفترة الزمنية",
      financialsMaskedNotice:
        "تُعرض أرقام الإيرادات فقط للموظفين الذين يديرون الأموال. اسأل مديرك إن احتجتَ إليها.",
      cash: "نقدًا",
      card: "بطاقة ائتمان",
      bankTransfer: "تحويل بنكي",
      other: "أخرى",
      month: {
        navigation: "شهر التقرير",
        previousMonth: "الشهر السابق",
        nextMonth: "الشهر التالي",
        monthToDate:
          "من بداية الشهر حتى اليوم · أُغلق {closed} من {total} يومًا",
        openNote:
          "يحتسب الإشغال كل يوم حتى الآن. الإيرادات والنِّسَب التي تقسمها تشمل الأيام المغلقة فقط: تُحتسب رسوم الليلة عند إغلاق يومها، ولم يُغلق يوم اليوم بعد.",
        asOf: "حتى {date}. يُحتسب التصحيح في الليلة التي يصحّحها، لذا قد يتغيّر شهر سابق.",
        noActivityTitle: "لم يحدث شيء في {month}",
        noActivityDescription:
          "لم تكن للمنشأة أي إقامة أو رسوم حتى ذلك الحين، لذا لا توجد نِسَب تُعرض. عدم حدوث شيء لا يعني صفرًا.",
        notFoundTitle: "التحليلات غير متاحة لهذه المنشأة",
        notFoundDescription:
          "قد لا تكون التحليلات مفعّلة في هذه المنشأة، أو قد لا تملك صلاحية الوصول إليها.",
        headline: "المؤشرات الرئيسية",
        occupancy: "الإشغال",
        occupancyArithmetic: "{occupied} مشغولة ÷ {available} ليلة متاحة",
        occupancyNone: "لا توجد ليالٍ متاحة، فلا شيء يُقسَم.",
        adr: "متوسط السعر اليومي (ADR)",
        adrArithmetic: "{revenue} إيرادات الغرف ÷ {nights} ليلة ضيوف محتسبة",
        adrNone: "لا توجد ليالي ضيوف محتسبة بعد، فلا شيء يُقسَم.",
        revPar: "الإيراد لكل ليلة متاحة (RevPAR)",
        revParArithmetic: "{revenue} إيرادات الغرف ÷ {nights} ليلة متاحة",
        revParNone: "لم يُغلق أي يوم بعد، فلا شيء يُقسَم.",
        againstPrior: "مقابل {month}: {value}",
        pointsChange: "{value} نقطة",
        sameElapsedDays: "مقارنةً بالأيام المنقضية نفسها من {month}.",
        noPrior: "لم يحدث شيء في {month}، فلا شيء للمقارنة معه.",
        noPriorWithin:
          "لم يحدث شيء في {month} خلال {days, plural, one {اليوم الأول} two {اليومين الأولين} other {الأيام الـ# الأولى}}، وهي الأيام المقابلة لهذا الشهر حتى الآن، فلا شيء للمقارنة معه.",
        revenue: "الإيرادات",
        roomNightsCharged: "ليالي الغرف المحتسبة",
        corrections: "التصحيحات (ليالٍ مُلغاة)",
        netRoomRevenue: "صافي إيرادات الغرف",
        otherRevenue: "إيرادات أخرى (صافي)",
        totalRevenue: "إجمالي الإيرادات",
        collected: "المُحتسَب والمحصَّل",
        revenueBooked: "الإيرادات المُحتسبة",
        moneyCollected: "المبالغ المحصَّلة",
        owedChange: "التغيّر في ما يدين به الضيوف",
        owedChangeNote:
          "الإيرادات المحتسبة مطروحًا منها المبالغ المحصَّلة: الرقم الموجب يعني أن الضيوف مدينون بأكثر مما كانوا عليه في بداية الشهر. هذا ليس تقرير ذمم مدينة.",
        collectedByMethod: "المحصَّل بحسب الطريقة",
        nights: "الليالي",
        availableNights: "الليالي المتاحة",
        occupiedNights: "الليالي المشغولة",
        guestNights: "ليالي الضيوف",
        residentNights: "ليالي المقيمين",
        residentNote:
          "لا تُحتسب ليالي المقيمين ليالي غرف، لذا تُظهر المنشأة ذات ليالي المقيمين الكثيرة إيرادات غرف منخفضة هنا.",
        days: "يومًا بيوم",
        dayCol: "اليوم",
        occupiedCol: "الليالي المشغولة",
        occupancyCol: "الإشغال",
        revenueCol: "إيرادات الغرف",
        openDay: "يوم مفتوح",
        notYetCharged: "لم تُحتسب بعد",
        monthTotal: "المجموع",
        unitTypes: "حسب نوع الوحدة",
        unitTypeCol: "نوع الوحدة",
        unitTypeNote:
          "تُنسب كل ليلة إلى نوع الوحدة التي أُقيمت فيها. مجموع الصفوف يساوي الأرقام أعلاه.",
        adrCol: "ADR",
        uncharged: "ليالٍ بلا رسوم",
        unchargedNote:
          "الليالي المشغولة في الأيام المغلقة التي لا يغطيها أي رسم ليلة غرفة، وأسبابها. أعداد فقط، بلا مبالغ.",
        unchargedNone: "كل ليلة مشغولة في الأيام المغلقة محتسبة.",
        unchargedNights:
          "{n, plural, one {ليلة واحدة} two {ليلتان} few {# ليالٍ} many {# ليلة} other {# ليلة}}",
        unchargedReason: {
          resident: "إقامة مقيم، لا تُحاسَب بسعر الليلة",
          unpriced: "لا سعر على الحجز",
          billing_unavailable: "الفوترة غير متاحة هنا",
          no_folio: "لا يوجد حساب",
          folio_closed: "الحساب مغلق",
          currency: "مسعَّر بعملة أخرى",
          not_yet_charged: "لم تُحتسب بعد",
        },
        showDay: "تفاصيل {date}",
        dayDescription: "الإقامات التي شغلت وحدة في هذه الليلة.",
        dayOpenNote: "لم يُغلق هذا اليوم بعد. تُحتسب لياليه عند إغلاقه.",
        dayStays: "الإقامات",
        dayNoStays: "لم يكن أحد مقيمًا في هذه الليلة.",
        dayCharged: "ليالي الضيوف المحتسبة",
        nightCharged: "محتسبة",
        noGuestName: "الاسم غير معروض",
        dayCorrections: "تصحيحات ليالي هذا اليوم",
        correctionPosted: "سُجّل في {date}",
        dayNavigation: "اليوم",
        previousDay: "اليوم السابق",
        nextDay: "اليوم التالي",
        closedOf: "أُغلق {closed} من {total} يومًا",
        closedOfOne: "أُغلق {closed} من يوم واحد",
        monthToDateOne: "من بداية الشهر حتى اليوم · أُغلق {closed} من يوم واحد",
        openNoteNoMoney: "يحتسب الإشغال كل يوم حتى الآن، أُغلق أم لم يُغلق.",
        incompleteBadge:
          "ناقص · لم يُغلق {unclosed} من {total} يومًا منذ {since} قط",
        incompleteNote:
          "يحتسب الإشغال كل الأيام. الإيرادات والنِّسَب التي تقسمها تشمل الأيام المغلقة فقط، لذا فهي أقل من الواقع.",
        incompleteNoteNoMoney:
          "يحتسب الإشغال كل الأيام، بما فيها الأيام التي لم تُغلق قط.",
        waiting:
          "{count, plural, zero {لا أيام} one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}} بانتظار الإغلاق.",
        noFiguresYet: "لم يُغلق أي يوم بعد، فلا أرقام إيرادات.",
        closeDayLink: "إغلاق اليوم",
        closeDayWho: "يغلقها المكتب الأمامي أو أحد المديرين.",
        beforeOpening: "قبل الافتتاح",
        understated:
          "{count, plural, zero {لا ليالٍ مشغولة} one {ليلة مشغولة واحدة} two {ليلتان مشغولتان} few {# ليالٍ مشغولة} many {# ليلة مشغولة} other {# ليلة مشغولة}} بلا رسوم، لذا فهذا الرقم أقل من الواقع.",
        seeUncharged: "ليالٍ بلا رسوم",
        revenueUnknown:
          "{count, plural, zero {لا ليالٍ مشغولة} one {ليلة مشغولة واحدة} two {ليلتان مشغولتان} few {# ليالٍ مشغولة} many {# ليلة مشغولة} other {# ليلة مشغولة}} بلا رسوم، فلا إيراد يمكن حسابه.",
        noClosedDays: "لم يُغلق أي يوم بعد، فلا إيرادات لعرضها.",
        showDays: "عرض الأيام ({count})",
        hideDays: "إخفاء الأيام",
        openBooking: "افتح الحجز {reference}",
        openFolio: "افتح الفاتورة",
        unchargedAction:
          "افتح أول يوم لترى أي الحجوزات، ثم افتح حجزًا لإضافة سعره.",
        unchargedFirstDay: "أول يوم: {date}",
      },
      window: {
        today: "اليوم",
        "7d": "آخر 7 أيام",
        "30d": "آخر 30 يومًا",
        span: "{from} – {to}",
        noActivityTitle: "لم يحدث شيء في هذه الفترة",
      },
    },

    portfolio: {
      subtitle: "{organization}: كل المنشآت جنبًا إلى جنب.",
      asOf: "الأرقام حتى {when}",
      listLabel: "المنشآت جنبًا إلى جنب",
      occupancyTitle: "الإشغال عبر المنشآت",
      coverage: "حُسبت في {reporting} من {total} منشآت",
      notReporting: "غير متاحة في أي منشأة",
      moneyOwedTitle: "المبالغ المستحقة",
      moneyOwedNote: "أرصدة الحسابات المفتوحة، سطر لكل عملة",
      maintenanceTitle: "الصيانة المفتوحة",
      maintenanceNote: "طلبات لم تُنجز بعد",
      cardOccupancy: "الإشغال",
      businessDate: "يوم العمل {date}",
      noSellableUnits: "لا وحدات قابلة للبيع",
      arrivals: "وصول متبقٍ اليوم",
      departures: "مغادرة متبقية اليوم",
      maintenance: "طلبات الصيانة المفتوحة",
      moneyOwed: "المبالغ المستحقة",
      hidden: "مخفي",
      unavailable: "غير متاح",
      withheld: "لا تُعرض أرقام هذه المنشأة لأن التحليلات غير مفعّلة فيها.",
      moneyHiddenNotice:
        "المبالغ المستحقة مخفية. تظهر فقط لمن يستطيع إدارة الحسابات، في المنشآت التي فُعّل فيها الإصدار.",
      open: "افتح {property}",
      oneTitle: "لا شيء للمقارنة بعد",
      oneDescription:
        "لديك منشأة واحدة: {property}. تظهر المنشآت جنبًا إلى جنب هنا عندما تُسند إليك أكثر من واحدة. اسأل المالك إن كان ينبغي إسناد منشأة أخرى إليك.",
      oneDescriptionStaffAdmin:
        "{property} هي المنشأة الوحيدة التي تصل إليها. إن كان في مؤسستك منشأة أخرى فامنح حسابك الوصول إليها من صفحة الفريق؛ تظهر المنشأتان جنبًا إلى جنب هنا بمجرد وصولك إلى كلتيهما.",
      openPeople: "افتح الفريق",
      noneTitle: "لا منشأة للعرض",
      noneDescription: "لا تصل إلى أي منشأة في هذه المؤسسة.",
      goToToday: "اذهب إلى اليوم",
      tooLargeTitle: "منشآت أكثر من أن تُقارَن",
      tooLargeDescription:
        "تصل إلى {count} منشأة وهذه الصفحة تقارن {max} على الأكثر. لا يُقتطع شيء بصمت، لذلك لا تُعرض أي مقارنة.",
      failedTitle: "تعذّر عرض المحفظة",
      failedDescription:
        "حدث خطأ أثناء قراءة منشآتك. أعد المحاولة، وإن تكرر فأبلغ المسؤول.",
      retry: "أعد المحاولة",
      sort: {
        label: "ترتيب حسب",
        name: "الاسم",
        occupancy: "الأقل إشغالًا",
        money: "الأكثر مستحقات",
        maintenance: "الأكثر صيانة مفتوحة",
        arrivals: "الأكثر وصولًا متبقيًا",
      },
      view: {
        label: "العرض",
        cards: "بطاقات",
        table: "جدول",
      },
      refresh: "تحديث",
      refreshing: "جارٍ التحديث…",
      unitsInUse: "{occupied} من {sellable} وحدة مشغولة",
      openList: "{label} في {property}: افتح القائمة",
      colProperty: "المنشأة",
    },

    guestExperience: {
      heading: "تجربة وطلبات الضيوف",
      subheading:
        "طلبات الضيوف والمقيمين: من يتولاها، ومدى استعجالها، ومنذ متى تنتظر.",
      newRequest: "طلب جديد",
      allRequests: "كل الطلبات",
      tabOpen: "المفتوحة",
      tabAll: "الكل",
      openRequests: "الطلبات المفتوحة",
      resolvedRequests: "المغلقة",
      cancelRequest: "إلغاء الطلب",
      keepRequest: "إبقاء الطلب",
      close: "إغلاق",
      cancelConsequence:
        "يُغلق الطلب كملغى بهذا السبب. لا يُرسل شيء إلى الضيف. يمكن إعادة فتحه لاحقًا.",
      resolveConsequence:
        "يُغلق الطلب كمحلول. لا يُرسل شيء إلى الضيف. يمكن إعادة فتحه لاحقًا.",
      searchPlaceholder: "ابحث بالرقم أو العنوان أو الغرفة أو الضيف",
      title: "العنوان",
      details: "التفاصيل",
      category: "الفئة",
      priority: "الأولوية",
      status: "الحالة",
      room: "الغرفة",
      guest: "الضيف",
      assignee: "المكلف",
      unassigned: "غير مسند",
      reportedAt: "وقت الطلب",
      resolvedAt: "وقت الإنجاز",
      actions: "الإجراءات",
      categories: {
        housekeeping: "التدبير الفندقي",
        maintenance: "الصيانة",
        amenities: "مستلزمات الغرفة",
        front_desk: "الاستقبال",
        other: "أخرى",
      },
      priorities: {
        low: "منخفضة",
        normal: "عادية",
        high: "عالية",
        urgent: "عاجلة",
      },
      statuses: {
        new: "جديد",
        in_progress: "قيد التنفيذ",
        resolved: "تم الحل",
        cancelled: "ملغي",
      },
      markInProgress: "بدء المعالجة",
      resolve: "إنجاز الطلب",
      reopen: "إعادة فتح",
      cancelReason: "سبب الإلغاء",
      cancelReasonPlaceholder: "وضح سبب إلغاء الطلب...",
      resolutionNotes: "ملاحظات الحل",
      resolutionNotesPlaceholder: "الإجراء الذي تم اتخاذه لإنجاز الطلب...",
      createDialogTitle: "تسجيل طلب خدمة جديد",
      createDialogDesc: "تسجيل طلب خدمة جديد لغرفة أو ضيف في المنشأة.",
      createHeading: "ماذا يحتاج الضيف؟",
      createHintMissing: "اكتب ما يحتاجه الضيف في بضع كلمات.",
      reasonHintMissing: "اكتب السبب في 3 أحرف على الأقل.",
      titlePlaceholder: "مثال: طلب مناشف إضافية",
      detailsPlaceholder: "تفاصيل أو تعليمات إضافية...",
      selectCategory: "اختر الفئة",
      selectPriority: "اختر الأولوية",
      selectRoom: "اختر الغرفة (اختياري)",
      noRoom: "بدون غرفة",
      submit: "حفظ الطلب",
      cancelling: "جارٍ الإلغاء...",
      saving: "جارٍ الحفظ...",
      emptyTitle: "لا توجد طلبات بعد",
      nothingOpenTitle: "لا يوجد طلب مفتوح",
      nothingOpenDesc:
        "{count, plural, zero {لا توجد طلبات محلولة أو ملغاة} one {طلب واحد محلول أو ملغى} two {طلبان محلولان أو ملغيان} few {# طلبات محلولة أو ملغاة} many {# طلبًا محلولًا أو ملغى} other {# طلب محلول أو ملغى}}.",
      showClosed: "عرض الطلبات المغلقة",
      noMatchTitle: "لا يوجد طلب مطابق",
      noMatchDesc: "لا شيء يطابق البحث والمرشحات التي حددتها.",
      showAll: "عرض كل الطلبات",
      filterAssignee: "المُسندة إلى",
      filterCategory: "الفئة",
      everyone: "أي شخص",
      mine: "المُسندة إليّ",
      allCategories: "كل الفئات",
      urgentOpen: "عاجلة ومفتوحة",
      urgentFilterHint: "عرض الطلبات العاجلة فقط",
      requestLogged: "تم تسجيل الطلب رقم {number}.",
      showOpenRequests: "عرض الطلبات المفتوحة",
      urgentFilterOn: "تُعرض الطلبات العاجلة فقط. اخترها مرة أخرى لعرض الكل.",
      assignTo: "إسناد إلى",
      assignToMe: "أسندها إليّ",
      invalidRequest:
        "هناك خطأ في النموذج. يجب ألا يقل العنوان أو السبب عن 3 أحرف.",
      refusedRequest: "ليست لديك صلاحية لفعل ذلك هنا.",
      unavailableRequest:
        "تغيّر هذا الطلب أو لم يعد متاحًا لك. تعرض القائمة الآن الوضع الحالي.",
      resolvedCannotCancel: "لا يمكن إلغاء طلب محلول. أعد فتحه أولًا.",
      cancelledReopensToNew: "لا يمكن إعادة فتح الطلب الملغى إلا كطلب جديد.",
      manageNotice:
        "يمكنك تسجيل طلبات جديدة هنا. العمل عليها — البدء بها أو إسنادها أو حلّها أو إلغاؤها — يتطلب صلاحية إدارة طلبات الضيوف.",
      viewOnlyNotice:
        "يمكنك الاطلاع على طلبات الضيوف هنا ولكن لا يمكنك تسجيلها أو العمل عليها.",
      occupantInRoom: "النزيل الحالي: {guest}. يُسجَّل الطلب باسمه.",
      roomEmptyNow: "لا أحد مقيم في هذه الغرفة الآن.",
      emptyDesc: "لم يتم تسجيل أي طلبات خدمة لهذه المنشأة حتى الآن.",
    },

    auditLog: "سجل التدقيق",
    auditLogFor: "آخر الإجراءات في",
    noAuditTitle: "لا توجد سجلات بعد",
    auditNotPermittedTitle: "لا يمكنك قراءة سجل التدقيق",
    auditNotPermittedDescription:
      "قراءة سجل التدقيق صلاحية مستقلة تُستخدم في المنشآت التي عُيّنت فيها. يمكن لمن يدير الفريق أن يمنحك من شاشة الفريق دورًا يتضمنها، أو أن يضيف صلاحية «قراءة سجل التدقيق» إلى دورك إن كان دورًا أنشأته مؤسستك، أو أن يعيّنك في منشأة إن لم تكن معيّنًا في أي منشأة.",
    auditNotHereTitle: "لا يمكنك قراءة سجل التدقيق في هذه المنشأة",
    auditNotHereDescription: "يتيح لك دورك قراءته من هنا:",
    noAuditDescription:
      "يظهر هنا أي تسجيل وصول أو مغادرة أو رسم أو إلغاء فور حدوثه.",
    when: "متى",
    what: "ماذا",
    who: "من",
    why: "لماذا",
    subject: "الموضوع",
    context: "التفاصيل",
    contextKey: "الحقل",
    contextValue: "القيمة",
    noContext: "لا يحمل هذا السجل تفاصيل إضافية.",
    you: "أنت",
    noReason: "لا يلزم سبب",
    actorUnnamed: "عضو فريق معرَّف بالمعرّف",
    auditWhere: "أين",
    auditOrganizationWide: "المؤسسة كلها",
    auditFilters: "تصفية سجل التدقيق",
    auditActionFilter: "الإجراء",
    auditAnyAction: "كل الإجراءات",
    auditProperty: "المنشأة",
    auditEveryProperty: "كل المنشآت التي تصل إليها",
    auditFrom: "من",
    auditTo: "إلى",
    auditPeriod: "الفترة",
    auditFromEmpty: "الأقدم",
    auditToEmpty: "الأحدث",
    auditPickFrom: "اختر اليوم الأول",
    auditPickTo: "اختر اليوم الأخير",
    auditSpanDays:
      "{count, plural, one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}",
    auditPresetLast7: "آخر 7 أيام",
    auditPresetLast30: "آخر 30 يومًا",
    auditPresetThisMonth: "هذا الشهر",
    auditSearch: "بحث",
    auditSearchHint: "ضيف أو غرفة أو زميل أو سبب أو ما جرى",
    auditSearchTooShort: "اكتب حرفين على الأقل للبحث.",
    auditApply: "تطبيق",
    auditClearFilters: "مسح الفلاتر",
    auditOlder: "سجلات أقدم",
    auditNewest: "العودة إلى الأحدث",
    auditMatching:
      "{n, plural, zero {لا سجلات} one {سجل واحد} two {سجلان} few {# سجلات} many {# سجلًا} other {# سجل}}",
    auditNoMatchesTitle: "لا شيء يطابق هذه الفلاتر",
    auditNoMatchesDescription:
      "وسّع نطاق التواريخ أو اختر إجراءً آخر أو امسح الفلاتر. يجد البحث الضيوف والغرف والزملاء والأسباب وأسماء ما جرى.",
    auditRecordMissingTitle: "لا يمكن فتح هذا السجل",
    auditRecordMissingDescription:
      "إما أنه غير موجود أو أنه ليس سجلًا يحق لك قراءته.",
    auditLocalTime:
      "كل وقت معروض بتوقيت المنشأة التي حدث فيها؛ والسجلات الخاصة بالمؤسسة كلها تستخدم توقيت هذه المنشأة.",
    auditYes: "نعم",
    auditNo: "لا",
    auditNone: "لا يوجد",
    auditNotSet: "غير محدد",
    auditFromTo: "{from} ← {to}",
    auditSearchCapped:
      "يذكر بحثك أكثر من {max} ضيفًا أو غرفة أو زميلًا، فلا تظهر السجلات الخاصة بالبقية. ابحث بشيء أدق لتتأكد من العثور على ما تريد.",
    auditSubjectOnly: "عرض كل سجل يخص {subject}",
    auditSubjectAlso: "والحجز والإقامة والفوليو التي ترتبط به.",
    auditShowAll: "عرض كل السجلات",
    auditHistoryLink: "كل السجلات الخاصة بهذا",
    auditExportLink: "تصدير سجل التدقيق",
    auditWhenIn: "الوقت ({clock})",
    auditClockOf: "بتوقيت \u2068{place}\u2069",
    auditReasonMissing: "لم يُسجَّل سبب",
    auditWhenEach: "الوقت (بتوقيت كل مكان)",
    auditChangedTo: "تغيّر إلى",
    auditInspectionFollowsOrganization: "إعداد المؤسسة",
    auditContext: {
      returnNumber: "رقم المرتجع",
      valueMinor: "القيمة",
      taxVarianceMinor: "فرق الضريبة",
      thresholdMinor: "حد الموافقة",
      beforeMinor: "قبل",
      afterMinor: "بعد",
      paymentTermsDays: "شروط الدفع (أيام)",
      closedShort: "أُغلق ناقصًا",
      matchStatus: "نتيجة المطابقة",
      orderStatus: "حالة الأمر",
      movementType: "نوع الحركة",
      deltaMilli: "التغيّر في الكمية (بالألف من الوحدة)",
      quantityMilli: "الكمية المنقولة (بالألف من الوحدة)",
      priceMinor: "السعر",
      lineTotalMinor: "قيمة الصنف",
      discountMinor: "الخصم",
      wasDiscountMinor: "الخصم السابق",
      qtyMilli: "الكمية لكل حصة (بالألف من الوحدة)",
      lines: "الأصناف",
      context: "الخدمة",
      available: "متاح للبيع",
      tracksStock: "يخصم من المخزون",
      priceChanged: "تغيّر السعر",
      stockTracked: "المخزون مُتتبَّع",
      stockWasIssued: "سُحب المخزون",
      stockIssues: "حركات المخزون المسجّلة",
      counted: "عدد الأصناف المعدودة",
      uom: "وحدة القياس",
      locationType: "نوع الموقع",
      adjustments: "عدد التعديلات",
      active: "قيد الاستخدام",
      amountMinor: "المبلغ",
      balanceMinor: "الرصيد عند الإغلاق",
      totalGrossMinor: "إجمالي الراتب الإجمالي",
      totalNetMinor: "إجمالي صافي الراتب",
      employeeId: "الموظف",
      workedMinutes: "مدة العمل (بالدقائق)",
      leaveFrom: "بداية الإجازة",
      leaveTo: "نهاية الإجازة",
      contractType: "نوع العقد",
      hasSystemAccess: "لديه صلاحية دخول النظام",
      terminatedOn: "آخر يوم عمل",
      period: "فترة الرواتب",
      employeeCount: "عدد الموظفين المدفوع لهم",
      included: "عدد الكشوف في الملف",
      employerCostMinor: "تكلفة صاحب العمل",
      unpaidLeaveDays: "أيام الإجازة بدون أجر",
      runKind: "نوع الكشف",
      grossMinor: "الإجمالي",
      method: "طريقة الدفع",
      payslipsAlreadyPaid: "كشوف مدفوعة سابقًا",
      description: "الوصف",
      stayId: "الإقامة",
      folioId: "الفوليو",
      accommodationUnitId: "الوحدة",
      guestId: "الضيف",
      guestCreated: "سجل ضيف جديد",
      guestChosen: "ضيف اختاره المكتب",
      startsOn: "الوصول",
      endsOn: "المغادرة",
      from: "من",
      to: "إلى",
      role: "الدور",
      added: "الصلاحيات المضافة",
      removed: "الصلاحيات المحذوفة",
      permissions: "الصلاحيات",
      propertyIds: "المنشآت",
      properties: "المنشآت",
      propertyId: "المنشأة",
      userId: "عضو الفريق",
      name: "الاسم",
      names: "الأسماء",
      key: "مفتاح الدور",
      holders: "من يحملون الدور",
      unitIds: "الوحدات",
      unitType: "نوع الوحدة",
      capacity: "السعة",
      building: "المبنى",
      floor: "الطابق",
      admits: "تقبل",
      letByTheBed: "يُؤجَّر بالسرير",
      hadBeenBlockedFor: "سبب الإغلاق السابق",
      status: "الحالة",
      previousStatus: "الحالة السابقة",
      assigneeId: "المُسنَد إليه",
      bedCount: "عدد الأسرة",
      businessDate: "يوم العمل",
      bytes: "حجم الملف",
      contentType: "نوع الملف",
      departmentKey: "القسم",
      shiftLabel: "الوردية",
      openTaskCount: "المهام المنقولة",
      earlyDeparture: "غادر قبل اليوم المخطط",
      effectiveFrom: "ساري من",
      equipmentId: "المعدات",
      source: "مصدره",
      trade: "التخصص",
      severity: "درجة الأهمية",
      requiresAcknowledgment: "طُلب إقرار",
      quantity: "الكمية",
      expectedBackOn: "العودة المتوقعة",
      fields: "الحقول المتغيرة",
      folioClosed: "أُغلق الفوليو",
      folioReopened: "أُعيد فتح الفوليو",
      format: "نوع الملف",
      fromAmountMinor: "السعر السابق",
      fromStartsOn: "الوصول السابق",
      toStartsOn: "الوصول الجديد",
      fromEndsOn: "المغادرة السابقة",
      toEndsOn: "المغادرة الجديدة",
      fromUnitId: "الغرفة السابقة",
      toUnitId: "الغرفة الجديدة",
      fromTime: "وقت الوصول المتوقع السابق",
      toTime: "وقت الوصول المتوقع الجديد",
      grossPayMinor: "الأجر الإجمالي",
      kind: "النوع",
      number: "الرقم",
      paymentMethod: "طريقة الدفع",
      plannedEndsOn: "المغادرة المخططة",
      priority: "الأولوية",
      rangeFrom: "التواريخ من",
      rangeTo: "التواريخ إلى",
      reasonKind: "نوع السبب",
      reservationId: "الحجز",
      resourceTypes: "مجموعات البيانات",
      returnAs: "حالة الغرفة عند إعادتها",
      nightsCharged: "الليالي المحتسبة عند المغادرة",
      code: "الرمز",
      rateBps: "النسبة (نقاط أساس)",
      isInclusive: "شاملة في السعر",
      appliesToCategory: "تنطبق على",
      isActive: "قيد الاستخدام",
      category: "الفئة",
      defaultAmountMinor: "المبلغ الافتراضي",
      netMinor: "المبلغ قبل الضريبة",
      taxMinor: "الضريبة",
      receiptNumber: "رقم الإيصال",
      label: "الاسم",
      openingFloatMinor: "النقد الافتتاحي",
      expectedCashMinor: "النقد المتوقع",
      countedCashMinor: "النقد المعدود",
      varianceMinor: "الفرق",
      stepKey: "الخطوة",
      brandName: "اسم العلامة",
      typography: "الخط",
      terminology: "المصطلحات",
      labels: "المصطلحات المتغيّرة",
      emailSender: "مرسل البريد",
      domain: "النطاق",
      hostname: "اسم المضيف",
      accentColor: "لون التمييز",
      moduleKey: "الوحدة",
      capabilityKey: "الميزة",
      configKey: "الإعداد",
      scopeType: "النطاق",
      scopeKey: "مفتاح النطاق",
      facilityType: "نوع المنشأة",
      endpointMode: "طريقة الإرسال",
      enabled: "مفعّل",
      eventKind: "نوع البلاغ",
      documentType: "نوع وثيقة الهوية",
      documentKind: "نوع المستند",
      documentNumber: "رقم المستند",
      fiscalYear: "السنة المالية",
      seriesPrefix: "بادئة السلسلة",
      wasStatus: "الحالة السابقة",
      recordCategory: "فئة السجل",
      retentionDays: "مدة الاحتفاظ (أيام)",
      wasRetentionDays: "المدة السابقة (أيام)",
      requestType: "نوع الطلب",
      dueOn: "موعد الرد",
      anonymized: "تمت إزالة الهوية",
      minPoints: "النقاط المطلوبة",
      entryKind: "نوع القيد",
      pointsDelta: "النقاط",
      viaPortal: "طلبه الضيف عبر البوابة",
      resourceKind: "نوع المورد",
      resourceId: "المورد",
      charged: "حُمّل على الفوليو",
      reversed: "عُكس الرسم",
      scopeCount: "عدد النطاقات",
      instalments: "الأقساط",
      instalmentsAdded: "الأقساط المضافة",
      instalmentsWithdrawn: "الأقساط المسحوبة",
      revision: "المراجعة",
      totalMinor: "الإجمالي",
      fileName: "الملف",
      adults: "البالغون",
      children: "الأطفال",
      bookingSource: "المصدر",
      rooms: "الغرف",
      ready: "صفوف جاهزة",
      wrong: "صفوف تحتاج تصحيحًا",
      skipped: "موجودة مسبقًا",
      imported: "تم استيرادها",
      refused: "مرفوضة",
      left: "لم تُستورد",
      roomNightsCharged: "ليالي الغرف المحتسبة",
      roomNightsNotCharged: "ليالي الغرف غير المحاسَب عليها",
      roomWasNotReady: "لم تكن الغرفة جاهزة عند تسجيل الوصول",
      night: "الليلة",
      present: "حاضر",
      absent: "غائب",
      fromNight: "أول ليلة من الإجازة",
      toNight: "آخر ليلة من الإجازة",
      setting: "الإعداد",
      servicedOn: "تاريخ الصيانة",
      title: "العنوان",
      unitId: "الغرفة",
      unitName: "اسم الغرفة",
    },
    auditAction: {
      reservation: {
        created: "تم أخذ حجز",
        checked_in: "تم تسجيل الوصول",
        check_in_reversed: "تم سحب تسجيل الوصول",
        cancelled: "أُلغي الحجز",
        no_show: "سُجِّل عدم الحضور",
        amended: "عُدِّل الحجز",
        arrival_time_changed: "عُدِّل وقت الوصول المتوقع",
        reinstated: "أُعيد تفعيل الحجز",
        quote_confirmed: "تحوّل عرض السعر إلى حجز",
        quote_lapsed: "أُفرج عن عرض سعر منتهٍ",
      },
      booking_group: {
        created: "أُخذ حجز مجموعة",
      },
      guest: {
        identity_document_revealed: "أُظهر رقم وثيقة الهوية",
        guardian_alerts_turned_off: "أُوقفت تنبيهات ولي الأمر",
        guardian_alerts_turned_on: "فُعّلت تنبيهات ولي الأمر",
        updated: "عُدّل ملف الضيف",
        legal_hold_set: "وُضع حجز قانوني على ضيف",
        legal_hold_released: "رُفع الحجز القانوني عن ضيف",
        anonymized: "جُهّل سجل الضيف",
        merged: "دُمج سجلا ضيف",
      },
      stay: {
        checked_out: "تم تسجيل المغادرة",
        check_out_reversed: "تم التراجع عن المغادرة",
        departure_changed: "تغيّر موعد المغادرة",
        moved: "نُقل النزيل",
      },
      folio: {
        charge_posted: "تم إدراج رسم",
        payment_posted: "تم تسجيل دفعة",
        line_reversed: "تم عكس بند",
        closed: "تم إغلاق الفوليو",
        reopened: "أُعيد فتح الفوليو",
        refund_posted: "سُجّل استرداد",
        discount_posted: "طُبّق خصم",
        credit_posted: "طُبّق رصيد",
        split_opened: "فُتحت فاتورة ثانية",
        charge_transferred: "نُقل رسم إلى فاتورة أخرى",
        transfer_reversed: "أُلغي نقل الرسم",
        receipt_issued: "صدر إيصال",
      },
      staff: {
        invited: "تمت دعوة عضو فريق",
        invitation_renewed: "تم تجديد رابط الدعوة",
        invitation_accepted: "تم قبول الدعوة",
        readded: "أُعيد عضو الفريق",
        role_changed: "تم تغيير الدور",
        role_permissions_changed: "تم تغيير صلاحيات الدور",
        property_assigned: "تم التعيين في منشأة",
        property_unassigned: "تم إلغاء التعيين من منشأة",
        revoked: "تم إلغاء العضوية",
        revoke_undone: "تم التراجع عن إلغاء العضوية",
        role_defined: "تم تعريف دور",
        role_retired: "تم سحب الدور",
        role_reinstated: "تمت إعادة الدور",
      },
      unit: {
        added: "تمت إضافة غرفة أو سرير",
        blocked: "تم إغلاق الغرفة أو السرير",
        unblocked: "تم فتح الغرفة أو السرير",
        admits_changed: "تغيّر من تقبل الغرفة",
        taken_out_of_order: "أُخرجت الغرفة من الخدمة",
        returned_to_service: "أُعيدت الغرفة إلى الخدمة",
      },
      housekeeping: {
        status_changed: "تم تغيير حالة الغرفة",
        inspection_set: "تم تغيير إعداد الفحص بعد التنظيف",
        stayover_cleaned: "تم تنظيف غرفة مشغولة",
        stayover_undone: "تم التراجع عن تنظيف غرفة مشغولة",
        stayover_set: "تم تغيير جدول تنظيف الغرف المشغولة",
      },
      business_day: { closed: "أُغلق اليوم", reopened: "أُعيد فتح اليوم" },
      property: { configured: "تم تغيير إعدادات المنشأة" },
      organization: { configured: "تمت إعادة تسمية المؤسسة" },
      price_list: { changed: "تم تغيير أسعار الليلة" },
      data_export: {
        requested: "طُلب تصدير بيانات",
        downloaded: "نُزّل تصدير بيانات",
      },
      import: {
        started: "بدأ الاستيراد",
        finished: "اكتمل الاستيراد",
        stopped: "أُوقف الاستيراد",
        discarded: "أُهملت معاينة الاستيراد",
      },
      maintenance_request: {
        reported: "أُبلغ عن مشكلة",
        moved: "نُقل الطلب",
        cancelled: "أُلغي الطلب",
        assigned: "أُسند الطلب",
        prioritised: "تغيرت الأولوية",
        hold_released: "أُفرج عن الغرفة وما زال طلب آخر يحجزها",
        costed: "سُجّلت التكلفة",
        guest_charged: "حُمّل الضيف تكلفة الضرر",
        escalated: "رُفع إلى أمر عمل",
        vendor_assigned: "أُسند أمر العمل إلى مورّد",
        part_recorded: "سُجّلت قطعة غيار",
        attachment_added: "أُرفق ملف بطلب",
      },
      announcement: {
        published: "نُشر إعلان",
        ended: "أُنهي إعلان",
      },
      portal_info: {
        changed: "تغيّرت معلومات البوابة",
      },
      maintenance_vendor: {
        added: "أُضيف مورّد",
        changed: "عُدّل مورّد",
        retired: "سُحب مورّد من القائمة",
        reinstated: "أُعيد مورّد إلى القائمة",
      },
      task: {
        created: "أُنشئت مهمة",
        status_changed: "تغيّرت حالة المهمة",
        updated: "عُدّلت المهمة",
        assigned: "أُسندت المهمة",
        commented: "أُضيف تعليق إلى مهمة",
      },
      shift_handover: {
        created: "كُتبت ملاحظة تسليم الوردية",
        acknowledged: "أُقرّت ملاحظة تسليم الوردية",
      },
      maintenance_setting: {
        changed: "تغير إعداد الصيانة",
      },
      maintenance_equipment: {
        added: "أُضيفت معدات",
        changed: "عُدّلت المعدات",
        retired: "أُخرجت المعدات من الاستخدام",
        restored: "أُعيدت المعدات إلى الاستخدام",
        serviced: "صينت المعدات",
      },
      employee: {
        registered: "تم تسجيل موظف",
        updated: "تم تحديث سجل الموظف",
        wage_changed: "تم تسجيل تغيير الأجر",
        terminated: "انتهت خدمة الموظف",
      },
      leave: {
        approved: "تمت الموافقة على إجازة",
        declined: "رُفضت إجازة",
      },
      payroll_run: {
        approved: "اعتُمد كشف الرواتب",
        adjusted: "كُتب كشف تسوية",
        bank_file_exported: "صُدِّر ملف التحويل البنكي",
        statutory_exported: "صُدِّر الملخص النظامي",
      },
      payroll: {
        reversed: "عُكس كشف الرواتب",
      },
      payroll_payout: {
        pending: "سُجلت دفعة قيد الانتظار",
        paid: "سُجلت دفعة مدفوعة",
        failed: "سُجلت دفعة فاشلة",
      },
      deduction_rule: {
        revised: "عُدّلت قاعدة خصم",
      },
      kbs_settings: {
        saved: "تم حفظ إعدادات KBS",
      },
      kbs_identity: {
        revealed: "قراءة رقم الهوية لإعداد بلاغ KBS",
      },
      kbs_dispatch: {
        recorded: "تم إعداد بلاغ KBS",
        moved: "تغيّرت حالة بلاغ KBS",
      },
      gib_series: {
        configured: "تم إعداد سلسلة المستندات",
      },
      gib_document: {
        issued: "تم إصدار مستند e-Arşiv/e-Fatura",
        moved: "تغيّرت حالة المستند",
        cancelled: "تم إلغاء المستند",
      },
      kvkk_retention: {
        set: "تم تحديد مدة الاحتفاظ",
      },
      kvkk_request: {
        opened: "تم تسجيل طلب KVKK",
        resolved: "تم الرد على طلب KVKK",
      },
      fnb: {
        outlet_created: "أُضيفت نقطة بيع",
        outlet_changed: "تغيّرت نقطة بيع",
        menu_item_created: "أُضيف صنف إلى القائمة",
        menu_item_changed: "تغيّر صنف في القائمة",
        modifier_created: "أُضيف خيار إلى القائمة",
        modifier_changed: "تغيّر خيار في القائمة",
        recipe_line_set: "عُيّن مكوّن في وصفة",
        recipe_line_removed: "أُزيل مكوّن من وصفة",
        meal_plan_created: "أُضيفت خطة وجبات",
        meal_plan_changed: "تغيّرت خطة وجبات",
        stay_meal_plan_assigned: "مُنح نزيل خطة وجبات",
        stay_meal_plan_ended: "انتهت خطة وجبات نزيل",
        order_opened: "فُتح طلب",
        line_added: "أُضيف صنف إلى طلب",
        line_voided: "أُلغي صنف في طلب",
        order_fired: "أُرسل الطلب إلى المطبخ",
        discount_applied: "طُبّق خصم على طلب",
        order_settled: "سُدِّد الطلب",
        order_voided: "أُلغي الطلب",
      },
      time_entry: {
        approved: "اعتُمد سجل حضور",
        recorded: "سُجّل سجل حضور",
        corrected: "صُحّح سجل حضور",
      },
      branding: {
        changed: "تغيّرت الهوية البصرية",
        reset: "أُعيدت الهوية البصرية إلى الافتراضي",
        domain_added: "أُضيف نطاق مخصّص",
        domain_verified: "تم التحقق من النطاق المخصّص",
        domain_disabled: "عُطّل النطاق المخصّص",
        property_override_changed: "تغيّرت هوية العقار",
      },
      storefront: {
        listing_saved: "حُفظت صفحة الواجهة العامة",
      },
      configuration: {
        default_locale_changed: "تغيّرت اللغة الافتراضية",
        capability_changed: "تم تبديل ميزة العقار",
        setting_changed: "تغيّرت قيمة الإعداد",
      },
      webhook_endpoint: {
        registered: "أُضيفت نقطة استقبال ويب هوك",
        updated: "عُدّلت نقطة استقبال ويب هوك",
        secret_rotated: "دُوِّر سرّ توقيع ويب هوك",
        removed: "أُزيلت نقطة استقبال ويب هوك",
        test_sent: "أُرسل حدث اختبار",
      },
      failed_operation: {
        retried: "أُعيدت محاولة إرسال فاشل",
        cancelled: "أُوقفت محاولات إرسال فاشل",
        resolved: "عُلِّم إرسال فاشل كمحلول",
      },
      resident_leave: {
        granted: "مُنحت إجازة",
        ended: "انتهت الإجازة مبكرًا",
        cancelled: "أُلغيت الإجازة",
        request_declined: "رُفض طلب الإجازة",
      },
      roll_call: {
        recorded: "أُخذ التحضير",
        corrected: "صُحّح جواب التحضير",
      },
      attendance_setting: { changed: "تغيّر موعد العودة إلى السكن" },
      tax_rule: {
        created: "أُضيفت قاعدة ضريبة",
        changed: "عُدّلت قاعدة ضريبة",
      },
      charge_item: {
        created: "أُضيف بند إلى الكتالوج",
        changed: "عُدّل بند في الكتالوج",
      },
      deposit: {
        captured: "أُخذ مبلغ تأمين",
        deducted: "خُصم من التأمين",
        refunded: "أُعيد مبلغ التأمين",
        applied_to_folio: "طُبّق التأمين على الفاتورة",
      },
      cashier_shift: {
        opened: "فُتحت وردية الصندوق",
        closed: "أُغلقت وردية الصندوق",
      },
      onboarding: {
        step_saved: "حُفظت خطوة الجاهزية للتشغيل",
      },
      ledger: {
        entry_reversed: "عُكس قيد يومية",
        manual_entry_posted: "سُجّل قيد تسوية",
        period_created: "أُنشئت فترة محاسبية",
        period_closed: "أُقفلت فترة محاسبية",
        period_reopened: "أُعيد فتح فترة محاسبية",
      },
      ar: {
        invoice_recorded: "سُجّلت فاتورة عميل",
        payment_recorded: "سُجّلت دفعة عميل",
        invoice_voided: "أُلغيت فاتورة عميل",
      },
      ap: {
        bill_recorded: "سُجّلت فاتورة مورّد",
        payment_recorded: "سُجّلت دفعة لمورّد",
        bill_voided: "أُلغيت فاتورة مورّد",
      },
      crm: {
        account_created: "فُتح حساب عميل",
        account_updated: "تغيّر حساب عميل",
        account_guest_linked: "رُبط نزيل بحساب",
        account_guest_unlinked: "فُصل نزيل عن حساب",
        account_group_linked: "رُبط حجز جماعي بحساب",
        account_group_unlinked: "فُصل حجز جماعي عن حساب",
        consent_recorded: "سُجّلت موافقة التسويق",
        segment_created: "أُنشئت شريحة",
        segment_updated: "تغيّرت شريحة",
        campaign_created: "أُنشئت حملة",
        campaign_updated: "تغيّرت حملة",
        campaign_cancelled: "أُلغيت حملة",
        campaign_sent: "أُرسلت حملة",
        interaction_recorded: "سُجّل تفاعل",
        feedback_recorded: "سُجّلت ملاحظة",
        feedback_answered: "أُجيب على ملاحظة",
      },
      payments: {
        gateway_configured: "ضُبطت بوابة الدفع",
        intent_created: "طُلبت دفعة عبر الإنترنت",
        intent_checkout_opened: "فُتحت صفحة الدفع",
        intent_succeeded: "نجحت الدفعة عبر الإنترنت",
        intent_failed: "فشلت الدفعة عبر الإنترنت",
        intent_cancelled: "أُلغيت الدفعة عبر الإنترنت",
        intent_reconciled: "سُجّلت الدفعة في الفاتورة",
        intent_refunded: "استُردّت الدفعة عبر الإنترنت",
        intent_unposted: "سُحبت الدفعة من الفاتورة",
        refund_unposted: "سُحب الاسترداد من الفاتورة",
        webhook_rejected: "رُفض إشعار الدفع",
        webhook_unmatched: "لم يطابق إشعار الدفع شيئاً",
        webhook_failed: "فشل إشعار الدفع",
      },
      distribution: {
        rate_plan_created: "أُنشئت خطة سعر",
        rate_plan_updated: "تغيّرت خطة سعر",
        rate_rule_created: "أُنشئت قاعدة سعر",
        rate_rule_updated: "تغيّرت قاعدة سعر",
        restriction_created: "أُضيف قيد",
        restriction_updated: "تغيّر قيد",
        restriction_removed: "أُزيل قيد",
        channel_connected: "رُبطت قناة",
        channel_updated: "تغيّر اتصال قناة",
        channel_synced: "زوملت قناة",
        channel_sync_failed: "فشلت مزامنة قناة",
        booking_imported: "استُورد حجز من قناة",
        booking_conflicted: "تعذّر قبول حجز من قناة",
      },
      loyalty: {
        tier_saved: "حُفظ مستوى ولاء",
        tier_removed: "أُزيل مستوى ولاء",
        points_recorded: "سُجّلت نقاط ولاء",
        offer_saved: "حُفظ عرض خدمة إضافية",
      },
      upsell: {
        order_requested: "طُلبت خدمة إضافية",
        order_decided: "تم البتّ في طلب خدمة إضافية",
      },
      resources: {
        resource_saved: "حُفظ مورد قابل للحجز",
        booking_made: "حُجز مورد",
        booking_closed: "أُغلق حجز مورد",
      },
      api_key: {
        created: "أُصدر مفتاح API",
        revoked: "أُلغي مفتاح API",
      },
      notification: {
        retried: "أُعيدت رسالة لم تصل إلى قائمة الإرسال",
      },
      payment_plan: {
        created: "أُنشئت خطة دفع",
        revised: "عُدّلت خطة الدفع",
      },
      inventory: {
        location_created: "أُضيف موقع مخزون",
        location_changed: "عُدّل موقع مخزون",
        item_created: "أُضيف صنف مخزون",
        item_changed: "عُدّل صنف مخزون",
        movement_posted: "سُجّلت حركة مخزون",
        movement_reversed: "عُكست حركة مخزون",
        stock_transferred: "نُقل مخزون بين موقعين",
        stock_count_started: "بدأ جرد المخزون",
        stock_count_posted: "رُحّل جرد المخزون",
        stock_count_cancelled: "أُلغي جرد المخزون",
      },
      procurement: {
        supplier_created: "أُضيف مورد",
        supplier_changed: "عُدّل مورد",
        approval_threshold_set: "حُدّد حد الموافقة",
        requisition_created: "رُفع طلب شراء",
        requisition_submitted: "أُرسل طلب الشراء للقرار",
        requisition_approved: "وُوفق على طلب الشراء",
        requisition_rejected: "رُفض طلب الشراء",
        requisition_converted: "تحوّل طلب الشراء إلى أمر",
        purchase_order_created: "أُنشئ أمر شراء",
        purchase_order_submitted: "أُرسل أمر الشراء",
        purchase_order_approved: "وُوفق على أمر الشراء",
        purchase_order_cancelled: "أُلغي أمر الشراء",
        purchase_order_closed: "أُغلق أمر الشراء",
        goods_received: "استُلمت بضائع إلى المخزون",
        goods_returned: "أُرجعت بضائع إلى المورد",
        invoice_recorded: "سُجلت فاتورة مورد",
        invoice_approved: "وُوفق على فاتورة المورد",
        invoice_disputed: "اعتُرض على فاتورة المورد",
        invoice_voided: "أُلغيت فاتورة مورد",
        invoice_booked_to_ap: "أُرسلت فاتورة المورد إلى الدائنين",
      },
    },
    auditArea: {
      bookings: "الحجوزات والإقامات",
      money: "الحسابات والأسعار",
      rooms: "الغرف والتدبير المنزلي",
      maintenance: "الصيانة",
      work: "المهام وملاحظات التسليم",
      inventory: "المخزون",
      procurement: "المشتريات",
      staff: "الفريق والأدوار",
      hr: "الموارد البشرية والرواتب",
      customers: "العملاء والتسويق",
      settings: "الإعدادات والنظام",
    },
    auditSubject: {
      reservation: "حجز",
      stay: "إقامة",
      folio: "فوليو",
      membership: "عضوية",
      role: "دور",
      property: "منشأة",
      accommodation_unit: "غرفة أو سرير",
      organization: "المؤسسة",
      maintenance_request: "طلب صيانة",
      maintenance_equipment: "المعدات",
      maintenance_vendor: "المورّد",
      announcement: "إعلان",
      task: "مهمة",
      shift_handover: "ملاحظة تسليم الوردية",
      data_export: "تصدير البيانات",
      import: "الاستيراد",
      business_day_close: "يوم العمل",
      employee: "موظف",
      leave_request: "طلب إجازة",
      payroll_run: "كشف رواتب",
      payslip: "كشف راتب",
      deduction_rule: "قاعدة خصم",
      time_entry: "سجل حضور",
      organization_brand: "الهوية البصرية للمؤسسة",
      webhook_endpoint: "نقطة استقبال ويب هوك",
      failed_operation: "إرسال فاشل",
      attendance_leave: "إجازة",
      payment_plan: "خطة دفع",
      guest: "ضيف",
      booking_group: "حجز مجموعة",
      tax_rule: "قاعدة ضريبة",
      charge_item: "بند الكتالوج",
      folio_transfer: "نقل رسم",
      cashier_shift: "وردية الصندوق",
      onboarding_step: "خطوة الجاهزية",
      journal_entry: "قيد يومية",
      accounting_period: "فترة محاسبية",
      ar_invoice: "فاتورة عميل",
      ap_bill: "فاتورة مورّد",
      brand_custom_domain: "نطاق مخصّص",
      feature_configuration: "قيمة الإعداد",
      inventory_location: "موقع مخزون",
      inventory_item: "صنف مخزون",
      inventory_movement: "حركة مخزون",
      inventory_stock_count: "جرد مخزون",
      kbs_dispatch: "بلاغ KBS",
      gib_series: "سلسلة المستندات",
      gib_document: "مستند e-Arşiv/e-Fatura",
      kvkk_retention_policy: "مدة الاحتفاظ",
      kvkk_request: "طلب KVKK",
      crm_account: "حساب عميل",
      crm_segment: "شريحة",
      crm_campaign: "حملة",
      crm_interaction: "تفاعل",
      crm_feedback: "ملاحظة",
      procurement_supplier: "مورد",
      procurement_approval_rule: "حد الموافقة",
      procurement_requisition: "طلب شراء",
      procurement_purchase_order: "أمر شراء",
      procurement_goods_receipt: "استلام بضائع",
      procurement_supplier_return: "مرتجع مورد",
      procurement_supplier_invoice: "فاتورة مورد",
      payment_gateway_config: "بوابة دفع",
      payment_intent: "دفعة عبر الإنترنت",
      payment_webhook_event: "إشعار دفع",
      rate_plan: "خطة سعر",
      rate_rule: "قاعدة سعر",
      rate_restriction: "قيد",
      channel_connection: "اتصال قناة",
      channel_booking_import: "حجز قناة",
      fnb_outlet: "نقطة بيع",
      fnb_menu_item: "صنف في القائمة",
      fnb_menu_modifier: "خيار في القائمة",
      fnb_recipe: "وصفة",
      fnb_meal_plan: "خطة وجبات",
      fnb_stay_meal_plan: "خطة وجبات نزيل",
      fnb_order: "طلب طعام",
      fnb_order_line: "صنف في طلب",
      loyalty_tier: "مستوى ولاء",
      loyalty_point_entry: "قيد نقاط ولاء",
      upsell_offer: "عرض خدمة إضافية",
      upsell_order: "طلب خدمة إضافية",
      bookable_resource: "مورد قابل للحجز",
      resource_booking: "حجز مورد",
      public_api_key: "مفتاح API",
      notification_message: "رسالة لم تصل",
    },
    attendance: {
      tonight: "الليلة، {date}",
      curfew: "موعد التحضير {time}",
      curfewNone: "بلا موعد تحضير",
      curfewDefault: "افتراضي",
      curfewPassed: "انتهى موعد التحضير",
      curfewChange: "تغيير الموعد",
      curfewTitle: "موعد التحضير",
      curfewHint:
        "بعد هذا الوقت يُحسب من لم يُنادَ عليه غائبًا. اتركه فارغًا إن لم يكن هناك موعد.",
      curfewLabel: "الوقت",
      curfewSave: "حفظ",
      curfewClear: "بلا موعد",
      curfewInvalid: "اكتب وقتًا مثل 23:00.",
      figuresLabel: "أرقام الليلة",
      figures: {
        inHouse: "في السكن",
        onLeave: "في إجازة",
        present: "حاضر",
        missing: "غائب",
        notCalled: "لم يُنادَ عليه",
      },
      figureHint: "اضغط على رقم لترى من يشملهم.",
      afterCurfew: "بعد الموعد",
      showEveryone: "إظهار الجميع",
      search: "ابحث بالاسم أو الغرفة",
      floor: "الطابق {n}",
      noFloor: "بلا طابق",
      otherRooms: "غرف أخرى",
      present: "حاضر",
      absent: "غائب",
      onLeave: "في إجازة",
      notCalled: "لم يُنادَ عليه",
      presentFor: "{name} حاضر",
      absentFor: "{name} غائب",
      markRest:
        "{count, plural, one {تسجيل الباقي حاضرًا} other {تسجيل الباقين (#) حاضرين}}",
      keyboardHint: "مفاتيح الأسهم تنتقل بين الصفوف. P للحضور وA للغياب.",
      saving: "جارٍ الحفظ…",
      leaveUntil: "في إجازة حتى ليلة {date}",
      giveLeave: "منح إجازة",
      giveLeaveFor: "منح {name} إجازة",
      backFromLeave: "عاد",
      backFromLeaveFor: "{name} عاد",
      cancelLeave: "إلغاء الإجازة",
      cancelLeaveFor: "إلغاء إجازة {name}",
      leaveDialogEyebrow: "منح إجازة",
      leaveWho: "من سيغادر؟",
      leaveWhoHint: "أي شخص في السكن الليلة.",
      leaveWhoPlaceholder: "ابحث بالاسم",
      leaveNights: "أي ليالٍ؟",
      leaveNightsHint:
        "أول ليلة وآخر ليلة خارج السكن. يعود صباح اليوم التالي لآخر ليلة.",
      leaveNightsCount:
        "{count, plural, one {ليلة} two {ليلتان} few {# ليالٍ} other {# ليلة}}",
      leaveFirst: "أول ليلة",
      leaveLast: "آخر ليلة",
      leaveEmptyFrom: "اختر",
      leaveEmptyTo: "اختر",
      leavePickFrom: "اختر أول ليلة",
      leavePickTo: "اختر آخر ليلة",
      leaveReason: "ما السبب؟",
      leaveReasonHint:
        "لا يقرؤه إلا من يملك صلاحية منح الإجازة. لا تكتب تفاصيل صحية أو عائلية إلا للحاجة.",
      leaveReasonExample: "عطلة نهاية الأسبوع مع العائلة",
      leaveSubmit: "منح الإجازة",
      leaveSubmitting: "جارٍ المنح…",
      leavesTitle: "الإجازات",
      leavesEmpty: "لا إجازات ممنوحة أو قادمة.",
      leaveResidentUnknown: "أحد المقيمين",
      leaveRange: "{from} – {to}",
      emptyTitle: "لا أحد في السكن الليلة",
      emptyHint: "يظهر هنا من سجّل وصوله.",
      noMatches: "لا نتائج مطابقة.",
      problem: {
        failed: "تعذّر الحفظ. لم يتغيّر شيء، حاول مرة أخرى.",
        refused: "تعذّر تنفيذ ذلك. ربما الصفحة قديمة، حدّثها وحاول مرة أخرى.",
        overlaps: "هذا الشخص في إجازة أصلًا في بعض هذه الليالي.",
        invalidNights: "راجع الليالي والسبب.",
        closed: "لم يعد ممكنًا إنهاء هذه الإجازة بهذه الطريقة.",
      },
    },
    closeDay: {
      at: "إغلاق اليوم في",
      dueTitle: "{date} جاهز للإغلاق",
      dueDescription:
        "انتهى اليوم عند {time}. عالج العناصر التي ما زالت مفتوحة، أو أغلقه مع ذكر السبب.",
      waiting:
        "{n, plural, zero {لا أيام تنتظر الإغلاق.} one {يوم واحد ينتظر الإغلاق.} two {يومان ينتظران الإغلاق، من {from} إلى {to}.} few {# أيام تنتظر الإغلاق، من {from} إلى {to}.} many {# يومًا تنتظر الإغلاق، من {from} إلى {to}.} other {# يوم تنتظر الإغلاق، من {from} إلى {to}.}}",
      waitingBadge:
        "{n, plural, zero {لا أيام تنتظر} one {يوم واحد ينتظر} two {يومان ينتظران} few {# أيام تنتظر} many {# يومًا تنتظر} other {# يوم تنتظر}}",
      businessDateNow:
        "تاريخ يوم العمل في المنشأة هو {date} ({zone}). ينتهي اليوم عند {time}.",
      oldestAgo:
        "أقدمها، {date}، كان قبل {n, plural, one {يوم واحد} two {يومين} few {# أيام} many {# يومًا} other {# يوم}} ويُغلق أولًا.",
      holdsEveryDay:
        "{n, plural, one {العنصر نفسه يُبقي كل هذه الأيام مفتوحة:} two {العنصران نفسهما يُبقيان كل هذه الأيام مفتوحة:} few {العناصر الـ # نفسها تُبقي كل هذه الأيام مفتوحة:} many {العناصر الـ # نفسها تُبقي كل هذه الأيام مفتوحة:} other {العناصر الـ # نفسها تُبقي كل هذه الأيام مفتوحة:}} {names}",
      holdsByDay: "ما يُبقي كل يوم مفتوحًا",
      dayOpen:
        "{date}: {n, plural, =0 {لا شيء مفتوح} one {عنصر واحد مفتوح} two {عنصران مفتوحان} few {# عناصر مفتوحة} many {# عنصرًا مفتوحًا} other {# عنصر مفتوح}}",
      moreDays:
        "و{n, plural, one {يوم آخر} two {يومان آخران} few {# أيام أخرى} many {# يومًا آخر} other {# يوم آخر}}",
      whatHolds:
        "لا شيء هنا يمنع الإغلاق. الوصول والمغادرة اللذان ما زالا مفتوحين يتطلبان سببًا يُسجَّل مع الإغلاق. أما ليالي الغرف والحسابات فلا تتطلب سببًا.",
      closeAll: "إغلاق الأيام الـ {n} كلها",
      closeOnly: "إغلاق {date} فقط",
      dialogAllTitle: "إغلاق {n} يومًا، من {from} إلى {to}؟",
      dialogAllQuiet:
        "لا شيء مفتوح في أي من هذه الأيام. يُغلق كل يوم على حدة، بدءًا بالأقدم.",
      dialogAllOpen:
        "{n, plural, one {عنصر واحد مفتوح في كل هذه الأيام.} two {عنصران مفتوحان في كل هذه الأيام.} few {# عناصر مفتوحة في كل هذه الأيام.} many {# عنصرًا مفتوحًا في كل هذه الأيام.} other {# عنصر مفتوح في كل هذه الأيام.}} يُغلق كل يوم على حدة، بدءًا بالأقدم، ويُسجَّل سببك مع كل واحد.",
      dialogItems: "ما زال مفتوحًا:",
      dialogCharges:
        "يحتسب الإغلاق ليلة كل ضيف لحجزه سعر؛ أما الحجز بلا سعر فلا تُحتسب ليلته.",
      partial:
        "أُغلق بعض الأيام ثم تعذّر إغلاق يوم. اضغط «تم» لتعرض الصفحة وضعها الحالي.",
      departuresViewOnly:
        "يمكنك رؤية من لا يزال مقيمًا. تسجيل المغادرة يتطلب دور مكتب الاستقبال أو المدير أو المالك.",
      expectedToday: "متوقع · لم يتأخر بعد",
      openBooking: "فتح الحجز",
      unpricedNote:
        "تُسجَّل الليلة بلا سعر على أنها لم تُحتسب عند إغلاق يومها، ولا تُحتسب عند المغادرة أيضًا.",
      preparingTitle: "{date} ما زال مفتوحًا",
      preparingDescription:
        "يمكن إغلاقه بعد {time}. أي شيء ما زال مفتوحًا أدناه سيتطلب سببًا عند إغلاق اليوم.",
      automatic:
        "اليوم الذي لم يبقَ فيه شيء مفتوح يُغلق تلقائيًا بعد انتهائه بقليل.",
      notArrivedTitle: "حجوزات لم يُسجَّل وصولها",
      notArrivedHelp:
        "سجّل عدم الحضور، أو ألغِ الحجز، أو سجّل وصولهم إن كانوا ما زالوا قادمين.",
      notDepartedTitle: "مغادرات ما زالت في المنشأة",
      notDepartedHelp:
        "سجّل مغادرتهم من هنا، أو مدّد إقامتهم إن كانوا لا يزالون مقيمين.",
      roomNightsTitle: "ليالي الغرف",
      roomNightsHelp:
        "يُحتسب عند إغلاق اليوم لكل ضيف أقام تلك الليلة ليلةٌ بالسعر الذي أُخذ به حجزه. الليالي التي لا يمكن احتسابها تُدرج هنا ولا تؤخر الإغلاق.",
      foliosTitle: "حسابات بقيت مفتوحة",
      foliosHelp:
        "ضيوف غادروا وحسابهم ما زال مفتوحًا. يُسجَّلون مع الإغلاق ولا يؤخرونه.",
      nothingOpen: "لم يبقَ شيء مفتوح.",
      stepDone: "تم",
      stepOpen:
        "{n, plural, zero {لا شيء مفتوح} one {عنصر مفتوح} two {عنصران مفتوحان} few {# عناصر مفتوحة} many {# عنصرًا مفتوحًا} other {# عنصر مفتوح}}",
      notBlocking: "لا يؤخر الإغلاق",
      roomNightsTodayHelp:
        "تُحتسب ليلة اليوم عند إغلاقه. أما ليالي الضيف المغادر التي لم يصلها إغلاق بعد فتُحتسب عند مغادرته.",
      roomNightsToCharge:
        "{n, plural, =0 {لا ليالي للاحتساب} one {ليلة واحدة للاحتساب} two {ليلتان للاحتساب} few {# ليالٍ للاحتساب} many {# ليلة للاحتساب} other {# ليلة للاحتساب}}",
      roomNightsAllCharged: "ستُحتسب كل ليالي الضيوف.",
      notChargedReason: {
        unpriced: "لا سعر على الحجز",
        no_folio: "لا يوجد حساب",
        folio_closed: "الحساب مغلق",
        currency: "مسعَّر بعملة أخرى",
        billing_unavailable: "الفوترة غير متاحة هنا",
      },
      roomNightsColumn: "ليالي الغرف",
      roomNightsNotCharged:
        "{n, plural, zero {لا شيء} one {ليلة واحدة لم تُحتسب} two {ليلتان لم تُحتسبا} few {# ليالٍ لم تُحتسب} many {# ليلة لم تُحتسب} other {# ليلة لم تُحتسب}}",
      nightsHint:
        "تحسب الليالي كل إقامة في المنشأة، بما فيها المقيمون. أما ليالي الغرف فللضيوف وحدهم: لا يُحاسَب المقيم بسعر الليلة.",
      dueOn: "الوصول المتوقع {date}",
      dueOutOn: "المغادرة المتوقعة {date}",
      leftOn: "غادر {date}",
      openArrivals: "فتح الوصول",
      openDepartures: "فتح المغادرة",
      openFolio: "فتح الحساب",
      close: "إغلاق {date}",
      closing: "جارٍ الإغلاق…",
      dialogTitle: "إغلاق {date}؟",
      dialogHeading: "هل تُغلق هذا اليوم؟",
      dialogAllHeading: "هل تُغلق {n} أيام؟",
      itemsOpenTitle:
        "{n, plural, one {بند واحد لا يزال مفتوحًا} other {# بنود لا تزال مفتوحة}}",
      itemsOpenHint: "تُسجَّل مع الإغلاق مع سببك.",
      reasonQuestion: "لماذا يُغلق اليوم مع بنود مفتوحة؟",
      reasonExample: "مثال: عولج في تدقيق الليل",
      quietTitle: "لا شيء مفتوح",
      dialogQuiet:
        "لم يبقَ شيء مفتوح. يسجّل الإغلاق حالات الوصول والمغادرة والليالي المشغولة في هذا اليوم.",
      dialogOpen:
        "{n, plural, zero {لا شيء مفتوح.} one {ما زال عنصر واحد مفتوحًا. سيُسجَّل مع الإغلاق مع سببك.} two {ما زال عنصران مفتوحين. سيُسجَّلان مع الإغلاق مع سببك.} few {ما زالت # عناصر مفتوحة. ستُسجَّل مع الإغلاق مع سببك.} many {ما زال # عنصرًا مفتوحًا. ستُسجَّل مع الإغلاق مع سببك.} other {ما زال # عنصر مفتوحًا. ستُسجَّل مع الإغلاق مع سببك.}}",
      final:
        "لا يعيد فتح يوم مغلق إلا المالك أو المدير، وفقط ما دام آخر يوم مغلق، لذا تحقّق من التاريخ قبل الإغلاق.",
      keepOpen: "ليس الآن",
      dismissed: "تم",
      reasonHint:
        "اذكر سبب إغلاق اليوم مع وجود عناصر مفتوحة. يُحفظ مع الإغلاق.",
      noPermission:
        "يمكنك رؤية هذا اليوم، لكن إغلاقه يتطلب صلاحية إغلاق اليوم، وهي لدى أدوار المالك والمدير ومكتب الاستقبال. اطلب من أحدهم.",
      alreadyClosed: "أُغلق هذا اليوم بالفعل، من مكتب آخر أو تلقائيًا.",
      reasonRequired: "ما زالت هناك عناصر مفتوحة، لذلك يلزم ذكر سبب.",
      refused:
        "لا يمكن إغلاق هذا اليوم الآن. أغلق هذه النافذة وستعرض الصفحة اليوم الذي يمكن إغلاقه.",
      recentTitle: "أيام أُغلقت مؤخرًا",
      recentEmpty: "لم يُغلق أي يوم هنا بعد.",
      reopenHint: "يمكن إعادة فتح آخر يوم مغلق، {date}، إن أُغلق بالخطأ.",
      reopenAction: "إعادة فتح {date}",
      reopening: "جارٍ إعادة الفتح",
      reopenTitle: "هل تريد إعادة فتح هذا اليوم؟",
      reopenSummary:
        "يعود اليوم مفتوحًا: يقبل التسجيل ويمكن إغلاقه من جديد. لا يُحذف الإغلاق السابق ويبقى في السجل؛ ولا تُسترد ليالي الغرف، وعند الإغلاق مجددًا تُحتسب الليالي الناقصة فقط. ولن يغلق الإغلاق التلقائي هذا اليوم من تلقاء نفسه.",
      reopenWhy: "لماذا يُعاد فتح اليوم؟",
      reopenReasonExample: "مثال: كان لا بد من تصحيح مغادرة بعد الإغلاق",
      keepClosed: "إبقاؤه مغلقًا",
      reopenNotClosed: "هذا اليوم لم يعد مغلقًا. حدّث الصفحة.",
      reopenNotLatest:
        "هذا ليس آخر يوم مغلق؛ أعد فتح اليوم الأحدث أولًا. حدّث الصفحة.",
      reopenRefused: "لا يمكن إعادة فتح هذا اليوم.",
      reopenFailed:
        "تعذّرت إعادة فتح اليوم: حدث خطأ وتم تسجيله. حاول مجددًا بعد قليل.",
      reopenDone:
        "أُعيد فتح اليوم. هو الآن بين الأيام المنتظرة للإغلاق؛ أغلقه من جديد حين يكون جاهزًا.",
      day: "اليوم",
      closedBy: "أُغلق بواسطة",
      automatically: "تلقائيًا",
      arrived: "الوصول",
      departed: "المغادرة",
      nights: "الليالي",
      leftOpen: "بقي مفتوحًا",
      foliosOpen: "حسابات مفتوحة",
    },
    picker: {
      search: "بحث…",
      noMatches: "لا توجد خيارات مطابقة.",
      clear: "مسح الاختيار",
      selectedCount:
        "{n, plural, zero {لا شيء محدد} one {واحدة محددة} two {اثنتان محددتان} few {# محددة} many {# محددة} other {# محددة}}",
      required: "اختر خيارًا للمتابعة.",
    },
    table: {
      results:
        "{n, plural, zero {لا نتائج} one {نتيجة واحدة} two {نتيجتان} few {# نتائج} many {# نتيجة} other {# نتيجة}}",
      capped: "(أحدث {n, number} من {of, number})",
      cappedHint: "البحث والفلاتر تعمل على الصفوف المحمّلة فقط.",
      perPage: "لكل صفحة",
      page: "صفحة {n, number} من {of, number}",
      first: "الصفحة الأولى",
      previous: "السابق",
      next: "التالي",
      last: "الصفحة الأخيرة",
      clearFilters: "إزالة الفلاتر",
      clearFilter: "إزالة الفلتر",
      sortAscending: "ترتيب تصاعدي",
      sortDescending: "ترتيب تنازلي",
      clearSort: "إلغاء الترتيب",
      columns: "الأعمدة",
      visibleColumns: "الأعمدة الظاهرة",
      search: "بحث",
      searchBy: "ابحث في {columns}",
      selectAllRows: "تحديد كل الصفوف",
      selectRow: "تحديد الصف",
      selectRowNamed: "تحديد {name}",
      selectHint: "حدّد صفوفًا لتنفيذ إجراء على عدة صفوف دفعة واحدة.",
      selectedCount:
        "{n, plural, zero {لا شيء محدد} one {واحدة محددة} two {اثنتان محددتان} few {# محددة} many {# محددة} other {# محددة}}",
      clearSelection: "إلغاء التحديد",
      selectAllInFilter: "تحديد كل الصفوف ({n, number}) في هذا الفلتر",
      noMatches: "لا نتائج مطابقة للفلاتر.",
      noRows: "لا توجد بيانات بعد.",
    },
    navigation: {
      today: "اليوم",
      "front-office": "المكتب الأمامي",
      reservations: "الحجوزات",
      guests: "الضيوف",
      "room-calendar": "تقويم الغرف",
      rooms: "الغرف",
      arrivals: "الوصول",
      departures: "المغادرة",
      "close-day": "إغلاق اليوم",
      "roll-call": "التحضير",
      "guest-experience": "تجربة الضيف",
      housekeeping: "التدبير الفندقي",
      maintenance: "الصيانة",
      tasks: "المهام",
      "food-and-beverage": "الأطعمة والمشروبات",
      inventory: "المخزون",
      procurement: "المشتريات",
      finance: "المالية",
      people: "الفريق",
      hr: "الموارد البشرية",
      analytics: "التحليلات",
      crm: "العملاء",
      distribution: "التوزيع",
      loyalty: "الولاء",
      resources: "الموارد",
      portfolio: "كل المنشآت",
      configuration: "الإعدادات",
      integrations: "التكاملات",
      branding: "الهوية البصرية",
      "data-export": "تصدير البيانات",
      compliance: "الامتثال (تركيا)",
      import: "الاستيراد",
      ledger: "دفتر الأستاذ",
      "audit-log": "سجل التدقيق",
    },
    screenSummary: {
      "guest-experience": "طلبات الضيوف والمقيمين والإعلانات ومتابعة الخدمة.",
      housekeeping: "جاهزية الوحدات وجدول التنظيف وتوزيع المهام.",
      "food-and-beverage":
        "الطلبات ولوحة المطبخ والقوائم والوصفات وخطط الوجبات، وتسجيل الطلب على حساب النزيل.",
      inventory:
        "حركات المخزون والجرد والمشتريات ستُبنى في إصدار لاحق، ولا يلزمك إعداد أي شيء مسبقًا.",
      procurement:
        "الموردون وطلبات الشراء وأوامر الشراء واستلام البضائع ومطابقة الفواتير ثلاثية الاتجاه.",
      people: "سجلات الموظفين والورديات والصلاحيات.",
      hr: "عقود الموظفين وجدول الورديات الأسبوعي والإجازات والرواتب الشهرية.",
      analytics: "تقارير الإشغال والإيرادات والتشغيل.",
      crm: "حسابات الشركات والوكالات وموافقة التسويق والشرائح والحملات وملاحظات النزلاء.",
      distribution:
        "خطط الأسعار والقيود واتصالات القنوات وتوقعات الإيرادات لـ 30 و60 و90 يوماً.",
      "data-export":
        "تصدير البيانات عند الطلب وفق جداول زمنية، والسجلات والتنزيلات.",
    },
    planned: "ستتوفر لاحقًا",
    plannedLead: "غير متاح بعد.",
    plannedBadge: "قريبًا",
    notEntitledTitle: "هذه الوحدة غير مشمولة في اشتراكك",
    notEntitledDescription:
      "تظهر هنا عندما تشترك مؤسستك فيها ويتم تفعيلها في المنشأة.",
    closeDialog: "إغلاق",
    dialogNoteTitle: "ملاحظة",
    dialogTagRequired: "مطلوب",
    dialogTagOptional: "اختياري",
    dialogQuickPicks: "اختيارات سريعة",
    denied: {
      notReachableTitle: "لا يمكنك فتح هذه المنشأة",
      notReachableDescription:
        "الرابط يشير إلى منشأة غير موجودة أو لم يعد لديك وصول إليها. اختر منشأة من قائمة المنشآت في الأعلى، أو ارجع إلى اليوم.",
      notSubscribedTitle: "هذه الوحدة غير مشمولة في اشتراكك",
      notSubscribedDescription:
        "اشتراك مؤسستك لا يتضمنها، لذلك لا يستطيع أحد في المؤسسة فتحها. يستطيع أحد مالكي مؤسستك أن يسأل Prizic عن إضافتها.",
      notEnabledTitle: "هذه الوحدة غير مفعّلة في هذه المنشأة",
      notEnabledDescription:
        "مؤسستك تملكها لكنها غير مفعّلة في هذه المنشأة. إن كنت تعمل في أكثر من منشأة فاختر منشأة أخرى من القائمة في الأعلى. يستطيع أحد مالكي مؤسستك أن يطلب من Prizic تفعيلها في هذه المنشأة.",
      noPermissionTitle: "دورك لا يتيح فتح هذه الصفحة",
      noPermissionDescription:
        "تحتاج {page} إلى صلاحية «{permission}» وليست ضمن دورك. اطلب ممن يدير الموظفين في مؤسستك أن يضيفها إلى دورك.",
      noPermissionAnyDescription:
        "تُفتح {page} للدور الذي يملك أيًّا من {permissions}، ودورك لا يملك أيًّا منها. إن احتجت إليها فاطلب ممن يدير الموظفين في مؤسستك أن يضيف إحداها إلى دورك.",
      permissionQuoted: "«{name}»",
      openTitle: "هذه الصفحة غير متاحة الآن",
      openDescription:
        "لم يعد هناك ما يمنعك. أعد تحميل الصفحة، وإن لم تُفتح فأبلغ المالك أو أحد المديرين.",
      notOrganizationWideTitle: "الدفتر يتطلب المؤسسة كلها",
      notOrganizationWideDescription:
        "قيود الدفتر تخص المؤسسة لا منشأة بعينها، لذلك لا تُفتح إلا لدور يملك صلاحية قراءة الدفتر ويصل إلى كل المنشآت. وصولك يقتصر على بعض المنشآت. اسأل من يدير الموظفين في مؤسستك.",
      goToToday: "الانتقال إلى اليوم",
      goToPage: "الانتقال إلى {page}",
      thisPage: "هذه الصفحة",
    },
    ledger: {
      for: "دفتر الأستاذ لدى {organization}",
      lag: "تُرحَّل القيود بعد لحظات من تسجيل رسم أو دفعة على الفوليو.",
      viewsLabel: "طرق عرض الدفتر",
      journalTab: "اليومية",
      accountsTab: "الحسابات",
      filtersLabel: "تصفية الدفتر",
      account: "الحساب",
      allAccounts: "كل الحسابات",
      source: "المصدر",
      allSources: "كل المصادر",
      currency: "العملة",
      allCurrencies: "كل العملات",
      number: "الرقم",
      date: "التاريخ",
      description: "البيان",
      amount: "المبلغ",
      sourceFolioLine: "بند فوليو",
      emptyTitle: "لا توجد قيود بعد",
      emptyDescription: "تظهر القيود هنا بعد تسجيل رسم أو دفعة على فوليو.",
      noMatchTitle: "لا توجد قيود مطابقة",
      noMatchDescription: "وسّع نطاق التواريخ أو أزل أحد عوامل التصفية.",
      older: "قيود أقدم",
      newest: "أحدث القيود",
      entryTitle: "القيد {number}",
      entryDate: "تاريخ القيد",
      postedAt: "وقت الترحيل",
      entrySource: "المصدر",
      debit: "مدين",
      credit: "دائن",
      accountColumn: "الحساب",
      balanced: "المدين يساوي الدائن: {amount}",
      openFolio: "فتح الفوليو",
      folioNotOpenable: "لا يمكنك فتح الفوليو الذي جاء منه هذا القيد.",
      entryMissingTitle: "هذا القيد غير موجود هنا",
      entryMissingDescription:
        "إما أنه غير موجود أو أنه ليس قيدًا يمكنك قراءته.",
      accountCode: "الرمز",
      accountName: "الحساب",
      accountType: "النوع",
      debits: "مدين",
      credits: "دائن",
      balance: "الرصيد",
      types: {
        asset: "أصول",
        liability: "خصوم",
        equity: "حقوق ملكية",
        revenue: "إيرادات",
        expense: "مصروفات",
      },
      accountsEmptyTitle: "لا توجد حسابات بعد",
      accountsEmptyDescription: "يُنشأ دليل الحسابات عند ترحيل أول بند فوليو.",
      inCurrency:
        "المبالغ بعملة {currency}. لا تُجمع العملات المختلفة معًا أبدًا.",
      statementsTab: "التقارير",
      periodsTab: "الفترات",
      receivablesTab: "الذمم المدينة",
      payablesTab: "الذمم الدائنة",
      cancel: "إلغاء",
      saving: "جارٍ الحفظ…",
      reason: "السبب",
      reasonHint: "يُكتب في سجل التدقيق باسمك.",
      report: "التقرير",
      from: "من",
      to: "إلى",
      asOf: "كما في",
      showReport: "عرض",
      status: "الحالة",
      allStatuses: "كل الحالات",
      total: "الإجمالي",
      opening: "الافتتاحي",
      period: "الفترة",
      closing: "الختامي",
      revenue: "الإيرادات",
      expenses: "المصروفات",
      totalRevenue: "إجمالي الإيرادات",
      totalExpenses: "إجمالي المصروفات",
      netIncome: "صافي الدخل",
      assets: "الأصول",
      liabilities: "الالتزامات",
      equity: "حقوق الملكية",
      currentEarnings: "أرباح لم تُقفل بعد في حقوق الملكية",
      totalAssets: "إجمالي الأصول",
      totalLiabilities: "إجمالي الالتزامات",
      totalEquity: "إجمالي حقوق الملكية",
      totalLiabilitiesAndEquity: "إجمالي الالتزامات وحقوق الملكية",
      customer: "العميل",
      supplier: "المورّد",
      paid: "المدفوع",
      outstanding: "المتبقي",
      overdue: "متأخر",
      paymentSubmit: "تسجيل الدفعة",
      method: "الطريقة",
      reference: "المرجع",
      paidOn: "تاريخ الدفع",
      taxId: "الرقم الضريبي (اختياري)",
      dueOn: "تاريخ الاستحقاق",
      issuedOn: "تاريخ الإصدار",
      billedOn: "تاريخ الفاتورة",
      invoiceNumber: "رقم الفاتورة",
      billNumber: "رقم الفاتورة",
      perCurrencyNote: "تُعرض كل عملة بمبالغها الخاصة ولا تُجمع مع عملة أخرى.",
      pickAccount: "اختر حسابًا",
      statementsEmptyTitle: "لا شيء للتقرير بعد",
      statementsEmptyDescription:
        "تظهر التقارير عندما يحتوي دفتر الأستاذ على قيد.",
      trialBalanced: "المدين يساوي الدائن في كل عمود.",
      trialUnbalanced:
        "المدين والدائن مختلفان. هذا لا ينبغي أن يحدث: أبلغ الدعم.",
      sheetBalanced: "الأصول تساوي الالتزامات مضافًا إليها حقوق الملكية.",
      sheetUnbalanced:
        "الأصول والالتزامات مع حقوق الملكية مختلفة. هذا لا ينبغي أن يحدث: أبلغ الدعم.",
      agingEmptyTitle: "لا مبالغ مستحقة",
      agingEmptyDescription: "لم يكن هناك مبلغ متبقٍ في {day}.",
      reports: {
        trial: "ميزان المراجعة",
        profit: "قائمة الدخل",
        balance: "الميزانية العمومية",
        receivablesAging: "أعمار الذمم المدينة",
        payablesAging: "أعمار الذمم الدائنة",
      },
      bucket: {
        current: "لم يحن موعده",
        days1to30: "١–٣٠ يومًا",
        days31to60: "٣١–٦٠ يومًا",
        days61to90: "٦١–٩٠ يومًا",
        over90: "أكثر من ٩٠ يومًا",
      },
      adjustTrigger: "قيد تسوية جديد",
      adjustEyebrow: "قيد تسوية",
      adjustTitle: "تسجيل قيد تسوية",
      adjustDebit: "الحساب المدين",
      adjustCredit: "الحساب الدائن",
      adjustDate: "تاريخ القيد",
      adjustMemo: "ماذا ولماذا",
      adjustMemoHint: "ثلاثة أحرف على الأقل. يبقى مع القيد دائمًا.",
      adjustSubmit: "تسجيل القيد",
      reverseTrigger: "عكس هذا القيد",
      reverseEyebrow: "عكس قيد",
      reverseTitle: "عكس هذا القيد",
      reverseEffect:
        "يُسجَّل قيد معاكس في التاريخ أدناه. يبقى القيدان في اليومية ولا يُحذف شيء.",
      reverseDate: "تاريخ العكس",
      reverseSubmit: "تسجيل العكس",
      reversalOf: "هذا القيد يعكس قيدًا سابقًا.",
      reversedBy: "تم عكس هذا القيد.",
      redatedFrom: "سُجّل ليوم {day} وكان ضمن فترة مقفلة، فيحمل أول يوم مفتوح.",
      reversedMarker: "معكوس",
      reversalMarker: "قيد عكسي",
      sources: {
        manual_adjustment: "قيد تسوية",
        journal_reversal: "قيد عكسي",
        payroll_run: "الرواتب",
        ar_invoice: "فاتورة عميل",
        ar_allocation: "دفعة عميل",
        ar_invoice_void: "إلغاء فاتورة عميل",
        ap_bill: "فاتورة مورّد",
        ap_allocation: "دفعة لمورّد",
        ap_bill_void: "إلغاء فاتورة مورّد",
      },
      periodNew: "فترة جديدة",
      periodNewTitle: "إنشاء فترة محاسبية",
      periodEyebrow: "فترة محاسبية",
      periodCreate: "إنشاء الفترة",
      periodCode: "الرمز",
      periodCodeHint: "حروف وأرقام و . _ - فقط، مثل 2026-10.",
      periodName: "الاسم",
      periodStarts: "أول يوم",
      periodEnds: "آخر يوم",
      periodSpan: "التواريخ",
      periodSnapshot: "عند الإقفال",
      periodsEmptyTitle: "لا فترات بعد",
      periodsEmptyDescription:
        "أنشئ فترة لكل شهر أو سنة تقفلها. إلى أن تُقفل فترة، يمكن تأريخ القيود في أي يوم.",
      periodStatus: {
        open: "مفتوحة",
        closed: "مقفلة",
      },
      reopenedBecause: "أُعيد فتحها: {reason}",
      snapshotLine:
        "{count, plural, one {# قيد} two {# قيدان} few {# قيود} many {# قيدًا} other {# قيد}} · {amount} مدين",
      close: "إقفال",
      closeEyebrow: "إقفال فترة",
      closeTitle: "إقفال {name}",
      closeEffect:
        "من الآن لا يستطيع أحد تسجيل قيد بتاريخ داخل هذه الفترة. وما يسجله النظام لهذه الأيام يُؤرَّخ بأول يوم مفتوح.",
      closeNotEnded: "لم تنتهِ هذه الفترة، فلا يمكن إقفالها بعد.",
      closeNote: "ملاحظة (اختياري)",
      closeSubmit: "إقفال الفترة",
      reopen: "إعادة فتح",
      reopenEyebrow: "إعادة فتح فترة",
      reopenTitle: "إعادة فتح {name}",
      reopenEffect:
        "يمكن تسجيل القيود في هذه الفترة من جديد. لا يتغير شيء مما سُجّل، ويُسجَّل إعادة الفتح.",
      reopenSubmit: "إعادة فتح الفترة",
      invoiceNew: "فاتورة جديدة",
      invoiceNewTitle: "تسجيل فاتورة عميل",
      invoiceEyebrow: "ذمة مدينة",
      invoiceCreate: "تسجيل الفاتورة",
      billNew: "فاتورة جديدة",
      billNewTitle: "تسجيل فاتورة مورّد",
      billEyebrow: "ذمة دائنة",
      billCreate: "تسجيل الفاتورة",
      invoicesEmptyTitle: "لا فواتير عملاء",
      invoicesEmptyDescription:
        "تظهر هنا فواتير الشركات والوكالات مع ما دُفع مقابل كل منها.",
      billsEmptyTitle: "لا فواتير موردين",
      billsEmptyDescription:
        "تظهر هنا فواتير الموردين مع ما دُفع مقابل كل منها.",
      documentStatus: {
        open: "مفتوحة",
        partially_paid: "مدفوعة جزئيًا",
        paid: "مدفوعة",
        voided: "ملغاة",
      },
      paymentReceived: "دفعة مستلمة",
      paymentMade: "دفعة مسددة",
      receivePayment: "تسجيل دفعة",
      makePayment: "تسجيل دفعة",
      outstandingHint: "المتبقي {amount}.",
      void: "إلغاء",
      voidEyebrow: "إلغاء مستند",
      voidTitle: "إلغاء {number}",
      voidEffect: "يُسجَّل قيد معاكس. لا يُلغى إلا مستند لم يُدفع مقابله شيء.",
      voidDate: "تاريخ الإلغاء",
      voidSubmit: "إلغاء",
      methods: {
        cash: "نقدًا",
        bank_transfer: "تحويل مصرفي",
        card: "بطاقة",
      },
      outcome: {
        periodClosed:
          "هذا التاريخ ضمن فترة مقفلة. اختر تاريخًا لاحقًا أو أعد فتح الفترة.",
        invalidInput:
          "هناك ما لا يُقبل في النموذج. راجع التواريخ والمبلغ والأسماء.",
        notReversible: "هذا القيد ناتج عن مستند ويُصحَّح حيث أُنشئ.",
        alreadyDone:
          "تم هذا من قبل، أو استُخدم مفتاح الدفعة نفسه مع بيانات مختلفة.",
        wrongState:
          "لا يمكن تنفيذ هذا في حالته الحالية: ربما أُقفل أو دُفع أو أُلغي بالفعل.",
        overOutstanding: "هذا أكبر من المبلغ المتبقي.",
        unbalanced: "المدين والدائن غير متساويين.",
        notAllowed: "لا يمكنك فعل هذا هنا، أو لم يعد موجودًا.",
        amountFormat: "اكتب المبلغ رقمًا، مثل 250.00.",
        amountDecimals: "هذه العملة بخانات عشرية أقل مما كتبت.",
        amountSize: "هذا المبلغ كبير جدًا.",
        amountZero: "يجب أن يكون المبلغ أكبر من صفر.",
        fieldMissing: "املأ كل الحقول المطلوبة.",
        dayInvalid: "أحد التواريخ ليس تاريخًا حقيقيًا.",
        currencyInvalid: "العملة ثلاثة أحرف كبيرة، مثل TRY.",
        sameAccount: "اختر حسابين مختلفين.",
        failed: "حدث خطأ ولم يُحفظ شيء. حاول مرة أخرى؛ وإن تكرر فأبلغ الدعم.",
      },
      accountNames: {
        "1000": "النقدية بالصندوق",
        "1010": "الحساب المصرفي",
        "1020": "تسوية بطاقات الدفع",
        "1200": "ذمم النزلاء المدينة",
        "4000": "إيرادات الإقامة",
        "4100": "إيرادات أخرى",
        "1210": "الذمم التجارية المدينة",
        "1250": "تسوية تحويل الفواتير",
        "2000": "الذمم الدائنة",
        "2100": "رواتب مستحقة الدفع",
        "2110": "ضرائب وتأمينات رواتب مستحقة",
        "2200": "ضرائب مستحقة",
        "2300": "تأمينات النزلاء المحتجزة",
        "3000": "حقوق المالك",
        "4900": "الخصومات والتسويات",
        "5000": "مصروفات عامة",
        "5100": "الرواتب والأجور",
      },
    },
    notFound: {
      pageTitle: "الصفحة غير موجودة",
      title: "هذه الصفحة غير موجودة",
      description:
        "هذا العنوان لا يؤدي إلى صفحة. تحقّق من وجود خطأ في الكتابة، أو ارجع إلى اليوم.",
    },
    sessionEnded: {
      title: "انتهت جلستك",
      description:
        "انتهت جلستك، فلن يُحفظ شيء هنا حتى تسجّل الدخول مجددًا. ستعود إلى هذه الصفحة.",
    },
    signInThrottledAfter:
      "محاولات كثيرة جدًا. حاول مجددًا بعد {seconds, plural, one {ثانية واحدة} two {ثانيتين} few {# ثوانٍ} other {# ثانية}}.",
    signInContinue: "سجّل الدخول لمتابعة ما كنت تفعله.",
    useAnotherAccount: "استخدم حسابًا آخر",
    signOut: "تسجيل الخروج",
    signingOut: "جارٍ تسجيل الخروج",
    signOutFailed: "تعذّر تسجيل الخروج. حاول مجددًا.",
    requestUnavailable: "لم تكتمل العملية. تحقّق من اتصالك وحاول مجددًا.",
    openAuthenticator: "افتح في تطبيق المصادقة",
    copyCodes: "نسخ الرموز",
    copiedCodes: "تم النسخ",
    copyFailed: "تعذّر النسخ. حدّد الرموز يدويًا.",
    downloadCodes: "تنزيل الرموز",
    codesSaved: "لقد حفظت هذه الرموز",
    backupCodesLeave:
      "رموز النسخ الاحتياطي لم تُحفظ بعد ولن تُعرض مرة أخرى. هل تريد المغادرة؟",
    twoFactorTurnedOn: "التحقق بخطوتين مفعّل. سيُطلب منك رمز عند تسجيل الدخول.",
    twoFactorTurnedOff:
      "التحقق بخطوتين متوقف. يُطلب منك كلمة المرور فقط عند تسجيل الدخول.",
    twoFactorOffConsequence:
      "إيقافه يعني أن أي شخص يعرف كلمة مرورك يستطيع الدخول باسمك.",
    unsavedChanges: "لديك تغييرات غير محفوظة. هل تريد المغادرة دون حفظها؟",
    errorBoundary: errorBoundary.ar,
    auditFiltersToggle:
      "{count, plural, =0 {التصفية} other {التصفية ({count})}}",
  },
};
