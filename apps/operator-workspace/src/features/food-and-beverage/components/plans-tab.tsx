"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@ranza/ui";
import { Plus } from "lucide-react";
import type { StayMealPlanRow } from "@ranza/food-and-beverage";
import { MEAL_PLAN_TYPES } from "../vocabulary";
import {
  assignStayMealPlanAction,
  createMealPlanAction,
  endStayMealPlanAction,
  updateMealPlanAction,
} from "../../../server/food-and-beverage";
import type { FnbViewData } from "../../../server/food-and-beverage-data";
import { useFnbCommand } from "../use-fnb-command";

const day = (value: string, locale: SupportedLocale): string =>
  formatDate(new Date(`${value}T00:00:00Z`), locale, { timeZone: "UTC" });

export function PlansTab({
  data,
  locale,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
}) {
  const t = useTranslations("foodAndBeverage");
  const p = useTranslations("foodAndBeverage.plans");
  const command = useFnbCommand();
  const [planDialog, setPlanDialog] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [ending, setEnding] = useState<StayMealPlanRow | null>(null);

  const roomOf = (stayId: string) =>
    data.stays.find((stay) => stay.stayId === stayId)?.roomName ??
    p("leftRoom");
  const meals = (plan: FnbViewData["mealPlans"][number]): string =>
    [
      plan.includesBreakfast ? t("meals.breakfast") : null,
      plan.includesLunch ? t("meals.lunch") : null,
      plan.includesDinner ? t("meals.dinner") : null,
    ]
      .filter((one) => one !== null)
      .join(" · ");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{p("plansTitle")}</CardTitle>
          <CardDescription>{p("plansLead")}</CardDescription>
          {data.can.manage ? (
            <Button
              data-testid="fnb-new-plan"
              onClick={() => setPlanDialog(true)}
              type="button"
              variant="outline"
            >
              <Plus aria-hidden="true" className="size-4" />
              {p("newPlan")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {command.failure ? <FormError>{command.failure}</FormError> : null}
          {data.mealPlans.length === 0 ? (
            <p className="text-muted-foreground">{p("noPlans")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{p("columns.plan")}</TableHead>
                  <TableHead>{p("columns.meals")}</TableHead>
                  <TableHead className="text-end">
                    {p("columns.rate")}
                  </TableHead>
                  <TableHead className="text-end">
                    <span className="sr-only">{p("columns.action")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.mealPlans.map((plan) => (
                  <TableRow
                    className={plan.isActive ? undefined : "opacity-60"}
                    data-testid="fnb-plan-row"
                    key={plan.id}
                  >
                    <TableCell>
                      <span className="font-medium">{plan.name}</span>
                      <span className="block text-step--1 text-muted-foreground">
                        {plan.code} · {t(`planTypes.${plan.type}`)}
                      </span>
                    </TableCell>
                    <TableCell>{meals(plan)}</TableCell>
                    <TableCell className="text-end">
                      {formatMoney(plan.dailyRateMinor, data.currency, locale)}
                    </TableCell>
                    <TableCell className="text-end">
                      {data.can.manage ? (
                        <Button
                          disabled={command.isPending}
                          onClick={() =>
                            command.run(() =>
                              updateMealPlanAction(locale, data.propertyId, {
                                planId: plan.id,
                                isActive: !plan.isActive,
                              }),
                            )
                          }
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          {plan.isActive ? p("retire") : p("restore")}
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{p("assignedTitle")}</CardTitle>
          <CardDescription>{p("assignedLead")}</CardDescription>
          {data.can.manage ? (
            <Button
              data-testid="fnb-assign-plan"
              disabled={
                data.stays.length === 0 ||
                data.mealPlans.every((plan) => !plan.isActive)
              }
              onClick={() => setAssigning(true)}
              type="button"
              variant="outline"
            >
              <Plus aria-hidden="true" className="size-4" />
              {p("assign")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {data.stayPlans.length === 0 ? (
            <p className="text-muted-foreground">{p("noAssignments")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{p("columns.room")}</TableHead>
                  <TableHead>{p("columns.plan")}</TableHead>
                  <TableHead>{p("columns.period")}</TableHead>
                  <TableHead className="text-end">
                    <span className="sr-only">{p("columns.action")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stayPlans.map((row) => (
                  <TableRow data-testid="fnb-assignment-row" key={row.id}>
                    <TableCell className="font-medium">
                      {roomOf(row.stayId)}
                    </TableCell>
                    <TableCell>{row.planName}</TableCell>
                    <TableCell>
                      {day(row.startsOn, locale)} – {day(row.endsOn, locale)}
                    </TableCell>
                    <TableCell className="text-end">
                      {data.can.manage ? (
                        <Button
                          onClick={() => setEnding(row)}
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          {p("end")}
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {planDialog ? (
        <PlanDialog
          data={data}
          locale={locale}
          onClose={() => setPlanDialog(false)}
        />
      ) : null}
      {assigning ? (
        <AssignDialog
          data={data}
          locale={locale}
          onClose={() => setAssigning(false)}
        />
      ) : null}
      {ending ? (
        <EndDialog
          locale={locale}
          onClose={() => setEnding(null)}
          propertyId={data.propertyId}
          row={ending}
          roomName={roomOf(ending.stayId)}
        />
      ) : null}
    </div>
  );
}

function PlanDialog({
  data,
  locale,
  onClose,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
  onClose: () => void;
}) {
  const t = useTranslations("foodAndBeverage");
  const p = useTranslations("foodAndBeverage.plans.planDialog");
  const c = useTranslations("foodAndBeverage.common");
  const command = useFnbCommand();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("bb");
  const [breakfast, setBreakfast] = useState(true);
  const [lunch, setLunch] = useState(false);
  const [dinner, setDinner] = useState(false);
  const [rate, setRate] = useState("");

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            command.run(
              () =>
                createMealPlanAction(locale, data.propertyId, {
                  code,
                  name,
                  type,
                  includesBreakfast: breakfast,
                  includesLunch: lunch,
                  includesDinner: dinner,
                  dailyRate: rate,
                }),
              onClose,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>{p("title")}</DialogTitle>
            <DialogDescription>{p("hint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            <Field htmlFor="fnb-plan-name" label={p("name")}>
              <Input
                autoFocus
                id="fnb-plan-name"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="fnb-plan-code" label={p("code")}>
                <Input
                  id="fnb-plan-code"
                  maxLength={20}
                  onChange={(event) => setCode(event.target.value)}
                  required
                  value={code}
                />
              </Field>
              <Field htmlFor="fnb-plan-type" label={p("type")}>
                <Select onValueChange={setType} value={type}>
                  <SelectTrigger id="fnb-plan-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MEAL_PLAN_TYPES.map((one) => (
                      <SelectItem key={one} value={one}>
                        {t(`planTypes.${one}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <fieldset className="grid gap-2">
              <legend className="text-step--1 font-medium">{p("meals")}</legend>
              {(
                [
                  ["breakfast", breakfast, setBreakfast],
                  ["lunch", lunch, setLunch],
                  ["dinner", dinner, setDinner],
                ] as const
              ).map(([meal, value, set]) => (
                <div className="flex items-center gap-2" key={meal}>
                  <Checkbox
                    checked={value}
                    id={`fnb-plan-${meal}`}
                    onCheckedChange={(checked) => set(checked === true)}
                  />
                  <Label htmlFor={`fnb-plan-${meal}`}>
                    {t(`meals.${meal}`)}
                  </Label>
                </div>
              ))}
            </fieldset>
            <Field
              htmlFor="fnb-plan-rate"
              hint={p("rateHint")}
              label={p("rate", { currency: data.currency })}
            >
              <Input
                id="fnb-plan-rate"
                inputMode="decimal"
                onChange={(event) => setRate(event.target.value)}
                value={rate}
              />
            </Field>
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button
              data-testid="fnb-dialog-submit"
              disabled={command.isPending || !(breakfast || lunch || dinner)}
              type="submit"
            >
              {p("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AssignDialog({
  data,
  locale,
  onClose,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
  onClose: () => void;
}) {
  const p = useTranslations("foodAndBeverage.plans.assignDialog");
  const c = useTranslations("foodAndBeverage.common");
  const command = useFnbCommand();
  const active = data.mealPlans.filter((plan) => plan.isActive);
  const [stayId, setStayId] = useState(data.stays[0]?.stayId ?? "");
  const [planId, setPlanId] = useState(active[0]?.id ?? "");
  const [from, setFrom] = useState(data.today);
  const [to, setTo] = useState(data.today);

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            command.run(
              () =>
                assignStayMealPlanAction(locale, data.propertyId, {
                  stayId,
                  planId,
                  from,
                  to,
                }),
              onClose,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>{p("title")}</DialogTitle>
            <DialogDescription>{p("hint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            <Field htmlFor="fnb-assign-stay" label={p("room")}>
              <Select onValueChange={setStayId} value={stayId}>
                <SelectTrigger id="fnb-assign-stay">
                  <SelectValue />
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
            <Field htmlFor="fnb-assign-plan" label={p("plan")}>
              <Select onValueChange={setPlanId} value={planId}>
                <SelectTrigger id="fnb-assign-plan">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {active.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="fnb-assign-from" label={p("from")}>
                <Input
                  id="fnb-assign-from"
                  onChange={(event) => setFrom(event.target.value)}
                  required
                  type="date"
                  value={from}
                />
              </Field>
              <Field htmlFor="fnb-assign-to" label={p("to")}>
                <Input
                  id="fnb-assign-to"
                  min={from}
                  onChange={(event) => setTo(event.target.value)}
                  required
                  type="date"
                  value={to}
                />
              </Field>
            </div>
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button
              data-testid="fnb-dialog-submit"
              disabled={command.isPending || stayId === "" || planId === ""}
              type="submit"
            >
              {p("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EndDialog({
  locale,
  onClose,
  propertyId,
  roomName,
  row,
}: {
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  roomName: string;
  row: StayMealPlanRow;
}) {
  const p = useTranslations("foodAndBeverage.plans.endDialog");
  const c = useTranslations("foodAndBeverage.common");
  const command = useFnbCommand();
  const [reason, setReason] = useState("");

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            command.run(
              () =>
                endStayMealPlanAction(locale, propertyId, {
                  assignmentId: row.id,
                  reason,
                }),
              onClose,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {p("title", { room: roomName, plan: row.planName })}
            </DialogTitle>
            <DialogDescription>{p("hint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            <Field htmlFor="fnb-end-reason" label={p("reason")}>
              <Textarea
                autoFocus
                id="fnb-end-reason"
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                required
                value={reason}
              />
            </Field>
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button
              data-testid="fnb-dialog-submit"
              disabled={command.isPending || reason.trim().length < 3}
              type="submit"
              variant="destructive"
            >
              {p("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
