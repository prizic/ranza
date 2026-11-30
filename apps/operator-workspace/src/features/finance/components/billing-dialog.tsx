"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowButton,
  Button,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogMasthead,
  DialogSection,
  DialogTrigger,
  Input,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import type { FinanceOutcome } from "../../../server/finance";
import { Outcome } from "./finance-outcome";

/**
 * The frame every billing action shares: a button, a dialog that names what
 * will happen, one form, and the answer in place (ADR 0072).
 *
 * The form is submitted by hand rather than through `action=`, because a form
 * action resets its uncontrolled fields when it returns, refused or not, and a
 * refusal that empties the amount makes the clerk type it again (RANZ-54). A
 * key minted when the dialog opens rides along so a double press posts once.
 */
export function BillingDialog({
  action,
  art = "/illustrations/dialogs/payment.svg",
  children,
  currency,
  disabled = false,
  eyebrow,
  heading,
  hidden,
  locale,
  refused,
  submit,
  submitting,
  tone,
  trigger,
  triggerVariant = "outline",
}: {
  action: (previous: FinanceOutcome, form: FormData) => Promise<FinanceOutcome>;
  art?: string;
  children: ReactNode;
  currency: string;
  disabled?: boolean;
  eyebrow: string;
  heading: string;
  hidden: Record<string, string>;
  locale: SupportedLocale;
  /** What was not recorded, in the screen's words. */
  refused: string;
  submit: string;
  submitting: string;
  tone?: "danger" | undefined;
  trigger: string;
  triggerVariant?: "outline" | "ghost" | "default";
}) {
  const f = useTranslations("finance");
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<FinanceOutcome>("idle");
  const [key, setKey] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      onOpenChange={(next) => {
        setOpen(next);
        setOutcome("idle");
        if (next) setKey(crypto.randomUUID());
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button
          disabled={disabled}
          size="sm"
          type="button"
          variant={triggerVariant}
        >
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form
          className="grid"
          onChange={() => setOutcome("idle")}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            startTransition(async () => {
              const result = await action("idle", form);
              setOutcome(result);
              if (result === "done") setOpen(false);
            });
          }}
        >
          <DialogMasthead art={art} eyebrow={eyebrow} heading={heading} />
          <input name="locale" type="hidden" value={locale} />
          <input name="key" type="hidden" value={key} />
          {Object.entries(hidden).map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <DialogBody>
            {children}
            <div className="py-5 empty:hidden">
              <Outcome
                currency={currency}
                outcome={outcome}
                refused={refused}
              />
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={() => setOpen(false)} type="button">
              {f("cancel")}
            </CancelButton>
            <ArrowButton
              disabled={pending}
              {...(tone ? { tone } : {})}
              type="submit"
            >
              {pending ? submitting : submit}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One labelled text field, the shape every billing form is made of. */
export function TextSection({
  defaultValue,
  hint,
  id,
  inputMode,
  maxLength,
  name,
  required = false,
  title,
  tag,
}: {
  defaultValue?: string | undefined;
  hint?: string | undefined;
  id: string;
  inputMode?: "decimal" | "text";
  maxLength?: number;
  name: string;
  required?: boolean;
  title: string;
  tag?: { label: string; required: boolean };
}) {
  return (
    <DialogSection hint={hint} labelFor={id} tag={tag} title={title}>
      <Input
        autoComplete="off"
        className={fieldClassName}
        defaultValue={defaultValue}
        id={id}
        inputMode={inputMode}
        maxLength={maxLength}
        name={name}
        required={required}
      />
    </DialogSection>
  );
}
