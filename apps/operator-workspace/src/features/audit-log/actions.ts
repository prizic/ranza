/**
 * The host-side vocabulary of the audit log.
 *
 * The audit module records an action name and a subject type without knowing
 * what either means — its README says that translation is the host's job, and
 * this is where the host does it. The literals are the ones the Ranza modules
 * write, in `packages/ranza/<module>/src/module.ts`: either as `action: "…"`
 * in a `recordWithin` entry, or as the literal alone, passed by position to a
 * helper that records it (`@ranza/staff`'s `command` and `roleCommand`).
 *
 * An action this list does not know is not an error: it renders as its own
 * name, so a writer added later is visible on the day rather than blank — but
 * it is missing from the "What" filter until it is named here. The label
 * belongs in the same commit as the writer, and `tests/unit/audit-writers.test.ts`
 * reads the modules in both shapes above to notice when it is not. A third
 * shape of writer would slip past that scan; extend the test with it.
 */

export const KNOWN_ACTIONS = [
  "reservation.created",
  "reservation.checked_in",
  "reservation.check_in_reversed",
  "reservation.cancelled",
  "reservation.no_show",
  "reservation.reinstated",
  "reservation.amended",
  "reservation.arrival_time_changed",
  "reservation.quote_confirmed",
  "reservation.quote_lapsed",
  "booking_group.created",
  "guest.identity_document_revealed",
  "guest.guardian_alerts_turned_off",
  "guest.guardian_alerts_turned_on",
  "guest.updated",
  "guest.legal_hold_set",
  "guest.legal_hold_released",
  "guest.anonymized",
  "guest.merged",
  "stay.checked_out",
  "stay.check_out_reversed",
  "stay.departure_changed",
  "stay.moved",
  "folio.charge_posted",
  "folio.payment_posted",
  "folio.line_reversed",
  "folio.closed",
  "folio.reopened",
  "staff.invited",
  "staff.invitation_renewed",
  "staff.invitation_accepted",
  "staff.readded",
  "staff.role_changed",
  "staff.role_permissions_changed",
  "staff.property_assigned",
  "staff.property_unassigned",
  "staff.revoked",
  "staff.revoke_undone",
  "staff.role_defined",
  "staff.role_retired",
  "staff.role_reinstated",
  "unit.added",
  "unit.blocked",
  "unit.unblocked",
  "unit.admits_changed",
  "housekeeping.status_changed",
  "housekeeping.inspection_set",
  "housekeeping.stayover_cleaned",
  "housekeeping.stayover_undone",
  "housekeeping.stayover_set",
  "business_day.closed",
  "business_day.reopened",
  "maintenance_request.reported",
  "maintenance_request.moved",
  "maintenance_request.cancelled",
  "maintenance_request.assigned",
  "maintenance_request.prioritised",
  "maintenance_request.hold_released",
  "maintenance_request.costed",
  "maintenance_request.guest_charged",
  "maintenance_request.escalated",
  "maintenance_request.vendor_assigned",
  "maintenance_request.part_recorded",
  "maintenance_request.attachment_added",
  "maintenance_vendor.added",
  "maintenance_vendor.changed",
  "maintenance_vendor.retired",
  "maintenance_vendor.reinstated",
  "announcement.published",
  "announcement.ended",
  "portal_info.changed",
  "maintenance_equipment.added",
  "maintenance_equipment.changed",
  "maintenance_equipment.retired",
  "maintenance_equipment.restored",
  "maintenance_equipment.serviced",
  "unit.taken_out_of_order",
  "unit.returned_to_service",
  "maintenance_setting.changed",
  "property.configured",
  "organization.configured",
  "price_list.changed",
  "data_export.requested",
  "data_export.downloaded",
  "employee.registered",
  "employee.updated",
  "employee.wage_changed",
  "employee.terminated",
  "leave.approved",
  "leave.declined",
  "payroll_run.approved",
  "payroll_run.adjusted",
  "payroll_run.bank_file_exported",
  "payroll_run.statutory_exported",
  "payroll.reversed",
  "payroll_payout.pending",
  "payroll_payout.paid",
  "payroll_payout.failed",
  "kbs_settings.saved",
  "kbs_identity.revealed",
  "kbs_dispatch.recorded",
  "kbs_dispatch.moved",
  "gib_series.configured",
  "gib_document.issued",
  "gib_document.moved",
  "gib_document.cancelled",
  "kvkk_retention.set",
  "kvkk_request.opened",
  "kvkk_request.resolved",
  "fnb.outlet_created",
  "fnb.outlet_changed",
  "fnb.menu_item_created",
  "fnb.menu_item_changed",
  "fnb.modifier_created",
  "fnb.modifier_changed",
  "fnb.recipe_line_set",
  "fnb.recipe_line_removed",
  "fnb.meal_plan_created",
  "fnb.meal_plan_changed",
  "fnb.stay_meal_plan_assigned",
  "fnb.stay_meal_plan_ended",
  "fnb.order_opened",
  "fnb.line_added",
  "fnb.line_voided",
  "fnb.order_fired",
  "fnb.discount_applied",
  "fnb.order_settled",
  "fnb.order_voided",
  "deduction_rule.revised",
  "time_entry.approved",
  "time_entry.recorded",
  "time_entry.corrected",
  "branding.changed",
  "branding.reset",
  "branding.domain_added",
  "branding.domain_verified",
  "branding.domain_disabled",
  "branding.property_override_changed",
  "storefront.listing_saved",
  "configuration.default_locale_changed",
  "configuration.capability_changed",
  "configuration.setting_changed",
  "webhook_endpoint.registered",
  "webhook_endpoint.updated",
  "webhook_endpoint.secret_rotated",
  "webhook_endpoint.removed",
  "webhook_endpoint.test_sent",
  "failed_operation.retried",
  "failed_operation.cancelled",
  "failed_operation.resolved",
  "resident_leave.granted",
  "resident_leave.ended",
  "resident_leave.cancelled",
  "resident_leave.request_declined",
  "roll_call.recorded",
  "roll_call.corrected",
  "attendance_setting.changed",
  "payment_plan.created",
  "payment_plan.revised",
  "import.started",
  "import.finished",
  "import.stopped",
  "import.discarded",
  "folio.refund_posted",
  "folio.discount_posted",
  "folio.credit_posted",
  "folio.split_opened",
  "folio.charge_transferred",
  "folio.transfer_reversed",
  "folio.receipt_issued",
  "tax_rule.created",
  "tax_rule.changed",
  "charge_item.created",
  "charge_item.changed",
  "deposit.captured",
  "deposit.deducted",
  "deposit.refunded",
  "deposit.applied_to_folio",
  "cashier_shift.opened",
  "cashier_shift.closed",
  "onboarding.step_saved",
  "task.created",
  "task.status_changed",
  "task.updated",
  "task.assigned",
  "task.commented",
  "shift_handover.created",
  "shift_handover.acknowledged",
  "ledger.entry_reversed",
  "ledger.manual_entry_posted",
  "ledger.period_created",
  "ledger.period_closed",
  "ledger.period_reopened",
  "ar.invoice_recorded",
  "ar.payment_recorded",
  "ar.invoice_voided",
  "ap.bill_recorded",
  "ap.payment_recorded",
  "ap.bill_voided",
  "inventory.location_created",
  "inventory.location_changed",
  "inventory.item_created",
  "inventory.item_changed",
  "inventory.movement_posted",
  "inventory.movement_reversed",
  "inventory.stock_transferred",
  "inventory.stock_count_started",
  "inventory.stock_count_posted",
  "inventory.stock_count_cancelled",
  "crm.account_created",
  "crm.account_updated",
  "crm.account_guest_linked",
  "crm.account_guest_unlinked",
  "crm.account_group_linked",
  "crm.account_group_unlinked",
  "crm.consent_recorded",
  "crm.segment_created",
  "crm.segment_updated",
  "crm.campaign_created",
  "crm.campaign_updated",
  "crm.campaign_cancelled",
  "crm.campaign_sent",
  "crm.interaction_recorded",
  "crm.feedback_recorded",
  "crm.feedback_answered",
  "procurement.supplier_created",
  "procurement.supplier_changed",
  "procurement.approval_threshold_set",
  "procurement.requisition_created",
  "procurement.requisition_submitted",
  "procurement.requisition_approved",
  "procurement.requisition_rejected",
  "procurement.requisition_converted",
  "procurement.purchase_order_created",
  "procurement.purchase_order_submitted",
  "procurement.purchase_order_approved",
  "procurement.purchase_order_cancelled",
  "procurement.purchase_order_closed",
  "procurement.goods_received",
  "procurement.goods_returned",
  "procurement.invoice_recorded",
  "procurement.invoice_approved",
  "procurement.invoice_disputed",
  "procurement.invoice_voided",
  "procurement.invoice_booked_to_ap",
  "payments.gateway_configured",
  "payments.intent_created",
  "payments.intent_checkout_opened",
  "payments.intent_succeeded",
  "payments.intent_failed",
  "payments.intent_cancelled",
  "payments.intent_reconciled",
  "payments.intent_refunded",
  "payments.intent_unposted",
  "payments.refund_unposted",
  "payments.webhook_rejected",
  "payments.webhook_unmatched",
  "payments.webhook_failed",
  "distribution.rate_plan_created",
  "distribution.rate_plan_updated",
  "distribution.rate_rule_created",
  "distribution.rate_rule_updated",
  "distribution.restriction_created",
  "distribution.restriction_updated",
  "distribution.restriction_removed",
  "distribution.channel_connected",
  "distribution.channel_updated",
  "distribution.channel_synced",
  "distribution.channel_sync_failed",
  "distribution.booking_imported",
  "distribution.booking_conflicted",
  "loyalty.tier_saved",
  "loyalty.tier_removed",
  "loyalty.points_recorded",
  "loyalty.offer_saved",
  "upsell.order_requested",
  "upsell.order_decided",
  "resources.resource_saved",
  "resources.booking_made",
  "resources.booking_closed",
  "api_key.created",
  "api_key.revoked",
  "notification.retried",
] as const;

export type KnownAction = (typeof KNOWN_ACTIONS)[number];

/**
 * The headings the action filter groups its fifty-odd choices under, by what a
 * person is thinking of when they look for one: a booking, a bill, a room, a
 * repair, a colleague, a payslip, or how the system is set up (AUDIT-04).
 */
export const AUDIT_AREAS = [
  "bookings",
  "money",
  "rooms",
  "maintenance",
  "work",
  "inventory",
  "procurement",
  "staff",
  "hr",
  "customers",
  "settings",
] as const;

export type AuditArea = (typeof AUDIT_AREAS)[number];

const AREA_OF_NOUN: Record<string, AuditArea> = {
  reservation: "bookings",
  guest: "bookings",
  booking_group: "bookings",
  stay: "bookings",
  business_day: "bookings",
  folio: "money",
  payment_plan: "money",
  tax_rule: "money",
  charge_item: "money",
  deposit: "money",
  cashier_shift: "money",
  onboarding: "settings",
  price_list: "money",
  unit: "rooms",
  housekeeping: "rooms",
  resident_leave: "rooms",
  roll_call: "rooms",
  attendance_setting: "settings",
  maintenance_request: "maintenance",
  maintenance_setting: "maintenance",
  maintenance_equipment: "maintenance",
  maintenance_vendor: "maintenance",
  inventory: "inventory",
  procurement: "procurement",
  announcement: "settings",
  portal_info: "settings",
  task: "work",
  shift_handover: "work",
  staff: "staff",
  employee: "hr",
  leave: "hr",
  payroll_run: "hr",
  payroll: "hr",
  payroll_payout: "hr",
  kbs_settings: "settings",
  kbs_identity: "settings",
  kbs_dispatch: "settings",
  gib_series: "settings",
  gib_document: "money",
  kvkk_retention: "settings",
  kvkk_request: "settings",
  fnb: "work",
  deduction_rule: "hr",
  time_entry: "hr",
  property: "settings",
  organization: "settings",
  data_export: "settings",
  import: "settings",
  branding: "settings",
  storefront: "settings",
  configuration: "settings",
  webhook_endpoint: "settings",
  failed_operation: "settings",
  ledger: "money",
  ar: "money",
  ap: "money",
  crm: "customers",
  payments: "money",
  distribution: "settings",
  loyalty: "customers",
  upsell: "customers",
  resources: "bookings",
  api_key: "settings",
  notification: "settings",
};

/** Which heading an action is listed under; the system's own when it has no other. */
export function areaOf(action: string): AuditArea {
  return AREA_OF_NOUN[action.split(".")[0] ?? ""] ?? "settings";
}

export const KNOWN_SUBJECTS = [
  "reservation",
  "stay",
  "folio",
  "membership",
  "role",
  "property",
  "accommodation_unit",
  "organization",
  "business_day_close",
  "maintenance_request",
  "maintenance_equipment",
  "maintenance_vendor",
  "announcement",
  "task",
  "shift_handover",
  "data_export",
  "employee",
  "leave_request",
  "payroll_run",
  "payslip",
  "deduction_rule",
  "time_entry",
  "organization_brand",
  "webhook_endpoint",
  "failed_operation",
  "attendance_leave",
  "payment_plan",
  "import",
  "guest",
  "booking_group",
  "tax_rule",
  "charge_item",
  "folio_transfer",
  "cashier_shift",
  "onboarding_step",
  "journal_entry",
  "accounting_period",
  "ar_invoice",
  "ap_bill",
  "brand_custom_domain",
  "feature_configuration",
  "inventory_location",
  "inventory_item",
  "inventory_movement",
  "inventory_stock_count",
  "kbs_dispatch",
  "gib_series",
  "gib_document",
  "kvkk_retention_policy",
  "kvkk_request",
  "crm_account",
  "crm_segment",
  "crm_campaign",
  "crm_interaction",
  "crm_feedback",
  "procurement_supplier",
  "procurement_approval_rule",
  "procurement_requisition",
  "procurement_purchase_order",
  "procurement_goods_receipt",
  "procurement_supplier_return",
  "procurement_supplier_invoice",
  "payment_gateway_config",
  "payment_intent",
  "payment_webhook_event",
  "rate_plan",
  "rate_rule",
  "rate_restriction",
  "channel_connection",
  "channel_booking_import",
  "fnb_outlet",
  "fnb_menu_item",
  "fnb_menu_modifier",
  "fnb_recipe",
  "fnb_meal_plan",
  "fnb_stay_meal_plan",
  "fnb_order",
  "fnb_order_line",
  "loyalty_tier",
  "loyalty_point_entry",
  "upsell_offer",
  "upsell_order",
  "bookable_resource",
  "resource_booking",
  "public_api_key",
  "notification_message",
] as const;

export type KnownSubject = (typeof KNOWN_SUBJECTS)[number];

/**
 * The actions that undo an earlier one with a reason (ADR 0022, ADR 0015) —
 * the rows a reader of this screen is looking for. `staff.revoke_undone` is
 * not one: it reverses a revocation, but the staff writers record no reason,
 * so it is not a correction in the sense this screen badges.
 */
export const CORRECTIONS: readonly KnownAction[] = [
  "reservation.check_in_reversed",
  "reservation.reinstated",
  "stay.check_out_reversed",
  "business_day.reopened",
  "folio.line_reversed",
];

/**
 * What a filter select submits for "no narrowing" — Radix refuses an empty
 * value. Here and not beside the select, because the route reads it too: a
 * server component importing a value from a `"use client"` module receives a
 * client reference rather than the string, and every comparison with it is
 * silently false.
 */
export const ANY = "any";

export function isKnownAction(action: string): action is KnownAction {
  return (KNOWN_ACTIONS as readonly string[]).includes(action);
}

/**
 * The action a record should be read as.
 *
 * Until 20260916004200 editing what a role allows was written as
 * `staff.role_changed` on a `role` subject — the same name as giving somebody a
 * different role. Records are never rewritten, so the old ones keep that name,
 * and this is where they are read as the permissions change they were.
 */
export function readAs(action: string, subjectType: string): string {
  return action === "staff.role_changed" && subjectType === "role"
    ? "staff.role_permissions_changed"
    : action;
}

export function isKnownSubject(subject: string): subject is KnownSubject {
  return (KNOWN_SUBJECTS as readonly string[]).includes(subject);
}

export function isCorrection(action: string): boolean {
  return (CORRECTIONS as readonly string[]).includes(action);
}

/**
 * The actions whose writer will not record them without a reason. For these an
 * empty Why is a gap in the record, which the list says in words; for every
 * other action it is the ordinary case, which the list keeps quiet (DATA-04).
 */
const REASON_EXPECTED: readonly KnownAction[] = [
  ...CORRECTIONS,
  "reservation.cancelled",
  "stay.moved",
  "inventory.movement_reversed",
];

export function expectsReason(action: string): boolean {
  return (REASON_EXPECTED as readonly string[]).includes(action);
}

/** Why a Guest is moved, as the reservations module records it in `reasonKind`. */
export const MOVE_REASON_KINDS = [
  "fault",
  "upgrade",
  "guest_request",
  "other",
] as const;
export type MoveReasonKind = (typeof MOVE_REASON_KINDS)[number];

export function isMoveReasonKind(kind: unknown): kind is MoveReasonKind {
  return (MOVE_REASON_KINDS as readonly unknown[]).includes(kind);
}

/**
 * Enough of a uuid to tell two apart on a screen. The whole id is always on
 * the element as well, for whoever needs to search a database with it.
 */
export function shortId(id: string): string {
  return id.slice(0, 8);
}

/**
 * The actions a search text is a word for: "rate" is "Nightly rates changed",
 * "export" is two. Matched against the names the screen shows, in the reader's
 * language and spelling, because that is what they type; the module cannot, as
 * it only knows the names it stores (AUDIT-04).
 */
export function actionsNamedBy(
  text: string,
  nameOf: (action: KnownAction) => string,
  matches: (name: string, text: string) => boolean,
): KnownAction[] {
  return KNOWN_ACTIONS.filter((action) => matches(nameOf(action), text));
}
