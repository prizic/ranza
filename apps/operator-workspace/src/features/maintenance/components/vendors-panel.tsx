"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Plus } from "lucide-react";
import type { Vendor } from "@ranza/maintenance";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import { Button, EmptyState, Field, Input } from "@ranza/ui";
import type { DeskOutcome } from "../../../server/desk-outcome";
import {
  saveVendor,
  setVendorRetired,
} from "../../../server/maintenance-vendors";
import { DeskFailure } from "../../portal-desk/desk-failure";

// Restated from `VENDOR_*` in `@ranza/maintenance`: that entry point carries
// the database client, which a client component cannot import.
const LIMITS = { name: 120, trade: 80, phone: 40, email: 254, note: 500 };

type Draft = Record<"name" | "trade" | "phone" | "email" | "note", string>;
const BLANK: Draft = { name: "", trade: "", phone: "", email: "", note: "" };

const draftOf = (vendor: Vendor): Draft => ({
  name: vendor.name,
  trade: vendor.trade ?? "",
  phone: vendor.phone ?? "",
  email: vendor.email ?? "",
  note: vendor.note ?? "",
});

const orNull = (value: string) => (value.trim() === "" ? null : value);

/**
 * The Property's vendors (MT-DEF-12): who it calls out, to be picked on a work
 * order in one press. A vendor is never deleted, because past work orders name
 * it; it is retired and may be reinstated.
 */
export function VendorsPanel({
  locale,
  propertyId,
  vendors,
}: {
  locale: SupportedLocale;
  propertyId: string;
  vendors: readonly Vendor[];
}) {
  const t = useTranslations("portalDesk.vendors");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const set = (field: keyof Draft) => (value: string) =>
    setDraft((current) => ({ ...current, [field]: value }));

  function open(next: Vendor | null) {
    setEditing(next ? next.vendorId : "new");
    setDraft(next ? draftOf(next) : BLANK);
    setOutcome(null);
    setSaved(false);
  }

  function submit() {
    if (pending || draft.name.trim() === "") return;
    startTransition(async () => {
      const result = await saveVendor({
        locale,
        propertyId,
        vendorId: editing === "new" ? null : editing,
        fields: {
          name: draft.name,
          trade: orNull(draft.trade),
          phone: orNull(draft.phone),
          email: orNull(draft.email),
          note: orNull(draft.note),
        },
      });
      setOutcome(result);
      if (result.status === "done") {
        setSaved(true);
        setEditing(null);
      }
    });
  }

  function retire(vendor: Vendor) {
    startTransition(async () => {
      setSaved(false);
      setOutcome(
        await setVendorRetired({
          locale,
          vendorId: vendor.vendorId,
          retired: !vendor.retired,
        }),
      );
    });
  }

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid max-w-prose gap-1">
          <h3 className="m-0 text-step-1 font-medium">{t("heading")}</h3>
          <p className="m-0 text-step--1 text-muted-foreground">{t("lead")}</p>
        </div>
        {editing === null ? (
          <Button onClick={() => open(null)}>
            <Plus aria-hidden="true" className="size-4" />
            {t("add")}
          </Button>
        ) : null}
      </div>

      <div aria-live="polite" className="empty:hidden">
        {saved ? (
          <p className="m-0 text-step--1" role="status">
            {t("saved")}
          </p>
        ) : null}
        <DeskFailure
          messages={{ duplicate: t("duplicate"), invalid: t("invalid") }}
          outcome={outcome}
        />
      </div>

      {editing === null ? null : (
        <form
          className="grid gap-4 rounded-lg border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="vendor-name" label={t("name")}>
              <Input
                id="vendor-name"
                maxLength={LIMITS.name}
                onChange={(event) => set("name")(event.target.value)}
                value={draft.name}
              />
            </Field>
            <Field htmlFor="vendor-trade" label={t("trade")}>
              <Input
                id="vendor-trade"
                maxLength={LIMITS.trade}
                onChange={(event) => set("trade")(event.target.value)}
                placeholder={t("tradePlaceholder")}
                value={draft.trade}
              />
            </Field>
            <Field htmlFor="vendor-phone" label={t("phone")}>
              <Input
                id="vendor-phone"
                inputMode="tel"
                maxLength={LIMITS.phone}
                onChange={(event) => set("phone")(event.target.value)}
                value={draft.phone}
              />
            </Field>
            <Field htmlFor="vendor-email" label={t("email")}>
              <Input
                id="vendor-email"
                inputMode="email"
                maxLength={LIMITS.email}
                onChange={(event) => set("email")(event.target.value)}
                value={draft.email}
              />
            </Field>
          </div>
          <Field htmlFor="vendor-note" label={t("note")}>
            <Input
              id="vendor-note"
              maxLength={LIMITS.note}
              onChange={(event) => set("note")(event.target.value)}
              value={draft.note}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={pending || draft.name.trim() === ""}
              type="submit"
            >
              {t("save")}
            </Button>
            <Button
              disabled={pending}
              onClick={() => setEditing(null)}
              type="button"
              variant="ghost"
            >
              {t("cancelEdit")}
            </Button>
            {draft.name.trim() === "" ? (
              <span className="text-step--1 text-muted-foreground">
                {t("hintName")}
              </span>
            ) : null}
          </div>
        </form>
      )}

      {vendors.length === 0 ? (
        editing === null ? (
          <EmptyState description={t("empty")} title={t("heading")} />
        ) : null
      ) : (
        <ul className="m-0 grid list-none gap-0 p-0">
          {vendors.map((vendor) => (
            <li
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3"
              key={vendor.vendorId}
            >
              <div className="grid min-w-0 gap-0.5">
                <p className="m-0 font-medium">
                  {isolate(vendor.name)}
                  {vendor.retired ? (
                    <span className="ms-2 text-step--1 font-normal text-muted-foreground">
                      {t("retired")}
                    </span>
                  ) : null}
                </p>
                <p className="m-0 text-step--1 text-muted-foreground">
                  {[vendor.trade, vendor.phone, vendor.email]
                    .filter((part): part is string => part !== null)
                    .map(isolate)
                    .join(" · ")}
                </p>
                {vendor.note ? (
                  <p className="m-0 text-step--1 text-muted-foreground">
                    {isolate(vendor.note)}
                  </p>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button
                  aria-label={t("editFor", { name: vendor.name })}
                  disabled={pending}
                  onClick={() => open(vendor)}
                  size="sm"
                  variant="outline"
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                  {t("edit")}
                </Button>
                <Button
                  aria-label={
                    vendor.retired
                      ? t("reinstateFor", { name: vendor.name })
                      : t("retireFor", { name: vendor.name })
                  }
                  disabled={pending}
                  onClick={() => retire(vendor)}
                  size="sm"
                  variant="ghost"
                >
                  {vendor.retired ? t("reinstate") : t("retire")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
