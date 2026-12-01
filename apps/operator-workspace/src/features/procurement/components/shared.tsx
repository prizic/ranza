"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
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
  Textarea,
  dialogFrameClassName,
  textareaClassName,
} from "@ranza/ui";
import { isUnit } from "../constants";
import type {
  ProcurementOutcome,
  ProcurementOutcomeStatus,
} from "../../../server/procurement";
import { submitWithoutReset } from "../../../lib/submit-without-reset";

export type ProcurementAction = (
  previous: ProcurementOutcome,
  form: FormData,
) => Promise<ProcurementOutcome>;

const FIELDS = [
  "quantity",
  "unitPrice",
  "tax",
  "subtotal",
  "threshold",
  "paymentTerms",
  "reason",
  "code",
  "name",
  "email",
  "currency",
  "invoiceNumber",
  "invoiceDate",
  "expectedOn",
  "neededBy",
  "deliveryNote",
  "lines",
  "confirmed",
] as const;
type FieldName = (typeof FIELDS)[number];

function isField(value: string | undefined): value is FieldName {
  return (FIELDS as readonly string[]).includes(value ?? "");
}

/**
 * What a command answered, in words. A refusal is said once, where a screen
 * reader will reach it; a success is a quiet status line. `invalid` names the
 * field when the module did.
 */
export function OutcomeLine({
  outcome,
  successMessage,
  refusedMessage,
}: {
  outcome: ProcurementOutcome;
  /** Replaces the plain "Done." when the caller has something truer to say. */
  successMessage?: string;
  /** Replaces the general refusal where the caller knows which permission is missing. */
  refusedMessage?: string;
}) {
  const t = useTranslations("procurement.outcomes");
  const fields = useTranslations("procurement.fields");
  if (outcome.status === "idle") return null;
  if (outcome.status === "done") {
    return (
      <p className="text-step--1 text-muted-foreground" role="status">
        {successMessage ?? t("done")}
      </p>
    );
  }
  const text =
    outcome.status === "refused" && refusedMessage
      ? refusedMessage
      : outcome.status === "invalid" && isField(outcome.field)
        ? t("invalidField", { field: fields(outcome.field) })
        : t(
            outcome.status as Exclude<
              ProcurementOutcomeStatus,
              "idle" | "done" | "invalid"
            >,
          );
  return <FormError>{text}</FormError>;
}

/**
 * One press, one command, on the row it applies to: no dialog for a step that
 * carries no reason and no money. A refusal is said under the button, in place.
 */
export function InlineAction({
  action,
  fields,
  label,
  ariaLabel,
  locale,
  onDone,
  variant = "outline",
}: {
  action: ProcurementAction;
  fields: Record<string, string>;
  label: string;
  /** Names the row, for a screen reader reading a column of identical buttons. */
  ariaLabel: string;
  locale: SupportedLocale;
  onDone: (outcome: ProcurementOutcome) => void;
  variant?: "outline" | "default" | "ghost";
}) {
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    action,
    { status: "idle" },
  );
  const [handled, setHandled] = useState<ProcurementOutcome | null>(null);

  useEffect(() => {
    if (outcome.status === "done" && handled !== outcome) {
      setHandled(outcome);
      onDone(outcome);
    }
  }, [outcome, handled, onDone]);

  return (
    <form className="inline-grid gap-1" onSubmit={submitWithoutReset(act)}>
      <input name="locale" type="hidden" value={locale} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} name={name} type="hidden" value={value} />
      ))}
      <Button
        aria-label={ariaLabel}
        disabled={pending}
        size="sm"
        type="submit"
        variant={variant}
      >
        {label}
      </Button>
      {outcome.status !== "idle" && outcome.status !== "done" ? (
        <OutcomeLine outcome={outcome} />
      ) : null}
    </form>
  );
}

const REASON_MIN = 3;

/**
 * A step that needs a reason before it lands: cancelling an order, rejecting a
 * request, disputing or voiding an invoice, accepting a difference. The reason
 * is kept with the record, so it is asked for here and required by the
 * database too. `optionalReason` is for the one step where it helps but is not
 * demanded.
 */
export function ReasonDialog({
  action,
  fields,
  locale,
  eyebrow,
  heading,
  description,
  reasonLabel,
  placeholder,
  needsReason,
  confirmLabel,
  tone,
  optionalReason = false,
  extra,
  onClose,
  onDone,
}: {
  action: ProcurementAction;
  fields: Record<string, string>;
  locale: SupportedLocale;
  eyebrow: string;
  heading: string;
  description: string;
  reasonLabel: string;
  placeholder: string;
  needsReason: string;
  confirmLabel: string;
  tone?: "danger";
  optionalReason?: boolean;
  extra?: ReactNode;
  onClose: () => void;
  onDone: (outcome: ProcurementOutcome) => void;
}) {
  const t = useTranslations("procurement");
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    action,
    { status: "idle" },
  );
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (outcome.status === "done") {
      onDone(outcome);
      onClose();
    }
  }, [outcome, onDone, onClose]);

  const ready = optionalReason || reason.trim().length >= REASON_MIN;

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead eyebrow={eyebrow} heading={heading} large />
          <input name="locale" type="hidden" value={locale} />
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <input name="reason" type="hidden" value={reason} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {description}
            </DialogDescription>
            {extra}
            <DialogSection labelFor="procurement-reason" title={reasonLabel}>
              <Textarea
                className={textareaClassName}
                id="procurement-reason"
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder={placeholder}
                rows={2}
                value={reason}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={ready ? null : needsReason}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton
              disabled={pending || !ready}
              type="submit"
              {...(tone ? { tone } : {})}
            >
              {confirmLabel}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A step that changes money or history and needs no reason, only a deliberate
 * second press: the confirmation is a field the server insists on, so a stale
 * or hand-made post is refused the same way.
 */
export function ConfirmDialog({
  action,
  fields,
  locale,
  eyebrow,
  heading,
  description,
  confirmLabel,
  refusedMessage,
  onClose,
  onDone,
}: {
  action: ProcurementAction;
  fields: Record<string, string>;
  locale: SupportedLocale;
  eyebrow: string;
  heading: string;
  description: string;
  confirmLabel: string;
  refusedMessage?: string;
  onClose: () => void;
  onDone: (outcome: ProcurementOutcome) => void;
}) {
  const t = useTranslations("procurement");
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    action,
    { status: "idle" },
  );

  useEffect(() => {
    if (outcome.status === "done") {
      onDone(outcome);
      onClose();
    }
  }, [outcome, onDone, onClose]);

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead eyebrow={eyebrow} heading={heading} large />
          <input name="locale" type="hidden" value={locale} />
          <input name="confirmed" type="hidden" value="true" />
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {description}
            </DialogDescription>
            <div className="py-3">
              <OutcomeLine
                outcome={outcome}
                {...(refusedMessage ? { refusedMessage } : {})}
              />
            </div>
          </DialogBody>
          <DialogActions hint={null}>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending} type="submit">
              {confirmLabel}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The short word for an item's unit, or nothing for a unit this screen does not know. */
export function useUnitLabel(): (unit: string | null) => string {
  const words = useTranslations("procurement.units");
  return (unit) => (isUnit(unit) ? words(unit) : "");
}
