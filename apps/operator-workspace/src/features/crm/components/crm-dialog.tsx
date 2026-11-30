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
import type { CrmOutcome } from "../../../server/crm-actions";

/**
 * The frame every CRM action shares: a button, a dialog that names what will
 * happen, one form, and the answer in place (ADR 0072).
 *
 * Submitted by hand rather than through `action=`, so a refusal does not empty
 * the fields the person typed. A refusal the database can explain is shown in
 * its own words and the dialog stays open; only `done` closes it.
 */
export function CrmDialog({
  action,
  art = "/illustrations/dialogs/invite.svg",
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
  size = "medium",
}: {
  action: (previous: CrmOutcome, form: FormData) => Promise<CrmOutcome>;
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
  size?: "medium" | "large";
}) {
  const t = useTranslations("crm");
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<CrmOutcome>("idle");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      onOpenChange={(next) => {
        setOpen(next);
        setOutcome("idle");
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button size="sm" type="button" variant={triggerVariant}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogFrameClassName(size)}>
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

/** One labelled input of a CRM form. */
export function CrmField({
  defaultValue,
  hint,
  id,
  inputMode,
  maxLength,
  name,
  required = false,
  title,
  type = "text",
}: {
  defaultValue?: string | number | undefined;
  hint?: string | undefined;
  id: string;
  inputMode?: "decimal" | "numeric" | "text" | "email" | "tel";
  maxLength?: number;
  name: string;
  required?: boolean;
  title: string;
  type?: "text" | "email" | "tel" | "number";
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

/** More than a line of words. */
export function CrmNote({
  defaultValue,
  hint,
  id,
  maxLength = 2000,
  name,
  required = false,
  rows = 3,
  title,
}: {
  defaultValue?: string | null | undefined;
  hint?: string | undefined;
  id: string;
  maxLength?: number;
  name: string;
  required?: boolean;
  rows?: number;
  title: string;
}) {
  return (
    <DialogSection hint={hint} labelFor={id} title={title}>
      <Textarea
        className={fieldClassName}
        defaultValue={defaultValue ?? undefined}
        id={id}
        maxLength={maxLength}
        name={name}
        required={required}
        rows={rows}
      />
    </DialogSection>
  );
}

/** A choice from a short list, native so it works on a phone and with a keyboard. */
export function CrmSelect({
  defaultValue,
  hint,
  id,
  name,
  options,
  title,
}: {
  defaultValue?: string | undefined;
  hint?: string | undefined;
  id: string;
  name: string;
  options: readonly { value: string; label: string }[];
  title: string;
}) {
  return (
    <DialogSection hint={hint} labelFor={id} title={title}>
      <select
        className={fieldClassName}
        defaultValue={defaultValue}
        id={id}
        name={name}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </DialogSection>
  );
}
