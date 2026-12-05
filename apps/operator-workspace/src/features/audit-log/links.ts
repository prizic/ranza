import { localizeHref, type SupportedLocale } from "@ranza/i18n";

/**
 * Where a record's subject can be opened, when there is somewhere to open it.
 *
 * A booking opens on Reservations by its id, and a folio, a room or bed, a
 * Property, an Organization, a Guest, a data export and an import each have a screen
 * that shows one by id (an adjusting entry on the ledger too). The rest of the subjects have a screen of their own but none that
 * shows one alone, so they open the screen (audit 2026-11-07, C-02, C-03). The
 * payments and distribution subjects are among these (PG-S10-10): a rate plan,
 * rule or restriction opens Distribution on its tab, a gateway or a provider's
 * delivery opens Configuration at the payments card, and an intent opens
 * Finance, where it is collected. A
 * stay is shown alone nowhere, so for it the log itself is the destination:
 * every record about it, and about the folios that belong with it (AUDIT-02).
 */
export interface SubjectReach {
  /** Which of the screens a subject can open the viewer may open at all. */
  finance: boolean;
  rooms: boolean;
  configuration: boolean;
  dataExport: boolean;
  reservations: boolean;
  closeDay: boolean;
  maintenance: boolean;
  hr: boolean;
  people: boolean;
  branding: boolean;
  integrations: boolean;
  imports: boolean;
  guests: boolean;
  ledger: boolean;
  inventory: boolean;
  compliance: boolean;
  crm: boolean;
  procurement: boolean;
  foodAndBeverage: boolean;
  loyalty: boolean;
  resources: boolean;
  /** Rate plans, restrictions, channels and the forecast (`distribution.view`). */
  distribution: boolean;
  /**
   * Gateways and the provider's deliveries, which Configuration shows only to
   * whoever holds `payments.manage` there, so the Configuration screen alone is
   * not enough.
   */
  payments: boolean;
}

export function subjectHref(
  locale: SupportedLocale,
  propertyId: string,
  subjectType: string,
  subjectId: string,
  reach: SubjectReach,
): string | null {
  const here = (segment: string, query = "") =>
    `${localizeHref(locale, segment)}?property=${propertyId}${query}`;
  switch (subjectType) {
    case "folio":
      return reach.finance ? here("finance", `&folio=${subjectId}`) : null;
    case "accommodation_unit":
      return reach.rooms ? here("rooms", `&unit=${subjectId}`) : null;
    case "cashier_shift":
      return reach.finance ? here("finance") : null;
    case "journal_entry":
      return reach.ledger ? here("ledger", `&entry=${subjectId}`) : null;
    case "accounting_period":
      return reach.ledger ? here("ledger", "&tab=periods") : null;
    case "ar_invoice":
      return reach.ledger ? here("ledger", "&tab=receivables") : null;
    case "ap_bill":
      return reach.ledger ? here("ledger", "&tab=payables") : null;
    case "crm_account":
      return reach.crm ? here("crm", `&account=${subjectId}`) : null;
    case "crm_segment":
      return reach.crm ? here("crm", "&tab=consent") : null;
    case "crm_campaign":
      return reach.crm ? here("crm", "&tab=campaigns") : null;
    case "crm_feedback":
      return reach.crm ? here("crm", "&tab=feedback") : null;
    case "property":
    case "organization":
    case "tax_rule":
    case "charge_item":
    case "onboarding_step":
    case "feature_configuration":
      return reach.configuration ? here("configuration") : null;
    case "data_export":
      return reach.dataExport
        ? here("data-export", `&show=${subjectId}`)
        : null;
    case "import":
      return reach.imports ? here("import", `&record=${subjectId}`) : null;
    case "reservation":
      return reach.reservations
        ? here("reservations", `&open=${subjectId}`)
        : null;
    case "guest":
      return reach.guests ? here(`guests/${subjectId}`) : null;
    case "business_day_close":
      return reach.closeDay ? here("close-day") : null;
    case "maintenance_request":
    case "maintenance_equipment":
    case "maintenance_vendor":
      return reach.maintenance ? here("maintenance") : null;
    case "employee":
    case "leave_request":
    case "payroll_run":
    case "payslip":
    case "deduction_rule":
    case "time_entry":
      return reach.hr ? here("hr") : null;
    case "membership":
    case "role":
      return reach.people ? here("people") : null;
    case "brand_custom_domain":
    case "organization_brand":
      return reach.branding ? here("branding") : null;
    case "loyalty_tier":
    case "loyalty_point_entry":
    case "upsell_offer":
    case "upsell_order":
      return reach.loyalty ? here("loyalty") : null;
    case "bookable_resource":
    case "resource_booking":
      return reach.resources ? here("resources") : null;
    case "rate_plan":
    case "rate_rule":
      return reach.distribution ? here("distribution") : null;
    case "rate_restriction":
      return reach.distribution
        ? here("distribution", "&tab=restrictions")
        : null;
    case "channel_connection":
    case "channel_booking_import":
      return reach.distribution ? here("distribution", "&tab=channels") : null;
    case "payment_gateway_config":
    case "payment_webhook_event":
      return reach.payments ? here("configuration", "#payments") : null;
    case "payment_intent":
      return reach.finance ? here("finance") : null;
    case "webhook_endpoint":
    case "failed_operation":
    case "public_api_key":
    case "notification_message":
      return reach.integrations ? here("integrations") : null;
    case "inventory_location":
    case "inventory_item":
    case "inventory_movement":
    case "inventory_stock_count":
      return reach.inventory ? here("inventory") : null;
    case "kbs_dispatch":
      return reach.compliance ? here("compliance", "&tab=kbs") : null;
    case "gib_series":
    case "gib_document":
      return reach.compliance ? here("compliance", "&tab=gib") : null;
    case "kvkk_retention_policy":
    case "kvkk_request":
      return reach.compliance ? here("compliance", "&tab=kvkk") : null;
    case "procurement_supplier":
    case "procurement_approval_rule":
    case "procurement_requisition":
    case "procurement_purchase_order":
    case "procurement_goods_receipt":
    case "procurement_supplier_return":
    case "procurement_supplier_invoice":
      return reach.procurement ? here("procurement") : null;
    case "fnb_order":
    case "fnb_order_line":
      return reach.foodAndBeverage
        ? here("food-and-beverage", "&tab=pos")
        : null;
    case "fnb_outlet":
    case "fnb_menu_item":
    case "fnb_menu_modifier":
    case "fnb_recipe":
      return reach.foodAndBeverage
        ? here("food-and-beverage", "&tab=menu")
        : null;
    case "fnb_meal_plan":
    case "fnb_stay_meal_plan":
      return reach.foodAndBeverage
        ? here("food-and-beverage", "&tab=plans")
        : null;
    default:
      return null;
  }
}

/** The log narrowed to everything about one subject. */
export function historyHref(
  locale: SupportedLocale,
  propertyId: string,
  subjectId: string,
): string {
  return `${localizeHref(locale, "audit-log")}?property=${propertyId}&subject=${subjectId}`;
}
