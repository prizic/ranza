"use client";

import { useTranslations } from "next-intl";
import { ACCOUNT_TYPES, GUEST_TYPES } from "../../../lib/crm-vocabulary";
import type { SegmentRow } from "@ranza/crm";
import type { SupportedLocale } from "@ranza/i18n";
import { saveSegment } from "../../../server/crm-actions";
import { CrmDialog, CrmField, CrmNote, CrmSelect } from "./crm-dialog";

const TRI = (yes: string, no: string, any: string) =>
  [
    { value: "", label: any },
    { value: "yes", label: yes },
    { value: "no", label: no },
  ] as const;

/**
 * A segment is a saved question about Guests, answered when it is used rather
 * than when it is saved, so it never goes stale. The criteria are a short fixed
 * list: the database refuses any other, and so a segment can never carry a
 * condition the evaluator does not understand.
 *
 * Whether a Guest agreed to be written to is a criterion here, and it is also
 * a rule no criterion can switch off: a campaign writes only to Guests whose
 * consent is on record, whatever the segment says.
 */
export function SegmentDialog({
  locale,
  organizationId,
  propertyId,
  segment,
  scopeOptions,
}: {
  locale: SupportedLocale;
  organizationId: string;
  propertyId: string;
  segment?: SegmentRow | undefined;
  /** Where a new segment may live: the whole Organization, this Property, or both. */
  scopeOptions: readonly ("organization" | "property")[];
}) {
  const t = useTranslations("crm");
  const editing = segment !== undefined;
  const criteria = segment?.criteria ?? {};
  const triValue = (value: boolean | undefined) =>
    value === undefined ? "" : value ? "yes" : "no";
  const any = t("segment.anyValue");

  return (
    <CrmDialog
      action={saveSegment}
      art="/illustrations/dialogs/role.svg"
      eyebrow={t("segment.eyebrow")}
      heading={editing ? t("segment.editTitle") : t("segment.newTitle")}
      hidden={{
        organization: organizationId,
        ...(editing ? { segment: segment.id } : {}),
        ...(editing && segment.propertyId
          ? { property: segment.propertyId }
          : {}),
      }}
      locale={locale}
      size="large"
      submit={editing ? t("segment.saveChanges") : t("segment.create")}
      submitting={t("saving")}
      trigger={editing ? t("segment.edit") : t("segment.new")}
      triggerVariant={editing ? "ghost" : "default"}
    >
      <CrmField
        defaultValue={segment?.name}
        id="segment-name"
        maxLength={120}
        name="name"
        required
        title={t("segment.name")}
      />
      <CrmNote
        defaultValue={segment?.description}
        id="segment-description"
        maxLength={500}
        name="description"
        rows={2}
        title={t("segment.description")}
      />
      {!editing && scopeOptions.length > 1 ? (
        <CrmSelect
          defaultValue=""
          hint={t("segment.scopeHint")}
          id="segment-scope"
          name="property"
          options={[
            { value: "", label: t("segment.scopeOrganization") },
            { value: propertyId, label: t("segment.scopeProperty") },
          ]}
          title={t("segment.scope")}
        />
      ) : !editing && scopeOptions[0] === "property" ? (
        <input name="property" type="hidden" value={propertyId} />
      ) : null}
      <CrmSelect
        defaultValue={criteria.guestType ?? ""}
        id="segment-guest-type"
        name="guestType"
        options={[
          { value: "", label: any },
          ...GUEST_TYPES.map((value) => ({
            value,
            label: t(`segment.guestTypes.${value}`),
          })),
        ]}
        title={t("segment.guestType")}
      />
      <CrmField
        defaultValue={criteria.minStays ?? ""}
        hint={t("segment.minStaysHint")}
        id="segment-min-stays"
        inputMode="numeric"
        name="minStays"
        title={t("segment.minStays")}
        type="number"
      />
      <CrmField
        defaultValue={criteria.lastStayWithinDays ?? ""}
        hint={t("segment.withinDaysHint")}
        id="segment-within"
        inputMode="numeric"
        name="lastStayWithinDays"
        title={t("segment.withinDays")}
        type="number"
      />
      <CrmSelect
        defaultValue={criteria.accountType ?? ""}
        id="segment-account-type"
        name="accountType"
        options={[
          { value: "", label: any },
          ...ACCOUNT_TYPES.map((value) => ({
            value,
            label: t(`account.types.${value}`),
          })),
        ]}
        title={t("segment.accountType")}
      />
      <CrmSelect
        defaultValue={triValue(criteria.hasEmailConsent)}
        id="segment-email-consent"
        name="hasEmailConsent"
        options={TRI(t("segment.yes"), t("segment.no"), any)}
        title={t("segment.emailConsent")}
      />
      <CrmSelect
        defaultValue={triValue(criteria.hasSmsConsent)}
        id="segment-sms-consent"
        name="hasSmsConsent"
        options={TRI(t("segment.yes"), t("segment.no"), any)}
        title={t("segment.smsConsent")}
      />
      {editing ? (
        <CrmSelect
          defaultValue={segment.archived ? "yes" : "no"}
          hint={t("segment.archivedHint")}
          id="segment-archived"
          name="archived"
          options={[
            { value: "no", label: t("segment.active") },
            { value: "yes", label: t("segment.archived") },
          ]}
          title={t("segment.state")}
        />
      ) : null}
    </CrmDialog>
  );
}
