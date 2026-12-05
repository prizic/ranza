/**
 * Where a record's subject opens (audit 2026-11-07, C-02, C-03): every subject
 * with a screen of its own leads there, only where the viewer may open it, and
 * a stay, which no screen shows alone, leads nowhere from here.
 */
import { describe, expect, it } from "vitest";
import {
  subjectHref,
  type SubjectReach,
} from "../../apps/operator-workspace/src/features/audit-log/links";
import { KNOWN_SUBJECTS } from "../../apps/operator-workspace/src/features/audit-log/actions";

const PROPERTY = "p1";
const ID = "s1";
const ALL: SubjectReach = {
  finance: true,
  rooms: true,
  configuration: true,
  dataExport: true,
  reservations: true,
  closeDay: true,
  maintenance: true,
  hr: true,
  people: true,
  branding: true,
  integrations: true,
  imports: true,
  guests: true,
  ledger: true,
  inventory: true,
  compliance: true,
  crm: true,
  procurement: true,
  foodAndBeverage: true,
  loyalty: true,
  resources: true,
  distribution: true,
  payments: true,
};
const NONE = Object.fromEntries(
  Object.keys(ALL).map((key) => [key, false]),
) as unknown as SubjectReach;

const OPENS: Record<string, string> = {
  folio: "/en/finance?property=p1&folio=s1",
  accommodation_unit: "/en/rooms?property=p1&unit=s1",
  property: "/en/configuration?property=p1",
  organization: "/en/configuration?property=p1",
  tax_rule: "/en/configuration?property=p1",
  charge_item: "/en/configuration?property=p1",
  onboarding_step: "/en/configuration?property=p1",
  cashier_shift: "/en/finance?property=p1",
  data_export: "/en/data-export?property=p1&show=s1",
  import: "/en/import?property=p1&record=s1",
  reservation: "/en/reservations?property=p1&open=s1",
  guest: "/en/guests/s1?property=p1",
  business_day_close: "/en/close-day?property=p1",
  maintenance_request: "/en/maintenance?property=p1",
  maintenance_equipment: "/en/maintenance?property=p1",
  maintenance_vendor: "/en/maintenance?property=p1",
  employee: "/en/hr?property=p1",
  leave_request: "/en/hr?property=p1",
  payroll_run: "/en/hr?property=p1",
  payslip: "/en/hr?property=p1",
  deduction_rule: "/en/hr?property=p1",
  time_entry: "/en/hr?property=p1",
  membership: "/en/people?property=p1",
  role: "/en/people?property=p1",
  organization_brand: "/en/branding?property=p1",
  brand_custom_domain: "/en/branding?property=p1",
  feature_configuration: "/en/configuration?property=p1",
  webhook_endpoint: "/en/integrations?property=p1",
  failed_operation: "/en/integrations?property=p1",
  journal_entry: "/en/ledger?property=p1&entry=s1",
  accounting_period: "/en/ledger?property=p1&tab=periods",
  ar_invoice: "/en/ledger?property=p1&tab=receivables",
  ap_bill: "/en/ledger?property=p1&tab=payables",
  inventory_location: "/en/inventory?property=p1",
  inventory_item: "/en/inventory?property=p1",
  inventory_movement: "/en/inventory?property=p1",
  inventory_stock_count: "/en/inventory?property=p1",
  kbs_dispatch: "/en/compliance?property=p1&tab=kbs",
  gib_series: "/en/compliance?property=p1&tab=gib",
  gib_document: "/en/compliance?property=p1&tab=gib",
  kvkk_retention_policy: "/en/compliance?property=p1&tab=kvkk",
  kvkk_request: "/en/compliance?property=p1&tab=kvkk",
  crm_account: "/en/crm?property=p1&account=s1",
  crm_segment: "/en/crm?property=p1&tab=consent",
  crm_campaign: "/en/crm?property=p1&tab=campaigns",
  crm_feedback: "/en/crm?property=p1&tab=feedback",
  procurement_supplier: "/en/procurement?property=p1",
  procurement_approval_rule: "/en/procurement?property=p1",
  procurement_requisition: "/en/procurement?property=p1",
  procurement_purchase_order: "/en/procurement?property=p1",
  procurement_goods_receipt: "/en/procurement?property=p1",
  procurement_supplier_return: "/en/procurement?property=p1",
  procurement_supplier_invoice: "/en/procurement?property=p1",
  fnb_order: "/en/food-and-beverage?property=p1&tab=pos",
  fnb_order_line: "/en/food-and-beverage?property=p1&tab=pos",
  fnb_outlet: "/en/food-and-beverage?property=p1&tab=menu",
  fnb_menu_item: "/en/food-and-beverage?property=p1&tab=menu",
  fnb_menu_modifier: "/en/food-and-beverage?property=p1&tab=menu",
  fnb_recipe: "/en/food-and-beverage?property=p1&tab=menu",
  fnb_meal_plan: "/en/food-and-beverage?property=p1&tab=plans",
  fnb_stay_meal_plan: "/en/food-and-beverage?property=p1&tab=plans",
  loyalty_tier: "/en/loyalty?property=p1",
  loyalty_point_entry: "/en/loyalty?property=p1",
  upsell_offer: "/en/loyalty?property=p1",
  upsell_order: "/en/loyalty?property=p1",
  bookable_resource: "/en/resources?property=p1",
  resource_booking: "/en/resources?property=p1",
  public_api_key: "/en/integrations?property=p1",
  rate_plan: "/en/distribution?property=p1",
  rate_rule: "/en/distribution?property=p1",
  rate_restriction: "/en/distribution?property=p1&tab=restrictions",
  channel_connection: "/en/distribution?property=p1&tab=channels",
  channel_booking_import: "/en/distribution?property=p1&tab=channels",
  payment_gateway_config: "/en/configuration?property=p1#payments",
  payment_webhook_event: "/en/configuration?property=p1#payments",
  payment_intent: "/en/finance?property=p1",
  notification_message: "/en/integrations?property=p1",
};
// Subjects that open nowhere from the log, each for a reason.
const OPENS_NOWHERE = [
  "stay",
  "attendance_leave",
  "payment_plan",
  "announcement",
  "booking_group",
  "folio_transfer",
  "task",
  "shift_handover",
  "crm_interaction",
];

describe("a record's subject opens where it lives", () => {
  it("C-03: every known subject either opens a screen or is listed as opening none", () => {
    for (const subject of KNOWN_SUBJECTS) {
      expect(
        subject in OPENS || OPENS_NOWHERE.includes(subject),
        `${subject} is neither mapped nor listed as opening nowhere`,
      ).toBe(true);
    }
  });

  it.each(Object.entries(OPENS))("C-03: %s opens %s", (type, href) => {
    expect(subjectHref("en", PROPERTY, type, ID, ALL)).toBe(href);
  });

  it.each(Object.keys(OPENS))(
    "C-03: %s is not a link where the viewer cannot open its screen",
    (type) => {
      expect(subjectHref("en", PROPERTY, type, ID, NONE)).toBeNull();
    },
  );

  it("PG-S10-10: the payments and distribution subjects follow their own reach, not a neighbour's", () => {
    const onlyConfiguration = { ...NONE, configuration: true };
    expect(
      subjectHref(
        "en",
        PROPERTY,
        "payment_gateway_config",
        ID,
        onlyConfiguration,
      ),
    ).toBeNull();
    expect(
      subjectHref("en", PROPERTY, "payment_webhook_event", ID, {
        ...NONE,
        payments: true,
      }),
    ).toBe("/en/configuration?property=p1#payments");
    expect(
      subjectHref("en", PROPERTY, "rate_plan", ID, {
        ...ALL,
        distribution: false,
      }),
    ).toBeNull();
    expect(
      subjectHref("en", PROPERTY, "payment_intent", ID, {
        ...ALL,
        finance: false,
      }),
    ).toBeNull();
  });

  it("PG-S10-10: a link keeps the active Property, whichever Property it is", () => {
    for (const type of [
      "rate_plan",
      "rate_restriction",
      "channel_connection",
      "payment_gateway_config",
      "payment_intent",
    ]) {
      expect(subjectHref("tr", "prop-9", type, ID, ALL)).toContain(
        "property=prop-9",
      );
    }
  });

  it.each(OPENS_NOWHERE)("%s opens nowhere from the log", (type) => {
    expect(subjectHref("en", PROPERTY, type, ID, ALL)).toBeNull();
  });
});
