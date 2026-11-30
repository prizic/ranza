"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FormError,
  Textarea,
} from "@ranza/ui";
import type {
  ActionFailure,
  ActionResult,
} from "../../../server/operator-actions";

/**
 * The one shape every consequential change takes: say what will happen, ask for
 * a reason, do it, and say what happened. A change that is money, access or
 * somebody else's work is never one click with no record of why (ADR 0070), and
 * it is also never more than one dialog.
 *
 * The reason is checked here for the operator's benefit and again by the
 * database, which is the check that counts. A refusal is worded in the page's
 * language and the dialog stays open with what was typed; success replaces the
 * form with what was done and offers Close, which refreshes the page behind it.
 * `run` returns a plain result and never throws: what it could not do is a
 * `failure`, and the server already recorded it.
 *
 * `ready` is for what the dialog's own children must settle first — a checkbox
 * confirming an identity, say — and the footer says nothing about why the button
 * is off because the child that blocks it says so itself, in place.
 */
export function ReasonDialog<T extends object>({
  children,
  description,
  done,
  ready = true,
  reasonMax,
  reasonMin,
  run,
  submitLabel,
  title,
  tone = "default",
  trigger,
}: {
  children?: ReactNode;
  description: string;
  /** What to say once it has happened. */
  done: (result: T) => ReactNode;
  ready?: boolean;
  reasonMax: number;
  reasonMin: number;
  run: (reason: string) => Promise<ActionResult<T>>;
  submitLabel: string;
  title: string;
  tone?: "default" | "destructive";
  trigger: ReactNode;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | "short" | null>(null);
  const [result, setResult] = useState<T | null>(null);

  function change(next: boolean) {
    setOpen(next);
    if (!next) {
      // The page behind is refreshed on close, not on success: what was done
      // often changes the page so that this dialog's trigger goes away, and a
      // refresh then would unmount the very message that says what happened.
      if (result) router.refresh();
      setReason("");
      setFailure(null);
      setResult(null);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = reason.trim();
    if (trimmed.length < reasonMin) {
      setFailure("short");
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const answer = await run(trimmed);
      if (answer.ok) {
        setResult(answer);
      } else {
        setFailure(answer.failure);
      }
    } catch (error) {
      // The action did not answer at all: the network, or a deploy in progress.
      console.error("operator action did not answer", error);
      setFailure("unavailable");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog onOpenChange={change} open={open}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="grid gap-5">
            <p className="text-sm" role="status">
              {done(result)}
            </p>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button">{t("close")}</Button>
              </DialogClose>
            </DialogFooter>
          </div>
        ) : (
          <form className="grid gap-5" noValidate onSubmit={submit}>
            {children}
            <Field
              hint={t("reasonHint", { min: reasonMin })}
              htmlFor="reason"
              label={t("reasonLabel")}
            >
              <Textarea
                aria-describedby="reason-hint"
                aria-invalid={failure === "short" || undefined}
                id="reason"
                maxLength={reasonMax}
                name="reason"
                onChange={(event) => setReason(event.target.value)}
                required
                rows={3}
                value={reason}
              />
            </Field>
            {failure ? (
              <FormError>
                {failure === "short"
                  ? t("reasonTooShort", { min: reasonMin })
                  : t(`failure.${failure}`, { min: reasonMin })}
              </FormError>
            ) : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="ghost">
                  {t("cancel")}
                </Button>
              </DialogClose>
              <Button
                disabled={pending || !ready}
                type="submit"
                variant={tone === "destructive" ? "destructive" : "default"}
              >
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
