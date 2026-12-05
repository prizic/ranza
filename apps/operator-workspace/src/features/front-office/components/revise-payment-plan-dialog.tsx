"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import type { InstalmentStanding, PaymentPlan } from "@ranza/payment-plans";
import {
  ArrowButton,
  Button,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  FormError,
  Input,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import { toMinorUnits, toTypedAmount } from "../../../lib/amount";
import {
  revisePaymentPlan,
  type RevisePaymentPlanOutcome,
} from "../../../server/payment-plan-actions";
import { MAX_INSTALMENTS } from "../payment-plan-split";

interface Row {
  amount: string;
  dueOn: string;
}

const REASON_MIN = 3;
const REASON_MAX = 2000;

const OUTCOME_MESSAGE = {
  invalid: "paymentPlan.invalid",
  reasonInvalid: "paymentPlan.revise.reasonInvalid",
  afterTerm: "paymentPlan.afterTerm",
  notAllowed: "paymentPlan.revise.notAllowed",
  refused: "refusalUnreachable",
  failed: "refusalFailed",
} as const satisfies Record<Exclude<RevisePaymentPlanOutcome, "done">, string>;

/** The instalments the database will replace: those not yet charged to the Folio. */
export function revisableOf(plan: PaymentPlan): InstalmentStanding[] {
  return plan.instalments.filter((instalment) => !instalment.posted);
}

function rowsOf(plan: PaymentPlan): Row[] {
  const rows = revisableOf(plan).map((instalment) => ({
    amount: toTypedAmount(instalment.amountMinor, plan.currency),
    dueOn: instalment.dueOn,
  }));
  return rows.length > 0 ? rows : [{ amount: "", dueOn: "" }];
}

function formatDay(iso: string, locale: SupportedLocale): string {
  return formatDate(new Date(`${iso}T00:00:00Z`), locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Revising a booking's payment plan from the booking (PP-S3-03).
 *
 * Opens on what is not charged yet, as the desk would edit it: every
 * instalment the database will replace, prefilled, and what is already on the
 * Folio listed above as fixed. Saving replaces the first set with the rows as
 * they stand and gives the plan its next revision; a reason is required and
 * goes on the audit record. The total shown is the plan's new one beside its
 * old one, because the figure that matters is what the Resident now owes.
 *
 * Nothing here decides who may revise or whether the booking may still be
 * revised; the database does, and a refusal says what to change.
 */
export function RevisePaymentPlanDialog({
  endsOn,
  locale,
  onOpenChange,
  onRevised,
  open,
  plan,
}: {
  /** The last day an instalment may fall due; the booking's departure. */
  endsOn: string | null;
  locale: SupportedLocale;
  onOpenChange: (open: boolean) => void;
  onRevised: () => void;
  open: boolean;
  plan: PaymentPlan;
}) {
  const t = useTranslations();
  const r = useTranslations("paymentPlan.revise");
  const p = useTranslations("paymentPlan");
  const [rows, setRows] = useState<Row[]>(() => rowsOf(plan));
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<RevisePaymentPlanOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const charged = plan.instalments.filter((instalment) => instalment.posted);
  const money = (minor: number) => formatMoney(minor, plan.currency, locale);

  const amounts = rows.map((row) => toMinorUnits(row.amount, plan.currency));
  const complete =
    rows.length > 0 &&
    amounts.every((amount) => amount !== null && amount > 0) &&
    rows.every(
      (row) => row.dueOn !== "" && (endsOn === null || row.dueOn <= endsOn),
    );
  const reasonGiven = [...reason.trim()].length >= REASON_MIN;
  const ready = complete && reasonGiven;
  const chargedMinor = charged.reduce((sum, i) => sum + i.amountMinor, 0);
  const newTotalMinor =
    chargedMinor + amounts.reduce<number>((sum, a) => sum + (a ?? 0), 0);

  const message =
    outcome === null || outcome === "done" ? null : t(OUTCOME_MESSAGE[outcome]);

  function edit(index: number, change: Partial<Row>) {
    setOutcome(null);
    setRows((current) =>
      current.map((row, at) => (at === index ? { ...row, ...change } : row)),
    );
  }

  function close(next: boolean) {
    if (!next) {
      setRows(rowsOf(plan));
      setReason("");
      setOutcome(null);
    }
    onOpenChange(next);
  }

  function submit() {
    if (!ready || pending) return;
    startTransition(async () => {
      const result = await revisePaymentPlan(
        locale,
        plan.reservationId,
        amounts.map((amount) => amount ?? 0),
        rows.map((row) => row.dueOn),
        reason,
      );
      setOutcome(result);
      if (result === "done") {
        close(false);
        onRevised();
      }
    });
  }

  return (
    <Dialog onOpenChange={close} open={open}>
      <DialogContent className={dialogFrameClassName("small")}>
        <form
          className="grid"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogMasthead
            art="/illustrations/dialogs/new-booking.svg"
            eyebrow={p("title")}
            heading={r("title")}
          />
          <DialogBody simple>
            <DialogDescription className="m-0 py-5 text-sm">
              {r("lead")}
            </DialogDescription>

            {charged.length > 0 ? (
              <DialogSection title={r("charged")}>
                <ol className="m-0 grid list-none divide-y p-0">
                  {charged.map((instalment) => (
                    <li
                      className="flex items-center justify-between gap-3 py-2 text-sm"
                      key={instalment.instalmentId}
                    >
                      <span className="text-muted-foreground">
                        {instalment.number} ·{" "}
                        {formatDay(instalment.dueOn, locale)}
                      </span>
                      <span className="font-medium tabular-nums">
                        <bdi>{money(instalment.amountMinor)}</bdi>
                      </span>
                    </li>
                  ))}
                </ol>
              </DialogSection>
            ) : null}

            <DialogSection title={r("notCharged")}>
              {revisableOf(plan).length === 0 ? (
                <p className="m-0 text-step--1 text-muted-foreground">
                  {r("allCharged")}
                </p>
              ) : null}
              <ol className="m-0 grid list-none gap-2 p-0">
                {rows.map((row, index) => {
                  const number = index + 1;
                  const label = p("instalment", { number });
                  return (
                    <li
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2"
                      // A row has no identity but its place: it is edited by
                      // position and rebuilt from the same list.
                      key={number}
                    >
                      <Input
                        aria-label={`${label} · ${p("dueOn")}`}
                        className={fieldClassName}
                        max={endsOn ?? undefined}
                        onChange={(event) =>
                          edit(index, { dueOn: event.target.value })
                        }
                        required
                        type="date"
                        value={row.dueOn}
                      />
                      <Input
                        aria-label={`${label} · ${p("amount")}`}
                        autoComplete="off"
                        className={`${fieldClassName} tabular-nums`}
                        inputMode="decimal"
                        onChange={(event) =>
                          edit(index, { amount: event.target.value })
                        }
                        required
                        value={row.amount}
                      />
                      <Button
                        aria-label={r("removeRow", { number })}
                        disabled={rows.length === 1}
                        onClick={() =>
                          setRows((current) =>
                            current.filter((_, at) => at !== index),
                          )
                        }
                        size="icon-sm"
                        type="button"
                        variant="ghost"
                      >
                        <X aria-hidden="true" className="size-4" />
                      </Button>
                    </li>
                  );
                })}
              </ol>
              <div>
                <Button
                  disabled={rows.length >= MAX_INSTALMENTS}
                  onClick={() =>
                    setRows((current) => [
                      ...current,
                      { amount: "", dueOn: "" },
                    ])
                  }
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {p("add")}
                </Button>
              </div>
              {complete ? (
                <p
                  aria-live="polite"
                  className="m-0 text-sm font-medium"
                  role="status"
                >
                  <bdi>
                    {r("newTotal", {
                      sum: money(newTotalMinor),
                      was: money(plan.totalMinor),
                    })}
                  </bdi>
                </p>
              ) : null}
            </DialogSection>

            <DialogSection
              hint={r("reasonHint")}
              labelFor={`revise-reason-${plan.planId}`}
              tag={{ label: t("dialogTagRequired"), required: true }}
              title={r("reason")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id={`revise-reason-${plan.planId}`}
                maxLength={REASON_MAX}
                onChange={(event) => {
                  setReason(event.target.value);
                  setOutcome(null);
                }}
                required
                value={reason}
              />
            </DialogSection>

            {message ? (
              <div aria-live="polite" className="py-5">
                <FormError>{message}</FormError>
              </div>
            ) : null}
          </DialogBody>
          <DialogActions hint={ready ? null : r("hint")}>
            <CancelButton onClick={() => close(false)} type="button">
              {t("notNow")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending ? r("submitting") : r("submit")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
