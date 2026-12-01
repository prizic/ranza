"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { SupplierSummary } from "@ranza/adapter-procurement";
import type { SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  Input,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import {
  saveSupplier,
  type ProcurementOutcome,
} from "../../../server/procurement";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { OutcomeLine } from "./shared";

export interface SupplierLimits {
  code: number;
  name: number;
  contact: number;
  email: number;
  phone: number;
  taxId: number;
  paymentTermsDays: number;
}

/**
 * Adding or editing a supplier (PR-S1). A supplier is never deleted, so the
 * code, which every document quotes, is fixed once it exists; everything else
 * can be corrected, and a supplier stops being used by being archived.
 */
export function SupplierDialog({
  supplier,
  locale,
  organizationId,
  defaultCurrency,
  limits,
  onClose,
  onDone,
}: {
  supplier: SupplierSummary | null;
  locale: SupportedLocale;
  organizationId: string;
  defaultCurrency: string;
  limits: SupplierLimits;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("procurement");
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    saveSupplier,
    { status: "idle" },
  );
  const [code, setCode] = useState(supplier?.code ?? "");
  const [name, setName] = useState(supplier?.name ?? "");
  const [taxId, setTaxId] = useState(supplier?.taxId ?? "");
  const [contactName, setContactName] = useState(supplier?.contactName ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [terms, setTerms] = useState(
    supplier ? String(supplier.paymentTermsDays) : "",
  );
  const [currency, setCurrency] = useState(
    supplier?.defaultCurrency ?? defaultCurrency,
  );

  useEffect(() => {
    if (outcome.status === "done") {
      onDone();
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const complete =
    name.trim() !== "" && (supplier !== null || code.trim() !== "");

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("suppliers.formTitle")}
            heading={
              supplier
                ? t("suppliers.editHeading", { name: supplier.name })
                : t("suppliers.addHeading")
            }
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="organizationId" type="hidden" value={organizationId} />
          <input name="supplierId" type="hidden" value={supplier?.id ?? ""} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("suppliers.formDescription")}
            </DialogDescription>
            {supplier === null ? (
              <DialogSection
                hint={t("suppliers.codeHint")}
                labelFor="supplier-code"
                title={t("suppliers.codeLabel")}
              >
                <Input
                  aria-describedby="supplier-code-hint"
                  autoComplete="off"
                  className={fieldClassName}
                  id="supplier-code"
                  maxLength={limits.code}
                  name="code"
                  onChange={(event) => setCode(event.target.value)}
                  value={code}
                />
              </DialogSection>
            ) : null}
            <DialogSection
              labelFor="supplier-name"
              title={t("suppliers.nameLabel")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="supplier-name"
                maxLength={limits.name}
                name="name"
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
            </DialogSection>
            <DialogSection
              labelFor="supplier-contact"
              title={t("suppliers.contactName")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="supplier-contact"
                maxLength={limits.contact}
                name="contactName"
                onChange={(event) => setContactName(event.target.value)}
                value={contactName}
              />
            </DialogSection>
            <DialogSection
              labelFor="supplier-email"
              title={t("suppliers.email")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="supplier-email"
                maxLength={limits.email}
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                value={email}
              />
            </DialogSection>
            <DialogSection
              labelFor="supplier-phone"
              title={t("suppliers.phone")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="supplier-phone"
                maxLength={limits.phone}
                name="phone"
                onChange={(event) => setPhone(event.target.value)}
                type="tel"
                value={phone}
              />
            </DialogSection>
            <DialogSection labelFor="supplier-tax" title={t("suppliers.taxId")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="supplier-tax"
                maxLength={limits.taxId}
                name="taxId"
                onChange={(event) => setTaxId(event.target.value)}
                value={taxId}
              />
            </DialogSection>
            <DialogSection
              labelFor="supplier-terms"
              title={t("suppliers.paymentTerms")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="supplier-terms"
                inputMode="numeric"
                max={limits.paymentTermsDays}
                min={0}
                name="paymentTermsDays"
                onChange={(event) => setTerms(event.target.value)}
                type="number"
                value={terms}
              />
            </DialogSection>
            {supplier === null ? (
              <DialogSection
                labelFor="supplier-currency"
                title={t("suppliers.defaultCurrency")}
              >
                <Input
                  autoComplete="off"
                  className={fieldClassName}
                  id="supplier-currency"
                  maxLength={3}
                  name="currency"
                  onChange={(event) => setCurrency(event.target.value)}
                  value={currency}
                />
              </DialogSection>
            ) : null}
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={complete ? null : t("suppliers.missing")}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !complete} type="submit">
              {t("suppliers.save")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
