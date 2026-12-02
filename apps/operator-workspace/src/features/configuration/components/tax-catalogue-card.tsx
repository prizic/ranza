"use client";

import { useTranslations } from "next-intl";
import { Percent } from "lucide-react";
import {
  DialogSection,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  fieldClassName,
} from "@ranza/ui";
import type { ChargeCategory, ChargeItem, TaxRule } from "@ranza/folios";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import { toTypedAmount } from "../../../lib/amount";
import { saveChargeItem, saveTaxRule } from "../../../server/finance";
import {
  BillingDialog,
  TextSection,
} from "../../finance/components/billing-dialog";
import { SettingsCard } from "./settings-card";

const TAX_TYPES = ["vat", "accommodation_tax", "city_tax", "other"] as const;
const APPLIES = ["room", "incidental", "all"] as const;
const selectClassName = `${fieldClassName} w-full`;

/** A percentage as it is typed back in: 750 basis points is "7.5". */
const percent = (bps: number) => String(bps / 100);

/**
 * The Property's tax rules and its charge catalogue (RANZ-80, ADR 0072).
 *
 * A rate is a percentage to two places, held as whole basis points, and a rule
 * is inclusive when the price already contains it. A rule is switched off, not
 * deleted: lines already posted name it. Anyone who reaches the Property reads
 * both; changing them is `configuration.manage`, which the policies decide.
 */
export function TaxCatalogueCard({
  categories,
  currency,
  items,
  locale,
  mayConfigure,
  propertyId,
  rules,
}: {
  categories: readonly ChargeCategory[];
  currency: string;
  items: readonly ChargeItem[];
  locale: SupportedLocale;
  mayConfigure: boolean;
  propertyId: string;
  rules: readonly TaxRule[];
}) {
  const b = useTranslations("billing");
  const t = useTranslations();
  const money = (minor: number) => formatMoney(minor, currency, locale);

  return (
    <SettingsCard
      hint={b("config.hint")}
      icon={Percent}
      id="taxes"
      title={b("config.title")}
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8">
        <section aria-labelledby="tax-rules-heading" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-step-0 font-medium" id="tax-rules-heading">
              {b("config.rules")}
            </h3>
            {mayConfigure ? (
              <RuleDialog
                currency={currency}
                locale={locale}
                propertyId={propertyId}
              />
            ) : null}
          </div>
          {rules.length === 0 ? (
            <p className="mt-3 text-step--1 text-muted-foreground">
              {b("config.noRules")}
            </p>
          ) : (
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead>{b("config.name")}</TableHead>
                  <TableHead className="text-end">{b("config.rate")}</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    {b("config.appliesTo")}
                  </TableHead>
                  <TableHead className="text-end">
                    <span className="sr-only">{t("action")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell>
                      <bdi>{rule.name}</bdi>
                      <span className="ms-2 font-mono text-step--1 text-muted-foreground">
                        <bdi>{rule.code}</bdi>
                      </span>
                      {rule.isActive ? null : (
                        <span className="ms-2 text-step--1 text-muted-foreground">
                          {b("config.off")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {b(
                        rule.isInclusive
                          ? "catalogue.inclusiveRate"
                          : "catalogue.exclusiveRate",
                        {
                          rate: rule.rateBps / 100,
                        },
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {b(`config.appliesToValues.${rule.appliesToCategory}`)}
                    </TableCell>
                    <TableCell className="text-end">
                      {mayConfigure ? (
                        <RuleDialog
                          currency={currency}
                          existing={rule}
                          locale={locale}
                          propertyId={propertyId}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>

        <section aria-labelledby="charge-items-heading" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-step-0 font-medium" id="charge-items-heading">
              {b("config.items")}
            </h3>
            {mayConfigure ? (
              <ItemDialog
                categories={categories}
                currency={currency}
                locale={locale}
                propertyId={propertyId}
                rules={rules}
              />
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="mt-3 text-step--1 text-muted-foreground">
              {b("config.noItems")}
            </p>
          ) : (
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead>{b("config.name")}</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    {b("config.category")}
                  </TableHead>
                  <TableHead className="text-end">
                    {b("config.amount")}
                  </TableHead>
                  <TableHead className="text-end">
                    <span className="sr-only">{t("action")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <bdi>{item.name}</bdi>
                      <span className="ms-2 font-mono text-step--1 text-muted-foreground">
                        <bdi>{item.code}</bdi>
                      </span>
                      {item.isActive ? null : (
                        <span className="ms-2 text-step--1 text-muted-foreground">
                          {b("config.off")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {b(`config.categories.${item.category}`)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(item.defaultAmountMinor)}
                    </TableCell>
                    <TableCell className="text-end">
                      {mayConfigure ? (
                        <ItemDialog
                          categories={categories}
                          currency={currency}
                          existing={item}
                          locale={locale}
                          propertyId={propertyId}
                          rules={rules}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </div>
    </SettingsCard>
  );
}

function RuleDialog({
  currency,
  existing,
  locale,
  propertyId,
}: {
  currency: string;
  existing?: TaxRule;
  locale: SupportedLocale;
  propertyId: string;
}) {
  const b = useTranslations("billing");
  return (
    <BillingDialog
      action={saveTaxRule}
      art="/illustrations/dialogs/payslip.svg"
      currency={currency}
      eyebrow={existing ? b("config.editRule") : b("config.addRule")}
      heading={existing ? existing.name : b("config.rules")}
      hidden={{
        property: propertyId,
        ...(existing ? { id: existing.id, code: existing.code } : {}),
      }}
      locale={locale}
      refused={b("config.refused")}
      submit={b("config.save")}
      submitting={b("config.saving")}
      trigger={existing ? b("config.edit") : b("config.addRule")}
      triggerVariant={existing ? "ghost" : "outline"}
    >
      {existing ? null : (
        <TextSection
          hint={b("config.codeHint")}
          id="rule-code"
          maxLength={32}
          name="code"
          required
          title={b("config.code")}
        />
      )}
      <TextSection
        defaultValue={existing?.name}
        id="rule-name"
        maxLength={120}
        name="name"
        required
        title={b("config.name")}
      />
      <TextSection
        defaultValue={existing ? percent(existing.rateBps) : ""}
        hint={b("config.rateHint")}
        id="rule-rate"
        inputMode="decimal"
        name="rate"
        required
        title={b("config.rate")}
      />
      <DialogSection labelFor="rule-type" title={b("config.type")}>
        <select
          className={selectClassName}
          defaultValue={existing?.taxType ?? "vat"}
          id="rule-type"
          name="taxType"
        >
          {TAX_TYPES.map((value) => (
            <option key={value} value={value}>
              {b(`config.taxTypes.${value}`)}
            </option>
          ))}
        </select>
      </DialogSection>
      <DialogSection labelFor="rule-applies" title={b("config.appliesTo")}>
        <select
          className={selectClassName}
          defaultValue={existing?.appliesToCategory ?? "all"}
          id="rule-applies"
          name="appliesTo"
        >
          {APPLIES.map((value) => (
            <option key={value} value={value}>
              {b(`config.appliesToValues.${value}`)}
            </option>
          ))}
        </select>
      </DialogSection>
      <DialogSection title={b("config.inclusive")}>
        <label className="flex items-center gap-2 text-sm">
          <input
            defaultChecked={existing?.isInclusive ?? false}
            name="inclusive"
            type="checkbox"
          />
          {b("config.inclusiveHint")}
        </label>
      </DialogSection>
      <DialogSection title={b("config.active")}>
        <label className="flex items-center gap-2 text-sm">
          <input
            defaultChecked={existing?.isActive ?? true}
            name="active"
            type="checkbox"
          />
          {b("config.activeHint")}
        </label>
      </DialogSection>
    </BillingDialog>
  );
}

function ItemDialog({
  categories,
  currency,
  existing,
  locale,
  propertyId,
  rules,
}: {
  categories: readonly ChargeCategory[];
  currency: string;
  existing?: ChargeItem;
  locale: SupportedLocale;
  propertyId: string;
  rules: readonly TaxRule[];
}) {
  const b = useTranslations("billing");
  return (
    <BillingDialog
      action={saveChargeItem}
      art="/illustrations/dialogs/payslip.svg"
      currency={currency}
      eyebrow={existing ? b("config.editItem") : b("config.addItem")}
      heading={existing ? existing.name : b("config.items")}
      hidden={{
        property: propertyId,
        ...(existing ? { id: existing.id, code: existing.code } : {}),
      }}
      locale={locale}
      refused={b("config.refused")}
      submit={b("config.save")}
      submitting={b("config.saving")}
      trigger={existing ? b("config.edit") : b("config.addItem")}
      triggerVariant={existing ? "ghost" : "outline"}
    >
      {existing ? null : (
        <TextSection
          hint={b("config.codeHint")}
          id="item-code"
          maxLength={32}
          name="code"
          required
          title={b("config.code")}
        />
      )}
      <TextSection
        defaultValue={existing?.name}
        id="item-name"
        maxLength={120}
        name="name"
        required
        title={b("config.name")}
      />
      <DialogSection labelFor="item-category" title={b("config.category")}>
        <select
          className={selectClassName}
          defaultValue={existing?.category ?? "other"}
          id="item-category"
          name="category"
        >
          {categories.map((value) => (
            <option key={value} value={value}>
              {b(`config.categories.${value}`)}
            </option>
          ))}
        </select>
      </DialogSection>
      <TextSection
        defaultValue={
          existing ? toTypedAmount(existing.defaultAmountMinor, currency) : ""
        }
        id="item-amount"
        inputMode="decimal"
        name="amount"
        required
        title={b("config.amount")}
      />
      <DialogSection labelFor="item-rule" title={b("catalogue.tax")}>
        <select
          className={selectClassName}
          defaultValue={existing?.taxRuleId ?? ""}
          id="item-rule"
          name="taxRule"
        >
          <option value="">{b("catalogue.noTax")}</option>
          {rules
            .filter((rule) => rule.isActive)
            .map((rule) => (
              <option key={rule.id} value={rule.id}>
                {rule.name}
              </option>
            ))}
        </select>
      </DialogSection>
      <DialogSection title={b("config.active")}>
        <label className="flex items-center gap-2 text-sm">
          <input
            defaultChecked={existing?.isActive ?? true}
            name="active"
            type="checkbox"
          />
          {b("config.activeHint")}
        </label>
      </DialogSection>
    </BillingDialog>
  );
}
