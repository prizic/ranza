"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import type {
  MaintenanceRequestCard,
  PartUsed,
  Vendor,
} from "@ranza/maintenance";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  DialogSection,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ranza/ui";
import type { DeskOutcome } from "../../../server/desk-outcome";
import {
  addPart,
  assignVendorToRequest,
  loadParts,
} from "../../../server/maintenance-vendors";
import { DeskFailure } from "../../portal-desk/desk-failure";
import { formatInstant } from "./look";

const NONE = "none";

/**
 * Who the work order was sent to, from the Property's list (MT-DEF-12).
 *
 * Picking is one press and fills in the name the cost section shows: the pick
 * is the source of that name. Typing another name under Cost lets go of the
 * pick, so a vendor who is not on the list still works. A retired vendor stays
 * named on the work orders they did and is offered only there.
 */
export function RequestVendor({
  locale,
  mayManage,
  request,
  vendors,
}: {
  locale: SupportedLocale;
  mayManage: boolean;
  request: MaintenanceRequestCard;
  vendors: readonly Vendor[];
}) {
  const t = useTranslations("portalDesk.vendors");
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const closed = request.status === "done" || request.status === "cancelled";
  const choices = vendors.filter(
    (vendor) => !vendor.retired || vendor.vendorId === request.vendorId,
  );
  const picked = choices.find((vendor) => vendor.vendorId === request.vendorId);
  const label = (vendor: Vendor) =>
    vendor.retired
      ? t("retiredSuffix", { name: isolate(vendor.name) })
      : isolate(vendor.name);

  // Nothing to pick and nothing to show: no section, no empty control.
  if (!mayManage && picked === undefined) return null;
  if (mayManage && choices.length === 0 && picked === undefined) return null;

  if (!mayManage || closed) {
    return (
      <DialogSection title={t("sectionTitle")}>
        <p className="m-0 text-step--1">{picked ? label(picked) : t("none")}</p>
      </DialogSection>
    );
  }

  return (
    <DialogSection labelFor="sheet-vendor" title={t("sectionTitle")}>
      <div className="grid gap-2">
        <Select
          disabled={pending}
          onValueChange={(value) =>
            startTransition(async () => {
              setOutcome(
                await assignVendorToRequest({
                  locale,
                  requestId: request.requestId,
                  vendorId: value === NONE ? null : value,
                }),
              );
            })
          }
          value={request.vendorId ?? NONE}
        >
          <SelectTrigger className="w-full" id="sheet-vendor">
            <SelectValue>{picked ? label(picked) : t("none")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("none")}</SelectItem>
            {choices.map((vendor) => (
              <SelectItem key={vendor.vendorId} value={vendor.vendorId}>
                {label(vendor)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="m-0 text-step--1 text-muted-foreground">
          {t("pickHint")}
        </p>
        <DeskFailure outcome={outcome} />
      </div>
    </DialogSection>
  );
}

/**
 * The spare parts fitted on one work order, read when its sheet opens and not
 * for every card on the board. Append-only: a wrong line is answered by adding
 * another, so there is no edit and no delete, and the panel says so.
 */
export function RequestParts({
  locale,
  mayManage,
  request,
  timeZone,
}: {
  locale: SupportedLocale;
  mayManage: boolean;
  request: MaintenanceRequestCard;
  timeZone: string;
}) {
  const t = useTranslations("portalDesk.parts");
  const [parts, setParts] = useState<PartUsed[] | "loading" | "failed">(
    "loading",
  );
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const requestId = request.requestId;
  useEffect(() => {
    let current = true;
    setParts("loading");
    void loadParts(requestId).then((loaded) => {
      if (current) setParts(loaded ?? "failed");
    });
    return () => {
      current = false;
    };
  }, [requestId]);

  const cancelled = request.status === "cancelled";
  const canAdd = mayManage && !cancelled;
  if (!canAdd && Array.isArray(parts) && parts.length === 0) return null;

  function submit() {
    if (pending || name.trim() === "") return;
    startTransition(async () => {
      const result = await addPart({
        locale,
        requestId,
        name,
        quantity,
        note,
      });
      setOutcome(result);
      if (result.status !== "done") return;
      setName("");
      setQuantity("1");
      setNote("");
      setParts((await loadParts(requestId)) ?? "failed");
    });
  }

  return (
    <DialogSection title={t("title")}>
      <div className="grid gap-3">
        {parts === "loading" ? (
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("loading")}
          </p>
        ) : parts === "failed" ? (
          <p className="m-0 text-step--1 text-destructive" role="alert">
            {t("loadFailed")}
          </p>
        ) : parts.length === 0 ? (
          <p className="m-0 text-step--1 text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="m-0 grid list-none gap-1.5 p-0 text-step--1">
            {parts.map((part) => (
              <li className="grid gap-0.5" key={part.partId}>
                <span className="font-medium">
                  {t("line", { name: isolate(part.name), n: part.quantity })}
                </span>
                <span className="text-muted-foreground">
                  {t("recorded", {
                    who: isolate(part.recordedBy),
                    when: formatInstant(part.recordedAt, locale, timeZone),
                  })}
                  {part.note ? ` · ${isolate(part.note)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}

        {canAdd ? (
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
              <Field htmlFor="part-name" label={t("name")}>
                <Input
                  id="part-name"
                  maxLength={120}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={t("namePlaceholder")}
                  value={name}
                />
              </Field>
              <Field htmlFor="part-quantity" label={t("quantity")}>
                <Input
                  id="part-quantity"
                  inputMode="numeric"
                  onChange={(event) => setQuantity(event.target.value)}
                  value={quantity}
                />
              </Field>
            </div>
            <Field htmlFor="part-note" label={t("note")}>
              <Input
                id="part-note"
                maxLength={300}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t("notePlaceholder")}
                value={note}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={pending || name.trim() === ""}
                size="sm"
                type="submit"
                variant="outline"
              >
                <Plus aria-hidden="true" className="size-4" />
                {pending ? t("adding") : t("add")}
              </Button>
              <span className="text-step--1 text-muted-foreground">
                {outcome?.status === "done" ? t("added") : t("appendOnly")}
              </span>
            </div>
            <DeskFailure
              messages={{
                invalid: t("invalid"),
                partRefused: t("cancelled"),
              }}
              outcome={outcome}
            />
          </form>
        ) : cancelled ? (
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("cancelled")}
          </p>
        ) : null}
      </div>
    </DialogSection>
  );
}
