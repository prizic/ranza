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
  FormError,
  Input,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import type { BooksOutcome } from "../../../server/accounting-actions";

/**
 * The frame every action on the books shares: a button, a dialog that names
 * what will happen, one form, and the answer in place (ADR 0072).
 *
 * Submitted by hand rather than through `action=`, so a refusal does not empty
 * the fields the person typed; a key minted when the dialog opens rides along
 * so a double press pays once. A refusal the database can explain is shown in
 * its own words and the dialog stays open; only `done` closes it.
 */
export function BooksDialog({
  action,
  art = "/illustrations/dialogs/payment.svg",
  children,
  eyebrow,
  heading,
  hidden,
  locale,
  submit,
  submitting,
  tone,
  trigger,
  triggerVariant = "outline",
}: {
  action: (previous: BooksOutcome, form: FormData) => Promise<BooksOutcome>;
  art?: string;
  children: ReactNode;
  eyebrow: string;
  heading: string;
  hidden: Record<string, string>;
  locale: SupportedLocale;
  submit: string;
  submitting: string;
  tone?: "danger" | undefined;
  trigger: string;
  triggerVariant?: "outline" | "ghost" | "default";
}) {
  const t = useTranslations("ledger");
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<BooksOutcome>("idle");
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
        <Button size="sm" type="button" variant={triggerVariant}>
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
            <div aria-live="polite" className="py-5 empty:hidden">
              {outcome !== "idle" && outcome !== "done" ? (
                <FormError>{t(`outcome.${outcome}`)}</FormError>
              ) : null}
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={() => setOpen(false)} type="button">
              {t("cancel")}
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

/** One labelled input of a books form. */
export function BooksField({
  defaultValue,
  hint,
  id,
  inputMode,
  maxLength,
  name,
  required = true,
  title,
  type = "text",
}: {
  defaultValue?: string | undefined;
  hint?: string | undefined;
  id: string;
  inputMode?: "decimal" | "text";
  maxLength?: number;
  name: string;
  required?: boolean;
  title: string;
  type?: "text" | "date";
}) {
  return (
    <DialogSection hint={hint} labelFor={id} title={title}>
      <Input
        autoComplete="off"
        className={fieldClassName}
        defaultValue={defaultValue}
        id={id}
        inputMode={inputMode}
        maxLength={maxLength}
        name={name}
        required={required}
        type={type}
      />
    </DialogSection>
  );
}

/** A reason or a memo: more than a line, never optional where the database wants one. */
export function BooksNote({
  hint,
  id,
  name,
  required = true,
  title,
}: {
  hint?: string | undefined;
  id: string;
  name: string;
  required?: boolean;
  title: string;
}) {
  return (
    <DialogSection hint={hint} labelFor={id} title={title}>
      <Textarea
        className={fieldClassName}
        id={id}
        maxLength={2000}
        name={name}
        required={required}
        rows={3}
      />
    </DialogSection>
  );
}
