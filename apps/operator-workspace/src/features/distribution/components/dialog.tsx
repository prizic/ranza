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
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";

/**
 * The frame every Distribution and online-payment action shares: a button, a
 * dialog that names what will happen, one form, and the answer in place.
 *
 * Submitted by hand rather than through `action=`, so a refusal does not empty
 * the fields the person typed. Only `done` closes it. `namespace` names the
 * message file whose `outcome` and `cancel` the dialog speaks in.
 */
export function FeatureDialog<Outcome extends string>({
  action,
  art = "/illustrations/dialogs/invite.svg",
  children,
  eyebrow,
  heading,
  hidden,
  locale,
  namespace,
  submit,
  submitting,
  tone,
  trigger,
  triggerVariant = "outline",
  size = "medium",
}: {
  action: (previous: Outcome, form: FormData) => Promise<Outcome>;
  art?: string;
  children: ReactNode;
  eyebrow: string;
  heading: string;
  hidden: Record<string, string>;
  locale: SupportedLocale;
  namespace: "distributionScreen" | "payments";
  submit: string;
  submitting: string;
  tone?: "danger" | undefined;
  trigger: string;
  triggerVariant?: "outline" | "ghost" | "default";
  size?: "medium" | "large";
}) {
  const t = useTranslations(namespace);
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | "idle">("idle");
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
              const result = await action("idle" as Outcome, form);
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
                <FormError>{t(`outcome.${outcome}` as never)}</FormError>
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

/** One labelled input of a form. */
export function TextField({
  defaultValue,
  hint,
  id,
  inputMode,
  maxLength,
  name,
  placeholder,
  required = false,
  title,
  type = "text",
}: {
  defaultValue?: string | number | undefined;
  hint?: string | undefined;
  id: string;
  inputMode?: "decimal" | "numeric" | "text";
  maxLength?: number;
  name: string;
  placeholder?: string;
  required?: boolean;
  title: string;
  type?: "text" | "number" | "date" | "password" | "url";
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
        placeholder={placeholder}
        required={required}
        type={type}
      />
    </DialogSection>
  );
}

/** A choice from a short list, native so it works on a phone and with a keyboard. */
export function SelectField({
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

/** A yes/no that submits `yes` when ticked and nothing when not. */
export function CheckField({
  defaultChecked,
  id,
  name,
  title,
  value = "yes",
}: {
  defaultChecked: boolean;
  id: string;
  name: string;
  title: string;
  value?: string;
}) {
  return (
    <label className="flex items-center gap-2 py-1.5 text-sm" htmlFor={id}>
      <input
        className="size-4 accent-primary"
        defaultChecked={defaultChecked}
        id={id}
        name={name}
        type="checkbox"
        value={value}
      />
      {title}
    </label>
  );
}
