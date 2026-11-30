"use client";

import { useTranslations } from "next-intl";
import type { CashierShift } from "@ranza/folios";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import { closeCashierShift, openCashierShift } from "../../../server/finance";
import { BillingDialog, TextSection } from "./billing-dialog";

/**
 * The cashier's drawer (RANZ-89, ADR 0072): counted in with a float, counted
 * out, and the difference between what the system says should be there and what
 * is there is recorded, never absorbed. One drawer is open per cashier, per
 * Property and currency, which the database holds.
 */
export function ShiftPanel({
  all,
  currency,
  locale,
  propertyId,
  shifts,
  timeZone,
}: {
  /** The list is everybody's, which a manager sees; otherwise it is the viewer's own. */
  all: boolean;
  currency: string;
  locale: SupportedLocale;
  propertyId: string;
  shifts: readonly CashierShift[];
  timeZone: string;
}) {
  const b = useTranslations("billing");
  const money = (minor: number | null) =>
    minor === null ? "—" : formatMoney(minor, currency, locale);
  const open =
    shifts.find((shift) => shift.status === "open" && !all) ??
    shifts.find((shift) => shift.status === "open");
  const stamp = (date: Date) =>
    formatDate(date, locale, {
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      timeZone,
    });

  return (
    <section aria-labelledby="shift-heading" data-testid="shift-panel">
      <h2 className="text-step-1 font-medium" id="shift-heading">
        {b("shift.title")}
      </h2>
      <p className="mt-1 max-w-prose text-step--1 text-muted-foreground">
        {b("shift.intro")}
      </p>

      {open ? (
        <div className="mt-4">
          <p className="text-step--1 text-muted-foreground">
            {b("shift.openSince", { time: stamp(open.openedAt) })}
          </p>
          <p
            className="mt-1 text-step-1 font-semibold tabular-nums"
            data-testid="shift-expected"
          >
            {b("shift.expectedNow", { amount: money(open.expectedNowMinor) })}
          </p>
          <div className="mt-3">
            <BillingDialog
              action={closeCashierShift}
              currency={currency}
              eyebrow={b("shift.close")}
              heading={b("shift.title")}
              hidden={{ property: propertyId, shift: open.id }}
              locale={locale}
              refused={b("shift.refused")}
              submit={b("shift.closeSubmit")}
              submitting={b("shift.closing")}
              trigger={b("shift.close")}
            >
              <TextSection
                hint={b("shift.expectedHint", {
                  amount: money(open.expectedNowMinor),
                })}
                id="shift-counted"
                inputMode="decimal"
                name="counted"
                required
                title={b("shift.counted")}
              />
              <TextSection
                hint={b("shift.noteHint")}
                id="shift-note"
                maxLength={180}
                name="note"
                title={b("shift.note")}
              />
            </BillingDialog>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-step--1 text-muted-foreground">
            {b("shift.none")}
          </p>
          <div className="mt-3">
            <BillingDialog
              action={openCashierShift}
              currency={currency}
              eyebrow={b("shift.open")}
              heading={b("shift.title")}
              hidden={{ property: propertyId }}
              locale={locale}
              refused={b("shift.refused")}
              submit={b("shift.openSubmit")}
              submitting={b("shift.opening")}
              trigger={b("shift.open")}
            >
              <TextSection
                defaultValue="0"
                hint={b("shift.floatHint")}
                id="shift-float"
                inputMode="decimal"
                name="float"
                required
                title={b("shift.float")}
              />
            </BillingDialog>
          </div>
        </div>
      )}

      {shifts.some((shift) => shift.status === "closed") ? (
        <>
          <h3 className="mt-8 mb-2 text-step-0 font-medium">
            {b("shift.history")}
          </h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{b("shift.closedAt")}</TableHead>
                <TableHead className="text-end">
                  {b("shift.expected")}
                </TableHead>
                <TableHead className="text-end">{b("shift.counted")}</TableHead>
                <TableHead className="text-end">
                  {b("shift.variance")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shifts
                .filter((shift) => shift.status === "closed" && shift.closedAt)
                .map((shift) => (
                  <TableRow key={shift.id}>
                    <TableCell>
                      {stamp(shift.closedAt as Date)}
                      {shift.closeNote ? (
                        <span className="block text-step--1 text-muted-foreground">
                          <bdi>{shift.closeNote}</bdi>
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(shift.expectedCashMinor)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(shift.countedCashMinor)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(shift.varianceMinor)}
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </>
      ) : null}
    </section>
  );
}
