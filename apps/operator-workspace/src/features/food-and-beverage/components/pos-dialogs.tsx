"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FormError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@ranza/ui";
import type {
  MenuItemRow,
  OutletType,
  ServiceContext,
  SettlementMethod,
} from "@ranza/food-and-beverage";
import { MEALS, SERVICE_CONTEXTS } from "../vocabulary";
import {
  addLineAction,
  applyDiscountAction,
  openOrderAction,
  settleOrderAction,
  voidLineAction,
  voidOrderAction,
} from "../../../server/food-and-beverage";
import type { FnbViewData } from "../../../server/food-and-beverage-data";
import { toTypedAmount } from "../../../lib/amount";
import { useFnbCommand } from "../use-fnb-command";

function DialogFrame({
  children,
  description,
  onClose,
  onSubmit,
  title,
}: {
  children: ReactNode;
  description?: string;
  onClose: () => void;
  onSubmit: () => void;
  title: string;
}) {
  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? (
              <DialogDescription>{description}</DialogDescription>
            ) : null}
          </DialogHeader>
          {children}
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Footer({
  disabled,
  label,
  onClose,
  pending,
  tone,
}: {
  disabled?: boolean;
  label: string;
  onClose: () => void;
  pending: boolean;
  tone?: "destructive";
}) {
  const c = useTranslations("foodAndBeverage.common");
  return (
    <DialogFooter>
      <Button onClick={onClose} type="button" variant="outline">
        {c("cancel")}
      </Button>
      <Button
        data-testid="fnb-dialog-submit"
        disabled={pending || disabled}
        type="submit"
        variant={tone ?? "default"}
      >
        {pending ? c("saving") : label}
      </Button>
    </DialogFooter>
  );
}

/** The service a kind of outlet is usually for, so the common order is one choice, not two. */
const DEFAULT_CONTEXT: Record<OutletType, ServiceContext> = {
  restaurant: "table",
  bar: "table",
  cafe: "table",
  room_service: "room_service",
  minibar: "minibar",
  dining_hall: "meal_plan",
};

export function OpenOrderDialog({
  data,
  locale,
  onClose,
  onOpened,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
  onClose: () => void;
  onOpened: (orderId: string) => void;
}) {
  const t = useTranslations("foodAndBeverage.pos.open");
  const f = useTranslations("foodAndBeverage");
  const command = useFnbCommand();
  const outlets = data.outlets.filter((outlet) => outlet.isActive);
  const [key] = useState(() => crypto.randomUUID());
  const [outletId, setOutletId] = useState(outlets[0]?.id ?? "");
  const outlet = outlets.find((one) => one.id === outletId);
  const [context, setContext] = useState<ServiceContext>(
    outlet ? DEFAULT_CONTEXT[outlet.type] : "table",
  );
  const [label, setLabel] = useState("");
  const [stayId, setStayId] = useState("");
  const [meal, setMeal] = useState("breakfast");

  const wantsStay =
    context === "room_service" ||
    context === "minibar" ||
    context === "meal_plan";
  const wantsLabel = context === "table" || context === "takeaway";

  return (
    <DialogFrame
      description={t("hint")}
      onClose={onClose}
      onSubmit={() =>
        command.run(
          () =>
            openOrderAction(locale, data.propertyId, {
              outletId,
              context,
              label,
              stayId: wantsStay ? stayId : null,
              meal: context === "meal_plan" ? meal : null,
              idempotencyKey: key,
            }),
          (id) => (id ? onOpened(id) : onClose()),
        )
      }
      title={t("title")}
    >
      <div className="my-4 grid gap-4">
        <Field htmlFor="fnb-open-outlet" label={t("outlet")}>
          <Select
            onValueChange={(value) => {
              setOutletId(value);
              const next = outlets.find((one) => one.id === value);
              if (next) setContext(DEFAULT_CONTEXT[next.type]);
            }}
            value={outletId}
          >
            <SelectTrigger id="fnb-open-outlet">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {outlets.map((one) => (
                <SelectItem key={one.id} value={one.id}>
                  {one.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field htmlFor="fnb-open-context" label={t("context")}>
          <Select
            onValueChange={(value) => setContext(value as ServiceContext)}
            value={context}
          >
            <SelectTrigger id="fnb-open-context">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SERVICE_CONTEXTS.map((one) => (
                <SelectItem key={one} value={one}>
                  {f(`contexts.${one}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {wantsLabel ? (
          <Field htmlFor="fnb-open-label" label={t("table")}>
            <Input
              autoFocus
              id="fnb-open-label"
              maxLength={60}
              onChange={(event) => setLabel(event.target.value)}
              value={label}
            />
          </Field>
        ) : null}
        {wantsStay ? (
          <Field htmlFor="fnb-open-stay" label={t("room")}>
            <Select onValueChange={setStayId} value={stayId}>
              <SelectTrigger id="fnb-open-stay">
                <SelectValue placeholder={t("chooseRoom")} />
              </SelectTrigger>
              <SelectContent>
                {data.stays.map((stay) => (
                  <SelectItem key={stay.stayId} value={stay.stayId}>
                    {stay.roomName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        {context === "meal_plan" ? (
          <Field htmlFor="fnb-open-meal" label={t("meal")}>
            <Select onValueChange={setMeal} value={meal}>
              <SelectTrigger id="fnb-open-meal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEALS.map((one) => (
                  <SelectItem key={one} value={one}>
                    {f(`meals.${one}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        {command.failure ? <FormError>{command.failure}</FormError> : null}
      </div>
      <Footer
        disabled={!outletId || (wantsStay && stayId === "")}
        label={t("submit")}
        onClose={onClose}
        pending={command.isPending}
      />
    </DialogFrame>
  );
}

export function AddLineDialog({
  currency,
  item,
  locale,
  onClose,
  orderId,
  propertyId,
}: {
  currency: string;
  item: MenuItemRow;
  locale: SupportedLocale;
  onClose: () => void;
  orderId: string;
  propertyId: string;
}) {
  const t = useTranslations("foodAndBeverage.pos.add");
  const command = useFnbCommand();
  const [portions, setPortions] = useState("1");
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [notes, setNotes] = useState("");
  const count = Number(portions);

  return (
    <DialogFrame
      onClose={onClose}
      onSubmit={() =>
        command.run(
          () =>
            addLineAction(locale, propertyId, {
              orderId,
              menuItemId: item.id,
              portions: count,
              modifierIds: chosen,
              notes,
            }),
          onClose,
        )
      }
      title={item.name}
    >
      <div className="my-4 grid gap-4">
        <Field htmlFor="fnb-add-portions" label={t("portions")}>
          <Input
            autoFocus
            id="fnb-add-portions"
            inputMode="numeric"
            max={999}
            min={1}
            onChange={(event) => setPortions(event.target.value)}
            required
            type="number"
            value={portions}
          />
        </Field>
        <fieldset className="grid gap-2">
          <legend className="text-step--1 font-medium">{t("modifiers")}</legend>
          {item.modifiers
            .filter((modifier) => modifier.isActive)
            .map((modifier) => (
              <div className="flex items-center gap-2" key={modifier.id}>
                <Checkbox
                  checked={chosen.includes(modifier.id)}
                  id={`fnb-mod-${modifier.id}`}
                  onCheckedChange={(checked) =>
                    setChosen((now) =>
                      checked === true
                        ? [...now, modifier.id]
                        : now.filter((id) => id !== modifier.id),
                    )
                  }
                />
                <Label htmlFor={`fnb-mod-${modifier.id}`}>
                  {modifier.name}
                  {modifier.priceDeltaMinor !== 0
                    ? ` (+${formatMoney(modifier.priceDeltaMinor, currency, locale)})`
                    : ""}
                </Label>
              </div>
            ))}
        </fieldset>
        <Field htmlFor="fnb-add-notes" label={t("notes")}>
          <Textarea
            id="fnb-add-notes"
            maxLength={300}
            onChange={(event) => setNotes(event.target.value)}
            value={notes}
          />
        </Field>
        {command.failure ? <FormError>{command.failure}</FormError> : null}
      </div>
      <Footer
        disabled={!Number.isInteger(count) || count < 1 || count > 999}
        label={t("submit")}
        onClose={onClose}
        pending={command.isPending}
      />
    </DialogFrame>
  );
}

export function DiscountDialog({
  currency,
  locale,
  onClose,
  order,
  propertyId,
}: {
  currency: string;
  locale: SupportedLocale;
  onClose: () => void;
  order: NonNullable<FnbViewData["order"]>;
  propertyId: string;
}) {
  const t = useTranslations("foodAndBeverage.pos.discountDialog");
  const command = useFnbCommand();
  const [amount, setAmount] = useState(
    order.discountMinor > 0 ? toTypedAmount(order.discountMinor, currency) : "",
  );
  const [reason, setReason] = useState("");

  return (
    <DialogFrame
      description={t("hint", {
        total: formatMoney(order.subtotalMinor, currency, locale),
      })}
      onClose={onClose}
      onSubmit={() =>
        command.run(
          () =>
            applyDiscountAction(locale, propertyId, {
              orderId: order.id,
              amount,
              reason,
            }),
          onClose,
        )
      }
      title={t("title")}
    >
      <div className="my-4 grid gap-4">
        <Field
          htmlFor="fnb-discount-amount"
          label={t("amount")}
          hint={t("clearHint")}
        >
          <Input
            autoFocus
            id="fnb-discount-amount"
            inputMode="decimal"
            onChange={(event) => setAmount(event.target.value)}
            value={amount}
          />
        </Field>
        <Field htmlFor="fnb-discount-reason" label={t("reason")}>
          <Textarea
            id="fnb-discount-reason"
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            required
            value={reason}
          />
        </Field>
        {command.failure ? <FormError>{command.failure}</FormError> : null}
      </div>
      <Footer
        disabled={reason.trim().length < 3}
        label={t("submit")}
        onClose={onClose}
        pending={command.isPending}
      />
    </DialogFrame>
  );
}

export function VoidDialog({
  kind,
  locale,
  onClose,
  propertyId,
  targetId,
}: {
  kind: "line" | "order";
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  targetId: string;
}) {
  const t = useTranslations("foodAndBeverage.pos.voidDialog");
  const command = useFnbCommand();
  const [reason, setReason] = useState("");

  return (
    <DialogFrame
      description={t(kind === "line" ? "lineHint" : "orderHint")}
      onClose={onClose}
      onSubmit={() =>
        command.run(
          () =>
            kind === "line"
              ? voidLineAction(locale, propertyId, { lineId: targetId, reason })
              : voidOrderAction(locale, propertyId, {
                  orderId: targetId,
                  reason,
                }),
          onClose,
        )
      }
      title={t(kind === "line" ? "lineTitle" : "orderTitle")}
    >
      <div className="my-4 grid gap-4">
        <Field htmlFor="fnb-void-reason" label={t("reason")}>
          <Textarea
            autoFocus
            id="fnb-void-reason"
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            required
            value={reason}
          />
        </Field>
        {command.failure ? <FormError>{command.failure}</FormError> : null}
      </div>
      <Footer
        disabled={reason.trim().length < 3}
        label={t(kind === "line" ? "lineSubmit" : "orderSubmit")}
        onClose={onClose}
        pending={command.isPending}
        tone="destructive"
      />
    </DialogFrame>
  );
}

export function SettleDialog({
  data,
  locale,
  onClose,
  order,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
  onClose: () => void;
  order: NonNullable<FnbViewData["order"]>;
}) {
  const t = useTranslations("foodAndBeverage.pos.settleDialog");
  const f = useTranslations("foodAndBeverage");
  const command = useFnbCommand();
  const [key] = useState(() => crypto.randomUUID());

  const onFolio = order.stayId !== null && data.folios.length > 0;
  const methods: SettlementMethod[] =
    order.context === "meal_plan"
      ? ["meal_plan_included"]
      : [...(onFolio ? (["folio_charge"] as const) : []), "cash", "card"];
  const [method, setMethod] = useState<SettlementMethod>(methods[0] ?? "cash");
  const [folioId, setFolioId] = useState(
    data.folios.find((folio) => folio.isPrimary)?.id ??
      data.folios[0]?.id ??
      "",
  );

  return (
    <DialogFrame
      description={t("hint", {
        total: formatMoney(order.totalMinor, order.currency, locale),
      })}
      onClose={onClose}
      onSubmit={() =>
        command.run(
          () =>
            settleOrderAction(locale, data.propertyId, {
              orderId: order.id,
              method,
              folioId: method === "folio_charge" ? folioId : null,
              idempotencyKey: key,
            }),
          onClose,
        )
      }
      title={t("title")}
    >
      <div className="my-4 grid gap-4">
        <Field htmlFor="fnb-settle-method" label={t("method")}>
          <Select
            onValueChange={(value) => setMethod(value as SettlementMethod)}
            value={method}
          >
            <SelectTrigger id="fnb-settle-method">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {methods.map((one) => (
                <SelectItem key={one} value={one}>
                  {f(`methods.${one}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {method === "folio_charge" ? (
          <Field htmlFor="fnb-settle-folio" label={t("folio")}>
            <Select onValueChange={setFolioId} value={folioId}>
              <SelectTrigger id="fnb-settle-folio">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.folios.map((folio) => (
                  <SelectItem key={folio.id} value={folio.id}>
                    {folio.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        <p className="text-step--1 text-muted-foreground">
          {t(`explain.${method}`)}
        </p>
        {command.failure ? <FormError>{command.failure}</FormError> : null}
      </div>
      <Footer
        disabled={method === "folio_charge" && folioId === ""}
        label={t("submit")}
        onClose={onClose}
        pending={command.isPending}
      />
    </DialogFrame>
  );
}
