"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  FormError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { Plus } from "lucide-react";
import type { MenuItemRow } from "@ranza/food-and-beverage";
import { KITCHEN_STATIONS, MENU_CATEGORIES, OUTLET_TYPES } from "../vocabulary";
import {
  createMenuItemAction,
  createModifierAction,
  createOutletAction,
  removeRecipeLineAction,
  setRecipeLineAction,
  updateMenuItemAction,
  updateModifierAction,
  updateOutletAction,
} from "../../../server/food-and-beverage";
import type { FnbViewData } from "../../../server/food-and-beverage-data";
import { parseDecimal, toTypedAmount } from "../../../lib/amount";
import { toTypedQuantity, formatQuantity } from "../../../lib/quantity";
import { useAddress, useFnbCommand } from "../use-fnb-command";

const NO_VALUE = "none";

export function MenuTab({
  data,
  locale,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
}) {
  const t = useTranslations("foodAndBeverage");
  const m = useTranslations("foodAndBeverage.menu");
  const go = useAddress();
  const command = useFnbCommand();
  const [outletDialog, setOutletDialog] = useState(false);
  const [itemDialog, setItemDialog] = useState<MenuItemRow | "new" | null>(
    null,
  );

  const outlet = data.outlets.find((one) => one.id === data.selectedOutletId);
  const editing =
    itemDialog && itemDialog !== "new"
      ? (data.menu.find((item) => item.id === itemDialog.id) ?? itemDialog)
      : itemDialog;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{m("outletsTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          {data.outlets.map((one) => (
            <Button
              aria-pressed={one.id === outlet?.id}
              data-testid="fnb-outlet"
              key={one.id}
              onClick={() => go({ outlet: one.id }, "replace")}
              type="button"
              variant={one.id === outlet?.id ? "default" : "outline"}
            >
              {one.name}
              {one.isActive ? "" : ` · ${m("retired")}`}
            </Button>
          ))}
          {data.can.manage ? (
            <Button
              data-testid="fnb-new-outlet"
              onClick={() => setOutletDialog(true)}
              type="button"
              variant="ghost"
            >
              <Plus aria-hidden="true" className="size-4" />
              {m("newOutlet")}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {!outlet ? (
        <EmptyState description={m("noOutletsLead")} title={m("noOutlets")} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              {outlet.name}
              <span className="ms-3 text-step--1 font-normal text-muted-foreground">
                {t(`outletTypes.${outlet.type}`)} · {outlet.code} ·{" "}
                {outlet.currency}
              </span>
            </CardTitle>
            {data.can.manage ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  data-testid="fnb-new-item"
                  disabled={!outlet.isActive}
                  onClick={() => setItemDialog("new")}
                  type="button"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {m("newItem")}
                </Button>
                <Button
                  disabled={command.isPending}
                  onClick={() =>
                    command.run(() =>
                      updateOutletAction(locale, data.propertyId, {
                        outletId: outlet.id,
                        isActive: !outlet.isActive,
                      }),
                    )
                  }
                  type="button"
                  variant="outline"
                >
                  {outlet.isActive ? m("retire") : m("reopen")}
                </Button>
              </div>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            {command.failure ? <FormError>{command.failure}</FormError> : null}
            {data.menu.length === 0 ? (
              <p className="text-muted-foreground">{m("noItems")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{m("columns.name")}</TableHead>
                    <TableHead>{m("columns.category")}</TableHead>
                    <TableHead className="text-end">
                      {m("columns.price")}
                    </TableHead>
                    <TableHead>{m("columns.station")}</TableHead>
                    <TableHead>{m("columns.tax")}</TableHead>
                    <TableHead className="text-end">
                      <span className="sr-only">{m("columns.action")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.menu.map((item) => (
                    <TableRow
                      className={item.isAvailable ? undefined : "opacity-60"}
                      data-testid="fnb-item-row"
                      key={item.id}
                    >
                      <TableCell>
                        <span className="font-medium">{item.name}</span>
                        <span className="block text-step--1 text-muted-foreground">
                          {item.sku}
                          {item.recipe.length > 0
                            ? ` · ${m("recipeCount", { count: item.recipe.length })}`
                            : ""}
                        </span>
                      </TableCell>
                      <TableCell>{t(`categories.${item.category}`)}</TableCell>
                      <TableCell className="text-end">
                        {formatMoney(
                          item.unitPriceMinor,
                          outlet.currency,
                          locale,
                        )}
                      </TableCell>
                      <TableCell>{t(`stations.${item.station}`)}</TableCell>
                      <TableCell>
                        {item.taxRateBps === 0
                          ? "—"
                          : `${item.taxRateBps / 100}% ${item.taxInclusive ? m("included") : m("added")}`}
                      </TableCell>
                      <TableCell className="space-x-2 text-end rtl:space-x-reverse">
                        {data.can.manage ? (
                          <>
                            <Button
                              disabled={command.isPending}
                              onClick={() =>
                                command.run(() =>
                                  updateMenuItemAction(
                                    locale,
                                    data.propertyId,
                                    {
                                      itemId: item.id,
                                      isAvailable: !item.isAvailable,
                                    },
                                  ),
                                )
                              }
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              {item.isAvailable
                                ? m("markUnavailable")
                                : m("markAvailable")}
                            </Button>
                            <Button
                              data-testid="fnb-edit-item"
                              onClick={() => setItemDialog(item)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              {m("edit")}
                            </Button>
                          </>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {outletDialog ? (
        <OutletDialog
          data={data}
          locale={locale}
          onClose={() => setOutletDialog(false)}
        />
      ) : null}
      {editing && outlet ? (
        <ItemDialog
          data={data}
          item={editing === "new" ? null : editing}
          locale={locale}
          onClose={() => setItemDialog(null)}
          outletId={outlet.id}
        />
      ) : null}
    </div>
  );
}

function OutletDialog({
  data,
  locale,
  onClose,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
  onClose: () => void;
}) {
  const t = useTranslations("foodAndBeverage");
  const m = useTranslations("foodAndBeverage.menu.outletDialog");
  const c = useTranslations("foodAndBeverage.common");
  const command = useFnbCommand();
  const go = useAddress();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("restaurant");
  const [location, setLocation] = useState(NO_VALUE);

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            command.run(
              () =>
                createOutletAction(locale, data.propertyId, {
                  code,
                  name,
                  type,
                  stockLocationId: location === NO_VALUE ? null : location,
                }),
              (id) => {
                onClose();
                if (id) go({ outlet: id }, "replace");
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>{m("title")}</DialogTitle>
            <DialogDescription>{m("hint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            <Field htmlFor="fnb-outlet-name" label={m("name")}>
              <Input
                autoFocus
                id="fnb-outlet-name"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </Field>
            <Field
              htmlFor="fnb-outlet-code"
              label={m("code")}
              hint={m("codeHint")}
            >
              <Input
                id="fnb-outlet-code"
                maxLength={20}
                onChange={(event) => setCode(event.target.value)}
                required
                value={code}
              />
            </Field>
            <Field htmlFor="fnb-outlet-type" label={m("type")}>
              <Select onValueChange={setType} value={type}>
                <SelectTrigger id="fnb-outlet-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OUTLET_TYPES.map((one) => (
                    <SelectItem key={one} value={one}>
                      {t(`outletTypes.${one}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {data.stockLocations.length > 0 ? (
              <Field
                htmlFor="fnb-outlet-location"
                label={m("location")}
                hint={m("locationHint")}
              >
                <Select onValueChange={setLocation} value={location}>
                  <SelectTrigger id="fnb-outlet-location">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_VALUE}>{m("noLocation")}</SelectItem>
                    {data.stockLocations.map((one) => (
                      <SelectItem key={one.id} value={one.id}>
                        {one.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button
              data-testid="fnb-dialog-submit"
              disabled={command.isPending}
              type="submit"
            >
              {m("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ItemDialog({
  data,
  item,
  locale,
  onClose,
  outletId,
}: {
  data: FnbViewData;
  item: MenuItemRow | null;
  locale: SupportedLocale;
  onClose: () => void;
  outletId: string;
}) {
  const t = useTranslations("foodAndBeverage");
  const m = useTranslations("foodAndBeverage.menu.itemDialog");
  const c = useTranslations("foodAndBeverage.common");
  const command = useFnbCommand();
  const [sku, setSku] = useState("");
  const [name, setName] = useState(item?.name ?? "");
  const [category, setCategory] = useState<string>(item?.category ?? "main");
  const [price, setPrice] = useState(
    item ? toTypedAmount(item.unitPriceMinor, data.currency) : "",
  );
  const [station, setStation] = useState<string>(item?.station ?? "none");
  const [rule, setRule] = useState(item?.taxRuleId ?? NO_VALUE);
  const [rate, setRate] = useState(item ? String(item.taxRateBps / 100) : "0");
  const [inclusive, setInclusive] = useState(item?.taxInclusive ?? true);

  const parsedRate = parseDecimal(rate === "" ? "0" : rate, 2, locale);
  const chosenRule = data.taxRules.find((one) => one.id === rule);

  function save(): void {
    const taxRateBps = parsedRate.ok ? parsedRate.minor : 0;
    command.run(
      () =>
        item
          ? updateMenuItemAction(locale, data.propertyId, {
              itemId: item.id,
              name,
              category,
              price,
              station,
              taxRuleId: rule === NO_VALUE ? null : rule,
              ...(rule === NO_VALUE
                ? { taxRateBps, taxInclusive: inclusive }
                : {}),
            })
          : createMenuItemAction(locale, data.propertyId, {
              outletId,
              sku,
              name,
              category,
              price,
              station,
              taxRuleId: rule === NO_VALUE ? null : rule,
              taxRateBps,
              taxInclusive: inclusive,
            }),
      onClose,
    );
  }

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{item ? item.name : m("newTitle")}</DialogTitle>
            <DialogDescription>{m("hint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            {item ? null : (
              <Field htmlFor="fnb-item-sku" label={m("sku")}>
                <Input
                  id="fnb-item-sku"
                  maxLength={40}
                  onChange={(event) => setSku(event.target.value)}
                  required
                  value={sku}
                />
              </Field>
            )}
            <Field htmlFor="fnb-item-name" label={m("name")}>
              <Input
                autoFocus
                id="fnb-item-name"
                maxLength={160}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="fnb-item-category" label={m("category")}>
                <Select onValueChange={setCategory} value={category}>
                  <SelectTrigger id="fnb-item-category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MENU_CATEGORIES.map((one) => (
                      <SelectItem key={one} value={one}>
                        {t(`categories.${one}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field
                htmlFor="fnb-item-price"
                label={m("price", { currency: data.currency })}
              >
                <Input
                  id="fnb-item-price"
                  inputMode="decimal"
                  onChange={(event) => setPrice(event.target.value)}
                  required
                  value={price}
                />
              </Field>
              <Field
                htmlFor="fnb-item-station"
                hint={m("stationHint")}
                label={m("station")}
              >
                <Select onValueChange={setStation} value={station}>
                  <SelectTrigger id="fnb-item-station">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KITCHEN_STATIONS.map((one) => (
                      <SelectItem key={one} value={one}>
                        {t(`stations.${one}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field htmlFor="fnb-item-rule" label={m("taxRule")}>
                <Select onValueChange={setRule} value={rule}>
                  <SelectTrigger id="fnb-item-rule">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_VALUE}>{m("noRule")}</SelectItem>
                    {data.taxRules.map((one) => (
                      <SelectItem key={one.id} value={one.id}>
                        {one.code} · {one.rateBps / 100}%
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {chosenRule ? (
              <p className="text-step--1 text-muted-foreground">
                {m(chosenRule.inclusive ? "ruleInclusive" : "ruleExclusive", {
                  rate: chosenRule.rateBps / 100,
                })}
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  htmlFor="fnb-item-rate"
                  label={m("rate")}
                  hint={m("rateHint")}
                >
                  <Input
                    id="fnb-item-rate"
                    inputMode="decimal"
                    onChange={(event) => setRate(event.target.value)}
                    value={rate}
                  />
                </Field>
                <div className="flex items-center gap-2 self-end pb-2">
                  <Checkbox
                    checked={inclusive}
                    id="fnb-item-inclusive"
                    onCheckedChange={(checked) =>
                      setInclusive(checked === true)
                    }
                  />
                  <Label htmlFor="fnb-item-inclusive">
                    {m("priceIncludesTax")}
                  </Label>
                </div>
              </div>
            )}
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          {item ? (
            <div className="grid gap-6 border-t border-border py-4">
              <ModifiersSection data={data} item={item} locale={locale} />
              <RecipeSection data={data} item={item} locale={locale} />
            </div>
          ) : null}
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("close")}
            </Button>
            <Button
              data-testid="fnb-dialog-submit"
              disabled={command.isPending || !parsedRate.ok}
              type="submit"
            >
              {command.isPending ? c("saving") : c("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ModifiersSection({
  data,
  item,
  locale,
}: {
  data: FnbViewData;
  item: MenuItemRow;
  locale: SupportedLocale;
}) {
  const m = useTranslations("foodAndBeverage.menu.itemDialog");
  const command = useFnbCommand();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");

  return (
    <section className="grid gap-3">
      <h3 className="text-step-0 font-medium">{m("modifiers")}</h3>
      {item.modifiers.length === 0 ? (
        <p className="text-step--1 text-muted-foreground">{m("noModifiers")}</p>
      ) : (
        <ul className="grid gap-1">
          {item.modifiers.map((modifier) => (
            <li
              className="flex items-center justify-between gap-3"
              key={modifier.id}
            >
              <span
                className={
                  modifier.isActive
                    ? undefined
                    : "text-muted-foreground line-through"
                }
              >
                {modifier.name}
                {modifier.priceDeltaMinor !== 0
                  ? ` · +${formatMoney(modifier.priceDeltaMinor, data.currency, locale)}`
                  : ""}
              </span>
              <Button
                disabled={command.isPending}
                onClick={() =>
                  command.run(() =>
                    updateModifierAction(locale, data.propertyId, {
                      modifierId: modifier.id,
                      isActive: !modifier.isActive,
                    }),
                  )
                }
                size="sm"
                type="button"
                variant="ghost"
              >
                {modifier.isActive ? m("retireModifier") : m("restoreModifier")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
        <Field htmlFor={`fnb-mod-name-${item.id}`} label={m("modifierName")}>
          <Input
            id={`fnb-mod-name-${item.id}`}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </Field>
        <Field htmlFor={`fnb-mod-price-${item.id}`} label={m("modifierPrice")}>
          <Input
            id={`fnb-mod-price-${item.id}`}
            inputMode="decimal"
            onChange={(event) => setPrice(event.target.value)}
            value={price}
          />
        </Field>
        <Button
          disabled={command.isPending || name.trim() === ""}
          onClick={() =>
            command.run(
              () =>
                createModifierAction(locale, data.propertyId, {
                  itemId: item.id,
                  name,
                  price,
                }),
              () => {
                setName("");
                setPrice("");
              },
            )
          }
          type="button"
          variant="outline"
        >
          {m("addModifier")}
        </Button>
      </div>
      {command.failure ? <FormError>{command.failure}</FormError> : null}
    </section>
  );
}

function RecipeSection({
  data,
  item,
  locale,
}: {
  data: FnbViewData;
  item: MenuItemRow;
  locale: SupportedLocale;
}) {
  const m = useTranslations("foodAndBeverage.menu.itemDialog");
  const command = useFnbCommand();
  const [stockItem, setStockItem] = useState("");
  const [quantity, setQuantity] = useState("");
  const outlet = data.outlets.find((one) => one.id === item.outletId);
  const nameOf = (id: string) => data.stockItems.find((one) => one.id === id);

  return (
    <section className="grid gap-3">
      <h3 className="text-step-0 font-medium">{m("recipe")}</h3>
      <p className="text-step--1 text-muted-foreground">
        {outlet?.stockLocationId ? m("recipeHint") : m("recipeNoLocation")}
      </p>
      {item.recipe.length > 0 ? (
        <ul className="grid gap-1">
          {item.recipe.map((line) => (
            <li
              className="flex items-center justify-between gap-3"
              key={line.id}
            >
              <span>
                {nameOf(line.inventoryItemId)?.name ?? m("unknownStock")} ·{" "}
                {formatQuantity(line.quantityMilli, locale)}{" "}
                {nameOf(line.inventoryItemId)?.uom ?? ""}
              </span>
              <span className="space-x-2 rtl:space-x-reverse">
                <Button
                  onClick={() => {
                    setStockItem(line.inventoryItemId);
                    setQuantity(toTypedQuantity(line.quantityMilli));
                  }}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  {m("changeQuantity")}
                </Button>
                <Button
                  disabled={command.isPending}
                  onClick={() =>
                    command.run(() =>
                      removeRecipeLineAction(locale, data.propertyId, line.id),
                    )
                  }
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  {m("removeIngredient")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {data.stockItems.length === 0 ? (
        <p className="text-step--1 text-muted-foreground">
          {m("noStockItems")}
        </p>
      ) : (
        <div className="grid grid-cols-[1fr_8rem_auto] items-end gap-2">
          <Field htmlFor={`fnb-recipe-item-${item.id}`} label={m("ingredient")}>
            <Select onValueChange={setStockItem} value={stockItem}>
              <SelectTrigger id={`fnb-recipe-item-${item.id}`}>
                <SelectValue placeholder={m("chooseIngredient")} />
              </SelectTrigger>
              <SelectContent>
                {data.stockItems.map((one) => (
                  <SelectItem key={one.id} value={one.id}>
                    {one.name} ({one.uom})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field htmlFor={`fnb-recipe-qty-${item.id}`} label={m("perPortion")}>
            <Input
              id={`fnb-recipe-qty-${item.id}`}
              inputMode="decimal"
              onChange={(event) => setQuantity(event.target.value)}
              value={quantity}
            />
          </Field>
          <Button
            disabled={
              command.isPending || stockItem === "" || quantity.trim() === ""
            }
            onClick={() =>
              command.run(
                () =>
                  setRecipeLineAction(locale, data.propertyId, {
                    itemId: item.id,
                    inventoryItemId: stockItem,
                    quantity,
                  }),
                () => {
                  setStockItem("");
                  setQuantity("");
                },
              )
            }
            type="button"
            variant="outline"
          >
            {m("setIngredient")}
          </Button>
        </div>
      )}
      {command.failure ? <FormError>{command.failure}</FormError> : null}
    </section>
  );
}
