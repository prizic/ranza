"use client";

import { useState, useTransition } from "react";
import { Check, Copy, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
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
  DialogTrigger,
  FormError,
  dialogFrameClassName,
} from "@ranza/ui";
import {
  rotateEndpointSecretAction,
  type IntegrationsOutcome,
} from "../../../server/integrations";
import { outcomeKey } from "../outcome-message";

interface RotateSecretDialogProps {
  endpointId: string;
  endpointName: string;
  locale: string;
  propertyId: string;
}

/**
 * Gives an endpoint a new signing secret and shows it once.
 *
 * The same care as registering one: the secret is held in this component's
 * state from the moment the server returns it until the person says they have
 * saved it, and while it is on screen a stray click or Escape cannot close the
 * dialog and lose the only copy. The old secret keeps signing for a day, so
 * the receiver can be moved over without a gap.
 */
export function RotateSecretDialog({
  endpointId,
  endpointName,
  locale,
  propertyId,
}: RotateSecretDialogProps) {
  const e = useTranslations("integrations.endpointEdit");
  const t = useTranslations("integrations");
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<IntegrationsOutcome>({
    status: "idle",
  });
  const [copied, setCopied] = useState(false);
  const [pending, startWorking] = useTransition();

  const rotated = outcome.status === "rotated" ? outcome : null;
  const failureKey = outcomeKey(outcome);

  function close() {
    setOpen(false);
    setOutcome({ status: "idle" });
    setCopied(false);
  }

  function rotate() {
    startWorking(async () => {
      try {
        setOutcome(
          await rotateEndpointSecretAction(locale, propertyId, endpointId),
        );
      } catch (error: unknown) {
        console.error("integrations.rotate_secret_unreachable", error);
        setOutcome({ status: "error" });
      }
    });
  }

  async function copy() {
    if (rotated === null) return;
    try {
      await navigator.clipboard.writeText(rotated.secret);
      setCopied(true);
    } catch (error: unknown) {
      console.error("integrations.copy_secret_failed", error);
    }
  }

  const until = rotated
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(rotated.previousValidUntil))
    : "";

  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next && rotated) return;
        if (next) setOpen(true);
        else close();
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button
          aria-label={e("rotateNamed", { name: endpointName })}
          disabled={pending}
          size="sm"
          type="button"
          variant="outline"
        >
          <KeyRound aria-hidden="true" className="size-3.5" />
          {e("rotate")}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={dialogFrameClassName(rotated ? "medium" : "small")}
        onEscapeKeyDown={(event) => {
          if (rotated) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (rotated) event.preventDefault();
        }}
        showCloseButton={!rotated}
      >
        {rotated ? (
          <>
            <DialogMasthead
              art="/illustrations/dialogs/webhook.svg"
              eyebrow={e("rotatedTitle")}
              heading={endpointName}
            />
            <DialogBody simple>
              <DialogDescription className="m-0 text-sm">
                {t("secretWarning")}
              </DialogDescription>
              <code
                className="rounded-2xl border-[1.5px] border-foreground/25 bg-muted px-4 py-3 font-mono text-step--1 break-all select-all"
                data-testid="webhook-secret"
                dir="ltr"
              >
                {rotated.secret}
              </code>
              <div>
                <Button
                  onClick={copy}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {copied ? (
                    <Check aria-hidden="true" className="size-4" />
                  ) : (
                    <Copy aria-hidden="true" className="size-4" />
                  )}
                  {copied ? t("secretCopied") : t("secretCopy")}
                </Button>
              </div>
              <p
                className="m-0 text-sm"
                data-testid="webhook-secret-grace"
                role="status"
              >
                {e("rotatedGrace", { until })}
              </p>
              <p className="m-0 text-sm text-muted-foreground">
                {e("secretReceiverUse")}
              </p>
            </DialogBody>
            <DialogActions>
              <ArrowButton onClick={close} type="button">
                {t("secretDone")}
              </ArrowButton>
            </DialogActions>
          </>
        ) : (
          <>
            <DialogMasthead
              art="/illustrations/dialogs/webhook.svg"
              eyebrow={e("rotateTitle")}
              heading={endpointName}
            />
            <DialogBody simple>
              <DialogDescription className="m-0 text-sm">
                {e("rotateDescription", { name: endpointName })}
              </DialogDescription>
              {failureKey ? <FormError>{t(failureKey)}</FormError> : null}
            </DialogBody>
            <DialogActions>
              <CancelButton disabled={pending} onClick={close} type="button">
                {t("dismiss")}
              </CancelButton>
              <ArrowButton disabled={pending} onClick={rotate} type="button">
                {pending ? e("rotating") : e("rotateConfirm")}
              </ArrowButton>
            </DialogActions>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
